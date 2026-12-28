// A small pretend deploy for selftest.mjs. Healthy by default, or with one planted fault.
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';

const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'";
const MODEL = POLICY.replace("connect-src 'self'", "connect-src 'self' https://huggingface.co");
/** The first bytes of a PNG, which say how big it is. */
const png = (w, h) => {
  const b = Buffer.alloc(33);
  b.write('\x89PNG\r\n\x1a\n', 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};
const doc = (path, body, { title = path === '/' ? 'San Saelek' : `Page ${path} · San Saelek`, data = '', about = `All about ${path} on a test site`, canonical = path, extra = '' } = {}) =>
  `<!doctype html><html lang="en"><head>${title && `<title>${title}</title>`}<meta name="description" content="${about}"><link rel="canonical" href="https://s-natt.dev${canonical}"><meta property="og:title" content="x"><meta property="og:description" content="x"><meta property="og:image" content="https://s-natt.dev/og/home.png"><meta property="og:image:alt" content="x"><meta name="twitter:card" content="x"><link rel="stylesheet" href="/_astro/a.123.css">${extra}${data && `<script type="application/ld+json">${data}</script>`}</head><body><header>San Saelek</header><main><h1>${path}</h1>${body}</main></body></html>`;
const PERSON = { '@context': 'https://schema.org', '@type': 'Person', '@id': 'https://s-natt.dev/#san', name: 'San Saelek', url: 'https://s-natt.dev/', sameAs: ['https://example.com/san'] };
const FORM = '<form name="contact" method="POST" action="/thanks/"><input type="hidden" name="form-name" value="contact"><p hidden><input name="bot-field"></p><input name="name"><textarea name="message"></textarea><button>Send</button></form>';

/** Fault -> the check that has to catch it. */
export const FAULTS = {
  'a page is gone': 'page',
  'two policies on one page': 'policy-count',
  'no policy on one page': 'policy-count',
  'model hosts on the wrong page': 'model-hosts',
  'worker without model hosts': 'model-hosts',
  'no nosniff header': 'security-header',
  'a slide is gone': 'talk',
  'no redirect to the slash': 'slash',
  'an old talk fault': 'talk-fault',
  'a talk file is gone': 'file',
  'the 404 page answers 200': 'not-found',
  'someone else’s 404 page': 'not-found',
  'hashed files not kept': 'cache',
  'pages kept for a day': 'cache',
  'no share image': 'share-image',
  'form without a trap': 'form',
  'form without a name': 'form',
  'the form leads nowhere': 'form',
  'no policy on the page after the form': 'policy-count',
  'an uncleared fact': 'uncleared-fact',
  'an uncleared fact in a script': 'uncleared-fact',
  'a draft post': 'draft-post',
  'a note left in': 'unfinished',
  'sample numbers': 'sample-numbers',
  'the review build': 'review-build',
  'bad input is accepted': 'count',
  'big input is accepted': 'count',
  'other sites can count': 'count',
  'stats are broken': 'stats',
  'no policy at index.html': 'policy-count',
  'two policies on a missing slide': 'policy-count',
  'a missing file kept for a year': 'cache',
  'an unchanged page sent again': 'cache',
  'a page without a title': 'head',
  'two pages with one description': 'head',
  'a wrong canonical address': 'head',
  'a slide without a preview': 'share-image',
  'a small share image': 'share-image',
  'no robots.txt': 'robots',
  'robots.txt shuts everyone out': 'robots',
  'no favicon.ico': 'icon',
  'a page instead of favicon.ico': 'icon',
  'a small phone icon': 'icon',
  'capital letters lead nowhere': 'redirect',
  'the question mark gets lost': 'redirect',
  'HEAD is refused': 'head-request',
  'every question mark is worked out again': 'stats-cache',
  'one name gets its own copy': 'stats-cache',
  'GET counts too': 'count',
  'a batch without a sender counts': 'count',
  'too many requests': 'try-later',
  'a link with a draft’s address': 'draft-post',
  'a draft’s summary': 'draft-post',
  'an old browser title': 'title-form',
  'more than a name on the home tab': 'title-form',
  'the 404 page has an old title': 'title-form',
  'a job title in the code': 'structured-data',
  'structured data that can’t be read': 'structured-data',
  'home doesn’t say who San is': 'structured-data',
  'the feed has an old name': 'feed',
  'a line that praises San': 'wording',
};
/** The same, for a run with --rate. */
export const RATE_FAULT = 'no rate limit';

export async function startFakeDeploy(fault = '') {
  const is = (f) => fault === f;
  const pages = { '/': '', '/work/': 'Some work.', '/about/': FORM, '/tools/grind-house/': '<script type="module" src="/_astro/grind.123.js"></script>' };
  if (is('an uncleared fact')) pages['/work/'] = 'I looked after 42 <b>llamas</b>.';
  if (is('a link with a draft’s address')) pages['/work/'] = '<a href="https://example.com/a-draft/">Read</a>';
  if (is('a draft’s summary')) pages['/work/'] = 'What nobody tells you about llamas.';
  if (is('a draft post')) pages['/work/'] = '<a href="/x/">A draft about llamas</a>';
  if (is('a note left in')) pages['/work/'] = 'TODO: write this.';
  if (is('sample numbers')) pages['/work/'] = '<b>These are sample numbers</b> until the real ones arrive.';
  if (is('the review build')) pages['/work/'] = '<p class="draft">Not cleared yet: only in this review build</p>';
  if (is('form without a trap')) pages['/about/'] = FORM.replace(/<p hidden>.*?<\/p>/, '');
  if (is('form without a name')) pages['/about/'] = FORM.replace('name="contact" ', '');
  if (is('a line that praises San')) pages['/work/'] = 'I’m a quick <b>learner</b>.';
  const files = {
    '/_astro/a.123.css': ['text/css', 'body{}'],
    '/_astro/talk.123.css': ['text/css', 'p{}'],
    '/_astro/grind.123.js': ['text/javascript', `new Worker(new URL("/_astro/grind.worker.123.js",import.meta.url));${is('an uncleared fact in a script') ? '"42 llamas"' : ''}`],
    '/_astro/grind.worker.123.js': ['text/javascript', 'self.onmessage=()=>{}'],
    '/og/home.png': ['image/png', png(is('a small share image') ? 600 : 1200, is('a small share image') ? 315 : 630)],
    '/robots.txt': ['text/plain', `User-agent: *\n${is('robots.txt shuts everyone out') ? 'Disallow: /' : 'Allow: /'}\n\nSitemap: https://s-natt.dev/sitemap-index.xml\n`],
    '/favicon.ico': is('a page instead of favicon.ico') ? ['text/html', '<h1>Hello</h1>'] : ['image/x-icon', Buffer.from([0, 0, 1, 0, 1, 0])],
    '/apple-touch-icon.png': ['image/png', png(is('a small phone icon') ? 57 : 180, is('a small phone icon') ? 57 : 180)],
    '/rss.xml': ['application/xml', `<rss><channel><title>${is('the feed has an old name') ? 'A feed' : 'San Saelek'}</title></channel></rss>`],
  };
  const slide = (n) => {
    const t = doc(`/national-coding-day/${n === 'start' ? '' : `${n}/`}`, `${n}<link href="/_astro/talk.123.css">${is('an old talk fault') && n === '25' ? '<a href="/national-coding-day/26">next</a>' : ''}`);
    return is('a slide without a preview') && n === '9' ? t.replace(/<meta property="og:image" [^>]*>/, '') : t;
  };
  const who = JSON.stringify(PERSON);
  const heads = {
    '/': { data: is('home doesn’t say who San is') ? '' : who, ...(is('more than a name on the home tab') && { title: 'San Saelek · Somebody' }) },
    '/about/': { data: who },
    ...(is('an old browser title') && { '/work/': { title: 'Work | San Saelek' } }),
    ...(is('a job title in the code') && { '/work/': { data: JSON.stringify({ ...PERSON, jobTitle: 'Something' }) } }),
    ...(is('structured data that can’t be read') && { '/work/': { data: '{"@type":' } }),
    ...(is('a page without a title') && { '/work/': { title: '' } }),
    ...(is('two pages with one description') && { '/work/': { about: 'The same words' }, '/about/': { about: 'The same words', data: who } }),
    ...(is('a wrong canonical address') && { '/work/': { canonical: '/' } }),
  };
  const counted = [];
  const kept = new Set();
  const talk = (p) => p.match(/^\/national-coding-day\/(?:(\d+)\/)?$/);
  const isTalk = (p) => talk(p) && (talk(p)[1] === undefined || (Number(talk(p)[1]) >= 1 && Number(talk(p)[1]) <= 25));

  const server = createServer((req, res) => {
    const { pathname, search } = new URL(req.url, 'http://x');
    const file = pathname.endsWith('/index.html');
    const path = file ? pathname.slice(0, -10) : pathname;
    const head = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=()' };
    if (is('no nosniff header')) delete head['x-content-type-options'];
    const send = (status, type, body, more = {}) => {
      const zip = /text|javascript/.test(type) && body.length > 0;
      res.writeHead(status, { ...head, 'content-type': type, ...(zip && { 'content-encoding': 'gzip' }), 'cache-control': is('pages kept for a day') ? 'public, max-age=86400' : 'public,max-age=0,must-revalidate', ...more }).end(zip ? gzipSync(body) : body);
    };
    if (req.method === 'HEAD' && is('HEAD is refused')) return send(405, 'text/plain', '');
    const page = (body, policy = POLICY, status = 200) => send(status, 'text/html; charset=utf-8', body, policy ? { 'content-security-policy': policy } : {});

    if (path === '/api/stats') {
      if (req.method !== 'GET') return send(404, 'text/plain', '');
      if (/[?&]unused=/.test(search)) return send(is('one name gets its own copy') ? 200 : 400, 'text/plain', '', { 'cache-control': 'no-store' });
      // Netlify has several servers, so the first question after the first answer may still miss.
      const key = is('every question mark is worked out again') ? `${search}${kept.size}` : 'one';
      const hit = kept.has(key);
      kept.add(key);
      return send(200, 'application/json', is('stats are broken') ? '{}' : '{"since":null,"days":[]}', { 'cache-status': `"Netlify Edge"; ${hit ? 'hit; ttl=3600' : 'fwd=miss'}` });
    }
    if (path === '/api/count') {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        const reply = (n) => send(n, 'text/plain', '');
        if (req.method !== 'POST') return reply(is('GET counts too') ? 204 : 405);
        counted.push(1);
        if (is('too many requests') || (counted.length > 10 && !is(RATE_FAULT))) return reply(429);
        if (!req.headers.origin && is('a batch without a sender counts')) return reply(204);
        if (req.headers.origin !== `http://${req.headers.host}` && !is('other sites can count')) return reply(403);
        if (body.length > 512) return reply(is('big input is accepted') ? 204 : 413);
        return reply(body === '{"l":3}' || is('bad input is accepted') ? 204 : 400);
      });
      return;
    }
    if (path === '/sitemap-index.xml') return send(200, 'application/xml', '<loc>https://s-natt.dev/sitemap-0.xml</loc>');
    if (path === '/sitemap-0.xml') return send(200, 'application/xml', Object.keys(pages).map((p) => `<loc>https://s-natt.dev${p}</loc>`).join(''));
    const gone = (is('a page is gone') && path === '/work/') || (is('a slide is gone') && path === '/national-coding-day/7/') || (is('a talk file is gone') && path === '/_astro/talk.123.css') || (is('no share image') && path === '/og/home.png') || (is('no robots.txt') && path === '/robots.txt') || (is('no favicon.ico') && path === '/favicon.ico');
    if (path === '/thanks/' && !is('the form leads nowhere')) return page(doc(path, '', { extra: '<meta name="robots" content="noindex">' }), is('no policy on the page after the form') ? '' : POLICY);
    const small = path.toLowerCase();
    if (small !== path && !small.includes('nan') && !is('capital letters lead nowhere')) return send(301, 'text/html', '', { location: small });
    if (!gone) {
      if (path in pages) {
        let policy = path === '/tools/grind-house/' ? MODEL : POLICY;
        if (path === '/work/' && is('two policies on one page')) policy = `${POLICY}, ${POLICY}`;
        if (path === '/work/' && is('no policy on one page')) policy = '';
        if (path === '/work/' && is('model hosts on the wrong page')) policy = MODEL;
        if (file && is('no policy at index.html')) policy = '';
        if (path === '/' && !file) {
          if (req.headers['if-none-match'] === '"one"' && !is('an unchanged page sent again')) return res.writeHead(304, head).end();
          return send(200, 'text/html; charset=utf-8', doc(path, pages[path], heads[path]), { 'content-security-policy': policy, etag: '"one"' });
        }
        return page(doc(path, pages[path], heads[path]), policy);
      }
      if (isTalk(path)) return page(slide(talk(path)[1] ?? 'start'));
      if (path in files)
        return send(200, ...files[path], {
          'cache-control': is('hashed files not kept') || !path.startsWith('/_astro/') ? 'public,max-age=0,must-revalidate' : 'public, max-age=31536000, immutable',
          ...(path.includes('worker') && { 'content-security-policy': is('worker without model hosts') ? POLICY : MODEL }),
        });
      if (`${path}/` in pages || isTalk(`${path}/`)) return is('no redirect to the slash') ? send(302, 'text/html', '', { location: '/' }) : send(301, 'text/html', '', { location: `${path}/${is('the question mark gets lost') ? '' : search}` });
    }
    const twice = is('two policies on a missing slide') && path.startsWith('/national-coding-day/');
    const kept404 = is('a missing file kept for a year') && path.startsWith('/_astro/');
    const own = doc('Nothing here', '', { title: is('the 404 page has an old title') ? 'Nothing here' : 'Nothing here · San Saelek', extra: `<meta http-equiv="Content-Security-Policy" content="${POLICY}">` });
    return send(is('the 404 page answers 200') ? 200 : 404, 'text/html; charset=utf-8', is('someone else’s 404 page') ? `<meta http-equiv="Content-Security-Policy" content="${POLICY}"><h1>Page not found</h1>` : own, { ...(twice && { 'content-security-policy': POLICY }), ...(kept404 && { 'cache-control': 'public, max-age=31536000, immutable' }) });
  });
  await new Promise((r) => server.listen(0, r));
  return { url: `http://localhost:${server.address().port}`, close: () => server.close() };
}
