// @akili-spec institutional-performance/kpi-reporting T-16 — NFR-RPT-004, NFR-RPT-006.
// Shared fixtures for every report-kpis spec:
//  - `app.open(path)`: navigates, then waits for the fonts and ASSERTS `document.fonts.status === 'loaded'`. A geometry or axe
//    reading taken before the fonts load is not evidence (T-16 disqualifier), so no spec navigates without it.
//  - `writeGuard` (auto): the local server points at the SHARED Dev database, so this run never writes. Every request that is not
//    GET/HEAD/OPTIONS is aborted before it leaves the browser; those aimed at an /api/ path are recorded and the test FAILS if any
//    was attempted (third-party telemetry POSTs are dropped without being recorded). A story that
//    saves, submits or reopens registers a ReportingFake (fulfils the write at the /api edge), which is matched before this guard.
//  KZ-017: this guard sees browser requests only; it cannot see anything the server does on its own.
import { test as base, expect, type Page } from '@playwright/test';

export interface BlockedWrite {
  method: string;
  url: string;
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function openAndSettle(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  // The fonts must actually be loaded, not just "ready" of an empty set.
  await expect.poll(() => page.evaluate(() => document.fonts.status), { timeout: 15_000 }).toBe('loaded');
  // Disqualifier guard: a login redirect would still render a page, so the URL must be where we asked to go.
  expect(new URL(page.url()).pathname).toBe(path.split('?')[0]);
}

export const test = base.extend<{ app: { open: (path: string) => Promise<void> }; writeGuard: BlockedWrite[] }>({
  writeGuard: [
    async ({ page }, use) => {
      const blocked: BlockedWrite[] = [];
      await page.route('**/*', async route => {
        const request = route.request();
        if (READ_METHODS.has(request.method())) return route.fallback();
        // Third-party telemetry POSTs (analytics, Clarity, the error logger) never reach the app's data: drop them quietly.
        // Anything aimed at an /api/ path is a possible write to the shared Dev DB: record it, so the test fails.
        if (new URL(request.url()).pathname.startsWith('/api/')) blocked.push({ method: request.method(), url: request.url() });
        return route.abort('blockedbyclient');
      });
      await use(blocked);
      expect(blocked, 'a write reached the /api edge without a stub; it was aborted').toEqual([]);
    },
    { auto: true }
  ],
  app: async ({ page }, use) => {
    await use({ open: path => openAndSettle(page, path) });
  }
});

export { expect };

export const HOME = '/institutional-indicators/report-kpis';
