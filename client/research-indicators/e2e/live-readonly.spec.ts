// @akili-spec institutional-performance/kpi-reporting T-16 — US-01 / US-08 structure against the REAL local server (shared Dev DB), GET-only.
// No stub here: this is the only spec that proves the screens work on real wire data. Assertions are structural on purpose (another person
// can change KPI-039 or the draft reports at any time). The write guard in fixtures.ts fails the test if any write is attempted.
import { test, expect, HOME } from './fixtures';

test.describe('S1 and S2 on the real server (read-only)', () => {
  test('home renders title, subtitle, tiles and a well-formed table or the empty state', async ({ page, app }) => {
    await app.open(HOME);
    await expect(page.getByTestId('home-title')).toHaveText(/^KPI Reporting \d{4}$/);
    await expect(page.getByTestId('home-subtitle')).toContainText('everyone can see every department');
    await expect(page.getByTestId('home-tiles')).toBeVisible({ timeout: 30_000 });
    const rows = page.getByTestId('kpi-row');
    if ((await rows.count()) === 0) {
      await expect(page.getByTestId('home-empty')).toBeVisible();
      return;
    }
    await expect(rows.first().getByTestId('kpi-code')).toHaveText(/^KPI-\d+$/);
    await expect(rows.first().getByTestId('unit-chip').first()).toBeVisible();
    await expect(rows.first().getByTestId('cell-value')).toContainText(/Partial|Complete/);
  });

  test('the first row opens the KPI page with header, both cards and the other-departments section', async ({ page, app }) => {
    await app.open(HOME);
    const rows = page.getByTestId('kpi-row');
    await expect(page.getByTestId('home-tiles')).toBeVisible({ timeout: 30_000 });
    test.skip((await rows.count()) === 0, 'no published KPI-year on this server: nothing to open');
    await rows.first().click();
    await expect(page).toHaveURL(/\/institutional-indicators\/report-kpis\/\d{4}\/\d+/);
    await expect(page.getByTestId('breadcrumb')).toContainText('Report KPIs');
    await expect(page.getByTestId('kpi-title')).not.toBeEmpty();
    await expect(page.getByTestId('target-card')).toContainText('organization target');
    await expect(page.getByTestId('progress-card')).toContainText('Organization progress');
    await expect(page.getByTestId('progress-bar')).toHaveAttribute('role', 'progressbar');
    await expect(page.getByTestId('other-departments')).toBeVisible();
  });
});
