import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';
import {
  KpiUnitChip,
  KpiUnitPickerComponent
} from '../../../../administration/ods-admin/kpi-setup/components/kpi-unit-picker/kpi-unit-picker.component';
import { formatValue } from '../../kpi-report-page/report-page.util';
import { SharedEntryDraft, SharedEntryErrors, emptyDraft } from './shared-contributions.util';

type Metadata = Record<string, boolean | number | string | null>;

// @akili-spec institutional-performance/kpi-reporting T-19 — R-RPT-020 client half, design §2.2, §8.3.
// The "Shared contributions" section of the report form. The form owns the drafts (`drafts` is a two-way model) and the rules; this
// component draws one block per entry with the KPI setup unit picker (chips, search, Browse) and never lets the report's own unit be
// picked (`excludeIds`). `locked` draws the same entries as text. jsdom cannot judge layout or colour (KZ-017).
@Component({
  selector: 'app-shared-contributions-editor',
  standalone: true,
  imports: [FormsModule, ButtonModule, InputTextModule, KpiUnitPickerComponent],
  templateUrl: './shared-contributions-editor.component.html',
  styleUrl: './shared-contributions-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SharedContributionsEditorComponent {
  readonly drafts = model<SharedEntryDraft[]>([]);
  /** One per draft, same order; written by the form when a save is refused. */
  readonly errors = input<SharedEntryErrors[]>([]);
  /** The reporting year's structure (R2 `structure`). */
  readonly options = input<KpiUnitOption[]>([]);
  /** The report's own unit: never pickable (R-RPT-020). */
  readonly ownUnitId = input<number | null>(null);
  readonly year = input.required<number>();
  readonly metadata = input<Metadata | null>(null);
  /** Joint reporting allowed for the KPI-year; false shows the non-joint text. */
  readonly joint = input(true);
  /** Submitted (or read-only): the entries as text, no controls. */
  readonly locked = input(false);

  readonly excluded = computed(() => {
    const own = this.ownUnitId();
    return own === null ? [] : [own];
  });
  readonly addLabel = computed(() => (this.drafts().length === 0 ? 'Add a shared contribution' : 'Add another shared contribution'));
  readonly rows = computed(() =>
    this.drafts().map((draft, index) => ({
      draft,
      index,
      chips: this.chipsOf(draft),
      names: this.chipsOf(draft)
        .map(chip => chip.label)
        .join(', '),
      shown: formatValue(Number(draft.value), this.metadata()),
      error: this.errors()[index] ?? {}
    }))
  );

  private chipsOf(draft: SharedEntryDraft): KpiUnitChip[] {
    const byId = new Map(this.options().map(option => [option.id, option]));
    return draft.orgUnitIds.map(id => {
      const option = byId.get(id);
      return { orgUnitId: id, label: option ? option.acronym || option.name : `Unit ${id}`, notInStructure: option === undefined };
    });
  }

  add(): void {
    this.drafts.update(list => [...list, emptyDraft()]);
  }

  remove(index: number): void {
    this.drafts.update(list => list.filter((_, i) => i !== index));
  }

  patch(index: number, change: Partial<SharedEntryDraft>): void {
    this.drafts.update(list => list.map((draft, i) => (i === index ? { ...draft, ...change } : draft)));
  }
}
