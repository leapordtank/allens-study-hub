import { defineConfig, devices } from '@playwright/test';

// Runs against the production build (service worker + offline need it),
// at iPhone 13 size and 1280×800, in light and dark mode.
const phone = { ...devices['iPhone 13'], browserName: 'chromium' as const, defaultBrowserType: 'chromium' as const };
const laptop = { browserName: 'chromium' as const, viewport: { width: 1280, height: 800 } };

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173/', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173/',
    reuseExistingServer: false,
    timeout: 180_000,
  },
  projects: [
    { name: 'phone-light', use: { ...phone, colorScheme: 'light' } },
    { name: 'phone-dark', use: { ...phone, colorScheme: 'dark' } },
    { name: 'laptop-light', use: { ...laptop, colorScheme: 'light' } },
    { name: 'laptop-dark', use: { ...laptop, colorScheme: 'dark' } },
  ],
});
