// Pushes every control on every page to its limits: slider ends, empty boxes, wild numbers, 2,000
// and 5,000 rows, a 5,000-letter word, Thai text and pasted HTML. After each push it fails on script
// errors, NaN or undefined in the text, pasted HTML that became real HTML, anything past the edge
// of the page, text on text, and answers that take over a second.
// It never sends a form and never presses a button that downloads a model.
//
//   node scripts/qa/controls.mjs <folder or url> [--route=/tools/lit-algo/] [--width=390,1280]
//                                [--browser=webkit] [--jobs=4] [--notes] [--json=file]
import * as playwright from 'playwright';
import { args, findRoutes, geometry, openPage, openSite, pickRoutes, pool, Report, stories, usage, visit, widths } from './lib.mjs';

const flags = args();
if (!flags._[0]) usage(import.meta.url);
const SLOW = 1000;
// Drawing thousands of lines in a text box is the browser's own work, not the page's.
const SLOW_TEXT = 3000;
const rows = (n, seed = 0) => ['id,rain_mm,temp,yield', ...Array.from({ length: n }, (_, i) => `r${i + seed},${i % 97},${(i % 31) + 0.5},${i % 7}`)].join('\n');
const HTML = '<img src=x onerror="window.__qaRan=1"><b class="qa-mark">bold</b><script>window.__qaRan=1</script>"\'&amp;';
// Pairs, because a page can compare two boxes. The first goes in the first box, and so on.
const TEXTS = {
  empty: ['', ''],
  'only spaces': ['   \n \n', '\t'],
  'one box empty': [rows(3), ''],
  'headings only': ['a,b,c', 'a,b,c'],
  '2,000 rows': [rows(2000), rows(2000, 1000)],
  '5,000 rows': [rows(5000), rows(5000)],
  'a 5,000-letter word': ['x'.repeat(5000), 'x'.repeat(5000)],
  'a very long row': [`${'word '.repeat(2000)},1,2`, `${'word '.repeat(2000)},1,2`],
  Thai: ['จังหวัด,ฝน,ผลผลิต\nขอนแก่น,๘๑๒,3\nสินเชื่อดอกเบี้ยเงินเดือนพนักงานบริษัท,1,2', 'จังหวัด,ฝน,ผลผลิต\nขอนแก่น,๘๑๒,3\nสินเชื่อดอกเบี้ยเงินเดือนพนักงานบริษัท,1,3'],
  'pasted HTML': [`${HTML},1,2`, `${HTML},1,2`],
  'odd characters': ['\u0000,\u202E,🙂🙂🙂\n"a ""b"" c",1,2', '\u0000,\u202E,🙂🙂🙂\n"a ""b"" c",1,2'],
};
const NUMBERS = ['', '0', '-5', '1', '1.5', '1e9', '99999999999999999999', '0.0000001'];
// Pressing these would download a model, send something, or leave the page.
const NEVER = /download|\d ?[GM]B\b|\bsend\b|submit/i;

const site = await openSite(flags._[0], flags);
const report = new Report('controls', flags);
const browser = await playwright[flags.browser ?? 'chromium'].launch();
const { pages } = await findRoutes(site);
const jobs = pickRoutes(pages, flags).flatMap((route) => widths(flags, [390, 1280]).map((width) => ({ route, width })));
let pushes = 0;

/** Marks every control with a number and the box it belongs to, so they can be found again. */
function survey() {
  const box = (e) => e.closest('form') ?? e.closest('[data-demo],.demo') ?? e.closest('section,.b,article,main') ?? document.body;
  const boxes = [];
  const out = [];
  let id = 0;
  for (const e of document.querySelectorAll('main input,main textarea,main select,main button,main summary')) {
    if (!e.checkVisibility({ visibilityProperty: true }) || e.disabled || e.type === 'hidden') continue;
    if (e.getBoundingClientRect().right <= 0) continue; // the trap field for bots
    const b = box(e);
    if (!boxes.includes(b)) boxes.push(b);
    e.dataset.qa = String(id);
    const tag = e.tagName.toLowerCase();
    const label = (e.labels?.[0]?.textContent || e.getAttribute('aria-label') || e.textContent || e.id || '').trim().replace(/\s+/g, ' ').slice(0, 50);
    out.push({ id: id++, box: boxes.indexOf(b), kind: tag === 'input' ? e.type : tag, label, form: Boolean(e.form), submit: Boolean(e.form) && (e.type === 'submit' || tag === 'button') && e.type !== 'button', min: e.min, max: e.max });
  }
  return out;
}

/** Words that only appear when something went wrong, counted so that a page may explain "NaN" itself. */
function wrong() {
  const text = document.body.innerText;
  const values = [...document.querySelectorAll('svg *, i, [style]')].map((e) => `${e.getAttribute('style') ?? ''} ${e.getAttribute('width') ?? ''} ${e.getAttribute('height') ?? ''} ${e.getAttribute('d') ?? ''} ${e.getAttribute('x') ?? ''} ${e.getAttribute('y') ?? ''}`).join(' ');
  const count = (s, re) => (s.match(re) ?? []).length;
  return {
    NaN: count(text, /\bNaN\b/g) + count(values, /NaN/g),
    undefined: count(text, /\bundefined\b/g) + count(values, /undefined/g),
    Infinity: count(text, /-?\bInfinity\b/g) + count(values, /Infinity/g),
    '[object': count(text, /\[object /g),
    'null value': count(text, /(^|\s)null(\s|%|$)/gm),
  };
}

await pool(jobs, Number(flags.jobs ?? 4), async ({ route, width }) => {
  const where = `${route} ${width}px`;
  const { page, log, context, close } = await openPage(browser, site, { width });
  await context.route('**/*', (r) => (r.request().method() === 'GET' || /\/api\//.test(r.request().url()) ? r.fallback() : r.abort()));
  try {
    await visit(page, site.base + route);
    await stories(page, true);
    let controls = await page.evaluate(survey);
    if (!controls.length) return void report.note('no-controls', where, 'nothing to push here');
    const base = await page.evaluate(wrong);
    // The clock starts when the page hears about a change, so the time to type a long text doesn't count.
    await page.evaluate(() => ['input', 'click', 'keydown'].forEach((t) => document.addEventListener(t, () => (window.__qaFrom = performance.now()), true)));
    // On some Macs, Playwright's WebKit sends mouse clicks to the wrong place, so it uses keys there.
    const press = (c) => (flags.browser === 'webkit' ? at(c).press(/^(checkbox|radio)$/.test(c.kind) ? 'Space' : 'Enter') : at(c).click({ timeout: 5000 }));
    /** A run in progress may lock the controls. It has to offer a way out, and then unlock them. */
    const unlock = async (c) => {
      const off = () => at(c).evaluate((e) => e.disabled || e.getAttribute('aria-disabled') === 'true');
      if (!(await off())) return;
      const out = page.locator('main button:visible:enabled').filter({ hasText: /skip to the end|cancel|stop/i }).first();
      if (await out.count()) await out.press('Enter');
      for (let i = 0; i < 50; i++) {
        if (!(await off())) return;
        await page.waitForTimeout(100);
      }
      throw new Error('stays switched off, and nothing on the page switches it back on');
    };
    /** Long texts are put in at once, like a paste. Typing them takes seconds. */
    const enter = (c, text) =>
      text.length < 200
        ? at(c).fill(text)
        : at(c).evaluate((e, v) => {
            e.value = v;
            e.dispatchEvent(new Event('input', { bubbles: true }));
          }, text);
    const start = await page.evaluate(geometry, { typed: true });
    const known = new Set([...start.sideways, ...start.overlap, ...start.cut].map((s) => s.replace(/\d+/g, '#')));
    const at = (c) => page.locator(`[data-qa="${c.id}"]`);
    /** A demo may redraw its buttons. The marks are then set again, in the same order. */
    const there = async (c) => {
      if (await at(c).count()) return true;
      const again = await page.evaluate(survey);
      return again.some((x) => x.id === c.id && x.kind === c.kind && x.label === c.label);
    };

    /** Does one thing, then looks for damage. */
    const push = async (what, act, slow = SLOW) => {
      pushes++;
      const before = log.errors.length;
      let ms;
      try {
        await page.evaluate(() => void (window.__qaFrom = 0));
        await act();
        ms = await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(window.__qaFrom ? performance.now() - window.__qaFrom : 0), 0))));
      } catch (e) {
        return report.fail('stuck', where, `${what}: ${String(e.message).split('\n')[0]}`);
      }
      const bad = [];
      const add = (check, text) => bad.push([check, `${what}: ${text}`]);
      if (ms > slow) add('slow', `took ${Math.round(ms)}ms`);
      log.errors.slice(before).forEach((e) => add('error', e));
      const now = await page.evaluate(wrong);
      for (const k of Object.keys(now)) if (now[k] > base[k]) add('bad-value', `the page shows ${k}`);
      if (await page.evaluate(() => Boolean(window.__qaRan) || document.querySelector('.qa-mark') !== null)) add('html-injected', 'pasted HTML became part of the page');
      // Look when the movement is over, but don't wait for something that never stops.
      await page.evaluate(async () => {
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 50));
          if (!document.getAnimations().some((a) => a.playState === 'running')) return;
        }
      });
      const g = await page.evaluate(geometry, { typed: true });
      for (const [check, items] of [['sideways', g.sideways], ['overlap', g.overlap], ['cut-off', g.cut]])
        for (const d of items) if (!known.has(d.replace(/\d+/g, '#'))) add(check, d);
      if (bad.length) bad.forEach(([c, d]) => report.fail(c, where, d));
      else report.ok();
    };

    const say = (c) => `${c.kind} “${c.label}”`;
    for (const c of controls.filter((c) => c.kind === 'range')) {
      for (const [name, v] of [['lowest', c.min || '0'], ['highest', c.max || '100']])
        await push(`${say(c)} at its ${name}`, () => at(c).fill(v));
      await push(`${say(c)} with the arrow, Home and End keys`, async () => {
        await at(c).focus();
        for (const k of ['Home', 'ArrowLeft', 'ArrowRight', 'End', 'ArrowRight', 'PageDown']) await page.keyboard.press(k);
      });
    }

    for (const b of new Set(controls.map((c) => c.box))) {
      const mine = controls.filter((c) => c.box === b);
      const buttons = () => mine.filter((c) => c.kind === 'button' && !c.submit && !NEVER.test(c.label));
      const pressAll = async (what) => {
        for (const c of buttons()) if (await there(c)) {
          await push(`${what}, then “${c.label}”`, async () => {
            await unlock(c);
            await press(c);
          });
          await pressNew(`${what}, “${c.label}”`);
        }
      };
      /** Buttons that only appear during a run, such as "Skip to the end". */
      const pressNew = async (what) => {
        for (let i = 0; i < 6; i++) {
          const fresh = page.locator('main button:not([data-qa]):visible:enabled').first();
          if (!(await fresh.count())) return;
          const label = (await fresh.innerText()).trim();
          await fresh.evaluate((e) => (e.dataset.qa = 'seen'));
          if (!NEVER.test(label)) await push(`${what}, then “${label}”`, () => page.locator('[data-qa=seen]').last().press('Enter'));
        }
      };
      const typing = mine.filter((c) => /^(text|search|textarea|email|url|tel)$/.test(c.kind));
      if (typing.length)
        for (const [name, pair] of Object.entries(TEXTS)) {
          await push(`${name} in ${typing.length > 1 ? 'the boxes' : say(typing[0])}`, async () => {
            for (const [i, c] of typing.entries()) await enter(c, c.kind === 'textarea' ? pair[i % 2] : pair[i % 2].replace(/\n/g, ' '));
          }, SLOW_TEXT);
          await pressAll(name);
        }
      const numbers = mine.filter((c) => c.kind === 'number');
      for (const c of numbers) {
        const was = await at(c).inputValue();
        for (const v of NUMBERS) await push(`${say(c)} set to ${v || 'nothing'}`, () => at(c).fill(v));
        await at(c).fill(was);
      }
      for (const v of numbers.length ? NUMBERS : [])
        await push(`all numbers set to ${v || 'nothing'}`, async () => {
          for (const c of numbers) await at(c).fill(v);
        });
      for (const c of mine.filter((c) => c.kind === 'select')) {
        const all = await at(c).locator('option').count();
        for (let i = 0; i < all; i++) await push(`${say(c)} option ${i + 1}`, () => at(c).selectOption({ index: i }));
      }
      for (const c of mine.filter((c) => c.kind === 'checkbox' || c.kind === 'radio')) if (await there(c))
          await push(`${say(c)} pressed`, async () => {
            await unlock(c);
            await press(c);
          });
      if (!typing.length) {
        for (let round = 1; round <= 2; round++) await pressAll(`press ${round}`);
        // Ten quick presses: old answers must not pile up.
        for (const c of buttons().slice(0, 4))
          if (await there(c))
            await push(`“${c.label}” pressed 10 times fast`, async () => {
              await unlock(c);
              for (let i = 0; i < 10 && (await there(c)); i++) await (flags.browser === 'webkit' ? at(c).press('Enter') : at(c).click({ timeout: 5000, force: true }));
            });
      }
      controls = controls.filter((c) => c.box !== b);
    }
    log.failed.forEach((f) => report.fail('request', where, f));
  } catch (e) {
    report.fail('broken', where, String(e.message).split('\n')[0]);
  } finally {
    await close();
  }
});

await browser.close();
site.close();
report.extra = { base: site.base, pushes };
console.log(`${pushes} pushes on ${jobs.length} views`);
report.end();
