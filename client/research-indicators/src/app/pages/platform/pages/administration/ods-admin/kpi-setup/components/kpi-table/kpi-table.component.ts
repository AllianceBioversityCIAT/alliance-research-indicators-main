import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { TableModule } from 'primeng/table';
import { KpiYearStatusChipComponent } from '../kpi-year-status-chip/kpi-year-status-chip.component';
import { KpiListRow } from '@shared/interfaces/institutional-kpis.interface';
import {
  KPI_UNIT_CHIPS_MAX,
  KpiLevelTone,
  KpiRowBar,
  KpiSort,
  KpiSortField,
  kpiDataText,
  kpiLevelTone,
  kpiObjectiveText,
  kpiRowBar,
  kpiSmtText,
  kpiTargetText
} from '../../kpi-list.util';

// @akili-spec institutional-performance/institutional-indicators T-15 — R-KPI-018, design §6.3, D-KPI-9, NFR-KPI-004.
// Own p-table: the shared DataTable cannot hold badges, "Missing: …" text and a row bar (P-21).
// The rows arrive filtered and sorted (state `sortedRows`), so the export and the table show the same order.
// p-table only reports the clicked header (`customSort`); it never reorders `value`.
// jsdom cannot judge the left bar, column resizing or wrapping (KZ-017).
@Component({
  selector: 'app-kpi-table',
  standalone: true,
  imports: [NgClass, TableModule, KpiYearStatusChipComponent],
  templateUrl: './kpi-table.component.html',
  styleUrl: './kpi-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KpiTableComponent {
  readonly rows = input.required<KpiListRow[]>();
  readonly sort = input<KpiSort | null>(null);
  readonly pageSize = input(25);
  /** Indicator id -> accent token of its performance area (the dot of the Indicator cell). */
  readonly areaAccents = input<ReadonlyMap<number, string>>(new Map());

  readonly rowSelected = output<KpiListRow>();
  readonly sortChange = output<KpiSort>();
  readonly pageSizeChange = output<number>();

  readonly pageSizes = [10, 25, 50, 100];
  readonly first = signal(0);

  constructor() {
    // A new filter result starts on page one, so a narrower list never lands past its last page.
    effect(() => {
      this.rows();
      this.first.set(0);
    });
  }

  readonly targetText = kpiTargetText;
  readonly smtText = kpiSmtText;
  readonly dataText = kpiDataText;
  readonly objectiveText = kpiObjectiveText;

  bar(row: KpiListRow): KpiRowBar {
    return kpiRowBar(row);
  }

  onSort(event: { field: string; order: number }): void {
    this.sortChange.emit({ field: event.field as KpiSortField, order: event.order === -1 ? -1 : 1 });
  }

  onPage(event: { first?: number; rows?: number }): void {
    this.first.set(event.first ?? 0);
    if (event.rows !== undefined && event.rows !== this.pageSize()) this.pageSizeChange.emit(event.rows);
  }

  select(row: KpiListRow): void {
    this.rowSelected.emit(row);
  }

  levelTone(row: KpiListRow): KpiLevelTone {
    return kpiLevelTone(row);
  }

  accent(row: KpiListRow): string | null {
    return this.areaAccents().get(row.indicator.id) ?? null;
  }

  /** At most three unit chips; the rest read `+N` (full names in its tooltip). */
  shownUnits(row: KpiListRow): KpiListRow['units'] {
    return row.units.slice(0, KPI_UNIT_CHIPS_MAX);
  }

  moreUnits(row: KpiListRow): number {
    return Math.max(0, row.units.length - KPI_UNIT_CHIPS_MAX);
  }

  moreUnitsTitle(row: KpiListRow): string {
    return row.units
      .slice(KPI_UNIT_CHIPS_MAX)
      .map(unit => unit.name)
      .join(', ');
  }

  unitLabel(unit: KpiListRow['units'][number]): string {
    return unit.acronym || unit.name;
  }
}
