import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Subject } from 'rxjs';
import { ApiService } from '@services/api.service';
import { RolesService } from '@shared/services/cache/roles.service';
import PooledFundingMonitorComponent from './pooled-funding-monitor.component';
import { PfmStoreService } from './services/pfm-store.service';
import { PFM_HIDDEN_TABS, PFM_TABS, PFM_VISIBLE_TABS, PfmQueue, PfmSummary, pfmHiddenTabs } from './pfm.interfaces';
import { savePfmReturnState } from './pfm-return-state';

// In production both tabs are shown (owner 2026-12-07): Overview and Stats. The Results queue tab no longer exists.
jest.mock('@envs/environment', () => ({ environment: { ...jest.requireActual('@envs/environment').environment, production: true } }));

const ok = <T>(data: T) => ({ successfulRequest: true, data });

const summary: PfmSummary = {
  scope: 'all',
  is_pi_of_any: true,
  kpis: { projects: 1, projects_total: 1, monitored: 1, need_attention: 0, synced: 0, in_prms_scope: 0 },
  pipeline: { total: 0, in_scope: 0, not_synced: 0, in_prms: 0, out_of_scope: 0, stages: [] },
  sp_coverage: [],
  monthly: [],
  synced_this_year: 0
};

const queue: PfmQueue = {
  filter_options: { projects: [], science_programs: [], types: [] },
  chip_counts: { all: 0, attention: 0, mapping: 0, ready: 0, prms_rejected: 0, synced: 0 },
  groups: [],
  totals: { results: 0, projects: 0, monitored_total: 0 }
};

describe('CGIAR Portfolio Contribution Monitor in production', () => {
  let navigate: jest.Mock;

  async function create(params: Record<string, string> = {}) {
    navigate = jest.fn().mockResolvedValue(true);
    await TestBed.configureTestingModule({
      imports: [PooledFundingMonitorComponent],
      providers: [
        {
          provide: ApiService,
          useValue: { GET_PfmSummary: jest.fn().mockResolvedValue(ok(summary)), GET_PfmQueue: jest.fn().mockResolvedValue(ok(queue)) }
        },
        { provide: Router, useValue: { navigate, events: new Subject<unknown>() } },
        { provide: RolesService, useValue: { isAdmin: signal(true), canAccessPooledFundingMonitor: signal(true) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(params) } } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(PooledFundingMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, store: fixture.debugElement.injector.get(PfmStoreService) };
  }

  beforeEach(() => sessionStorage.clear());

  it('hides nothing in any environment, production included', () => {
    expect(pfmHiddenTabs(false)).toEqual([]);
    expect(pfmHiddenTabs(true)).toEqual([]);
  });

  it('with production on, every tab is visible: Overview (slug coverage) and Stats', () => {
    expect(PFM_HIDDEN_TABS).toEqual([]);
    expect(PFM_TABS).toEqual(['coverage', 'stats']);
    expect(PFM_VISIBLE_TABS).toEqual(['coverage', 'stats']);
  });

  it('shows the Overview and Stats tabs, opens on Overview and renders its panel', async () => {
    const { el, store } = await create();

    const tabs = Array.from(el.querySelectorAll('[aria-label="Monitor sections"] [role="tab"]'));
    expect(tabs.map(tab => tab.getAttribute('data-testid'))).toEqual(['pfm-tab-coverage', 'pfm-tab-stats']);
    expect(tabs.map(tab => tab.textContent?.trim())).toEqual(['Overview', 'Stats']);
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(store.tab()).toBe('coverage');
    expect(el.querySelector('[data-testid="pfm-panel-coverage"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="pfm-overview-tab"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="pfm-stats-tab"]')).toBeNull();
  });

  it('?tab=stats opens the Stats tab', async () => {
    const { el, store } = await create({ tab: 'stats' });
    expect(store.tab()).toBe('stats');
    expect(el.querySelector('[data-testid="pfm-tab-stats"]')?.getAttribute('aria-selected')).toBe('true');
    expect(el.querySelector('[data-testid="pfm-stats-tab"]')).not.toBeNull();
  });

  it('?tab=coverage opens the Overview', async () => {
    const { store } = await create({ tab: 'coverage' });
    expect(store.tab()).toBe('coverage');
  });

  it('?tab=queue (the removed Results queue tab) falls back to the Overview', async () => {
    const { el, store } = await create({ tab: 'queue' });
    expect(store.tab()).toBe('coverage');
    expect(el.querySelector('[data-testid="pfm-tab-queue"]')).toBeNull();
    expect(el.querySelector('[data-testid="pfm-panel-coverage"]')).not.toBeNull();
  });

  it('ignores a saved return state on the removed queue tab', async () => {
    savePfmReturnState({
      scope: 'all',
      tab: 'queue' as never,
      filters: { project: null, sp: null, type: null },
      chip: null,
      openGroups: [],
      groupViews: {},
      resultCode: null
    });
    const { store } = await create();
    expect(store.tab()).toBe('coverage');
  });

  it('a saved return state on the Stats tab is restored', async () => {
    savePfmReturnState({
      scope: 'all',
      tab: 'stats',
      filters: { project: null, sp: null, type: null },
      chip: null,
      openGroups: [],
      groupViews: {},
      resultCode: null
    });
    const { store } = await create();
    expect(store.tab()).toBe('stats');
  });

  it('a tab that does not exist cannot be selected', async () => {
    const { store } = await create();
    store.setTab('queue' as never);
    expect(store.tab()).toBe('coverage');
  });
});
