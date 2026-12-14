import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { OdsFindFieldComponent } from '../../../ods-find-field/ods-find-field.component';
import { KpiDataState, KpiFilterOptions, KpiFilters, KpiSelectOption, KpiStatusFilter, KpiTriState } from '../../kpi-list.util';

// @akili-spec institutional-performance/institutional-indicators T-15 — R-KPI-018, design §6.2.
// The find field, the page's Portfolio and Year selectors (projected onto the find row, as child 3, B-10),
// and the seven filter selects. Filters are AND (kpi-list.util). The parent owns the values and binds them back.
@Component({
  selector: 'app-kpi-filters',
  standalone: true,
  imports: [FormsModule, ButtonModule, SelectModule, OdsFindFieldComponent],
  templateUrl: './kpi-filters.component.html',
  styleUrl: './kpi-filters.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KpiFiltersComponent {
  readonly filters = input.required<KpiFilters>();
  readonly options = input.required<KpiFilterOptions>();
  readonly filtersActive = input(false);

  readonly filtersChange = output<Partial<KpiFilters>>();
  readonly cleared = output<void>();

  readonly smtOptions: KpiSelectOption<KpiTriState>[] = [
    { label: 'SMT: any', value: 'any' },
    { label: 'SMT: Yes', value: 'yes' },
    { label: 'SMT: No', value: 'no' }
  ];

  readonly dataOptions: KpiSelectOption<KpiDataState>[] = [
    { label: 'Data: any', value: 'any' },
    { label: 'Data: Complete', value: 'complete' },
    { label: 'Data: Missing fields', value: 'missing' }
  ];

  /** R-RPT-001: the values are the server's status values; the labels are display only. */
  readonly statusOptions: KpiSelectOption<KpiStatusFilter>[] = [
    { label: 'Status: any', value: 'any' },
    { label: 'Status: Draft', value: 'DRAFT' },
    { label: 'Status: Published', value: 'PUBLISHED' }
  ];

  patch(patch: Partial<KpiFilters>): void {
    this.filtersChange.emit(patch);
  }
}
