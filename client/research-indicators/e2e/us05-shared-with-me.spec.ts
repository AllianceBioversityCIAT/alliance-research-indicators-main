// @akili-spec institutional-performance/kpi-reporting T-20 — US-05 (R-RPT-021 AC.1/AC.2 as the client renders them, R-RPT-022 "Africa sees what SPEC reported
// with it" and "Warning on a reciprocal entry"), source §5.9 KPI-127.
// Writes are fulfilled by the fake. It proves what the CLIENT renders and sends. The reciprocal rule, the "in any status" read and the
// calculator's plain sum (7 + 4 = 11) are SERVER logic, shown here only through the fake's mirror of it (kpi-reporting.types.ts:229, report-write.service.ts:781).
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS, seedJointKpis } from './reporting-fake';
import { addEntry } from './shared-entry.helper';

const AFRICA = { isEditor: false, myUnitIds: [UNITS.AFR.id] };
const WARNING = 'SPEC already reported a shared contribution with Africa (4). If it is the same result, do not add it again.';

test.describe('US-05 · Shared with my unit (KPI-127)', () => {
  test('Africa sees SPEC’s Draft entry of 4 with its chip, and its own value is not increased by it', async ({ page, app }) => {
    await new ReportingFake(AFRICA, seedJointKpis()).install(page);
    await app.open(`${HOME}/2026/127`);

    await expect(page.getByTestId('shared-with-title')).toHaveText('Shared with Africa by other units');
    await expect(page.getByTestId('shared-with-note')).toHaveText(
      'They are already counted in their reports: add only what is missing, so nothing is counted twice.'
    );
    const spec = page.getByTestId('shared-with-row').filter({ hasText: 'SPEC' });
    await expect(spec.getByTestId('shared-with-value')).toHaveText('4');
    await expect(spec.getByTestId('shared-with-description')).toHaveText('Joint seed-system initiative');
    await expect(spec.getByTestId('shared-with-status')).toHaveText('Draft'); // any status, Draft included (R-RPT-021)
    // Africa's value is its own (7), not 7 + 4.
    await expect(page.getByTestId('value-input')).toHaveValue('7');
  });

  test('an entry that names a sub-unit shows for its parent, and the chip follows the other unit’s status', async ({ page, app }) => {
    const fake = new ReportingFake(AFRICA, seedJointKpis());
    await fake.install(page);
    await app.open(`${HOME}/2026/127`);

    await expect(page.getByTestId('shared-with-row')).toHaveCount(2);
    const americas = page.getByTestId('shared-with-row').filter({ hasText: 'Americas' }); // names Africa West, a sub-unit of Africa
    await expect(americas.getByTestId('shared-with-value')).toHaveText('2');
    await expect(americas.getByTestId('shared-with-status')).toHaveText('Submitted');

    // R-RPT-021 AC.2: after SPEC submits, the chip reads Submitted.
    fake.kpis[1].reports[UNITS.SPEC.id].status = 'SUBMITTED';
    await app.open(`${HOME}/2026/127`);
    await expect(page.getByTestId('shared-with-row').filter({ hasText: 'SPEC' }).getByTestId('shared-with-status')).toHaveText('Submitted');
  });

  test('a unit nobody shared with sees no Shared with section', async ({ page, app }) => {
    await new ReportingFake({ isEditor: false, myUnitIds: [UNITS.SPEC.id] }, seedJointKpis()).install(page);
    await app.open(`${HOME}/2026/127`); // SPEC's own entry names Africa, not SPEC; Americas' names Africa West
    await expect(page.getByTestId('report-form')).toBeVisible();
    await expect(page.getByTestId('shared-with-me')).toHaveCount(0);
  });
});

test.describe('US-05 · reciprocal warning (R-RPT-022)', () => {
  test('Save: Africa saves an entry of 4 naming SPEC; the save succeeds and the warning names SPEC and 4 above the buttons', async ({
    page,
    app
  }) => {
    const fake = new ReportingFake(AFRICA, seedJointKpis());
    await fake.install(page);
    await app.open(`${HOME}/2026/127`);
    await addEntry(page, 0, { units: [{ query: 'SPEC', option: /SPEC/ }], value: '4', description: 'Same seed-system initiative' });
    await page.getByTestId('save').click();

    await expect(page.getByTestId('form-warning')).toHaveText(WARNING);
    await expect(page.getByTestId('form-status')).toContainText('Draft'); // the save went through (200)
    await expect(page.getByTestId('form-error')).toHaveCount(0);
    const [warning, save] = await Promise.all([page.getByTestId('form-warning').boundingBox(), page.getByTestId('save').boundingBox()]);
    expect(warning!.y + warning!.height, 'the warning sits above the buttons').toBeLessThanOrEqual(save!.y);
    expect(fake.calls[0]).toMatchObject({
      method: 'PUT',
      path: '/api/kpi-reporting/127/units/104',
      body: { sharedContributions: [{ value: 4, description: 'Same seed-system initiative', orgUnitIds: [UNITS.SPEC.id] }] }
    });
  });

  test('Submit: the same warning shows on submit, and the report is Submitted', async ({ page, app }) => {
    const fake = new ReportingFake(AFRICA, seedJointKpis());
    await fake.install(page);
    await app.open(`${HOME}/2026/127`);
    await addEntry(page, 0, { units: [{ query: 'SPEC', option: /SPEC/ }], value: '4', description: 'Same seed-system initiative' });
    // A submit needs at least one link (R-RPT-024).
    await page.getByRole('button', { name: 'Add link' }).click();
    await page.getByTestId('evidence-url-input').fill('https://example.org/evidence');
    await page.getByTestId('submit').click();

    await expect(page.getByTestId('form-status')).toContainText('Submitted');
    await expect(page.getByTestId('form-warning')).toHaveText(WARNING);
    expect(fake.calls[0]).toMatchObject({ method: 'POST', path: '/api/kpi-reporting/127/units/104/submit' });
  });

  test('no warning when nobody reported the result with this unit', async ({ page, app }) => {
    const fake = new ReportingFake(AFRICA, seedJointKpis());
    await fake.install(page);
    await app.open(`${HOME}/2026/127`);
    // DMOS has no report on this KPI-year, so no entry of its names Africa.
    await addEntry(page, 0, { units: [{ query: 'DMOS', option: /DMOS/ }], value: '1', description: 'New joint work' });
    await page.getByTestId('save').click();

    await expect(page.getByTestId('last-saved')).toContainText('by Test Reporter · Africa');
    await expect(page.getByTestId('form-warning')).toHaveCount(0);
  });
});
