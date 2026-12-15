// @akili-spec institutional-performance/kpi-reporting T-20 — drives the shared-contributions editor (T-19) the way a person does.
// Not a spec file: shared by us05-*.spec.ts and a11y-shared.spec.ts.
import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/** The type-ahead overlay (appended to <body>). The input's own wrapper is also role=option, so options are always looked up inside the overlay list. */
export const suggestions = (page: Page) => page.getByRole('listbox', { name: 'Option List' });

/** "Add a shared contribution" / "Add another …", then picks each unit by typing in the picker and clicking the suggestion. */
export async function addEntry(page: Page, index: number, entry: { units: { query: string; option: RegExp }[]; value: string; description: string }) {
  // The p-button host (the test id) is wider than the button, so its centre is not clickable: click the button by role.
  await page.getByRole('button', { name: /Add (a|another) shared contribution/ }).click();
  const row = page.getByTestId('shared-entry').nth(index);
  for (const unit of entry.units) {
    await row.getByTestId('unit-search').locator('input').fill(unit.query);
    await suggestions(page).getByRole('option', { name: unit.option }).click();
  }
  await expect(row.getByTestId('unit-chip')).toHaveCount(entry.units.length);
  await row.getByTestId('shared-entry-value-input').fill(entry.value);
  await row.getByTestId('shared-entry-description-input').fill(entry.description);
}
