import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 20000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: 'http://localhost:8799', channel: 'chrome', actionTimeout: 5000, viewport: { width: 1440, height: 900 }, locale: 'en-US', trace: 'retain-on-failure' },
  webServer: { command: 'node bin/cli.js --demo --no-open --port 8799', url: 'http://localhost:8799/healthz', reuseExistingServer: false },
});