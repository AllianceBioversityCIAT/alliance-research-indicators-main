// @akili-spec institutional-performance/kpi-reporting T-20 — US-05 (R-RPT-020 "Two shared entries", AC.1, AC.2 client half), source §5.9 KPI-039.
// The save is a PUT: fulfilled by the fake, never sent (shared Dev DB). It proves what the CLIENT shows and sends. It cannot prove the server
// stores the entries, derives the sum, or refuses the own unit / a typed value with entries (400): those are the server's Jest and integration suites.
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS, seedJointKpis } from './reporting-fake';
import { addEntry, suggestions } from './shared-entry.helper';

test.describe('US-05 · shared contributions (KPI-039, joint reporting)', () => {
  test('PISA adds two shared entries: the value becomes their read-only sum, the own unit is never offered, the body carries entries and no value', async ({
    page,
    app
  }) => {
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.PISA.id] }, seedJointKpis());
    await fake.install(page);
    await app.open(`${HOME}/2026/39`);

    await expect(page.getByTestId('shared-editor')).toBeVisible();
    await expect(page.getByTestId('shared-add')).toHaveText('Add a shared contribution');
    await expect(page.getByTestId('value-input')).toBeEditable(); // no entries yet: the value is typed

    // Scenario: PISA adds DMOS + DT with value 1, and ADG Research with value 1.
    await addEntry(page, 0, {
      units: [
        { query: 'DMOS', option: /DMOS/ },
        { query: 'DT', option: /^DT · / }
      ],
      value: '1',
      description: 'Joint data policy with DMOS and DT'
    });
    await expect(page.getByTestId('shared-add')).toHaveText('Add another shared contribution');
    await addEntry(page, 1, { units: [{ query: 'ADG', option: /ADG Research/ }], value: '1', description: 'Policy review with ADG Research' });

    // The value is read-only and equals the sum (R-RPT-020 AC.2).
    await expect(page.getByTestId('value-sum')).toHaveValue('2');
    await expect(page.getByTestId('value-sum')).not.toBeEditable();
    await expect(page.getByTestId('value-sum-note')).toHaveText('Sum of your 2 shared contributions');
    await expect(page.getByTestId('value-input')).toHaveCount(0);

    // BUT it must NOT allow PISA to be picked as a unit involved: neither in the search ...
    const second = page.getByTestId('shared-entry').nth(1); // DMOS is already a chip of the first entry, so ask the second one
    const search = second.getByTestId('unit-search').locator('input');
    await search.fill('DMOS'); // positive control: the type-ahead does answer, so an empty answer below means "not offered"
    await expect(suggestions(page).getByRole('option', { name: /DMOS/ })).toBeVisible();
    for (const query of ['PISA', 'Inclusion']) {
      await search.fill(query);
      await expect(suggestions(page).getByRole('option', { name: /DMOS/ })).toHaveCount(0); // the previous answer is gone: the search ran
      await expect(suggestions(page).getByRole('option')).toHaveText('No results found'); // the only "option" is the empty state
    }
    await search.fill('');
    // ... nor in the Browse dialog.
    await second.getByRole('button', { name: /Browse/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Alliance structure' }); // one hidden p-dialog per entry: only the open one has the role
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('browse-expand').click();
    await expect(dialog.getByTestId('browse-name').filter({ hasText: 'DMOS' })).toBeVisible(); // the tree is drawn ...
    await expect(dialog.getByTestId('browse-name').filter({ hasText: /PISA|Policy, Inclusion/ })).toHaveCount(0); // ... without the own unit
    await dialog.getByTestId('browse-done').click();
    await expect(dialog).toBeHidden();

    await page.getByTestId('save').click();
    await expect(page.getByTestId('form-status')).toContainText('Draft');
    await expect(page.getByTestId('last-saved')).toContainText('by Test Reporter · PISA');

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({
      method: 'PUT',
      path: '/api/kpi-reporting/39/units/12',
      body: {
        rowVersion: 1,
        sharedContributions: [
          { value: 1, description: 'Joint data policy with DMOS and DT', orgUnitIds: [UNITS.DMOS.id, UNITS.DT.id] },
          { value: 1, description: 'Policy review with ADG Research', orgUnitIds: [UNITS.ADG.id] }
        ]
      }
    });
    expect(fake.calls[0].body, 'with entries the value is derived: it must not be sent (R-RPT-020)').not.toHaveProperty('value');

    // After the reload R2 returns the stored entries and the sum is still read-only.
    await expect(page.getByTestId('shared-entry')).toHaveCount(2);
    await expect(page.getByTestId('value-sum')).toHaveValue('2');
  });

  test('removing every entry makes the value typeable again, and the save sends [] with the typed value', async ({ page, app }) => {
    const kpis = seedJointKpis();
    kpis[0].reports[UNITS.PISA.id] = {
      ...kpis[0].reports[UNITS.PISA.id],
      value: 2,
      entries: [
        { value: 1, description: 'One', orgUnitIds: [UNITS.DMOS.id] },
        { value: 1, description: 'Two', orgUnitIds: [UNITS.ADG.id] }
      ]
    };
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.PISA.id] }, kpis);
    await fake.install(page);
    await app.open(`${HOME}/2026/39`);

    await expect(page.getByTestId('value-sum')).toHaveValue('2');
    await expect(page.getByTestId('shared-entry')).toHaveCount(2);
    await page
      .getByRole('button', { name: /Remove shared contribution/ })
      .first()
      .click();
    await expect(page.getByTestId('value-sum-note')).toHaveText('Sum of your 1 shared contribution');
    await page
      .getByRole('button', { name: /Remove shared contribution/ })
      .first()
      .click();

    await expect(page.getByTestId('shared-entry')).toHaveCount(0);
    await expect(page.getByTestId('value-sum')).toHaveCount(0);
    await expect(page.getByTestId('value-input')).toBeEditable();
    await page.getByTestId('value-input').fill('5');
    await page.getByTestId('save').click();

    await expect(page.getByTestId('value-input')).toHaveValue('5');
    expect(fake.calls).toHaveLength(1);
    // The list is sent as [] only because the stored report had entries (that is how removal reaches the server).
    expect(fake.calls[0]).toMatchObject({ method: 'PUT', path: '/api/kpi-reporting/39/units/12', body: { sharedContributions: [], value: 5 } });
  });

  test('an incomplete entry is refused in the form before anything is sent (R-RPT-020 AC.1, client half)', async ({ page, app }) => {
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.PISA.id] }, seedJointKpis());
    await fake.install(page);
    await app.open(`${HOME}/2026/39`);

    await page.getByRole('button', { name: 'Add a shared contribution' }).click(); // the p-button host is wider than the button: click by role
    await page.getByTestId('save').click();
    await expect(page.getByTestId('shared-entry-units-error')).toHaveText('Pick at least one unit');
    await expect(page.getByTestId('shared-entry-value-error')).toHaveText('Enter the value shared');
    await expect(page.getByTestId('shared-entry-description-error')).toHaveText('Describe what was shared');
    expect(fake.calls).toHaveLength(0);
  });
});
