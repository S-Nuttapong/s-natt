// Accessibility: axe with the WCAG 2.2 AA rules on every page, in both themes, with stories closed
// and open, plus a walk through each page with the Tab key. The walk fails when something that can
// be used can't be reached, traps the keyboard, hides behind the header, or doesn't show focus.
// The 2023 slides are frozen and not checked.
//
//   node scripts/qa/a11y.mjs <folder or url> [--route=/work/] [--width=390,1280] [--theme=dark]
//                            [--only=axe|keys] [--jobs=4] [--notes] [--json=file]
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from 'playwright';
import { args, findRoutes, LOST, openPage, openSite, pickRoutes, pool, Report, stories, themes, usage, visit, widths } from './lib.mjs';

const flags = args();
if (!flags._[0]) usage(import.meta.url);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
// Heading order isn't a WCAG rule, but Lighthouse takes points off for it.
const RULES = { runOnly: { type: 'tag', values: TAGS }, rules: { 'heading-order': { enabled: true } } };

const site = await openSite(flags._[0], flags);
const report = new Report('a11y', flags);
const browser = await chromium.launch();
const { pages } = await findRoutes(site);
const jobs = pickRoutes([...pages, LOST], flags).flatMap((route) => widths(flags, [390, 1280]).flatMap((width) => themes(flags).map((theme) => ({ route, width, theme }))));

async function axe(page, where) {
  const { violations, incomplete } = await new AxeBuilder({ page }).options(RULES).analyze();
  if (!violations.length) report.ok();
  for (const v of violations) for (const n of v.nodes.slice(0, 5)) report.fail(`axe ${v.id}`, where, `${v.help}: ${n.target.join(' ')} ${n.any[0]?.message ?? n.all[0]?.message ?? ''}`.slice(0, 320));
  for (const v of incomplete) report.note(`axe ${v.id}`, where, `look by hand: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')}`);
}

/** Lists what the Tab key should reach, and remembers how each looks without focus. */
function prepare() {
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''} “${(e.getAttribute('aria-label') || e.textContent || e.labels?.[0]?.textContent || e.name || '').trim().replace(/\s+/g, ' ').slice(0, 40)}”`;
  const look = (s) => [s.boxShadow, s.backgroundColor, s.color, s.borderColor, s.borderWidth, s.textDecoration].join('|');
  const can = 'a[href],button,input,select,textarea,summary,iframe,audio[controls],video[controls],[contenteditable=""],[contenteditable=true],[tabindex]';
  const all = [...document.querySelectorAll(can)].filter(
    (e) =>
      !e.disabled &&
      e.type !== 'hidden' &&
      e.tabIndex >= 0 &&
      !e.closest('[inert]') &&
      e.checkVisibility({ visibilityProperty: true }) &&
      e.getClientRects().length &&
      (e.tagName !== 'SUMMARY' || e.parentElement.querySelector('summary') === e) &&
      !(e.type === 'radio' && !e.checked && e.name && document.querySelector(`input[type=radio][name="${CSS.escape(e.name)}"]:checked`)),
  );
  window.__walk = { all, before: all.map((e) => look(getComputedStyle(e))), look, name };
  // Something that looks clickable but is no link, button or label can't be used by keyboard.
  const odd = [...document.querySelectorAll('body *')].filter((e) => {
    if (e instanceof SVGElement && !(e instanceof SVGSVGElement)) return false;
    if (getComputedStyle(e).cursor !== 'pointer' || getComputedStyle(e.parentElement).cursor === 'pointer') return false;
    const usable = `${can.replace('[tabindex]', '[tabindex]:not([tabindex="-1"])')},label`;
    return !e.closest(usable) && !e.querySelector(usable) && e.checkVisibility();
  });
  const hiddenButtons = [...document.querySelectorAll('button,a[href]')].filter((e) => !e.disabled && e.tabIndex < 0 && e.checkVisibility() && !e.closest('[inert],[aria-hidden=true]') && !e.closest('[role=tablist],[role=radiogroup],[role=listbox]'));
  return {
    names: all.map(name),
    odd: odd.slice(0, 5).map(name),
    skipped: hiddenButtons.slice(0, 5).map(name),
    order: all.filter((e) => e.tabIndex > 0).map(name),
  };
}

/** Describes what has focus now. */
function inspectFocus() {
  const e = document.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  const { all, before, look, name } = window.__walk;
  const i = all.indexOf(e);
  const s = getComputedStyle(e);
  const r = e.getClientRects()[0] ?? e.getBoundingClientRect();
  const x = Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(r.width / 2, 60)));
  // A tall box may be partly below the screen. What counts is that a readable part of it shows.
  const [from, to] = [Math.max(0, r.top), Math.min(innerHeight, r.bottom)];
  const y = from + Math.min((to - from) / 2, 40);
  const top = document.elementFromPoint(x, Math.min(innerHeight - 1, Math.max(0, y)));
  const inView = to - from >= Math.min(12, r.height) && r.right > 0 && r.left < innerWidth;
  const covered = inView && top && !(e === top || e.contains(top) || top.contains(e) || [...(e.labels ?? [])].some((l) => l.contains(top)));

  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    cv.clearRect(0, 0, 1, 1);
    cv.fillStyle = c;
    cv.fillRect(0, 0, 1, 1);
    return cv.getImageData(0, 0, 1, 1).data;
  };
  const light = (c) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  let behind;
  for (let p = e.parentElement; p && !behind; p = p.parentElement) {
    const c = rgba(getComputedStyle(p).backgroundColor);
    if (c[3] > 250) behind = c;
  }
  const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1;
  let contrast = 21;
  let cut = 0;
  if (outline && s.outlineStyle !== 'auto') {
    const [a, b] = [light(rgba(s.outlineColor)), light(behind ?? rgba(getComputedStyle(document.body).backgroundColor))];
    contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const grow = Math.max(0, parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth) / 2);
    const box = e.getBoundingClientRect();
    if (e.closest('header')) cut = [box.left - grow < 0, box.right + grow > innerWidth, box.top - grow < 0].filter(Boolean).length;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      const b2 = p.getBoundingClientRect();
      if (o.overflowX === 'visible' && o.overflowY === 'visible') continue;
      cut = Math.max(cut, [box.left - grow < b2.left, box.right + grow > b2.right, box.top - grow < b2.top, box.bottom + grow > b2.bottom].filter(Boolean).length);
    }
  }
  return { i, name: name(e), inView, covered: covered ? name(top) : '', shown: outline || (i >= 0 && look(s) !== before[i]), contrast: Math.round(contrast * 100) / 100, cut };
}

async function keys(page, where) {
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  const plan = await page.evaluate(prepare);
  plan.odd.forEach((n) => report.fail('mouse-only', where, `${n} looks clickable but takes no keyboard focus`));
  plan.skipped.forEach((n) => report.fail('unreachable', where, `${n} has a negative tabindex`));
  plan.order.forEach((n) => report.fail('tab-order', where, `${n} has a positive tabindex`));
  const reached = new Set();
  let last;
  let stuck = 0;
  for (let k = 0; k < plan.names.length + 20; k++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(inspectFocus);
    if (!f) {
      if (k === 0) continue;
      break;
    }
    const key = `${f.i} ${f.name}`;
    if (key === last && ++stuck > 1) {
      report.fail('trap', where, `Tab doesn’t leave ${f.name}`);
      break;
    }
    if (key !== last) stuck = 0;
    last = key;
    if (f.i >= 0 && reached.has(f.i)) {
      if (reached.size >= plan.names.length || f.i === 0) break;
      report.fail('trap', where, `Tab goes back to ${f.name} before reaching the end`);
      break;
    }
    if (f.i >= 0) reached.add(f.i);
    if (!f.inView) report.fail('focus-hidden', where, `${f.name} has focus outside the screen`);
    else if (f.covered) report.fail('focus-hidden', where, `${f.name} is behind ${f.covered}`);
    if (!f.shown) report.fail('focus-invisible', where, `${f.name} looks the same with focus`);
    else if (f.contrast < 3) report.fail('focus-invisible', where, `${f.name}: focus ring has contrast ${f.contrast}, needs 3`);
    if (f.cut >= 2) report.fail('focus-invisible', where, `${f.name}: ${f.cut} sides of the focus ring are cut off`);
    else if (f.cut) report.note('focus-ring', where, `${f.name}: ${f.cut} side(s) of the focus ring cut off`);
  }
  const missed = plan.names.filter((_, i) => !reached.has(i));
  missed.slice(0, 5).forEach((n) => report.fail('unreachable', where, `Tab never reaches ${n}`));
  if (!missed.length) report.ok(plan.names.length);
}

await pool(jobs, Number(flags.jobs ?? 4), async ({ route, width, theme }) => {
  const where = `${route} ${width}px ${theme}`;
  const { page, close } = await openPage(browser, site, { width, theme, motion: 'reduce' });
  try {
    await visit(page, site.base + route);
    if (flags.only !== 'keys') await axe(page, `${where} closed`);
    const n = await stories(page, true);
    if (n && flags.only !== 'keys') await axe(page, `${where} open`);
    if (flags.only !== 'axe') await keys(page, where);
  } catch (e) {
    report.fail('broken', where, String(e.message).split('\n')[0]);
  }
  await close();
});

await browser.close();
site.close();
report.extra = { base: site.base, pages: pages.length, views: jobs.length };
report.end();
