// Tests a deployed site from the outside, with plain requests: every page and the 26 addresses of
// the 2023 talk, with and without the slash and as index.html; titles, descriptions, canonical
// addresses, structured data and share pictures; true 404s; security headers and exactly one content policy
// everywhere, with model hosts only where the model runs; caching; robots.txt and icons; redirects
// and HEAD; the contact form's HTML; and the counting addresses with good, bad and oversized input.
// It also reads every page for uncleared facts, drafts, notes and sample numbers, and hands the pages
// to San's own check of the wording. Those patterns and that check are private; without them that
// part is skipped and says so.
//
//   node scripts/qa/deploy-check.mjs <url> [--rate] [--send-form] [--count] [--json=file]
//
// --rate       also sends 15 bad batches, then one every 2 seconds for 20 seconds, and expects a 429.
//              Afterwards, wait a minute before the next run.
// --send-form  sends one real test message.
// --count      sends a good batch on the live site too. Without it, nothing is counted there.
//
// A normal run sends 7 counting batches, and the limit is 10 a minute, so leave a minute between
// runs. A 429 is reported as "try-later" and fails: that part wasn't checked.
// A folder or a local server works too. What only the real host does is then a note, not a fault.
// Exit code 2 means the address asks for a login, so nothing was checked.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { args, findRoutes, LOST, openSite, plain, pool, PRIVATE, privateRules, Report, ROOT, usage } from './lib.mjs';

const flags = args();
if (!flags._[0]) usage(import.meta.url);
const MODEL_PAGE = '/tools/grind-house/';
const MODEL_HOSTS = /huggingface\.co|\.hf\.co|raw\.githubusercontent\.com/;
const YEAR = 31536000;
const TALK = ['/national-coding-day/', ...Array.from({ length: 25 }, (_, i) => `/national-coding-day/${i + 1}/`)];

const site = await openSite(flags._[0], flags);
// The self-test's pretend deploy runs on this computer but has to behave like the real host.
if (process.env.QA_AS_DEPLOY) site.local = false;
const report = new Report('deploy-check', flags);
const LIVE = /^https:\/\/(www\.)?(s-natt\.dev|s-natt\.netlify\.app)$/.test(site.base);
let asked = 0;

async function ask(path, init = {}) {
  asked++;
  try {
    const r = await fetch(path.startsWith('http') ? path : site.base + path, { redirect: 'manual', signal: AbortSignal.timeout(30_000), ...init });
    const type = r.headers.get('content-type') ?? '';
    const bytes = Buffer.from(await r.arrayBuffer());
    return { status: r.status, headers: r.headers, type, bytes, text: /text|json|javascript|xml/.test(type) ? bytes.toString('utf8') : '' };
  } catch (e) {
    return { status: 0, headers: new Headers(), type: '', bytes: Buffer.alloc(0), text: '', error: e.cause?.code ?? e.name };
  }
}
const check = (ok, name, where, detail) => (ok ? report.ok() : report.fail(name, where, detail));
const at = (r) => r.error ?? r.status;
/** For what only the real host does. A local server that doesn't do it gets a note. */
const real = (ok, name, where, detail) => (!ok && site.local ? report.note('local-server', where, `${detail}. Check it on a real deploy.`) : check(ok, name, where, detail));

/* ---------- can we get in? ---------- */
const first = await ask('/');
if ([401, 403].includes(first.status) || /app\.netlify\.com/.test(first.headers.get('location') ?? '')) {
  console.log(`${site.base} asks for a login (${first.status}). That is a visibility setting. Nothing was checked: "not checked on a real preview".`);
  process.exit(2);
}

/* ---------- pages ---------- */
let pages = [];
try {
  pages = (await findRoutes(site)).pages;
  asked += 2;
} catch (e) {
  report.fail('sitemap', '/sitemap-index.xml', e.message);
  pages = ['/'];
}
check(pages.includes('/') && pages.length > 1, 'sitemap', '/sitemap-index.xml', `lists only ${pages.join(' ')}`);

const policies = (r) => {
  const header = r.headers.get('content-security-policy') ?? '';
  const meta = [...r.text.matchAll(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi)].map((m) => m[0].match(/content="([^"]*)"/)?.[1] ?? '');
  // Two headers with the same name arrive as one, joined with a comma.
  return [...(header ? header.split(/,\s*(?=[a-z-]+-src|default-src|frame-ancestors)/) : []), ...meta];
};
function onePolicy(where, r, { model = false, old = false } = {}) {
  const all = policies(r);
  check(all.length === 1, 'policy-count', where, all.length ? `has ${all.length} content policies, needs exactly 1` : 'has no content policy');
  const p = all.join('; ');
  if (!p) return;
  check(/default-src/.test(p), 'policy', where, 'the policy has no default-src');
  check(MODEL_HOSTS.test(p) === model, 'model-hosts', where, model ? 'the policy doesn’t allow the model hosts' : 'the policy allows the model hosts, and only the model page should');
  if (!old) check(!/script-src[^;]*'unsafe-(inline|eval)'/.test(p), 'policy', where, 'allows inline scripts or eval');
}
function security(where, r) {
  const h = (n) => r.headers.get(n) ?? '';
  check(h('x-content-type-options') === 'nosniff', 'security-header', where, `X-Content-Type-Options is “${h('x-content-type-options')}”`);
  check(/deny|sameorigin/i.test(h('x-frame-options')), 'security-header', where, `X-Frame-Options is “${h('x-frame-options')}”`);
  check(/strict-origin|no-referrer|same-origin/.test(h('referrer-policy')), 'security-header', where, `Referrer-Policy is “${h('referrer-policy')}”`);
  check(h('permissions-policy') !== '', 'security-header', where, 'has no Permissions-Policy');
  if (site.base.startsWith('https')) check(/max-age=\d{7,}/.test(h('strict-transport-security')), 'security-header', where, `Strict-Transport-Security is “${h('strict-transport-security')}”`);
}
const fresh = (r) => {
  const c = r.headers.get('cache-control') ?? '';
  // Netlify adds this header itself, and a local server doesn't.
  if (!c && site.local) return true;
  return !/immutable/.test(c) && (/no-cache|no-store/.test(c) || /max-age=0/.test(c));
};
const rules = privateRules();
if (!rules) report.note('skipped', 'private', 'the patterns for uncleared facts are not on this computer, so only TODO, drafts and sample numbers were checked');

/** Nothing private, unfinished or made up may be readable. */
function words(where, raw, isPage = true) {
  const text = plain(raw);
  for (const f of rules?.facts ?? []) if (f.re.test(text)) report.fail('uncleared-fact', where, `“${f.id}”: ${text.match(f.re)[0].slice(0, 60)}`);
  for (const d of rules?.drafts ?? []) if (d.lines.some((l) => text.includes(l)) || [d.title, d.summary].some((v) => v && text.includes(plain(v))) || (d.slug && raw.includes(d.slug))) report.fail('draft-post', where, `“${d.slug}” isn’t approved yet`);
  if (!isPage) return;
  const todo = text.match(/\bTODO\b.{0,40}|\bFIXME\b|lorem ipsum/i);
  check(!todo, 'unfinished', where, todo?.[0]);
  const sample = text.match(/these are sample numbers|sample data\b.{0,20}|\bsample tool runs|placeholder (text|task)/i);
  check(!sample, 'sample-numbers', where, sample?.[0]);
  const mark = text.match(/not cleared yet|not reviewed yet/i);
  check(!mark, 'review-build', where, `this is the review build: “${mark?.[0]}”`);
  const mail = text.match(/\b[\w.+-]+@(?!example\.)[\w-]+\.[a-z]{2,}\b/i);
  check(!mail, 'email', where, 'shows an email address');
}

const HOME = 'https://s-natt.dev';
const heads = { title: new Map(), description: new Map() };
/** What search results, tabs and link previews show. */
function head(route, t, { old = false } = {}) {
  const top = t.slice(0, t.indexOf('</head>'));
  const meta = (k) => top.match(new RegExp(`<meta[^>]+(?:name|property)="${k}"[^>]*?content="([^"]*)"`))?.[1]?.trim() ?? '';
  const title = top.match(/<title>([^<]*)<\/title>/)?.[1].trim() ?? '';
  check(title.length > 3, 'head', route, 'has no title');
  // The site's name alone at home, and after the page's own name everywhere else.
  if (!old && title) check(route === '/' ? title === 'San Saelek' : /^[^|]+ · San Saelek$/.test(title), 'title-form', route, `the browser title is “${title}”, needs ${route === '/' ? '“San Saelek”' : '“<page name> · San Saelek”'}`);
  check(meta('description').length > 10, 'head', route, 'has no description');
  // The slides share one description. Every other page needs its own.
  for (const [k, v] of [['title', title], ...(old ? [] : [['description', meta('description')]])]) {
    if (v) check(!heads[k].has(v), 'head', route, `has the same ${k} as ${heads[k].get(v)}: “${v.slice(0, 60)}”`);
    heads[k].set(v, route);
  }
  const canonical = top.match(/<link[^>]+rel="canonical"[^>]*href="([^"]*)"/)?.[1];
  check(canonical === HOME + route, 'head', route, `its canonical address is ${canonical ?? 'missing'}, needs ${HOME + route}`);
  for (const k of ['og:title', 'og:description', 'og:image:alt', 'twitter:card']) check(meta(k) !== '', 'head', route, `has no ${k}`);
  const url = meta('og:image');
  if (url.startsWith(`${HOME}/`)) images.set(new URL(url).pathname, route);
  else report.fail('share-image', route, url ? `${url} isn’t on this site` : 'has none');
}
const images = new Map();

/** What search engines are told in code. Every block has to be readable, and says who San is by name and links only. */
function structured(route, t) {
  const people = [];
  const look = (v) => {
    if (!v || typeof v !== 'object') return;
    if ([v['@type']].flat().includes('Person')) people.push(v);
    Object.values(v).forEach(look);
  };
  for (const [, code] of t.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let block;
    try {
      block = JSON.parse(code);
    } catch {
      report.fail('structured-data', route, `can’t be read: ${code.slice(0, 60)}`);
      continue;
    }
    check(/^https?:\/\/schema\.org\/?$/.test(block['@context']) && Boolean(block['@type'] ?? block['@graph']), 'structured-data', route, 'a block has no @context or no @type');
    look(block);
  }
  // A co-author is a person too, but only San has an address on this site.
  const san = people.filter((p) => String(p['@id'] ?? p.url ?? '').startsWith(HOME));
  if (route === '/' || route === '/about/') check(san.some((p) => p.name && p.sameAs?.length), 'structured-data', route, 'doesn’t say who San is, with a name and profile links');
  if (route === '/about/') return;
  const extra = [...new Set(san.flatMap((p) => Object.keys(p)))].filter((k) => !['@context', '@type', '@id', 'name', 'alternateName', 'url', 'sameAs'].includes(k));
  check(!extra.length, 'structured-data', route, `says more about San than a name and links: ${extra.join(', ')}`);
}

const html = new Map();
await pool(pages, 4, async (route) => {
  const r = route === '/' ? first : await ask(route);
  html.set(route, r.text);
  check(r.status === 200 && /text\/html/.test(r.type), 'page', route, `answered ${at(r)} ${r.type}`);
  if (r.status !== 200) return;
  check(/<h1[\s>]/.test(r.text) && r.text.includes('</html>'), 'page', route, 'has no heading, or the page is cut short');
  onePolicy(route, r, { model: route === MODEL_PAGE });
  security(route, r);
  check(fresh(r), 'cache', route, `HTML should be checked again on every visit, but Cache-Control is “${r.headers.get('cache-control') ?? ''}”`);
  if (!/thanks/.test(route)) check(!/<meta name="?robots"? content="?noindex/.test(r.text), 'review-build', route, 'tells search engines to stay away');
  words(route, r.text);
  head(route, r.text);
  structured(route, r.text);
  if (LIVE) check(!/noindex/i.test(r.headers.get('x-robots-tag') ?? ''), 'review-build', route, 'a header tells search engines to stay away');
  if (!site.local) check(/br|gzip|zstd/.test(r.headers.get('content-encoding') ?? 'gone'), 'compression', route, 'is sent without compression');
});

/* ---------- slashes and the talk ---------- */
const slash = async (route) => {
  const bare = route.slice(0, -1);
  const r = await ask(bare);
  const to = r.headers.get('location') ?? '';
  real(r.status === 301 && new URL(to, site.base).pathname === route, 'slash', bare, `answered ${at(r)} ${to}, needs 301 to ${route}`);
};
const talkHtml = [];
await pool(TALK, 4, async (route) => {
  const r = await ask(route);
  check(r.status === 200 && /text\/html/.test(r.type), 'talk', route, `answered ${at(r)}`);
  await slash(route);
  if (r.status !== 200) return;
  talkHtml.push(r.text);
  onePolicy(route, r, { old: true });
  head(route, r.text, { old: true });
  check(!/national-coding-day\/(NaN|26)|Busniess/.test(r.text), 'talk-fault', route, 'an old fault is back: a link to NaN or 26, or the misspelled title');
  if (route === TALK[1]) {
    security(route, r);
    check(fresh(r), 'cache', route, `Cache-Control is “${r.headers.get('cache-control') ?? ''}”`);
  }
});
check(new Set(talkHtml).size === talkHtml.length, 'talk', TALK[0], 'two slides are the same page');
const inner = pages.find((p) => p.split('/').length === 3 && p !== '/');
if (inner) await slash(inner);

// The same pages under their file name need the same single policy, or a redirect to the page.
await pool([...pages, TALK[0], TALK[7], TALK[25]], 4, async (route) => {
  const path = `${route}index.html`;
  const r = await ask(path);
  if ([301, 308].includes(r.status)) return void check(new URL(r.headers.get('location') ?? '', site.base).pathname === route, 'page', path, `leads to ${r.headers.get('location')}`);
  check(r.status === 200, 'page', path, `answered ${at(r)}`);
  if (r.status === 200) onePolicy(path, r, { model: route === MODEL_PAGE, old: TALK.includes(route) });
});

/* ---------- other addresses for the same thing ---------- */
const moved = async (what, from, to) => {
  const r = await ask(from);
  const where = r.headers.get('location') ?? '';
  real([301, 308].includes(r.status) && new URL(where, site.base).href === to, 'redirect', from.replace(site.base, ''), `${what} answered ${at(r)} ${where}, needs 301 to ${to}`);
};
if (inner) {
  await moved('capital letters', inner.toUpperCase(), site.base + inner);
  await moved('an address with a question mark', `${inner.slice(0, -1)}?from=test`, `${site.base}${inner}?from=test`);
}
await moved('capital letters', '/National-Coding-Day/1/', `${site.base}/national-coding-day/1/`);
if (site.base.startsWith('https:')) await moved('http', `${site.base.replace('https:', 'http:')}${inner ?? '/'}`, site.base + (inner ?? '/'));

for (const [path, status] of [['/', 200], [TALK[1], 200], [LOST, 404]]) {
  const r = await ask(path, { method: 'HEAD' });
  check(r.status === status && /text\/html/.test(r.type) && !r.bytes.length, 'head-request', path, `HEAD answered ${at(r)} ${r.type} with ${r.bytes.length} bytes, needs ${status} and no body`);
}
const tag = first.headers.get('etag');
if (tag) {
  const r = await ask('/', { headers: { 'if-none-match': tag } });
  real(r.status === 304, 'cache', '/', `an unchanged page answered ${at(r)}, needs 304`);
} else real(false, 'cache', '/', 'has no etag, so an unchanged page is sent again every time');

/* ---------- files ---------- */
const KIND = { css: /css/, js: /javascript/, png: /png/, webp: /webp/, svg: /svg/, woff2: /font|octet/, json: /json/, xml: /xml/ };
const files = new Map(); // path -> where it is used
const want = (path, where) => files.has(path) || files.set(path, where);
const collect = (text, where) => {
  for (const m of text.matchAll(/(?:src|href|component-url|renderer-url)=["']?(\/[^"'\s>]+\.(?:css|js|png|webp|svg|woff2|jpg|json))/g)) want(m[1], where);
};
talkHtml.forEach((t) => collect(t, 'a slide'));
html.forEach((t, route) => collect(t, route));
const workers = new Set();
const done = new Set();
while (done.size < files.size) {
  const todo = [...files].filter(([p]) => !done.has(p));
  todo.forEach(([p]) => done.add(p));
  await pool(todo, 4, async ([path, where]) => {
    const r = await ask(path);
    const ext = path.split('.').pop();
    check(r.status === 200 && (KIND[ext] ?? /./).test(r.type), 'file', path, `answered ${at(r)} ${r.type}, used by ${where}`);
    if (r.status !== 200) return;
    if (path.startsWith('/_astro/')) {
      const c = r.headers.get('cache-control') ?? '';
      check(/immutable/.test(c) && Number(c.match(/max-age=(\d+)/)?.[1]) >= YEAR, 'cache', path, `a file with a hash in its name can be kept for a year, but Cache-Control is “${c}”`);
    }
    const isWorker = /worker/i.test(path) && ext === 'js';
    if (isWorker) {
      workers.add(path);
      onePolicy(path, r, { model: true });
    } else check(!MODEL_HOSTS.test(r.headers.get('content-security-policy') ?? ''), 'model-hosts', path, 'this file’s policy allows the model hosts');
    if (ext === 'js' && where !== 'a slide' && r.bytes.length < 1e6) words(path, r.text, false);
    if (ext === 'js' && r.bytes.length < 1e6)
      for (const m of r.text.matchAll(/["'`](?:\.\/|\/_astro\/|_astro\/)([\w.-]+\.(?:js|css))["'`]/g)) want(`/_astro/${m[1]}`, where);
  });
}
if (pages.includes(MODEL_PAGE)) check(workers.size > 0, 'worker', MODEL_PAGE, 'no worker file was found, so its policy wasn’t checked');

/** Width and height of a PNG, from its first bytes. */
const pixels = (b) => (b.length > 24 && b.subarray(1, 4).toString() === 'PNG' ? `${b.readUInt32BE(16)}×${b.readUInt32BE(20)}` : 'not a PNG');
await pool([...images], 4, async ([path, route]) => {
  const r = await ask(path);
  check(r.status === 200 && /image\/png/.test(r.type) && r.bytes.length < 100_000, 'share-image', route, `${path} answered ${at(r)} ${r.type}, ${Math.round(r.bytes.length / 1000)}KB of at most 100KB`);
  if (r.status === 200) check(pixels(r.bytes) === '1200×630', 'share-image', route, `${path} is ${pixels(r.bytes)}, needs 1200×630`);
});

const robots = await ask('/robots.txt');
check(robots.status === 200 && /text\/plain/.test(robots.type), 'robots', '/robots.txt', `answered ${at(robots)} ${robots.type}`);
check(!/^disallow:\s*\/\s*$/im.test(robots.text), 'robots', '/robots.txt', 'shuts every crawler out');
check(robots.text.includes(`Sitemap: ${HOME}/sitemap-index.xml`), 'robots', '/robots.txt', 'doesn’t point to the sitemap');
const ico = await ask('/favicon.ico');
check(ico.status === 200 && ico.bytes.subarray(0, 4).equals(Buffer.from([0, 0, 1, 0])), 'icon', '/favicon.ico', `answered ${at(ico)} ${ico.type}, and ${ico.status === 200 ? 'isn’t an icon file' : 'needs 200'}`);
const apple = await ask('/apple-touch-icon.png');
check(apple.status === 200 && pixels(apple.bytes) === '180×180', 'icon', '/apple-touch-icon.png', `answered ${at(apple)}, ${pixels(apple.bytes)}, needs 180×180`);

const feed = await ask('/rss.xml');
check(feed.status === 200 && /<rss|<feed/.test(feed.text), 'feed', '/rss.xml', `answered ${at(feed)}`);
check(/<channel>\s*<title>San Saelek<\/title>/.test(feed.text), 'feed', '/rss.xml', `is called “${feed.text.match(/<title>([^<]*)/)?.[1] ?? ''}”, needs “San Saelek”`);
words('/rss.xml', feed.text);

/* ---------- a true 404 ---------- */
// 0, 26 and NaN are slides that never existed. A page above and below every rule is worth a look.
for (const path of [LOST, '/national-coding-day/0/', '/national-coding-day/26/', '/national-coding-day/NaN', '/tools/nothing-here/', '/.private/facts.json', '/.git/config', '/_astro/nothing-here.0a1b2c3d.js']) {
  const r = await ask(path);
  check(r.status === 404, 'not-found', path, `answered ${at(r)}, needs 404`);
  if (r.status !== 404) continue;
  if (/text\/html/.test(r.type) && r.text) onePolicy(path, r);
  // After a rollback, a browser that kept the 404 of a file would never ask for it again.
  const c = r.headers.get('cache-control') ?? '';
  check(!/immutable/.test(c) && !(Number(c.match(/max-age=(\d+)/)?.[1]) > 3600), 'cache', path, `a missing address may be kept: “${c}”`);
  if (path !== LOST) continue;
  html.set('/404.html', r.text);
  check(/ · San Saelek<\/title>/.test(r.text), 'title-form', path, 'the browser title doesn’t end in “ · San Saelek”');
  check(/<main/.test(r.text) && /San Saelek/.test(r.text), 'not-found', path, 'doesn’t show the site’s own page');
  security(path, r);
}

/* ---------- the form ---------- */
const withForm = [...html].filter(([, t]) => /<form\b/.test(t) && /<textarea/.test(t) && /name="?message/.test(t));
check(withForm.length === 1, 'form', '/about/', `${withForm.length} pages have a message form, needs 1`);
for (const [route, t] of withForm) {
  const form = t.match(/<form\b[\s\S]*?<\/form>/g).find((f) => /name="?message/.test(f));
  const open = form.match(/<form\b[^>]*>/)[0];
  const name = open.match(/\bname=["']?([\w-]+)/)?.[1];
  check(/method=["']?post/i.test(open), 'form', route, 'isn’t sent with POST');
  check(Boolean(name), 'form', route, 'has no name, so Netlify can’t collect it');
  check(/name=["']?form-name/.test(form), 'form', route, 'has no hidden form-name field');
  const trap = open.match(/netlify-honeypot=["']?([\w-]+)/)?.[1] ?? form.match(/name=["']?(bot-field|[\w-]*trap[\w-]*)/)?.[1];
  check(Boolean(trap) && new RegExp(`name=["']?${trap}`).test(form), 'form', route, 'has no hidden trap field for bots');
  const action = open.match(/action=["']?([^"'\s>]+)/)?.[1];
  // The page people land on is left out of the sitemap on purpose, so it is looked at here.
  if (action && !pages.includes(action)) {
    const r = await ask(action);
    check(r.status === 200, 'form', route, `sends people to ${action}, which isn’t a page`);
    if (r.status === 200) {
      onePolicy(action, r);
      security(action, r);
      words(action, r.text);
      structured(action, r.text);
      html.set(action, r.text);
      check(/ · San Saelek<\/title>/.test(r.text), 'title-form', action, 'the browser title doesn’t end in “ · San Saelek”');
      check(/noindex/.test(r.text), 'form', action, 'can turn up in search results');
    }
  }
  const inputs = [...form.matchAll(/<(?:input|textarea)\b[^>]*>/g)].map((m) => m[0]).filter((i) => !/type=["']?hidden/.test(i));
  check(inputs.every((i) => /\bname=/.test(i)), 'form', route, 'a box has no name, so its text would be lost');
  // Netlify takes this mark out of the page when it has registered the form.
  if (!site.local && /data-netlify=/.test(open)) report.note('form-detection', route, 'Netlify hasn’t picked up this form. Form detection is probably off, and messages would be lost.');
  if (flags['send-form']) {
    const body = new URLSearchParams({ 'form-name': name, name: 'Deploy check', email: 'check@example.com', message: 'A test message from scripts/qa/deploy-check.mjs' });
    const r = await ask(action ?? route, { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    check([200, 302, 303].includes(r.status), 'form', route, `sending a message answered ${at(r)}`);
  } else report.note('not-run', route, 'sending a message (needs --send-form)');
}

/* ---------- the wording ---------- */
// San's own check reads a folder. The pages fetched above go into a temporary one, so it judges what
// the address really sends.
const wording = join(process.env.QA_PRIVATE ?? PRIVATE, 'update-2/check-copy.mjs');
if (!existsSync(wording)) report.note('skipped', 'private', 'the check of the wording is not on this computer');
else {
  const folder = mkdtempSync(join(tmpdir(), 's-natt-pages-'));
  for (const [route, text] of html) {
    const f = join(folder, route.endsWith('/') ? `${route}index.html` : route);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, text);
  }
  const r = spawnSync(process.execPath, [wording, folder], { cwd: ROOT, encoding: 'utf8' });
  rmSync(folder, { recursive: true, force: true });
  const lines = `${r.stdout}${r.stderr}`.trim().split('\n').filter(Boolean);
  if (r.status === 0) report.ok(html.size);
  else for (const l of lines) report.fail('wording', `/${l.match(/^([\w./-]*?)(?:index\.html)?: /)?.[1] ?? ''}`, l.replace(/^[\w./-]+: /, ''));
  if (r.status !== 0 && !lines.length) report.fail('wording', '/', `the check stopped with ${r.status ?? r.signal}`);
}

/* ---------- counting ---------- */
const stats = await ask('/api/stats');
if (site.local && stats.status === 404) report.note('not-run', '/api/', 'no functions on this server, so counting wasn’t checked');
else {
  check(stats.status === 200 && /json/.test(stats.type), 'stats', '/api/stats', `answered ${at(stats)} ${stats.type}`);
  let s;
  try {
    s = JSON.parse(stats.text);
  } catch {
    s = undefined;
  }
  check(s && 'since' in s && Array.isArray(s.days), 'stats', '/api/stats', `isn’t what /live/ expects: ${stats.text.slice(0, 80)}`);
  check(!/"(ip|id|address|agent|email|referr?er)"/i.test(stats.text), 'stats', '/api/stats', 'returns something about a visitor');
  // Different question marks have to share one kept copy, or anyone could make each view cost a run.
  // Netlify has several servers per city, so a copy may need a few tries to be met again.
  const seen = [];
  for (const q of ['a=1', 'a=2', 'a=1', 'a=2', 'a=3', 'a=4']) {
    const r = await ask(`/api/stats?${q}`);
    seen.push({ status: r.status, hit: /;\s*hit/i.test(r.headers.get('cache-status') ?? '') });
    if (seen.length > 1 && seen.at(-1).hit) break;
  }
  real(seen.every((v) => v.status === 200), 'stats-cache', '/api/stats', `?a=1 and ?a=2 answered ${seen.map((v) => v.status).join(' ')}`);
  real(seen.at(-1).hit, 'stats-cache', '/api/stats', `${seen.length} different addresses were all worked out again instead of sharing one copy`);
  // The one name that would get a copy of its own is refused, not redirected.
  const refused = await ask('/api/stats?unused=1');
  real(refused.status === 400 && /no-store/.test(refused.headers.get('cache-control') ?? ''), 'stats-cache', '/api/stats', `?unused=1 answered ${at(refused)}, needs 400 and no-store`);

  const wrong = await ask('/api/stats', { method: 'POST', body: '{}' });
  check([404, 405].includes(wrong.status), 'stats', '/api/stats', `POST answered ${at(wrong)}, needs 404 or 405`);

  const own = { origin: site.base, 'content-type': 'text/plain' };
  let full = false;
  const send = async (what, want, body, headers = own, method = 'POST') => {
    if (full) return void report.fail('try-later', '/api/count', `${what}: not checked`);
    const r = await ask('/api/count', { method, headers, ...(body !== undefined && { body }) });
    if (r.status === 429) {
      full = true;
      return void report.fail('try-later', '/api/count', `${what} answered 429: too many requests from this address. Slow down, wait a minute and run this again.`);
    }
    check(want.includes(r.status), 'count', '/api/count', `${what} answered ${at(r)}, needs ${want.join(' or ')}`);
    check(r.bytes.length < 200 || r.status === 404, 'count', '/api/count', `${what} got ${r.bytes.length} bytes back`);
    check(!r.headers.get('set-cookie'), 'count', '/api/count', `${what} sets a cookie`);
  };
  // Seven batches and one GET. The limit is 10 a minute, so think before adding one.
  if (LIVE && !flags.count) report.note('not-run', '/api/count', 'good input, so the test isn’t counted as a visit (needs --count)');
  else await send('good input', [204], '{"l":3}');
  await send('broken JSON', [400], '{"l":');
  await send('an unknown name', [400], '{"r":{"nothing-like-this":1}}');
  await send('typed text', [400], '{"l":3,"text":"hello"}');
  await send('5,000 characters', [413], `{"x":"${'x'.repeat(5000)}"}`);
  await send('another site', [403], '{"l":3}', { ...own, origin: 'https://example.com' });
  await send('no sender', [403], '{"l":3}', { 'content-type': 'text/plain' });
  await send('GET', [404, 405], undefined, {}, 'GET');

  if (flags.rate) {
    // Netlify may start blocking up to 10 seconds late, so a burst alone proves nothing.
    const gap = 1000 * (flags.rate === true ? 2 : Number(flags.rate));
    const got = [];
    const bad = async () => got.push((await ask('/api/count', { method: 'POST', headers: own, body: '{"l":' })).status);
    for (let i = 0; i < 15; i++) await bad();
    for (let i = 0; i < 10 && !got.includes(429); i++) {
      await new Promise((r) => setTimeout(r, gap));
      await bad();
    }
    const n = got.indexOf(429);
    console.log(`Rate limit: ${n < 0 ? `no 429 in ${got.length} bad batches` : `429 at bad batch ${n + 1}`}. Answers: ${got.join(' ')}`);
    real(n >= 0, 'rate', '/api/count', `${got.length} bad batches in a row and no 429`);
    check(got.every((s) => s === 400 || s === 429), 'rate', '/api/count', `answered ${[...new Set(got)].join(', ')}, needs 400 and then 429`);
  } else report.note('not-run', '/api/count', 'the rate limit (needs --rate)');
}

site.close();
report.extra = { base: site.base, live: LIVE, requests: asked, pages: pages.length, files: files.size };
console.log(`${asked} requests to ${site.base}: ${pages.length} pages, ${TALK.length} talk addresses, ${files.size} files`);
flags.notes = true;
report.end();
