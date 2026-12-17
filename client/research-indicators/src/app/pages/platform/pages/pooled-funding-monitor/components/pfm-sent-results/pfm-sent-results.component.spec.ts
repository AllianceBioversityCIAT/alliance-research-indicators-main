import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { ApiService } from '@services/api.service';
import { PfmStoreService } from '../../services/pfm-store.service';
import { PfmSentResultsComponent } from './pfm-sent-results.component';
import { PfmSyncedResultRow, PfmSyncedResultsPage } from '../../pfm.interfaces';

const ok = <T>(data: T) => ({ successfulRequest: true, data });
const row = (over: Partial<PfmSyncedResultRow> = {}): PfmSyncedResultRow => ({
  result_code: 'STAR-12',
  platform_code: 'STAR',
  is_external: false,
  official_code: 12,
  report_year: 2026,
  snapshot_years: [],
  star_status_id: 5,
  title: 'Maize yield gains',
  indicator_id: 4,
  type: 'Policy Change',
  project_code: 'P-100',
  project_name: 'Maize project',
  primary_sp: { code: 'SP06', name: 'Climate Action', color: null },
  prms_status: 'Approved',
  ...over
});
const page = (items: PfmSyncedResultRow[], total = items.length, p = 1): PfmSyncedResultsPage => ({ items, total, page: p, limit: 10 });

describe('PfmSentResultsComponent', () => {
  let api: { GET_PfmSyncedResults: jest.Mock };
  let store: PfmStoreService;
  let fixture: ReturnType<typeof TestBed.createComponent<PfmSentResultsComponent>>;
  let el: HTMLElement;
  const q = (id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const all = (id: string) => Array.from(el.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
  const flush = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    api = { GET_PfmSyncedResults: jest.fn().mockResolvedValue(ok(page([row()]))) };
    TestBed.configureTestingModule({
      imports: [PfmSentResultsComponent],
      providers: [
        PfmStoreService,
        provideRouter([]),
        { provide: ApiService, useValue: api },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } }
      ]
    });
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    store = TestBed.inject(PfmStoreService);
    fixture = TestBed.createComponent(PfmSentResultsComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => jest.useRealTimers());

  it('starts collapsed: title, sub, "Show list" and no request (construct closed, then open: KZ-015)', async () => {
    expect(q('pfm-sent-body')).toBeNull();
    expect(el.textContent).toContain('Results sent to CGIAR');
    expect(el.textContent).toContain('All results already in PRMS, with their QA status.');
    expect(q('pfm-sent-toggle')?.getAttribute('aria-expanded')).toBe('false');
    expect(api.GET_PfmSyncedResults).not.toHaveBeenCalled();

    q('pfm-sent-toggle')!.click();
    await flush();

    expect(q('pfm-sent-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(q('pfm-sent-toggle')?.textContent?.trim()).toBe('Hide list');
    expect(api.GET_PfmSyncedResults).toHaveBeenCalledTimes(1);
    // The Results Center toolbar: the shared search (no Apply Filters) with Clear Filters
    const input = q('pfm-sent-search')?.querySelector('input') as HTMLInputElement;
    expect(input.getAttribute('placeholder')).toBe('Find a result by code, title or project');
    expect(q('pfm-sent-search')?.textContent).toContain('Clear Filters');
    expect(q('pfm-sent-search')?.textContent).not.toContain('Apply Filters');
    // ...and the Results Center table look
    expect(q('pfm-sent-table')?.querySelector('.table-custom-styles')).not.toBeNull();
  });

  it('the button reads "Show list (N)": the PRMS total of the summary while closed', () => {
    store.summary.set({
      pipeline: {
        stages: [
          { key: 'approved', group: 'in_prms', value: 5 },
          { key: 'pending_review', group: 'in_prms', value: 4 },
          { key: 'rejected', group: 'in_prms', value: 2 },
          { key: 'ready_to_sync', group: 'in_star', value: 9 }
        ]
      }
    } as never);
    fixture.detectChanges();
    expect(q('pfm-sent-toggle')?.textContent?.trim()).toBe('Show list (11)');
  });

  it('renders a row: TIP / STAR code, linked title with ?from, indicator, project chip, primary SP and a status-coloured pill', async () => {
    api.GET_PfmSyncedResults.mockResolvedValue(
      ok(page([row(), row({ result_code: 'TIP-7', platform_code: 'TIP', is_external: true, official_code: 7, title: null, primary_sp: null, prms_status: 'Rejected' })]))
    );
    q('pfm-sent-toggle')!.click();
    await flush();

    const rows = all('pfm-sent-row');
    expect(rows).toHaveLength(2);
    const first = rows[0];
    const within = (r: HTMLElement, id: string) => r.querySelector(`[data-testid="${id}"]`) as HTMLElement;
    expect(within(first, 'pfm-sent-code-platform').textContent?.trim()).toBe('STAR');
    expect(within(first, 'pfm-sent-code-number').textContent?.trim()).toBe('012');
    const link = within(first, 'pfm-sent-title-link') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Maize yield gains');
    expect(link.getAttribute('href')).toBe('/result/STAR-12?from=pfm-monitor');
    expect(within(first, 'pfm-sent-indicator').textContent?.trim()).toBe('Policy Change');
    expect(within(first, 'pfm-sent-project').textContent).toContain('P-100');
    expect(within(first, 'pfm-sent-project').getAttribute('tabindex')).toBe('0');
    expect(within(first, 'pfm-sent-sp').textContent?.trim()).toBe('SP06 — Climate Action');
    expect(within(first, 'pfm-sent-status').textContent).toContain('Approved');

    const second = rows[1];
    expect(within(second, 'pfm-sent-code-platform').textContent?.trim()).toBe('TIP');
    expect(within(second, 'pfm-sent-title-link').textContent?.trim()).toBe('TIP-7');
    expect(within(second, 'pfm-sent-sp').textContent?.trim()).toBe('—');
    expect(within(second, 'pfm-sent-status').textContent).toContain('Rejected');
  });

  it('an approved result with a snapshot opens the versioned link', async () => {
    api.GET_PfmSyncedResults.mockResolvedValue(ok(page([row({ star_status_id: 6, snapshot_years: [2025, 2026] })])));
    q('pfm-sent-toggle')!.click();
    await flush();
    expect((q('pfm-sent-title-link') as HTMLAnchorElement).getAttribute('href')).toBe('/result/STAR-12/general-information?version=2026&from=pfm-monitor');
  });

  it('the QA pill colour of every status is statusColor({ prms }) (never picked here)', async () => {
    const { statusColor } = await import('@shared/constants/pfm-status-colors');
    const rows = (['Approved', 'Pending Review', 'Rejected'] as const).map((s, i) => row({ result_code: `STAR-${i}`, official_code: i, prms_status: s }));
    q('pfm-sent-toggle')!.click();
    api.GET_PfmSyncedResults.mockResolvedValue(ok(page(rows)));
    await store.retrySent();
    fixture.detectChanges();
    const tones = fixture.componentInstance.rows().map(r => r.tone.fg);
    expect(tones).toEqual([statusColor({ prms: 'Approved' }), statusColor({ prms: 'Pending Review' }), statusColor({ prms: 'Rejected' })]);
  });

  it('empty page: "No result matches this filter."', async () => {
    api.GET_PfmSyncedResults.mockResolvedValue(ok(page([], 0)));
    q('pfm-sent-toggle')!.click();
    await flush();
    expect(q('pfm-sent-empty')?.textContent?.trim()).toBe('No result matches this filter.');
    expect(all('pfm-sent-row')).toHaveLength(0);
    expect(el.querySelector('.p-paginator')).toBeNull();
  });

  it('shows a skeleton on the first load and an error with Retry that recovers', async () => {
    // A failed envelope takes the same error path as a rejected request (a rejection raised inside the fixture's zone is reported as uncaught).
    api.GET_PfmSyncedResults.mockResolvedValueOnce({ successfulRequest: false, data: null });
    q('pfm-sent-toggle')!.click();
    fixture.detectChanges();
    expect(q('pfm-sent-skeleton')).not.toBeNull();
    await flush();
    expect(q('pfm-sent-error')?.getAttribute('role')).toBe('alert');
    q('pfm-sent-retry')!.click();
    await flush();
    expect(q('pfm-sent-error')).toBeNull();
    expect(all('pfm-sent-row')).toHaveLength(1);
  });

  it('a filter shows its chip "label · total" with a Clear button; clearing reloads without it', async () => {
    store.pickSentFilter({ kind: 'status', value: 'rejected', label: 'Rejected in QA', count: 7 });
    await flush();
    expect(q('pfm-sent-chip-label')?.textContent?.trim()).toBe('Rejected in QA · 1');
    expect(q('pfm-sent-clear')?.getAttribute('aria-label')).toBe('Clear filter');
    expect(api.GET_PfmSyncedResults.mock.calls[0][0]).toEqual(expect.objectContaining({ status: 'rejected' }));

    q('pfm-sent-clear')!.click();
    await flush();
    expect(q('pfm-sent-chip')).toBeNull();
    expect(api.GET_PfmSyncedResults.mock.calls.at(-1)[0]).toEqual(expect.objectContaining({ status: null }));
  });

  it('typing in the search asks the server once, after the pause, from page 1', async () => {
    store.toggleSentList();
    await flush();
    jest.useFakeTimers();
    const input = q('pfm-sent-search')!.querySelector('input') as HTMLInputElement;
    api.GET_PfmSyncedResults.mockClear();
    for (const text of ['m', 'ma', 'maize']) {
      input.value = text;
      input.dispatchEvent(new Event('input'));
    }
    expect(api.GET_PfmSyncedResults).not.toHaveBeenCalled();
    jest.advanceTimersByTime(500 + 300);
    expect(api.GET_PfmSyncedResults).toHaveBeenCalledTimes(1);
    expect(api.GET_PfmSyncedResults.mock.calls[0][0]).toEqual(expect.objectContaining({ search: 'maize', page: 1 }));
  });

  it('Clear Filters drops the search and the chart pick together', async () => {
    store.pickSentFilter({ kind: 'status', value: 'rejected', label: 'Rejected in QA', count: 7 });
    store.sentSearch.set('maize');
    await flush();
    api.GET_PfmSyncedResults.mockClear();
    fixture.componentInstance.clear();
    await flush();
    expect(store.sentSearch()).toBe('');
    expect(store.sentFilter()).toBeNull();
    expect(api.GET_PfmSyncedResults).toHaveBeenCalledTimes(1);
    expect(api.GET_PfmSyncedResults.mock.calls[0][0]).toEqual(expect.objectContaining({ search: null, status: null }));
  });

  it('the Results Center paginator: "Showing 1 to 10 of 23 results", server pages and rows per page', async () => {
    api.GET_PfmSyncedResults.mockResolvedValue(ok(page([row()], 23)));
    q('pfm-sent-toggle')!.click();
    await flush();
    expect(el.querySelector('.p-paginator-current')?.textContent?.trim()).toBe('Showing 1 to 10 of 23 results');
    expect(api.GET_PfmSyncedResults).toHaveBeenCalledTimes(1);

    fixture.componentInstance.onPage({ first: 20, rows: 10 });
    await flush();
    expect(api.GET_PfmSyncedResults.mock.calls.at(-1)[0]).toEqual(expect.objectContaining({ page: 3, limit: 10 }));
    expect(el.querySelector('.p-paginator-current')?.textContent?.trim()).toBe('Showing 21 to 23 of 23 results');

    // A new page size goes back to page 1
    fixture.componentInstance.onPage({ first: 20, rows: 25 });
    await flush();
    expect(api.GET_PfmSyncedResults.mock.calls.at(-1)[0]).toEqual(expect.objectContaining({ page: 1, limit: 25 }));
    expect(store.sentPage()).toBe(1);

    // A size the paginator never offers is ignored
    const calls = api.GET_PfmSyncedResults.mock.calls.length;
    fixture.componentInstance.onPage({ first: 0, rows: 7 });
    expect(api.GET_PfmSyncedResults.mock.calls.length).toBe(calls);
  });
});
