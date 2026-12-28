// Compressed JavaScript per page. Limits: 10KB for a page without a demo, 25KB for the home page.
// Pages with a demo and the 2023 slides have no limit and are only listed. Counts every script a page
// loads by itself, with everything those import. Code loaded later, on a press, is listed apart.
// The limit uses gzip, the larger of the two sizes a browser may get.
//
//   node scripts/qa/size.mjs <folder or url> [--route=/work/] [--json=file]
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { args, findRoutes, isFile, LOST, openSite, pickRoutes, Report, usage } from './lib.mjs';

const flags = args();
if (!flags._[0]) usage(import.meta.url);
const KB = 1000;
const LIMIT = { home: 25 * KB, plain: 10 * KB };

const site = await openSite(flags._[0], flags);
const report = new Report('size', flags);
const { pages, talk } = await findRoutes(site);
const cache = new Map();

async function read(path) {
  if (site.dir) {
    const f = join(site.dir, path.endsWith('/') ? `${path}index.html` : path);
    return isFile(f) ? readFileSync(f, 'utf8') : path === LOST ? readFileSync(join(site.dir, '404.html'), 'utf8') : undefined;
  }
  const r = await fetch(site.base + path);
  return r.ok || path === LOST ? r.text() : undefined;
}

/** One script: its compressed size and what it imports at once and later. */
async function script(path) {
  if (cache.has(path)) return cache.get(path);
  const code = await read(path);
  if (code === undefined) return cache.set(path, { missing: true, gzip: 0, brotli: 0, now: [], later: [] }).get(path);
  const to = (s) => (s.startsWith('/') ? s : posix.join(posix.dirname(path), s));
  const local = (s) => /^[./]/.test(s);
  // "import(" loads later. "import x from" and "export x from" load at once.
  const later = [...code.matchAll(/\bimport\(\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]).filter(local).map(to);
  const now = [...code.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{][^"'`;()]*?from\s*)?["']([^"']+\.m?js)["']/g)].map((m) => m[1]).filter(local).map(to);
  const workers = [...code.matchAll(/new URL\(\s*["'`]([^"'`]+\.js)["'`]/g)].map((m) => to(m[1]));
  const v = { gzip: gzipSync(code).length, brotli: brotliCompressSync(code).length, now, later: [...later, ...workers] };
  return cache.set(path, v).get(path);
}

async function follow(start) {
  const seen = new Set();
  const later = new Set();
  const todo = [...start];
  while (todo.length) {
    const p = todo.pop();
    if (seen.has(p)) continue;
    seen.add(p);
    const s = await script(p);
    if (s.missing) report.fail('missing-script', p, 'the page asks for a script that isn’t there');
    todo.push(...s.now);
    s.later.forEach((l) => later.add(l));
  }
  return { files: [...seen], later: [...later].filter((l) => !seen.has(l)) };
}

const sum = (files, k) => files.reduce((n, f) => n + (cache.get(f)?.[k] ?? 0), 0);
const table = [];
for (const route of [...pickRoutes([...pages, LOST], flags), ...(flags.route ? [] : talk)]) {
  const html = await read(route);
  if (html === undefined) {
    report.fail('missing-page', route, 'can’t be read');
    continue;
  }
  const tags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const src = tags.map((m) => m[1].match(/\bsrc=["']?([^"'\s>]+)/)?.[1]).filter(Boolean);
  const islands = [...html.matchAll(/(?:component-url|renderer-url)="([^"]+)"/g)].map((m) => m[1]);
  const inline = tags.filter((m) => !/\bsrc=/.test(m[1]) && !/ld\+json/.test(m[1])).map((m) => m[2]).join('\n');
  const { files, later } = await follow([...src, ...islands].filter((s) => s.startsWith('/')));
  src.filter((s) => /^https?:|^\/\//.test(s)).forEach((s) => report.fail('outside-script', route, s));
  const extra = inline.trim() ? gzipSync(inline).length : 0;
  for (const l of later) await script(l);

  const old = talk.includes(route);
  // A page has a demo when the build marks one, or when it has a slider to move.
  const demo = /\bdata-demo=|type="?range/.test(html) || /^\/tools\/./.test(route);
  const kind = old ? 'slides, exempt' : route === '/' ? 'home' : demo ? 'has a demo' : 'plain';
  const gzip = sum(files, 'gzip') + extra;
  const limit = LIMIT[kind];
  table.push({ route, kind, gzip, brotli: sum(files, 'brotli') + (inline.trim() ? brotliCompressSync(inline).length : 0), limit: limit ?? null, files: files.length, later: later.map((l) => ({ file: l, gzip: cache.get(l)?.gzip ?? 0 })) });
  if (limit && gzip > limit) report.fail('too-big', route, `${(gzip / KB).toFixed(1)}KB of JavaScript, the limit is ${limit / KB}KB: ${files.sort((a, b) => cache.get(b).gzip - cache.get(a).gzip).slice(0, 3).join(', ')}`);
  else report.ok();
}

const kb = (n) => (n / KB).toFixed(1).padStart(7);
console.log(`${'page'.padEnd(44)}${'gzip'.padStart(7)}${'brotli'.padStart(8)}  limit  kind`);
for (const t of table.filter((t) => t.kind !== 'slides, exempt')) {
  console.log(`${t.route.padEnd(44)}${kb(t.gzip)} ${kb(t.brotli)}  ${t.limit ? `${t.limit / KB}KB`.padEnd(5) : '-    '}  ${t.kind}`);
  for (const l of t.later) console.log(`${`  later: ${l.file.split('/').pop()}`.padEnd(44)}${kb(l.gzip)}`);
}
const slides = table.filter((t) => t.kind === 'slides, exempt');
if (slides.length) console.log(`${`${slides.length} slides, exempt`.padEnd(44)}${kb(Math.min(...slides.map((s) => s.gzip)))} to ${kb(Math.max(...slides.map((s) => s.gzip))).trim()}`);

site.close();
report.extra = { base: site.base, table };
report.end();
