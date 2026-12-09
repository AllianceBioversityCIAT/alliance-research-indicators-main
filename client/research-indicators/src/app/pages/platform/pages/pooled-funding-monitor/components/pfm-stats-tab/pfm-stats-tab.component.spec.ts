import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { ApiService } from '@services/api.service';
import { PfmStoreService } from '../../services/pfm-store.service';
import { PfmStatsTabComponent } from './pfm-stats-tab.component';
import { PfmSummary } from '../../pfm.interfaces';

const SUMMARY: PfmSummary = {
  scope: 'all',
  is_pi_of_any: true,
  kpis: { projects: 4, projects_total: 9, monitored: 31, need_attention: 7, synced: 11, in_prms_scope: 26 },
  pipeline: {
    total: 31,
    in_scope: 29,
    not_synced: 18,
    in_prms: 11,
    out_of_scope: 2,
    stages: [
      { key: 'mapping_not_started', group: 'in_star', value: 10 },
      { key: 'mapping_incomplete', group: 'in_star', value: 5 },
      { key: 'ready_to_sync', group: 'in_star', value: 3 },
      { key: 'pending_review', group: 'in_prms', value: 4 },
      { key: 'approved', group: 'in_prms', value: 5 },
      { key: 'rejected', group: 'in_prms', value: 2 },
      { key: 'no_sp_contribution', group: 'out_of_scope', value: 2 }
    ]
  },
  sp_coverage: [{ code: 'SP06', name: 'Climate Action', synced: 3, total: 8 }],
  monthly: [{ month: '2026-07', synced: 3 }],
  synced_this_year: 11,
  synced_by_type: [
    { id: 5, name: 'Knowledge Product', synced: 6 },
    { id: 4, name: 'Policy Change', synced: 3 },
    { id: 2, name: 'Innovation Development', synced: 2 }
  ],
  project_progress: [
    { code: 'P-1', name: 'One', lead_pi: 'Lead One', total: 20, done: 4, remaining: 16, to_map: 14, ready: 2, in_prms: 4, out_of_scope: 0, pending_review: 2, approved: 1, rejected: 1 }
  ],
  prms_rejection_reasons: [{ reason: 'Wrong ToC', count: 2 }],
  chip_counts: { all: 31, attention: 18, mapping: 12, ready: 3, prms_rejected: 3, synced: 9 }
};

const PAGE = { items: [], total: 0, page: 1, limit: 10 };

function render(summary: PfmSummary, opts: { sentResults?: jest.Mock } = {}) {
  const api = { GET_PfmSyncedResults: opts.sentResults ?? jest.fn().mockResolvedValue({ successfulRequest: true, data: PAGE }) };
  TestBed.configureTestingModule({
    imports: [PfmStatsTabComponent],
    providers: [
      PfmStoreService,
      { provide: ApiService, useValue: api },
      { provide: Router, useValue: { navigate: jest.fn().mockResolvedValue(true) } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } }
    ]
  });
  const fixture = TestBed.createComponent(PfmStatsTabComponent);
  fixture.componentRef.setInput('summary', summary);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const store = TestBed.inject(PfmStoreService);
  return { fixture, el, api, store, q: (id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null };
}

describe('PfmStatsTabComponent', () => {
  it('shows the three charts in one row on a wide screen, then the "Results sent to CGIAR" section; Sync activity is gone', () => {
    const { el, q } = render(SUMMARY);
    const order = ['pfm-sp-card', 'pfm-prms-status-card', 'pfm-type-card', 'pfm-sent-results'].map(id =>
      Array.from(el.querySelectorAll('[data-testid]')).indexOf(q(id) as Element)
    );
    expect(order.every(i => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(q('pfm-stats-grid')?.className).toContain('grid-cols-1');
    expect(q('pfm-stats-grid')?.className).toContain('lg:grid-cols-3');
    expect(q('pfm-sync-card')).toBeNull();
  });

  it('the list starts collapsed and nothing is requested until a chart is picked (KZ-015: closed -> picked)', async () => {
    const { q, api, fixture, store } = render(SUMMARY, { sentResults: jest.fn().mockResolvedValue({ successfulRequest: true, data: { ...PAGE, total: 3 } }) });
    expect(q('pfm-sent-body')).toBeNull();
    expect(q('pfm-sent-toggle')?.getAttribute('aria-expanded')).toBe('false');
    expect(api.GET_PfmSyncedResults).not.toHaveBeenCalled();

    q('pfm-sp-open-SP06')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(store.sentOpen()).toBe(true);
    expect(api.GET_PfmSyncedResults).toHaveBeenCalledTimes(1);
    expect(api.GET_PfmSyncedResults.mock.calls[0][0]).toEqual(expect.objectContaining({ sp: 'SP06', page: 1, limit: 10 }));
    expect(q('pfm-sent-body')).not.toBeNull();
    expect(q('pfm-sent-chip-label')?.textContent?.trim()).toBe('SP06 — Climate Action · 3');
  });

  it('a click on a PRMS status or a type picks it; the same row again clears the filter', async () => {
    const { q, fixture, store } = render(SUMMARY);
    q('pfm-prms-legend-rejected')!.click();
    expect(store.sentFilter()).toEqual({ kind: 'status', value: 'rejected', label: 'Rejected in QA', count: 2 });
    fixture.detectChanges();
    expect(q('pfm-prms-legend-rejected')?.getAttribute('aria-pressed')).toBe('true');

    q('pfm-type-row-4')!.click();
    expect(store.sentFilter()).toEqual({ kind: 'type', value: 4, label: 'Policy Change', count: 3 });
    fixture.detectChanges();
    expect(q('pfm-prms-legend-rejected')?.getAttribute('aria-pressed')).toBe('false');
    expect(q('pfm-type-row-4')?.getAttribute('aria-pressed')).toBe('true');

    q('pfm-type-row-4')!.click();
    expect(store.sentFilter()).toBeNull();
    fixture.detectChanges();
    expect(q('pfm-type-row-4')?.getAttribute('aria-pressed')).toBe('false');
    expect(q('pfm-sent-chip')).toBeNull();
  });

  it('a server without synced_by_type yet shows the by-type card empty, not broken', () => {
    const { synced_by_type, ...older } = SUMMARY;
    expect(synced_by_type).toBeTruthy();
    const { q } = render(older);
    expect(q('pfm-type-card')?.querySelector('[data-testid="pfm-empty-state"]')).not.toBeNull();
  });

  // Owner: an empty monitor must look the same everywhere.
  it('with no results every chart shows the same "Nothing yet" state', () => {
    const empty: PfmSummary = {
      ...SUMMARY,
      pipeline: { total: 0, in_scope: 0, not_synced: 0, in_prms: 0, out_of_scope: 0, stages: [] },
      sp_coverage: [],
      synced_by_type: []
    };
    const { el } = render(empty);
    for (const card of ['pfm-sp-card', 'pfm-prms-status-card', 'pfm-type-card']) {
      expect(el.querySelector(`[data-testid="${card}"] [data-testid="pfm-empty-state"]`)?.textContent?.trim()).toBe('Nothing yet');
    }
    expect(el.querySelector('[data-testid="pfm-sp-open-SP06"]')).toBeNull();
  });
});
