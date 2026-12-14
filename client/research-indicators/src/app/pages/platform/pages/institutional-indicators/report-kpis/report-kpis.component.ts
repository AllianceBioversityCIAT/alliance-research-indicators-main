import { ChangeDetectionStrategy, Component } from '@angular/core';

// @akili-spec institutional-performance/kpi-reporting T-13 — placeholder so the lazy route resolves.
// The S1 home (R-RPT-012) is T-14's scope.
@Component({
  selector: 'app-report-kpis',
  standalone: true,
  template: `<section class="p-6"><h1 class="section-title">Report KPIs</h1></section>`,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export default class ReportKpisComponent {}
