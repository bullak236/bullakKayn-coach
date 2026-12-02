import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3143',
    trace: 'off',
    viewport: { width: 1440, height: 920 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 920 } },
    },
  ],
  webServer: {
    command: 'node .next/standalone/server.js',
    env: { PORT: '3143', HOSTNAME: '127.0.0.1' },
    url: 'http://127.0.0.1:3143',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
