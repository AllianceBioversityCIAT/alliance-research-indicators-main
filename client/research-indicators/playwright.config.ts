import { defineConfig } from '@playwright/test';

// Local-only e2e on the native stack (client :4200 + server :3001, per environment.dev.ts). See e2e/README.md.
export const AUTH_FILE = 'e2e/.auth/user.json';

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  fullyParallel: false,
  workers: 1,
  // The STAR shell takes ~15 s to boot on the native stack; the 30 s default fails on a cold load, not on a defect.
  timeout: 90_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:4200',
    trace: 'retain-on-failure'
  },
  projects: [
    // Manual SSO sign-in (headed, human types credentials). Run via `npm run e2e:auth`.
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { headless: false, viewport: { width: 1440, height: 900 } } },
    // perf.spec is excluded from the desktop projects: NFR-RPT-001 timing is only meaningful against the deployed Dev stack.
    // It runs through the perf-* projects via `npm run e2e:perf` (see e2e/README.md).
    {
      name: 'desktop-1024',
      testIgnore: [/auth\.setup\.ts/, /perf\.spec\.ts/],
      use: { browserName: 'chromium', viewport: { width: 1024, height: 800 }, storageState: AUTH_FILE }
    },
    {
      name: 'desktop-1440',
      testIgnore: [/auth\.setup\.ts/, /perf\.spec\.ts/],
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, storageState: AUTH_FILE }
    },
    {
      name: 'perf-1024',
      testMatch: /perf\.spec\.ts/,
      use: { browserName: 'chromium', viewport: { width: 1024, height: 800 }, storageState: AUTH_FILE }
    },
    {
      name: 'perf-1440',
      testMatch: /perf\.spec\.ts/,
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, storageState: AUTH_FILE }
    }
  ]
});
