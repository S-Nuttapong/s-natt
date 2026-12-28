// node scripts/qa/systems.mjs URL
// Comparison PNGs: reference on the left, site on the right.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, firefox, webkit } from 'playwright';
import sharp from 'sharp';
import { pool } from './lib.mjs';

const base = process.argv[2];
assert(/^https?:\/\//.test(base), 'Usage: node scripts/qa/systems.mjs URL');
const slugs = ['lit-algo', 'grind-house', 'thai-typo-fixer', 'ai-result', 'work-sorter', 'this-site'];
const widths = [320, 360, 390, 430, 700, 820, 1000, 1100, 1280, 1440];
const modes = ['now', 'later'];
const reference = new URL('../../.private/update-4/reference.html', import.meta.url);
const screens = new URL('screens/', reference);
const compare = existsSync(reference);
await mkdir(screens, { recursive: true });
if (!compare) console.warn('No reference.html; saving site screenshots only.');
let failures = 0, layouts = 0, scans = 0, shots = 0;
function fail(where, message) {
  failures++;
  console.error(`${where}: ${message}`);
}

// Measure the painted SVG and actual text runs, independently of the build-time router.
function readable(root, mode) {
  const errors = new Set();
  const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility === 'visible';
  const all = (q) => [...root.querySelectorAll(q)].filter(visible);
  const layers = all('.layer');
  if (layers.length !== 1 || layers[0].dataset.mode !== mode) return ['wrong visible layer'];
  const board = root.querySelector('.board').getBoundingClientRect();
  if (document.documentElement.scrollWidth > innerWidth + 1) errors.add('page scrolls horizontally');
  const outside = (r, b) => r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
  const boxes = [];
  for (const box of root.querySelectorAll('.box')) {
    const { id, in: when } = box.dataset;
    if (!!visible(box) !== (when === mode || when === 'both')) errors.add(`${id} wrong visibility`);
    if (!visible(box)) continue;
    const rect = box.getBoundingClientRect();
    if (outside(rect, board)) errors.add(`${id} outside board`);
    if (when === 'later' && getComputedStyle(box).borderTopStyle !== 'dashed') errors.add(`${id} missing plan border`);
    for (const other of boxes) {
      const b = other.rect;
      if (rect.left < b.right && rect.right > b.left && rect.top < b.bottom && rect.bottom > b.top) errors.add(`${id} overlaps ${other.id}`);
    }
    boxes.push({ id, rect });
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      range.selectNodeContents(walker.currentNode);
      if ([...range.getClientRects()].some((r) => outside(r, rect))) errors.add(`${id} text overflow`);
    }
    if (box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1) errors.add(`${id} content overflow`);
  }
  const lines = all('.layer svg polyline');
  if (!boxes.length || !lines.length || lines.length !== all('.layer .tip').length) errors.add('missing boxes, arrows or tips');
  if (!all('.steps-list button').length || all('.steps-list button').length !== all('polyline[data-step]').length) errors.add('missing numbered steps');
  const segments = [];
  for (const [i, line] of lines.entries()) {
    const matrix = line.getScreenCTM();
    const points = Array.from(line.points, (p) => p.matrixTransform(matrix));
    const name = line.dataset.step ? `step ${line.dataset.step}` : `arrow ${i + 1}`;
    // Endpoints may touch borders. Allow subpixel rounding of percentages.
    for (const p of [points[0], points.at(-1)]) {
      if (!p || !boxes.some(({ rect: r }) => p.x >= r.left - 1 && p.x <= r.right + 1 && p.y >= r.top - 1 && p.y <= r.bottom + 1)) {
        errors.add(`${name} detached`);
      }
    }
    for (const [j, b] of points.slice(1).entries()) {
      const a = points[j];
      const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x);
      const top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
      if (left !== right && top !== bottom) errors.add(`${name} not orthogonal`);
      for (const { id, rect: r } of boxes) {
        if (right > r.left + 0.5 && left < r.right - 0.5 && bottom > r.top + 0.5 && top < r.bottom - 0.5) errors.add(`${name} through ${id}`);
      }
      // Shared forks are valid. Only intersections inside both segments cross.
      for (const s of segments) {
        if (s.i !== i && (left === right) !== (s.left === s.right) && right > s.left && left < s.right && bottom > s.top && top < s.bottom) {
          errors.add(`${name} crosses ${s.name}`);
        }
      }
      segments.push({ i, name, left, right, top, bottom });
    }
  }
  return [...errors];
}

async function matrix(page, sys, slug) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const mode of modes) {
      await sys.locator(`.switch [value=${mode}]`).check();
      const outputs = new Set();
      for (const fraction of [0, 0.5, 1]) {
        const where = `${slug} ${width}px ${mode} ${fraction * 100}%`;
        const value = await sys.evaluate((root, f) => {
          const input = root.querySelector('input[type=range]');
          input.valueAsNumber = Number(input.min) + (input.max - input.min) * f;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          const output = root.querySelector('output').textContent.trim();
          return output === input.getAttribute('aria-valuetext') ? output : '';
        }, fraction);
        if (!value || outputs.has(value)) fail(where, 'slider output or aria-valuetext did not update');
        outputs.add(value);
        if (mode === 'later' && fraction === 0 && !/I wouldn[’']t build this yet/.test(await sys.locator('.verdict strong').innerText())) fail(where, 'missing small-load verdict');
        for (const error of await sys.evaluate(readable, mode)) fail(where, error);
        layouts++;
      }
    }
  }
}

async function capture(page, ref, name) {
  const screenshot = (p) => p.screenshot({ fullPage: true, animations: 'disabled' });
  const path = fileURLToPath(new URL(`${name}.png`, screens));
  if (ref) {
    const images = await Promise.all([ref, page].map(screenshot));
    const [a, b] = await Promise.all(images.map((img) => sharp(img).metadata()));
    const create = { width: a.width + b.width + 8, height: Math.max(a.height, b.height), channels: 3, background: '#888' };
    await sharp({ create }).composite([{ input: images[0], left: 0, top: 0 }, { input: images[1], left: a.width + 8, top: 0 }]).png().toFile(path);
  } else await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  shots++;
}

async function views(page, sys, slug) {
  const ref = compare ? await page.context().newPage() : null;
  if (ref) {
    await ref.goto(`${reference}#/systems/${slug}/`);
    await ref.locator(`#sys-${slug}.js`).waitFor();
  }
  for (const width of [390, 1280]) {
    for (const colorScheme of ['light', 'dark']) {
      await Promise.all([page, ref].filter(Boolean).map(async (p) => {
        await p.setViewportSize({ width, height: 900 });
        await p.emulateMedia({ colorScheme });
      }));
      for (const mode of modes) {
        const name = `${slug}-${width}-${colorScheme}-${mode}`;
        await Promise.all([page, ref].filter(Boolean).map(async (p) => {
          const section = p.locator(`#sys-${slug}`);
          await section.locator(`.switch [value=${mode}]`).check();
          await section.locator(`.layer[data-mode=${mode}]:visible`).waitFor();
          await p.mouse.move(0, 0);
          await p.evaluate(async () => {
            scrollTo({ top: 0, behavior: 'instant' });
            await document.fonts.ready;
          });
        }));
        await capture(page, ref, name);
        const { violations } = await new AxeBuilder({ page }).analyze();
        scans++;
        for (const v of violations) fail(name, `axe ${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`);
      }
    }
  }
  await ref?.close();
}

async function mouse(page, sys) {
  await sys.locator('.play').click();
  assert.equal(await sys.locator('.play').innerText(), 'Pause');
  await sys.locator('.dot').waitFor();
  await sys.locator('.play').click();
  await sys.locator('.next').click();
  const current = sys.locator('.steps-list:visible [aria-current=step]');
  assert.equal(await current.getAttribute('data-step'), '2');
  await sys.locator('.back').click();
  assert.equal(await current.getAttribute('data-step'), '1');
  const steps = sys.locator('.steps-list:visible button');
  await steps.last().click();
  assert.equal(await current.getAttribute('data-step'), String(await steps.count()));
  await sys.locator('.dot').waitFor({ state: 'hidden' });
  await sys.locator('.switch [value=later]').click();
  assert.equal(new URL(page.url()).hash, '#plan');
  assert.equal(await current.count(), 0);
  await page.reload();
  await sys.locator('.switch [value=later]:checked').waitFor();
  await sys.locator('.switch [value=now]').click();
  assert.equal(new URL(page.url()).hash, '');
}

async function phone(page, sys) {
  await sys.locator('.switch [value=now]').focus();
  await page.keyboard.press('ArrowRight');
  assert(await sys.locator('.switch [value=later]').isChecked());
  assert(await sys.locator('.layer[data-mode=later][data-on=phone]').isVisible());
  assert(await sys.locator('.play').isHidden());
  await page.keyboard.press('Tab');
  assert(await sys.locator('input[type=range]:focus').count());
  await page.keyboard.press('Home');
  const min = await sys.locator('output').innerText();
  await page.keyboard.press('End');
  assert.notEqual(await sys.locator('output').innerText(), min);
  await sys.locator('.next').press('Enter');
  assert(await sys.locator('.caption').isVisible());
  assert(await sys.locator('.dot').isHidden());
  assert.equal(await sys.locator('.board').evaluate((b) => b.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length), 0);
  const planned = sys.locator('.box[data-in=later]').first();
  await planned.press('Space');
  assert.equal(await sys.locator('.words .plan').innerText(), 'Not built. This is a plan.');
  assert.equal(await sys.locator('.about').evaluate((e) => getComputedStyle(e).position), 'fixed');
  await page.keyboard.press('Escape');
  assert(await sys.locator('.about').isHidden());
  assert(await planned.evaluate((e) => e === document.activeElement));
  await sys.locator('.switch [value=now]').tap();
  const box = sys.locator('.box:visible').first();
  await box.tap();
  assert.equal(await sys.locator('.words h3').innerText(), await box.locator('.t').innerText());
  await sys.locator('.close').tap();
  assert(await sys.locator('.walk').isVisible());
}

async function noScript(page, sys) {
  assert.equal(await page.locator('.sys.js').count(), 0);
  for (const mode of modes) {
    await sys.locator(`.switch [value=${mode}]`).check();
    assert(await sys.locator(`.aim[data-mode=${mode}]`).isVisible());
    assert(await sys.locator(`.layer[data-mode=${mode}]:visible svg`).isVisible());
    assert(await sys.locator(`.steps-list[data-mode=${mode}]`).isVisible());
    assert(await sys.locator(`.box[data-in=${mode === 'now' ? 'later' : 'now'}]:visible`).count() === 0);
    assert(await sys.locator('.box:visible').count());
  }
  await sys.locator('.why:not(.parts) summary').click();
  assert(await sys.locator('.why table').isVisible());
  await sys.locator('.parts summary').click();
  const ids = (q) => sys.locator(q).evaluateAll((els) => els.map((e) => e.dataset.id ?? e.dataset.about).sort());
  assert.deepEqual(await ids('.parts article:visible'), await ids('.box'));
}

async function run(browser, slug, test) {
  const where = `${browser.browserType().name()} ${slug} ${test.name}`;
  const context = await browser.newContext({
    viewport: { width: test === phone || test === noScript ? 390 : 1280, height: 844 },
    hasTouch: test === phone, javaScriptEnabled: test !== noScript,
    reducedMotion: test === mouse || test === views ? 'no-preference' : 'reduce',
  });
  context.setDefaultTimeout(6000);
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => fail(where, error.message));
    const response = await page.goto(new URL(`/systems/${slug}/`, base).href);
    assert(response.ok(), `HTTP ${response.status()}`);
    const sys = page.locator(`.sys#sys-${slug}[data-slug="${slug}"]${test === noScript ? '' : '.js'}`);
    await sys.waitFor();
    assert.equal(await page.locator('.sys').count(), 1);
    // Firefox with scripting disabled cannot settle a page-side promise.
    // Check font readiness from the runner, including in the no-script pass.
    const deadline = Date.now() + 6000;
    while (await page.evaluate(() => document.fonts.status) !== 'loaded') {
      assert(Date.now() < deadline, 'fonts did not finish loading');
      await page.waitForTimeout(50);
    }
    await test(page, sys, slug);
  } catch (error) {
    fail(where, error.message);
  } finally {
    await context.close();
  }
}

for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch();
  try {
    const tests = engine === chromium ? [matrix, views, mouse, phone, noScript] : [mouse, phone, noScript];
    await pool(slugs, 2, async (slug) => {
      for (const test of tests) await run(browser, slug, test);
      console.log(`${engine.name()} ${slug} checked`);
    });
  } finally {
    await browser.close();
  }
}
console.log(`${layouts} layouts, ${scans} axe scans, ${shots} screenshots, ${failures} failures`);
if (failures) process.exitCode = 1;
