import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { EVIDENCE_MAX_ITEMS, EvidenceDraft, EvidenceErrors, emptyEvidence } from './evidence.util';

// @akili-spec institutional-performance/kpi-reporting T-23 — R-RPT-023 client half, R-RPT-014, design §2.2, §9.
// The "Evidence" section of the report form: links only (file upload is parked, T-21). The form owns the drafts (`drafts` is a
// two-way model) and the rules; this component draws one row per link. A stored link is shown as a link with Remove, a new one as
// two inputs. `locked` draws the links as text-links without controls. Every link opens in a new tab with rel="noopener noreferrer"
// (§9). jsdom cannot judge layout or colour (KZ-017).
@Component({
  selector: 'app-evidence-editor',
  standalone: true,
  imports: [FormsModule, ButtonModule, InputTextModule],
  templateUrl: './evidence-editor.component.html',
  styleUrl: './evidence-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EvidenceEditorComponent {
  readonly drafts = model<EvidenceDraft[]>([]);
  /** One per draft, same order; written by the form when a save is refused. */
  readonly errors = input<EvidenceErrors[]>([]);
  /** Submitted (or read-only): the links as text-links, no controls. */
  readonly locked = input(false);

  readonly max = EVIDENCE_MAX_ITEMS;
  readonly full = computed(() => this.drafts().length >= EVIDENCE_MAX_ITEMS);
  readonly rows = computed(() =>
    this.drafts().map((draft, index) => ({ draft, index, shown: draft.label.trim() || draft.url, error: this.errors()[index] ?? {} }))
  );

  add(): void {
    if (this.full()) return;
    this.drafts.update(list => [...list, emptyEvidence()]);
  }

  remove(index: number): void {
    this.drafts.update(list => list.filter((_, i) => i !== index));
  }

  patch(index: number, change: Partial<EvidenceDraft>): void {
    this.drafts.update(list => list.map((draft, i) => (i === index ? { ...draft, ...change } : draft)));
  }
}
