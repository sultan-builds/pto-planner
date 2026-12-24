const { defineConfig } = require('@playwright/test');

// Uses the Chrome that is already installed (also present on GitHub's runners),
// so there is no separate browser download.
module.exports = defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:8765',
    channel: 'chrome',
    timezoneId: 'America/New_York',
    locale: 'en-US',
  },
  webServer: {
    command: 'node scripts/serve.js',
    url: 'http://127.0.0.1:8765/',
    reuseExistingServer: !process.env.CI,
  },
});
