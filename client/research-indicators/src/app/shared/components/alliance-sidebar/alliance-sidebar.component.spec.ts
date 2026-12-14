import { ChangeDetectorRef, Renderer2 } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, NavigationEnd, Router, UrlTree, provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AllianceSidebarComponent } from './alliance-sidebar.component';
import { AdministrationNavGroup } from '@interfaces/administration-nav.interface';
import { CacheService } from '@services/cache/cache.service';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { RolesService } from '@services/cache/roles.service';
import { ActionsService } from '@services/actions.service';
import { ApiService } from '@services/api.service';
import { PoolFundingFlagsService } from '@shared/services/pool-funding-flags.service';

// The sidebar asks a boolean endpoint whether to show My PI Delegates.
class MockApiService {
  hasAccess = true;
  GET_PiDelegateAccess = jest.fn(async () => ({
    successfulRequest: true,
    data: { has_access: this.hasAccess }
  }));
}

describe('AllianceSidebarComponent', () => {
  let component: AllianceSidebarComponent;
  let fixture: ComponentFixture<AllianceSidebarComponent>;

  beforeEach(async () => {
    const mockCacheService = {
      hasSmallScreen: jest.fn().mockReturnValue(false),
      isSidebarCollapsed: jest.fn().mockReturnValue(false),
      // D-imp-14: the template binds the sidebar's marginTop to this measured signal.
      navbarHeight: jest.fn().mockReturnValue(70),
      toggleSidebar: jest.fn(),
      // the sidebar reads the signed-in user to ask about PI-delegate access
      dataCache: jest.fn().mockReturnValue({ user: { sec_user_id: 99 } })
    } as unknown as CacheService;
    const mockAllModalsService = {
      openModal: jest.fn()
    } as unknown as AllModalsService;
    const mockRolesService = {
      canAccessCenterAdmin: jest.fn().mockReturnValue(false),
      canAccessAppConfiguration: jest.fn().mockReturnValue(false),
      canAccessOdsAdmin: jest.fn().mockReturnValue(false),
      // Admins ask the access endpoint with scope='all' — see the scope test below.
      isAdmin: jest.fn().mockReturnValue(false),
      canAccessPooledFundingMonitor: jest.fn().mockReturnValue(false)
    } as unknown as RolesService;
    const mockActionsService = {
      logOut: jest.fn()
    } as unknown as ActionsService;
    await TestBed.configureTestingModule({
      imports: [AllianceSidebarComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: new Map() },
            params: of({})
          }
        },
        { provide: CacheService, useValue: mockCacheService },
        { provide: AllModalsService, useValue: mockAllModalsService },
        { provide: RolesService, useValue: mockRolesService },
        { provide: ActionsService, useValue: mockActionsService },
        { provide: ApiService, useClass: MockApiService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AllianceSidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should include Bilateral Mapping in center-admin children when user can access center admin', () => {
    const roles = TestBed.inject(RolesService) as unknown as { canAccessCenterAdmin: jest.Mock; canAccessOdsAdmin: jest.Mock };
    roles.canAccessCenterAdmin.mockReturnValue(true);
    const centerAdmin = component.administrationGroups().find(g => g.id === 'center-admin');
    expect(centerAdmin).toBeTruthy();
    const bilateral = centerAdmin?.children.find(c => c.link === '/administration/center-admin/bilateral-mapping');
    expect(bilateral).toEqual({
      label: 'Bilateral Mapping',
      link: '/administration/center-admin/bilateral-mapping',
      icon: 'pi-sitemap',
      iconSize: '13px'
    });
  });

  it('should hide center-admin group when user cannot access center admin', () => {
    const roles = TestBed.inject(RolesService) as unknown as { canAccessCenterAdmin: jest.Mock; canAccessOdsAdmin: jest.Mock };
    roles.canAccessCenterAdmin.mockReturnValue(false);
    const centerAdmin = component.administrationGroups().find(g => g.id === 'center-admin');
    expect(centerAdmin).toBeUndefined();
  });

  it('should set innerWidth and collapse sidebar on small screen when not collapsed', () => {
    const cache = TestBed.inject(CacheService) as any;
    cache.hasSmallScreen.mockReturnValue(true);
    cache.isSidebarCollapsed.mockReturnValue(false);
    component.ngOnInit();
    expect(component.innerWidth).toBe(globalThis.innerWidth);
    expect(cache.toggleSidebar).toHaveBeenCalled();
  });

  it('should not collapse sidebar if already collapsed', () => {
    const cache = TestBed.inject(CacheService) as any;
    cache.hasSmallScreen.mockReturnValue(true);
    cache.isSidebarCollapsed.mockReturnValue(true);
    (cache.toggleSidebar as jest.Mock).mockClear();
    component.ngOnInit();
    expect(cache.toggleSidebar).not.toHaveBeenCalled();
  });

  it('should not toggle on large screen when hasSmallScreen is false', () => {
    const cache = TestBed.inject(CacheService) as any;
    const originalWidth = globalThis.innerWidth;
    Object.defineProperty(globalThis, 'innerWidth', { value: 1600, configurable: true });
    cache.hasSmallScreen.mockReturnValue(false);
    cache.isSidebarCollapsed.mockReturnValue(false);
    (cache.toggleSidebar as jest.Mock).mockClear();
    component.ngOnInit();
    expect(cache.toggleSidebar).not.toHaveBeenCalled();
    Object.defineProperty(globalThis, 'innerWidth', { value: originalWidth, configurable: true });
  });

  it('should open ask for help modal via account options action', () => {
    const modals = TestBed.inject(AllModalsService) as any;
    const action = component.accountOptions.find(o => !!o.action && o.label === 'Ask for Help')!.action as Function;
    action();
    expect(modals.openModal).toHaveBeenCalledWith('askForHelp');
  });

  it('should toggle sidebar and dispatch resize on toggleSidebarAndResize', fakeAsync(() => {
    const cache = TestBed.inject(CacheService) as any;
    const dispatchSpy = jest.spyOn(globalThis, 'dispatchEvent');
    component.administrationFlyoutGroupId.set('center-admin');
    component.toggleSidebarAndResize();
    expect(component.administrationFlyoutGroupId()).toBeNull();
    expect(cache.toggleSidebar).toHaveBeenCalled();
    tick(150);
    expect(dispatchSpy).toHaveBeenCalledWith(expect.any(Event));
    dispatchSpy.mockRestore();
  }));

  it('should call logOut when log out account action runs', () => {
    const actions = TestBed.inject(ActionsService) as any;
    const logOutOption = component.accountOptions.find(o => o.logout);
    expect(logOutOption).toBeDefined();
    (logOutOption!.action as () => void)();
    expect(actions.logOut).toHaveBeenCalled();
  });

  it('should toggle administration group expansion state', () => {
    expect(component.isAdministrationGroupExpanded('center-admin')).toBe(true);
    component.toggleAdministrationGroup('center-admin');
    expect(component.isAdministrationGroupExpanded('center-admin')).toBe(false);
    component.toggleAdministrationGroup('center-admin');
    expect(component.isAdministrationGroupExpanded('center-admin')).toBe(true);
  });

  it('should default administration groups expanded when sidebar is open, collapsed when sidebar is narrow', () => {
    expect(component.isAdministrationGroupExpanded('unknown-id')).toBe(true);
    const cache = TestBed.inject(CacheService) as any;
    cache.isSidebarCollapsed.mockReturnValue(true);
    expect(component.isAdministrationGroupExpanded('unknown-id')).toBe(false);
    component.toggleAdministrationGroup('unknown-id');
    expect(component.isAdministrationGroupExpanded('unknown-id')).toBe(true);
  });

  it('should filter hidden children in visibleAdministrationChildren', () => {
    const group: AdministrationNavGroup = {
      id: 'g',
      label: 'G',
      icon: 'pi-test',
      children: [
        { label: 'Hidden', link: '/h', icon: 'pi-x', hide: true },
        { label: 'Visible', link: '/v', icon: 'pi-check' }
      ]
    };
    const visible = component.visibleAdministrationChildren(group);
    expect(visible).toHaveLength(1);
    expect(visible[0].label).toBe('Visible');
  });

  // ─── Module visibility: the section only exists for PIs and delegates ────────

  it('renders the PI section when the user manages at least one project', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.canSeePiDelegates()).toBe(true);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('PRINCIPAL INVESTIGATOR');
    expect(fixture.nativeElement.querySelector('a[href="/my-pi-delegates"]')).not.toBeNull();
  });

  it('hides the whole PI section when no PI option is visible (negative discriminator)', async () => {
    (TestBed.inject(ApiService) as unknown as MockApiService).hasAccess = false;

    const f = TestBed.createComponent(AllianceSidebarComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();

    expect(f.componentInstance.canSeePiDelegates()).toBe(false);
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('PRINCIPAL INVESTIGATOR');
    expect(f.nativeElement.querySelector('a[href="/my-pi-delegates"]')).toBeNull();
  });

  // @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor T-10 (R-PFM-001, DD-PFM-11/12)
  describe('CGIAR Portfolio Contribution Monitor entry', () => {
    const MONITOR_HREF = 'a[href="/cgiar-portfolio-contribution-monitor"]';

    async function render(opts: { piAccess: boolean; monitorAccess: boolean; flagOn?: boolean; collapsed?: boolean }) {
      (TestBed.inject(ApiService) as unknown as MockApiService).hasAccess = opts.piAccess;
      (TestBed.inject(RolesService) as unknown as { canAccessPooledFundingMonitor: jest.Mock }).canAccessPooledFundingMonitor.mockReturnValue(
        opts.monitorAccess
      );
      (TestBed.inject(CacheService) as unknown as { isSidebarCollapsed: jest.Mock }).isSidebarCollapsed.mockReturnValue(!!opts.collapsed);
      TestBed.inject(PoolFundingFlagsService).sectionEnabled.set(opts.flagOn ?? true);
      const f = TestBed.createComponent(AllianceSidebarComponent);
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      return f.nativeElement as HTMLElement;
    }

    it('(a) PI-delegate access + admin role shows both items, monitor second', async () => {
      const el = await render({ piAccess: true, monitorAccess: true });
      expect(el.textContent).toContain('PRINCIPAL INVESTIGATOR');
      const hrefs = Array.from(el.querySelectorAll('a.option')).map(a => a.getAttribute('href'));
      expect(hrefs.indexOf('/my-pi-delegates')).toBeGreaterThanOrEqual(0);
      expect(hrefs.indexOf('/cgiar-portfolio-contribution-monitor')).toBe(hrefs.indexOf('/my-pi-delegates') + 1);
      expect(el.textContent).toContain('CGIAR Portfolio Contribution Monitor');
    });

    it('(b) no PI-delegate access + admin role shows the section with the monitor only', async () => {
      const el = await render({ piAccess: false, monitorAccess: true });
      expect(el.textContent).toContain('PRINCIPAL INVESTIGATOR');
      expect(el.querySelector(MONITOR_HREF)).not.toBeNull();
      expect(el.textContent).toContain('CGIAR Portfolio Contribution Monitor');
      expect(el.querySelector('a[href="/my-pi-delegates"]')).toBeNull();
    });

    it('(b) also renders the monitor in the collapsed sidebar', async () => {
      const el = await render({ piAccess: false, monitorAccess: true, collapsed: true });
      expect(el.querySelector(MONITOR_HREF)).not.toBeNull();
    });

    it('(c) contributor-only without PI access renders no section', async () => {
      const el = await render({ piAccess: false, monitorAccess: false });
      expect(el.textContent).not.toContain('PRINCIPAL INVESTIGATOR');
      expect(el.querySelector(MONITOR_HREF)).toBeNull();
    });

    it('(e) contributor-only who is PI / delegate of a project sees both items (same audience as My PI Delegates)', async () => {
      const el = await render({ piAccess: true, monitorAccess: false });
      expect(el.querySelector('a[href="/my-pi-delegates"]')).not.toBeNull();
      expect(el.querySelector(MONITOR_HREF)).not.toBeNull();
    });

    it('(d) flag off removes the monitor, keeps My PI Delegates', async () => {
      const el = await render({ piAccess: true, monitorAccess: true, flagOn: false });
      expect(el.querySelector(MONITOR_HREF)).toBeNull();
      expect(el.querySelector('a[href="/my-pi-delegates"]')).not.toBeNull();
    });
  });

  // @akili-spec docs/specs/changes/my-pi-delegates-admin-scope
  it('asks with scope=all for an admin, and without a scope otherwise', async () => {
    const api = TestBed.inject(ApiService) as unknown as MockApiService;

    fixture.detectChanges();
    await fixture.whenStable();
    expect(api.GET_PiDelegateAccess).toHaveBeenCalledWith(99, undefined);

    api.GET_PiDelegateAccess.mockClear();
    (
      TestBed.inject(RolesService) as unknown as { isAdmin: jest.Mock }
    ).isAdmin.mockReturnValue(true);

    const f = TestBed.createComponent(AllianceSidebarComponent);
    f.detectChanges();
    await f.whenStable();

    expect(api.GET_PiDelegateAccess).toHaveBeenCalledWith(99, 'all');
  });

  it('skips the PI access check when the cached user has no id', async () => {
    const api = TestBed.inject(ApiService) as unknown as MockApiService;
    (TestBed.inject(CacheService) as unknown as { dataCache: jest.Mock }).dataCache.mockReturnValue({ user: {} });
    api.GET_PiDelegateAccess.mockClear();

    const f = TestBed.createComponent(AllianceSidebarComponent);
    f.detectChanges();
    await f.whenStable();

    expect(api.GET_PiDelegateAccess).not.toHaveBeenCalled();
    expect(f.componentInstance.canSeePiDelegates()).toBe(false);
  });

  it('keeps the section hidden when the check fails', async () => {
    const api = TestBed.inject(ApiService) as unknown as MockApiService;
    api.GET_PiDelegateAccess.mockRejectedValueOnce(new Error('network'));

    const f = TestBed.createComponent(AllianceSidebarComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();

    expect(f.componentInstance.canSeePiDelegates()).toBe(false);
  });

  // ─── T-UI-03: My PI Delegates as a direct (non-collapsible) option (R-UI-001) ──
  it('should expose My PI Delegates as a flat option (no collapsible parent group)', () => {
    const options = component.piOptions();
    // A PI / delegate also gets the monitor (flat too), right after My PI Delegates.
    expect(options.map(o => o.link)).toEqual(['/my-pi-delegates', '/cgiar-portfolio-contribution-monitor']);
    expect(options[0].label).toBe('My PI Delegates');
    expect(options[0].link).toBe('/my-pi-delegates');
    expect((component as unknown as { piGroups?: unknown }).piGroups).toBeUndefined();
  });

  it('should not render a Principal Investigator toggle button in the sidebar', () => {
    fixture.detectChanges();
    const labels = (fixture.nativeElement as HTMLElement).querySelectorAll('.administration-block .admin-parent .sidebar-option-label');
    expect(Array.from(labels).some(el => el.textContent?.trim() === 'Principal Investigator')).toBe(false);
    const link = (fixture.nativeElement as HTMLElement).querySelector('a[href="/my-pi-delegates"]');
    expect(link).toBeTruthy();
  });

  it('should still expose the center-admin group when access is granted (no existing group removed)', () => {
    const roles = TestBed.inject(RolesService) as unknown as { canAccessCenterAdmin: jest.Mock; canAccessOdsAdmin: jest.Mock };
    roles.canAccessCenterAdmin.mockReturnValue(true);
    const centerAdmin = component.administrationGroups().find(g => g.id === 'center-admin');
    expect(centerAdmin).toBeTruthy();
    expect(centerAdmin?.children.length).toBeGreaterThan(0);
  });

  it('should still expose the system-admin group when access is granted (no existing group removed)', () => {
    const roles = TestBed.inject(RolesService) as unknown as {
      canAccessCenterAdmin: jest.Mock;
      canAccessAppConfiguration: jest.Mock;
      canAccessOdsAdmin: jest.Mock;
    };
    roles.canAccessAppConfiguration.mockReturnValue(true);
    const sysAdmin = component.administrationGroups().find(g => g.id === 'system-admin');
    expect(sysAdmin).toBeTruthy();
    expect(sysAdmin?.label).toBe('System admin');
  });

  it('should include portfolio management in center admin navigation', () => {
    const roles = TestBed.inject(RolesService) as unknown as { canAccessCenterAdmin: jest.Mock; canAccessOdsAdmin: jest.Mock };
    roles.canAccessCenterAdmin.mockReturnValue(true);

    const centerAdmin = component.administrationGroups().find(group => group.id === 'center-admin');

    expect(centerAdmin?.children).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Portfolio Management',
          link: '/administration/center-admin/portfolio-management'
        })
      ])
    );
  });

  // ─── changes/control-lists-global-scope T-01 — Control Lists moved to System admin (D-CLG-7,
  // R-CLG-008 AC.1). The exact arrays (not arrayContaining) pin every other item's order, label
  // and link in BOTH groups, so a future edit cannot silently move or drop one, and cannot
  // render Control Lists in both groups.
  const CENTER_ADMIN_CHILDREN = [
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
    {
      label: 'Organizational Structure',
      link: '/administration/center-admin/organizational-structure',
      icon: 'pi-sitemap',
      iconSize: '13px'
    }
  ];

  const SYSTEM_ADMIN_CHILDREN = [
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
    {
      label: 'Control Lists',
      link: '/administration/configuration/control-lists',
      icon: 'pi-list',
      iconSize: '13px'
    }
  ];

  const CENTER_ADMIN_HREFS = CENTER_ADMIN_CHILDREN.map(child => child.link);
  const SYSTEM_ADMIN_HREFS = SYSTEM_ADMIN_CHILDREN.map(child => child.link);

  const grantBothAdminGroups = () => {
    const roles = TestBed.inject(RolesService) as unknown as {
      canAccessCenterAdmin: jest.Mock;
      canAccessAppConfiguration: jest.Mock;
      canAccessOdsAdmin: jest.Mock;
    };
    roles.canAccessCenterAdmin.mockReturnValue(true);
    roles.canAccessAppConfiguration.mockReturnValue(true);
  };

  const setCollapsed = (collapsed: boolean) => {
    const cache = TestBed.inject(CacheService) as unknown as { isSidebarCollapsed: jest.Mock };
    cache.isSidebarCollapsed.mockReturnValue(collapsed);
  };

  it('lists exactly the five center-admin children, flat, with no Control Lists and no nested children', () => {
    grantBothAdminGroups();

    const centerAdmin = component.administrationGroups().find(group => group.id === 'center-admin');

    expect(centerAdmin?.children).toEqual(CENTER_ADMIN_CHILDREN);
    expect(centerAdmin?.children.some(child => child.children !== undefined)).toBe(false);
  });

  it('lists exactly Environment variables, Prompt Manager, Control Lists under System admin, in that order', () => {
    grantBothAdminGroups();

    const systemAdmin = component.administrationGroups().find(group => group.id === 'system-admin');

    expect(systemAdmin?.children).toEqual(SYSTEM_ADMIN_CHILDREN);
  });

  it('shows Control Lists to a System admin / Technical Support user who is not a Center admin', () => {
    const roles = TestBed.inject(RolesService) as unknown as {
      canAccessCenterAdmin: jest.Mock;
      canAccessAppConfiguration: jest.Mock;
      canAccessOdsAdmin: jest.Mock;
    };
    roles.canAccessCenterAdmin.mockReturnValue(false);
    roles.canAccessAppConfiguration.mockReturnValue(true);

    const groups = component.administrationGroups();

    expect(groups.map(group => group.id)).toEqual(['system-admin']);
    expect(groups[0].children.map(child => child.link)).toContain('/administration/configuration/control-lists');
  });

  it('does not show Control Lists to a Center admin who cannot access app configuration', () => {
    const roles = TestBed.inject(RolesService) as unknown as {
      canAccessCenterAdmin: jest.Mock;
      canAccessAppConfiguration: jest.Mock;
      canAccessOdsAdmin: jest.Mock;
    };
    roles.canAccessCenterAdmin.mockReturnValue(true);
    roles.canAccessAppConfiguration.mockReturnValue(false);
    setCollapsed(false);
    fixture.detectChanges();

    const groups = component.administrationGroups();
    expect(groups.map(group => group.id)).toEqual(['center-admin']);
    expect((fixture.nativeElement as HTMLElement).querySelector('a[href*="control-lists"]')).toBeNull();
  });

  it('renders Control Lists only under System admin in the EXPANDED sidebar, other items unchanged', () => {
    grantBothAdminGroups();
    setCollapsed(false);
    fixture.detectChanges();

    const groupBlocks = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.administration-block > div')
    ) as HTMLElement[];
    const hrefsPerGroup = groupBlocks.map(block =>
      Array.from(block.querySelectorAll('a')).map(anchor => anchor.getAttribute('href'))
    );

    expect(hrefsPerGroup).toEqual([CENTER_ADMIN_HREFS, SYSTEM_ADMIN_HREFS]);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('a[href="/administration/configuration/control-lists"]')).toHaveLength(1);
    expect((fixture.nativeElement as HTMLElement).querySelector('a[href="/administration/center-admin/control-lists"]')).toBeNull();
  });

  it('renders Control Lists only in the System admin flyout of the COLLAPSED sidebar, other items unchanged', () => {
    grantBothAdminGroups();
    setCollapsed(true);
    fixture.detectChanges();

    const flyoutHrefs = (groupId: string) => {
      component.administrationFlyoutGroupId.set(null);
      component.toggleAdministrationFlyout(groupId, { stopPropagation: jest.fn() } as unknown as Event);
      fixture.detectChanges();
      return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.admin-center-admin-flyout a')).map(anchor =>
        anchor.getAttribute('href')
      );
    };

    expect(flyoutHrefs('center-admin')).toEqual(CENTER_ADMIN_HREFS);
    expect(flyoutHrefs('system-admin')).toEqual(SYSTEM_ADMIN_HREFS);
  });

  // ─── Nested-children rendering (D-CTL-9) is dormant until Strategy Framework uses it (S-3).
  // No real group nests today, so a SYNTHETIC group keeps both render paths covered.
  const syntheticNestedGroup = (): AdministrationNavGroup[] => [
    {
      id: 'synthetic',
      label: 'Synthetic group',
      icon: 'pi-test',
      children: [
        {
          label: 'Parent item',
          link: '/synthetic/parent',
          icon: 'pi-folder',
          iconSize: '13px',
          children: [{ label: 'Nested item', link: '/synthetic/parent/nested', icon: 'pi-list', iconSize: '13px' }]
        }
      ]
    }
  ];

  it('renders a nested child under its parent in the EXPANDED sidebar (synthetic group)', () => {
    grantBothAdminGroups(); // the administration block only renders for an admin role
    setCollapsed(false);
    jest.spyOn(component, 'administrationGroups').mockReturnValue(syntheticNestedGroup());
    fixture.detectChanges();

    const nestedGroup = (fixture.nativeElement as HTMLElement).querySelector('.option-nested-children');
    expect(nestedGroup).toBeTruthy();
    expect(nestedGroup?.getAttribute('aria-label')).toBe('Parent item pages');
    const link = nestedGroup?.querySelector('a[href="/synthetic/parent/nested"]');
    expect(link).toBeTruthy();
    expect(link?.textContent).toContain('Nested item');
  });

  it('renders a nested child in the COLLAPSED flyout (synthetic group)', () => {
    grantBothAdminGroups();
    setCollapsed(true);
    jest.spyOn(component, 'administrationGroups').mockReturnValue(syntheticNestedGroup());
    fixture.detectChanges();

    component.toggleAdministrationFlyout('synthetic', { stopPropagation: jest.fn() } as unknown as Event);
    fixture.detectChanges();

    const link = (fixture.nativeElement as HTMLElement).querySelector('a.admin-flyout-row--nested[href="/synthetic/parent/nested"]');
    expect(link).toBeTruthy();
    expect(link?.textContent).toContain('Nested item');
  });

  it('should clear flyout id when closeAdministrationFlyout is called', () => {
    component.administrationFlyoutGroupId.set('center-admin');
    const cdr = (component as unknown as { cdr: ChangeDetectorRef }).cdr;
    const spy = jest.spyOn(cdr, 'markForCheck');
    component.closeAdministrationFlyout();
    expect(component.administrationFlyoutGroupId()).toBeNull();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('should not call stopPropagation on toggleAdministrationFlyout when sidebar is expanded', () => {
    const cache = TestBed.inject(CacheService) as { isSidebarCollapsed: jest.Mock };
    cache.isSidebarCollapsed.mockReturnValue(false);
    component.administrationFlyoutGroupId.set('center-admin');
    const stopPropagation = jest.fn();
    component.toggleAdministrationFlyout('center-admin', { stopPropagation } as unknown as Event);
    expect(stopPropagation).not.toHaveBeenCalled();
    expect(component.administrationFlyoutGroupId()).toBe('center-admin');
  });

  it('should toggle administration flyout and stopPropagation when sidebar is collapsed', () => {
    const cache = TestBed.inject(CacheService) as { isSidebarCollapsed: jest.Mock };
    cache.isSidebarCollapsed.mockReturnValue(true);
    const stop1 = jest.fn();
    component.toggleAdministrationFlyout('center-admin', { stopPropagation: stop1 } as unknown as Event);
    expect(stop1).toHaveBeenCalled();
    expect(component.administrationFlyoutGroupId()).toBe('center-admin');
    const stop2 = jest.fn();
    component.toggleAdministrationFlyout('center-admin', { stopPropagation: stop2 } as unknown as Event);
    expect(stop2).toHaveBeenCalled();
    expect(component.administrationFlyoutGroupId()).toBeNull();
  });

  it('should switch flyout to a different group when another group id is toggled while open', () => {
    const cache = TestBed.inject(CacheService) as { isSidebarCollapsed: jest.Mock };
    const roles = TestBed.inject(RolesService) as unknown as {
      canAccessCenterAdmin: jest.Mock;
      canAccessAppConfiguration: jest.Mock;
      canAccessOdsAdmin: jest.Mock;
    };
    cache.isSidebarCollapsed.mockReturnValue(true);
    roles.canAccessCenterAdmin.mockReturnValue(true);
    roles.canAccessAppConfiguration.mockReturnValue(true);
    component.administrationFlyoutGroupId.set('center-admin');
    const ev = { stopPropagation: jest.fn() } as unknown as Event;
    component.toggleAdministrationFlyout('system-admin', ev);
    expect(ev.stopPropagation).toHaveBeenCalled();
    expect(component.administrationFlyoutGroupId()).toBe('system-admin');
  });

  it('should render system admin s3 group icon in collapsed sidebar', () => {
    const cache = TestBed.inject(CacheService) as { isSidebarCollapsed: jest.Mock };
    const roles = TestBed.inject(RolesService) as unknown as {
      canAccessCenterAdmin: jest.Mock;
      canAccessAppConfiguration: jest.Mock;
      canAccessOdsAdmin: jest.Mock;
    };
    cache.isSidebarCollapsed.mockReturnValue(true);
    roles.canAccessCenterAdmin.mockReturnValue(false);
    roles.canAccessAppConfiguration.mockReturnValue(true);
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();

    const group = component.administrationGroups().find(g => g.id === 'system-admin');
    expect(group?.s3Image).toBe('icons/graph.svg');

    const button = fixture.nativeElement.querySelector(
      'button.admin-parent--collapsed[aria-label="System admin"]'
    ) as HTMLButtonElement | null;
    const img = button?.querySelector('img') as HTMLImageElement | null;
    expect(img).toBeTruthy();
    expect(img?.style.width).toBe(group?.iconSize);
    expect(img?.style.height).toBe(group?.iconSize);
    expect(img?.getAttribute('src')).toContain('icons/graph.svg');
  });

  describe('ODS Admin group (R-STF-015)', () => {
    const ODS_HREFS = [
      '/administration/ods-admin/framework',
      '/administration/ods-admin/institutional-objectives',
      '/administration/ods-admin/kpi-setup'
    ];

    const rolesMock = () =>
      TestBed.inject(RolesService) as unknown as {
        canAccessCenterAdmin: jest.Mock;
        canAccessAppConfiguration: jest.Mock;
        canAccessOdsAdmin: jest.Mock;
      };

    const setAccess = (center: boolean, configuration: boolean, ods: boolean) => {
      const roles = rolesMock();
      roles.canAccessCenterAdmin.mockReturnValue(center);
      roles.canAccessAppConfiguration.mockReturnValue(configuration);
      roles.canAccessOdsAdmin.mockReturnValue(ods);
    };

    const expandedLabels = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.administration-block .admin-parent .sidebar-option-label')).map(el =>
        el.textContent?.trim()
      );

    const collapsedLabels = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.administration-block button.admin-parent--collapsed')).map(el =>
        el.getAttribute('aria-label')
      );

    const odsHrefs = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a'))
        .map(anchor => anchor.getAttribute('href'))
        .filter(href => href?.includes('/ods-admin'));

    it('ODS-only user sees the ODS Admin group in the expanded sidebar DOM', () => {
      setAccess(false, false, true);
      setCollapsed(false);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      expect(expandedLabels()).toEqual(['ODS Admin']);
      expect(odsHrefs()).toEqual(ODS_HREFS);
      expect(root.textContent).toContain('Framework');
      expect(root.textContent).toContain('Institutional Objectives');
      expect(root.textContent).toContain('KPI setup');
      expect(root.textContent).not.toContain('Center admin');
      expect(root.textContent).not.toContain('System admin');
    });

    it('ODS-only user sees the ODS Admin group in the collapsed sidebar DOM', () => {
      setAccess(false, false, true);
      setCollapsed(true);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      expect(collapsedLabels()).toEqual(['ODS Admin']);
      expect(root.textContent).not.toContain('Center admin');
      expect(root.textContent).not.toContain('System admin');

      component.toggleAdministrationFlyout('ods-admin', { stopPropagation: jest.fn() } as unknown as Event);
      fixture.detectChanges();

      const flyout = root.querySelector('.admin-center-admin-flyout');
      const hrefs = Array.from(flyout?.querySelectorAll('a') ?? []).map(anchor => anchor.getAttribute('href'));
      expect(hrefs).toEqual(ODS_HREFS);
      expect(flyout?.textContent).toContain('Framework');
      expect(flyout?.textContent).toContain('Institutional Objectives');
      expect(flyout?.textContent).toContain('KPI setup');
    });

    it('System Admin sees Center admin, then ODS Admin, then System admin in the expanded DOM', () => {
      setAccess(true, true, true);
      setCollapsed(false);
      fixture.detectChanges();

      expect(expandedLabels()).toEqual(['Center admin', 'ODS Admin', 'System admin']);
      expect(odsHrefs()).toEqual(ODS_HREFS);
    });

    it('System Admin sees Center admin, then ODS Admin, then System admin in the collapsed DOM', () => {
      setAccess(true, true, true);
      setCollapsed(true);
      fixture.detectChanges();

      expect(collapsedLabels()).toEqual(['Center admin', 'ODS Admin', 'System admin']);
      component.toggleAdministrationFlyout('ods-admin', { stopPropagation: jest.fn() } as unknown as Event);
      fixture.detectChanges();
      const hrefs = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('.admin-center-admin-flyout a')
      ).map(anchor => anchor.getAttribute('href'));
      expect(hrefs).toEqual(ODS_HREFS);
    });

    it('Center Admin does not see the ODS Admin group in the expanded DOM', () => {
      setAccess(true, false, false);
      setCollapsed(false);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      expect(expandedLabels()).toEqual(['Center admin']);
      expect(odsHrefs()).toEqual([]);
      expect(root.textContent).not.toContain('ODS Admin');
      expect(root.textContent).not.toContain('KPI setup');
      expect(root.textContent).not.toContain('System admin');
    });

    it('Center Admin does not see the ODS Admin group in the collapsed DOM', () => {
      setAccess(true, false, false);
      setCollapsed(true);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      expect(collapsedLabels()).toEqual(['Center admin']);
      expect(root.querySelector('button.admin-parent--collapsed[aria-label="ODS Admin"]')).toBeNull();
      expect(root.querySelector('button.admin-parent--collapsed[aria-label="System admin"]')).toBeNull();
    });

    it('a user with no admin role sees no ODS Admin group in the expanded DOM', () => {
      setAccess(false, false, false);
      setCollapsed(false);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('.administration-block')).toBeNull();
      expect(expandedLabels()).toEqual([]);
      expect(root.textContent).not.toContain('ODS Admin');
      expect(root.textContent).not.toContain('KPI setup');
    });

    it('a user with no admin role sees no ODS Admin group in the collapsed DOM', () => {
      setAccess(false, false, false);
      setCollapsed(true);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('.administration-block')).toBeNull();
      expect(collapsedLabels()).toEqual([]);
      expect(root.textContent).not.toContain('ODS Admin');
    });
  });
});

describe('AllianceSidebarComponent coverage (document listener + destroy)', () => {
  let fixture: ComponentFixture<AllianceSidebarComponent>;
  let component: AllianceSidebarComponent;
  let docClickHandler: (e: Event) => void;
  let mockUnlisten: jest.Mock;
  let routerEventsSubject: Subject<unknown>;
  let mockCache: {
    hasSmallScreen: jest.Mock;
    isSidebarCollapsed: jest.Mock;
    navbarHeight: jest.Mock;
    toggleSidebar: jest.Mock;
    dataCache: jest.Mock;
  };

  beforeEach(async () => {
    TestBed.resetTestingModule();
    mockUnlisten = jest.fn();
    routerEventsSubject = new Subject<unknown>();
    mockCache = {
      hasSmallScreen: jest.fn().mockReturnValue(false),
      isSidebarCollapsed: jest.fn().mockReturnValue(true),
      // D-imp-14: template binds the sidebar marginTop to this measured signal.
      navbarHeight: jest.fn().mockReturnValue(70),
      toggleSidebar: jest.fn(),
      dataCache: jest.fn().mockReturnValue({ user: { sec_user_id: 99 } })
    };
    const routerMock = {
      events: routerEventsSubject.asObservable(),
      url: '/',
      navigateByUrl: jest.fn().mockResolvedValue(true),
      navigate: jest.fn().mockResolvedValue(true),
      createUrlTree: jest.fn().mockReturnValue({} as UrlTree),
      serializeUrl: jest.fn().mockReturnValue(''),
      parseUrl: jest.fn(),
      isActive: jest.fn().mockReturnValue(false),
      routerState: { snapshot: { url: '/', root: {} } }
    } as unknown as Router;
    await TestBed.configureTestingModule({
      imports: [AllianceSidebarComponent],
      providers: [
        { provide: ApiService, useClass: MockApiService },
        { provide: Router, useValue: routerMock },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: new Map() },
            params: of({})
          }
        },
        { provide: CacheService, useValue: mockCache },
        { provide: AllModalsService, useValue: { openModal: jest.fn() } },
        {
          provide: RolesService,
          useValue: {
            canAccessCenterAdmin: jest.fn().mockReturnValue(true),
            canAccessAppConfiguration: jest.fn().mockReturnValue(false),
            canAccessOdsAdmin: jest.fn().mockReturnValue(false),
            isAdmin: jest.fn().mockReturnValue(false),
            canAccessPooledFundingMonitor: jest.fn().mockReturnValue(false)
          }
        },
        { provide: ActionsService, useValue: { logOut: jest.fn() } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AllianceSidebarComponent);
    component = fixture.componentInstance;

    const renderer = fixture.debugElement.injector.get(Renderer2);
    const origListen = renderer.listen.bind(renderer);
    jest.spyOn(renderer, 'listen').mockImplementation((target: unknown, event: string, callback: (e: Event) => void) => {
      if (target === 'document' && event === 'click') {
        docClickHandler = callback;
        return mockUnlisten;
      }
      return origListen(target as never, event, callback);
    });

    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should invoke markForCheck on NavigationEnd from router subscription', () => {
    const cdr = (component as unknown as { cdr: ChangeDetectorRef }).cdr;
    const spy = jest.spyOn(cdr, 'markForCheck');
    spy.mockClear();
    routerEventsSubject.next(new NavigationEnd(1, '/cov-a', '/cov-a'));
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('document click handler returns early when no flyout is open', () => {
    const spy = jest.spyOn(fixture.debugElement.injector.get(ChangeDetectorRef), 'markForCheck');
    component.administrationFlyoutGroupId.set(null);
    docClickHandler(new MouseEvent('click', { bubbles: true }));
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('document click handler returns early when sidebar is not collapsed', () => {
    mockCache.isSidebarCollapsed.mockReturnValue(false);
    const spy = jest.spyOn(fixture.debugElement.injector.get(ChangeDetectorRef), 'markForCheck');
    spy.mockClear();
    component.administrationFlyoutGroupId.set('center-admin');
    docClickHandler(new MouseEvent('click', { bubbles: true }));
    expect(component.administrationFlyoutGroupId()).toBe('center-admin');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('document click handler returns early when event target is null', () => {
    const spy = jest.spyOn(fixture.debugElement.injector.get(ChangeDetectorRef), 'markForCheck');
    spy.mockClear();
    component.administrationFlyoutGroupId.set('center-admin');
    mockCache.isSidebarCollapsed.mockReturnValue(true);
    docClickHandler({ target: null } as unknown as Event);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('document click handler does not close flyout when click is inside panel', () => {
    component.administrationFlyoutGroupId.set('center-admin');
    fixture.detectChanges();
    const flyout = fixture.nativeElement.querySelector('.admin-center-admin-flyout') as HTMLElement;
    expect(flyout).toBeTruthy();
    const inner = flyout.querySelector('.admin-flyout-header') as HTMLElement;
    const ev = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(ev, 'target', { value: inner, enumerable: true });
    docClickHandler(ev);
    expect(component.administrationFlyoutGroupId()).toBe('center-admin');
  });

  it('document click handler does not close flyout when click is inside collapsed trigger', () => {
    component.administrationFlyoutGroupId.set('center-admin');
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector('button.admin-parent--collapsed') as HTMLElement;
    expect(trigger).toBeTruthy();
    const ev = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(ev, 'target', { value: trigger, enumerable: true });
    docClickHandler(ev);
    expect(component.administrationFlyoutGroupId()).toBe('center-admin');
  });

  it('document click handler closes flyout when click is outside panel and triggers', () => {
    component.administrationFlyoutGroupId.set('center-admin');
    fixture.detectChanges();
    const cdr = (component as unknown as { cdr: ChangeDetectorRef }).cdr;
    const spy = jest.spyOn(cdr, 'markForCheck');
    spy.mockClear();
    const outside = document.createElement('div');
    document.body.appendChild(outside);
    const ev = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(ev, 'target', { value: outside, enumerable: true });
    docClickHandler(ev);
    expect(component.administrationFlyoutGroupId()).toBeNull();
    expect(spy).toHaveBeenCalled();
    outside.remove();
    spy.mockRestore();
  });

  it('document click handler closes flyout when panel element is missing from DOM', () => {
    component.administrationFlyoutGroupId.set('center-admin');
    mockCache.isSidebarCollapsed.mockReturnValue(true);
    const qsSpy = jest.spyOn(fixture.nativeElement, 'querySelector').mockReturnValue(null as unknown as Element);
    const qsaSpy = jest
      .spyOn(fixture.nativeElement, 'querySelectorAll')
      .mockReturnValue([] as unknown as NodeListOf<Element>);
    const cdr = (component as unknown as { cdr: ChangeDetectorRef }).cdr;
    const spy = jest.spyOn(cdr, 'markForCheck');
    spy.mockClear();
    const outside = document.createElement('div');
    const ev = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(ev, 'target', { value: outside, enumerable: true });
    docClickHandler(ev);
    expect(component.administrationFlyoutGroupId()).toBeNull();
    expect(spy).toHaveBeenCalled();
    qsSpy.mockRestore();
    qsaSpy.mockRestore();
    spy.mockRestore();
  });

  it('ngOnDestroy should call document unlisten and router subscription unsubscribe', () => {
    const sub = (component as unknown as { routerEventsSub: { unsubscribe: jest.Mock } }).routerEventsSub;
    const unsubSpy = jest.spyOn(sub, 'unsubscribe');
    fixture.destroy();
    expect(mockUnlisten).toHaveBeenCalled();
    expect(unsubSpy).toHaveBeenCalled();
  });
});

// @akili-spec institutional-performance/institutional-indicators T-14 — R-KPI-024 AC.1.
// KZ-015: the role mocks and the collapsed state are set BEFORE the component is created, the order the
// product reaches (the roles are loaded before the sidebar first renders). The order is asserted on the
// rendered hrefs, so an item placed before Institutional Objectives fails here.
// KZ-017: jsdom cannot judge the flyout position or the icon glyph; only the DOM is asserted.
describe('AllianceSidebarComponent KPI setup item (R-KPI-024)', () => {
  const ODS_HREFS = [
    '/administration/ods-admin/framework',
    '/administration/ods-admin/institutional-objectives',
    '/administration/ods-admin/kpi-setup'
  ];

  interface Access {
    center: boolean;
    configuration: boolean;
    ods: boolean;
  }

  const ODS_ADMIN: Access = { center: false, configuration: false, ods: true };
  const SYSTEM_ADMIN: Access = { center: true, configuration: true, ods: true };
  const CENTER_ADMIN: Access = { center: true, configuration: false, ods: false };
  const NONE: Access = { center: false, configuration: false, ods: false };

  const render = async (access: Access, collapsed: boolean) => {
    await TestBed.configureTestingModule({
      imports: [AllianceSidebarComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map() }, params: of({}) } },
        {
          provide: CacheService,
          useValue: {
            hasSmallScreen: jest.fn().mockReturnValue(false),
            isSidebarCollapsed: jest.fn().mockReturnValue(collapsed),
            navbarHeight: jest.fn().mockReturnValue(70),
            toggleSidebar: jest.fn(),
            dataCache: jest.fn().mockReturnValue({ user: { sec_user_id: 99 } })
          }
        },
        { provide: AllModalsService, useValue: { openModal: jest.fn() } },
        {
          provide: RolesService,
          useValue: {
            canAccessCenterAdmin: jest.fn().mockReturnValue(access.center),
            canAccessAppConfiguration: jest.fn().mockReturnValue(access.configuration),
            canAccessOdsAdmin: jest.fn().mockReturnValue(access.ods),
            isAdmin: jest.fn().mockReturnValue(false),
            canAccessPooledFundingMonitor: jest.fn().mockReturnValue(false)
          }
        },
        { provide: ActionsService, useValue: { logOut: jest.fn() } },
        { provide: ApiService, useClass: MockApiService }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(AllianceSidebarComponent);
    fixture.detectChanges();
    return fixture;
  };

  const kpiHrefs = (root: ParentNode) =>
    Array.from(root.querySelectorAll('a'))
      .map(anchor => anchor.getAttribute('href'))
      .filter(href => href?.includes('/ods-admin'));

  it.each([
    ['ODS Admin', ODS_ADMIN],
    ['System Admin', SYSTEM_ADMIN]
  ])('%s sees KPI setup third, after Institutional Objectives, in the expanded sidebar', async (_name, access) => {
    const fixture = await render(access, false);
    const root = fixture.nativeElement as HTMLElement;
    expect(kpiHrefs(root)).toEqual(ODS_HREFS);
    const link = root.querySelector('a[href="/administration/ods-admin/kpi-setup"]');
    expect(link?.textContent).toContain('KPI setup');
    expect(link?.querySelector('i')?.className).toContain('pi-sliders-h');
  });

  it.each([
    ['ODS Admin', ODS_ADMIN],
    ['System Admin', SYSTEM_ADMIN]
  ])('%s sees KPI setup third in the collapsed flyout', async (_name, access) => {
    const fixture = await render(access, true);
    fixture.componentInstance.toggleAdministrationFlyout('ods-admin', { stopPropagation: jest.fn() } as unknown as Event);
    fixture.detectChanges();
    const flyout = (fixture.nativeElement as HTMLElement).querySelector('.admin-center-admin-flyout') as HTMLElement;
    expect(kpiHrefs(flyout)).toEqual(ODS_HREFS);
  });

  it.each([
    ['Center Admin', CENTER_ADMIN],
    ['a user with no admin role', NONE]
  ])('%s does not see KPI setup, expanded or collapsed', async (_name, access) => {
    const expanded = await render(access, false);
    expect((expanded.nativeElement as HTMLElement).textContent).not.toContain('KPI setup');
    expect(kpiHrefs(expanded.nativeElement)).toEqual([]);
    expanded.destroy();
    TestBed.resetTestingModule();
    const collapsed = await render(access, true);
    expect((collapsed.nativeElement as HTMLElement).textContent).not.toContain('KPI setup');
    expect(kpiHrefs(collapsed.nativeElement)).toEqual([]);
  });

  // @akili-spec institutional-performance/kpi-reporting T-13 — R-RPT-019 AC.1, D-RPT-9, P-14.
  // Asserted in the rendered DOM. NONE holds no admin role at all: only that can show the item is open to everyone.
  describe('Institutional Indicators group (open to every signed-in user)', () => {
    const REPORT_HREF = '/institutional-indicators/report-kpis';
    const reportLink = (root: ParentNode) => root.querySelector(`a[href="${REPORT_HREF}"]`);

    it('shows Report KPIs, expanded, to a user with no admin role and no Administration block', async () => {
      const fixture = await render(NONE, false);
      const root = fixture.nativeElement as HTMLElement;
      expect(root.textContent).toContain('Institutional Indicators');
      expect(reportLink(root)?.textContent).toContain('Report KPIs');
      expect(root.querySelector('.administration-block')).toBeNull();
      expect(root.textContent).not.toContain('ODS Admin');
    });

    it('offers the group in the collapsed sidebar too, to a user with no admin role', async () => {
      const fixture = await render(NONE, true);
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('button.admin-parent--collapsed[aria-label="Institutional Indicators"]')).not.toBeNull();
    });

    it.each([
      ['ODS Admin', ODS_ADMIN],
      ['System Admin', SYSTEM_ADMIN],
      ['Center Admin', CENTER_ADMIN]
    ])('%s sees Report KPIs as well, and the ODS Admin links are unchanged', async (_name, access) => {
      const fixture = await render(access, false);
      const root = fixture.nativeElement as HTMLElement;
      expect(reportLink(root)?.textContent).toContain('Report KPIs');
      expect(kpiHrefs(root)).toEqual(access.ods ? ODS_HREFS : []);
    });

    it('keeps Institutional Indicators out of the role-gated administration groups', async () => {
      const fixture = await render(SYSTEM_ADMIN, false);
      const component = fixture.componentInstance;
      expect(component.administrationGroups().map(g => g.id)).toEqual(['center-admin', 'ods-admin', 'system-admin']);
      expect(component.institutionalIndicatorGroups()).toEqual([
        expect.objectContaining({
          id: 'institutional-indicators',
          children: [expect.objectContaining({ label: 'Report KPIs', link: REPORT_HREF })]
        })
      ]);
    });
  });
});
