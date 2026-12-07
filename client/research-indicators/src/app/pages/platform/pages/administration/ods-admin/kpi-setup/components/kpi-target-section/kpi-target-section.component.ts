import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { KpiSegmentedComponent, KpiSegmentedOption } from '../kpi-segmented/kpi-segmented.component';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { FormsModule } from '@angular/forms';
import { KpiTargetMode } from '@shared/interfaces/institutional-kpis.interface';

export interface KpiTargetRow {
  orgUnitId: number;
  label: string;
  notInStructure: boolean;
  /** The text in the input. A Yes/No unit holds '1' or '0'. */
  target: string;
  /** Message of a rule on this row's target. */
  error: string | null;
}

// @akili-spec institutional-performance/institutional-indicators T-16 — design §6.4; R-KPI-009.
// "How is the target set?": the mode (offered only when the unit and the unit count allow By unit), one target input per
// contributing unit, and the read-only sum. By unit -> Organization asks for confirmation here, inside the page.
// The unit rows follow the units chosen in the editor; T-17's unit picker replaces how they are chosen, not this section.
@Component({
  selector: 'app-kpi-target-section',
  standalone: true,
  imports: [FormsModule, ButtonModule, InputTextModule, SelectModule, KpiSegmentedComponent],
  templateUrl: './kpi-target-section.component.html',
  styleUrl: './kpi-target-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KpiTargetSectionComponent {
  readonly mode = input.required<KpiTargetMode>();
  /** By unit is offered (unit allows it and there is more than one contributing unit). */
  readonly available = input.required<boolean>();
  readonly rows = input<KpiTargetRow[]>([]);
  /** Display text of the sum (empty when no unit has a target). */
  readonly sumText = input('');
  readonly isBoolean = input(false);
  readonly year = input.required<number>();
  /** The year is read-only (R-KRY-006): the editor feeds it; the select is not in the editor's form, so it disables itself. */
  readonly readOnly = input(false);
  /** `min` of the unit of measure (null: none). A unit target typed below it is raised to it when the field is left. */
  readonly minTarget = input<number | null>(null);

  readonly modeChange = output<KpiTargetMode>();
  readonly unitTargetChange = output<{ orgUnitId: number; value: string }>();

  readonly modeOptions: KpiSegmentedOption[] = [
    { value: 'ORGANIZATION', label: 'Organization target', testId: 'mode-organization' },
    { value: 'BY_UNIT', label: 'Targets by unit', testId: 'mode-by-unit' }
  ];
  readonly confirming = signal(false);
  readonly yesNo = [
    { value: '1', label: 'Yes' },
    { value: '0', label: 'No' }
  ];

  choose(mode: KpiTargetMode): void {
    if (mode === this.mode()) return;
    if (mode === 'ORGANIZATION') {
      // Discarding unit targets needs the confirmation; with none entered there is nothing to lose.
      if (this.rows().some(row => row.target.trim() !== '')) {
        this.confirming.set(true);
        return;
      }
    }
    this.confirming.set(false);
    this.modeChange.emit(mode);
  }

  confirmOrganization(): void {
    this.confirming.set(false);
    this.modeChange.emit('ORGANIZATION');
  }

  keepByUnit(): void {
    this.confirming.set(false);
  }

  /** Blur / Enter: a number below the unit's `min` becomes the `min`. Anything else (above max, decimals, text) is left to the rules. */
  clampToMin(orgUnitId: number, value: string): void {
    const min = this.minTarget();
    const text = value.trim();
    if (this.readOnly() || this.isBoolean() || min === null || !/^-?\d+(\.\d+)?$/.test(text) || Number(text) >= min) return;
    this.unitTargetChange.emit({ orgUnitId, value: String(min) });
  }

  onInput(orgUnitId: number, value: string): void {
    this.unitTargetChange.emit({ orgUnitId, value });
  }
}
