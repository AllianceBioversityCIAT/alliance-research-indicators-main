import { defineConfig } from '@playwright/test';

// Local-only e2e on the native stack (client :4200 + server :3000). See e2e/README.md.
export const AUTH_FILE = 'e2e/.auth/user.json';

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:4200',
    trace: 'retain-on-failure'
  },
  projects: [
    // Manual SSO sign-in (headed, human types credentials). Run via `npm run e2e:auth`.
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { headless: false, viewport: { width: 1440, height: 900 } } },
    {
      name: 'desktop-1024',
      testIgnore: /auth\.setup\.ts/,
      use: { browserName: 'chromium', viewport: { width: 1024, height: 800 }, storageState: AUTH_FILE }
    },
    {
      name: 'desktop-1440',
      testIgnore: /auth\.setup\.ts/,
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, storageState: AUTH_FILE }
    }
  ]
});
