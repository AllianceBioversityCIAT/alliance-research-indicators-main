// @akili-spec institutional-performance/kpi-reporting T-20 — NFR-RPT-004 for the I2 sections: axe on the shared-contributions section and on
// *Shared with <unit>*, plus the page fitting the viewport, at 1024 and 1440 px (the projects). Reuses T-16's scan, geometry and known-defect list.
// KZ-017, what this cannot reach: axe finds ~a third of WCAG issues, cannot judge contrast over tinted chips (reported "incomplete"), the open
// picker/Browse overlays (appended to <body>, outside the scoped include) nor keyboard order: those stay the owner's human check at the HITL.
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS, seedJointKpis } from './reporting-fake';
import { addEntry } from './shared-entry.helper';
import { scan, geometry, assertFits, type KnownDefect } from './a11y-helpers';

/**
 * FINDINGS REPORTED TO THE LEADER, not fixed here (T-20 allows no production change). axe flags three serious rules in the shared-contributions
 * editor when an entry is drawn. Two come from the PrimeNG <p-autocomplete multiple> inside the KPI setup unit picker that T-19 reuses
 * (`.p-autocomplete-input-multiple[role=listbox]` has no accessible name; the chip `<li role=option>` holds the focusable input = nested-interactive),
 * and one from the editor's own colours (the danger "Remove" text button label and the picker's "None selected" hint #sharedUnits<n>Hint).
 * They are excluded from the assertion so the rest of the scan gates; they are printed on every run (KNOWN-DEFECT). Remove an entry when its
 * defect is fixed. Every other serious/critical finding in the section fails the test.
 */
const KNOWN_I2: KnownDefect[] = [
  { id: 'aria-input-field-name', target: /\.p-autocomplete-input-multiple/ },
  { id: 'nested-interactive', target: /\.p-autocomplete-input-chip|\.p-autocomplete-input-multiple/ },
  { id: 'color-contrast', target: /Remove shared contribution|\.p-button-danger|#sharedUnits\d+Hint/ }
];

test.describe('NFR-RPT-004 · I2 sections', () => {
  test('KPI-039 shared-contributions section with two entries (PISA): axe and geometry', async ({ page, app }) => {
    const kpis = seedJointKpis();
    kpis[0].reports[UNITS.PISA.id] = {
      ...kpis[0].reports[UNITS.PISA.id],
      value: 2,
      entries: [
        { value: 1, description: 'Joint data policy with DMOS and DT', orgUnitIds: [UNITS.DMOS.id, UNITS.DT.id] },
        { value: 1, description: 'Policy review with ADG Research', orgUnitIds: [UNITS.ADG.id] }
      ]
    };
    await new ReportingFake({ isEditor: false, myUnitIds: [UNITS.PISA.id] }, kpis).install(page);
    await app.open(`${HOME}/2026/39`);
    await expect(page.getByTestId('shared-entry')).toHaveCount(2);
    await expect(page.getByTestId('value-sum')).toHaveValue('2');
    expect(await scan(page, 'shared-editor', '[data-testid=shared-editor]', KNOWN_I2)).toEqual([]);
    expect(await scan(page, 'KPI-039 page', '.kpi-page', KNOWN_I2)).toEqual([]);
    assertFits(await geometry(page, '.kpi-page', null), 'KPI-039 joint');
  });

  test('KPI-127 Shared with section (Africa): axe and geometry', async ({ page, app }) => {
    await new ReportingFake({ isEditor: false, myUnitIds: [UNITS.AFR.id] }, seedJointKpis()).install(page);
    await app.open(`${HOME}/2026/127`);
    await expect(page.getByTestId('shared-with-row')).toHaveCount(2);
    expect(await scan(page, 'shared-with', '[data-testid=shared-with-me]')).toEqual([]);
    expect(await scan(page, 'KPI-127 page', '.kpi-page')).toEqual([]);
    assertFits(await geometry(page, '.kpi-page', null), 'KPI-127 shared-with');
  });

  test('KPI-127 with the reciprocal warning on screen: axe on the form', async ({ page, app }) => {
    await new ReportingFake({ isEditor: false, myUnitIds: [UNITS.AFR.id] }, seedJointKpis()).install(page);
    await app.open(`${HOME}/2026/127`);
    await addEntry(page, 0, { units: [{ query: 'SPEC', option: /SPEC/ }], value: '4', description: 'Same seed-system initiative' });
    await page.getByTestId('save').click();
    await expect(page.getByTestId('form-warning')).toBeVisible();
    expect(await scan(page, 'form with warning', '[data-testid=report-form]', KNOWN_I2)).toEqual([]);
  });
});
