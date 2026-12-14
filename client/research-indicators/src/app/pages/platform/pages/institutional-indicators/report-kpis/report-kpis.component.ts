import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { CustomProgressBarComponent } from '@shared/components/custom-progress-bar/custom-progress-bar.component';
import {
  AllHomeTiles,
  HomeRow,
  HomeRowUnit,
  ReportChipStatus,
  ReportContext,
  ReportHome,
  UnitHomeTiles
} from '@shared/interfaces/kpi-reporting.interface';
import { ApiService } from '@shared/services/api.service';
import { DepartmentSelectorComponent } from './components/department-selector/department-selector.component';
import { ReportingYearStripComponent } from './components/reporting-year-strip/reporting-year-strip.component';
import { RoleBadgeComponent } from './components/role-badge/role-badge.component';
import { StatusChipComponent } from './components/status-chip/status-chip.component';
import {
  EMPTY_HOME_FILTERS,
  HOME_PAGE_SIZE,
  HomeFilters,
  HomeOption,
  HomeSort,
  HomeSortField,
  normalizeDeadline,
  STATUS_TEXT,
  areaOptions,
  dimensionOptions,
  filterHomeRows,
  hasActiveHomeFilters,
  homeDate,
  sortHomeRows,
  unitLabel
} from './report-home.util';

// @akili-spec institutional-performance/kpi-reporting T-14 — R-RPT-012 (S1 Report KPIs home), R-RPT-003 year strip, R-RPT-002 banner,
// R-RPT-007 confirmation banner + "Just updated", R-RPT-019 badge; design §8.1, §8.3.
// R0 (context) gives the years, the switch and the badge; R1 (home) gives tiles, selector units and rows for the year and the selected unit.
// Filtering and sorting run here over the R1 rows; no number is computed here (R-RPT-010): tiles, values, % and chips are the server's.
// jsdom cannot judge layout, colour or the 1024 px scroll (KZ-017); those are asserted as text, state classes and attributes.

/** What S2 may hand over after a submit (router state). S1 only reads it; see the T-14 report on who sends it. */
export interface JustSubmittedState {
  kpiYearId: number;
  kpiCode?: string;
}

const STATUS_OPTIONS: HomeOption<HomeFilters['status']>[] = [
  { label: 'Any status', value: 'any' },
  { label: 'Not started', value: 'NOT_STARTED' },
  { label: 'Draft', value: 'DRAFT' },
  { label: 'Submitted', value: 'SUBMITTED' }
];

@Component({
  selector: 'app-report-kpis',
  standalone: true,
  imports: [
    FormsModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    TableModule,
    CustomProgressBarComponent,
    DepartmentSelectorComponent,
    ReportingYearStripComponent,
    RoleBadgeComponent,
    StatusChipComponent
  ],
  templateUrl: './report-kpis.component.html',
  styleUrl: './report-kpis.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export default class ReportKpisComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly pageSize = HOME_PAGE_SIZE;
  readonly statusOptions = STATUS_OPTIONS;

  readonly context = signal<ReportContext | null>(null);
  readonly home = signal<ReportHome | null>(null);
  /** First read: the page shows only the loader. Later reads keep the page and mark the table busy. */
  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly year = signal<number | null>(null);
  /** The unit R1 was asked about; null = all departments and units. */
  readonly selectedUnitId = signal<number | null>(null);
  readonly filters = signal<HomeFilters>(EMPTY_HOME_FILTERS);
  readonly sort = signal<HomeSort | null>(null);
  readonly showAll = signal(false);
  /** R-RPT-007: the KPI-year just submitted (router state from S2), until dismissed. */
  readonly justSubmitted = signal<JustSubmittedState | null>(null);

  /** Ignores a response that a newer request has overtaken. */
  private requestId = 0;

  constructor() {
    const state = (this.router.getCurrentNavigation()?.extras?.state ?? window.history.state) as { justSubmitted?: JustSubmittedState } | null;
    const submitted = state?.justSubmitted;
    if (submitted && typeof submitted.kpiYearId === 'number') {
      this.justSubmitted.set(submitted);
      this.clearHistoryState();
    }
  }

  ngOnInit(): void {
    void this.init();
  }

  readonly rows = computed<HomeRow[]>(() => this.home()?.rows ?? []);
  readonly units = computed(() => this.home()?.units ?? []);
  readonly filtersActive = computed(() => hasActiveHomeFilters(this.filters()));
  readonly areas = computed(() => areaOptions(this.rows()));
  readonly dimensions = computed(() => dimensionOptions(this.rows(), this.filters().areaId));
  readonly matching = computed(() => sortHomeRows(filterHomeRows(this.rows(), this.filters(), this.selectedUnitId()), this.sort()));
  readonly visible = computed(() => (this.showAll() ? this.matching() : this.matching().slice(0, this.pageSize)));
  /** R-RPT-012 empty year: nothing is published. With a published KPI-year the selector always lists its units. */
  readonly emptyYear = computed(() => this.home() !== null && this.units().length === 0 && this.rows().length === 0);
  readonly unitTiles = computed<UnitHomeTiles | null>(() => {
    const tiles = this.home()?.tiles;
    return tiles?.mode === 'UNIT' ? tiles : null;
  });
  readonly allTiles = computed<AllHomeTiles | null>(() => {
    const tiles = this.home()?.tiles;
    return tiles?.mode === 'ALL' ? tiles : null;
  });
  readonly selectedUnit = computed(() => this.units().find(unit => unit.id === this.selectedUnitId()) ?? null);
  /** "Your department" for the user's own unit; the unit's name for a read-only one (D-11). */
  readonly tileOwner = computed(() => {
    const unit = this.selectedUnit();
    return unit === null || unit.isMine ? 'Your department' : unitLabel(unit);
  });
  readonly selectedUnitReadOnly = computed(() => this.selectedUnit() !== null && this.selectedUnit()?.isMine === false);
  readonly deadlineText = computed(() => {
    const deadline = this.deadline();
    return deadline ? `deadline ${deadline}` : 'deadline not set';
  });
  /** The stored text without a leading "deadline" word, shared by the subtitle and the tile. */
  readonly deadline = computed(() => normalizeDeadline(this.home()?.deadline));
  /** R-RPT-002 / R-RPT-003: the switch is off, or the year is an earlier one. */
  readonly closedBanner = computed(() => {
    const context = this.context();
    const year = this.year();
    if (!context || year === null) return null;
    const state = context.years.find(entry => entry.year === year)?.state;
    if (year !== context.reportingYear && state === 'CLOSED') return `${year} is closed for reporting. Every report is read-only.`;
    return context.open ? null : 'Reporting is closed. Department forms are read-only.';
  });
  readonly submittedBanner = computed(() => {
    const submitted = this.justSubmitted();
    if (!submitted) return null;
    const code = submitted.kpiCode ?? this.rows().find(row => row.kpiYearId === submitted.kpiYearId)?.code;
    return `${code ? `${code} report` : 'Report'} submitted. Its value now counts in the totals.`;
  });

  async init(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const context = await this.api.GET_KpiReportingContext();
      if (!context?.successfulRequest || !context.data) return this.fail();
      this.context.set(context.data);
      await this.openYear(context.data.reportingYear, true);
    } catch {
      this.fail();
    }
  }

  /** Retry: whatever was missing is read again. */
  retry(): Promise<void> {
    const year = this.year();
    return this.context() === null || year === null ? this.init() : this.openYear(year, this.home() === null);
  }

  /**
   * Opens a year. `useDefault` applies R-RPT-012's default selection: R1 says where the page opens (`defaultUnitId`, the user's first
   * editable unit; null for ODS editors and users with no units) and the home is read again for that unit.
   */
  async openYear(year: number, useDefault: boolean): Promise<void> {
    const id = ++this.requestId;
    this.year.set(year);
    if (this.home() === null) this.loading.set(true);
    else this.refreshing.set(true);
    this.loadError.set(null);
    try {
      let unitId = useDefault ? null : this.selectedUnitId();
      let home = await this.api.GET_KpiReportingHome(year, unitId);
      if (id !== this.requestId) return;
      if (!home?.successfulRequest || !home.data) return this.fail();
      if (useDefault && home.data.defaultUnitId !== null) {
        unitId = home.data.defaultUnitId;
        home = await this.api.GET_KpiReportingHome(year, unitId);
        if (id !== this.requestId) return;
        if (!home?.successfulRequest || !home.data) return this.fail();
      }
      this.selectedUnitId.set(unitId);
      this.home.set(home.data);
      if (useDefault) this.resetListState();
    } catch {
      if (id === this.requestId) this.fail();
    } finally {
      if (id === this.requestId) {
        this.loading.set(false);
        this.refreshing.set(false);
      }
    }
  }

  pickYear(year: number): void {
    if (year === this.year()) return;
    void this.openYear(year, true);
  }

  pickUnit(unitId: number | null): void {
    if (unitId === this.selectedUnitId()) return;
    this.selectedUnitId.set(unitId);
    this.showAll.set(false);
    void this.openYear(this.year() as number, false);
  }

  patchFilters(patch: Partial<HomeFilters>): void {
    const next = { ...this.filters(), ...patch };
    // R-RPT-012: the dimension list follows the area; a dimension outside it is dropped.
    if ('areaId' in patch && !dimensionOptions(this.rows(), next.areaId).some(option => option.value === next.dimensionId)) next.dimensionId = null;
    this.filters.set(next);
    this.showAll.set(false);
  }

  clearFilters(): void {
    this.filters.set(EMPTY_HOME_FILTERS);
    this.showAll.set(false);
  }

  onSort(event: { field: string; order: number }): void {
    const next: HomeSort = { field: event.field as HomeSortField, order: event.order === -1 ? -1 : 1 };
    const current = this.sort();
    // p-table re-emits its custom sort whenever `value` changes; an equal sort must not create a new `visible()` (NG0103 loop).
    if (current?.field === next.field && current.order === next.order) return;
    this.sort.set(next);
  }

  readonly lastDate = homeDate;
  readonly unitName = unitLabel;

  /** Own chip outlined (R-RPT-012); the status class carries the pair, the icon and the text carry it without colour. */
  unitClass(unit: HomeRowUnit): string {
    return `unit-chip unit-chip--${unit.status.toLowerCase().replace('_', '-')}${unit.isMine ? ' unit-chip--mine' : ''}`;
  }

  statusLabel(unit: HomeRowUnit): string {
    return STATUS_TEXT[unit.status];
  }

  unitIcon(status: ReportChipStatus): string {
    return status === 'SUBMITTED' ? 'pi-check-circle' : status === 'DRAFT' ? 'pi-pencil' : 'pi-minus-circle';
  }

  dismissSubmitted(): void {
    this.justSubmitted.set(null);
  }

  /** The banner is one-shot: leave no `justSubmitted` on the history entry, so F5 / back do not show it again. */
  private clearHistoryState(): void {
    window.history.replaceState({ ...window.history.state, justSubmitted: undefined }, '');
  }

  /** A row opens S2; with one department selected the page opens on that department's report (T-15 `?unitId=`). */
  open(row: HomeRow): void {
    const unitId = this.selectedUnitId();
    void this.router.navigate(['/institutional-indicators/report-kpis', this.year(), row.kpiYearId], {
      queryParams: unitId === null ? {} : { unitId }
    });
  }

  private resetListState(): void {
    this.filters.set(EMPTY_HOME_FILTERS);
    this.sort.set(null);
    this.showAll.set(false);
  }

  private fail(): void {
    this.loadError.set('The KPIs could not be loaded. Please try again.');
    this.loading.set(false);
    this.refreshing.set(false);
  }
}
