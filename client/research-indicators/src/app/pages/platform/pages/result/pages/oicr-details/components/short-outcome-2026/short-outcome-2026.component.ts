import { Component, computed, effect, input, WritableSignal } from '@angular/core';
import { TextareaModule } from 'primeng/textarea';
import { TextareaComponent } from '@shared/components/custom-fields/textarea/textarea.component';
import { WordCounterComponent } from '@shared/components/custom-fields/word-counter/word-counter.component';
import { PatchOicr } from '@shared/interfaces/oicr-creation.interface';
import { QuantificationItemData } from '@components/quantification-item/quantification-item.component';

export interface Q4SourceChip {
  label: string;
}

/**
 * OICR Details 2026 — Short Outcome/Impact Statement as four questions.
 * "What outcome or impact was achieved?" is read-only: it is the narrative of each Actual count row,
 * one per line, and always follows them. The Quantification guidance asks users to state the number
 * and unit inside the narrative, so nothing else is added.
 */
@Component({
  selector: 'app-short-outcome-2026',
  standalone: true,
  imports: [TextareaModule, TextareaComponent, WordCounterComponent],
  templateUrl: './short-outcome-2026.component.html'
})
export class ShortOutcome2026Component {
  readonly wordLimit = 25;
  body = input.required<WritableSignal<PatchOicr>>();
  quantifications = input<QuantificationItemData[]>([]);
  disabled = input(false);

  /** Actual count rows that carry a narrative, in order, with their 1-based position. */
  private readonly narrativeRows = computed(() =>
    this.quantifications()
      .map((q, i) => ({ no: i + 1, unit: (q.unit ?? '').trim(), comment: (q.comments ?? '').trim() }))
      .filter(r => r.comment)
  );

  /** The narratives, one per line. */
  readonly autoText = computed(() => this.narrativeRows().map(r => r.comment).join('\n'));

  readonly sourceChips = computed<Q4SourceChip[]>(() =>
    this.narrativeRows().map(r => ({ label: `ACTUAL COUNT # ${r.no}${r.unit ? ' · ' + r.unit : ''}` }))
  );

  readonly q4Value = computed(() => this.body()().outcome_achieved ?? '');
  readonly q4Invalid = computed(() => this.q4Value().trim().length === 0);

  readonly q4Note = computed(() =>
    this.autoText()
      ? 'Taken from the narrative of each measure in Quantification [Actual count]. To change it, edit those narratives below.'
      : 'This answer fills in by itself with the narrative you write for each measure in Quantification [Actual count], below.'
  );

  /** Q4 always follows the Actual count narratives; a hand-edited answer saved earlier is replaced too. */
  private readonly followQuantification = effect(() => {
    const auto = this.autoText();
    const current = this.body()();
    if (this.disabled()) return;
    if ((current.outcome_achieved ?? '') === auto && !current.outcome_achieved_edited) return;
    this.body().update(b => ({ ...b, outcome_achieved: auto, outcome_achieved_edited: false }));
  });
}
