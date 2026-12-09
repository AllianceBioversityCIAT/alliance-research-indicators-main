// Stats tab, "PRMS status": a donut of the results in PRMS (approved / pending review / rejected),
// with the total in the middle. No SP contribution is not shown: those results never reach PRMS.
// Each legend row picks (or clears) that status as the filter of the "Results sent to CGIAR" list.
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { PfmStatusRef, statusColor } from '@shared/constants/pfm-status-colors';
import { PfmEmptyStateComponent } from '../pfm-empty-state/pfm-empty-state.component';
import { PfmPipeline, PfmSentFilter, PfmSentStatus } from '../../pfm.interfaces';

interface Slice {
  key: string;
  label: string;
  stage: string;
  /** The `status` filter of the sent-results list this slice stands for. */
  filter: PfmSentStatus;
  /** The status the slice stands for: its colour is that status's colour, the same as the table tag. */
  status: PfmStatusRef;
}

/** Order around the donut and in the legend; values come from the pipeline stages. */
export const PFM_PRMS_SLICES: Slice[] = [
  { key: 'approved', label: 'Approved', stage: 'approved', filter: 'approved', status: { prms: 'Approved' } },
  { key: 'pending_review', label: 'Pending QA review', stage: 'pending_review', filter: 'pending_review', status: { prms: 'Pending Review' } },
  { key: 'rejected', label: 'Rejected in QA', stage: 'rejected', filter: 'rejected', status: { prms: 'Rejected' } }
];

/** Donut geometry (SVG user units). */
const R = 48;
const C = 2 * Math.PI * R;

@Component({
  selector: 'app-pfm-prms-status-card',
  imports: [DecimalPipe, PfmEmptyStateComponent],
  templateUrl: './pfm-prms-status-card.component.html',
  host: { class: 'block h-full' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PfmPrmsStatusCardComponent {
  pipeline = input.required<PfmPipeline>();
  /** The list filter currently picked, to highlight its row. */
  selected = input<PfmSentFilter | null>(null);
  pick = output<PfmSentFilter>();

  readonly r = R;
  readonly circumference = C;

  slices = computed(() => {
    const stages = this.pipeline().stages;
    const raw = PFM_PRMS_SLICES.map(s => ({ ...s, value: stages.find(x => x.key === s.stage)?.value ?? 0 }));
    const total = raw.reduce((a, s) => a + s.value, 0);
    let offset = 0;
    return {
      total,
      items: raw.map(s => {
        const share = total ? s.value / total : 0;
        const item = {
          ...s,
          share: Math.round(share * 100),
          fill: statusColor(s.status),
          fg: statusColor(s.status),
          dash: `${share * C} ${C - share * C}`,
          dashOffset: -offset * C,
          aria: `${s.label}: ${s.value} ${s.value === 1 ? 'result' : 'results'} (${Math.round(share * 100)}%)`
        };
        offset += share;
        return item;
      })
    };
  });

  isSelected(status: PfmSentStatus): boolean {
    const sel = this.selected();
    return sel?.kind === 'status' && sel.value === status;
  }

  toFilter(it: { filter: PfmSentStatus; label: string; value: number }): PfmSentFilter {
    return { kind: 'status', value: it.filter, label: it.label, count: it.value };
  }
}
