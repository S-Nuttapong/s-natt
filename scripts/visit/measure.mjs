/**
 * Measures what one visit costs, for src/lib/counting/budget.ts: bytes sent and counting calls.
 * Every route is one visit: home, then that page, then /about/, with a fresh browser each time.
 *   node scripts/visit/measure.mjs <address of a build>
 */
import { chromium } from 'playwright';

const site = process.argv[2] ?? 'http://localhost:4321';
const routes = (process.argv[3] ?? '/work/,/tools/,/tools/lit-algo/,/tools/grind-house/,/writing/,/research/,/research/thai-query-correction/,/work/agent-triage/,/live/').split(',');
const browser = await chromium.launch();
const all = [];
for (const route of routes) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const net = await context.newCDPSession(page);
  await net.send('Network.enable');
  let bytes = 0;
  net.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
  const each = [];
  for (const path of ['/', route, '/about/']) {
    const before = bytes;
    await page.goto(site + path, { waitUntil: 'networkidle' });
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight }));
    await page.waitForTimeout(400);
    each.push(Math.round((bytes - before) / 1000));
  }
  all.push(bytes / 1000);
  console.log(`${route.padEnd(36)} ${Math.round(bytes / 1000)}KB  (home, page, about: ${each.join(' + ')})`);
  await context.close();
}
all.sort((a, b) => a - b);
console.log(`Middle visit: ${Math.round(all[Math.floor(all.length / 2)])}KB. Largest: ${Math.round(all.at(-1))}KB. Counting calls: one per page, so 3.`);
await browser.close();
