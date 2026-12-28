// Contact sheets: the prototype on the left, the build on the right, in one picture. Pages are cut
// into sections and the same section sits side by side, so a longer text above doesn't push the rest
// out of line. Long pages become several sheets, each small enough to read.
//
//   node scripts/qa/sheets.mjs <folder or url> [--name=public|review] [--route=/work/] [--width=390]
//                              [--theme=dark] [--state=pages,open,story,reduced,nojs,menu,focus]
//                              [--jobs=5] [--fresh] [--reference=file.html]
//
// States: pages (stories closed), open (every story open), story (the seven scenes at home), reduced
// (the scenes with reduced motion), nojs (JavaScript off), menu (the phone menu), focus (what the
// Tab key shows). Sheets and an index go to .private/tmp/qa/sheets/<name>/. Needs the prototype,
// which is private. --fresh takes its pictures again.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { args, findRoutes, HEIGHT, list, LOST, openPage, openSite, OUT, pickRoutes, pool, PRIVATE, settle, stories, themes, usage, visit, widths } from './lib.mjs';

const flags = args();
if (!flags._[0]) usage(import.meta.url);
// The updated prototype, when there is one. --reference=<file> compares with another.
const REFERENCE = typeof flags.reference === 'string' ? resolve(flags.reference) : [join(PRIVATE, 'update-2/reference.html'), join(PRIVATE, 'reference.html')].find(existsSync) ?? '';
if (!existsSync(REFERENCE)) {
  console.log('sheets: the prototype is private and not on this computer, so there is nothing to compare with. Skipped.');
  process.exit(0);
}
const name = flags.name ?? (/review/.test(flags._[0]) ? 'review' : 'public');
const DIR = join(OUT, 'sheets', name);
const CACHE = join(OUT, 'cache/prototype');
const MAX_H = 1700; // height of one sheet, without its title
const GAP = 12;
const COL = { 390: 390, 820: 820, 1280: 930, 1680: 930 }; // width of one picture on the sheet
const LANES = { 390: 2 }; // pairs next to each other
const states = list(flags.state, ['pages', 'open', 'story', 'reduced', 'nojs', 'menu', 'focus']);
const started = Date.now();

mkdirSync(CACHE, { recursive: true });
const proto = { base: pathToFileURL(REFERENCE).href, local: false };
const protoUrl = (route) => `${proto.base}#${route === '/' ? '/' : route.replace(/\/$/, '')}`;
const site = await openSite(flags._[0], flags);
const browser = await chromium.launch();
const { pages } = await findRoutes(site);
const inProto = new Set([...readFileSync(REFERENCE, 'utf8').matchAll(/<article id="([^"]+)"/g)].map((m) => (m[1] === '/' ? '/' : `${m[1]}/`)));
const picked = pickRoutes([...pages, LOST], flags);
const index = [];
const clash = [];

/* ---------- taking pictures ---------- */

/** Where each section of a page starts, with its heading. */
function sections() {
  let root = document.querySelector('main > article.on') ?? document.querySelector('main') ?? document.body;
  while (root.children.length === 1 && !root.children[0].matches('.b,section')) root = root.children[0];
  const cut = [];
  const add = (e) => {
    const r = e.getBoundingClientRect();
    if (r.height < 8 || !e.checkVisibility()) return;
    const h = e.matches('h1,h2') ? e : e.querySelector('h1,h2,h3');
    cut.push({ top: Math.round(r.top + scrollY), title: (h?.textContent ?? e.tagName.toLowerCase()).trim().replace(/\s+/g, ' ').slice(0, 70), story: e.matches('.story') });
  };
  for (const e of root.children) {
    add(e);
    [...e.querySelectorAll('.case')].forEach(add);
  }
  const f = document.querySelector('footer');
  if (f) add(f);
  if (!cut.length) cut.push({ top: 0, title: document.title });
  cut.sort((a, b) => a.top - b.top);
  cut[0].top = 0;
  const end = document.documentElement.scrollHeight;
  return cut.map((c, i) => ({ ...c, height: (cut[i + 1]?.top ?? end) - c.top }));
}

/** Pictures of the prototype never change, so they are kept. */
async function kept(key, make) {
  const id = createHash('sha1').update(`5 ${statSync(REFERENCE).mtimeMs} ${key}`).digest('hex').slice(0, 16);
  const [png, json] = [join(CACHE, `${id}.png`), join(CACHE, `${id}.json`)];
  if (!flags.fresh && existsSync(json)) return { ...JSON.parse(readFileSync(json, 'utf8')), image: existsSync(png) ? readFileSync(png) : undefined };
  const { image, ...rest } = await make();
  if (image) writeFileSync(png, image);
  writeFileSync(json, JSON.stringify(rest));
  return { ...rest, image };
}

async function wholePage(where, url, { width, theme, js = true, open = false }) {
  const { page, close } = await openPage(browser, where, { width, theme, js });
  try {
    if (js) await visit(page, url);
    else {
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForTimeout(600);
    }
    const count = open ? await stories(page, true) : 0;
    // Numbers that count up when first seen need a moment to land.
    await page.waitForTimeout(js ? 500 : 0);
    return { parts: await page.evaluate(sections), stories: count, image: await page.screenshot({ fullPage: true }) };
  } finally {
    await close();
  }
}

/** The seven scenes, each when its dots have settled. */
async function scenes(where, url, { width, theme, motion }) {
  const { page, close } = await openPage(browser, where, { width, theme, motion });
  try {
    await visit(page, url, { scroll: false });
    const items = page.locator('.story li');
    const out = [];
    for (let i = 0; i < (await items.count()); i++) {
      const title = await items.nth(i).evaluate((e) => {
        const top = document.querySelector('header').getBoundingClientRect().height;
        scrollTo({ top: e.getBoundingClientRect().top + scrollY - top, behavior: 'instant' });
        return e.querySelector('h1,h2')?.textContent?.trim() ?? '';
      });
      let last = '';
      let still = 0;
      for (let k = 0; k < 40 && still < 2; k++) {
        await page.waitForTimeout(150);
        const now = await page.evaluate(() => {
          const c = document.querySelector('.story canvas');
          return c?.width ? c.toDataURL('image/webp', 0.3) : '';
        });
        still = now === last ? still + 1 : 0;
        last = now;
      }
      out.push({ title, image: await page.screenshot(), settled: still >= 2 });
    }
    return out;
  } finally {
    await close();
  }
}

/** What each press of the Tab key looks like. Header and footer are shown once, on the home page. */
const CELL = { w: 460, h: 170 };
async function focusCells(where, url, { width, theme, home }) {
  const { page, close } = await openPage(browser, where, { width, theme, motion: 'reduce' });
  try {
    await visit(page, url);
    const out = [];
    const seen = new Set();
    // An address with # makes Tab start in the middle of the page. This puts it back at the top.
    await page.evaluate(() => {
      document.body.tabIndex = -1;
      document.body.focus({ preventScroll: true });
    });
    for (let k = 0; k < 90 && out.length < 28; k++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate((home) => {
        const e = document.activeElement;
        if (!e || e === document.body) return null;
        const r = e.getClientRects()[0] ?? e.getBoundingClientRect();
        window.__n ??= new Map();
        if (!window.__n.has(e)) window.__n.set(e, window.__n.size);
        return { id: window.__n.get(e), frame: !home && Boolean(e.closest('header,footer')), text: (e.labels?.[0]?.textContent || e.getAttribute('aria-label') || e.textContent || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 46), x: r.left + Math.min(r.width, 420) / 2, y: r.top + Math.min(r.height, 140) / 2 };
      }, home);
      if (!f) {
        if (k) break;
        continue;
      }
      if (seen.has(f.id)) break;
      seen.add(f.id);
      if (f.frame) continue;
      const w = Math.min(CELL.w, width);
      const clip = { x: Math.max(0, Math.min(width - w, f.x - w / 2)), y: Math.max(0, Math.min(HEIGHT[width] - CELL.h, f.y - CELL.h / 2)), width: w, height: CELL.h };
      out.push({ title: f.text, image: await page.screenshot({ clip }) });
    }
    return out;
  } finally {
    await close();
  }
}

async function headers(where, url, { width, theme }) {
  const { page, close } = await openPage(browser, where, { width, theme });
  try {
    await visit(page, url, { scroll: false });
    await page.waitForTimeout(1500);
    const out = [{ title: 'As the page opens', image: await page.screenshot({ clip: { x: 0, y: 0, width, height: 300 } }) }];
    const button = page.locator('header button[aria-expanded], header summary').first();
    if (await button.count()) {
      await button.click();
      await settle(page, { scroll: false });
      out.push({ title: 'Menu open', image: await page.screenshot({ clip: { x: 0, y: 0, width, height: 560 } }) });
    }
    await page.evaluate(() => {
      const last = [...document.querySelectorAll('header nav a')].at(-1);
      last?.focus();
    });
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    out.push({ title: 'Last link of the menu in focus', image: await page.screenshot({ clip: { x: 0, y: 0, width, height: 300 } }) });
    await page.evaluate(() => scrollTo({ top: 900, behavior: 'instant' }));
    await page.waitForTimeout(1200);
    out.push({ title: 'After scrolling down', image: await page.screenshot({ clip: { x: 0, y: 0, width, height: 300 } }) });
    return out;
  } finally {
    await close();
  }
}

/* ---------- drawing sheets ---------- */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const label = (w, h, text, { size = 15, bg = '#fff', fg = '#17120F', weight = 400 } = {}) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${bg}"/><text x="6" y="${h / 2 + size * 0.36}" font-family="Helvetica,Arial,Thonburi,sans-serif" font-size="${size}" font-weight="${weight}" fill="${fg}">${esc(text)}</text></svg>`);

async function save(file, title, w, h, parts) {
  const path = join(DIR, file);
  mkdirSync(join(path, '..'), { recursive: true });
  await sharp({ create: { width: w, height: h + 40, channels: 3, background: '#8f8781' } })
    .composite([{ input: label(w, 40, title, { size: 21, bg: '#17120F', fg: '#fff', weight: 700 }), left: 0, top: 0 }, ...parts.map((p) => ({ ...p, top: p.top + 40 }))])
    .png({ compressionLevel: 8 })
    .toFile(path);
}

/** Pairs up sections: same heading first, then whatever is next. */
function match(a, b) {
  const key = (s) => s.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i >= a.length) out.push([undefined, b[j++]]);
    else if (j >= b.length) out.push([a[i++], undefined]);
    else if (key(a[i]) === key(b[j])) out.push([a[i++], b[j++]]);
    else {
      const inB = b.findIndex((s, k) => k > j && key(s) === key(a[i]));
      const inA = a.findIndex((s, k) => k > i && key(s) === key(b[j]));
      if (inB > 0 && (inA < 0 || inB - j <= inA - i)) while (j < inB) out.push([undefined, b[j++]]);
      else if (inA > 0) while (i < inA) out.push([a[i++], undefined]);
      else out.push([a[i++], b[j++]]);
    }
  }
  return out;
}

/** Pours the paired sections of one page into as many sheets as it takes. */
async function pageSheets({ route, width, theme, state }, left, right) {
  const cw = COL[width] ?? Math.min(width, 930);
  const lanes = LANES[width] ?? 1;
  const scale = cw / width;
  const laneW = cw * 2 + GAP;
  const sheetW = laneW * lanes + GAP * 2 * (lanes - 1);
  const side = async (s) => {
    if (!s?.image) return undefined;
    const meta = await sharp(s.image).metadata();
    const h = Math.round(meta.height * scale);
    return { image: await sharp(s.image, { limitInputPixels: false }).resize({ width: cw, height: h, fit: 'fill' }).png({ compressionLevel: 1 }).toBuffer(), h };
  };
  const [L, R] = await Promise.all([side(left), side(right)]);
  // The story has its own sheets.
  const parts = (s) => (s?.parts ?? []).filter((p) => !p.story || (state === 'nojs' && s === right));
  const pairs = L && R ? match(parts(left), parts(right)) : (R ? parts(right) : parts(left)).map((p) => (R ? [undefined, p] : [p, undefined]));

  const sheets = [[]];
  const titles = [new Set()];
  const tall = [0];
  let lane = 0;
  let y = 0;
  const next = () => {
    y = 0;
    if (++lane === lanes) {
      lane = 0;
      sheets.push([]);
      titles.push(new Set());
      tall.push(0);
    }
  };
  for (const [a, b] of pairs) {
    const total = Math.ceil(Math.max(a?.height ?? 0, b?.height ?? 0) * scale);
    for (let done = 0; done < total; ) {
      const room = MAX_H - y - 28;
      const rest = total - done;
      if (rest > room && room < 420) {
        next();
        continue;
      }
      const h = Math.min(rest, room);
      const x = lane * (laneW + GAP * 2);
      const sheet = sheets.at(-1);
      const title = (b ?? a).title;
      titles.at(-1).add(title);
      sheet.push({ input: label(laneW, 28, `${done ? '… ' : ''}${title}${!a && L ? ' (only in the build)' : !b && R ? ' (only in the prototype)' : ''}`, { size: 17, bg: '#DCD3CE' }), left: x, top: y });
      y += 28;
      for (const [part, img, dx] of [[a, L, 0], [b, R, cw + GAP]]) {
        if (!part || !img) continue;
        const top = Math.round(part.top * scale) + done;
        const ph = Math.min(h, Math.round(part.height * scale) - done, img.h - top);
        if (ph > 0) sheet.push({ input: await sharp(img.image).extract({ left: 0, top, width: cw, height: ph }).png({ compressionLevel: 1 }).toBuffer(), left: x + dx, top: y });
      }
      y += h;
      tall[tall.length - 1] = Math.max(tall.at(-1), y);
      done += h;
      if (done < total) {
        done -= 36; // repeat a line or two, so no line is lost in the cut
        next();
      }
    }
    y += GAP;
  }
  const slug = route === '/' ? 'home' : route === LOST ? '404' : route.slice(1, -1).replace(/\//g, '_');
  const about = `${route === LOST ? '404 page' : route} · ${width}px · ${theme} · ${{ pages: 'stories closed', open: 'stories open', nojs: 'JavaScript off (build only)' }[state]}`;
  for (const [i, sheet] of sheets.entries()) {
    if (!sheet.length) continue;
    const file = `${state}/${slug}-${width}-${theme}-${i + 1}.png`;
    await save(file, `${L ? 'LEFT prototype' : 'LEFT empty: not in the prototype'} | ${R ? 'RIGHT build' : 'RIGHT empty: not in this build'} · ${about} · ${i + 1} of ${sheets.length}`, sheetW, tall[i], sheet);
    index.push({ file, state, route, width, theme, part: `${i + 1} of ${sheets.length}`, shows: [...titles[i]] });
  }
}

/** A grid of small pairs: scenes, menus and focus. */
async function gridSheets({ route, width, theme, state, note }, left, right, { cell, height, perSheet, lanes }) {
  const rows = [];
  if (state === 'focus') {
    const rest = [...left];
    for (const r of right) {
      const i = rest.findIndex((l) => l.title === r.title);
      rows.push([i < 0 ? undefined : rest.splice(i, 1)[0], r]);
    }
    rest.forEach((l) => rows.push([l, undefined]));
  } else for (let i = 0; i < Math.max(left.length, right.length); i++) rows.push([left[i], right[i]]);
  const slug = route === '/' ? 'home' : route.slice(1, -1).replace(/\//g, '_');
  const n = Math.ceil(rows.length / perSheet);
  const laneW = cell * 2 + GAP;
  for (let s = 0; s < n; s++) {
    const mine = rows.slice(s * perSheet, (s + 1) * perSheet);
    const parts = [];
    let tall = 0;
    const ys = Array(lanes).fill(0);
    for (const [k, [a, b]] of mine.entries()) {
      const lane = k % lanes;
      const x = lane * (laneW + GAP * 2);
      const text = [b?.title ?? a?.title, !a && 'not in the prototype', !b && 'not in the build', [a, b].some((v) => v?.settled === false) && 'STILL MOVING after 6s'].filter(Boolean).join(' · ');
      parts.push({ input: label(laneW, 28, text, { size: 17, bg: '#DCD3CE' }), left: x, top: ys[lane] });
      let h = 0;
      for (const [v, dx] of [[a, 0], [b, cell + GAP]]) {
        if (!v) continue;
        const { data, info } = await sharp(v.image).resize({ width: cell, withoutEnlargement: true }).png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
        parts.push({ input: data, left: x + dx, top: ys[lane] + 28 });
        h = Math.max(h, info.height);
      }
      ys[lane] += 28 + Math.max(h, height ?? 0) + GAP;
      tall = Math.max(tall, ys[lane]);
    }
    const file = `${state}/${slug}-${width}-${theme}-${s + 1}.png`;
    await save(file, `LEFT prototype | RIGHT build · ${route} · ${width}px · ${theme} · ${note} · ${s + 1} of ${n}`, laneW * lanes + GAP * 2 * (lanes - 1), tall, parts);
    index.push({ file, state, route, width, theme, part: `${s + 1} of ${n}`, shows: mine.map(([a, b]) => (b ?? a).title) });
  }
}

/* ---------- the list of work ---------- */

const jobs = [];
const few = widths(flags, [390, 1280]);
const add = (state, routes, ws, ths) => states.includes(state) && routes.forEach((route) => ws.forEach((width) => ths.forEach((theme) => jobs.push({ state, route, width, theme }))));
const home = picked.filter((r) => r === '/');
const all = [...new Set([...picked, ...(flags.route ? [] : [...inProto])])];
add('pages', all, widths(flags), themes(flags));
add('open', all.filter((r) => r !== LOST), few, themes(flags));
add('nojs', picked, few, ['light']);
add('story', home, widths(flags), themes(flags));
add('reduced', home, few, flags.theme ? themes(flags) : ['light']);
add('menu', picked.filter((r) => ['/', '/about/', '/tools/lit-algo/'].includes(r) || flags.route), widths(flags, [320, 390, 820]).filter((w) => w <= 820), themes(flags));
add('focus', picked.filter((r) => r !== LOST), few, flags.theme ? themes(flags) : ['light']);
// The dark theme changes the focus colour, so one page shows it.
if (!flags.theme && !flags.route && states.includes('focus')) jobs.push({ state: 'focus', route: '/', width: 1280, theme: 'dark' });

await pool(jobs, Number(flags.jobs ?? 5), async (job) => {
  const { state, route, width, theme } = job;
  const inBuild = pages.includes(route) || route === LOST;
  const key = [state === 'nojs' ? 'pages' : state, route, width, theme].join(' ');
  const url = site.base + route;
  try {
    if (['pages', 'open', 'nojs'].includes(state)) {
      const open = state === 'open';
      const left = inProto.has(route) ? await kept(key, () => wholePage(proto, protoUrl(route), { width, theme, open })) : undefined;
      const right = inBuild ? await wholePage(site, url, { width, theme, open, js: state !== 'nojs' }) : undefined;
      if (open && !left?.stories && !right?.stories) return;
      return await pageSheets(job, left, right);
    }
    const many = async (take, options) => {
      const mine = async (where, address) => ({ cells: (await take(where, address, options)).map((c) => ({ ...c, image: c.image.toString('base64') })) });
      const back = (v) => v.cells.map((c) => ({ ...c, image: Buffer.from(c.image, 'base64') }));
      const left = inProto.has(route) ? back(await kept(key, () => mine(proto, protoUrl(route)))) : [];
      return [left, await take(site, url, options)];
    };
    if (state === 'story' || state === 'reduced') {
      const [l, r] = await many(scenes, { width, theme, motion: state === 'reduced' ? 'reduce' : 'no-preference' });
      const g = { 390: { cell: 312, perSheet: 4, lanes: 2 }, 820: { cell: 460, perSheet: 4, lanes: 2 } }[width] ?? { cell: 930, perSheet: 3, lanes: 1 };
      if (r.length !== 7) clash.push(`${route} has ${r.length} scenes at ${width}px, expected 7`);
      r.filter((s) => !s.settled).forEach((s) => clash.push(`the dots of “${s.title}” were still moving after 6s (${state}, ${width}px ${theme})`));
      return await gridSheets({ ...job, note: state === 'reduced' ? 'reduced motion' : 'story scenes, settled' }, l, r, g);
    }
    if (state === 'menu') {
      const [l, r] = await many(headers, { width, theme });
      return await gridSheets({ ...job, note: 'phone menu' }, l, r, { cell: width === 820 ? 820 : width, perSheet: 8, lanes: width === 820 ? 1 : 2 });
    }
    const [l, r] = await many(focusCells, { width, theme, home: route === '/' });
    if (l.length + r.length) await gridSheets({ ...job, note: 'Tab key, in order' }, l, r, { cell: Math.min(CELL.w, width), height: CELL.h, perSheet: 16, lanes: 2 });
  } catch (e) {
    clash.push(`${state} ${route} ${width}px ${theme}: ${String(e.message).split('\n')[0]}`);
  }
});

await browser.close();
site.close();

/* ---------- index ---------- */

const file = join(DIR, 'index.json');
const done = new Set(jobs.map((j) => [j.state, j.route, j.width, j.theme].join(' ')));
const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).sheets : [];
const fresh = new Set(index.map((s) => s.file));
// A full run starts the index again. A partial one replaces only what it took.
const whole = !['route', 'width', 'theme', 'state'].some((f) => flags[f]);
const keep = whole ? [] : old.filter((s) => !done.has([s.state, s.route, s.width, s.theme].join(' ')) && existsSync(join(DIR, s.file)));
// A page that got shorter leaves a last sheet behind.
for (const s of old) if (!fresh.has(s.file) && !keep.includes(s)) rmSync(join(DIR, s.file), { force: true });
const sheets = [...keep, ...index].sort((a, b) => a.file.localeCompare(b.file, 'en', { numeric: true }));
mkdirSync(DIR, { recursive: true });
writeFileSync(file, JSON.stringify({ build: name, when: new Date().toISOString(), problems: clash, sheets }, null, 2));
writeFileSync(
  join(DIR, 'INDEX.md'),
  [
    `# Contact sheets, ${name} build`,
    '',
    'Left is the prototype, right is the build. A grey space means that side doesn’t have the section.',
    ...(name === 'public' ? ['The public build leaves out uncleared facts on purpose, so it has fewer words and pages than the prototype.'] : []),
    '',
    ...['pages', 'open', 'story', 'reduced', 'nojs', 'menu', 'focus'].flatMap((st) => {
      const mine = sheets.filter((s) => s.state === st);
      return mine.length ? [`## ${st} (${mine.length})`, '', '| File | Page | Width | Theme | Part | Shows |', '|---|---|---|---|---|---|', ...mine.map((s) => `| ${s.file} | ${s.route} | ${s.width} | ${s.theme} | ${s.part} | ${s.shows.join('; ').replace(/\|/g, '/').slice(0, 160)} |`), ''] : [];
    }),
  ].join('\n'),
);
clash.forEach((c) => console.log(`FAIL ${c}`));
console.log(`sheets: ${index.length} written, ${sheets.length} in the index, ${Math.round((Date.now() - started) / 1000)}s. ${join(DIR, 'INDEX.md')}`);
process.exitCode = clash.length ? 1 : 0;
