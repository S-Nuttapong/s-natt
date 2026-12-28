/**
 * The hourly test visit. Opens the site in a real browser, runs every tool, and fails if one
 * doesn't answer. It never downloads the AI model and never counts itself on /live/.
 *
 *   node scripts/visit/visit.mjs [address]          visit (default https://s-natt.dev)
 *   node scripts/visit/visit.mjs [address] --ready  only ask whether the rebuilt site is there yet
 *
 * Exit code 0: everything worked, or the rebuilt site was never live. Exit code 1: something is broken twice.
 */
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const args = process.argv.slice(2);
const site = new URL(args.find((a) => !a.startsWith('--')) ?? 'https://s-natt.dev').origin;
const PAUSE = Number(process.env.VISIT_PAUSE ?? 20_000);
const LIMIT = Number(process.env.VISIT_LIMIT ?? 420_000);

const get = (path, options) => fetch(site + path, { signal: AbortSignal.timeout(20_000), ...options });
const need = (ok, message) => {
  if (!ok) throw new Error(message);
};

/**
 * The home page of the 2023 site, by three things it has and the new one doesn't.
 * This and everything about the old site can go once the rebuilt one has been live for a while.
 */
export const isOldSite = (html) => html.includes('<title>S-natt</title>') && html.includes('Working on one...') && html.includes('content="Astro v2.');

/**
 * Which site is up: 'old', 'new', or 'unknown' when nothing gives a proper answer.
 * Any 200 that isn't the old home page is the new site, however broken, and so is a home page that
 * fails while a page only the new site has still works. Everything else is asked again first.
 */
async function whichSite() {
  let last = '';
  for (let i = 0; i < 4; i++) {
    if (i) await sleep(PAUSE);
    try {
      const home = await get('/');
      if (home.status === 200) {
        if (isOldSite(await home.text())) return 'old';
        // Before launch, ask twice, in case the old site sent half a page.
        if (i || process.env.LAUNCHED !== 'false') return 'new';
        last = 'the home page isn’t the 2023 one';
      } else last = `the home page answered ${home.status}`;
      if (home.status !== 200 && (await get('/live/')).status === 200) return 'new';
    } catch (e) {
      last = e.cause?.code ?? e.message;
    }
    console.log(`No proper answer: ${last}.`);
  }
  return 'unknown';
}

/** Tools with a known right answer. Every other demo on a page is moved, and has to change. */
const ANSWERS = {
  'leak-finder': async (demo) => {
    await demo.locator('textarea').nth(0).fill('a,1,2,3\nb,4,5,6\nc,7,8,9');
    await demo.locator('textarea').nth(1).fill('b,4,5,6\nd,1,1,1');
    await demo.getByRole('button').first().click();
    return /\b1 of 2\b/;
  },
  'luck-check': async (demo) => {
    for (const [i, v] of ['1', '100', '62'].entries()) await demo.locator('input').nth(i).fill(v);
    return /\b1(\.0)?%/;
  },
  'aeo-size': async (demo) => {
    for (const [i, v] of ['20', '25', '50'].entries()) await demo.locator('input').nth(i).fill(v);
    return /1,09\d/;
  },
  thai: async (demo) => {
    await demo.locator('input').first().fill('สินค้');
    return /สินค้า/;
  },
};

async function move(demo) {
  const range = demo.locator('input[type=range]').first();
  if (await range.count()) {
    await range.focus();
    await range.press('ArrowRight');
    return;
  }
  const other = demo.locator('button[aria-pressed=false]').first();
  await ((await other.count()) ? other : demo.getByRole('button').first()).click();
}

const look = (demo) => demo.evaluate((el) => el.innerText + [...el.querySelectorAll('[style],path')].map((e) => (e.getAttribute('style') ?? '') + (e.getAttribute('d') ?? '')).join());

async function until(what, test) {
  for (const end = Date.now() + 8000; Date.now() < end; await sleep(100)) if (await test()) return;
  throw new Error(what);
}

async function runDemos(page, wanted) {
  const names = await page.locator('[data-demo]').evaluateAll((all) => all.map((e) => e.dataset.demo));
  for (const name of wanted) need(names.includes(name), `the "${name}" tool is missing`);
  for (const name of new Set(names)) {
    const demo = page.locator(`[data-demo="${name}"]`).first();
    const answer = ANSWERS[name];
    if (answer) {
      const right = await answer(demo);
      await until(`the "${name}" tool gave the wrong answer`, async () => right.test(await demo.innerText()));
    } else {
      const before = await look(demo);
      await move(demo);
      await until(`the "${name}" tool didn’t react`, async () => (await look(demo)) !== before);
    }
    ran.add(name);
  }
}
const ran = new Set();

/** Pages and what has to work there. The browser fails a page on any script error by itself. */
const PAGES = {
  '/': async (page) => need((await page.locator('h1').innerText()).trim(), 'the home page has no heading'),
  '/tools/': (page) => runDemos(page, ['aeo-size']),
  '/tools/lit-algo/': (page) => runDemos(page, ['leak', 'leak-finder', 'luck-check']),
  // The AI tool is only opened. Pressing its button would download the model.
  '/tools/grind-house/': async (page) => need(await page.locator('main button:visible, main a.btn:visible').count(), 'the grind-house page has no button to press'),
  '/research/thai-query-correction/': (page) => runDemos(page, ['thai']),
  '/work/agent-triage/': (page) => runDemos(page, ['triage']),
  '/systems/this-site/': async (page) => {
    await page.locator('.sys .next').click();
    need(await page.locator('.sys .steps-list:visible [aria-current="step"]').count() === 1, 'the drawing did not advance');
    await page.locator('.sys .switch [value="later"]').check();
    need(await page.locator('.sys .aim[data-mode="later"]').isVisible(), 'the plan did not open');
  },
  '/live/': (page) => until('the live numbers didn’t load', async () => !/getting the numbers|didn’t load/i.test(await page.locator('#frame').innerText())),
};

const CHECKS = {
  'the counter answers, and refuses an empty batch': async () => {
    const r = await get('/api/count', { method: 'POST', body: '{}', headers: { origin: site } });
    need(r.status === 400, `expected 400, got ${r.status}`);
  },
  'the 2023 talk is still there': async () => {
    const r = await get('/national-coding-day/1/');
    need(r.status === 200, `got ${r.status}`);
  },
};

const traffic = { bytes: 0, requests: 0 };

async function openPage(browser, path, check) {
  // A new browser window per try, so nothing broken is carried over.
  const context = browser.contexts()[0] ?? (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }));
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const problems = [];
  try {
    const net = await context.newCDPSession(page);
    await net.send('Network.enable');
    // Fonts save traffic. The rest makes sure of two promises: no model download, and no counting itself.
    await net.send('Network.setBlockedURLs', { urls: ['*.woff2', '*/api/count*', '*huggingface.co*', '*.hf.co*', '*raw.githubusercontent.com*'] });
    net.on('Network.loadingFinished', (e) => (traffic.bytes += e.encodedDataLength));
    net.on('Network.responseReceived', (e) => e.response.fromDiskCache || traffic.requests++);
    net.on('Network.requestWillBeSent', ({ request: { url } }) => {
      if (/\/api\/count/.test(url)) problems.push('the test visit tried to count itself');
      if (/huggingface\.co|\.hf\.co/.test(url)) problems.push('the page started a model download by itself');
    });
    page.on('pageerror', (e) => problems.push(`script error: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/ERR_BLOCKED_BY_CLIENT/.test(m.text()) && problems.push(`console: ${m.text()}`));
    const r = await page.goto(site + path, { waitUntil: 'load', timeout: 30_000 });
    need(r?.status() === 200, `got ${r?.status()}`);
    await check(page);
    need(!problems.length, problems.join('; '));
  } finally {
    await page.close();
  }
}

async function attempt(names) {
  const failed = new Map();
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    for (const name of names)
      try {
        await (PAGES[name] ? openPage(browser, name, PAGES[name]) : CHECKS[name]());
        console.log(`ok      ${name}`);
      } catch (e) {
        failed.set(name, e.message.split('\n')[0]);
        console.log(`failed  ${name}: ${failed.get(name)}`);
      }
  } finally {
    await browser.close();
  }
  return failed;
}

async function main() {
  const up = await whichSite();
  // Without an answer, only an earlier run can say if the new site was live. The workflow passes that
  // on as LAUNCHED. Run by hand, no answer is a failure.
  if (args.includes('--ready') && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `ready=${up === 'new'}\nseen=${up === 'new'}\n`);
  if (up === 'old') return void console.log(`${site} is still the 2023 site. Nothing to test yet.`);
  if (up === 'unknown' && process.env.LAUNCHED === 'false') return void console.log(`::warning::${site} gives no proper answer, and the rebuilt site has never been seen there. Not testing.`);
  if (up === 'unknown') {
    console.error(`${site} gave no proper answer, asked four times.`);
    process.exitCode = 1;
    return;
  }
  if (args.includes('--ready')) return void console.log(`${site} should be the rebuilt site, so it gets tested.`);

  // A site that hangs on some pages must still end as a failure, before GitHub cuts the job off:
  // a job that is cut off counts as cancelled, not failed.
  setTimeout(() => {
    console.error(`Stopped after ${LIMIT / 60_000} minutes. The site answers too slowly to be tested.`);
    process.exit(1);
  }, LIMIT).unref();

  // Published posts have tools too. New ones are found on the writing page.
  const posts = await get('/writing/')
    .then((r) => r.text())
    .then((html) => new Set([...html.matchAll(/href="(\/writing\/[\w-]+\/)"/g)].map((m) => m[1])))
    .catch(() => []);
  for (const path of posts) PAGES[path] = (page) => runDemos(page, []);

  let failed = await attempt([...Object.keys(PAGES), ...Object.keys(CHECKS)]);
  if (failed.size) {
    console.log(`Trying ${failed.size} again in ${PAUSE / 1000} seconds.`);
    await sleep(PAUSE);
    failed = await attempt([...failed.keys()]);
  }
  console.log(`Tools run: ${[...ran].join(', ') || 'none'}. Browser traffic: ${Math.round(traffic.bytes / 1000)}KB in ${traffic.requests} requests.`);
  if (failed.size) {
    console.error(`Broken twice in a row: ${[...failed].map(([n, m]) => `${n} (${m})`).join(', ')}`);
    process.exitCode = 1;
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith('visit.mjs')) await main();
