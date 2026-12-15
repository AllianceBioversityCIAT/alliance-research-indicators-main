// @akili-spec institutional-performance/kpi-reporting T-16 — US-01 (R-RPT-012), source §5.9 KPI-003 / KPI-017.
// Persona: a BOF delegate (stub at the /api edge). The Dev server cannot supply a unit member: the signed-in user there is an ODS editor with no unit.
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS } from './reporting-fake';

test.describe('US-01 · see what my unit has to report', () => {
  test('a BOF member opens on BOF with only BOF’s KPIs, own chip outlined; All departments lists KPI-017 read-only', async ({ page, app }) => {
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.BOF.id] });
    await fake.install(page);
    await app.open(HOME);

    await expect(page.getByTestId('home-title')).toHaveText('KPI Reporting 2026');
    await expect(page.getByTestId('home-subtitle')).toContainText('deadline end of February 2027');
    await expect(page.getByTestId('department-select')).toContainText('BOF – my department');

    // Tiles count BOF's single KPI: X of N submitted, KPIs left, the deadline.
    await expect(page.getByTestId('tile-department-label')).toHaveText('Your department');
    await expect(page.getByTestId('tile-department')).toContainText('1 of 1 KPIs submitted');
    await expect(page.getByTestId('tile-left')).toContainText('0 KPIs');
    await expect(page.getByTestId('tile-left')).toContainText('Due end of February 2027');

    const rows = page.getByTestId('kpi-row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().getByTestId('kpi-code')).toHaveText('KPI-003');
    const own = rows.first().locator('[data-testid=unit-chip].unit-chip--mine');
    await expect(own).toHaveCount(1);
    await expect(own).toContainText('BOF');
    // The other two units are not outlined.
    await expect(rows.first().locator('[data-testid=unit-chip]:not(.unit-chip--mine)')).toHaveCount(2);

    // KPI-017 is NOT listed for BOF, and is listed under All departments and units.
    await expect(page.getByText('KPI-017')).toHaveCount(0);
    await page.getByTestId('department-select').click();
    await page.getByRole('option', { name: 'All departments and units' }).click();
    await expect(page.getByTestId('tile-departments')).toBeVisible();
    await expect(page.getByTestId('kpi-count')).toHaveText('(4)');
    await expect(page.getByTestId('kpi-code').filter({ hasText: 'KPI-017' })).toHaveCount(1);

    // Opening KPI-017 shows it read-only for BOF: the not-contributing notice, no form buttons.
    await page.getByTestId('kpi-row').filter({ hasText: 'KPI-017' }).click();
    await expect(page.getByTestId('not-contributing')).toContainText(
      "BOF does not contribute to this KPI. You can view every department's report but cannot edit it."
    );
    await expect(page.getByTestId('save')).toHaveCount(0);
    await expect(page.getByTestId('submit')).toHaveCount(0);
    expect(fake.calls).toEqual([]);
  });
});
