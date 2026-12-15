// @akili-spec institutional-performance/kpi-reporting T-16 — US-06 (R-RPT-014 AC.1), source §5.9 KPI-017 (Africa: unit targets 4/3/3/2 = 12; reported 3 = 75%).
// Read-only story (no write); the numbers come from the stubbed GET.
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS } from './reporting-fake';

test.describe('US-06 · unit target', () => {
  test('By unit mode shows “Your 2026 target: 4 · reported 3 · 75%” and the organization target as the sum', async ({ page, app }) => {
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.AFR.id] });
    await fake.install(page);
    await app.open(`${HOME}/2026/17`);

    await expect(page.getByTestId('unit-target-line')).toHaveText('Your 2026 target: 4 · reported 3 · 75%. Organization target: 12');
    await expect(page.getByTestId('target-value')).toHaveText('12');
    await expect(page.getByTestId('target-note')).toHaveText('Sum of the targets of 4 units: Africa 4 · Americas 3 · Asia 3 · MENA 2');
    expect(fake.calls).toEqual([]);
  });

  test('the unit-target line appears only in By unit mode', async ({ page, app }) => {
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.BOF.id] });
    await fake.install(page);
    await app.open(`${HOME}/2026/3`); // KPI-003 is an organization target
    await expect(page.getByTestId('report-form')).toBeVisible();
    await expect(page.getByTestId('unit-target-line')).toHaveCount(0);
    await expect(page.getByTestId('target-note')).toHaveText('Organization-wide commitment, not a department quota');
  });
});
