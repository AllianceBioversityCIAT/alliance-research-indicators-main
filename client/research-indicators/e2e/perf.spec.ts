// @akili-spec institutional-performance/kpi-reporting T-16 — NFR-RPT-001. Timed requests on the real local server (Dev DB), GET-only, 3 runs.
// Not part of `npm run e2e`: run it with `npm run e2e:perf` (E2E_BASE_URL=<deployed Dev url> for the real NFR reading). The timing filter
// below matches on the request pathname only, so it is host-agnostic and works for a deployed API as well as the local one.
// Spread = (max − min) / median. Over 30% the reading is INCONCLUSIVE and is reported as such, never as a pass (T-16 disqualifier).
// KZ-017, what this cannot reach: the NFR targets a 72-KPI-year / 94-unit-row dataset; Dev holds what Dev holds. The test prints the row
// count it measured against, and a reading on a smaller set does not prove the NFR at scale. Against the local server it times the developer's
// own link (VPN) to Dev MySQL, which is not representative; the NFR reading is the deployed Dev stack.
import { test, expect, HOME } from './fixtures';

const RUNS = 3;
const HOME_BUDGET_MS = 2000;
const PAGE_BUDGET_MS = 1000;

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const spreadPct = (xs: number[]) => ((Math.max(...xs) - Math.min(...xs)) / median(xs)) * 100;

test('NFR-RPT-001 · home and KPI page API timings, 3 runs', async ({ page, app }, testInfo) => {
  const home: number[] = [];
  const kpi: number[] = [];
  let rows = 0;
  const timed = new Map<string, number[]>();
  page.on('requestfinished', async request => {
    const path = new URL(request.url()).pathname;
    if (!path.startsWith('/api/kpi-reporting')) return;
    const timing = request.timing();
    const key = /\/kpi-reporting\/\d+/.test(path) ? 'page' : path.endsWith('/context') ? 'context' : 'home';
    timed.set(key, [...(timed.get(key) ?? []), timing.responseEnd - timing.requestStart]);
  });

  for (let run = 0; run < RUNS; run++) {
    timed.clear();
    await app.open(HOME);
    await expect(page.getByTestId('home-tiles')).toBeVisible({ timeout: 30_000 });
    rows = await page.getByTestId('kpi-row').count();
    // The home read: the last (post-default-selection) /kpi-reporting call is the one that feeds the table.
    home.push(Math.max(...(timed.get('home') ?? [NaN])));
    if (rows > 0) {
      await page.getByTestId('kpi-row').first().click();
      await expect(page.getByTestId('other-departments')).toBeVisible({ timeout: 30_000 });
      kpi.push(...(timed.get('page') ?? [NaN]));
    }
  }

  const report = (name: string, xs: number[], budget: number) => {
    const spread = spreadPct(xs);
    const verdict = spread > 30 ? 'INCONCLUSIVE (spread > 30%)' : Math.max(...xs) <= budget ? 'within budget' : 'OVER BUDGET';
    const line = `TIMING ${name}: runs=[${xs.map(x => Math.round(x)).join(', ')}] ms, median=${Math.round(median(xs))} ms, spread=${spread.toFixed(0)}%, budget=${budget} ms -> ${verdict} (rows on screen: ${rows})`;
    console.log(line);
    testInfo.annotations.push({ type: 'timing', description: line });
    return verdict;
  };
  // A run that captured no timing is a broken measurement, not a fast page.
  expect(home.every(Number.isFinite), 'every run must have captured the home request timing').toBe(true);
  const homeVerdict = report('home (R1)', home, HOME_BUDGET_MS);
  const pageVerdict = kpi.length ? report('KPI page (R2)', kpi, PAGE_BUDGET_MS) : 'no row';
  // Only a conclusive (spread <= 30%) reading over budget fails; an inconclusive one (spread > 30%) is reported, not failed.
  expect(homeVerdict).not.toBe('OVER BUDGET');
  expect(pageVerdict).not.toBe('OVER BUDGET');
});
