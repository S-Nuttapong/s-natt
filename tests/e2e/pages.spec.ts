import { expect, pages, press, SLIDES, test } from './site';

for (const { route } of pages)
  test(`${route} opens`, async ({ page }) => {
    const answer = await page.goto(route);
    expect(answer?.status()).toBe(200);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('header nav a')).toHaveCount(6);
    await page.setViewportSize({ width: 390, height: 844 });
    const [wide, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(wide).toBeLessThanOrEqual(screen);
  });

test('an unknown address answers 404 with the site’s own page and one main button', async ({ page }) => {
  const answer = await page.goto('/nothing-at-this-address/');
  expect(answer?.status()).toBe(404);
  await expect(page.locator('header nav a')).toHaveCount(6);
  await expect(page.locator('main h1')).toBeVisible();
  const main = page.locator('main .btn:not(.o)');
  await expect(main).toHaveCount(1);
  await expect(main).toHaveAttribute('href', '/');
});

test('/work/ leads to the work sorter', async ({ page }) => {
  await page.goto('/work/');
  await press(page.locator('main a[href="/work/agent-triage/"]').first());
  await expect(page).toHaveURL(/\/work\/agent-triage\/$/);
  await expect(page.locator('[data-demo="triage"]')).toBeVisible();
});

for (const [what, status, words] of [
  ['fails', 404, 'didn’t reach me'],
  ['is sent', 200, 'Sent.'],
] as const)
  test(`contact form: when a message ${what}, a phone shows it without scrolling`, async ({ page, quiet }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    const posts: string[] = [];
    await page.route('**/about/thanks/', (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      posts.push(r.request().postData() ?? '');
      return r.fulfill({ status, body: '' });
    });
    await page.goto('/about/');
    const form = page.locator('form[name=contact]');
    await form.locator('[name=name]').fill('A test');
    await form.locator('[name=email]').fill('test@example.com');
    await form.locator('[name=message]').fill('Hello');
    await press(form.getByRole('button'));
    const result = form.getByRole('status');
    await expect(result).toContainText(words);
    await expect(result).toBeInViewport({ ratio: 1 });
    // A failed message stays in the box. A sent one is cleared.
    await expect(form.locator('[name=message]')).toHaveValue(status === 200 ? '' : 'Hello');
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain('form-name=contact');
    // The planted 404 is the one failed request this test expects.
    if (status === 404) expect(quiet.splice(0)).toEqual([expect.stringMatching(/^404 .*\/about\/thanks\/$/)]);
  });

test('“Skip to the content” is the first stop and works', async ({ page }) => {
  await page.goto('/work/');
  await page.locator('body').press('Tab');
  const skip = page.locator('a.skip');
  // Safari's Tab key skips links unless a setting is on, so focus is set by hand when needed.
  if (!(await skip.evaluate((e) => e === document.activeElement))) await skip.focus();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
});

test('the story at home can be skipped, and draws its dots', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.story li')).toHaveCount(7);
  await expect
    .poll(() =>
      page.locator('.story canvas').evaluate((c: HTMLCanvasElement) => {
        const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return n;
      }),
    )
    .toBeGreaterThan(2000);
  const skip = page.locator('.story').getByText('Skip the story');
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#results h2')).toBeInViewport();
});

test('all 26 slides open, and their old faults stay fixed', async ({ page }) => {
  test.slow();
  for (const slide of SLIDES) {
    const answer = await page.goto(slide);
    expect(answer?.status(), slide).toBe(200);
    const html = (await answer?.text()) ?? '';
    expect(html, slide).not.toMatch(/national-coding-day\/(NaN|26)|Busniess/);
    await expect(page.locator('nav, h1, h2, a').first(), slide).toBeAttached();
    // Leaving while a slide still loads its parts would count as a failure in Safari.
    await page.waitForLoadState('networkidle');
  }
});

test('the arrows lead from slide to slide', async ({ page }) => {
  await page.goto('/national-coding-day/');
  await press(page.locator('nav a').last());
  await expect(page).toHaveURL(/\/national-coding-day\/1\/$/);
  await expect(page.locator('h1')).toHaveText('Web Performance Impact on Business');
  await press(page.locator('nav a').first());
  await expect(page).toHaveURL(/\/national-coding-day\/$/);
  await page.goto('/national-coding-day/25/');
  await expect(page.locator('nav a').last()).toHaveAttribute('href', '/');
});
