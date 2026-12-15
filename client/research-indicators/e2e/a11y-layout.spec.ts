// @akili-spec institutional-performance/kpi-reporting T-16 — NFR-RPT-004 (DC-4, DC-5): axe scan of S1 and S2 and rendered geometry at 1024 / 1440 px.
// Each check runs on the REAL server's data and on a richer stubbed state (the Dev DB holds one published KPI-year).
// KZ-017, what this cannot reach: axe finds ~a third of WCAG issues and cannot judge contrast over the progress bar or tinted chips
// (background-image / opacity cases are reported "incomplete"), nor keyboard order. Those stay the owner's human check at the HITL.
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS } from './reporting-fake';
import { scan, geometry, assertFits } from './a11y-helpers';

test.describe('NFR-RPT-004 · accessibility scan and layout', () => {
  test('S1 home, real data: axe has no serious/critical violation; the page fits the viewport', async ({ page, app }) => {
    await app.open(HOME);
    await expect(page.getByTestId('home-tiles')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('kpi-row').first()).toBeVisible();
    expect(await scan(page, 'S1-real', '.report-home')).toEqual([]);
    assertFits(await geometry(page, '.report-home', '[data-testid=table-scroll]'), 'S1-real');
  });

  test('S2 KPI page, real data: axe has no serious/critical violation; the page fits the viewport', async ({ page, app }) => {
    await app.open(HOME);
    await expect(page.getByTestId('kpi-row').first()).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('kpi-row').first().click();
    await expect(page.getByTestId('other-departments')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    expect(await scan(page, 'S2-real', '.kpi-page')).toEqual([]);
    assertFits(await geometry(page, '.kpi-page', null), 'S2-real');
  });

  test('S1 home, stubbed (4 KPIs, all-departments tiles): axe and geometry', async ({ page, app }) => {
    await new ReportingFake({ isEditor: true, myUnitIds: [] }).install(page);
    await app.open(HOME);
    await expect(page.getByTestId('kpi-row')).toHaveCount(4);
    expect(await scan(page, 'S1-stub', '.report-home')).toEqual([]);
    assertFits(await geometry(page, '.report-home', '[data-testid=table-scroll]'), 'S1-stub');
  });

  test('S2 KPI page, stubbed member edit form with progress bar and other-department cards: axe and geometry', async ({ page, app }) => {
    await new ReportingFake({ isEditor: false, myUnitIds: [UNITS.POD.id] }).install(page);
    await app.open(`${HOME}/2026/3`);
    await expect(page.getByTestId('report-fields')).toBeVisible();
    await expect(page.getByTestId('other-card')).toHaveCount(2);
    expect(await scan(page, 'S2-stub', '.kpi-page')).toEqual([]);
    assertFits(await geometry(page, '.kpi-page', null), 'S2-stub');
  });
});
