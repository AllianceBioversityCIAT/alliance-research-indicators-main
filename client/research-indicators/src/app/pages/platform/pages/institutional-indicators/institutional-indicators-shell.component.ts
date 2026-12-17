import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

export interface InstitutionalIndicatorsTab {
  label: string;
  /** Absolute path; a tab stays active on every route nested under it. */
  path: string;
}

/**
 * @akili-spec institutional-performance/kpi-reporting T-13a — R-RPT-019, mockup sub-navigation.
 * Every Institutional Indicators page renders inside this shell, under one tab bar. Only *Report KPIs* exists
 * today; a future section (e.g. the mockup's *Dashboard*) is one more entry in `tabs` plus a child route.
 */
@Component({
  selector: 'app-institutional-indicators-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <nav class="ii-tabs" aria-label="Institutional Indicators" data-testid="ii-tabs">
      @for (tab of tabs; track tab.path) {
        <a
          class="ii-tabs__tab"
          [routerLink]="tab.path"
          routerLinkActive="ii-tabs__tab--active"
          #rla="routerLinkActive"
          [attr.aria-current]="rla.isActive ? 'page' : null"
          [attr.data-testid]="'ii-tab-' + tab.path">
          {{ tab.label }}
        </a>
      }
    </nav>
    <router-outlet />
  `,
  styleUrl: './institutional-indicators-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export default class InstitutionalIndicatorsShellComponent {
  readonly tabs: InstitutionalIndicatorsTab[] = [{ label: 'Report KPIs', path: '/institutional-indicators/report-kpis' }];
}
