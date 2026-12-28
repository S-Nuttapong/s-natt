// Opens every page at every width and theme and fails on: sideways scroll, cut-off text, text on
// top of text, console errors, failed requests, security policy violations, layout shift over 0.05,
// and fonts that didn't load. Looks twice: stories closed, then open.
// The 2023 slides are frozen, so they are only checked for errors, requests and policy, at 1280px.
//
//   node scripts/qa/audit.mjs <folder or url> [--route=/work/] [--width=390,1280] [--theme=dark]
//                             [--browser=webkit] [--no-talk] [--jobs=5] [--notes] [--json=file]
//                             [--stats=full]  /live/ with 30 made-up days, on a local server only
import * as playwright from 'playwright';
import { args, findRoutes, fonts, geometry, LOST, openPage, openSite, pickRoutes, pool, Report, stories, themes, usage, visit, widths } from './lib.mjs';

const flags = args();
if (!flags._[0]) usage(import.meta.url);
const SHIFT = 0.05;
const FONTS = ['Bai Jamjuree', 'Anuphan'];

const site = await openSite(flags._[0], flags);
const report = new Report('audit', flags);
const browser = await playwright[flags.browser ?? 'chromium'].launch();
const { pages, talk } = await findRoutes(site);
const jobs = pickRoutes([...pages, LOST], flags).flatMap((route) => widths(flags).flatMap((width) => themes(flags).map((theme) => ({ route, width, theme }))));
if (!flags['no-talk'] && !flags.route) jobs.push(...talk.map((route) => ({ route, width: 1280, theme: 'light', old: true })));

await pool(jobs, Number(flags.jobs ?? 5), async ({ route, width, theme, old }) => {
  const where = `${route} ${width}px ${theme}`;
  const { page, log, close } = await openPage(browser, site, { width, theme });
  const tell = (check, items, state = '') => (items.length ? items.forEach((d) => report.fail(check, where + state, d)) : report.ok());
  try {
    await visit(page, site.base + route);
    if (!old) {
      const { shift, shifts } = await page.evaluate(() => window.__qa);
      tell('layout-shift', shift > SHIFT ? [`${shift.toFixed(3)}, most of it: ${shifts.sort().reverse()[0]}`] : []);
      const f = await page.evaluate(fonts, FONTS);
      tell('font', f.problems);
      f.notes.forEach((n) => report.note('font', where, n));
      const look = async (state) => {
        const g = await page.evaluate(geometry, {});
        tell('sideways', g.sideways, state);
        tell('cut-off', g.cut, state);
        tell('overlap', g.overlap, state);
      };
      await look('');
      if (await stories(page, true)) await look(' stories open');
    }
    tell('policy', [...new Set((await page.evaluate(() => window.__qa)).csp)]);
  } catch (e) {
    report.fail('broken', where, String(e.message).split('\n')[0]);
  }
  tell('error', [...new Set(log.errors)]);
  tell('request', [...new Set(log.failed)]);
  await close();
});

await browser.close();
site.close();
report.extra = { base: site.base, pages: pages.length, talk: talk.length, views: jobs.length };
report.end();
