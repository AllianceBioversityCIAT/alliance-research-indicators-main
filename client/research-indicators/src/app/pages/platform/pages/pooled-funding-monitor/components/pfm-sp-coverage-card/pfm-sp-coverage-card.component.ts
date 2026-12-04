// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-11 (R-PFM-007)
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PfmEmptyStateComponent } from '../pfm-empty-state/pfm-empty-state.component';
import { PfmSentFilter, PfmSpCoverage } from '../../pfm.interfaces';

/**
 * Stats tab: results already in PRMS per Science Program, most first. The longest bar is the program
 * with the most; a click picks (or clears) that program as the filter of the "Results sent to CGIAR" list.
 */
@Component({
  selector: 'app-pfm-sp-coverage-card',
  imports: [PfmEmptyStateComponent],
  templateUrl: './pfm-sp-coverage-card.component.html',
  host: { class: 'block h-full' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PfmSpCoverageCardComponent {
  rows = input.required<PfmSpCoverage[]>();
  /** The list filter currently picked, to highlight its row. */
  selected = input<PfmSentFilter | null>(null);
  pick = output<PfmSentFilter>();

  /** The section's dark navy (the same fill the other bars of the tab use for "in PRMS"). */
  readonly barFill = 'var(--ac-pfm-accent-navy)';

  /** Programs with results in PRMS, most first; a bar never shrinks below 3% so a small one stays visible. */
  view = computed(() => {
    const rows = this.rows()
      .filter(r => r.synced > 0)
      .sort((a, b) => b.synced - a.synced || a.code.localeCompare(b.code));
    const max = Math.max(1, ...rows.map(r => r.synced));
    const sel = this.selected();
    return rows.map(r => ({
      ...r,
      label: `${r.code} — ${r.name}`,
      width: `${Math.max(3, (r.synced / max) * 100)}%`,
      isSelected: sel?.kind === 'sp' && sel.value === r.code
    }));
  });

  toFilter(r: { code: string; label: string; synced: number }): PfmSentFilter {
    return { kind: 'sp', value: r.code, label: r.label, count: r.synced };
  }
}
