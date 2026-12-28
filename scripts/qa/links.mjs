// Checks every link in a finished build: pages, files and anchors inside the site, then every
// outside address once. A site that turns robots away (403, 429, 999 and the like) is reported as
// "blocked, check by hand", never as passed. Links to this repo's experiments/ on GitHub are "waiting
// for master" while they're 404 and the file exists here. An outside link on a 2023 slide that has died is a note,
// because the slides are frozen.
//
//   node scripts/qa/links.mjs <folder> [--no-outside] [--jobs=6] [--notes] [--json=file]
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { args, isFile, pool, Report, ROOT, TALK, usage, walk } from './lib.mjs';

const flags = args();
if (!flags._[0]) usage(import.meta.url);
const dir = resolve(flags._[0]);
const HOME = 'https://s-natt.dev';
const report = new Report('links', flags);

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#38;/g, '&').replace(/&quot;/g, '"');
const pages = new Map(
  walk(dir)
    .filter((f) => f.endsWith('.html'))
    .map((f) => {
      const html = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
      const route = `/${relative(dir, f).replace(/index\.html$/, '')}`;
      // An anchor is an id. A name counts only on a link: the name of a form field leads nowhere.
      const ids = [...html.matchAll(/<(\w+)\b([^>]*)>/g)].flatMap(([, tag, rest]) =>
        [...rest.matchAll(/\s(id|name)=(?:"([^"]+)"|'([^']+)'|([^\s>]+))/g)].filter((m) => m[1] === 'id' || tag === 'a').map((m) => decode(m[2] ?? m[3] ?? m[4])),
      );
      return [route, { html, ids: new Set(ids), twice: ids.filter((id, i) => ids.indexOf(id) !== i) }];
    }),
);

const outside = new Map(); // address -> pages that use it
// The experiments are linked on GitHub, and exist there only after the push to master.
const WAITING = /^https:\/\/github\.com\/S-Nuttapong\/s-natt\/(?:blob|tree)\/master\/(experiments(?:\/[^?#]*)?)$/;
const redirects = existsSync(join(dir, '_redirects')) ? readFileSync(join(dir, '_redirects'), 'utf8').split('\n').map((l) => l.trim().split(/\s+/)[0]).filter((l) => l?.startsWith('/')) : [];

for (const [route, { html, twice }] of pages) {
  const old = TALK.test(route);
  if (!old) for (const id of new Set(twice)) report.fail('double-id', route, `two elements are called “${id}”, so a link to it may land on the wrong one`);
  const found = [];
  const body = html.replace(/<script(?![^>]*\bsrc=)[\s\S]*?<\/script>/gi, ' ');
  for (const m of body.matchAll(/<(\w+)\b([^>]*)>/g))
    for (const a of m[2].matchAll(/\s(href|src|srcset|action|poster|content)=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const v = decode(a[2] ?? a[3] ?? a[4] ?? '').trim();
      if (a[1] === 'srcset') found.push(...v.split(',').map((s) => [m[1], s.trim().split(/\s+/)[0]]));
      else if (a[1] !== 'content') found.push([m[1], v]);
      else if (/property=["']?og:image["'\s]/.test(m[2]) || (route !== '/404.html' && /property=["']?og:url["'\s]/.test(m[2]))) found.push(['meta', v]);
    }

  for (const [tag, link] of found) {
    if (link === '' && tag !== 'a') continue;
    if (/^(mailto|tel):/i.test(link)) {
      report.fail('contact-link', route, `${link.split(':')[0]}: links aren’t allowed on this site`);
      continue;
    }
    if (/^(data|blob):/i.test(link)) continue;
    // The 404 page names itself as an address, and there is no such address.
    if (route === '/404.html' && link === `${HOME}/404/`) continue;
    if (/^javascript:/i.test(link) || link === '#' || link === '') {
      report.fail('empty-link', route, `<${tag}> goes nowhere: “${link}”`);
      continue;
    }
    let url;
    try {
      url = new URL(link, HOME + route);
    } catch {
      report.fail('bad-link', route, link);
      continue;
    }
    if (url.origin !== HOME) {
      if (!/^https?:$/.test(url.protocol)) report.fail('bad-link', route, link);
      else if (tag !== 'link') outside.set(url.href.replace(/#.*$/, ''), [...(outside.get(url.href.replace(/#.*$/, '')) ?? []), route]);
      if (url.protocol === 'http:' && !old) report.note('not-https', route, link);
      continue;
    }
    const path = decodeURIComponent(url.pathname);
    if (path.startsWith('/api/')) continue;
    const page = pages.get(path) ?? pages.get(`${path}/`);
    if (!page) {
      if (!isFile(join(dir, path)) && !redirects.includes(path)) report.fail('broken', route, `${link} doesn’t exist`);
      else report.ok();
      continue;
    }
    // The old slides link without the slash and rely on the redirect. New pages shouldn't.
    if (!pages.has(path) && !old) report.fail('no-slash', route, `${link} should end in /`);
    else if (url.hash.length > 1 && !page.ids.has(decodeURIComponent(url.hash.slice(1)))) report.fail('no-anchor', route, `${link}: nothing on ${path} has that id`);
    else report.ok();
  }
}

/* ---------- outside ---------- */

const AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0 Safari/537.36';
// 202 and 418 are what some publishers answer to a robot instead of the page.
const TURNED_AWAY = [202, 401, 403, 405, 406, 418, 429, 451, 503, 999];

async function ask(url) {
  let last;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': AGENT, accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'en' }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      await r.body?.cancel();
      last = { status: r.status, final: r.url };
      if (r.status < 500 || TURNED_AWAY.includes(r.status)) return last;
    } catch (e) {
      last = { error: e.cause?.code ?? e.name };
    }
  }
  return last;
}

const results = [];
if (!flags['no-outside'])
  await pool([...outside], Number(flags.jobs ?? 6), async ([url, where]) => {
    const r = await ask(url);
    const old = where.every((w) => TALK.test(w));
    const place = where.find((w) => !TALK.test(w)) ?? where[0];
    const more = new Set(where).size > 1 ? ` (on ${new Set(where).size} pages)` : '';
    let verdict = 'passed';
    const ours = url.match(WAITING)?.[1];
    if (r.status === 404 && ours && existsSync(join(ROOT, decodeURIComponent(ours)))) verdict = 'waiting for master';
    else if (r.error === 'TimeoutError' || TURNED_AWAY.includes(r.status)) verdict = 'blocked, check by hand';
    else if (r.error || r.status >= 400) verdict = 'broken';
    results.push({ url, pages: [...new Set(where)], verdict, ...r });
    if (verdict === 'passed') report.ok();
    else if (verdict === 'waiting for master') report.note(verdict, place, `${url} is a 404 today. The file is in this repo and appears there once master is pushed. Check it again then.`);
    else if (verdict === 'broken' && !old) report.fail('outside', place, `${url} answered ${r.status ?? r.error}${more}`);
    else report.note(verdict === 'broken' ? 'dead-on-slides' : 'blocked, check by hand', place, `${url} answered ${r.status ?? r.error}${more}`);
    if (verdict === 'passed' && r.final && new URL(r.final).hostname.replace(/^www\./, '') !== new URL(url).hostname.replace(/^www\./, '')) report.note('moved', place, `${url} now leads to ${r.final.slice(0, 120)}`);
  });

const by = (v) => results.filter((r) => r.verdict === v);
if (by('blocked, check by hand').length) {
  console.log('Blocked, check by hand:');
  for (const r of by('blocked, check by hand')) console.log(`  ${r.status ?? r.error}  ${r.url}  on ${r.pages.slice(0, 3).join(' ')}`);
}
if (by('waiting for master').length) {
  console.log('Waiting for master, 404 today:');
  for (const r of by('waiting for master')) console.log(`  ${r.url}  on ${r.pages.join(' ')}`);
}
console.log(`${pages.size} pages, ${outside.size} outside links: ${flags['no-outside'] ? 'not checked' : `${by('passed').length} passed, ${by('blocked, check by hand').length} blocked, ${by('waiting for master').length} waiting for master, ${by('broken').length} broken`}`);
report.extra = { pages: pages.size, outside: results };
report.end();
