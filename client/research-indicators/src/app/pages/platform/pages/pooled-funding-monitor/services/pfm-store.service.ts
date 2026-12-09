// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-07
//
// Page-scoped store of the CGIAR Portfolio Contribution Monitor (provide it in the page component, NOT
// `providedIn: 'root'`: it rewrites ?scope=&tab= and must not touch other routes).
// GET only (R-PFM-014). Every section loads and fails on its own (R-PFM-016).

import { Injectable, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '@services/api.service';
import { rememberPfmScope } from '@shared/utils/pfm-last-scope.util';
import {
  PFM_ATTENTION_TABS,
  PFM_SCOPES,
  PFM_VISIBLE_TABS,
  isPfmTabVisible,
  PfmAttentionTab,
  PfmChip,
  PfmFilters,
  PfmProjectsFilter,
  PfmQueue,
  PfmQueueQuery,
  PfmResultRow,
  PfmScope,
  PfmSectionState,
  PfmSentFilter,
  PfmSummary,
  PfmSyncedResultRow,
  PfmSyncedResultsPage,
  PfmSyncedResultsQuery,
  PfmTab
} from '../pfm.interfaces';
import { PfmGroupView, savePfmReturnState, takePfmReturnState } from '../pfm-return-state';

/** Typing in the sent-results search waits this long before it asks the server. */
const SENT_SEARCH_DEBOUNCE_MS = 300;
/** Rows-per-page choices of the sent-results table (the Results Center's). */
export const PFM_SENT_PAGE_SIZES = [5, 10, 25, 50];

const EMPTY_FILTERS: PfmFilters = { project: null, sp: null, type: null, synced_month: null };

/**
 * The Overview's "Results not yet sent to CGIAR" folder lists the queue on this quick view: in PRMS
 * scope and not in PRMS yet, the same results the "Not yet sent" number (pipeline.not_synced) counts.
 */
export const PFM_NOT_SENT_CHIP: PfmChip = 'need_attention';

/** Page size used to fetch every rejected result (the server maximum). */
export const PFM_REJECTED_FETCH_SIZE = 100;

/** Rows per page the Overview folders offer. */
export const PFM_ATTENTION_PAGE_SIZES = [5, 10, 25, 50] as const;

@Injectable()
export class PfmStoreService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly scope = signal<PfmScope>('mine');
  readonly tab = signal<PfmTab>(PFM_VISIBLE_TABS[0]);
  readonly filters = signal<PfmFilters>({ ...EMPTY_FILTERS });
  /** Active quick-view chip: the Overview's not-sent folder always lists PFM_NOT_SENT_CHIP. */
  readonly chip = signal<PfmChip | null>(PFM_NOT_SENT_CHIP);
  /** Portfolio coverage: selected journey stage (0-based) and the stage 1 projects filter, kept across tabs. */
  readonly coverageStage = signal(0);
  readonly coverageProjectsFilter = signal<PfmProjectsFilter>('without');

  readonly summary = signal<PfmSummary | null>(null);
  readonly queue = signal<PfmQueue | null>(null);
  /** Lazily fetched rows per project code; valid for the current (scope, filters, chip) key only. */
  readonly groupRows = signal<Record<string, PfmResultRow[]>>({});
  readonly openGroups = signal<ReadonlySet<string>>(new Set());

  readonly summaryState = signal<PfmSectionState>({ loading: false, error: false });
  readonly queueState = signal<PfmSectionState>({ loading: false, error: false });
  /** Per-group row loading / error, keyed by project code. */
  readonly groupState = signal<Record<string, PfmSectionState>>({});
  /** Per-group table view (page, rows per page, search, sort), kept so a return from a result restores it. */
  readonly groupViews = signal<Record<string, PfmGroupView>>({});
  /** After a return from a result: the result to scroll back to, once its row is on screen. */
  readonly focusResult = signal<string | null>(null);

  // ─── Overview tab: "What requires your attention" folders ───
  readonly attentionTab = signal<PfmAttentionTab>('nores');
  /** Search text and page per folder; each folder keeps its own. */
  readonly attentionSearch = signal<Record<PfmAttentionTab, string>>({ nores: '', notsent: '', rej: '' });
  readonly attentionPage = signal<Record<PfmAttentionTab, number>>({ nores: 1, notsent: 1, rej: 1 });
  readonly attentionSize = signal<number>(10);
  /**
   * "Rejected in PRMS QA": EVERY synced result with status=rejected (fetched page by page), grouped
   * by project on screen; search and pages are client side. null until the folder is first opened.
   */
  readonly rejected = signal<PfmSyncedResultRow[] | null>(null);
  readonly rejectedState = signal<PfmSectionState>({ loading: false, error: false });
  /** Rejected folder: projects expanded (separate from the not-sent folder's open groups). */
  readonly rejectedOpen = signal<ReadonlySet<string>>(new Set());

  // ─── Stats tab: "Results sent to CGIAR" list (loads only while it is open) ───
  readonly sentOpen = signal(false);
  /** The chart row the list is filtered by; picking it again clears it. */
  readonly sentFilter = signal<PfmSentFilter | null>(null);
  readonly sentSearch = signal('');
  readonly sentPage = signal(1);
  /** Rows per page of the sent-results table: the Results Center choices. */
  readonly sentSize = signal(10);
  /** Last page loaded; null until the list has been opened with the current scope. */
  readonly sent = signal<PfmSyncedResultsPage | null>(null);
  readonly sentState = signal<PfmSectionState>({ loading: false, error: false });

  /**
   * The N of "Show list (N)": the number the chart row showed while a filter is picked, the PRMS total
   * otherwise, and the list's own total once it is loaded, so the button never disagrees with the list.
   */
  readonly sentTotal = computed<number | null>(() => {
    const loaded = this.sent();
    if (loaded && !this.sentState().loading && !this.sentState().error) return loaded.total;
    const filter = this.sentFilter();
    if (filter) return filter.count;
    const stages = this.summary()?.pipeline.stages;
    if (!stages) return null;
    return stages.filter(x => ['approved', 'pending_review', 'rejected'].includes(x.key)).reduce((a, x) => a + x.value, 0);
  });

  readonly sentQuery = computed<PfmSyncedResultsQuery>(() => {
    const f = this.sentFilter();
    return {
      scope: this.scope(),
      sp: f?.kind === 'sp' ? f.value : null,
      type: f?.kind === 'type' ? f.value : null,
      status: f?.kind === 'status' ? f.value : null,
      search: this.sentSearch().trim() || null,
      page: this.sentPage(),
      limit: this.sentSize()
    };
  });

  readonly query = computed<PfmQueueQuery>(() => ({ scope: this.scope(), ...this.filters(), chip: this.chip() }));

  // Stale-response guards: a slower old request must not overwrite a newer one.
  private summarySeq = 0;
  private queueSeq = 0;
  private sentSeq = 0;
  private sentTimer: ReturnType<typeof setTimeout> | null = null;
  private rejectedSeq = 0;
  private rowsSeq = 0;
  private readonly rowsInFlight = new Set<string>();

  /**
   * Reads ?scope=&tab= once (unknown values fall back to defaults) and loads both sections.
   * `defaultScope` is the scope used when the URL carries no valid ?scope= (admins pass 'all', HITL 20).
   * `allowedScopes` narrows what ?scope= may select (a Contributor PI only gets 'mine').
   */
  init(opts: { defaultScope?: PfmScope; allowedScopes?: readonly PfmScope[] } = {}): void {
    const params = this.route.snapshot.queryParamMap;
    const scope = params.get('scope');
    const tab = params.get('tab');
    const allowed: readonly string[] = opts.allowedScopes ?? PFM_SCOPES;
    if (allowed.includes(scope ?? '')) this.scope.set(scope as PfmScope);
    else if (opts.defaultScope) this.scope.set(opts.defaultScope);
    if (isPfmTabVisible(tab)) this.tab.set(tab);
    const back = takePfmReturnState();
    if (back) {
      // Coming back from a result opened in the queue: the same view, projects, pages and sort.
      if (allowed.includes(back.scope)) this.scope.set(back.scope);
      if (isPfmTabVisible(back.tab)) this.tab.set(back.tab);
      if (back.attentionTab && (PFM_ATTENTION_TABS as readonly string[]).includes(back.attentionTab)) this.attentionTab.set(back.attentionTab);
      this.groupViews.set(back.groupViews ?? {});
      this.openGroups.set(new Set(back.openGroups ?? []));
      this.focusResult.set(back.resultCode);
      // Any stage index; the journey card clamps it to the stages it has.
      if (Number.isInteger(back.coverageStage) && back.coverageStage! >= 0) this.coverageStage.set(back.coverageStage!);
      if (back.projectsFilter && ['all', 'with', 'without'].includes(back.projectsFilter)) this.coverageProjectsFilter.set(back.projectsFilter);
      this.syncUrl();
    }
    rememberPfmScope(this.scope());
    void this.loadSummary();
    void this.loadQueue();
    if (this.attentionTab() === 'rej') void this.loadRejected();
    for (const code of this.openGroups()) void this.loadGroupRows(code);
  }

  /** Called when the user leaves for a result from the queue (see the page component). */
  saveReturnState(resultCode: string | null): void {
    savePfmReturnState({
      scope: this.scope(),
      tab: this.tab(),
      filters: this.filters(),
      chip: this.chip(),
      openGroups: [...this.openGroups()],
      groupViews: this.groupViews(),
      coverageStage: this.coverageStage(),
      projectsFilter: this.coverageProjectsFilter(),
      attentionTab: this.attentionTab(),
      resultCode
    });
  }

  setGroupView(code: string, view: PfmGroupView): void {
    this.groupViews.update(m => ({ ...m, [code]: view }));
  }

  setScope(scope: PfmScope): void {
    rememberPfmScope(scope);
    if (scope === this.scope()) return;
    this.scope.set(scope);
    this.syncUrl();
    this.resetGroups();
    // A program / type picked in the old scope may not exist in the new one, and its count is stale.
    this.sentFilter.set(null);
    this.sentPage.set(1);
    this.reloadSent();
    this.attentionPage.set({ nores: 1, notsent: 1, rej: 1 });
    this.reloadRejected();
    void this.loadSummary();
    void this.loadQueue();
  }

  // ─── Overview ───

  /** The rejected list is fetched when its folder opens (its count comes from the summary), never before. */
  setAttentionTab(tab: PfmAttentionTab): void {
    this.attentionTab.set(tab);
    if (tab === 'rej' && !this.rejected() && !this.rejectedState().loading) void this.loadRejected();
  }

  toggleRejectedGroup(code: string): void {
    const open = new Set(this.rejectedOpen());
    if (open.has(code)) open.delete(code);
    else open.add(code);
    this.rejectedOpen.set(open);
  }

  /** Each folder searches on its own (client side); a new search starts on page 1. */
  setAttentionSearch(tab: PfmAttentionTab, text: string): void {
    this.attentionSearch.update(m => ({ ...m, [tab]: text }));
    this.attentionPage.update(m => ({ ...m, [tab]: 1 }));
  }

  setAttentionPage(tab: PfmAttentionTab, page: number): void {
    if (!Number.isInteger(page) || page < 1 || page === this.attentionPage()[tab]) return;
    this.attentionPage.update(m => ({ ...m, [tab]: page }));
  }

  /** Rows per page is shared by the three folders; every folder goes back to page 1. */
  setAttentionSize(size: number): void {
    if (!(PFM_ATTENTION_PAGE_SIZES as readonly number[]).includes(size) || size === this.attentionSize()) return;
    this.attentionSize.set(size);
    this.attentionPage.set({ nores: 1, notsent: 1, rej: 1 });
  }

  retryRejected(): Promise<void> {
    return this.loadRejected();
  }

  /**
   * An Overview number that lives in the Stats tab ("Sent to CGIAR", "Approved", "Pending QA review"):
   * open Stats with the "Results sent to CGIAR" list open on exactly that filter (none = every result in PRMS).
   */
  openSentList(filter: PfmSentFilter | null): void {
    this.cancelSentSearch();
    this.sentSearch.set('');
    this.sentFilter.set(filter);
    this.sentPage.set(1);
    this.sentOpen.set(true);
    this.setTab('stats');
    void this.loadSent();
  }

  /** Every rejected result of the scope: pages of the server maximum until the total is reached. */
  async loadRejected(): Promise<void> {
    const seq = ++this.rejectedSeq;
    this.rejectedState.set({ loading: true, error: false });
    try {
      const all: PfmSyncedResultRow[] = [];
      for (let page = 1; ; page++) {
        const res = await this.api.GET_PfmSyncedResults({ scope: this.scope(), status: 'rejected', page, limit: PFM_REJECTED_FETCH_SIZE });
        if (seq !== this.rejectedSeq) return;
        if (res?.successfulRequest === false || !res?.data) throw new Error('rejected');
        all.push(...res.data.items);
        if (!res.data.items.length || all.length >= res.data.total) break;
      }
      this.rejected.set(all);
      this.rejectedState.set({ loading: false, error: false });
    } catch {
      if (seq !== this.rejectedSeq) return;
      this.rejectedState.set({ loading: false, error: true });
    }
  }

  /** The key changed: refetch if the rejected folder is open, otherwise forget the page so it loads fresh on open. */
  private reloadRejected(): void {
    this.rejectedOpen.set(new Set());
    if (this.attentionTab() === 'rej') {
      void this.loadRejected();
      return;
    }
    this.rejectedSeq++;
    this.rejected.set(null);
    this.rejectedState.set({ loading: false, error: false });
  }

  /** Show / hide the sent-results list; it is fetched on open, never while hidden. */
  toggleSentList(): void {
    if (this.sentOpen()) {
      this.sentOpen.set(false);
      this.cancelSentSearch();
      // An answer still in flight belongs to a list nobody is looking at.
      this.sentSeq++;
      this.sentState.set({ loading: false, error: false });
      return;
    }
    this.sentOpen.set(true);
    void this.loadSent();
  }

  /** A chart row: the same row again clears the filter; any other sets it, opens the list on page 1. */
  pickSentFilter(f: PfmSentFilter): void {
    const cur = this.sentFilter();
    if (cur && cur.kind === f.kind && cur.value === f.value) {
      this.clearSentFilter();
      return;
    }
    this.sentFilter.set(f);
    this.sentPage.set(1);
    this.sentOpen.set(true);
    this.cancelSentSearch();
    void this.loadSent();
  }

  clearSentFilter(): void {
    if (!this.sentFilter()) return;
    this.sentFilter.set(null);
    this.sentPage.set(1);
    this.cancelSentSearch();
    this.reloadSent();
  }

  /** Back to page 1 straight away; the request waits for the typing to pause. */
  setSentSearch(text: string): void {
    this.sentSearch.set(text);
    this.sentPage.set(1);
    this.cancelSentSearch();
    if (!this.sentOpen()) return;
    this.sentTimer = setTimeout(() => {
      this.sentTimer = null;
      void this.loadSent();
    }, SENT_SEARCH_DEBOUNCE_MS);
  }

  setSentPage(page: number): void {
    if (!Number.isInteger(page) || page < 1 || page === this.sentPage()) return;
    this.sentPage.set(page);
    if (this.sentOpen()) void this.loadSent();
  }

  /** The table paginator: a new page size goes back to page 1; anything unchanged does nothing. */
  setSentPaging(page: number, size: number): void {
    if (!PFM_SENT_PAGE_SIZES.includes(size)) return;
    if (size !== this.sentSize()) {
      this.sentSize.set(size);
      this.sentPage.set(1);
      if (this.sentOpen()) void this.loadSent();
      return;
    }
    this.setSentPage(page);
  }

  retrySent(): Promise<void> {
    return this.loadSent();
  }

  setTab(tab: PfmTab): void {
    if (tab === this.tab() || !isPfmTabVisible(tab)) return;
    this.tab.set(tab);
    this.syncUrl();
  }

  /**
   * Changing a filter keeps the quick view and narrows it (DD-PFM-46): filters and
   * the quick view combine with AND, so picking them in either order lists the same
   * results. Only the cached group rows are dropped.
   */
  setFilter<K extends keyof PfmFilters>(key: K, value: PfmFilters[K]): void {
    this.filters.update(f => ({ ...f, [key]: value }));
    this.resetGroups();
    void this.loadQueue();
  }

  /** Remove the Sync activity month and keep everything else, the quick view included. */
  clearSyncedMonth(): void {
    this.filters.update(f => ({ ...f, synced_month: null }));
    this.resetGroups();
    void this.loadQueue();
  }

  resetFilters(): void {
    this.filters.set({ ...EMPTY_FILTERS });
    this.chip.set(null);
    this.resetGroups();
    void this.loadQueue();
  }

  setChip(chip: PfmChip | null): void {
    this.chip.set(chip);
    this.resetGroups();
    void this.loadQueue();
  }

  /** Expands / collapses a group; rows are fetched on first expand per key (R-PFM-011). */
  toggleGroup(code: string): void {
    const open = new Set(this.openGroups());
    if (open.has(code)) {
      open.delete(code);
      this.openGroups.set(open);
      return;
    }
    open.add(code);
    this.openGroups.set(open);
    void this.loadGroupRows(code);
  }

  retrySummary(): Promise<void> {
    return this.loadSummary();
  }

  retryQueue(): Promise<void> {
    return this.loadQueue();
  }

  retryGroup(code: string): Promise<void> {
    return this.loadGroupRows(code);
  }

  async loadSummary(): Promise<void> {
    const seq = ++this.summarySeq;
    this.summaryState.set({ loading: true, error: false });
    try {
      const res = await this.api.GET_PfmSummary(this.scope());
      if (seq !== this.summarySeq) return;
      if (res?.successfulRequest === false || !res?.data) throw new Error('summary');
      this.summary.set(res.data);
      this.summaryState.set({ loading: false, error: false });
    } catch {
      if (seq !== this.summarySeq) return;
      this.summaryState.set({ loading: false, error: true });
    }
  }

  async loadQueue(): Promise<void> {
    const seq = ++this.queueSeq;
    this.queueState.set({ loading: true, error: false });
    try {
      const res = await this.api.GET_PfmQueue(this.query());
      if (seq !== this.queueSeq) return;
      if (res?.successfulRequest === false || !res?.data) throw new Error('queue');
      this.queue.set(res.data);
      this.queueState.set({ loading: false, error: false });
    } catch {
      if (seq !== this.queueSeq) return;
      this.queueState.set({ loading: false, error: true });
    }
  }

  async loadSent(): Promise<void> {
    const seq = ++this.sentSeq;
    this.sentState.set({ loading: true, error: false });
    try {
      const res = await this.api.GET_PfmSyncedResults(this.sentQuery());
      if (seq !== this.sentSeq) return;
      if (res?.successfulRequest === false || !res?.data) throw new Error('sent');
      this.sent.set(res.data);
      this.sentState.set({ loading: false, error: false });
    } catch {
      if (seq !== this.sentSeq) return;
      this.sentState.set({ loading: false, error: true });
    }
  }

  /** The key changed: refetch if the list is on screen, otherwise drop the page that no longer matches. */
  private reloadSent(): void {
    if (this.sentOpen()) {
      void this.loadSent();
      return;
    }
    this.sentSeq++;
    this.sent.set(null);
    this.sentState.set({ loading: false, error: false });
  }

  private cancelSentSearch(): void {
    if (this.sentTimer) clearTimeout(this.sentTimer);
    this.sentTimer = null;
  }

  private async loadGroupRows(code: string): Promise<void> {
    if (this.groupRows()[code] || this.rowsInFlight.has(code)) return;
    const seq = this.rowsSeq;
    this.rowsInFlight.add(code);
    this.setGroupState(code, { loading: true, error: false });
    try {
      const res = await this.api.GET_PfmProjectResults(code, this.query());
      if (seq !== this.rowsSeq) return;
      if (res?.successfulRequest === false || !res?.data) throw new Error('rows');
      this.groupRows.update(m => ({ ...m, [code]: res.data }));
      this.setGroupState(code, { loading: false, error: false });
    } catch {
      if (seq !== this.rowsSeq) return;
      this.setGroupState(code, { loading: false, error: true });
    } finally {
      if (seq === this.rowsSeq) this.rowsInFlight.delete(code);
    }
  }

  private setGroupState(code: string, state: PfmSectionState): void {
    this.groupState.update(m => ({ ...m, [code]: state }));
  }

  /** The cached rows and open groups belong to the previous key. */
  private resetGroups(): void {
    this.rowsSeq++;
    this.rowsInFlight.clear();
    this.groupRows.set({});
    this.groupState.set({});
    this.groupViews.set({});
    this.openGroups.set(new Set());
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { scope: this.scope(), tab: this.tab() },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }
}
