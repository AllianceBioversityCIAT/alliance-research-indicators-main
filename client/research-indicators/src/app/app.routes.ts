import { Routes } from '@angular/router';
import { piDelegatesGuard } from '@guards/pi-delegates.guard';
import { pooledFundingMonitorGuard } from '@guards/pooled-funding-monitor.guard';
import { rolesGuard } from '@guards/roles.guard';
import { centerAdminGuard } from '@guards/center-admin.guard';
import { odsAdminGuard } from '@guards/ods-admin.guard';
import { appConfigurationGuard } from '@guards/app-configuration.guard';
import { resultExistsResolver } from '@pages/platform/pages/result/resolvers/result-exists.resolver';

// `title` feeds the section header; `pageTitle` is the section name shown in the browser tab.
const createResultData = (pageTitle: string) => ({
  title: 'Result Information',
  pageTitle
});

export const routes: Routes = [
  {
    path: 'room/:id',
    loadComponent: () => import('./pages/room/room.component')
  },
  {
    path: 'fields',
    loadComponent: () => import('./pages/dynamic-fields/dynamic-fields.component')
  },

  {
    path: 'login',
    loadComponent: () => import('./pages/login/login.component')
  },

  {
    path: 'auth',
    loadComponent: () => import('./pages/auth/auth.component')
  },
  {
    path: 'cache-test',
    loadComponent: () => import('./pages/cache-test/cache-test.component')
  },
  {
    path: 'oicr/download/:resultCode',
    loadComponent: () => import('./pages/oicr-download/oicr-download.component').then(m => m.default),
    canMatch: [rolesGuard],
    data: {
      isLoggedIn: true
    }
  },
  {
    path: 'oicr/download',
    loadComponent: () => import('./pages/oicr-download/oicr-download.component').then(m => m.default)
  },
  {
    path: 'reporting',
    loadComponent: () => import('./pages/reporting/reporting.component').then(m => m.default)
  },
  {
    path: 'reports/result/:id',
    loadComponent: () => import('./pages/star-report-viewer/star-report-viewer.component').then(m => m.default),
    canMatch: [rolesGuard],
    data: {
      isLoggedIn: true
    }
  },
  {
    path: '',
    loadComponent: () => import('@platform/platform.component'),
    canMatch: [rolesGuard],
    data: {
      isLoggedIn: true
    },
    children: [
      {
        path: '',
        redirectTo: 'home',
        pathMatch: 'full'
      },
      {
        path: 'indicator/:id',
        loadComponent: () => import('@platform/pages/indicator/indicator.component'),
        data: {
          title: 'Indicator'
        }
      },
      {
        path: 'about-indicators',
        loadComponent: () => import('@platform/pages/about-indicators/about-indicators.component'),
        data: {
          title: 'About indicators'
        }
      },
      {
        path: 'load-results',
        loadComponent: () => import('@platform/pages/load-result/load-result.component')
      },
      {
        path: 'result/:id',
        loadComponent: () => import('@platform/pages/result/result.component'),
        resolve: {
          resultExists: resultExistsResolver
        },
        data: {
          showSectionHeaderActions: true
        },
        children: [
          {
            path: '',
            redirectTo: 'general-information',
            pathMatch: 'full'
          },
          {
            path: 'general-information',
            loadComponent: () => import('@platform/pages/result/pages/general-information/general-information.component'),
            data: createResultData('General information')
          },
          {
            path: 'links-to-result',
            loadComponent: () => import('@platform/pages/result/pages/links-to-result/links-to-result.component'),
            data: createResultData('Links to result')
          },
          {
            path: 'alliance-alignment',
            loadComponent: () => import('@platform/pages/result/pages/alliance-alignment/alliance-alignment.component'),
            data: createResultData('Alliance alignment')
          },
          {
            path: 'pool-funding-alignment',
            loadComponent: () => import('@platform/pages/result/pages/pool-funding-alignment/pool-funding-alignment.component'),
            data: createResultData('Pool funding alignment')
          },
          {
            path: 'partners',
            loadComponent: () => import('@platform/pages/result/pages/partners/partners.component'),
            data: createResultData('Results partners')
          },
          {
            path: 'evidence',
            loadComponent: () => import('@platform/pages/result/pages/evidence/evidence.component'),
            data: createResultData('Evidence')
          },
          {
            path: 'oicr-details',
            loadComponent: () => import('@platform/pages/result/pages/oicr-details/oicr-details.component'),
            data: createResultData('OICR Details')
          },
          {
            path: 'ip-rights',
            loadComponent: () => import('@platform/pages/result/pages/ip-rights/ip-rights.component'),
            data: createResultData('IP rights')
          },
          {
            path: 'capacity-sharing',
            loadComponent: () => import('@platform/pages/result/pages/capacity-sharing/capacity-sharing.component'),
            data: createResultData('CapSharing details')
          },
          {
            path: 'policy-change',
            loadComponent: () => import('@platform/pages/result/pages/policy-change/policy-change.component'),
            data: createResultData('Policy Change details')
          },
          {
            path: 'innovation-details',
            loadComponent: () => import('@platform/pages/result/pages/innovation-details/innovation-details.component'),
            data: createResultData('Innovation details')
          },
          // @akili-spec docs/specs/innovation-use/details-page (T-10 — reachability wiring)
          {
            path: 'innovation-use-details',
            loadComponent: () => import('@platform/pages/result/pages/innovation-use-details/innovation-use-details.component'),
            data: createResultData('Innovation use details')
          },
          {
            path: 'geographic-scope',
            loadComponent: () => import('@platform/pages/result/pages/geographic-scope/geographic-scope.component'),
            data: createResultData('Geographic scope')
          }
        ]
      },

      {
        path: 'home',
        loadComponent: () => import('@platform/pages/home/home.component'),
        data: {
          title: 'Home'
        }
      },
      {
        path: 'projects',
        loadComponent: () => import('@platform/pages/my-projects/my-projects.component'),
        data: {
          title: 'Projects',
          hideBackButton: true
        }
      },
      {
        path: 'results-center',
        loadComponent: () => import('@pages/platform/pages/results-center/results-center.component'),
        data: {
          title: 'Results Center'
        }
      },
      {
        path: 'search-a-result',
        loadComponent: () => import('./pages/platform/pages/search-a-result/search-a-result.component'),
        data: {
          title: 'Results List'
        }
      },
      {
        path: 'project-detail/:id',
        loadComponent: () => import('@platform/pages/project-detail/project-detail.component'),
        data: {
          title: 'Project Detail'
        },
        children: [
          // H59 — `redirectTo: '../'` is not a valid redirect and left a blank page. The parent
          // renders the results table whenever the last segment is `project-results`, so this
          // only has to match; it renders nothing of its own.
          {
            path: 'project-results',
            children: []
          },
          {
            path: 'project-dashboard',
            loadComponent: () =>
              import('@platform/pages/project-detail/components/project-dashboard/project-dashboard.component').then(
                m => m.ProjectDashboardComponent
              ),
            data: {
              title: 'Project Dashboard'
            }
          }
        ]
      },
      {
        path: 'my-pi-delegates',
        loadComponent: () =>
          import('@pages/platform/pages/my-pi-delegates/my-pi-delegates.component').then(m => m.default),
        canMatch: [rolesGuard, piDelegatesGuard],
        data: {
          title: 'My PI Delegates',
          isLoggedIn: true
        }
      },
      {
        path: 'cgiar-portfolio-contribution-monitor',
        loadComponent: () =>
          import('@pages/platform/pages/pooled-funding-monitor/pooled-funding-monitor.component').then(m => m.default),
        canMatch: [rolesGuard, pooledFundingMonitorGuard],
        data: {
          title: 'CGIAR Portfolio Contribution Monitor',
          isLoggedIn: true
        }
      },
      // Old URL of the monitor (renamed from Pooled Funding): keeps bookmarks and shared links working.
      { path: 'pooled-funding-contribution-monitor', redirectTo: 'cgiar-portfolio-contribution-monitor' },
      {
        path: 'about',
        loadComponent: () => import('@platform/pages/about/about.component'),
        data: {
          title: 'About'
        }
      },
      {
        path: 'notifications',
        loadComponent: () => import('@platform/pages/notifications/notifications.component'),
        data: {
          title: 'Notifications'
        }
      },
      {
        path: 'dashboard',
        loadComponent: () => import('@pages/platform/pages/dashboard/dashboard.component'),
        data: {
          title: 'Results Dashboard'
        }
      },
      {
        path: 'whats-new',
        loadComponent: () => import('@platform/pages/whats-new/whats-new.component'),
        data: {
          title: 'Release Notes'
        },
        children: [
          {
            path: '',
            loadComponent: () => import('@platform/pages/whats-new/pages/whats-new-home/whats-new-home.component'),
            data: {
              title: 'Release Notes'
            }
          },
          {
            path: 'details/:id',
            loadComponent: () => import('@platform/pages/whats-new/pages/whats-new-details/whats-new-details.component'),
            data: {
              title: 'Release Notes'
            }
          }
        ]
      },
      {
        path: 'profile',
        loadComponent: () => import('@platform/pages/profile/profile.component'),
        data: {
          title: 'Profile'
        }
      },
      {
        path: 'administration/center-admin/bulk-upload',
        loadComponent: () =>
          import('@platform/pages/administration/center-admin/capacity-bulk-upload/capacity-bulk-upload.component').then(m => m.default),
        canMatch: [centerAdminGuard],
        data: {
          title: 'Bulk upload',
          isLoggedIn: true
        }
      },
      {
        path: 'administration/center-admin/agresso-pool-funding-tag',
        loadComponent: () =>
          import(
            '@platform/pages/administration/center-admin/agresso-pool-funding-tag/agresso-pool-funding-tag.component'
          ).then(m => m.default),
        canMatch: [centerAdminGuard],
        data: {
          title: 'AGRESSO Pool Funding Tag',
          isLoggedIn: true
        }
      },
      {
        path: 'administration/center-admin/sdg-management',
        loadComponent: () => import('@platform/pages/administration/center-admin/sdg-management/sdg-management.component').then(m => m.default),
        canMatch: [centerAdminGuard],
        data: {
          title: 'SDG Management',
          isLoggedIn: true
        }
      },
      {
        path: 'administration/center-admin/bilateral-mapping',
        loadComponent: () => import('@platform/pages/administration/center-admin/bilateral-mapping/bilateral-mapping.component').then(m => m.default),
        canMatch: [centerAdminGuard],
        data: {
          title: 'Bilateral Mapping',
          isLoggedIn: true
        }
      },
      {
        path: 'administration/center-admin/portfolio-management',
        loadComponent: () =>
          import('@platform/pages/administration/center-admin/portfolio-management/portfolio-management.component').then(m => m.default),
        canMatch: [centerAdminGuard],
        data: {
          title: 'Portfolio Management',
          isLoggedIn: true
        }
      },
      // @akili-spec institutional-performance/organizational-structure T-01 — R-ORG-012/013; path must
      // match the sidebar link in alliance-sidebar.component.ts exactly (KZ-017).
      {
        path: 'administration/center-admin/organizational-structure',
        loadComponent: () =>
          import('@platform/pages/administration/center-admin/organizational-structure/organizational-structure.component').then(
            m => m.default
          ),
        canMatch: [centerAdminGuard],
        data: {
          title: 'Organizational Structure',
          isLoggedIn: true
        }
      },
      // @akili-spec institutional-performance/strategy-framework T-11 — R-STF-014/015.
      // Each path equals its sidebar link in alliance-sidebar.component.ts (KZ-017).
      // Placeholder components until T-12 (framework) and T-16 (institutional objectives).
      {
        path: 'administration/ods-admin/framework',
        loadComponent: () =>
          import('@platform/pages/administration/ods-admin/framework/framework.component').then(m => m.default),
        canMatch: [odsAdminGuard],
        data: {
          title: 'Framework',
          isLoggedIn: true
        }
      },
      {
        path: 'administration/ods-admin/institutional-objectives',
        loadComponent: () =>
          import('@platform/pages/administration/ods-admin/institutional-objectives/institutional-objectives.component').then(
            m => m.default
          ),
        canMatch: [odsAdminGuard],
        data: {
          title: 'Institutional Objectives',
          isLoggedIn: true
        }
      },
      // @akili-spec institutional-performance/institutional-indicators T-14 — R-KPI-023. Same guard as the other ODS Admin pages.
      {
        path: 'administration/ods-admin/kpi-setup',
        loadComponent: () => import('@platform/pages/administration/ods-admin/kpi-setup/kpi-setup.component').then(m => m.default),
        canMatch: [odsAdminGuard],
        data: {
          title: 'KPI setup',
          isLoggedIn: true
        }
      },
      // @akili-spec institutional-performance/kpi-reporting T-13 — R-RPT-019 AC.1, D-RPT-9: open to every
      // signed-in user, so NO role guard (the platform shell's auth still applies). Each path must equal the
      // navbar option in alliance-navbar.component.ts exactly (KZ-017; moved from the sidebar by T-13a).
      // T-13a: both pages render inside the Institutional Indicators shell (tab bar); a new tab is a new child.
      {
        path: 'institutional-indicators',
        loadComponent: () =>
          import('@platform/pages/institutional-indicators/institutional-indicators-shell.component').then(m => m.default),
        // The tab bar replaces the platform section header here, as in the mockup.
        data: { hideSectionHeader: true },
        children: [
          {
            path: 'report-kpis',
            loadComponent: () =>
              import('@platform/pages/institutional-indicators/report-kpis/report-kpis.component').then(m => m.default),
            data: {
              title: 'Report KPIs',
              isLoggedIn: true
            }
          },
          {
            path: 'report-kpis/:year/:kpiYearId',
            loadComponent: () =>
              import('@platform/pages/institutional-indicators/report-kpis/kpi-report-page/kpi-report-page.component').then(m => m.default),
            data: {
              title: 'KPI report',
              isLoggedIn: true
            }
          }
        ]
      },
      {
        path: 'administration/configuration/prompt-manager',
        loadComponent: () =>
          import('@platform/pages/administration/configuration/prompt-manager/prompt-manager.component').then(m => m.default),
        canMatch: [appConfigurationGuard],
        data: {
          title: 'Prompt Manager',
          isLoggedIn: true
        }
      },
      // @akili-spec changes/control-lists-global-scope T-01 — D-CLG-7; path must match the sidebar
      // link in alliance-sidebar.component.ts exactly (J-9, KZ-017).
      {
        path: 'administration/configuration/control-lists',
        loadComponent: () =>
          import('@platform/pages/administration/configuration/control-lists/control-lists.component').then(m => m.default),
        canMatch: [appConfigurationGuard],
        data: {
          title: 'Control Lists',
          isLoggedIn: true
        }
      },
      {
        path: 'administration/configuration/variables',
        loadComponent: () =>
          import('@platform/pages/administration/configuration/variable-configuration/variable-configuration.component').then(m => m.default),
        canMatch: [appConfigurationGuard],
        data: {
          title: 'Configuration variables',
          isLoggedIn: true
        }
      }
    ]
  },
  {
    path: '',
    loadComponent: () => import('@landing/landing.component'),
    canMatch: [rolesGuard],
    data: {
      isLoggedIn: false
    },
    children: [
      {
        path: '**',
        redirectTo: '',
        pathMatch: 'full'
      }
    ]
  },
  // H59 — there is no `not-found` route, so redirecting there failed the navigation and
  // rendered a blank page. Signed-out visitors never reach this: the landing route catches them.
  {
    path: '**',
    redirectTo: 'home',
    pathMatch: 'full'
  }
];
