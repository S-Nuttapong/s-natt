import { expect, pages, press, test } from './site';

const withStory = pages.filter((p) => p.html.includes('<details')).map((p) => p.route);

test('a story opens and closes with the keyboard', async ({ page }) => {
  await page.goto('/work/');
  const story = page.locator('main details').first();
  await expect(story).not.toHaveAttribute('open');
  await story.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(story.locator('dd').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(story.locator('dd').first()).toBeHidden();
});

test('“Open every story” opens and closes all of them', async ({ page }) => {
  await page.goto('/work/');
  const all = page.locator('main details');
  const open = page.locator('main details[open]');
  await press(page.getByRole('button', { name: 'Open every story' }));
  await expect(open).toHaveCount(await all.count());
  await press(page.getByRole('button', { name: 'Close every story' }));
  await expect(open).toHaveCount(0);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('stories are closed and still open', async ({ page }) => {
    for (const route of withStory) {
      await page.goto(route);
      await expect(page.locator('main details[open]'), route).toHaveCount(0);
      const story = page.locator('main details').first();
      if (!(await story.isVisible())) continue;
      await press(story.locator('summary'));
      await expect(story.locator('dd').first(), route).toBeVisible();
    }
  });

  test('every demo says that it needs JavaScript', async ({ page }) => {
    for (const { route } of pages.filter((p) => p.html.includes('data-demo='))) {
      await page.goto(route);
      for (const d of await page.locator('[data-demo]').all()) {
        // Playwright's text search skips <noscript>, so this looks for the line itself.
        await expect(d.locator('.still'), route).toBeVisible();
        await expect(d.locator('.still'), route).toContainText('This needs JavaScript to respond.');
      }
    }
  });

  test('the words at home tell the whole story', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.story canvas')).toBeHidden();
    for (const h of await page.locator('.story :is(h1, h2)').all()) await expect(h).toBeVisible();
  });
});

test('with JavaScript, no demo says that it needs it', async ({ page }) => {
  for (const { route } of pages.filter((p) => p.html.includes('data-demo='))) {
    await page.goto(route);
    await expect(page.locator('[data-demo]').first()).toBeVisible();
    await expect(page.locator('.still'), route).toHaveCount(0);
  }
});

test('with reduced motion the first picture is finished at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const shot = () => page.locator('.story canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await page.waitForTimeout(300);
  const first = await shot();
  await page.waitForTimeout(300);
  expect(await shot()).toBe(first);
});
