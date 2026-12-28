import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import headers from './src/integrations/headers.mjs';

// Two builds from one codebase. The public one reads only what is committed here.
// The review one also reads .private/, runs on San's computer only, and never leaves it.
const review = process.env.REVIEW === '1';

// Lets several builds run at once without sharing a cache.
const scratch = process.env.SCRATCH;

const slides = ['', ...Array.from({ length: 25 }, (_, i) => `${i + 1}/`)];

export default defineConfig({
  site: 'https://s-natt.dev',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'never' },
  outDir: review ? './.private/review' : './dist',
  cacheDir: scratch ? `${scratch}/astro` : review ? './.private/.astro-review' : './node_modules/.astro',
  compressHTML: true,
  devToolbar: { enabled: false },
  integrations: [
    sitemap({
      filter: (page) => !page.endsWith('/about/thanks/'),
      customPages: slides.map((s) => `https://s-natt.dev/national-coding-day/${s}`),
    }),
    headers(),
  ],
  markdown: { syntaxHighlight: false },
  vite: { build: { assetsInlineLimit: 0 }, ...(scratch && { cacheDir: `${scratch}/vite` }) },
});
