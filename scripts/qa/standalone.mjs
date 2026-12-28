// Independent checks for one-page tools. Run alongside deploy-check.mjs.
// node scripts/qa/standalone.mjs <lit-algo|grind-house> <deploy URL>
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium, firefox, webkit } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const [name, target] = process.argv.slice(2);
assert(['lit-algo', 'grind-house'].includes(name));
const lab = name === 'lit-algo';
const project = lab ? name : 'grind-house-298';
const canonical = `https://${project}.netlify.app/`;
const base = new URL(target);
assert.equal(base.protocol, 'https:');
assert(base.href === canonical || new RegExp(`^[a-f0-9]{24}--${project}\\.netlify\\.app$`).test(base.host));
const root = `sites/${name}/${lab ? 'public' : 'dist'}`;
const files = readdirSync(root, { recursive: true }).filter(f => statSync(`${root}/${f}`).isFile());
for (const file of files) {
  assert(!/\.map$|(^|\/)\./.test(file), file);
  if (file === '404.html') continue;
  const path = file === 'index.html' ? '/' : `/${file}`;
  const response = await fetch(new URL(path, base), { redirect: 'error', signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, path);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert(bytes.equals(readFileSync(`${root}/${file}`)), `Deployed asset differs: ${file}`);
  const type = response.headers.get('content-type');
  if (/\.m?js$/.test(file)) assert.match(type, /javascript/);
  if (file.endsWith('.css')) assert.match(type, /text\/css/);
  if (file.endsWith('.woff2')) assert.match(type, /font\/woff2/);
  if (file === 'robots.txt') assert(bytes.toString().includes(`Sitemap: ${canonical}sitemap-index.xml`));
  if (file === 'sitemap.xml') assert(bytes.toString().includes(`<loc>${canonical}</loc>`));
  if (path !== '/') continue;
  const h = response.headers;
  assert.match(type, /^text\/html/);
  assert.equal(h.get('x-content-type-options'), 'nosniff');
  assert.equal(h.get('x-frame-options'), 'DENY');
  assert.equal(h.get('referrer-policy'), 'no-referrer');
  assert.match(h.get('permissions-policy'), /camera=\(\).*microphone=\(\)/);
  assert.match(h.get('strict-transport-security'), /max-age=\d{7,}/);
  const policy = h.get('content-security-policy');
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /base-uri 'none'/);
  assert.match(policy, /worker-src 'self'/);
  assert.match(policy, /connect-src 'self' https:\/\/s-natt\.dev/);
  assert.doesNotMatch(policy, /'unsafe-(inline|eval)'|connect-src \*/);
  assert.equal(policy.includes('huggingface.co'), !lab);
  assert(!h.get('set-cookie'));
}
for (const path of ['/', '/index.html']) {
  const head = await fetch(new URL(path, base), { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(new URL(head.url).origin, base.origin);
}
for (const path of ['/not-a-tool-page/', '/assets/absent.js']) {
  const response = await fetch(new URL(path, base));
  assert.equal(response.status, 404);
  assert((await response.text()).includes(`Open ${name}`));
}
for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', colorScheme: 'dark' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.name));
    page.on('request', req => {
      const url = new URL(req.url());
      if (url.origin !== base.origin || req.method() !== 'GET') errors.push('Unexpected network request');
    });
    await page.addInitScript(tool => {
      window.runCount = 0;
      window.addEventListener(`${tool}:run`, () => window.runCount++);
    }, name);
    await page.goto(base.href);
    assert((await page.title()).startsWith(name));
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), canonical);
    assert.equal(await page.locator('meta[property="og:image"]').getAttribute('content'), `${canonical}share.png`);
    assert.equal(JSON.parse(await page.locator('script[type="application/ld+json"]').textContent()).name, name);
    assert.equal(await page.locator('h1').count(), 1);
    assert(await page.locator('a[href="https://s-natt.dev/tools/"]').count());
    if (lab) {
      await page.getByText('2 of 4 test rows').waitFor();
      for (const [i, expected] of ['Dead', 'Dead', 'Promising', 'Parked', 'Dead', 'Dead'].entries()) {
        await page.locator('#pick button').nth(i).click();
        assert(await page.isDisabled('#next'));
        await page.locator('#belief button').first().press('Space');
        for (let j = 0; j < 4; j++) await page.press('#next', 'Enter');
        assert.equal(await page.innerText('#verdict .big'), expected);
      }
      assert.equal(await page.evaluate(() => window.runCount), 6);
      await page.fill('#percent', '101');
      assert.equal(await page.innerText('#chance'), '');
    } else {
      await page.locator('#ranking li').nth(11).waitFor();
      assert.equal(await page.evaluate(() => window.runCount), 0, 'Replay must not count as an inference');
      await page.click('#edit');
      assert.match(await page.innerText('#cost'), /MB/);
      await page.fill('#posts', 'Unstructured example');
      await page.click('#start');
      assert.match(await page.innerText('#status'), /title/i);
      await page.click('#clear');
      assert.equal(await page.inputValue('#bio'), '');
      assert.equal(await page.inputValue('#posts'), '');
      await page.click('#watch');
      await page.locator('#ranking li').nth(11).waitFor();
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    if (engine === chromium) assert.deepEqual((await new AxeBuilder({ page }).analyze()).violations.map(v => v.id), []);
    const off = await browser.newPage({ javaScriptEnabled: false });
    await off.goto(base.href);
    assert.match(await off.innerText('main'), lab ? /Dead/i : /Bike mechanic/);
    console.log(name, engine.name(), 'passed');
  } finally {
    await browser.close();
  }
}
// No telemetry is sent from test browsers. Exercise the deployed counter code in
// an isolated context with a capture-only transport and a synthetic run.
const counter = lab ? 'count.mjs' : files.find(f => /^assets\/index-.*\.js$/.test(f));
assert(readFileSync(`${root}/${counter}`, 'utf8').includes('https://s-natt.dev/api/count'));
for (const privacy of [false, true]) {
  const mock = new EventTarget();
  const requests = [];
  const { runInNewContext } = await import('node:vm');
  const source = readFileSync('sites/lit-algo/public/count.mjs', 'utf8');
  runInNewContext(source.replace('export function', 'function') + '\nwatchRuns(tool);', {
    tool: name, navigator: { globalPrivacyControl: privacy }, location: new URL(canonical),
    addEventListener: mock.addEventListener.bind(mock), document: mock,
    fetch: async (url, options) => { requests.push({ url, options }); },
  });
  mock.dispatchEvent(new Event(`${name}:run`));
  mock.dispatchEvent(new Event('pagehide'));
  mock.dispatchEvent(new Event('pagehide'));
  assert.equal(requests.length, privacy ? 0 : 1);
  if (!privacy) {
    assert.equal(requests[0].url, 'https://s-natt.dev/api/count');
    assert.equal(requests[0].options.credentials, 'omit');
    assert.deepEqual(JSON.parse(requests[0].options.body), { r: { [name]: 1 } });
  }
}
console.log(name, files.length, 'files, routes, headers, privacy, counting and browser checks passed');
execFileSync('node', ['scripts/qa/lighthouse.mjs', base.origin, `--json=.private/tmp/qa/${base.hostname}-lighthouse.json`], { stdio: 'inherit' });
