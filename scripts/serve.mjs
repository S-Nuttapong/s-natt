// Serves a finished build the way Netlify does: _headers, slash redirects and a real 404.
// Usage: node scripts/serve.mjs [folder] [port]
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createGzip } from 'node:zlib';

const root = process.argv[2] ?? 'dist';
const port = Number(process.argv[3] ?? 4321);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm' };

const rules = [];
if (existsSync(join(root, '_headers')))
  for (const line of readFileSync(join(root, '_headers'), 'utf8').split('\n')) {
    if (/^\S/.test(line)) rules.push({ match: new RegExp(`^${line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`), headers: [] });
    else if (line.trim()) rules.at(-1).headers.push([line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]);
  }

createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  for (const r of rules) if (r.match.test(pathname)) for (const [k, v] of r.headers) res.setHeader(k, v);
  if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
  let file = join(root, normalize(decodeURIComponent(pathname)));
  let status = 200;
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!pathname.endsWith('/')) return void res.writeHead(301, { location: `${pathname}/` }).end();
    file = join(file, 'index.html');
  }
  if (!existsSync(file) || pathname === '/_headers') [status, file] = [404, join(root, '404.html')];
  if (!existsSync(file)) return void res.writeHead(404).end('Not found');
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const zip = /text|javascript|json|xml|svg/.test(type) && /gzip/.test(req.headers['accept-encoding'] ?? '');
  res.writeHead(status, { 'content-type': type, ...(zip && { 'content-encoding': 'gzip' }) });
  const s = createReadStream(file);
  zip ? s.pipe(createGzip()).pipe(res) : s.pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}`));
