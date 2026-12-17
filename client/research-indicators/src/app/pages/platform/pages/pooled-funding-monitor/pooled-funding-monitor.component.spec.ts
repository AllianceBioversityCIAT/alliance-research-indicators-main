import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, NavigationStart, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { savePfmReturnState } from './pfm-return-state';
import { signal } from '@angular/core';
import { ApiService } from '@services/api.service';
import { RolesService } from '@shared/services/cache/roles.service';
import PooledFundingMonitorComponent from './pooled-funding-monitor.component';
import { PfmQueue, PfmResultRow, PfmScope, PfmSummary } from './pfm.interfaces';

const ok = <T>(data: T) => ({ successfulRequest: true, data });

const summary = (scope: PfmScope, isPi = true): PfmSummary => ({
  scope,
  is_pi_of_any: isPi,
  kpis: { projects: 1, projects_total: 1, monitored: 1, need_attention: 0, synced: 0, in_prms_scope: 0 },
  // Distinct per scope so a leak between scopes shows in the DOM: Results created = in_prms + not_synced.
  pipeline:
    scope === 'mine'
      ? { total: 4, in_scope: 4, not_synced: 3, in_prms: 1, out_of_scope: 0, stages: [] }
      : { total: 200, in_scope: 200, not_synced: 123, in_prms: 77, out_of_scope: 0, stages: [] },
  sp_coverage: [],
  monthly: [],
  synced_this_year: 0
});

const queue: PfmQueue = {
  filter_options: { projects: [], science_programs: [], types: [] },
  chip_counts: { all: 0, attention: 0, mapping: 0, ready: 0, prms_rejected: 0, synced: 0 },
  groups: [],
  totals: { results: 0, projects: 0, monitored_total: 0 }
};

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

describe('PooledFundingMonitorComponent', () => {
  let fixture: ComponentFixture<PooledFundingMonitorComponent>;
  let el: HTMLElement;
  let api: { GET_PfmSummary: jest.Mock; GET_PfmQueue: jest.Mock; GET_PfmProjectResults?: jest.Mock };
  let routerEvents: Subject<unknown>;
  const q = (id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  /** The Overview's "Results created in STAR" total (not yet sent + sent): same summary data the KPI cards used to show. */
  const resultsTotal = () => q('pfm-overview-card-results')?.querySelector('[data-testid="pfm-overview-total"]')?.textContent?.trim();
  const flush = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  /** `contributorPi`: a Contributor-only user who reaches the page as PI / delegate of a project. */
  async function create(opts: { admin?: boolean; contributorPi?: boolean; params?: Record<string, string> } = {}): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [PooledFundingMonitorComponent],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: api },
        {
          provide: RolesService,
          useValue: { isAdmin: signal(!!opts.admin), canAccessPooledFundingMonitor: signal(!opts.contributorPi) }
        },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(opts.params ?? {}) } } }
      ]
    }).compileComponents();
    const router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);
    routerEvents = router.events as unknown as Subject<unknown>;
    fixture = TestBed.createComponent(PooledFundingMonitorComponent);
    el = fixture.nativeElement;
  }

  beforeEach(() => {
    sessionStorage.clear();
    api = { GET_PfmSummary: jest.fn(), GET_PfmQueue: jest.fn().mockResolvedValue(ok(queue)) };
  });

  it('no KPI cards; the panel shows a skeleton while loading, then the Overview (load -> data, KZ-015)', async () => {
    const pending = deferred<ReturnType<typeof ok<PfmSummary>>>();
    api.GET_PfmSummary.mockReturnValue(pending.promise);
    await create();
    fixture.detectChanges();

    expect(q('pfm-kpi-skeleton')).toBeNull();
    expect(q('pfm-kpi-cards')).toBeNull();
    expect(q('pfm-coverage-skeleton')).not.toBeNull();
    expect(q('pfm-overview-tab')).toBeNull();
    // toggle and tabs stay usable while loading (R-PFM-016)
    expect(q('pfm-scope-all')?.hasAttribute('disabled')).toBe(false);
    expect(q('pfm-tab-stats')?.hasAttribute('disabled')).toBe(false);

    pending.resolve(ok(summary('mine')));
    await flush();

    expect(q('pfm-coverage-skeleton')).toBeNull();
    expect(q('pfm-kpi-cards')).toBeNull();
    expect(q('pfm-overview-tab')).not.toBeNull();
    expect(resultsTotal()).toBe('4');
  });

  it('defaults to the PI scope and swaps to portfolio numbers when toggled', async () => {
    api.GET_PfmSummary.mockImplementation((scope: PfmScope) => Promise.resolve(ok(summary(scope))));
    await create();
    fixture.detectChanges();
    await flush();

    expect(q('pfm-scope-mine')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('pfm-scope-all')?.getAttribute('aria-pressed')).toBe('false');
    expect(q('pfm-scope-mine')?.textContent?.trim()).toBe('Only my results as PI/delegate');
    expect(q('pfm-scope-all')?.textContent?.trim()).toBe('Whole portfolio');
    expect(resultsTotal()).toBe('4');

    q('pfm-scope-all')?.click();
    await flush();
    await flush();

    expect(q('pfm-scope-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('pfm-scope-mine')?.getAttribute('aria-pressed')).toBe('false');
    expect(resultsTotal()).toBe('200');
  });

  describe('admin default scope (HITL 20)', () => {
    const order = () => Array.from(el.querySelectorAll('[data-testid^="pfm-scope-"]')).map(b => b.getAttribute('data-testid'));

    beforeEach(() => api.GET_PfmSummary.mockImplementation((scope: PfmScope) => Promise.resolve(ok(summary(scope)))));

    it('admin without ?scope=: opens on the whole portfolio, and Whole portfolio is the first toggle button', async () => {
      await create({ admin: true });
      fixture.detectChanges();
      await flush();
      expect(order()).toEqual(['pfm-scope-all', 'pfm-scope-mine']);
      expect(q('pfm-scope-all')?.getAttribute('aria-pressed')).toBe('true');
      expect(api.GET_PfmSummary).toHaveBeenCalledWith('all');
    });

    it('non-admin: opens on mine and the order is unchanged', async () => {
      await create({ admin: false });
      fixture.detectChanges();
      await flush();
      expect(order()).toEqual(['pfm-scope-mine', 'pfm-scope-all']);
      expect(q('pfm-scope-mine')?.getAttribute('aria-pressed')).toBe('true');
    });

    it('admin with an explicit ?scope=mine stays on mine', async () => {
      await create({ admin: true, params: { scope: 'mine' } });
      fixture.detectChanges();
      await flush();
      expect(q('pfm-scope-mine')?.getAttribute('aria-pressed')).toBe('true');
      expect(api.GET_PfmSummary).toHaveBeenCalledWith('mine');
    });
  });

  it('PI with no projects: shows the empty state, no panel, and switches to portfolio on click', async () => {
    api.GET_PfmSummary.mockImplementation((scope: PfmScope) => Promise.resolve(ok(summary(scope, scope === 'all'))));
    await create();
    fixture.detectChanges();
    await flush();

    expect(q('pfm-pi-empty')?.textContent).toContain('You are not PI or delegate of any project contributing to the CGIAR Portfolio.');
    expect(q('pfm-pi-empty-switch')?.textContent?.trim()).toBe('View whole portfolio');
    // HITL 20: the notice sits in the content area below the white band, not in the header card
    expect(q('pfm-band')?.contains(q('pfm-pi-empty'))).toBe(false);
    expect(q('pfm-panel-coverage')).toBeNull();
    expect(q('pfm-overview-tab')).toBeNull();
    expect(el.querySelector('[aria-label="Monitor sections"]')).toBeNull();

    q('pfm-pi-empty-switch')?.click();
    await flush();
    await flush();

    expect(q('pfm-pi-empty')).toBeNull();
    expect(q('pfm-scope-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(resultsTotal()).toBe('200');
  });

  describe('Contributor who is PI / delegate of a project (no other role)', () => {
    beforeEach(() => api.GET_PfmSummary.mockImplementation((scope: PfmScope) => Promise.resolve(ok(summary(scope)))));

    // Owner 2026-10-21 (DD-PFM-29): a PI / delegate only gets their own results, never the whole portfolio.
    it('offers only Only my results as PI/delegate, and opens on mine', async () => {
      await create({ contributorPi: true });
      fixture.detectChanges();
      await flush();
      const order = Array.from(el.querySelectorAll('[data-testid^="pfm-scope-"]')).map(b => b.getAttribute('data-testid'));
      expect(order).toEqual(['pfm-scope-mine']);
      expect(q('pfm-scope-all')).toBeNull();
      expect(api.GET_PfmSummary).toHaveBeenCalledWith('mine');
      expect(api.GET_PfmSummary).not.toHaveBeenCalledWith('all');
    });

    it('ignores ?scope=all in the URL and opens on mine', async () => {
      await create({ contributorPi: true, params: { scope: 'all' } });
      fixture.detectChanges();
      await flush();
      expect(api.GET_PfmSummary).toHaveBeenCalledWith('mine');
      expect(api.GET_PfmSummary).not.toHaveBeenCalledWith('all');
    });

    // The m.lundy case: PI of many projects, none of them contributing.
    it('empty PI scope while leading non-contributing projects says so, not "you are not PI", and offers no portfolio', async () => {
      api.GET_PfmSummary.mockImplementation((scope: PfmScope) =>
        Promise.resolve(ok({ ...summary(scope, false), manages_any_project: true }))
      );
      await create({ contributorPi: true });
      fixture.detectChanges();
      await flush();
      const notice = q('pfm-pi-empty')?.textContent ?? '';
      expect(notice).toContain('None of your projects contributes to the CGIAR Portfolio');
      expect(notice).not.toContain('You are not PI');
      expect(q('pfm-pi-empty-switch')).toBeNull();
    });
  });

  it('a failed summary shows an inline error with Retry on whichever tab is open (R-PFM-016)', async () => {
    // Reject on a later tick, as a real HTTP failure does: an already-rejected mock promise is flagged
    // "uncaught" by zone.js before the store's await handles it, and the error then lands in a later test.
    api.GET_PfmSummary.mockImplementationOnce(() => new Promise((_, reject) => setTimeout(() => reject(new Error('boom'))))).mockResolvedValue(
      ok(summary('mine'))
    );
    await create();
    fixture.detectChanges();
    await flush();
    await new Promise(r => setTimeout(r));
    await flush();

    expect(q('pfm-summary-error')).toBeNull(); // the KPI band is gone; the panel owns the error
    expect(q('pfm-coverage-error')?.textContent).toContain('Overview could not be loaded.');
    expect(q('pfm-coverage-skeleton')).toBeNull();

    q('pfm-tab-stats')?.click();
    await flush();
    expect(q('pfm-coverage-error')?.textContent).toContain('Stats could not be loaded.');
    q('pfm-tab-coverage')?.click();
    await flush();

    (q('pfm-coverage-error')?.querySelector('button') as HTMLButtonElement).click();
    await flush();
    await flush();
    expect(q('pfm-coverage-error')).toBeNull();
    expect(api.GET_PfmSummary).toHaveBeenCalledTimes(2);
    expect(resultsTotal()).toBe('4');
  });

  describe('tabs', () => {
    beforeEach(async () => {
      api.GET_PfmSummary.mockResolvedValue(ok(summary('mine')));
      await create();
      fixture.detectChanges();
      await flush();
    });

    const pageTabs = () => Array.from(el.querySelectorAll('[aria-label="Monitor sections"] [role="tab"]'));

    it('renders exactly two tabs, Overview and Stats, in a tablist with aria-selected', () => {
      expect(el.querySelectorAll('[aria-label="Monitor sections"]')).toHaveLength(1);
      const tabs = pageTabs();
      expect(tabs.map(t => t.textContent?.trim())).toEqual(['Overview', 'Stats']);
      expect(tabs.map(t => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
      expect(tabs.map(t => t.getAttribute('tabindex'))).toEqual(['0', '-1']);
      // aria-controls only on the selected tab: the inactive panel is not in the DOM
      expect(tabs.map(t => t.getAttribute('aria-controls'))).toEqual(['pfm-panel-coverage', null]);
      expect(q('pfm-tab-queue')).toBeNull();
    });

    it('opens on the Overview and its panel is the only one', () => {
      expect(q('pfm-panel-coverage')?.getAttribute('aria-labelledby')).toBe('pfm-tab-coverage');
      expect(q('pfm-panel-coverage')?.querySelector('[data-testid="pfm-overview-tab"]')).not.toBeNull();
      expect(q('pfm-panel-stats')).toBeNull();
    });

    it('the Stats tab shows the charts in its own panel', async () => {
      fixture.componentInstance.selectTab('stats');
      await flush();
      expect(q('pfm-tab-stats')?.getAttribute('aria-selected')).toBe('true');
      expect(q('pfm-panel-stats')?.getAttribute('aria-labelledby')).toBe('pfm-tab-stats');
      expect(q('pfm-panel-stats')?.querySelector('[data-testid="pfm-stats-tab"]')).not.toBeNull();
      expect(q('pfm-panel-coverage')).toBeNull();
      expect(q('pfm-overview-tab')).toBeNull();
    });

    it('a click on a tab selects it', async () => {
      q('pfm-tab-stats')?.click();
      await flush();
      expect(q('pfm-tab-stats')?.getAttribute('aria-selected')).toBe('true');
      q('pfm-tab-coverage')?.click();
      await flush();
      expect(q('pfm-tab-coverage')?.getAttribute('aria-selected')).toBe('true');
    });

    it('ArrowRight / ArrowLeft / End / Home move selection and focus across the two tabs, wrapping', async () => {
      const press = async (id: string, key: string) => {
        q(id)?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await flush();
      };
      await press('pfm-tab-coverage', 'ArrowRight');
      expect(q('pfm-tab-stats')?.getAttribute('aria-selected')).toBe('true');
      expect(document.activeElement).toBe(q('pfm-tab-stats') ?? undefined);

      await press('pfm-tab-stats', 'ArrowRight'); // wraps
      expect(q('pfm-tab-coverage')?.getAttribute('aria-selected')).toBe('true');

      await press('pfm-tab-coverage', 'ArrowLeft'); // wraps back
      expect(q('pfm-tab-stats')?.getAttribute('aria-selected')).toBe('true');

      await press('pfm-tab-stats', 'ArrowLeft');
      expect(q('pfm-tab-coverage')?.getAttribute('aria-selected')).toBe('true');

      await press('pfm-tab-coverage', 'End');
      expect(q('pfm-tab-stats')?.getAttribute('aria-selected')).toBe('true');
      await press('pfm-tab-stats', 'Home');
      expect(q('pfm-tab-coverage')?.getAttribute('aria-selected')).toBe('true');
    });

    it('ignores other keys', async () => {
      const ev = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
      q('pfm-tab-coverage')?.dispatchEvent(ev);
      await flush();
      expect(ev.defaultPrevented).toBe(false);
      expect(q('pfm-tab-coverage')?.getAttribute('aria-selected')).toBe('true');
    });
  });

  it('contains no Sync control and no "PRMS sync" label (R-PFM-014)', async () => {
    api.GET_PfmSummary.mockResolvedValue(ok(summary('mine')));
    await create();
    fixture.detectChanges();
    await flush();

    // Folder tabs only name a list ("Synced … rejected in CGIAR (PRMS) QA"); what may not exist is a button that syncs.
    // Likewise a donut legend row only opens the list it names ("Finalized and synced with PRMS").
    const buttons = Array.from(el.querySelectorAll('button:not([role="tab"]):not([data-testid^="pfm-overview-item-"])')).map(b => b.textContent ?? '');
    expect(buttons.some(t => /sync/i.test(t))).toBe(false);
    expect(el.textContent).not.toMatch(/Sync now/i);
    expect(el.textContent).not.toMatch(/PRMS sync:/i);
    expect(el.querySelectorAll('[aria-label="Monitor sections"] [role="tab"]')).toHaveLength(2);
  });

  // Owner 2026-10-22: back from a result (breadcrumb or browser Back) = the same place in the Overview.
  describe('return from a result', () => {
    const notSentQueue: PfmQueue = {
      ...queue,
      groups: [
        {
          code: 'P100',
          name: 'Alpha',
          lead_pi: null,
          donor: null,
          result_count: 1,
          attention: 0,
          counts: { approved: 0, pending: 0, rejected: 0, out_of_scope: 0, not_sent: 1 }
        }
      ]
    };
    const resultRow = {
      result_code: 'STAR-629',
      platform_code: 'STAR',
      official_code: 629,
      star_status_id: 1,
      snapshot_years: [],
      title: 'Maize yields',
      type: 'Innovation'
    } as unknown as PfmResultRow;

    beforeEach(() => {
      api.GET_PfmSummary.mockImplementation((scope: PfmScope) => Promise.resolve(ok(summary(scope))));
      api.GET_PfmQueue.mockResolvedValue(ok(notSentQueue));
      api.GET_PfmProjectResults = jest.fn().mockResolvedValue(ok([resultRow]));
    });

    // jsdom has no scrollIntoView and no CSS.escape; a restored row triggers the scroll-back timer in any test of this block.
    const realScroll = Element.prototype.scrollIntoView;
    const realEscape = (globalThis as { CSS?: { escape?: (v: string) => string } }).CSS?.escape;
    beforeEach(() => {
      Element.prototype.scrollIntoView = jest.fn();
      ((globalThis as { CSS?: object }).CSS ??= {}) as { escape?: (v: string) => string };
      (globalThis as unknown as { CSS: { escape: (v: string) => string } }).CSS.escape = (v: string) => v;
    });
    afterEach(async () => {
      await new Promise(r => setTimeout(r));
      Element.prototype.scrollIntoView = realScroll;
      (globalThis as { CSS: { escape?: (v: string) => string } }).CSS.escape = realEscape;
    });

    it('leaving for a result opened from the monitor saves the folder, the open projects and their views', async () => {
      await create();
      fixture.detectChanges();
      await flush();
      const store = fixture.componentInstance.store;
      store.setAttentionTab('notsent');
      store.toggleGroup('P100');
      store.setGroupView('P100', { first: 10, rows: 10, search: 'seed', sortField: 'updated_sort', sortOrder: -1 });
      routerEvents.next(new NavigationStart(1, '/result/STAR-629/general-information?from=pfm-monitor'));
      const saved = JSON.parse(sessionStorage.getItem('pfm-monitor-return-state') ?? 'null');
      expect(saved).toEqual(
        expect.objectContaining({
          tab: 'coverage',
          attentionTab: 'notsent',
          openGroups: ['P100'],
          resultCode: 'STAR-629',
          groupViews: { P100: { first: 10, rows: 10, search: 'seed', sortField: 'updated_sort', sortOrder: -1 } }
        })
      );
    });

    it('coming back restores the folder, the open project and its rows, once', async () => {
      savePfmReturnState({
        scope: 'mine',
        tab: 'coverage',
        filters: { project: null, sp: null, type: null },
        chip: null,
        attentionTab: 'notsent',
        openGroups: ['P100'],
        groupViews: { P100: { first: 10, rows: 10, search: 'seed', sortField: 'updated_sort', sortOrder: -1 } },
        resultCode: 'STAR-629'
      });
      await create();
      fixture.detectChanges();
      expect(fixture.componentInstance.store.focusResult()).toBe('STAR-629'); // pending until its row is on screen
      await flush();
      await flush();
      const back = fixture.componentInstance.store;
      expect(back.tab()).toBe('coverage');
      expect(back.attentionTab()).toBe('notsent');
      expect([...back.openGroups()]).toEqual(['P100']);
      expect(back.groupViews()['P100']).toEqual({ first: 10, rows: 10, search: 'seed', sortField: 'updated_sort', sortOrder: -1 });
      expect(api.GET_PfmQueue).toHaveBeenCalledWith(expect.objectContaining({ chip: 'need_attention' }));
      expect(api.GET_PfmProjectResults).toHaveBeenCalledWith('P100', expect.objectContaining({ scope: 'mine' }));
      // the Overview shows the restored folder with the project open and its row on screen
      expect(q('pfm-folder-notsent')?.getAttribute('aria-selected')).toBe('true');
      expect(q('pfm-notsent-toggle-P100')?.getAttribute('aria-expanded')).toBe('true');
      expect(el.querySelector('[data-result-code="STAR-629"]')).not.toBeNull();
      // read once: nothing is left for the next visit
      expect(sessionStorage.getItem('pfm-monitor-return-state')).toBeNull();
    });

    describe('scrolling back to the result', () => {
      const originalScroll = Element.prototype.scrollIntoView;
      const originalEscape = (globalThis as { CSS?: { escape?: (v: string) => string } }).CSS?.escape;
      let scrollIntoView: jest.Mock;

      beforeEach(() => {
        scrollIntoView = jest.fn();
        Element.prototype.scrollIntoView = scrollIntoView;
        const css = ((globalThis as { CSS?: object }).CSS ??= {}) as { escape?: (v: string) => string };
        css.escape = (v: string) => v;
      });

      afterEach(() => {
        Element.prototype.scrollIntoView = originalScroll;
        (globalThis as { CSS: { escape?: (v: string) => string } }).CSS.escape = originalEscape;
      });

      it('brings the row into view and clears the pending focus once the row is on screen', async () => {
        await create();
        fixture.detectChanges();
        await flush();
        const row = document.createElement('div');
        row.setAttribute('data-result-code', 'STAR-629');
        el.appendChild(row);

        fixture.componentInstance.store.focusResult.set('STAR-629');
        fixture.detectChanges();
        await new Promise(r => setTimeout(r));

        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
        expect(scrollIntoView.mock.contexts[0]).toBe(row);
        expect(fixture.componentInstance.store.focusResult()).toBeNull();
      });

      it('after a return, scrolls to the real Overview row once its project rows have loaded', async () => {
        savePfmReturnState({
          scope: 'mine',
          tab: 'coverage',
          filters: { project: null, sp: null, type: null },
          chip: null,
          attentionTab: 'notsent',
          openGroups: ['P100'],
          groupViews: {},
          resultCode: 'STAR-629'
        });
        await create();
        fixture.detectChanges();
        await flush();
        await flush();
        await new Promise(r => setTimeout(r));

        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
        expect((scrollIntoView.mock.contexts[0] as HTMLElement).getAttribute('data-result-code')).toBe('STAR-629');
        expect(fixture.componentInstance.store.focusResult()).toBeNull();
      });

      it('waits (keeps the pending focus) while the row is not rendered yet', async () => {
        await create();
        fixture.detectChanges();
        await flush();

        fixture.componentInstance.store.focusResult.set('STAR-404');
        fixture.detectChanges();
        await new Promise(r => setTimeout(r));

        expect(scrollIntoView).not.toHaveBeenCalled();
        expect(fixture.componentInstance.store.focusResult()).toBe('STAR-404');
      });
    });

    it('a navigation that is not to a result from the monitor saves nothing', async () => {
      await create();
      fixture.detectChanges();
      await flush();
      routerEvents.next(new NavigationStart(1, '/results-center'));
      routerEvents.next(new NavigationStart(2, '/result/STAR-1/general-information?from=results-center'));
      expect(sessionStorage.getItem('pfm-monitor-return-state')).toBeNull();
    });
  });
});
