import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { StatusChipKind } from '@shared/interfaces/kpi-reporting.interface';

// @akili-spec institutional-performance/kpi-reporting T-13 — R-RPT-011, NFR-RPT-005, design §8.2, D-RPT-11.
// Colours come from the --ac-* token pairs in status-chip.component.scss (no hex). The text is what the
// server's completenessChip reads: "Partial · X of N submitted", "Complete · N of N".
@Component({
  selector: 'app-status-chip',
  standalone: true,
  templateUrl: './status-chip.component.html',
  styleUrl: './status-chip.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StatusChipComponent {
  status = input.required<StatusChipKind>();
  /** Submitted units; read by Partial only. */
  submitted = input<number | null>(null);
  /** Contributing units; read by Partial and Complete. */
  total = input<number | null>(null);
  /** T-15: the server's `completenessChip`, shown as is (R-RPT-010: the client shows what the server returns). */
  serverText = input<string | null>(null);

  readonly text = computed(() => {
    const fromServer = this.serverText();
    if (fromServer) return fromServer;
    const total = this.total();
    switch (this.status()) {
      case 'NOT_STARTED':
        return 'Not started';
      case 'DRAFT':
        return 'Draft';
      case 'SUBMITTED':
        return 'Submitted';
      case 'PARTIAL':
        return total === null ? 'Partial' : `Partial · ${this.submitted() ?? 0} of ${total} submitted`;
      case 'COMPLETE':
        return total === null ? 'Complete' : `Complete · ${total} of ${total}`;
    }
  });

  readonly modifier = computed(() => this.status().toLowerCase().replace('_', '-'));
}
