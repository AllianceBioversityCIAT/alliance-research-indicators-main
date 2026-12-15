import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SharedWithMeEntry } from '@shared/interfaces/kpi-reporting.interface';
import { formatDate, formatValue, unitName } from '../../kpi-report-page/report-page.util';
import { StatusChipComponent } from '../status-chip/status-chip.component';

type Metadata = Record<string, boolean | number | string | null>;

// @akili-spec institutional-performance/kpi-reporting T-19 — R-RPT-021 client half, R-RPT-022 (the note), design §2.2, §8.3.
// "Shared with <unit> by other units": what other units already reported with the selected unit, in any status, with that
// report's status chip always shown. Information styling. Nothing here is added to anyone's value (BR-13).
@Component({
  selector: 'app-shared-with-me',
  standalone: true,
  imports: [StatusChipComponent],
  templateUrl: './shared-with-me.component.html',
  styleUrl: './shared-with-me.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SharedWithMeComponent {
  entries = input.required<SharedWithMeEntry[]>();
  /** The selected unit's name, for the title. */
  unit = input.required<string>();
  metadata = input<Metadata | null>(null);

  readonly rows = computed(() =>
    this.entries().map(entry => ({
      entry,
      from: unitName(entry.fromUnit),
      value: formatValue(entry.value, this.metadata()),
      date: formatDate(entry.date)
    }))
  );
}
