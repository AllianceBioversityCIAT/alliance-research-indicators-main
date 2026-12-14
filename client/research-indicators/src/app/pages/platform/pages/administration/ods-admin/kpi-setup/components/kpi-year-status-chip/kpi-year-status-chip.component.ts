import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { KpiYearStatus } from '@shared/interfaces/institutional-kpis.interface';
import { kpiStatusText } from '../../kpi-list.util';

// @akili-spec institutional-performance/kpi-reporting T-12 — R-RPT-001, NFR-RPT-005, design §8.2.
// Draft / Published chip of a KPI year. Colours come from the --ac-* pairs in the scss (no hex). The class follows the status
// VALUE, the text is display only.
@Component({
  selector: 'app-kpi-year-status-chip',
  standalone: true,
  template: `<span
    class="kpi-status-chip"
    [class.kpi-status-chip--published]="published()"
    [attr.data-status]="status()"
    data-testid="kpi-status-chip"
    >{{ text() }}</span
  >`,
  styleUrl: './kpi-year-status-chip.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KpiYearStatusChipComponent {
  readonly status = input.required<KpiYearStatus>();
  readonly published = computed(() => this.status() === 'PUBLISHED');
  readonly text = computed(() => kpiStatusText(this.status()));
}
