import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet, Routes } from '@angular/router';
import InstitutionalIndicatorsShellComponent from './institutional-indicators-shell.component';
import { routes } from '../../../../app.routes';

@Component({ standalone: true, template: '<p data-testid="child">child</p><router-outlet />', imports: [RouterOutlet] })
class ChildStub {}

// @akili-spec institutional-performance/kpi-reporting T-13a — the mockup tab bar over every Institutional Indicators page.
describe('InstitutionalIndicatorsShellComponent', () => {
  const REPORT = '/institutional-indicators/report-kpis';

  async function mountAt(url: string) {
    await TestBed.configureTestingModule({
      imports: [InstitutionalIndicatorsShellComponent],
      providers: [
        provideRouter([
          {
            path: 'institutional-indicators',
            component: ChildStub, // the fixture IS the shell; a second one here would nest under its outlet
            children: [
              { path: 'report-kpis', component: ChildStub },
              { path: 'report-kpis/:year/:kpiYearId', component: ChildStub }
            ]
          }
        ])
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(InstitutionalIndicatorsShellComponent);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders exactly one tab, Report KPIs, linking to the report home', async () => {
    const root = await mountAt(REPORT);
    const tabs = root.querySelectorAll('[data-testid="ii-tabs"] a');
    expect(tabs).toHaveLength(1);
    expect(tabs[0].textContent?.trim()).toBe('Report KPIs');
    expect(tabs[0].getAttribute('href')).toBe(REPORT);
  });

  it.each([REPORT, `${REPORT}/2026/12`])('marks Report KPIs active (class + aria-current) on %s', async url => {
    const root = await mountAt(url);
    const tab = root.querySelector('[data-testid="ii-tabs"] a') as HTMLElement;
    expect(tab.classList.contains('ii-tabs__tab--active')).toBe(true);
    expect(tab.getAttribute('aria-current')).toBe('page');
  });

  it('every tab path is a route nested under the shell in app.routes.ts', () => {
    const shell = routes.flatMap(r => r.children ?? []).find(r => r.path === 'institutional-indicators');
    const childPaths = (shell?.children as Routes).map(c => `/institutional-indicators/${c.path}`);
    for (const tab of new InstitutionalIndicatorsShellComponent().tabs) expect(childPaths).toContain(tab.path);
  });
});
