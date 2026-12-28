// What the pages say about themselves: titles, structured data, and the home page's story and questions.
import { expect, pages, pageWith, test } from './site';

const TITLE = /\b(engineer|developer)s?\b/i;
const html = (route: string): string => pages.find((p) => p.route === route)?.html ?? '';

test('browser titles: the name alone at home, after the page’s own name elsewhere', () => {
  const titles = pages.map(({ route, html }) => ({ route, title: /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '' }));
  for (const { route, title } of titles) {
    if (route === '/') expect(title).toBe('San Saelek');
    else expect(title, route).toMatch(/^[^|]+ · San Saelek$/);
  }
  expect(new Set(titles.map((t) => t.title)).size).toBe(titles.length);
});

test('structured data gives a job title on /about/ at most', () => {
  for (const { route, html } of pages) {
    for (const [, code] of html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g)) expect(() => JSON.parse(code ?? ''), route).not.toThrow();
    if (route !== '/about/') expect(html, route).not.toContain('jobTitle');
  }
  expect(html('/')).toContain('"sameAs"');
});

test('the story at home has seven scenes, no years and no job title', async ({ page }) => {
  await page.goto('/');
  const story = page.locator('.story');
  await expect(story.locator('li')).toHaveCount(7);
  // textContent also holds the descriptions written for screen readers.
  expect(await story.evaluate((e) => e.textContent)).not.toMatch(/\b(19|20)\d\d\b/);
  await expect(story.locator('time')).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toMatch(TITLE);
  expect(await page.locator('head').evaluate((e) => [...e.querySelectorAll('title, meta')].map((m) => m.getAttribute('content') ?? m.textContent).join('\n'))).not.toMatch(TITLE);
  await expect(page.locator('h1')).toHaveText(/^I’m San\.\s*I go looking for what the numbers hide\.$/);
});

test('six questions at home, each a link to a page and a place that exist', async ({ page }) => {
  await page.goto('/');
  const band = page.locator('main > *').filter({ has: page.getByRole('heading', { name: 'Questions I keep asking' }) });
  const links = await band.getByRole('link').evaluateAll((all) => all.map((a) => ({ text: a.textContent?.trim() ?? '', href: a.getAttribute('href') ?? '' })));
  expect(links).toHaveLength(6);
  for (const { text, href } of links) {
    expect(text).toMatch(/\?$/);
    const answer = await page.goto(href);
    expect(answer?.status(), href).toBe(200);
    const id = href.split('#')[1];
    if (id) await expect(page.locator(`[id="${id}"]`), href).toBeInViewport();
  }
});

test('the numbers under the questions are the ones the demos show', async ({ page }) => {
  await page.goto('/');
  const band = (await page.locator('main > *').filter({ has: page.getByRole('heading', { name: 'Questions I keep asking' }) }).innerText()).replace(/\s+/g, ' ');
  const [, rules, all] = /(\d+) jobs of (\d+)/.exec(band) ?? [];
  const [, score] = /scores (\d+)% and knows nothing/.exec(band) ?? [];
  await page.goto(pageWith('triage') ?? '/');
  await expect(page.locator('[data-demo=triage]').first()).toContainText(`${Number(all) - Number(rules)} of ${all} reach the agent`);
  await page.goto(pageWith('leak') ?? '/');
  await expect(page.locator('[data-demo=leak] .big').first()).toHaveText(`${score}% correct`);
});

test('leak finder: the birds hold one copy and one near copy, and are called invented', async ({ page }) => {
  await page.goto('/tools/lit-algo/');
  const d = page.locator('[data-demo=leak-finder]');
  const boxes = d.locator('textarea');
  await expect(boxes.nth(0)).toHaveValue(/^bird,beak_mm,wing_mm,weight_g\n/);
  await expect(boxes.nth(1)).toHaveValue(/^bird,beak_mm,wing_mm,weight_g\n/);
  // Once as the page comes, and once worked out again.
  for (const again of [false, true]) {
    if (again) {
      await boxes.nth(1).press('End');
      await d.getByRole('button').press('Enter');
    }
    await expect(d.locator('.big').first()).toHaveText('2 of 4 test rows');
    await expect(d).toContainText('1 exact and 1 near copy');
  }
  await expect(page.locator('main')).toContainText(/\b(invented|made up|made-up)\b/i);
});
