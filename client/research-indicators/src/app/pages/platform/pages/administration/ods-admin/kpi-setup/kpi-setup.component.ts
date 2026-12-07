import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { CustomProgressBarComponent } from '@shared/components/custom-progress-bar/custom-progress-bar.component';
import { KpiYearDetail } from '@shared/interfaces/institutional-kpis.interface';
import { ActionsService } from '@shared/services/actions.service';
import { ApiService } from '@shared/services/api.service';
import { exportRowsToXlsx } from '@shared/utils/xlsx-export.util';
import { frameworkErrorOf } from '../framework/utils/framework-error.util';
import { KpiEditorComponent } from './components/kpi-editor/kpi-editor.component';
import { KpiHistoryDialogComponent, KpiHistoryRequest } from './components/kpi-history-dialog/kpi-history-dialog.component';
import { KpiFiltersComponent } from './components/kpi-filters/kpi-filters.component';
import { KpiSummaryCardsComponent } from './components/kpi-summary-cards/kpi-summary-cards.component';
import { KpiTableComponent } from './components/kpi-table/kpi-table.component';
import { indicatorAccentMap, kpiExportColumns, kpiExportUnits, toKpiExportRow } from './kpi-list.util';
import { KpiSetupStateService, isYearReadOnlyConflict } from './kpi-setup-state.service';

// @akili-spec institutional-performance/institutional-indicators T-14, T-15, T-17 — design §6.2; R-KPI-014, R-KPI-016, R-KPI-017, R-KPI-018, R-KPI-024.
// Page: header, deadline row, cards, and the list card (find row with Portfolio and Year, filters, table).
// The editor (T-16, R-KPI-019) replaces the list card; the filters live in the page-level state, so they outlive it.
// T-17 adds the year History dialog and Carry forward (header button and the empty-year offer, R-KPI-016).
// jsdom cannot judge layout or colour (KZ-017).
@Component({
  selector: 'app-kpi-setup',
  standalone: true,
  imports: [
    FormsModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    CustomProgressBarComponent,
    KpiSummaryCardsComponent,
    KpiFiltersComponent,
    KpiTableComponent,
    KpiEditorComponent,
    KpiHistoryDialogComponent
  ],
  templateUrl: './kpi-setup.component.html',
  styleUrl: './kpi-setup.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export default class KpiSetupComponent implements OnInit {
  readonly state = inject(KpiSetupStateService);
  private readonly api = inject(ApiService);
  private readonly actions = inject(ActionsService);
  readonly carrying = signal(false);
  readonly exporting = signal(false);
  readonly exportError = signal<string | null>(null);

  ngOnInit(): void {
    void this.state.load();
  }

  /** Indicator id -> accent token of its performance area, from the framework the page already loads. */
  readonly areaAccents = computed(() => indicatorAccentMap(this.state.framework()));

  /** The year History dialog's request: every KPI of the selected portfolio and year, deleted ones included. */
  readonly yearHistory = computed<KpiHistoryRequest | null>(() => {
    const request = this.state.yearHistoryRequest();
    return request ? { ...request, kpiId: null } : null;
  });

  /** Why Carry forward is unavailable, null when it is available (R-KPI-016). */
  readonly carryForwardBlock = computed(() => {
    const year = this.state.year();
    if (year === null) return 'Pick a year first';
    if (this.state.nextYear() === null) return `${year} is the last year of this portfolio`;
    if (this.state.rows().length === 0) return `${year} has no KPIs to carry forward`;
    return null;
  });

  /** The server's phase of the next year, read from `years[]` and never computed (NFR-KRY-001). */
  readonly nextYearIsPast = computed(() => {
    const next = this.state.nextYear();
    return next !== null && this.state.years().find(row => row.year === next)?.phase === 'past';
  });

  onDeadlineInput(value: string): void {
    this.state.deadlineDraft.set(value);
  }

  retry(): void {
    void this.state.load();
  }

  /**
   * The filtered and sorted rows of the year, across every page (R-KPI-018, export). The list rows (K1) do not carry
   * calculation method, baseline, direction and the other tracking-tool columns, so the year is read through K11 at
   * export time and joined by id onto the rows; the order is the table's.
   */
  async exportRows(): Promise<void> {
    const year = this.state.year();
    const portfolioId = this.state.portfolioId();
    const rows = this.state.sortedRows();
    if (this.exporting() || this.state.loading() || this.state.view() === 'editor' || year === null || portfolioId === null || rows.length === 0)
      return;
    this.exporting.set(true);
    this.exportError.set(null);
    try {
      const response = await this.api.GET_InstitutionalKpiRead(portfolioId, year);
      if (!response?.successfulRequest || !response.data) {
        this.exportError.set('The file could not be created. Try again.');
        return;
      }
      const details = new Map<number, KpiYearDetail>(response.data.map(detail => [detail.id, detail]));
      const units = kpiExportUnits(this.state.rows());
      await exportRowsToXlsx({
        columns: kpiExportColumns(year, units),
        rows: rows.map(row => toKpiExportRow(row, details.get(row.id) ?? null, units)),
        fileName: `institutional-kpis-${year}.xlsx`
      });
    } catch {
      this.exportError.set('The file could not be created. Try again.');
    } finally {
      this.exporting.set(false);
    }
  }

  /**
   * Copies the KPIs of `fromYear` into the next year (K7). All or nothing on the server; the page then reloads so the year
   * counts and the rows are the new ones. A blocked request (409) shows the server's text and nothing changed.
   */
  async carryForward(fromYear: number): Promise<void> {
    const portfolioId = this.state.portfolioId();
    if (this.carrying() || portfolioId === null) return;
    this.carrying.set(true);
    try {
      const response = await this.api.POST_InstitutionalKpiCarryForward({ portfolioId, fromYear });
      if (!response?.successfulRequest || !response.data) {
        if (response?.status !== 401) {
          // A 409 is a business rule (no objectives yet, next year already has KPIs), not a failure: amber, and kept up long enough to read.
          // PrimeNG styles `warn`, not `warning`.
          if (response?.status === 409) {
            this.actions.showToast({
              severity: 'warn',
              summary: 'Carry forward not available yet',
              detail: frameworkErrorOf(response?.errorDetail),
              life: 8000
            });
          } else {
            this.actions.showToast({ severity: 'error', summary: 'Carry forward failed', detail: frameworkErrorOf(response?.errorDetail) });
          }
        }
        // @akili-spec changes/kpi-reporting-year T-04 — the reporting year moved under an open page: catch the phases up, no reload.
        if (isYearReadOnlyConflict(response)) void this.state.refreshContext();
        return;
      }
      const { copied, withoutObjective } = response.data;
      const toYear = fromYear + 1;
      const unmatched = withoutObjective > 0 ? `; ${withoutObjective} without a matching objective` : '';
      this.actions.showToast({
        severity: 'success',
        summary: 'Carried forward',
        detail: `${copied} ${copied === 1 ? 'KPI' : 'KPIs'} copied to ${toYear}; ${fromYear} is unchanged${unmatched}`
      });
      await this.state.load();
    } catch (error) {
      this.actions.showToast({ severity: 'error', summary: 'Carry forward failed', detail: frameworkErrorOf(error) });
    } finally {
      this.carrying.set(false);
    }
  }
}
