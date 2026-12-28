// Proves that the checks can fail. Builds small sites with one planted fault per page, runs each
// script on them, and fails when a fault isn't caught or when a healthy page raises an alarm.
//
//   node scripts/qa/selftest.mjs [audit a11y controls size links deploy lighthouse sheets e2e]
//                                [--dist=dist] [--keep]
//
// `e2e` plants faults in a copy of a real build, so it needs one (--dist). `sheets` needs the
// private prototype. Both are skipped when that is missing.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { args, PRIVATE, ROOT, walk } from './lib.mjs';
import { FAULTS, RATE_FAULT, startFakeDeploy } from './fake-deploy.mjs';

const flags = args();
const only = flags._;
const TMP = mkdtempSync(join(tmpdir(), 's-natt-selftest-'));
const results = [];

const tell = (tool, ok, text) => {
  results.push({ tool, ok, text });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${tool}: ${text}`);
};

const css = `
@font-face{font-family:"Bai Jamjuree";font-weight:600;src:url(/f/bai-jamjuree-latin-600-normal.woff2)}
@font-face{font-family:"Anuphan";font-weight:400;src:url(/f/anuphan-latin-400-normal.woff2);unicode-range:U+0-FF,U+2000-206F}
@font-face{font-family:"Anuphan";font-weight:400;src:url(/f/anuphan-thai-400-normal.woff2);unicode-range:U+E00-E7F}
*{box-sizing:border-box}body{margin:0;font:400 17px/1.6 "Anuphan",sans-serif;background:#fff;color:#17120f}
h1,h2{font:600 40px/1.08 "Bai Jamjuree",sans-serif}main{padding:20px}a{color:inherit}
:focus-visible{outline:3px solid #bc2f08;outline-offset:3px}button,input,textarea{font:inherit;min-height:44px}
header{position:sticky;top:0;background:#fff;padding:10px 20px}.skip{position:absolute;top:-60px;z-index:9}.skip:focus{top:8px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.box{max-height:120px;overflow:auto;border:2px solid #17120f}`;
const page = (body, { head = '', title = 'Fixture' } = {}) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/site.css">${head}</head><body><a class="skip" href="#main">Skip to the content</a><header><a href="/">Name</a></header><main id="main" tabindex="-1"><h1>A heading that is long enough to wrap on a phone</h1><p>Plain text for this page.</p>${body}</main></body></html>`;

/** Things that look odd and are fine. None of them may raise an alarm. */
const HEALTHY = `<span class="sr">Only for screen readers, and much longer than its one pixel box</span>
<details><summary>A story</summary><p>${'Hidden words until it opens. '.repeat(12)}</p></details>
<div class="box" tabindex="0" role="region" aria-label="Rows"><ul>${'<li>A row in a list that scrolls</li>'.repeat(40)}</ul></div><p>Text right below the scrolling list.</p>
<h2 style="line-height:1">Two tight lines of a heading that wraps around on small screens</h2>
<p style="position:absolute;left:-9999px"><label>Leave this empty <input name="bot" tabindex="-1"></label></p>
<p lang="th">สินเชื่อ บัญชี ธนาคาร</p><p>One <b>bold</b> and one <a href="/">link</a> on a line.</p>
<svg viewBox="0 0 100 20" role="img" aria-label="Two labels"><text x="0" y="14" font-size="10">Left</text><text x="60" y="14" font-size="10">Right</text></svg>`;

function site(name, pages, { files = {}, csp = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'" } = {}) {
  const dir = join(TMP, name);
  const put = (f, s) => {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), s);
  };
  put('site.css', css);
  put('_headers', `/*\n  Content-Security-Policy: ${csp}\n`);
  put('404.html', page('<p>There is nothing here.</p>'));
  cpSync(join(ROOT, 'src/assets/fonts'), join(dir, 'f'), { recursive: true });
  for (const [route, html] of Object.entries({ '/': page(HEALTHY), ...pages })) put(`${route}index.html`, html);
  for (const [f, s] of Object.entries(files)) put(f, s);
  return dir;
}

const run = (script, argv, env = {}) =>
  new Promise((done) => {
    const json = join(TMP, `${script}-${results.length}.json`);
    const p = spawn(process.execPath, [join(ROOT, `scripts/qa/${script}.mjs`), ...argv, `--json=${json}`], { cwd: ROOT, env: { ...process.env, ...env } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => {
      let data = { problems: [], notes: [] };
      try {
        data = JSON.parse(readFileSync(json, 'utf8'));
      } catch {
        /* reported below as a missing result */
      }
      done({ code, out, ...data });
    });
  });

/** Every page in `plan` must fail with its check, and no page may fail with anything else. */
function judge(tool, r, plan, clean = ['/']) {
  const say = (ok, text) => {
    results.push({ tool, ok, text });
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${tool}: ${text}`);
  };
  say(r.code === 1, `exits with 1 when something is wrong (got ${r.code})`);
  for (const [route, check] of Object.entries(plan)) {
    const mine = r.problems.filter((p) => p.where.split(' ')[0] === route);
    const hit = mine.find((p) => p.check === check || p.check.startsWith(`${check} `));
    say(Boolean(hit), `catches ${check} on ${route}${hit ? '' : `. It reported: ${mine.map((p) => p.check).join(', ') || 'nothing'}`}`);
  }
  for (const route of clean) {
    const mine = r.problems.filter((p) => p.where.split(' ')[0] === route);
    say(mine.length === 0, `no false alarm on ${route}${mine.length ? `: ${mine[0].check} ${mine[0].detail}` : ''}`);
  }
  if (!r.problems.length) console.log(r.out.slice(-1500));
}
const wanted = (t) => !only.length || only.includes(t);

if (wanted('audit')) {
  const js = (s) => ({ head: `<script defer src="${s}"></script>` });
  const dir = site(
    'audit',
    {
      '/wide/': page('<div style="width:2000px;height:20px;background:#ff5426"></div>'),
      '/wide-hidden/': page(`<style></style><div style="overflow-x:visible"><p>${'x'.repeat(400)}</p></div>`).replace('<body>', '<body style="overflow-x:clip">').replace('<style></style>', ''),
      '/cut-side/': page('<p style="width:120px;overflow:hidden;white-space:nowrap">This sentence is far too long for its box</p>'),
      '/cut-below/': page('<div style="height:40px;overflow:hidden"><p>One line that fits.</p><p>One line that does not.</p></div>'),
      '/overlap/': page('<h2>Two lines</h2><p style="margin-top:-80px">that sit on each other</p>'),
      // Sticky, but see-through: the text behind it shows, so this is a fault too.
      '/overlap-clear/': page('<h2>Two lines</h2><p style="margin-top:-80px;position:sticky;top:60px">that sit on each other</p>'),
      '/throws/': page('', js('/throws.js')),
      '/console/': page('', js('/console.js')),
      '/image/': page('<img src="/missing.png" alt="A missing picture" width="10" height="10">'),
      '/policy/': page('<script>document.title="x"</script>'),
      '/shift/': page('<div id="late"></div><p>This paragraph gets pushed down.</p><p>And this one too, with a few more words.</p>', js('/shift.js')),
      '/font-missing/': page('').replace('/site.css', '/broken.css'),
      '/font-none/': page('').replace('/site.css', '/none.css'),
      '/story/': page('<details><summary>Open me</summary><p style="width:3000px;background:#eee">Too wide, but only when open.</p></details>'),
    },
    {
      files: {
        'throws.js': 'null.boom',
        'console.js': 'console.error("planted")',
        'shift.js': 'setTimeout(() => { document.getElementById("late").style.height = "500px" }, 200)',
        'broken.css': css.replace('bai-jamjuree-latin', 'not-there'),
        'none.css': css.replace(/@font-face\{[^}]*\}/g, ''),
      },
    },
  );
  const r = await run('audit', [dir, '--width=390,1280', '--theme=light', '--port=4419']);
  judge('audit', r, { '/wide/': 'sideways', '/wide-hidden/': 'sideways', '/cut-side/': 'cut-off', '/cut-below/': 'cut-off', '/overlap/': 'overlap', '/overlap-clear/': 'overlap', '/throws/': 'error', '/console/': 'error', '/image/': 'request', '/policy/': 'policy', '/shift/': 'layout-shift', '/font-missing/': 'font', '/font-none/': 'font', '/story/': 'sideways' }, ['/', '/nothing-at-this-address/']);
}

if (wanted('a11y')) {
  const dir = site(
    'a11y',
    {
      '/contrast/': page('<p style="color:#bbb">Pale words on white.</p>'),
      '/no-label/': page('<input type="text">'),
      '/headings/': page('<h3>Skips a level</h3>'),
      '/in-story/': page('<details><summary>Open</summary><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="20" height="20"></details>'),
      '/trap/': page('<button id="t">Stay here</button><button>Next</button>', { head: '<script defer src="/trap.js"></script>' }),
      '/no-focus/': page('<button style="outline:none">No ring</button>'),
      '/pale-focus/': page('<button style="outline-color:#eee">Pale ring</button>'),
      '/skipped/': page('<button tabindex="-1">Can’t reach me</button>'),
      '/mouse-only/': page('<div style="cursor:pointer">Press me</div>'),
      '/covered/': page('<div style="position:relative"><button>Under</button><div style="position:absolute;inset:0;background:#fff"></div></div>'),
    },
    { files: { 'trap.js': 'document.getElementById("t").addEventListener("keydown", (e) => { if (e.key === "Tab") e.preventDefault() })' } },
  );
  const r = await run('a11y', [dir, '--width=1280', '--theme=light', '--port=4419']);
  judge('a11y', r, { '/contrast/': 'axe', '/no-label/': 'axe', '/headings/': 'axe heading-order', '/in-story/': 'axe', '/trap/': 'trap', '/no-focus/': 'focus-invisible', '/pale-focus/': 'focus-invisible', '/skipped/': 'unreachable', '/mouse-only/': 'mouse-only', '/covered/': 'focus-hidden' });
}

if (wanted('controls')) {
  const demo = (body, js) => page(`<div class="demo">${body}<p id="out" style="overflow-wrap:anywhere"></p></div>`, { head: `<script defer src="/${js}.js"></script>` });
  const text = '<label for="i">Words</label><textarea id="i"></textarea><button type="button">Go</button>';
  const slider = '<label for="i">Amount</label><input id="i" type="range" min="0" max="10" value="5">';
  const on = (code) => `const i=document.getElementById("i"),o=document.getElementById("out"),b=document.querySelector(".demo button");${code}`;
  const dir = site(
    'controls',
    {
      '/good/': demo(`${text}<label for="n">Number</label><input id="n" type="number" value="3">`, 'good'),
      '/nan/': demo(slider, 'nan'),
      '/number/': demo('<label for="i">Number</label><input id="i" type="number" value="3">', 'number'),
      '/html/': demo(text, 'html'),
      '/throws/': demo(text, 'throws'),
      '/wide/': demo(text, 'wide'),
      '/locked/': demo('<button type="button">Run</button>', 'locked'),
      '/slow/': demo(text, 'slow'),
    },
    {
      files: {
        'good.js': on('b.onclick=()=>{o.textContent=i.value.slice(0,300)}'),
        'nan.js': on('i.oninput=()=>{o.textContent=`${(i.value-5)/(10-i.value)*0/(10-i.value)}`}'),
        'number.js': on('i.oninput=()=>{o.textContent=`about ${parseInt(i.value)} times`}'),
        'html.js': on('b.onclick=()=>{o.innerHTML=i.value}'),
        'throws.js': on('b.onclick=()=>{o.textContent=i.value.split("\\n")[1].length}'),
        'wide.js': on('o.style.overflowWrap="normal";b.onclick=()=>{o.textContent=i.value}'),
        'locked.js': on('b.onclick=()=>{b.disabled=true}'),
        'slow.js': on('b.onclick=()=>{const t=performance.now();while(i.value.length>9000&&performance.now()-t<1500);}'),
      },
    },
  );
  const r = await run('controls', [dir, '--width=390', '--port=4419']);
  judge('controls', r, { '/nan/': 'bad-value', '/number/': 'bad-value', '/html/': 'html-injected', '/throws/': 'error', '/wide/': 'sideways', '/slow/': 'slow', '/locked/': 'stuck' }, ['/', '/good/']);
}

if (wanted('size')) {
  // Random letters don't compress, so the sizes below are close to the real thing.
  const noise = (n) => `export const a="${Array.from({ length: n }, () => String.fromCharCode(97 + Math.random() * 26)).join('')}";`;
  const tag = (s) => ({ head: `<script type="module" src="${s}"></script>` });
  const dir = site(
    'size',
    {
      '/': page('', tag('/home.js')),
      '/small/': page('', tag('/small.js')),
      '/big/': page('', tag('/big.js')),
      '/import/': page('', tag('/import.js')),
      '/demo/': page('<div data-demo="x"></div>', tag('/big.js')),
      '/gone/': page('', tag('/gone.js')),
    },
    { files: { 'home.js': noise(20_000), 'small.js': 'import("./big.js")', 'big.js': noise(30_000), 'import.js': 'import{a}from"./big.js";console.log(a)' } },
  );
  const r = await run('size', [dir, '--port=4419']);
  judge('size', { ...r, problems: r.problems.map((p) => (p.where === '/gone.js' ? { ...p, where: '/gone/' } : p)) }, { '/big/': 'too-big', '/import/': 'too-big', '/gone/': 'missing-script' }, ['/', '/small/', '/demo/']);
}

if (wanted('links')) {
  const server = createServer((q, s) => s.writeHead(Number(q.url.slice(1)) || 200).end()).listen(0);
  await new Promise((r) => server.once('listening', r));
  const out = `http://localhost:${server.address().port}`;
  const a = (h) => page(`<a href="${h}">A link</a>`);
  const dir = site('links', {
    '/good/': page(`<a href="/#main">Home</a><a href="${out}/200">Fine</a><a href="/site.css">A file</a>`),
    '/broken/': a('/not-here/'),
    '/anchor/': a('/good/#nowhere'),
    '/field/': page('<a href="/field/#email">A link</a><input name="email">'),
    '/twice/': page('<p id="here">One</p><p id="here">Two</p>'),
    '/slash/': a('/good'),
    '/mail/': a('mailto:someone@example.com'),
    '/empty/': a('#'),
    '/picture/': page('<img src="/none.png" alt="">'),
    '/outside/': a(`${out}/404`),
    '/repo/': a('https://github.com/S-Nuttapong/s-natt/blob/master/experiments/not-in-this-repo.mjs'),
    '/waiting/': a('https://github.com/S-Nuttapong/s-natt/blob/master/experiments/README.md'),
    '/blocked/': page(`<a href="${out}/403">1</a><a href="${out}/429">2</a><a href="${out}/999">3</a>`),
  });
  const r = await run('links', [dir]);
  server.close();
  judge('links', r, { '/broken/': 'broken', '/anchor/': 'no-anchor', '/field/': 'no-anchor', '/twice/': 'double-id', '/slash/': 'no-slash', '/mail/': 'contact-link', '/empty/': 'empty-link', '/picture/': 'broken', '/outside/': 'outside', '/repo/': 'outside' }, ['/', '/good/', '/blocked/', '/waiting/']);
  // Before master is pushed GitHub answers 404 here, and afterwards 200. Neither may be mislabelled.
  const mine = r.outside?.find((o) => o.url.endsWith('experiments/README.md'));
  tell('links', mine?.verdict === (mine?.status === 200 ? 'passed' : 'waiting for master'), `an experiment that isn’t on master yet is “waiting for master” (GitHub answered ${mine?.status})`);
  const by = r.notes.filter((n) => n.check === 'blocked, check by hand').length;
  results.push({ tool: 'links', ok: by === 3, text: `403, 429 and 999 are listed as blocked (${by} of 3)` });
  console.log(`${by === 3 ? 'ok  ' : 'FAIL'} links: 403, 429 and 999 are listed as blocked (${by} of 3)`);
}

if (wanted('deploy')) {
  // A made-up private folder, so the test needs none of the real one.
  const secret = join(TMP, 'private');
  mkdirSync(join(secret, 'posts'), { recursive: true });
  writeFileSync(join(secret, 'facts.json'), JSON.stringify({ facts: [{ id: 'llamas', cleared: false, patterns: ['\\b42 llamas\\b'] }] }));
  writeFileSync(join(secret, 'posts/01-x.md'), '---\ntitle: A draft about llamas\nslug: a-draft\nsummary: What nobody tells you about llamas.\nreviewed: false\n---\nThis is the first line of a draft that nobody has approved yet, so it must not appear anywhere.\n');
  // It stands in for San's check of the wording, and is called the same way.
  mkdirSync(join(secret, 'update-2'));
  writeFileSync(
    join(secret, 'update-2/check-copy.mjs'),
    `import { readFileSync, readdirSync } from 'node:fs';
const bad = readdirSync(process.argv[2], { recursive: true }).filter((f) => f.endsWith('.html') && /quick learner/.test(readFileSync(process.argv[2] + '/' + f, 'utf8').replace(/<[^>]+>/g, '')));
console.log(bad.map((f) => f + ': praise').join('\\n') || 'fine');
process.exit(bad.length ? 1 : 0);`,
  );
  const env = { QA_PRIVATE: secret, QA_AS_DEPLOY: '1' };
  const good = await startFakeDeploy();
  const fine = await run('deploy-check', [good.url], env);
  good.close();
  results.push({ tool: 'deploy', ok: fine.code === 0, text: 'passes a healthy deploy' });
  console.log(`${fine.code === 0 ? 'ok  ' : 'FAIL'} deploy: passes a healthy deploy${fine.code ? `\n${fine.out}` : ''}`);
  // On a local server, what only the real host does is a note.
  const bare = await startFakeDeploy('capital letters lead nowhere');
  const local = await run('deploy-check', [bare.url], { QA_PRIVATE: secret });
  bare.close();
  tell('deploy', local.code === 0 && local.notes.some((n) => n.check === 'local-server'), 'turns host-only faults into notes on a local server');
  // The real check, when it is here, has to catch the same line at an address.
  if (existsSync(join(PRIVATE, 'update-2/check-copy.mjs'))) {
    const s = await startFakeDeploy('a line that praises San');
    const r = await run('deploy-check', [s.url], { QA_AS_DEPLOY: '1' });
    s.close();
    tell('deploy', r.problems.some((p) => p.check === 'wording' && p.where === '/work/'), 'San’s own check of the wording reads a deployed address');
  }
  for (const [fault, want] of [['', 0], [RATE_FAULT, 1]]) {
    const s = await startFakeDeploy(fault);
    const r = await run('deploy-check', [s.url, '--rate=0.05'], env);
    s.close();
    tell('deploy', r.code === want && r.problems.every((p) => p.check === 'rate') && / 429/.test(r.out), want ? 'catches a missing rate limit with --rate' : 'sees the 429 of a working rate limit with --rate');
  }
  for (const [fault, check] of Object.entries(FAULTS)) {
    const bad = await startFakeDeploy(fault);
    const r = await run('deploy-check', [bad.url], env);
    bad.close();
    const hit = r.code === 1 && r.problems.some((p) => p.check === check);
    const others = [...new Set(r.problems.map((p) => p.check).filter((c) => c !== check))];
    results.push({ tool: 'deploy', ok: hit, text: fault });
    console.log(`${hit ? 'ok  ' : 'FAIL'} deploy: catches “${fault}” as ${check}${others.length ? ` (also ${others.join(', ')})` : ''}${hit ? '' : `\n${r.out.slice(-800)}`}`);
  }
}


if (wanted('lighthouse')) {
  const noise = Array.from({ length: 900_000 }, () => String.fromCharCode(97 + Math.random() * 26)).join('');
  const dir = site(
    'lighthouse',
    { '/heavy/': page('', { head: '<script src="/heavy.js"></script>' }), '/pale/': page('<p style="color:#bbb">Pale words on white.</p>'), '/fine/': page('<p>Nothing wrong here.</p>') },
    { files: { 'heavy.js': `window.x="${noise}"` } },
  );
  const r = await run('lighthouse', [dir, '--runs=1', '--port=4419', '--route=/heavy/,/pale/,/fine/']);
  judge('lighthouse', r, { '/heavy/': 'lcp', '/pale/': 'accessibility' }, ['/fine/']);
}

if (wanted('sheets')) {
  if (!existsSync(join(PRIVATE, 'reference.html'))) console.log('skip sheets: no prototype here');
  else {
    const dir = site('sheets', { '/work/': page('<section class="case"><h2>A case</h2></section>') });
    const r = await run('sheets', [dir, '--name=selftest', '--route=/,/work/', '--width=390', '--theme=light', '--state=pages,story', '--port=4419']);
    tell('sheets', r.code === 1 && /has 0 scenes/.test(r.out), 'says so when the seven scenes are missing');
    const out = join(PRIVATE, 'tmp/qa/sheets/selftest');
    const index = JSON.parse(readFileSync(join(out, 'index.json'), 'utf8')).sheets;
    tell('sheets', index.some((s) => s.route === '/work/') && index.every((s) => existsSync(join(out, s.file))), 'every sheet in the index exists');
    rmSync(out, { recursive: true, force: true });
  }
}

if (wanted('e2e')) {
  const dist = join(ROOT, flags.dist ?? 'dist');
  if (!existsSync(join(dist, 'work/index.html'))) console.log('skip e2e: no finished build here. Give one with --dist=<folder>');
  else {
    const copy = join(TMP, 'broken');
    cpSync(dist, copy, { recursive: true });
    const edit = (f, from, to) => {
      const s = readFileSync(f, 'utf8');
      if (!from.test(s)) throw new Error(`selftest: nothing to break in ${f}`);
      writeFileSync(f, s.replace(from, to));
    };
    rmSync(join(copy, 'national-coding-day/7'), { recursive: true });
    edit(join(copy, 'national-coding-day/25/index.html'), /<a href="\/" class/, '<a href="/national-coding-day/26" class');
    edit(join(copy, 'about/index.html'), /<h1/, '<img src="/gone.png" alt=""><h1');
    edit(join(copy, 'work/index.html'), /<details/, '<details open');
    for (const f of walk(join(copy, '_astro')).filter((f) => f.endsWith('.js'))) if (/ each time`/.test(readFileSync(f, 'utf8'))) edit(f, / each time`/g, ' for each`');
    edit(join(copy, 'tools/index.html'), / · San Saelek<\/title>/, ' | San Saelek</title>');
    edit(join(copy, 'live/index.html'), /<\/head>/, '<script type="application/ld+json">{"jobTitle":"x"}</script></head>');
    edit(join(copy, 'index.html'), /<h2>What should it never touch\?/, '<h2>2019: what should it never touch?');
    edit(join(copy, 'index.html'), /href="\/work\/#unused-code"/, 'href="/work/#gone"');
    edit(join(copy, 'index.html'), /\d jobs of 9/, '1 jobs of 9');
    edit(join(copy, 'tools/lit-algo/index.html'), /B07,46,217,5200/g, (m, at, s) => (s.indexOf(m) === at ? 'B07,46,217,5201' : 'B07,46,218,5200'));
    edit(join(copy, '404.html'), /class="btn o"/, 'class="btn"');
    edit(join(copy, 'tools/lit-algo/index.html'), /This needs JavaScript to respond\./, '');
    const out = await new Promise((done) => {
      const p = spawn('npx', ['playwright', 'test', '--project=chromium', '--reporter=line'], { cwd: ROOT, env: { ...process.env, SITE_DIR: copy, PORT: '4419' } });
      let text = '';
      p.stdout.on('data', (d) => (text += d));
      p.stderr.on('data', (d) => (text += d));
      p.on('close', (code) => done({ code, text }));
    });
    const failed = out.text.slice(out.text.lastIndexOf(' failed\n') - 10);
    tell('e2e', out.code === 1, 'exits with 1 when something is wrong');
    for (const [what, name] of [['a missing slide', 'all 26 slides'], ['an old slide fault', 'the arrows lead'], ['a missing picture', '/about/ opens'], ['a story that opens by itself', 'a story opens and closes'], ['a wrong answer', 'AEO size'], ['a second main button on the 404 page', 'an unknown address'], ['a demo that doesn’t say it needs JavaScript', 'every demo says'], ['an old browser title', 'browser titles'], ['a job title in the code', 'structured data gives'], ['a year in the story', 'no years and no job title'], ['a question that leads nowhere', 'six questions'], ['a number that isn’t the demo’s', 'the numbers under the questions'], ['birds without their copy', 'the birds hold']]) tell('e2e', failed.includes(name), `catches ${what}`);
    const healthy = !failed.includes('/tools/ opens');
    tell('e2e', healthy, `healthy pages still pass${healthy ? '' : `\n${failed}`}`);
  }
}

const bad = results.filter((r) => !r.ok);
if (!flags.keep) rmSync(TMP, { recursive: true, force: true });
else console.log(`Fixtures are in ${TMP}`);
console.log(`\nselftest: ${bad.length ? `${bad.length} of ${results.length} failed` : `all ${results.length} passed`}`);
process.exitCode = bad.length ? 1 : 0;
