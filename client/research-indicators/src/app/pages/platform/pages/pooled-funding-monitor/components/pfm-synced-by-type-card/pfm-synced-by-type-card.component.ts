import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PfmEmptyStateComponent } from '../pfm-empty-state/pfm-empty-state.component';
import { PfmSentFilter, PfmSyncedType } from '../../pfm.interfaces';

/**
 * Stats tab: results already in PRMS by indicator. The longest bar is the type with the most
 * results, so types compare by size. OICRs never appear: they stay in STAR and are not synced.
 * A click picks (or clears) that type as the filter of the "Results sent to CGIAR" list.
 */
@Component({
  selector: 'app-pfm-synced-by-type-card',
  imports: [PfmEmptyStateComponent],
  templateUrl: './pfm-synced-by-type-card.component.html',
  host: { class: 'block h-full' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PfmSyncedByTypeCardComponent {
  types = input.required<PfmSyncedType[]>();
  /** The list filter currently picked, to highlight its row. */
  selected = input<PfmSentFilter | null>(null);
  pick = output<PfmSentFilter>();

  /** The steel blue of the Sync activity scale; the track is the card's neutral background. */
  readonly barFill = 'var(--ac-pfm-ov-bar-type)';

  view = computed(() => {
    const rows = this.types().filter(t => t.synced > 0);
    const max = Math.max(1, ...rows.map(t => t.synced));
    const sel = this.selected();
    return rows.map(t => ({ ...t, width: `${(t.synced / max) * 100}%`, isSelected: sel?.kind === 'type' && sel.value === t.id }));
  });

  toFilter(t: { id: number; name: string; synced: number }): PfmSentFilter {
    return { kind: 'type', value: t.id, label: t.name, count: t.synced };
  }
}
