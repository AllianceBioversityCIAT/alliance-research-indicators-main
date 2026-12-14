import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  Renderer2,
  signal
} from '@angular/core';
import { CacheService } from '@services/cache/cache.service';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { TooltipModule } from 'primeng/tooltip';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { S3ImageUrlPipe } from '@shared/pipes/s3-image-url.pipe';
import { RolesService } from '@services/cache/roles.service';
import { ActionsService } from '@services/actions.service';
import { AccountSidebarOption, AdministrationNavChild, AdministrationNavGroup } from '@interfaces/administration-nav.interface';
import { ApiService } from '@services/api.service';
import { PoolFundingFlagsService } from '@shared/services/pool-funding-flags.service';
import { filter } from 'rxjs/operators';
import { Subscription } from 'rxjs';

@Component({
  selector: 'alliance-sidebar',
  imports: [RouterModule, CommonModule, TooltipModule, S3ImageUrlPipe],
  templateUrl: './alliance-sidebar.component.html',
  styleUrl: './alliance-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AllianceSidebarComponent implements OnInit, AfterViewInit, OnDestroy {
  cache = inject(CacheService);
  allModalsService = inject(AllModalsService);
  rolesService = inject(RolesService);
  actions = inject(ActionsService);
  private readonly api = inject(ApiService);
  private readonly poolFundingFlags = inject(PoolFundingFlagsService);

  /**
   * My PI Delegates only makes sense for someone who is the PI of a project or
   * a delegate on one — or an admin, who administers them all; for everyone else
   * the whole section stays hidden.
   * Answered by a boolean endpoint so no page pays for the enriched list.
   */
  readonly canSeePiDelegates = signal(false);
  private readonly router = inject(Router);
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly renderer = inject(Renderer2);
  private readonly cdr = inject(ChangeDetectorRef);
  private documentClickUnlisten?: () => void;
  private routerEventsSub?: Subscription;

  resourceOptions = [
    { icon: 'pi-file', label: 'About Indicators', link: '/about-indicators', disabled: false },
    { icon: 'pi-exclamation-circle transform scale-y-[-1]', label: 'About the Tool', link: '1', underConstruction: true, hide: true },
    { icon: 'pi-external-link', label: 'Other Reporting Tools', link: '45', underConstruction: true, hide: true }
  ];

  // ─── Principal Investigator options (R-UI-001 / design §9) ──────────────────
  // Flat, direct links (no collapsible parent). Rendered only when
  // each option's own condition; the section renders when the list is non-empty.
  // @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor T-10 (DD-PFM-11/12)
  piOptions(): AdministrationNavChild[] {
    const options: AdministrationNavChild[] = [];
    if (this.canSeePiDelegates()) {
      options.push({ label: 'My PI Delegates', link: '/my-pi-delegates', icon: 'pi-users', iconSize: '13px' });
    }
    // Same audience as My PI Delegates, plus every non-Contributor role (see pooledFundingMonitorGuard).
    if ((this.rolesService.canAccessPooledFundingMonitor() || this.canSeePiDelegates()) && this.poolFundingFlags.sectionEnabled()) {
      options.push({
        label: 'CGIAR Portfolio Contribution Monitor',
        link: '/cgiar-portfolio-contribution-monitor',
        icon: 'pi-chart-bar',
        iconSize: '13px'
      });
    }
    return options;
  }

  /**
   * @akili-spec institutional-performance/kpi-reporting T-13 — R-RPT-019 AC.1, D-RPT-9.
   * A top-level group for EVERY signed-in user: it is deliberately not behind `canAccessOdsAdmin()` or any
   * other role check (design §2.2, P-14). The link equals the route path in app.routes.ts (KZ-017).
   */
  institutionalIndicatorGroups(): AdministrationNavGroup[] {
    return [
      {
        id: 'institutional-indicators',
        label: 'Institutional Indicators',
        icon: 'pi-chart-line',
        children: [
          {
            label: 'Report KPIs',
            link: '/institutional-indicators/report-kpis',
            icon: 'pi-file-edit',
            iconSize: '13px'
          }
        ]
      }
    ];
  }

  administrationGroups(): AdministrationNavGroup[] {
    const groups: AdministrationNavGroup[] = [];
    if (this.rolesService.canAccessCenterAdmin()) {
      groups.push({
        id: 'center-admin',
        label: 'Center admin',
        icon: 'pi-id-card',
        children: [
          { label: 'Bulk upload', link: '/administration/center-admin/bulk-upload', s3Image: 'images/brain.png' },
          {
            label: 'SDG Management',
            link: '/administration/center-admin/sdg-management',
            icon: 'pi-bullseye',
            iconSize: '13px'
          },
          {
            label: 'Bilateral Mapping',
            link: '/administration/center-admin/bilateral-mapping',
            icon: 'pi-sitemap',
            iconSize: '13px'
          },
          {
            label: 'Portfolio Management',
            link: '/administration/center-admin/portfolio-management',
            icon: 'pi-briefcase',
            iconSize: '13px'
          },
          // @akili-spec institutional-performance/organizational-structure T-01 — R-ORG-013: its own
          // flat item right after Portfolio Management (never nested inside it). The link must equal
          // the route path in app.routes.ts exactly (KZ-017).
          {
            label: 'Organizational Structure',
            link: '/administration/center-admin/organizational-structure',
            icon: 'pi-sitemap',
            iconSize: '13px'
          }
        ]
      });
    }
    // @akili-spec institutional-performance/strategy-framework T-11 — R-STF-015.
    // After Center admin, before System admin. Each link equals its route path (KZ-017).
    if (this.rolesService.canAccessOdsAdmin()) {
      groups.push({
        id: 'ods-admin',
        label: 'ODS Admin',
        icon: 'pi-shield',
        children: [
          {
            label: 'Framework',
            link: '/administration/ods-admin/framework',
            icon: 'pi-sitemap',
            iconSize: '13px'
          },
          {
            label: 'Institutional Objectives',
            link: '/administration/ods-admin/institutional-objectives',
            icon: 'pi-flag',
            iconSize: '13px'
          },
          // @akili-spec institutional-performance/institutional-indicators T-14 — R-KPI-024: third item, after
          // Institutional Objectives. The link equals the route path in app.routes.ts (KZ-017).
          {
            label: 'KPI setup',
            link: '/administration/ods-admin/kpi-setup',
            icon: 'pi-sliders-h',
            iconSize: '13px'
          }
        ]
      });
    }
    if (this.rolesService.canAccessAppConfiguration()) {
      groups.push({
        id: 'system-admin',
        label: 'System admin',
        s3Image: 'icons/graph.svg',
        iconSize: '15.5px',
        children: [
          {
            label: 'Environment variables',
            link: '/administration/configuration/variables',
            icon: 'pi-database',
            iconSize: '13px'
          },
          {
            label: 'Prompt Manager',
            link: '/administration/configuration/prompt-manager',
            icon: 'pi-sparkles',
            iconSize: '13px'
          },
          // @akili-spec changes/control-lists-global-scope T-01 — D-CLG-7: lists are system-wide
          // settings, so the item lives under System admin; the route uses the same guard
          // (`appConfigurationGuard`) so menu visibility and route access stay identical.
          {
            label: 'Control Lists',
            link: '/administration/configuration/control-lists',
            icon: 'pi-list',
            iconSize: '13px'
          }
        ]
      });
    }
    return groups;
  }

  administrationGroupExpanded = signal<Record<string, boolean>>({});
  administrationFlyoutGroupId = signal<string | null>(null);

  accountOptions: AccountSidebarOption[] = [
    {
      icon: 'pi-comments',
      label: 'Ask for Help',
      underConstruction: false,
      hide: false,
      action: () => this.allModalsService.openModal('askForHelp')
    },
    {
      icon: 'pi-sign-out',
      label: 'Log out',
      hide: false,
      action: () => void this.actions.logOut(),
      logout: true
    }
  ];

  innerWidth = 0;

  ngOnInit() {
    this.innerWidth = globalThis.innerWidth;

    if ((this.innerWidth <= 1200 || this.cache.hasSmallScreen()) && !this.cache.isSidebarCollapsed()) {
      this.cache.toggleSidebar();
    }

    this.routerEventsSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(() => this.cdr.markForCheck());

    void this.loadPiDelegatesVisibility();
  }

  /** Asks once whether this user manages any project; hides the section if not. */
  private async loadPiDelegatesVisibility(): Promise<void> {
    try {
      const userId = this.cache.dataCache()?.user?.sec_user_id;
      if (userId == null) return;

      // Admins administer every project's delegations, so they ask with scope='all'
      // (@akili-spec docs/specs/changes/my-pi-delegates-admin-scope).
      const res = await this.api.GET_PiDelegateAccess(Number(userId), this.rolesService.isAdmin() ? 'all' : undefined);
      this.canSeePiDelegates.set(!!res.data?.has_access);
    } catch {
      // A failed check keeps the section hidden — no entry point to an empty module.
      this.canSeePiDelegates.set(false);
    } finally {
      this.cdr.markForCheck();
    }
  }

  toggleSidebarAndResize(): void {
    this.closeAdministrationFlyout();
    this.cache.toggleSidebar();

    setTimeout(() => {
      globalThis.dispatchEvent(new Event('resize'));
    }, 150);
  }

  ngAfterViewInit(): void {
    this.documentClickUnlisten = this.renderer.listen('document', 'click', (event: Event) => {
      const openId = this.administrationFlyoutGroupId();
      if (!openId || !this.cache.isSidebarCollapsed()) return;
      const root = this.hostEl.nativeElement;
      const target = event.target as Node | null;
      if (!target) return;
      const panel = root.querySelector('.admin-center-admin-flyout');
      const insidePanel = panel?.contains(target) ?? false;
      let insideTrigger = false;
      for (const btn of root.querySelectorAll('button.admin-parent--collapsed')) {
        if (btn.contains(target)) insideTrigger = true;
      }
      if (!insidePanel && !insideTrigger) {
        this.administrationFlyoutGroupId.set(null);
        this.cdr.markForCheck();
      }
    });
  }

  ngOnDestroy(): void {
    this.documentClickUnlisten?.();
    this.routerEventsSub?.unsubscribe();
  }

  toggleAdministrationFlyout(groupId: string, event: Event): void {
    if (!this.cache.isSidebarCollapsed()) return;
    event.stopPropagation();
    const cur = this.administrationFlyoutGroupId();
    this.administrationFlyoutGroupId.set(cur === groupId ? null : groupId);
  }

  closeAdministrationFlyout(): void {
    this.administrationFlyoutGroupId.set(null);
    this.cdr.markForCheck();
  }

  private effectiveAdministrationGroupExpanded(groupId: string): boolean {
    const v = this.administrationGroupExpanded()[groupId];
    if (v !== undefined) return v;
    return !this.cache.isSidebarCollapsed();
  }

  toggleAdministrationGroup(groupId: string): void {
    const next = !this.effectiveAdministrationGroupExpanded(groupId);
    this.administrationGroupExpanded.update(prev => ({
      ...prev,
      [groupId]: next
    }));
  }

  isAdministrationGroupExpanded(groupId: string): boolean {
    return this.effectiveAdministrationGroupExpanded(groupId);
  }

  visibleAdministrationChildren(group: AdministrationNavGroup): AdministrationNavChild[] {
    return group.children.filter(c => !c.hide);
  }
}
