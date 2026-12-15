import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { SelectorUnit } from '@shared/interfaces/kpi-reporting.interface';
import { selectorOptions } from '../../report-home.util';

// @akili-spec institutional-performance/kpi-reporting T-14 — R-RPT-012 Department selector, design §2.2.
// Lists All departments and units, the user's editable units ("– my department") first, then the rest. Picking a unit the
// user cannot edit shows it read-only (D-11): this control only picks, it never decides a write.
@Component({
  selector: 'app-department-selector',
  standalone: true,
  imports: [FormsModule, SelectModule],
  template: `
    <div class="department-selector">
      <label for="reportDepartment" class="label">Department</label>
      <p-select
        inputId="reportDepartment"
        [options]="options()"
        optionLabel="label"
        optionValue="value"
        [ngModel]="selected() ?? 0"
        (onChange)="unitChange.emit($event.value === 0 ? null : $event.value)"
        appendTo="body"
        styleClass="w-full min-w-[260px]"
        ariaLabel="Department"
        data-testid="department-select">
      </p-select>
      <span class="department-selector__hint">Cards and table show the selected department</span>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .department-selector {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .department-selector__hint {
      font-size: 13px;
      color: var(--ac-grey-800);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DepartmentSelectorComponent {
  readonly units = input.required<SelectorUnit[]>();
  /** The selected unit id; null = all departments and units. */
  readonly selected = input<number | null>(null);
  readonly unitChange = output<number | null>();

  readonly options = computed(() => selectorOptions(this.units()));
}
