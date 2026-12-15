// @akili-spec institutional-performance/kpi-reporting T-24 — I3 evidence links (R-RPT-024, NFR-RPT-006), source §5.9 KPI-003.
// Save and submit are PUT/POST: fulfilled by ReportingFake (whole-list replace for `links`), never sent (shared Dev DB).
// It proves what the CLIENT sends and renders; that the server validates and stores the list is the server's Jest/integration suites (KZ-017).
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS, seedKpis, draft } from './reporting-fake';

const URL_A = 'https://example.org/evidence-a';
const URL_B = 'https://example.org/evidence-b';

test.describe('US-03 · evidence links', () => {
  test('add a link, add a second, remove it: the stored link renders as a safe anchor; a pure edit sends the whole list', async ({ page, app }) => {
    const kpis = seedKpis();
    kpis[0].reports[UNITS.BOF.id] = draft(4, 'Four finance processes were digitised as planned.');
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.BOF.id] }, kpis);
    await fake.install(page);
    await app.open(`${HOME}/2026/3`);
    await expect(page.getByTestId('evidence-note')).toContainText('can be opened by the ODS team');

    // Add link: first row, address + optional label.
    await page.getByTestId('evidence-add').getByRole('button').click();
    await page.getByRole('textbox', { name: 'Link address 1' }).fill(URL_A);
    await page.getByRole('textbox', { name: 'Link label 1' }).fill('Evidence A');
    // Second row, then remove it again.
    await page.getByTestId('evidence-add').getByRole('button').click();
    await page.getByRole('textbox', { name: 'Link address 2' }).fill(URL_B);
    await page.getByRole('button', { name: 'Remove evidence link 2' }).click();
    await expect(page.getByTestId('evidence-item')).toHaveCount(1);

    await page.getByTestId('save').click();
    await expect(page.getByTestId('form-status')).toContainText('Draft');
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].body).toMatchObject({ links: [{ url: URL_A, label: 'Evidence A' }] });

    // After the save the stored link is an anchor that opens safely in a new tab.
    const link = page.getByTestId('evidence-link');
    await expect(link).toHaveCount(1);
    await expect(link).toHaveText('Evidence A');
    await expect(link).toHaveAttribute('href', URL_A);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');

    // Removing the stored link sends an empty list (replace semantics).
    await page.getByRole('button', { name: 'Remove evidence link 1' }).click();
    await expect(page.getByTestId('evidence-item')).toHaveCount(0);
    await page.getByTestId('save').click();
    await expect(page.getByTestId('form-status')).toContainText('Draft');
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1].body).toMatchObject({ links: [] });
  });

  test('submit without a link is refused with "at least one link"; with one link it locks and shows the link', async ({ page, app }) => {
    const kpis = seedKpis();
    kpis[0].reports[UNITS.BOF.id] = draft(4, 'Four finance processes were digitised as planned.');
    const fake = new ReportingFake({ isEditor: false, myUnitIds: [UNITS.BOF.id] }, kpis);
    await fake.install(page);
    await app.open(`${HOME}/2026/3`);

    await page.getByTestId('submit').click();
    await expect(page.getByTestId('form-error')).toContainText('at least one link');
    await expect(page.getByTestId('form-status')).toContainText('Draft');

    await page.getByTestId('evidence-add').getByRole('button').click();
    await page.getByTestId('evidence-url-input').fill(URL_A);
    await page.getByTestId('submit').click();

    await expect(page.getByTestId('form-status')).toContainText('Submitted');
    await expect(page.getByTestId('locked-summary')).toContainText('The entry is locked');
    const submit = fake.calls[fake.calls.length - 1];
    expect(submit.path).toBe('/api/kpi-reporting/3/units/101/submit');
    expect(submit.body).toMatchObject({ links: [{ url: URL_A }] });
    // Locked view: the same anchor, now read-only.
    const link = page.getByTestId('evidence-link');
    await expect(link).toHaveAttribute('href', URL_A);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
