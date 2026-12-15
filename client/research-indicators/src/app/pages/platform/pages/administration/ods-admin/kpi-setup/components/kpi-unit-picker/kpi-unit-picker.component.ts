import { afterRenderEffect, ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { AutoComplete, AutoCompleteModule } from 'primeng/autocomplete';
import { ButtonModule } from 'primeng/button';
import { KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';
import { KpiUnitSuggestion, KpiUnitType, KpiUnitView, suggestUnits, unitView } from '../../kpi-unit.util';
import { UnitBrowseDialogComponent } from '../unit-browse-dialog/unit-browse-dialog.component';

/** A picked unit as the editor knows it. `notInStructure`: stored, but missing from the KPI year's structure (R-KPI-012). */
export interface KpiUnitChip {
  orgUnitId: number;
  label: string;
  notInStructure: boolean;
}

// @akili-spec institutional-performance/institutional-indicators T-17 — design §6.5; R-KPI-012, NFR-KPI-004.
// Contributing-unit picker: chips, type-ahead over the year's structure, and Browse (a tree dialog). The selection lives in
// the editor; this component only reports the new list of unit ids. Only units of the year's structure can be added;
// a stored unit missing from it is shown struck through with the reason, and stays removable.
// p-autoComplete multiple with the chips in our own list, as the staff picker does. jsdom cannot judge focus rings (KZ-017).
@Component({
  selector: 'app-kpi-unit-picker',
  standalone: true,
  imports: [AutoCompleteModule, ButtonModule, UnitBrowseDialogComponent],
  templateUrl: './kpi-unit-picker.component.html',
  styleUrl: './kpi-unit-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KpiUnitPickerComponent {
  private readonly host = inject(ElementRef<HTMLElement>);

  /** The units of the KPI year's structure (K10). */
  readonly options = input<KpiUnitOption[]>([]);
  /** The picked units, in order. */
  readonly chips = input<KpiUnitChip[]>([]);
  readonly year = input.required<number>();
  readonly inputId = input('kpiUnits');
  /** A required field left empty is amber (R-KPI-019). */
  readonly empty = input(false);
  /** The label row (label, red *, aside) and the count at its right live here so the count can sit on that row. */
  readonly label = input('');
  readonly aside = input('');
  readonly required = input(false);
  /** Units that can never be picked, in the search or in Browse (T-19: a report's own unit). KPI setup leaves it empty. */
  readonly excludeIds = input<number[]>([]);
  readonly valueChange = output<number[]>();

  readonly hintId = computed(() => `${this.inputId()}Hint`);
  readonly ids = computed(() => this.chips().map(chip => chip.orgUnitId));
  readonly countText = computed(() => (this.chips().length === 0 ? 'None selected' : `${this.chips().length} selected`));
  /** Two-line view of each chip. A stored unit the year's structure no longer holds has no option: its label stands alone. */
  readonly views = computed<(KpiUnitView & { chip: KpiUnitChip })[]>(() => {
    const byId = new Map(this.options().map(option => [option.id, option]));
    return this.chips().map(chip => {
      const option = byId.get(chip.orgUnitId);
      const view: KpiUnitView = option ? unitView(option, byId) : { title: chip.label, sub: '', type: 'unit' };
      return { ...view, chip };
    });
  });
  readonly suggestions = signal<KpiUnitSuggestion[]>([]);
  readonly browsing = signal(false);
  private readonly box = viewChild(AutoComplete);

  constructor() {
    // afterRenderEffect, as the staff picker: the autocomplete renders its input after this component's first pass.
    afterRenderEffect(() => {
      this.chips();
      const input = this.host.nativeElement.querySelector(`[id="${this.inputId()}"]`);
      input?.setAttribute('aria-describedby', this.hintId());
      this.flattenEmptyListbox();
    });
  }

  /**
   * PrimeNG 19 multiple mode hard-codes `ul[role=listbox] > li[role=option] > input`. The chips live in our own list, so that listbox never
   * holds an option: it is a nameless listbox (aria-input-field-name) whose single "option" holds the focusable search input (nested-interactive).
   * The two wrappers are dropped from the tree (role=none); the input keeps its combobox role, its label and its focus. T-20a.
   */
  private flattenEmptyListbox(): void {
    const list = this.host.nativeElement.querySelector('.p-autocomplete-input-multiple');
    list?.setAttribute('role', 'none');
    list?.removeAttribute('aria-orientation');
    this.host.nativeElement.querySelector('.p-autocomplete-input-chip')?.setAttribute('role', 'none');
  }

  typeClass(type: KpiUnitType): string {
    return `kpi-type kpi-type--${type}`;
  }

  search(query: string): void {
    this.suggestions.set(suggestUnits(this.options(), query, new Set([...this.ids(), ...this.excludeIds()])));
  }

  /** A suggestion click. Only a unit of the year's structure becomes a chip. */
  pick(value: unknown): void {
    const id = (value as KpiUnitSuggestion | null)?.id;
    if (typeof id === 'number' && !this.excludeIds().includes(id) && this.options().some(option => option.id === id) && !this.ids().includes(id)) {
      this.valueChange.emit([...this.ids(), id]);
    }
    // Multiple mode stores the pick on the autocomplete. The chips live in our list.
    this.box()?.writeValue([]);
  }

  /** Enter on typed text that is not a suggestion must not become a chip. */
  onSearchKey(event: Event): void {
    if (!(event instanceof KeyboardEvent) || event.key !== 'Enter') return;
    const input = event.target;
    if (input instanceof HTMLInputElement) input.value = '';
  }

  remove(orgUnitId: number): void {
    this.valueChange.emit(this.ids().filter(id => id !== orgUnitId));
  }

  browse(): void {
    this.browsing.set(true);
  }

  onBrowse(ids: number[]): void {
    this.valueChange.emit(ids);
  }
}
