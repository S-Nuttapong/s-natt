import type { Locator, Page } from '@playwright/test';
import { expect, pageWith, press, test } from './site';

/** Opens the page that has a demo. Skips when it lives only in a post that isn't published. */
async function demo(page: Page, name: string): Promise<Locator> {
  const route = pageWith(name);
  test.skip(!route, `no page in this build has the ${name} demo`);
  await page.goto(route ?? '/');
  return page.locator(`[data-demo="${name}"]`).first();
}
const slide = (d: Locator, value: number, n = 0): Promise<void> => d.locator('input[type=range]').nth(n).fill(String(value));
const big = (d: Locator, n = 0): Locator => d.locator('.big').nth(n);

test('leak demo: all leaked is 100% correct, none is about half', async ({ page }) => {
  const d = await demo(page, 'leak');
  await slide(d, 100);
  await expect(big(d)).toHaveText('100% correct');
  await slide(d, 0);
  await expect(big(d)).not.toHaveText('100% correct');
  const n = parseInt((await big(d).textContent()) ?? '', 10);
  expect(n).toBeGreaterThan(34);
  expect(n).toBeLessThan(66);
});

test('leak finder: finds the copy and shows pasted HTML as text', async ({ page }) => {
  const d = await demo(page, 'leak-finder');
  await d.locator('textarea').nth(0).fill('a,b,1\n<b class="planted">x</b>,2,3');
  await d.locator('textarea').nth(1).fill('c,d,9\n<b class="planted">x</b>,2,3');
  await press(d.getByRole('button'));
  await expect(big(d)).toHaveText('1 of 2 test rows');
  await expect(d.locator('.planted')).toHaveCount(0);
});

test('luck check: 88% with 200 models, 1.0% with one', async ({ page }) => {
  const d = await demo(page, 'luck-check');
  await expect(d.locator('[data-text]')).toContainText('about 62%'); // what the home page says about 100 guessers
  await d.locator('input').first().fill('200');
  await expect(big(d)).toHaveText('88% of the time');
  await d.locator('input').first().fill('1');
  await expect(big(d)).toHaveText('1.0% of the time');
});

test('luck demo: the best of 100 guessers scores 62%', async ({ page }) => {
  const d = await demo(page, 'luck');
  await slide(d, 2);
  await expect(big(d)).toHaveText('62%');
});

test('AEO size: 1,094 answers to see 20% become 25%', async ({ page }) => {
  const d = await demo(page, 'aeo-size');
  await expect(big(d)).toHaveText('1,094 each time');
  await expect(d).toContainText('53% of the time');
});

test('AEO noise: 53% with 50 answers', async ({ page }) => {
  const d = await demo(page, 'aeo');
  await slide(d, 1);
  await expect(big(d)).toHaveText('53%');
});

test('slow calls: 18%, 50% and 63%', async ({ page }) => {
  const d = await demo(page, 'fanout');
  for (const [calls, share] of [[20, 18], [69, 50], [100, 63]] as const) {
    await slide(d, calls);
    await expect(big(d)).toHaveText(`${share}% of page loads`);
  }
});

test('percentiles: the average says 766 ms, the truth is 165 ms', async ({ page }) => {
  const d = await demo(page, 'percentile');
  await expect(big(d, 0)).toHaveText('766 ms');
  await expect(big(d, 1)).toHaveText('165 ms');
});

test('Thai typo fixer: finds the word for a loan', async ({ page }) => {
  const d = await demo(page, 'thai');
  // It opens on an example with several answers, so the ranking shows from the start.
  await expect(d.locator('input')).toHaveValue('บัญชื');
  await expect(d.locator('.cand li').first()).toContainText('บัญชี');
  expect(await d.locator('.cand li').count()).toBeGreaterThan(1);
  await d.locator('input').fill('สินเชือ');
  await expect(d.locator('.cand li').first()).toContainText('สินเชื่อ');
  await d.locator('input').fill('');
  await expect(d.locator('.cand li')).toHaveCount(1);
});

test('work sorter: everything goes to the agent only when asked', async ({ page }) => {
  const d = await demo(page, 'triage');
  await expect(d).toContainText(/[0-8] of 9 reach the agent/);
  await press(d.getByRole('button', { name: 'Send everything to the agent' }));
  await expect(d).toContainText('9 of 9 reach the agent');
});

test('grind-house: opening the page downloads no model', async ({ page }) => {
  test.skip(!(await page.request.get('/tools/grind-house/')).ok(), 'not in this build');
  await page.goto('/tools/grind-house/');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('button').first()).toBeVisible();
  // site.ts fails any test that asks another site for something.
});

test('grind-house: the recorded run plays, and can be skipped to its end', async ({ page }) => {
  test.skip(!(await page.request.get('/tools/grind-house/')).ok(), 'not in this build');
  await page.goto('/tools/grind-house/');
  const points = page.locator('[data-points] > li');
  // The page lists the points of its own example before anything runs.
  await expect(points.first()).toBeVisible();
  const before = await points.count();
  await press(page.getByRole('button', { name: 'Watch a recorded run' }));
  await press(page.getByRole('button', { name: 'Skip to the end' }));
  await expect(page.locator('#grind [role=status]').first()).toContainText('Recording finished');
  await expect(points).toHaveCount(before);
  await expect(page.locator('[data-points] > li[data-is]')).toHaveCount(before);
  await expect(page.locator('[data-points] > li[data-is=asking]')).toHaveCount(0);
});

test('live page: the slider changes what breaks first', async ({ page }) => {
  await page.goto('/live/');
  const slider = page.locator('main input[type=range]').first();
  const words = page.locator('main .hot').first();
  await slider.fill((await slider.getAttribute('min')) ?? '0');
  const low = await words.innerText();
  await slider.fill((await slider.getAttribute('max')) ?? '100');
  expect(await words.innerText()).not.toBe(low);
});

test('grind-house: Skip works even while the recording is still loading', async ({ page }) => {
  test.skip(!(await page.request.get('/tools/grind-house/')).ok(), 'not in this build');
  await page.route('**/data/grind-run.json', async (route) => {
    await new Promise((done) => setTimeout(done, 800));
    await route.continue();
  });
  await page.goto('/tools/grind-house/');
  await press(page.getByRole('button', { name: 'Watch a recorded run' }));
  await press(page.getByRole('button', { name: 'Skip to the end' }));
  await expect(page.locator('#grind [role=status]').first()).toContainText('Recording finished');
});

test('Thai suggestions are read out as Thai', async ({ page }) => {
  await page.goto('/research/thai-query-correction/');
  await page.locator('[data-demo=thai] input').fill('ธนาคา');
  await expect(page.locator('[data-demo=thai] [role=status] span[lang=th]').first()).toBeAttached();
});

test('/live/ says out loud what its numbers and its slider do', async ({ page }) => {
  await page.goto('/live/');
  await expect(page.locator('#say')).not.toBeEmpty();
  const before = await page.locator('#say').textContent();
  await page.locator('input[type=range]').press('ArrowRight');
  await expect(page.locator('#say')).not.toHaveText(before ?? '');
});
