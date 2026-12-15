// @akili-spec institutional-performance/kpi-reporting T-16 — US-09 (R-RPT-008 AC.2), source §5.9 "Admin edits PISA's submitted report of KPI-039".
// Save changes is a PUT: fulfilled by the fake, never sent. The Dev data is not touched even though the real user is an ODS editor.
import { test, expect, HOME } from './fixtures';
import { ReportingFake } from './reporting-fake';

test.describe('US-09 · admin edit', () => {
  test('an ODS admin picks PISA, changes the value with Save changes; the report stays Submitted and the admin is recorded', async ({
    page,
    app
  }) => {
    const fake = new ReportingFake({ isEditor: true, myUnitIds: [] }); // KPI-039: PISA submitted 2, ADG Research draft 1
    await fake.install(page);
    await app.open(`${HOME}/2026/39`);

    await expect(page.getByTestId('no-unit-selected')).toBeVisible(); // an editor with no unit picks whose report to edit
    await page.getByTestId('unit-selector').click();
    await page.getByRole('option', { name: 'PISA', exact: true }).click();

    await expect(page.getByTestId('form-title')).toHaveText('Department report · admin edit');
    await expect(page.getByTestId('admin-submitted-note')).toContainText('Your changes are saved with your name, and the report stays submitted.');
    await expect(page.getByTestId('save')).toHaveText('Save changes');
    await expect(page.getByTestId('form-status')).toContainText('Submitted');
    await expect(page.getByTestId('progress-value')).toHaveText('2');

    await page.getByTestId('value-input').fill('3');
    await page.getByTestId('save').click();

    await expect(page.getByTestId('last-saved')).toContainText(/Last saved .+ by Test Reporter · Admin/);
    await expect(page.getByTestId('form-status')).toContainText('Submitted');
    await expect(page.getByTestId('progress-value')).toHaveText('3'); // totals update at once
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ method: 'PUT', path: '/api/kpi-reporting/39/units/12', body: { rowVersion: 2, value: 3 } });
  });
});
