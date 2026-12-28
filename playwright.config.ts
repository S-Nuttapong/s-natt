import { defineConfig, devices } from '@playwright/test';

// A short check of a finished build in three browsers. It serves the folder with the site's real
// headers, so build first: npm run build && npx playwright test
// SITE_DIR picks another folder and PORT another port.
const port = Number(process.env['PORT'] ?? 4417);
const dir = process.env['SITE_DIR'] ?? 'dist';
const ci = Boolean(process.env['CI']);

export default defineConfig({
  testDir: 'tests/e2e',
  // By port, so two runs at once don't delete each other's files.
  outputDir: `node_modules/.cache/e2e/results-${port}`,
  reporter: ci ? [['github'], ['list'], ['html', { open: 'never', outputFolder: 'node_modules/.cache/e2e/report' }]] : 'list',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  ...(ci && { workers: 2 }),
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: { command: `node scripts/serve.mjs ${dir} ${port}`, url: `http://localhost:${port}/`, reuseExistingServer: false },
});
