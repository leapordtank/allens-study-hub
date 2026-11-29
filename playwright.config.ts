import { defineConfig, devices } from '@playwright/test';

// Runs against the production build (service worker + offline need it).
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173/',
    reuseExistingServer: false,
    timeout: 180_000,
  },
  projects: [
    // iPhone 13 size and user agent, run in Chromium (reliable service-worker support in CI)
    { name: 'iphone13', use: { ...devices['iPhone 13'], browserName: 'chromium', defaultBrowserType: 'chromium' } },
    { name: 'laptop', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } },
  ],
});
