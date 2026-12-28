/**
 * Sends one small batch when the visitor leaves: which tools ran, and how long the main content
 * took to appear, as a bucket. No cookies, IDs or typed text. Nothing is sent when there is
 * nothing to say, or when the browser asks not to be tracked.
 */
import { takeRuns } from '../lib/count';
import type { Batch } from '../lib/counting/batch.ts';
import { bucketOf } from '../lib/counting/buckets.ts';

const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
const testing = new URLSearchParams(location.search).get('count') === 'test';
const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
// `webdriver` is true in automated browsers, so the hourly test visit never counts itself.
const quiet = nav.globalPrivacyControl || nav.doNotTrack === '1' || ((local || nav.webdriver) && !testing);

if (!quiet) {
  let shown = 0;
  // A page opened in a background tab has no honest load time.
  if (document.visibilityState === 'visible' && PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint'))
    new PerformanceObserver((list) => {
      shown = list.getEntries().at(-1)?.startTime ?? shown;
    }).observe({ type: 'largest-contentful-paint', buffered: true });

  let timed = false;
  const send = (): void => {
    const batch: Batch = {};
    const r = takeRuns();
    for (const k in r) r[k as keyof typeof r] = Math.min(r[k as keyof typeof r] ?? 0, 200);
    if (Object.keys(r).length) batch.r = r;
    if (shown && !timed) {
      timed = true;
      batch.l = bucketOf(shown);
    }
    if (batch.r || batch.l !== undefined) navigator.sendBeacon('/api/count', JSON.stringify(batch));
  };
  addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && send());
  addEventListener('pagehide', send);
}
