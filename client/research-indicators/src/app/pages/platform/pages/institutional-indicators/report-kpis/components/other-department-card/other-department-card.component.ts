import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { PageReport } from '@shared/interfaces/kpi-reporting.interface';
import { formatDate, formatValue, unitName } from '../../kpi-report-page/report-page.util';
import { StatusChipComponent } from '../status-chip/status-chip.component';

// @akili-spec institutional-performance/kpi-reporting T-15, T-19 — R-RPT-015, design §2.2. One card per OTHER contributing unit.
// Everything shown is what R2 returned for that unit; *Edit this report* is drawn only when the page says the caller is an ODS editor.
@Component({
  selector: 'app-other-department-card',
  standalone: true,
  imports: [ButtonModule, StatusChipComponent],
  templateUrl: './other-department-card.component.html',
  styleUrl: './other-department-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OtherDepartmentCardComponent {
  report = input.required<PageReport>();
  metadata = input<Record<string, boolean | number | string | null> | null>(null);
  year = input.required<number>();
  byUnit = input(false);
  /** R0 `isEditor` combined with the report's `canEdit`; never derived from roles here. */
  showEdit = input(false);
  /** The units this report's shared contributions name, already as text (R-RPT-015 *Shared with …*); the page resolves the names. */
  sharedWith = input<string[]>([]);
  edit = output<number>();

  readonly name = computed(() => unitName(this.report()));
  readonly shownValue = computed(() => formatValue(this.report().value, this.metadata()));
  readonly started = computed(() => this.report().status !== 'NOT_STARTED');
  /** "of X (unit target) · P%" in *By unit* mode (R-RPT-015). */
  readonly unitProgress = computed(() => {
    const report = this.report();
    if (!this.byUnit()) return null;
    const percent = report.progress?.percent;
    const target = `of ${formatValue(report.unitTarget, this.metadata())} (unit target)`;
    return percent === null || percent === undefined ? target : `${target} · ${percent}%`;
  });
  readonly sharedLine = computed(() => (this.sharedWith().length > 0 ? `Shared with ${this.sharedWith().join(', ')}` : null));
  readonly date = computed(() => formatDate(this.report().lastSavedAt));
}
