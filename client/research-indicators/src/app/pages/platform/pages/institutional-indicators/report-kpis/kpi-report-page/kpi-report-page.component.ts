import { ChangeDetectionStrategy, Component } from '@angular/core';

// @akili-spec institutional-performance/kpi-reporting T-13 — placeholder so the lazy route resolves.
// The S2 KPI page (R-RPT-013…015) is T-15's scope.
@Component({
  selector: 'app-kpi-report-page',
  standalone: true,
  template: `<section class="p-6"><h1 class="section-title">KPI report</h1></section>`,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export default class KpiReportPageComponent {}
