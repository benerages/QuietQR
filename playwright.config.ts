import { defineConfig, devices } from '@playwright/test';

/**
 * E2E-Tests gegen den Produktions-Build («vite preview» mit den Security-Headern
 * aus nginx/security-headers.conf, siehe vite.config.ts) – also unter echter CSP
 * inkl. Trusted Types.
 *
 * Lokal mit vorinstalliertem Chromium einer anderen Playwright-Version:
 *   PW_CHROMIUM_PATH=/pfad/zu/chromium npm run test:e2e
 */
const executablePath = process.env['PW_CHROMIUM_PATH'];

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'off',
    acceptDownloads: true,
    locale: 'en-US',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...(executablePath ? { launchOptions: { executablePath } } : {}) },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
