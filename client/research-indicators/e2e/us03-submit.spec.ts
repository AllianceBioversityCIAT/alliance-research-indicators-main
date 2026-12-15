// @akili-spec institutional-performance/kpi-reporting T-16 — US-03 (R-RPT-007 + AC.2), source §5.9 KPI-003.
// Submit is a POST: fulfilled by the fake, never sent. R-RPT-007 AC.2 "totals include the value" is shown against the FAKE's
// recomputed totals, i.e. that the client re-reads and renders them. That the SERVER recomputes is not reachable read-only (Not Done).
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS, seedKpis, draft } from './reporting-fake';

test.describe('US-03 · submit', () => {
  test('missing items refuse the submit with one message and change nothing; a complete submit locks, confirms and counts', async ({ page, app }) => {
    const kpis = seedKpis();
    // BOF's Draft with a value and one evidence link, and no description (R-RPT-024: a submit also needs a link).
    kpis[0].reports[UNITS.BOF.id] = { ...draft(4, null), evidence: [{ id: 1, url: 'https://example.org/evidence', label: null }] };
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.BOF.id] }, kpis);
    await fake.install(page);
    await app.open(`${HOME}/2026/3`);

    await expect(page.getByTestId('form-status')).toContainText('Draft');
    await expect(page.getByTestId('progress-value')).toHaveText('—'); // BOF's draft value is not in the totals yet

    // Missing description: one message above the buttons, status unchanged.
    await page.getByTestId('submit').click();
    await expect(page.getByTestId('form-error')).toHaveText('To submit, add an overall description.');
    await expect(page.getByTestId('form-status')).toContainText('Draft');
    expect(fake.calls.map(c => `${c.method} ${c.path}`)).toEqual(['POST /api/kpi-reporting/3/units/101/submit']);

    // Complete it and submit: locked summary, status Submitted.
    await page.getByTestId('description-input').fill('Four finance processes were digitised as planned.');
    await page.getByTestId('submit').click();
    await expect(page.getByTestId('locked-summary')).toContainText(
      /Submitted on .+ by Test Reporter\. The entry is locked; reopen it to make changes\./
    );
    await expect(page.getByTestId('form-status')).toContainText('Submitted');
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1].body).toMatchObject({ rowVersion: 1, description: 'Four finance processes were digitised as planned.' });

    // The value now counts in the totals.
    await expect(page.getByTestId('progress-value')).toHaveText('4');
    await expect(page.getByTestId('progress-counts')).toContainText('1 of 3 departments submitted');

    // Back to home: confirmation banner and "Just updated" on the row.
    await page.getByTestId('back-home').click();
    await expect(page.getByTestId('submitted-banner')).toContainText('KPI-003 report submitted. Its value now counts in the totals.');
    const row = page.getByTestId('kpi-row').filter({ hasText: 'KPI-003' });
    await expect(row.getByTestId('just-updated')).toHaveText('Just updated');
    await expect(row.getByTestId('cell-value')).toContainText('4');
    await expect(page.getByTestId('tile-department')).toContainText('1 of 1 KPIs submitted');
  });
});
