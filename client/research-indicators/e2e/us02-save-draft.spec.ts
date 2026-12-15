// @akili-spec institutional-performance/kpi-reporting T-16 — US-02 (R-RPT-005 "Save an empty draft"), source §5.9 KPI-003.
// The save is a PUT: fulfilled by the fake, never sent (shared Dev DB). It proves the CLIENT path (request body, state after reload);
// not that the server accepts an empty body (the Jest/integration suites own that).
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS, seedKpis, NOT_STARTED } from './reporting-fake';

test.describe('US-02 · save a draft', () => {
  test('an empty Save draft by BOF on a not-started KPI-003 creates a Draft that counts nowhere', async ({ page, app }) => {
    const kpis = seedKpis();
    kpis[0].reports[UNITS.BOF.id] = { ...NOT_STARTED };
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.BOF.id] }, kpis);
    await fake.install(page);
    await app.open(`${HOME}/2026/3`);

    await expect(page.getByTestId('form-status')).toContainText('Not started');
    await expect(page.getByTestId('progress-counts')).toContainText('0 of 3 departments submitted');

    await page.getByTestId('save').click();

    await expect(page.getByTestId('form-status')).toContainText('Draft');
    await expect(page.getByTestId('last-saved')).toContainText(/^Last saved .+ by Test Reporter · BOF$/);
    // The write really was attempted, with "I expect no report yet" (rowVersion null) and was intercepted.
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ method: 'PUT', path: '/api/kpi-reporting/3/units/101', body: { rowVersion: null } });
    // The draft is not counted: nothing submitted, value still empty, POD's draft and BOF's draft are both only "in draft".
    await expect(page.getByTestId('progress-value')).toHaveText('—');
    await expect(page.getByTestId('progress-counts')).toContainText('0 of 3 departments submitted · 2 in draft. Drafts are not counted.');
  });
});
