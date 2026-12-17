import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ReportYearState } from '@shared/interfaces/kpi-reporting.interface';

// @akili-spec institutional-performance/kpi-reporting T-14 — R-RPT-003 year strip, design §2.2.
// The reporting year (Open / Closed), earlier years (Closed, read-only) and the next year (Opens Jan 1, <year>, disabled).
// The tag is text, never colour alone (NFR-RPT-004).
@Component({
  selector: 'app-reporting-year-strip',
  standalone: true,
  imports: [FormsModule, SelectButtonModule],
  template: `
    <div class="year-strip" role="group" aria-label="Reporting year" data-testid="year-strip">
      <span id="yearStripLabel" class="year-strip__label">Reporting year</span>
      <p-selectbutton
        [options]="options()"
        optionLabel="year"
        optionValue="year"
        optionDisabled="notOpen"
        [allowEmpty]="false"
        [ngModel]="selected()"
        (onChange)="yearChange.emit($event.value)"
        ariaLabelledBy="yearStripLabel"
        data-testid="year-select">
        <ng-template #item let-entry>
          <span class="year-strip__year" [attr.data-testid]="'year-' + entry.year">
            <strong>{{ entry.year }}</strong>
            <span class="year-strip__tag" [class.year-strip__tag--open]="entry.state === 'OPEN'" [attr.data-testid]="'year-tag-' + entry.year">{{ tag(entry.state, entry.year) }}</span>
          </span>
        </ng-template>
      </p-selectbutton>
      <span class="year-strip__note" data-testid="year-strip-note">Closed years are read-only.</span>
    </div>
  `,
  styleUrl: './reporting-year-strip.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReportingYearStripComponent {
  readonly years = input.required<{ year: number; state: ReportYearState }[]>();
  readonly selected = input.required<number>();
  readonly yearChange = output<number>();
  /** The next year is listed but cannot be picked. */
  readonly options = computed(() => this.years().map(entry => ({ ...entry, notOpen: entry.state === 'NOT_OPEN' })));

  // Mockup wording: the next year says when it opens (always Jan 1 of that year).
  tag(state: ReportYearState, year: number): string {
    return state === 'OPEN' ? 'Open' : state === 'CLOSED' ? 'Closed' : `Opens Jan 1, ${year}`;
  }
}
