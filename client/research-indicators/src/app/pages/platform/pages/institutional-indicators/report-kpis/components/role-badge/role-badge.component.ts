import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ReportContext } from '@shared/interfaces/kpi-reporting.interface';

// @akili-spec institutional-performance/kpi-reporting T-13 — R-RPT-019 Details: the badge at the top right
// of the page shows the user's editable units (R0 `myUnits`), or "Viewer" when there are none.
@Component({
  selector: 'app-report-role-badge',
  standalone: true,
  template: `<span class="role-badge">{{ text() }}</span>`,
  styles: `
    .role-badge {
      display: inline-flex;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      color: var(--ac-grey-800);
      background-color: var(--ac-grey-100);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RoleBadgeComponent {
  /** R0 data; null while it loads (the badge then reads Viewer). */
  context = input<Pick<ReportContext, 'myUnits'> | null>(null);

  readonly text = computed(() => {
    const units = this.context()?.myUnits ?? [];
    return units.length ? `Editor · ${units.map(u => u.acronym ?? u.name).join(', ')}` : 'Viewer';
  });
}
