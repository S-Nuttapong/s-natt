// Records one real run of the finished page, for visitors whose browser can't run the model.
// Usage: node src/grind/record.mjs <address of the page> <folder for the browser profile>
// It opens a visible Google Chrome, presses the button, and saves what the page did, unedited.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const [url, profile] = process.argv.slice(2);
const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: false, viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
await page.goto(url);
const done = page.evaluate(() => new Promise((ok) => document.querySelector('#grind').addEventListener('grind:done', (e) => ok(e.detail), { once: true })));
await page.click('[data-go]');
const run = await done;
const gpu = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
});
const card = /Renderer: ([^,)]+)/.exec(gpu)?.[1] ?? gpu;
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
const browser = `Chrome ${context.browser()?.version() ?? (await page.evaluate(() => /Chrome\/(\S+)/.exec(navigator.userAgent)?.[1]))}`;
writeFileSync('public/data/grind-run.json', `${JSON.stringify({ date, browser, gpu: card, ...run }, null, 1)}\n`);
console.log(date, browser, card, run.model, `${run.points.length} points, loaded in ${run.loadMs}ms`);
console.log(await page.textContent('[role=status]'));
await context.close();
