// What the build under test contains, read from its files, so tests don't list pages by hand.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test as base, expect, type Locator } from '@playwright/test';

const dir = process.env['SITE_DIR'] ?? 'dist';
const files = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });

const all = files(dir)
  .filter((f) => f.endsWith('index.html'))
  .map((f) => ({ route: `/${relative(dir, f).replace(/index\.html$/, '')}`, html: readFileSync(f, 'utf8') }));

export const SLIDES = ['/national-coding-day/', ...Array.from({ length: 25 }, (_, i) => `/national-coding-day/${i + 1}/`)];
export const pages = all.filter((p) => !p.route.startsWith('/national-coding-day/'));

/** The first page that carries a demo. Some demos live only in posts that aren't published yet. */
export const pageWith = (demo: string): string | undefined => pages.find((p) => p.html.includes(`data-demo="${demo}"`))?.route;

/** Every test fails on a script error, a failed request or a blocked file, whatever else it checks. */
export const test = base.extend<{ quiet: string[] }>({
  quiet: [
    async ({ page, baseURL }, use) => {
      const trouble: string[] = [];
      // The local server has no functions. Counting has its own tests.
      await page.route('**/api/**', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 204 }) : r.fulfill({ json: { since: null, through: null, month: null, load: null, days: [] } })));
      page.on('pageerror', (e) => {
        // Chromium drops the slide between two pages whenever a test answers requests itself, as the
        // line above does. Without that, the same click slides every time and reports nothing.
        if (e.message === 'Transition was aborted because of invalid state. ViewTransition opt-in disabled') return;
        trouble.push(`script error: ${e.message}`);
      });
      page.on('console', (m) => {
        // The second one is Firefox saying that a test window isn't on screen.
        if (m.type() === 'error' && !/Failed to load resource|Skipped ViewTransition due to document being hidden/.test(m.text())) trouble.push(`console: ${m.text()}`);
      });
      page.on('response', (r) => {
        if (r.status() >= 400 && !r.request().isNavigationRequest() && !r.url().endsWith('/favicon.ico')) trouble.push(`${r.status()} ${r.url()}`);
      });
      page.on('request', (r) => {
        if (!r.url().startsWith(baseURL ?? '') && !/^(data|blob):/.test(r.url())) trouble.push(`asked another site: ${r.url()}`);
      });
      await use(trouble);
      expect(trouble).toEqual([]);
    },
    { auto: true },
  ],
});
/** Presses with the keyboard. On some Macs, Playwright's WebKit sends mouse clicks to the wrong place. */
export async function press(what: Locator): Promise<void> {
  await what.focus();
  await what.press('Enter');
}
export { expect };
