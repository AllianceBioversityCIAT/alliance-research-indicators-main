import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export interface KpiSegmentedOption {
  /** Compared with `value` to find the pressed button. */
  value: string | number | boolean;
  label: string;
  /** A PrimeIcons class, e.g. `pi pi-arrow-up-right`. */
  icon?: string;
  disabled?: boolean;
  /** data-testid of the button. */
  testId?: string;
}

// @akili-spec institutional-performance/institutional-indicators T-16 — visual rework A1 (mock: one joined control).
// One joined segmented control: full width of its cell, 44px, 1px border, buttons share the width, selected = navy.
// Native buttons with aria-pressed (the group is the host). Scoped to the KPI editor: the ods-pressed p-button used by
// Framework is untouched. jsdom cannot judge layout or colour (KZ-017).
@Component({
  selector: 'app-kpi-segmented',
  standalone: true,
  templateUrl: './kpi-segmented.component.html',
  styleUrl: './kpi-segmented.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'group',
    class: 'kpi-segmented',
    '[class.kpi-segmented--empty]': 'empty()',
    '[attr.aria-labelledby]': 'labelledBy() || null',
    '[attr.aria-describedby]': 'describedBy() || null'
  }
})
export class KpiSegmentedComponent {
  readonly options = input.required<KpiSegmentedOption[]>();
  readonly value = input<string | number | boolean | null>(null);
  /** A required control left empty is amber (R-KPI-019): the control's own border, nothing around it. */
  readonly empty = input(false);
  readonly labelledBy = input('');
  readonly describedBy = input('');
  readonly picked = output<string | number | boolean>();

  pick(option: KpiSegmentedOption): void {
    if (option.disabled) return;
    this.picked.emit(option.value);
  }
}
