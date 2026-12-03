import { Injectable, computed, inject, signal } from '@angular/core';
import { FrameworkContext, FrameworkContextPortfolio, FrameworkView } from '@shared/interfaces/strategy-framework.interface';
import { KpiCards, KpiListRow, KpiYearCount, KpiYearPhase, KpiYearView } from '@shared/interfaces/institutional-kpis.interface';
import { ApiService } from '@shared/services/api.service';
import { frameworkErrorOf } from '../framework/utils/framework-error.util';
import {
  EMPTY_KPI_FILTERS,
  KpiFilters,
  KpiSort,
  applyKpiFilters,
  buildKpiFilterOptions,
  hasActiveKpiFilters,
  indicatorAreaMap,
  sortKpiRows
} from './kpi-list.util';

export interface KpiPortfolioOption extends FrameworkContextPortfolio {
  label: string;
}

export interface KpiYearOption {
  year: number;
  label: string;
}

const MAX_DEADLINE = 200;

/** `<Y> · <n> KPIs`, singular only when the count is 1 (R-KPI-018, as child 3's year label). */
export function kpiYearLabel(year: number, count: number): string {
  return `${year} · ${count} ${count === 1 ? 'KPI' : 'KPIs'}`;
}

/** A write refused because its year is before the reporting year: `409` carrying `rule: 'year_read_only'` (R-KRY-004). */
export function isYearReadOnlyConflict(response: { status?: number; errorDetail?: unknown } | null | undefined): boolean {
  if (response?.status !== 409) return false;
  const body = response.errorDetail as { rule?: unknown; errors?: { rule?: unknown } } | null | undefined;
  return body?.errors?.rule === 'year_read_only' || body?.rule === 'year_read_only';
}

function portfolioLabel(portfolio: FrameworkContextPortfolio): string {
  const range = `${portfolio.name} · ${portfolio.startYear}–${portfolio.endYear}`;
  return portfolio.configured ? range : `${range} (not configured)`;
}

// @akili-spec institutional-performance/institutional-indicators T-14, T-15, T-17 — design §2.2, §6.2; R-KPI-017, R-KPI-018.
// Page-level state of KPI setup: portfolio and year context, the reporting deadline, the year's rows, filters and sort.
// Root-provided so it survives the list <-> editor switch: filters, sort and page size stay while a KPI is open (R-KPI-018).
// A slower read than `loadToken` is dropped, so a quick portfolio/year change cannot be overwritten.
@Injectable({ providedIn: 'root' })
export class KpiSetupStateService {
  private readonly api = inject(ApiService);

  readonly frameworkContext = signal<FrameworkContext | null>(null);
  readonly portfolioId = signal<number | null>(null);
  readonly years = signal<KpiYearCount[]>([]);
  readonly year = signal<number | null>(null);
  readonly reportingYear = signal<number | null>(null);
  /** The selected year's phase as the server sent it; null when the reporting year is unset. Never derived here (NFR-KRY-001). */
  readonly yearPhase = computed<KpiYearPhase | null>(() => this.years().find(row => row.year === this.year())?.phase ?? null);
  /** Past years can be viewed and exported, not changed (R-KRY-006). */
  readonly readOnly = computed(() => this.yearPhase() === 'past');
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  /** The text the server holds. Null when none is saved. */
  readonly deadline = signal<string | null>(null);
  /** What the field shows. Saved on blur or Enter (R-KPI-017). */
  readonly deadlineDraft = signal('');
  readonly deadlineSaving = signal(false);
  readonly deadlineError = signal<string | null>(null);

  /** K1 of the selected year. */
  readonly rows = signal<KpiListRow[]>([]);
  readonly cards = signal<KpiCards | null>(null);
  readonly indicatorSmt = signal<KpiYearView['indicatorSmt']>([]);
  /** The portfolio's framework tree: performance areas and the indicators a new KPI can hang off. */
  readonly framework = signal<FrameworkView | null>(null);

  readonly filters = signal<KpiFilters>(EMPTY_KPI_FILTERS);
  /** Null is the default natural order (indicator code, then KPI Id). */
  readonly sort = signal<KpiSort | null>(null);
  readonly pageSize = signal(25);

  /** List or editor. T-16 renders the editor; the switch is here so the filters outlive it. */
  readonly view = signal<'list' | 'editor'>('list');
  /** `kpiYearId` null opens a blank editor; `indicatorId` is the indicator filter at the time (R-KPI-018). */
  readonly editorTarget = signal<{ kpiYearId: number | null; indicatorId: number | null } | null>(null);
  /** Set by the year History button; the page opens the History dialog from it and clears it on close (R-KPI-014). */
  readonly yearHistoryRequest = signal<{ portfolioId: number; year: number } | null>(null);

  private loadToken = 0;

  private readonly areaByIndicator = computed(() => indicatorAreaMap(this.framework()));
  readonly filterOptions = computed(() => buildKpiFilterOptions(this.rows(), this.framework()));
  readonly filtersActive = computed(() => hasActiveKpiFilters(this.filters()));
  readonly filteredRows = computed(() => applyKpiFilters(this.rows(), this.filters(), this.areaByIndicator()));
  /** What the table shows and the export writes: filtered, then sorted, across every page. */
  readonly sortedRows = computed(() => sortKpiRows(this.filteredRows(), this.sort()));

  /**
   * R-KPI-010 data for the editor: indicators with KPIs in the year and none presented to the SMT
   * (the non-blocking "No KPI selected for the SMT yet" warning).
   */
  readonly indicatorsWithoutSmt = computed(
    () =>
      new Set(
        this.indicatorSmt()
          .filter(entry => entry.smtCount === 0)
          .map(entry => entry.indicatorId)
      )
  );
  /** SMT KPIs already taken per indicator, of the cap of 2 (editor hint). */
  readonly smtCountByIndicator = computed(() => new Map(this.indicatorSmt().map(entry => [entry.indicatorId, entry.smtCount])));

  readonly portfolioOptions = computed<KpiPortfolioOption[]>(() =>
    (this.frameworkContext()?.portfolios ?? []).map(portfolio => ({ ...portfolio, label: portfolioLabel(portfolio) }))
  );

  readonly yearOptions = computed<KpiYearOption[]>(() => this.years().map(row => ({ year: row.year, label: kpiYearLabel(row.year, row.count) })));

  /** Next year inside the portfolio, null on its last year. Carry forward (R-KPI-016) reads it. */
  readonly nextYear = computed(() => {
    const year = this.year();
    if (year === null) return null;
    return this.years().some(row => row.year === year + 1) ? year + 1 : null;
  });

  /** The year before the selected one when it holds KPIs: the empty-year offer carries it forward into this one (R-KPI-018). */
  readonly previousYear = computed(() => {
    const year = this.year();
    if (year === null) return null;
    const previous = this.years().find(row => row.year === year - 1);
    return previous && previous.count > 0 ? year - 1 : null;
  });

  /** Loads the portfolios, then the default (or kept) portfolio. */
  async load(): Promise<void> {
    const token = ++this.loadToken;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const context = await this.api.GET_StrategyFrameworkContext();
      if (token !== this.loadToken) return;
      if (!context?.successfulRequest || !context.data) {
        this.fail(frameworkErrorOf(context?.errorDetail));
        return;
      }
      this.frameworkContext.set(context.data);
      const current = this.portfolioId();
      const known = current !== null && context.data.portfolios.some(portfolio => portfolio.id === current);
      const nextId = known ? current : (context.data.defaultPortfolioId ?? context.data.portfolios[0]?.id ?? null);
      this.portfolioId.set(nextId);
      if (nextId === null) {
        this.years.set([]);
        this.year.set(null);
        this.loading.set(false);
        return;
      }
      await this.loadPortfolio(nextId, token);
    } catch (error) {
      if (token === this.loadToken) this.fail(frameworkErrorOf(error));
    }
  }

  async selectPortfolio(id: number | null): Promise<void> {
    if (id === null || id === this.portfolioId()) return;
    this.portfolioId.set(id);
    this.year.set(null);
    this.resetView();
    const token = ++this.loadToken;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      await this.loadPortfolio(id, token);
    } catch (error) {
      if (token === this.loadToken) this.fail(frameworkErrorOf(error));
    }
  }

  async selectYear(year: number | null): Promise<void> {
    const portfolioId = this.portfolioId();
    if (year === null || portfolioId === null || year === this.year()) return;
    this.year.set(year);
    this.resetView();
    const token = ++this.loadToken;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      await this.loadDeadline(portfolioId, year, token);
    } catch (error) {
      if (token === this.loadToken) this.fail(frameworkErrorOf(error));
    }
  }

  // @akili-spec changes/kpi-reporting-year T-04 — design §7.1; R-KRY-006 (RY moves while the editor is open).
  /**
   * Re-reads only K0 and replaces `years` and `reportingYear`, so the chip and read-only mode catch up with a reporting
   * year changed elsewhere. It must not use the loaders (`loadPortfolio`, `loadDeadline`, `reloadYear`): they overwrite
   * the rows, the deadline and its draft, and bump `loadToken`. Silent on failure: the 409 that triggered it already told the user.
   */
  async refreshContext(): Promise<void> {
    const portfolioId = this.portfolioId();
    if (portfolioId === null) return;
    try {
      const response = await this.api.GET_InstitutionalKpiContext(portfolioId);
      // The portfolio changed while the read was in flight: those phases belong to another view.
      if (portfolioId !== this.portfolioId()) return;
      if (!response?.successfulRequest || !response.data) return;
      this.years.set(response.data.years);
      this.reportingYear.set(response.data.reportingYear);
    } catch {
      // Silent by design.
    }
  }

  patchFilters(patch: Partial<KpiFilters>): void {
    this.filters.update(current => ({ ...current, ...patch }));
  }

  clearFilters(): void {
    this.filters.set(EMPTY_KPI_FILTERS);
  }

  /**
   * p-table re-emits its sort whenever its value changes (customSort), so an equal sort must not create
   * a new object: it would recompute the rows, and the table would emit again, without end.
   */
  setSort(sort: KpiSort | null): void {
    const current = this.sort();
    if (current?.field === sort?.field && current?.order === sort?.order) return;
    this.sort.set(sort);
  }

  openEditor(kpiYearId: number | null): void {
    this.editorTarget.set({ kpiYearId, indicatorId: kpiYearId === null ? this.filters().indicatorId : null });
    this.view.set('editor');
  }

  closeEditor(): void {
    this.view.set('list');
    this.editorTarget.set(null);
  }

  openYearHistory(): void {
    const portfolioId = this.portfolioId();
    const year = this.year();
    if (portfolioId !== null && year !== null) this.yearHistoryRequest.set({ portfolioId, year });
  }

  closeYearHistory(): void {
    this.yearHistoryRequest.set(null);
  }

  /** Reloads the selected year (Retry on a failed year read, and after a write). */
  async reloadYear(): Promise<void> {
    const portfolioId = this.portfolioId();
    const year = this.year();
    if (portfolioId === null || year === null) return;
    const token = ++this.loadToken;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      await this.loadDeadline(portfolioId, year, token);
    } catch (error) {
      if (token === this.loadToken) this.fail(frameworkErrorOf(error));
    }
  }

  /** Other portfolio or year: the filter ids and the open editor belong to the old view. */
  private resetView(): void {
    this.clearFilters();
    this.sort.set(null);
    this.closeEditor();
  }

  /**
   * Saved on blur or Enter (R-KPI-017). Unchanged text and a save already in flight are skipped,
   * so Enter followed by blur sends one request. The draft is kept on failure, so a retry is a blur away.
   */
  async saveDeadline(): Promise<void> {
    const portfolioId = this.portfolioId();
    const year = this.year();
    if (portfolioId === null || year === null || this.deadlineSaving()) return;
    const text = this.deadlineDraft().trim().slice(0, MAX_DEADLINE);
    if (text === (this.deadline() ?? '')) {
      if (text !== this.deadlineDraft()) this.deadlineDraft.set(text);
      return;
    }
    this.deadlineSaving.set(true);
    this.deadlineError.set(null);
    try {
      const response = await this.api.PUT_InstitutionalKpiDeadline({ portfolioId, year, text });
      // The portfolio or year moved while the request was in flight: that deadline belongs to another view.
      if (portfolioId !== this.portfolioId() || year !== this.year()) return;
      if (!response?.successfulRequest || !response.data) {
        if (response?.status !== 401) this.deadlineError.set(frameworkErrorOf(response?.errorDetail));
        if (isYearReadOnlyConflict(response)) void this.refreshContext();
        return;
      }
      this.deadline.set(response.data.text);
      this.deadlineDraft.set(response.data.text ?? '');
    } catch (error) {
      this.deadlineError.set(frameworkErrorOf(error));
    } finally {
      this.deadlineSaving.set(false);
    }
  }

  private async loadPortfolio(portfolioId: number, token: number): Promise<void> {
    const [contextResult, frameworkResult] = await Promise.allSettled([
      this.api.GET_InstitutionalKpiContext(portfolioId),
      this.api.GET_StrategyFramework(portfolioId)
    ]);
    // A context failure is the page's failure; a framework failure only costs the area and indicator options.
    if (contextResult.status === 'rejected') throw contextResult.reason;
    const response = contextResult.value;
    const framework = frameworkResult.status === 'fulfilled' ? frameworkResult.value : null;
    if (token !== this.loadToken) return;
    if (!response?.successfulRequest || !response.data) {
      this.fail(frameworkErrorOf(response?.errorDetail));
      return;
    }
    // The tree only feeds the area and indicator filters: without it they fall back to what the rows hold.
    this.framework.set(framework?.successfulRequest && framework.data ? framework.data : null);
    const { years, defaultYear, reportingYear } = response.data;
    this.years.set(years);
    this.reportingYear.set(reportingYear);
    const kept = this.year();
    const year = kept !== null && years.some(row => row.year === kept) ? kept : (defaultYear ?? years[0]?.year ?? null);
    this.year.set(year);
    if (year === null) {
      this.deadline.set(null);
      this.deadlineDraft.set('');
      this.rows.set([]);
      this.cards.set(null);
      this.indicatorSmt.set([]);
      this.loading.set(false);
      return;
    }
    await this.loadDeadline(portfolioId, year, token);
  }

  private async loadDeadline(portfolioId: number, year: number, token: number): Promise<void> {
    this.deadlineError.set(null);
    const response = await this.api.GET_InstitutionalKpiYear(portfolioId, year);
    if (token !== this.loadToken) return;
    if (!response?.successfulRequest || !response.data) {
      this.fail(frameworkErrorOf(response?.errorDetail));
      return;
    }
    this.deadline.set(response.data.deadline);
    this.deadlineDraft.set(response.data.deadline ?? '');
    this.rows.set(response.data.rows);
    this.cards.set(response.data.cards);
    this.indicatorSmt.set(response.data.indicatorSmt);
    this.loading.set(false);
  }

  private fail(message: string): void {
    this.loadError.set(message);
    this.loading.set(false);
  }
}
