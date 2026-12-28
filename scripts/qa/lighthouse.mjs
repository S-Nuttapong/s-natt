// Lighthouse on a simulated phone: the middle of three runs for every page except the slides.
// Limits: performance 95, accessibility 100, main content (LCP) within 1.5s.
// Pages run one after another, and a lock file stops two of these from running at once. Speed scores
// drop when the computer is busy, so the script says when it was.
//
//   node scripts/qa/lighthouse.mjs <folder or url> [--route=/work/] [--runs=3] [--json=file]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';
import { chromium } from 'playwright';
import { args, findRoutes, openSite, OUT, pickRoutes, Report, usage } from './lib.mjs';

const flags = args();
if (!flags._[0]) usage(import.meta.url);
const RUNS = Number(flags.runs ?? 3);
const LIMIT = { performance: 95, accessibility: 100, lcp: 1500 };

const lock = join(tmpdir(), 's-natt-lighthouse.lock');
if (existsSync(lock)) {
  const pid = Number(readFileSync(lock, 'utf8'));
  let alive = true;
  try {
    process.kill(pid, 0);
  } catch {
    alive = false;
  }
  if (alive) {
    console.error(`Another Lighthouse run is going (process ${pid}). Wait for it, or the two spoil each other.`);
    process.exit(2);
  }
}
writeFileSync(lock, String(process.pid));
process.on('exit', () => rmSync(lock, { force: true }));

const site = await openSite(flags._[0], flags);
const report = new Report('lighthouse', flags);
const { pages } = await findRoutes(site);
const chrome = await chromeLauncher.launch({ chromePath: chromium.executablePath(), chromeFlags: ['--headless=new', '--no-first-run', '--disable-extensions'] });
const table = [];
let busiest = 0;

console.log(`${'page'.padEnd(44)} perf  a11y    LCP    CLS    TBT   (middle of ${RUNS})`);
for (const route of pickRoutes(pages, flags)) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    busiest = Math.max(busiest, loadavg()[0]);
    try {
      const { lhr } = await lighthouse(site.base + route, { port: chrome.port, output: 'json', logLevel: 'silent', onlyCategories: ['performance', 'accessibility'] });
      if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
      runs.push({
        performance: Math.round(lhr.categories.performance.score * 100),
        accessibility: Math.round(lhr.categories.accessibility.score * 100),
        lcp: Math.round(lhr.audits['largest-contentful-paint'].numericValue),
        cls: Math.round(lhr.audits['cumulative-layout-shift'].numericValue * 1000) / 1000,
        tbt: Math.round(lhr.audits['total-blocking-time'].numericValue),
        a11y: lhr.categories.accessibility.auditRefs.filter((r) => lhr.audits[r.id].score === 0).map((r) => `${r.id}: ${lhr.audits[r.id].title}`),
      });
    } catch (e) {
      report.note('run-failed', route, String(e.message).slice(0, 200));
    }
  }
  if (!runs.length) {
    report.fail('broken', route, 'no run finished');
    continue;
  }
  const middle = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[Math.floor((runs.length - 1) / 2)];
  const m = { route, runs: runs.length, performance: middle('performance'), accessibility: middle('accessibility'), lcp: middle('lcp'), cls: middle('cls'), tbt: middle('tbt') };
  table.push({ ...m, all: runs });
  console.log(`${route.padEnd(44)} ${String(m.performance).padStart(4)} ${String(m.accessibility).padStart(5)} ${`${(m.lcp / 1000).toFixed(2)}s`.padStart(6)} ${String(m.cls).padStart(6)} ${`${m.tbt}ms`.padStart(6)}`);
  if (m.performance < LIMIT.performance) report.fail('performance', route, `${m.performance}, needs ${LIMIT.performance}`);
  else report.ok();
  if (m.accessibility < LIMIT.accessibility) report.fail('accessibility', route, `${m.accessibility}, needs 100: ${[...new Set(runs.flatMap((r) => r.a11y))].join('; ')}`);
  else report.ok();
  if (m.lcp > LIMIT.lcp) report.fail('lcp', route, `${m.lcp}ms, needs ${LIMIT.lcp}ms`);
  else report.ok();
}

chrome.kill();
site.close();
if (busiest > cpus().length / 2) report.note('busy', 'computer', `load reached ${busiest.toFixed(1)} on ${cpus().length} cores, so speed scores may be too low. Run it again when nothing else is running.`);
report.extra = { base: site.base, limits: LIMIT, load: busiest, table };
mkdirSync(OUT, { recursive: true });
report.end();
