// Shared parts of the QA scripts. Not a script itself.
//
// Every script takes a folder (it is served with scripts/serve.mjs) or an address, finds the
// routes by itself, prints a readable summary, writes the full result as JSON and exits with 1
// when something failed. The JSON goes to .private/tmp/qa/ when that folder exists, otherwise to
// the system's temp folder. --json=<file> picks another place.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const PRIVATE = join(ROOT, '.private');
export const OUT = existsSync(PRIVATE) ? join(PRIVATE, 'tmp/qa') : join(tmpdir(), 's-natt-qa');
export const WIDTHS = [390, 820, 1280, 1680];
export const THEMES = ['light', 'dark'];
export const HEIGHT = { 320: 640, 390: 844, 820: 1180, 1280: 800, 1680: 1050 };
export const TALK = /^\/national-coding-day\//;
/** An address that must not exist. It shows the site's own 404 page. */
export const LOST = '/nothing-at-this-address/';

/* ---------- command line ---------- */

/** `--name=value` and `--name` become flags. The rest stays in `_`. */
export function args(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (const a of argv) {
    const m = a.match(/^--([\w-]+)(?:=(.*))?$/s);
    if (m) out[m[1]] = m[2] ?? true;
    else out._.push(a);
  }
  return out;
}

export const list = (v, all) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : all);
export const widths = (flags, all = WIDTHS) => list(flags.width, all).map(Number);
export const themes = (flags) => list(flags.theme, THEMES);

/** Prints the comment at the top of a script and stops. */
export function usage(url) {
  const text = readFileSync(fileURLToPath(url), 'utf8');
  console.log(text.split('\n').filter((l, i, a) => l.startsWith('//') && a.slice(0, i).every((x) => x.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(2);
}

/* ---------- the site under test ---------- */

const free = (port) =>
  new Promise((done) => {
    const s = createServer();
    s.once('error', () => done(0));
    s.listen(port, () => {
      const p = s.address().port;
      s.close(() => done(p));
    });
  });

/** Opens a folder or an address. A folder gets its own server, with the site's real headers. */
export async function openSite(target, flags = {}) {
  if (!target) throw new Error('Give a folder or an address, for example: dist');
  if (/^https?:/.test(target)) {
    const base = target.replace(/\/+$/, '');
    return { base, local: /\/\/(localhost|127\.)/.test(base), stats: flags.stats, close() {} };
  }
  const dir = resolve(target);
  if (!existsSync(join(dir, 'index.html'))) throw new Error(`${target} has no index.html. Build first.`);
  const port = (await free(Number(flags.port ?? 4417))) || (await free(0));
  const child = spawn(process.execPath, [join(ROOT, 'scripts/serve.mjs'), dir, String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => {
    child.stdout.once('data', ok);
    child.once('exit', () => no(new Error('scripts/serve.mjs stopped')));
  });
  process.once('exit', () => child.kill());
  return { base: `http://localhost:${port}`, dir, local: true, stats: flags.stats, close: () => child.kill() };
}

export const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

const ORDER = ['/', '/work/', '/tools/', '/writing/', '/research/', '/live/', '/about/'];
const rank = (r) => {
  const i = ORDER.findIndex((o, k) => k > 0 && r.startsWith(o));
  return r === '/' ? 0 : i < 0 ? 99 : i;
};

/** Finds every page: from the files of a folder, or from the sitemap of an address. */
export async function findRoutes(site) {
  let all;
  if (site.dir) {
    all = walk(site.dir)
      .filter((f) => f.endsWith('/index.html'))
      .map((f) => `/${relative(site.dir, f).replace(/index\.html$/, '')}`);
  } else {
    const get = async (path) => {
      const r = await fetch(site.base + path);
      if (!r.ok) throw new Error(`${path} answered ${r.status}, so the routes can't be found`);
      return [...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    };
    all = (await Promise.all((await get('/sitemap-index.xml')).map(get))).flat();
  }
  all = [...new Set(all)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }));
  return { pages: all.filter((r) => !TALK.test(r)), talk: all.filter((r) => TALK.test(r)) };
}

/** `--route=/work/,/live/` keeps only those pages. */
export function pickRoutes(routes, flags) {
  if (typeof flags.route !== 'string') return routes;
  const want = list(flags.route).map((r) => `/${r}/`.replace(/\/+/g, '/'));
  const kept = [...new Set([...routes, LOST])].filter((r) => want.includes(r));
  if (!kept.length) throw new Error(`No such route: ${flags.route}. There are: ${routes.join(' ')}`);
  return kept;
}

/* ---------- browser ---------- */

/** A page that records everything the checks need. */
export async function openPage(browser, site, { width = 1280, theme = 'light', motion = 'no-preference', js = true } = {}) {
  const context = await browser.newContext({
    viewport: { width, height: HEIGHT[width] ?? 800 },
    colorScheme: theme,
    reducedMotion: motion,
    javaScriptEnabled: js,
    deviceScaleFactor: 1,
  });
  if (site.local) await stubApi(context, site.stats === 'full');
  const page = await context.newPage();
  const log = { errors: [], failed: [], sent: [], notes: [] };
  page.on('pageerror', (e) => log.errors.push(`error: ${String(e.message ?? e).slice(0, 300)}`));
  page.on('console', (m) => {
    const text = m.text().slice(0, 300);
    if (m.type() === 'warning') log.notes.push(`warning: ${text}`);
    if (m.type() !== 'error') return;
    // The response check reports the same thing, with the address.
    if (/^Failed to load resource/.test(text)) return;
    // Firefox says this when a test window isn't on screen.
    if (/Skipped ViewTransition due to document being hidden/.test(text)) return;
    log.errors.push(`console: ${text}`);
  });
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    if (/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(why)) return;
    log.failed.push(`${why} ${short(r.url(), site)}`);
  });
  page.on('response', (r) => {
    if (r.status() < 400) return;
    if (r.request().isNavigationRequest() && r.url().includes(LOST)) return;
    log.failed.push(`${r.status()} ${short(r.url(), site)}`);
  });
  if (js) await page.addInitScript(watch);
  return { page, log, context, close: () => context.close() };
}

const short = (url, site) => url.replace(site.base, '').slice(0, 160);

/**
 * The local server has no functions, so counting is answered here and nothing is stored. The answer
 * is "nothing counted yet", or 30 made-up days with --stats=full, to see /live/ with numbers in it.
 */
async function stubApi(context, full) {
  await context.route('**/api/**', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ status: 204 }) : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(full ? madeUp() : { since: null, through: null, month: null, load: null, days: [] }) }),
  );
}
function madeUp() {
  const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
  const days = Array.from({ length: 30 }, (_, i) => ({ day: day(30 - i), runs: i < 4 ? 0 : (i * 37) % 23, loads: i < 4 ? 0 : 20 + ((i * 53) % 190), ...(i >= 4 && { p75: 300 + ((i * 71) % 900) }) }));
  return { since: day(26), through: day(1), month: { month: day(1).slice(0, 7), runs: 1234567, tools: { leak: 900000, 'leak-finder': 1, thai: 334566 } }, load: { loads: 3210, p75: 800, p99: null }, days };
}

/** Runs before the page's own scripts. */
function watch() {
  const q = (window.__qa = { shift: 0, shifts: [], csp: [] });
  const name = (n) => {
    const e = n?.nodeType === 3 ? n.parentElement : n;
    return e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : ''}` : '?';
  };
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        q.shift += e.value;
        q.shifts.push(`${e.value.toFixed(3)} at ${Math.round(e.startTime)}ms: ${e.sources.map((s) => name(s.node)).slice(0, 3).join(', ')}`);
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {
    /* only Chromium measures layout shift */
  }
  document.addEventListener('securitypolicyviolation', (e) => q.csp.push(`${e.effectiveDirective} blocked ${e.blockedURI || 'inline'}${e.sourceFile ? ` in ${e.sourceFile.split('/').pop()}` : ''}`));
}

/** Loads a route and waits until it has finished moving. */
export async function visit(page, url, { scroll = true } = {}) {
  await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
  await settle(page, { scroll });
}

export async function settle(page, { scroll = true } = {}) {
  await page
    .evaluate(async (scroll) => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      await document.fonts.ready;
      if (scroll) {
        const step = innerHeight * 0.8;
        for (let y = step; y < document.documentElement.scrollHeight; y += step) {
          scrollTo({ top: y, behavior: 'instant' });
          await wait(60);
        }
        scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
        await wait(120);
        scrollTo({ top: 0, behavior: 'instant' });
      }
      for (let i = 0; i < 40; i++) {
        await wait(75);
        if (!document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity)) break;
      }
      await document.fonts.ready;
    }, scroll)
    .catch((e) => {
      // Without JavaScript in the page, evaluate still works. A page that navigates away doesn't.
      if (!/navigation|destroyed/i.test(e.message)) throw e;
    });
}

/** Opens or closes every story on the page, and waits for the movement to end. */
export async function stories(page, open = true) {
  const n = await page.evaluate((open) => {
    const all = [...document.querySelectorAll('main details')];
    for (const d of all) d.open = open;
    return all.length;
  }, open);
  if (n) await settle(page, { scroll: false }).then(() => page.waitForTimeout(350));
  return n;
}

/* ---------- checks that run inside the page ---------- */

/** Sideways scroll, text past the edge, cut-off text, and text on top of other text. */
export function geometry({ typed = false } = {}) {
  const W = document.documentElement.clientWidth;
  const out = { sideways: new Set(), cut: new Set(), overlap: new Set() };
  const css = new Map();
  const style = (e) => css.get(e) ?? css.set(e, getComputedStyle(e)).get(e);
  const seen = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const words = (s) => s.trim().replace(/\s+/g, ' ').slice(0, 60);
  const name = (e, t = e.textContent) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).join('.')}` : ''} “${words(t ?? '')}”`;
  const painted = (c) => c !== 'transparent' && !/,\s*0\)$|\/\s*0\)$/.test(c);

  /** Trims a box to what its ancestors let through. `lost` is what a hidden edge took away for good. */
  const trim = (r, from) => {
    let { left, right, top, bottom } = r;
    let lostX = 0;
    let lostY = 0;
    let pos = style(from).position;
    for (let e = from.parentElement ? from : null; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = style(e);
      if (e !== from) {
        if (pos === 'fixed') break;
        if (pos === 'absolute' && s.position === 'static') continue;
        pos = s.position;
      }
      const b = e.getBoundingClientRect();
      // A story that is opening or closing hides what sticks out below it.
      if (e.tagName === 'DETAILS' && !from.closest('summary')) bottom = Math.min(bottom, b.bottom);
      const x = [b.left + e.clientLeft, b.left + e.clientLeft + e.clientWidth];
      const y = [b.top + e.clientTop, b.top + e.clientTop + e.clientHeight];
      if (s.overflowX !== 'visible' && e.clientWidth) {
        const w = right - left;
        left = Math.max(left, x[0]);
        right = Math.min(right, x[1]);
        if (/hidden|clip/.test(s.overflowX)) lostX = Math.max(lostX, w - Math.max(0, right - left));
      }
      if (s.overflowY !== 'visible' && e.clientHeight) {
        const h = bottom - top;
        top = Math.max(top, y[0]);
        bottom = Math.min(bottom, y[1]);
        if (/hidden|clip/.test(s.overflowY)) lostY = Math.max(lostY, h - Math.max(0, bottom - top));
      }
    }
    return { left, right, top, bottom, lostX, lostY };
  };
  /** Text kept for screen readers only is squeezed into a tiny box on purpose. */
  const forReaders = (e) => {
    for (; e && e !== document.body; e = e.parentElement) {
      const s = style(e);
      if (/hidden|clip/.test(s.overflowX) && (e.clientWidth <= 2 || e.clientHeight <= 2)) return true;
      if (/inset\((50|100)%|rect\(0/.test(`${s.clipPath}${s.clip}`)) return true;
    }
    return false;
  };

  const lines = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement;
    if (!n.data.trim() || !e || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE|DESC|OPTION|TEXTAREA)$/i.test(e.tagName) || !seen(e) || forReaders(e)) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (r.width < 2 || r.height < 2) continue;
      const t = trim(r, e);
      if (r.right <= 0 || r.bottom + scrollY <= 0) continue; // parked off screen, like a skip link
      if (t.lostX > 2 || t.lostY > r.height * 0.3) out.cut.add(`${name(e, n.data)} loses ${t.lostX > 2 ? `${Math.round(t.lostX)}px sideways` : `${Math.round(t.lostY)}px in height`}`);
      if (t.right - t.left < 1 || t.bottom - t.top < 1) continue;
      if (t.right > W + 1 || t.left < -1) out.sideways.add(`text ${name(e, n.data)} runs from ${Math.round(t.left)} to ${Math.round(t.right)} on a ${W}px page`);
      lines.push({ ...t, e, n, mid: [t.top + (r.height * 1) / 4, t.bottom - (r.height * 1) / 4] });
    }
  }

  for (const e of document.body.querySelectorAll('*')) {
    if (!seen(e)) continue;
    const box = e.getBoundingClientRect();
    if (!box.width || !box.height || box.right <= 0 || box.bottom + scrollY <= 0) continue;
    const s = style(e);
    if (box.right > W + 1 || box.left < -1) {
      const solid = /^(IMG|SVG|CANVAS|INPUT|TEXTAREA|SELECT|BUTTON|VIDEO|IFRAME)$/i.test(e.tagName) || painted(s.backgroundColor) || (s.borderTopWidth !== '0px' && s.borderTopStyle !== 'none');
      if (solid) {
        const t = trim(box, e);
        if (t.right > W + 1 || t.left < -1) out.sideways.add(`box ${name(e)} runs from ${Math.round(t.left)} to ${Math.round(t.right)} on a ${W}px page`);
      }
    }
    // A box on the site's own row of links that has to be scrolled hides pages from the visitor.
    if (e.matches('header, header *') && /auto|scroll|hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 2) out.cut.add(`${name(e)} needs ${e.scrollWidth}px and has ${e.clientWidth}px`);
    if (!typed && e.matches('input:not([type=range],[type=checkbox],[type=radio],[type=hidden])') && e.value && e.scrollWidth > e.clientWidth + 2) out.cut.add(`${name(e, e.value)} is wider than its box`);
  }

  const wide = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  if (document.documentElement.scrollWidth > W + 1) out.sideways.add(`the page is ${wide}px wide on a ${W}px screen`);

  /** The bar a line belongs to, when that bar is stuck in place and has a solid background, so it hides what scrolls behind it. */
  const stuck = (e) => {
    for (; e && e !== document.body; e = e.parentElement) {
      const s = style(e);
      if (s.position === 'sticky' && painted(s.backgroundColor) && Math.abs(e.getBoundingClientRect().top - parseFloat(s.top)) < 1.5) return e;
    }
    return null;
  };

  // Comparing the middle half of each line keeps tight headings from counting as overlaps.
  const flat = lines.filter((l) => !l.e.closest('header')).sort((a, b) => a.mid[0] - b.mid[0]);
  for (let i = 0; i < flat.length; i++)
    for (let j = i + 1; j < flat.length && flat[j].mid[0] < flat[i].mid[1]; j++) {
      const [a, b] = [flat[i], flat[j]];
      if (a.n === b.n || stuck(a.e) !== stuck(b.e)) continue;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.mid[1], b.mid[1]) - b.mid[0];
      if (w > 3 && h > 2) out.overlap.add(`${name(a.e, a.n.data)} and ${name(b.e, b.n.data)} share ${Math.round(w)}×${Math.round(h)}px`);
    }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].slice(0, 20)]));
}

/** Fonts the visible text asks for that didn't arrive, and characters they don't have. */
export function fonts(expected) {
  const bare = (s) => s.trim().replace(/^["']|["']$/g, '');
  const faces = [...document.fonts].map((f) => ({
    family: bare(f.family),
    weight: Number(f.weight) || (f.weight === 'bold' ? 700 : 400),
    status: f.status,
    ranges: f.unicodeRange.split(',').map((u) => {
      const [a, b] = u.trim().replace(/^U\+/i, '').split('-');
      return [parseInt(a.replace(/\?/g, '0'), 16), parseInt((b ?? a).replace(/\?/g, 'F'), 16)];
    }),
  }));
  const problems = new Set();
  const notes = new Set();
  const used = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement;
    if (!n.data.trim() || !e || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE)$/i.test(e.tagName) || !e.checkVisibility({ visibilityProperty: true })) continue;
    const s = getComputedStyle(e);
    const family = bare(s.fontFamily.split(',')[0]);
    used.add(family);
    const mine = faces.filter((f) => f.family === family);
    if (!mine.length) continue;
    const near = (w) => Math.abs(w - Number(s.fontWeight));
    const best = Math.min(...mine.map((f) => near(f.weight)));
    for (const ch of new Set(n.data)) {
      if (/\s/.test(ch)) continue;
      const c = ch.codePointAt(0);
      const face = mine.find((f) => near(f.weight) === best && f.ranges.some(([a, b]) => c >= a && c <= b));
      if (!face) notes.add(`${family} has no “${ch}”`);
      else if (face.status !== 'loaded') problems.add(`${family} ${face.weight} is ${face.status}, needed for “${n.data.trim().slice(0, 30)}”`);
    }
  }
  for (const f of expected) {
    if (!faces.some((x) => x.family === f)) problems.add(`${f} is not declared on this page`);
    else if (!used.has(f)) problems.add(`${f} is never used on this page`);
  }
  return { problems: [...problems].slice(0, 6), notes: [...notes].slice(0, 6) };
}

/* ---------- running and reporting ---------- */

/** Runs `fn` over `items`, `n` at a time, and keeps the order. */
export async function pool(items, n, fn) {
  const out = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

export class Report {
  constructor(tool, flags = {}) {
    this.tool = tool;
    this.flags = flags;
    this.started = Date.now();
    this.problems = [];
    this.notes = [];
    this.passed = 0;
    this.extra = {};
  }
  /** @param {string} check @param {string} where @param {string} detail */
  fail(check, where, detail) {
    this.problems.push({ check, where, detail });
  }
  note(check, where, detail) {
    this.notes.push({ check, where, detail });
  }
  ok(n = 1) {
    this.passed += n;
  }
  /** The same fault on several pages, widths or themes becomes one line. */
  static group(items) {
    const m = new Map();
    for (const { check, where, detail } of items) {
      const [route, ...state] = where.split(' ');
      const key = `${check}\0${detail.replace(/\d+/g, '#')}`;
      if (!m.has(key)) m.set(key, { check, detail, routes: new Set(), states: new Set() });
      m.get(key).routes.add(route);
      if (state.length) m.get(key).states.add(state.join(' '));
    }
    return [...m.values()];
  }
  end() {
    const seconds = Math.round((Date.now() - this.started) / 100) / 10;
    const file = typeof this.flags.json === 'string' ? resolve(this.flags.json) : join(OUT, `${this.tool}.json`);
    mkdirSync(dirname(file), { recursive: true });
    const ok = this.problems.length === 0;
    writeFileSync(file, JSON.stringify({ tool: this.tool, ok, when: new Date().toISOString(), seconds, passed: this.passed, ...this.extra, problems: this.problems, notes: this.notes }, null, 2));
    const show = (items, mark) => {
      for (const g of Report.group(items)) {
        const s = [...g.states];
        const r = [...g.routes];
        console.log(`${mark} ${g.check}  ${r.slice(0, 3).join(' ')}${r.length > 3 ? ` and ${r.length - 3} more pages` : ''}  ${g.detail}${s.length ? `  [${s.slice(0, 6).join('; ')}${s.length > 6 ? `; ${s.length - 6} more` : ''}]` : ''}`);
      }
    };
    if (this.flags.notes || ok) show(this.notes.slice(0, this.flags.notes ? 1e6 : 40), 'note');
    show(this.problems, 'FAIL');
    console.log(`\n${this.tool}: ${ok ? 'passed' : `${this.problems.length} problems (${Report.group(this.problems).length} different)`}. ${this.passed} checks passed, ${this.notes.length} notes, ${seconds}s. ${relative(process.cwd(), file) || file}`);
    process.exitCode = ok ? 0 : 1;
    return ok;
  }
}

/** The patterns that mark uncleared facts, and lines of posts San hasn't approved. Private, so often missing. */
export function privateRules(folder = process.env.QA_PRIVATE ?? PRIVATE) {
  if (!existsSync(join(folder, 'facts.json'))) return undefined;
  const { facts } = JSON.parse(readFileSync(join(folder, 'facts.json'), 'utf8'));
  const posts = existsSync(join(folder, 'posts')) ? readdirSync(join(folder, 'posts')).filter((f) => /^\d.*\.md$/.test(f)) : [];
  return {
    facts: facts.filter((f) => !f.cleared).flatMap((f) => f.patterns.map((p) => ({ id: f.id, re: new RegExp(p, 'i') }))),
    drafts: posts
      .map((f) => readFileSync(join(folder, 'posts', f), 'utf8'))
      .filter((s) => !/^reviewed:\s*true\s*$/m.test(s))
      .map((s) => ({
        slug: s.match(/^slug:\s*(\S+)/m)?.[1],
        title: s.match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1],
        summary: s.match(/^summary:\s*["']?(.+?)["']?\s*$/m)?.[1],
        lines: s.split('---').slice(2).join('---').split(/\n+/).filter((l) => /^[A-Z].{70,}/.test(l)).map((l) => plain(l).slice(0, 60)),
      })),
  };
}

/** Text of a page as a reader sees it, with quotes and spaces made equal. */
export const plain = (html) =>
  html
    .replace(/<script(?![^>]*ld\+json)[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&times;|&#215;|&#xd7;/gi, '×')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&#39;|&rsquo;|’/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

export const isFile = (f) => existsSync(f) && statSync(f).isFile();
