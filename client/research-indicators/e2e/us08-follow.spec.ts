// @akili-spec institutional-performance/kpi-reporting T-16 — US-08 (R-RPT-011, R-RPT-012), source §5.9 KPI-003 Partial / KPI-002 Complete.
// Persona: an ODS editor with no unit, opens on All departments and units. Read-only story (no write).
// Tile numbers are worked by hand from seedKpis() (not recomputed by the spec): 9 units with a KPI, 3 fully reported (BOF, Africa, PISA);
// 4 KPI-years, 1 complete (KPI-002); 4 with a target, 1 reaching it (KPI-039: 2 of 1).
import { test, expect, HOME } from './fixtures';
import { ReportingFake } from './reporting-fake';

test.describe('US-08 · follow the Alliance (ODS)', () => {
  test('All departments shows the three tiles and Partial / Complete per KPI; a Draft does not count', async ({ page, app }) => {
    const fake = new ReportingFake({ isEditor: true, myUnitIds: [] });
    await fake.install(page);
    await app.open(HOME);

    await expect(page.getByTestId('department-select')).toContainText('All departments and units');
    await expect(page.getByTestId('tile-departments')).toContainText('Departments fully reported');
    await expect(page.getByTestId('tile-departments')).toContainText('3 of 9');
    await expect(page.getByTestId('tile-kpis')).toContainText('KPIs fully reported');
    await expect(page.getByTestId('tile-kpis')).toContainText('1 of 4');
    await expect(page.getByTestId('tile-target')).toContainText('KPIs reaching their 2026 target');
    await expect(page.getByTestId('tile-target')).toContainText('1 of 4');

    const partial = page.getByTestId('kpi-row').filter({ hasText: 'KPI-003' });
    await expect(partial.getByTestId('cell-value')).toContainText('Partial · 1 of 3 submitted'); // POD's Draft is not counted
    const complete = page.getByTestId('kpi-row').filter({ hasText: 'KPI-002' });
    await expect(complete.getByTestId('cell-value')).toContainText('Complete · 2 of 2');

    // With all departments, the status filter matches a KPI when ANY unit has the status.
    await page.getByTestId('filter-status').click();
    await page.getByRole('option', { name: 'Draft', exact: true }).click();
    await expect(page.getByTestId('kpi-count')).toHaveText('(2)'); // KPI-003 (POD) and KPI-039 (ADG Research)
    await expect(page.getByTestId('kpi-code')).toHaveText(['KPI-003', 'KPI-039'], { useInnerText: true });
    expect(fake.calls).toEqual([]);
  });
});
