// @akili-spec institutional-performance/kpi-reporting T-16 — US-04 (R-RPT-008 AC.1), source §5.9 KPI-003.
// Reopen is a POST: fulfilled by the fake, never sent.
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS } from './reporting-fake';

test.describe('US-04 · reopen', () => {
  test('Reopen returns BOF’s submitted report to Draft and its value leaves the totals', async ({ page, app }) => {
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.BOF.id] }); // KPI-003: BOF submitted 4
    await fake.install(page);
    await app.open(`${HOME}/2026/3`);

    // Arranged transition (KZ-015): start from Submitted, with 4 in the totals.
    await expect(page.getByTestId('locked-summary')).toBeVisible();
    await expect(page.getByTestId('form-status')).toContainText('Submitted');
    await expect(page.getByTestId('progress-value')).toHaveText('4');
    await expect(page.getByTestId('progress-counts')).toContainText('1 of 3 departments submitted');

    await page.getByTestId('reopen').click();

    await expect(page.getByTestId('form-status')).toContainText('Draft');
    await expect(page.getByTestId('report-fields')).toBeVisible();
    await expect(page.getByTestId('locked-summary')).toHaveCount(0);
    await expect(page.getByTestId('progress-value')).toHaveText('—');
    await expect(page.getByTestId('progress-counts')).toContainText('0 of 3 departments submitted · 2 in draft');
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ method: 'POST', path: '/api/kpi-reporting/3/units/101/reopen', body: { rowVersion: 2 } });
  });
});
