import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sites from '../data/tool-sites.json' with { type: 'json' };

/**
 * Writes `_headers` for Netlify after the build.
 *
 * Every page gets exactly one Content-Security-Policy, by listing its addresses. Two rules that
 * match the same page are never both given one, because Netlify doesn't document how they combine.
 * A missing page has no address to list, so 404.html carries its own in a meta tag. Files in
 * _astro/ are listed one by one, so a missing one isn't kept for a year.
 */
const base = {
  'default-src': "'none'",
  'script-src': "'self'",
  'style-src': "'self'",
  'style-src-attr': "'unsafe-inline'",
  'img-src': "'self' data:",
  'font-src': "'self'",
  'connect-src': "'self'",
  'manifest-src': "'self'",
  'form-action': "'self'",
  'base-uri': "'none'",
  'frame-ancestors': "'none'",
};

// WebLLM fetches weights from Hugging Face and its shader library from GitHub.
const MODEL_HOSTS = 'https://huggingface.co https://*.hf.co https://raw.githubusercontent.com';
const model = {
  ...base,
  'script-src': "'self' 'wasm-unsafe-eval'",
  'connect-src': `'self' ${MODEL_HOSTS}`,
  'worker-src': "'self'",
};

// The 2023 slides are kept as they were built, with their own inline scripts and styles.
const talk = {
  ...base,
  'script-src': "'self' 'unsafe-inline'",
  'style-src': "'self' 'unsafe-inline'",
};

const policy = (p) => Object.entries(p).map(([k, v]) => `${k} ${v}`).join('; ');

/** @returns {import('astro').AstroIntegration} */
export default function headers() {
  return {
    name: 'headers',
    hooks: {
      'astro:build:done': async ({ dir, pages, logger }) => {
        const out = [
          '/*',
          '  X-Content-Type-Options: nosniff',
          '  X-Frame-Options: DENY',
          '  Referrer-Policy: strict-origin-when-cross-origin',
          '  Permissions-Policy: camera=(), microphone=()',
          '',
        ];
        const page = (path, csp) => {
          for (const address of [path, `${path}index.html`]) out.push(address, `  Content-Security-Policy: ${policy(csp)}`, '');
        };
        for (const slide of ['', ...Array.from({ length: 25 }, (_, i) => `${i + 1}/`)]) page(`/national-coding-day/${slide}`, talk);
        for (const { pathname } of pages) {
          if (pathname.startsWith('404')) continue;
          if (pathname.includes('.')) continue; // rss.xml
          page(`/${pathname}`, pathname.startsWith('tools/grind-house') ? model : base);
        }
        // A worker follows the policy on its own file, not the one on the page.
        const files = await readdir(new URL('./_astro/', dir)).catch(() => []);
        for (const f of files) {
          out.push(`/_astro/${f}`, '  Cache-Control: public, max-age=31536000, immutable');
          if (/worker/i.test(f) && f.endsWith('.js')) out.push(`  Content-Security-Policy: ${policy(model)}`);
          out.push('');
        }
        await writeFile(join(dir.pathname, '_headers'), out.join('\n'));
        const redirects = [];
        for (const [name, origin] of Object.entries(sites)) {
          if (!origin) continue; // Keep the local tool until its replacement has passed.
          if (!/^https:\/\/[a-z0-9-]+\.netlify\.app$/.test(origin)) throw new Error(`Invalid site for ${name}`);
          redirects.push(`/tools/${name}/ ${origin}/ 302!`);
        }
        if (redirects.length) await writeFile(join(dir.pathname, '_redirects'), redirects.join('\n') + '\n');
        logger.info(`_headers written for ${pages.length} pages`);
      },
    },
  };
}
