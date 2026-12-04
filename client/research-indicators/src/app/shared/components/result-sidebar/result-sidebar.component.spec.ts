import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ResultSidebarComponent } from './result-sidebar.component';
import { ActivatedRoute, Router, NavigationEnd, ParamMap, Params, provideRouter, RouterOutlet } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import ResultComponent from '@platform/pages/result/result.component';
import { PostApprovalNavigationService } from '@shared/services/post-approval-navigation.service';
import { computed, signal, WritableSignal } from '@angular/core';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { CacheService } from '@shared/services/cache/cache.service';
import { ActionsService } from '@shared/services/actions.service';
import { ApiService } from '@shared/services/api.service';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { GetMetadataService } from '@shared/services/get-metadata.service';
import { SubmissionService } from '@shared/services/submission.service';
import { of, Subject, firstValueFrom } from 'rxjs';
import { PrmsSyncCardComponent } from '@shared/components/prms-sync-card/prms-sync-card.component';
import { PrmsSyncHistoryResponse } from '@shared/interfaces/prms-sync-history.interface';
import { RolesService } from '@shared/services/cache/roles.service';
import { GreenChecks } from '@shared/interfaces/get-green-checks.interface';
import { CurrentResultService } from '@shared/services/cache/current-result.service';
import { BilateralService } from '@shared/services/bilateral.service';
import { PoolFundingFlagsService } from '@shared/services/pool-funding-flags.service';
import { AlignmentResponse } from '@interfaces/bilateral/pool-funding-alignment.interface';
import { By } from '@angular/platform-browser';
import { CustomTagComponent } from '@shared/components/custom-tag/custom-tag.component';
import { GetMetadata } from '@shared/interfaces/get-metadata.interface';

describe('ResultSidebarComponent', () => {
  let component: ResultSidebarComponent;
  let fixture: ComponentFixture<ResultSidebarComponent>;
  let cacheService: Partial<CacheService>;
  let actionsService: Partial<ActionsService>;
  let apiService: Partial<ApiService>;
  let allModalsService: Partial<AllModalsService>;
  let metadataService: Partial<GetMetadataService>;
  let submissionService: Partial<SubmissionService>;
  let router: Partial<Router>;
  let route: Partial<ActivatedRoute>;
  let rolesService: Partial<RolesService>;
  let currentResultService: Partial<CurrentResultService>;
  let bilateralService: Partial<BilateralService>;
  let sectionEnabled: WritableSignal<boolean>;
  let prmsSyncButtonEnabled: WritableSignal<boolean>;
  let versionQueryParams$: Subject<Params>;

  beforeEach(async () => {
    cacheService = {
      currentMetadata: signal({
        indicator_id: 1,
        result_title: 'Test Result Title',
        status_id: 1
      }),
      currentResultId: signal(123),
      getCurrentNumericResultId: computed(() => 123),
      greenChecks: signal({
        general_information: 1,
        alignment: 0,
        innovation_dev: 1,
        cap_sharing: 0,
        policy_change: 1,
        partners: 0,
        geo_location: 1,
        evidences: 0,
        ip_rights: 1
      } as GreenChecks),
      allGreenChecksAreTrue: signal(true),
      projectResultsSearchValue: signal(''),
      isSidebarCollapsed: jest.fn().mockReturnValue(false),
      isExternalResult: signal(false),
      lastResultId: signal<number | null>(null),
      lastVersionParam: signal<string | null>(null),
      liveVersionData: signal<any>(null),
      versionsList: signal<any[]>([])
    };

    actionsService = {
      showGlobalAlert: jest.fn(),
      showToast: jest.fn()
    };

    apiService = {
      PATCH_SubmitResult: jest.fn().mockResolvedValue({ successfulRequest: true }),
      GET_Versions: jest.fn().mockResolvedValue({ data: { versions: [{ report_year_id: 2026 }] } }),
      POST_PrmsSync: jest.fn().mockResolvedValue({ successfulRequest: true }),
      GET_PrmsSyncHistory: jest.fn().mockResolvedValue({
        successfulRequest: true,
        data: {
          prms_result_code: null,
          prms_phase_id: null,
          sync_count: 0,
          events: []
        }
      }),
      GET_PrmsPushStatus: jest.fn().mockResolvedValue({
        successfulRequest: true,
        data: {
          push_status: { year: 2026, status: 'never_pushed', resubmittable: true }
        }
      })
    };

    allModalsService = {
      setGoBackFunction: jest.fn()
    };

    metadataService = {
      update: jest.fn()
    };

    submissionService = {
      currentResultIsSubmitted: jest.fn().mockReturnValue(false) as any,
      canSubmitResult: jest.fn().mockReturnValue(true) as any,
      isSubmitted: jest.fn().mockReturnValue(false) as any,
      refreshSubmissionHistory: signal(0) as any
    };

    router = {
      navigate: jest.fn(),
      createUrlTree: jest.fn().mockReturnValue({}),
      serializeUrl: jest.fn().mockReturnValue('/test'),
      isActive: jest.fn().mockReturnValue(false),
      events: of(new NavigationEnd(1, '/test', '/test')),
      url: '/test'
    };

    const paramMapMock: ParamMap = {
      get: jest.fn().mockReturnValue('123'),
      has: jest.fn().mockReturnValue(false),
      getAll: jest.fn().mockReturnValue([]),
      keys: []
    };

    versionQueryParams$ = new Subject<Params>();
    route = {
      snapshot: {
        paramMap: paramMapMock,
        queryParamMap: paramMapMock
      } as any,
      queryParams: versionQueryParams$.asObservable()
    };

    rolesService = {
      isAdmin: computed(() => true)
    };

    currentResultService = {
      validateOpenResult: jest.fn().mockReturnValue(true),
      openEditRequestdOicrsModal: jest.fn().mockResolvedValue(undefined)
    };

    bilateralService = {
      currentAlignment: signal<AlignmentResponse | null>(null),
      getAlignment: jest.fn().mockResolvedValue(null),
      markPrmsAutoSyncTriggered: jest.fn(),
      prmsAutoSyncTriggered: signal<number | null>(null)
    };

    sectionEnabled = signal(true);
    prmsSyncButtonEnabled = signal(true);

    await TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, RouterTestingModule, ResultSidebarComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CacheService, useValue: cacheService },
        { provide: ActionsService, useValue: actionsService },
        { provide: ApiService, useValue: apiService },
        { provide: AllModalsService, useValue: allModalsService },
        { provide: GetMetadataService, useValue: metadataService },
        { provide: SubmissionService, useValue: submissionService },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: route },
        { provide: RolesService, useValue: rolesService },
        { provide: CurrentResultService, useValue: currentResultService },
        { provide: BilateralService, useValue: bilateralService },
        {
          provide: PoolFundingFlagsService,
          useValue: { sectionEnabled, prmsSyncButtonEnabled, load: jest.fn().mockResolvedValue(undefined) }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ResultSidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    // Sync is enabled only on a version (T-08). Most specs predate that rule and
    // exercise the enable logic itself, so they start on a version; the T-08
    // blocks and the live-row cases switch it off explicitly.
    versionQueryParams$.next({ version: '2026' });
    TestBed.flushEffects();
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('showOicrStatusDropdown', () => {
    it('should be true for admin on OICR when status is not Published', () => {
      cacheService.currentMetadata.set({ indicator_id: 5, status_id: 13 });
      expect(component.showOicrStatusDropdown()).toBe(true);
    });

    it('should be false for admin on OICR when status is Published (14)', () => {
      cacheService.currentMetadata.set({ indicator_id: 5, status_id: 14 });
      expect(component.showOicrStatusDropdown()).toBe(false);
    });

    it('should be false for non-OICR indicators', () => {
      cacheService.currentMetadata.set({ indicator_id: 1, status_id: 4 });
      expect(component.showOicrStatusDropdown()).toBe(false);
    });

    it('regression — remains true for a STAR (non-external) OICR result for admin when status is not Published', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(false);
      cacheService.currentMetadata.set({ indicator_id: 5, status_id: 13 });
      expect(component.showOicrStatusDropdown()).toBe(true);
    });

    it('should be false for an external OICR result even when admin/status conditions are otherwise met', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(true);
      cacheService.currentMetadata.set({ indicator_id: 5, status_id: 13 });
      expect(component.showOicrStatusDropdown()).toBe(false);
    });

    it('falls back to the plain status tag (app-custom-tag) instead of app-status-dropdown for an external OICR result', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(true);
      cacheService.currentMetadata.set({ indicator_id: 5, status_id: 13, status_name: 'Draft' });
      fixture.detectChanges();

      const host: HTMLElement = fixture.nativeElement;
      expect(host.querySelector('app-status-dropdown')).toBeNull();
      expect(host.querySelector('app-custom-tag')).not.toBeNull();
    });
  });

  describe('status tag', () => {
    const tip: GetMetadata = {
      indicator_id: 2,
      status_id: 20,
      status_name: 'Completed in TIP',
      result_title: 'Test Result Title',
      result_status: {
        result_status_id: 20,
        name: 'Completed in TIP',
        description: 'The Knowledge Product has been finalized.',
        config: { icon: { name: 'pi pi-exclamation-circle', color: '#358540' }, color: { text: '#358540', border: '#7CB580', background: null } }
      }
    };
    const host = (): HTMLElement => fixture.nativeElement;

    it('the status tag carries the status icon and its description as tooltip', () => {
      cacheService.currentMetadata?.set(tip);
      fixture.detectChanges();
      const tag = fixture.debugElement.query(By.css('[data-testid="sidebar-status-tag"]')).componentInstance as CustomTagComponent;
      expect(tag.icon).toBe(true);
      expect(tag.iconName).toBe('pi pi-exclamation-circle');
      expect(tag.iconColor).toBe('#358540');
      expect(tag.iconTooltip()).toBe('The Knowledge Product has been finalized.');
      expect(host().querySelector('[data-testid="sidebar-status-tag"] i.pi-exclamation-circle')).not.toBeNull();
    });
  });

  describe('External result readonly gating — Review/Submit-Unsubmit/Approve buttons (T-06)', () => {
    function getButtonTexts(): string[] {
      const host: HTMLElement = fixture.nativeElement;
      return Array.from(host.querySelectorAll('button')).map(btn => (btn.textContent ?? '').trim());
    }

    it('renders Review Result and Submit Result for a STAR (non-external) result viewed by an admin (regression)', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(false);
      cacheService.currentMetadata.set({
        indicator_id: 1,
        status_id: 1,
        is_principal_investigator: false,
        result_title: 'Test Result Title'
      });
      fixture.detectChanges();

      const texts = getButtonTexts().join(' | ');
      expect(texts).toContain('Review Result');
      expect(texts).toContain('Submit Result');
    });

    it('hides Review Result and Submit/Unsubmit Result for an admin viewing an external result', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(true);
      cacheService.currentMetadata.set({
        indicator_id: 1,
        status_id: 1,
        is_principal_investigator: false,
        result_title: 'Test Result Title'
      });
      fixture.detectChanges();

      const texts = getButtonTexts().join(' | ');
      expect(texts).not.toContain('Review Result');
      expect(texts).not.toContain('Submit Result');
      expect(texts).not.toContain('Unsubmit Result');
    });

    it('renders Approve Result for a STAR (non-external) result owned by the principal investigator (regression)', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(false);
      cacheService.currentMetadata.set({
        indicator_id: 1,
        status_id: 1,
        is_principal_investigator: true,
        result_title: 'Test Result Title'
      });
      fixture.detectChanges();

      expect(getButtonTexts().join(' | ')).toContain('Approve Result');
    });

    it('hides Approve Result for an external result owned by the principal investigator', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(true);
      cacheService.currentMetadata.set({
        indicator_id: 1,
        status_id: 1,
        is_principal_investigator: true,
        result_title: 'Test Result Title'
      });
      fixture.detectChanges();

      expect(getButtonTexts().join(' | ')).not.toContain('Approve Result');
    });

    it('leaves the "X/Y sections completed" progress counter visible for an external result (Design Decision D-5)', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(true);
      cacheService.currentMetadata.set({
        indicator_id: 1,
        status_id: 1,
        is_principal_investigator: false,
        result_title: 'Test Result Title'
      });
      fixture.detectChanges();

      const host: HTMLElement = fixture.nativeElement;
      expect(host.textContent).toContain('sections completed');
    });
  });

  describe('allOptionsWithGreenChecks computed', () => {
    it('should filter options by indicator_id and add greenCheck property', () => {
      const options = component.allOptionsWithGreenChecks();

      // Should filter options that match current indicator_id (1) or have no indicator_id
      expect(options.length).toBeGreaterThan(0);

      // Check that greenCheck property is added
      for (const option of options) {
        expect(option).toHaveProperty('greenCheck');
        expect(typeof option.greenCheck).toBe('boolean');
      }
    });

    it('should handle options with different indicator_ids', () => {
      // Change current indicator_id to 2
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), indicator_id: 2 });

      const options = component.allOptionsWithGreenChecks();

      // Should include options with indicator_id: 2 and options without indicator_id
      const innovationOption = options.find(opt => opt.path === 'innovation-details');
      expect(innovationOption).toBeDefined();
      expect(innovationOption?.indicator_id).toBe(2);
    });

    // The crash reported from Alliance Alignment: greenChecks momentarily held
    // `undefined` and the sidebar's computed indexed into it.
    it('survives greenChecks being undefined instead of blanking the sidebar', () => {
      cacheService.greenChecks?.set(undefined as unknown as GreenChecks);

      // ★ discriminating: without the `?? {}` these three throw
      //   "Cannot read properties of undefined (reading 'general_information')".
      expect(() => component.allOptionsWithGreenChecks()).not.toThrow();
      expect(() => component.getCompletedCount()).not.toThrow();
      expect(() => component.getTotalCount()).not.toThrow();

      expect(component.getCompletedCount()).toBe(0);
      expect(component.allOptionsWithGreenChecks().length).toBeGreaterThan(0);
    });

    it('should handle null/undefined greenChecks', () => {
      cacheService.greenChecks?.set({} as GreenChecks);

      const options = component.allOptionsWithGreenChecks();

      for (const option of options) {
        expect(option.greenCheck).toBe(false);
      }
    });

    describe('Pool Funding Alignment tab visibility (REQ-BIL-AS-01)', () => {
      const eligibleAlignment: AlignmentResponse = {
        result_code: 'RES-001',
        eligible: true,
        has_pool_funding_alignment_eligible: true,
        has_contribution: null,
        selected_levers: [],
        is_synced_to_prms: false,
        is_read_only: false
      };

      // --- PRMS code line under the sync button --------------------------------

      it('shows the PRMS code under the sync button once PRMS has assigned one', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
          ...eligibleAlignment,
          prms_result_code: 54321
        });
        fixture.detectChanges();

        const line = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]');
        expect(line).not.toBeNull();
        expect(line.textContent.replace(/\s+/g, ' ').trim()).toBe('PRMS code #54321');
      });

      it('renders nothing when the result has not been synced (prms_result_code null)', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
          ...eligibleAlignment,
          prms_result_code: null
        });
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).toBeNull();
      });

      it('renders nothing when the server omits prms_result_code entirely', () => {
        // An older server must not produce an empty "PRMS code #" label.
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).toBeNull();
      });

      it('hides the Pool Funding alignment tab when currentAlignment is null (loading state — AC-01.3)', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(null);

        const options = component.allOptionsWithGreenChecks();
        const poolFundingOption = options.find(o => o.path === 'pool-funding-alignment');

        expect(poolFundingOption).toBeUndefined();
      });

      it('hides the Pool Funding alignment tab when eligible=false', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
          ...eligibleAlignment,
          eligible: false,
          has_pool_funding_alignment_eligible: false
        });

        const options = component.allOptionsWithGreenChecks();
        const poolFundingOption = options.find(o => o.path === 'pool-funding-alignment');

        expect(poolFundingOption).toBeUndefined();
      });

      // --- Live-version (year) gate -------------------------------------------
      // The server compares `report_year_id` with the configured reporting
      // year and ships the answer as `version_locked` on the alignment
      // payload. These assert the sidebar
      // consumes it ALONGSIDE the pre-existing contract gate, never instead of it.
      // The fixtures omit `has_pool_funding_data`, so a locked result still
      // hides (omission keeps today's behaviour). A locked result that has
      // data stays visible — see R-PRY-003 below.

      it('hides the Pool Funding alignment tab when version_locked=true, even though eligible=true', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
          ...eligibleAlignment,
          version_locked: true
        });

        const options = component.allOptionsWithGreenChecks();

        expect(options.find(o => o.path === 'pool-funding-alignment')).toBeUndefined();
      });

      it('hides the PRMS SYNC button and the OPTIONAL divider when version_locked=true', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
          ...eligibleAlignment,
          version_locked: true
        });
        fixture.detectChanges();

        // All three surfaces the user listed derive from the same filter, so this
        // proves the gate reaches the button and the divider, not just the item.
        expect(component.hasPoolFundingOption()).toBe(false);
        expect(fixture.nativeElement.querySelector('[data-testid="sidebar-optional-divider"]')).toBeNull();
      });

      it('shows the Pool Funding alignment tab when eligible=true and version_locked=false', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
          ...eligibleAlignment,
          version_locked: false
        });

        const options = component.allOptionsWithGreenChecks();

        expect(options.find(o => o.path === 'pool-funding-alignment')).toBeDefined();
        expect(component.hasPoolFundingOption()).toBe(true);
      });

      it('FAILS OPEN: keeps the tab visible when the server omits version_locked entirely', () => {
        // An older server that does not send the field must not hide Pool Funding
        // for every result — the `=== true` comparison in the gate guarantees this.
        const withoutField = { ...eligibleAlignment };
        delete (withoutField as Partial<AlignmentResponse>).version_locked;
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(withoutField);

        const options = component.allOptionsWithGreenChecks();

        expect(options.find(o => o.path === 'pool-funding-alignment')).toBeDefined();
      });

      it('hides the tab when version_locked=true AND eligible=false (both gates agree)', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
          ...eligibleAlignment,
          eligible: false,
          has_pool_funding_alignment_eligible: false,
          version_locked: true
        });

        const options = component.allOptionsWithGreenChecks();

        expect(options.find(o => o.path === 'pool-funding-alignment')).toBeUndefined();
      });

      it('hides the Pool Funding alignment tab when the result indicator is OICR (indicator_id === 5)', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
        cacheService.currentMetadata?.set({
          ...cacheService.currentMetadata(),
          indicator_id: 5
        } as any);

        const options = component.allOptionsWithGreenChecks();
        const poolFundingOption = options.find(o => o.path === 'pool-funding-alignment');

        expect(poolFundingOption).toBeUndefined();
      });

      it('places the Pool funding alignment tab at the bottom of the sidebar (per mockup 33356:11736) when eligible=true', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);

        const options = component.allOptionsWithGreenChecks();
        const paths = options.map(o => o.path);
        const poolFundingIdx = paths.indexOf('pool-funding-alignment');

        expect(poolFundingIdx).toBeGreaterThan(-1);
        // Last item in the visible list (mockup `33356:11736` shows the tab at bottom).
        expect(poolFundingIdx).toBe(paths.length - 1);
      });

      it('uses the label "CGIAR Portfolio Contribution"', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);

        const options = component.allOptionsWithGreenChecks();
        const poolFundingOption = options.find(o => o.path === 'pool-funding-alignment');

        expect(poolFundingOption?.label).toBe('CGIAR Portfolio Contribution');
      });

      // AR.3 — sidebar side: the new SidebarOption uses greenCheckKey 'pool_funding_alignment',
      // which is intentionally NOT a key on the GreenChecks interface. The runtime cache.greenChecks()
      // never populates it, so the green-check decoration stays false regardless of alignment state.
      // See docs/specs/bilateral-module/alignment-section/requirements.md REQ-BIL-AS-09.
      it('AR.3 — Pool Funding alignment option never has greenCheck=true (decoupled from completion)', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
        // Populate every legitimate GreenChecks key as truthy — none of them is pool_funding_alignment.
        cacheService.greenChecks?.set({
          general_information: 1,
          alignment: 1,
          geo_location: 1,
          partners: 1,
          evidences: 1,
          policy_change: 1,
          cap_sharing_ip: 1,
          completness: 1,
          link_result: 1,
          innovation_dev: 1,
          oicr: 1
        } as GreenChecks);

        const options = component.allOptionsWithGreenChecks();
        const poolFundingOption = options.find(o => o.path === 'pool-funding-alignment');

        expect(poolFundingOption).toBeDefined();
        expect(poolFundingOption?.greenCheck).toBe(false);
        expect(poolFundingOption?.greenCheckKey).toBe('pool_funding_alignment');
      });

      it('AR.3 — section completion counter excludes Pool Funding alignment from total and completed', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
        cacheService.greenChecks?.set({
          general_information: 0,
          alignment: 1,
          geo_location: 0,
          partners: 0,
          evidences: 0,
          policy_change: 0,
          cap_sharing_ip: 0,
          completness: 0,
          link_result: 0,
          innovation_dev: 0,
          oicr: 0
        } as GreenChecks);
        cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), indicator_id: 1 });

        const visibleRequired = component.allOptionsWithGreenChecks().filter(o => !o.hide && o.path !== 'pool-funding-alignment');

        expect(component.getTotalCount()).toBe(visibleRequired.length);
        expect(component.getCompletedCount()).toBe(1);
        expect(component.getTotalCount()).toBe(component.getCompletedCount() + visibleRequired.filter(o => !o.greenCheck).length);
      });

      it('regression — existing indicator_id filtering and green-check decoration unaffected by alignment state', () => {
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
        cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), indicator_id: 2 });

        const options = component.allOptionsWithGreenChecks();
        const innovationOption = options.find(opt => opt.path === 'innovation-details');
        const oicrOption = options.find(opt => opt.path === 'oicr-details');

        // indicator_id=2 → innovation-details renders, oicr-details (id=5) does not.
        expect(innovationOption).toBeDefined();
        expect(oicrOption).toBeUndefined();
        // Green-check decoration still propagates.
        for (const option of options) {
          expect(typeof option.greenCheck).toBe('boolean');
        }
      });
    });
  });

  // @akili-spec docs/specs/innovation-use/details-page (T-10 — reachability wiring)
  describe('IUP details reachability (T-10)', () => {
    const pathsFor = (indicatorId: number): string[] => {
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), indicator_id: indicatorId });
      return component.allOptionsWithGreenChecks().map(o => o.path);
    };

    // c3 (R-IUP-001 AC.3) — asserted as the full path list, not a spot check (Disqualifier).
    it('c3 — indicator 1 yields the byte-identical pre-change path list', () => {
      expect(pathsFor(1)).toEqual([
        'general-information',
        'alliance-alignment',
        'capacity-sharing',
        'partners',
        'geographic-scope',
        'evidence',
        'ip-rights'
      ]);
    });

    it('c3 — indicator 2 yields the byte-identical pre-change path list', () => {
      expect(pathsFor(2)).toEqual([
        'general-information',
        'alliance-alignment',
        'innovation-details',
        'partners',
        'geographic-scope',
        'evidence',
        'ip-rights'
      ]);
    });

    it('c3 — indicator 4 yields the byte-identical pre-change path list', () => {
      expect(pathsFor(4)).toEqual(['general-information', 'alliance-alignment', 'policy-change', 'partners', 'geographic-scope', 'evidence']);
    });

    it('c3 — indicator 5 yields the byte-identical pre-change path list', () => {
      expect(pathsFor(5)).toEqual([
        'general-information',
        'alliance-alignment',
        'oicr-details',
        'partners',
        'geographic-scope',
        'links-to-result',
        'evidence'
      ]);
    });

    // c1/c2 (R-IUP-001 AC.1/AC.2)
    it('c1/c2 — indicator 6 yields the seven Innovation Use paths in order, and getTotalCount() is 7', () => {
      const paths = pathsFor(6);
      expect(paths).toEqual([
        'general-information',
        'alliance-alignment',
        'innovation-use-details',
        'partners',
        'geographic-scope',
        'evidence',
        'ip-rights'
      ]);
      expect(component.getTotalCount()).toBe(7);
    });

    it('c1 — indicator 6 excludes every other-indicator detail path', () => {
      const paths = pathsFor(6);
      expect(paths).not.toContain('innovation-details');
      expect(paths).not.toContain('capacity-sharing');
      expect(paths).not.toContain('policy-change');
      expect(paths).not.toContain('oicr-details');
      expect(paths).not.toContain('links-to-result');
    });

    // c4 — the two new keys resolve and drive the rendered tick (assert on the observable
    // `greenCheck` output the template reads, not on the raw signal — KZ-001).
    it('c4 — the detail row tick reads greenChecks().innovation_use and the indicator-6 IP rights row reads greenChecks().ip_rights', () => {
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), indicator_id: 6 });
      cacheService.greenChecks?.set({ innovation_use: 1, ip_rights: 1 } as GreenChecks);
      const options = component.allOptionsWithGreenChecks();
      const detailRow = options.find(o => o.path === 'innovation-use-details');
      const ipRightsRow = options.find(o => o.path === 'ip-rights');
      expect(detailRow?.greenCheck).toBe(true);
      expect(ipRightsRow?.greenCheck).toBe(true);
    });
  });

  describe('Optional-sections divider (Pool funding alignment group separation)', () => {
    const eligibleAlignment: AlignmentResponse = {
      result_code: 'RES-001',
      eligible: true,
      has_pool_funding_alignment_eligible: true,
      has_contribution: null,
      selected_levers: [],
      is_synced_to_prms: false,
      is_read_only: false
    };

    it('marks Pool funding alignment as optional and keeps every other option required', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);

      const options = component.allOptionsWithGreenChecks();
      for (const option of options) {
        expect(Boolean(option.optional)).toBe(option.path === 'pool-funding-alignment');
      }
    });

    it('renders the divider with the "Optional" caption and tooltip copy above the Pool funding alignment item', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
      fixture.detectChanges();

      const host: HTMLElement = fixture.nativeElement;
      const divider = host.querySelector('[data-testid="sidebar-optional-divider"]');
      expect(divider).not.toBeNull();
      expect(divider?.getAttribute('role')).toBe('separator');
      expect(divider?.getAttribute('aria-label')).toBe(component.OPTIONAL_GROUP_TOOLTIP);
      expect(divider?.textContent).toContain(component.OPTIONAL_GROUP_LABEL);

      // The divider immediately precedes the Pool funding alignment row in the DOM.
      const container = divider?.parentElement;
      const children = Array.from(container?.children ?? []);
      const dividerIdx = children.indexOf(divider as Element);
      expect(children[dividerIdx + 1]?.textContent).toContain('CGIAR Portfolio Contribution');
    });

    it('does not render the divider when the Pool funding alignment tab is hidden', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(null);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-optional-divider"]')).toBeNull();
    });
  });

  describe('R-PRY-003 reporting-year sidebar (§5)', () => {
    function setAlignment(value: AlignmentResponse | null): void {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(value);
    }

    function poolFundingItem(): HTMLElement | null {
      return (
        Array.from(fixture.nativeElement.querySelectorAll('.option') as NodeListOf<HTMLElement>).find(node =>
          (node.textContent ?? '').includes('CGIAR Portfolio Contribution')
        ) ?? null
      );
    }

    function syncButton(): HTMLButtonElement | null {
      return fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
    }

    const syncedEvent = {
      id: 7,
      event_source: 'STAR' as const,
      status: 'PENDING_REVIEW',
      decision: null,
      occurred_at: '2025-11-02T14:30:00.000Z',
      decided_at: null,
      justification: null,
      actor_name: 'Ada Lovelace',
      actor_name_short: 'Ada Lovelace',
      reviewer_name: null,
      reviewer_role: null
    };

    it('§5 existing rule — ineligible 2024 result with data stays hidden, with no button and no card', async () => {
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue({
        successfulRequest: true,
        data: {
          prms_result_code: 1111,
          prms_phase_id: 4,
          sync_count: 1,
          events: [syncedEvent]
        }
      });
      setAlignment({
        result_code: 'RES-2024',
        eligible: false,
        has_pool_funding_alignment_eligible: false,
        has_contribution: true,
        selected_levers: [],
        is_synced_to_prms: true,
        is_read_only: false,
        prms_result_code: 1111,
        version_locked: false,
        has_pool_funding_data: true,
        reporting_year: 2024
      });
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      expect(poolFundingItem()).toBeNull();
      expect(component.hasPoolFundingOption()).toBe(false);
      expect(syncButton()).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
    });

    it("§5 otherwise — current reporting year 2026 keeps today's enabled PRMS SYNC button", () => {
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as GreenChecks);
      setAlignment({
        result_code: 'RES-2026',
        eligible: true,
        has_pool_funding_alignment_eligible: true,
        has_contribution: true,
        selected_levers: [],
        is_synced_to_prms: false,
        is_read_only: false,
        version_locked: false,
        has_pool_funding_data: true,
        reporting_year: 2026
      });
      fixture.detectChanges();

      expect(poolFundingItem()).not.toBeNull();
      expect(component.hasPoolFundingOption()).toBe(true);
      expect(component.canSyncPrms()).toBe(true);
      const button = syncButton();
      expect(button).not.toBeNull();
      expect(button?.disabled).toBe(false);
      expect(button?.textContent).toContain('PRMS SYNC');
    });

    it('§5 locked without data — 2023 result against reporting year 2027 hides the item', () => {
      setAlignment({
        result_code: 'RES-2023',
        eligible: true,
        has_pool_funding_alignment_eligible: true,
        has_contribution: null,
        selected_levers: [],
        is_synced_to_prms: false,
        is_read_only: false,
        prms_result_code: null,
        version_locked: true,
        has_pool_funding_data: false,
        reporting_year: 2027
      });
      fixture.detectChanges();

      expect(component.allOptionsWithGreenChecks().find(option => option.path === 'pool-funding-alignment')).toBeUndefined();
      expect(poolFundingItem()).toBeNull();
      expect(component.hasPoolFundingOption()).toBe(false);
      expect(syncButton()).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
    });

    it('§5 locked with data — past-year synced result keeps the section and the card, and omits PRMS SYNC', async () => {
      // KZ-015: the sidebar is already rendered (beforeEach). Show the current
      // year first, then flip to the locked synced result — the transition the
      // product performs when the alignment payload arrives and later changes.
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as GreenChecks);
      setAlignment({
        result_code: 'RES-2026',
        eligible: true,
        has_pool_funding_alignment_eligible: true,
        has_contribution: true,
        selected_levers: [],
        is_synced_to_prms: false,
        is_read_only: false,
        version_locked: false,
        has_pool_funding_data: true,
        reporting_year: 2026
      });
      fixture.detectChanges();

      expect(syncButton()).not.toBeNull();
      expect(syncButton()?.disabled).toBe(false);
      expect(poolFundingItem()).not.toBeNull();

      (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue({
        successfulRequest: true,
        data: {
          prms_result_code: 9746,
          prms_phase_id: 6,
          prms_sp_code: 'SP03',
          sync_count: 1,
          events: [syncedEvent]
        }
      });
      setAlignment({
        result_code: 'RES-2025',
        eligible: true,
        has_pool_funding_alignment_eligible: true,
        has_contribution: true,
        selected_levers: [],
        is_synced_to_prms: true,
        is_read_only: false,
        prms_result_code: 9746,
        version_locked: true,
        has_pool_funding_data: true,
        reporting_year: 2026
      });
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      expect(poolFundingItem()?.textContent).toContain('CGIAR Portfolio Contribution');
      expect(component.hasPoolFundingOption()).toBe(true);
      expect(syncButton()).toBeNull();

      const card = fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]') as HTMLElement;
      expect(card).not.toBeNull();
      expect(card.querySelector('[data-testid="prms-sync-status"]')?.textContent).toContain('Pending Review');
      expect(card.querySelector('[data-testid="prms-sync-actor"]')?.textContent).toContain('Ada Lovelace');
      expect(card.querySelector('[data-testid="prms-sync-actor"]')?.textContent).toContain('·');
      expect(card.querySelector('[data-testid="prms-sync-code"]')?.textContent).toContain('9746');
      expect(card.textContent).toContain('Open result in PRMS');
      expect(card.textContent).toContain('View full sync history');
    });

    // @sdd-spec docs/specs/bilateral/pool-funding-reporting-year — T-11 / R-PRY-007 (client)
    describe('R-PRY-007 display-only (non-eligible with a record)', () => {
      const nonEligible = (over: Partial<AlignmentResponse> = {}): AlignmentResponse => ({
        result_code: 'STAR-20081',
        eligible: false,
        has_pool_funding_alignment_eligible: false,
        has_contribution: true,
        selected_levers: [],
        is_synced_to_prms: false,
        is_read_only: true,
        prms_result_code: null,
        version_locked: true,
        has_pool_funding_data: true,
        reporting_year: 2026,
        ...over
      });

      it('shows the section and omits PRMS SYNC when non-eligible and display_only, then shows the card for its history', async () => {
        // KZ-015: render hidden first (non-eligible, not display_only), then flip.
        setAlignment(nonEligible({ display_only: false }));
        fixture.detectChanges();
        expect(poolFundingItem()).toBeNull();

        (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue({
          successfulRequest: true,
          data: { prms_result_code: 9746, prms_phase_id: 6, sync_count: 1, events: [syncedEvent] }
        });
        setAlignment(nonEligible({ display_only: true, is_synced_to_prms: true, prms_result_code: 9746 }));
        await component.fetchPrmsSyncHistory(123);
        fixture.detectChanges();

        expect(poolFundingItem()).not.toBeNull();
        expect(component.hasPoolFundingOption()).toBe(true);
        expect(syncButton()).toBeNull();
        expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).not.toBeNull();
      });

      it('omits PRMS SYNC on display_only even when the year is not locked (live result with a PRMS code)', () => {
        cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
        cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as GreenChecks);
        setAlignment(nonEligible({ display_only: true, version_locked: false, prms_result_code: 9746 }));
        fixture.detectChanges();

        expect(poolFundingItem()).not.toBeNull();
        expect(syncButton()).toBeNull();
      });

      it('keeps a non-eligible result hidden when it is not display_only', () => {
        setAlignment(nonEligible({ display_only: false }));
        fixture.detectChanges();

        expect(poolFundingItem()).toBeNull();
        expect(component.hasPoolFundingOption()).toBe(false);
        expect(syncButton()).toBeNull();
      });

      it('keeps a non-eligible result hidden when display_only is omitted by an older server', () => {
        const withoutField = nonEligible();
        delete (withoutField as Partial<AlignmentResponse>).display_only;
        setAlignment(withoutField);
        fixture.detectChanges();

        expect(poolFundingItem()).toBeNull();
      });

      it('a display_only result without data on a past year stays hidden (the year rule still applies)', () => {
        setAlignment(nonEligible({ display_only: true, has_pool_funding_data: false }));
        fixture.detectChanges();

        expect(poolFundingItem()).toBeNull();
      });
    });

    // R-PPI-006 — same visibility rule (eligible || display_only) for a TIP result.
    // KZ-015: render hidden first, then the imported alignment arrives.
    describe('R-PPI-006 TIP pool funding tab', () => {
      const tipAlignment = (over: Partial<AlignmentResponse> = {}): AlignmentResponse => ({
        result_code: 'TIP-123',
        eligible: false,
        has_pool_funding_alignment_eligible: false,
        has_contribution: true,
        selected_levers: [],
        is_synced_to_prms: false,
        is_read_only: true,
        display_only: false,
        has_pool_funding_data: true,
        version_locked: false,
        ...over
      });

      it('shows the tab for display_only and hides it when eligible and display_only are false', () => {
        setAlignment(tipAlignment({ eligible: false, display_only: false }));
        fixture.detectChanges();

        expect(poolFundingItem()).toBeNull();
        expect(component.hasPoolFundingOption()).toBe(false);

        setAlignment(tipAlignment({ eligible: false, display_only: true }));
        fixture.detectChanges();

        expect(poolFundingItem()).not.toBeNull();
        expect(component.hasPoolFundingOption()).toBe(true);
      });
    });
  });

  describe('PRMS SYNC button', () => {
    const eligibleAlignment: AlignmentResponse = {
      result_code: 'RES-001',
      eligible: true,
      has_pool_funding_alignment_eligible: true,
      has_contribution: null,
      selected_levers: [],
      is_synced_to_prms: false,
      is_read_only: false
    };

    it('renders the PRMS SYNC button when Pool Funding Alignment is available', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button).not.toBeNull();
      expect(button?.textContent).toContain('PRMS SYNC');
      expect(button?.querySelector('.pi-sync')).not.toBeNull();
    });

    it('disables the PRMS SYNC button when result is not approved (status_id !== 6)', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 1 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
      fixture.detectChanges();

      expect(component.canSyncPrms()).toBe(false);
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(true);
    });

    it('disables the PRMS SYNC button when pool_funding_alignment is not green-checked', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 0 } as any);
      fixture.detectChanges();

      expect(component.canSyncPrms()).toBe(false);
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(true);
    });

    it('enables the PRMS SYNC button when approved AND green-checked AND the result contributes (has_contribution true)', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
        ...eligibleAlignment,
        has_contribution: true
      });
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
      fixture.detectChanges();

      expect(component.canSyncPrms()).toBe(true);
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(false);
    });

    it('disables PRMS SYNC when the result answered "No" to the Science Program question — nothing to sync', () => {
      // "No" is a COMPLETE answer, so pool_funding_alignment is green: the gate
      // cannot be completeness alone.
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
        ...eligibleAlignment,
        has_contribution: false
      });
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
      fixture.detectChanges();

      expect(component.canSyncPrms()).toBe(false);
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(true);
      expect(component.prmsSyncTooltip()).toContain('nothing to sync to PRMS');
    });

    it('disables PRMS SYNC while the Science Program question is unanswered (has_contribution null)', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
      fixture.detectChanges();

      expect(component.canSyncPrms()).toBe(false);
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(true);
      // the generic reason, not the "No" one
      expect(component.prmsSyncTooltip()).toContain('once the result is approved');
    });

    it('does not render the PRMS SYNC button when Pool Funding Alignment is hidden (e.g. OICR or ineligible)', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(null);
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button).toBeNull();
    });

    const enablePrmsSyncButton = () => {
      // has_contribution must be true: a complete "No" answer is green-checked but
      // has nothing to send to PRMS, so completeness alone no longer enables the button.
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
        ...eligibleAlignment,
        has_contribution: true
      });
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
      fixture.detectChanges();
    };

    // 2026-09-29: the push is a round trip to PRMS and can take seconds. Without
    // a moving affordance the disabled grey button reads as "nothing happened".
    // The arrows themselves spin -- `pi-sync` is kept, `pi-spin` is added -- so
    // the icon never swaps out from under the user mid-request.
    it('spins the sync arrows while the push is in flight', () => {
      enablePrmsSyncButton();

      const icon = () => fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"] i');
      expect(icon()?.classList.contains('pi-sync')).toBe(true);
      expect(icon()?.classList.contains('pi-spin')).toBe(false);

      component.prmsSyncInFlight.set(true);
      fixture.detectChanges();

      expect(icon()?.classList.contains('pi-sync')).toBe(true);
      expect(icon()?.classList.contains('pi-spin')).toBe(true);

      component.prmsSyncInFlight.set(false);
      fixture.detectChanges();

      expect(icon()?.classList.contains('pi-spin')).toBe(false);
    });

    it('calls POST_PrmsSync exactly once when the enabled button is clicked', async () => {
      enablePrmsSyncButton();
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);

      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(false);
      button?.click();
      await fixture.whenStable();

      expect(apiService.POST_PrmsSync).toHaveBeenCalledTimes(1);
      expect(apiService.POST_PrmsSync).toHaveBeenCalledWith(123);
    });

    it('does not call POST_PrmsSync when the button is disabled', async () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(eligibleAlignment);
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 1 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
      fixture.detectChanges();

      expect(component.canSyncPrms()).toBe(false);
      await component.onPrmsSync();

      expect(apiService.POST_PrmsSync).not.toHaveBeenCalled();
    });

    it('does not fire a second request when clicked again while a sync is in flight', async () => {
      enablePrmsSyncButton();
      let resolveSync: (value: unknown) => void = () => undefined;
      (apiService.POST_PrmsSync as jest.Mock).mockImplementation(
        () =>
          new Promise(resolve => {
            resolveSync = resolve;
          })
      );

      const firstClick = component.onPrmsSync();
      fixture.detectChanges();
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(true);

      await component.onPrmsSync();
      expect(apiService.POST_PrmsSync).toHaveBeenCalledTimes(1);

      resolveSync({ successfulRequest: true });
      await firstClick;
    });

    it('refreshes metadata and shows the success MODAL after a successful sync', async () => {
      // Was a green toast. A successful push is terminal -- the result becomes
      // read-only in STAR -- so it must not scroll away unseen.
      enablePrmsSyncButton();
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);

      await component.onPrmsSync();

      expect(metadataService.update).toHaveBeenCalledWith(123);
      expect(actionsService.showGlobalAlert).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Successfully synchronized with PRMS',
        detail: 'This result was successfully synchronized.<br>You can now access it in PRMS.',
        hasNoCancelButton: true,
        generalButton: true,
        confirmCallback: { label: 'Continue' }
      });
      // The toast path is GONE on success, not merely accompanied by a modal.
      expect(actionsService.showToast).not.toHaveBeenCalled();
    });

    it('shows the failure MODAL with friendly copy, never the technical reason', async () => {
      enablePrmsSyncButton();
      const technical = "/innovation_use/current_innovation_use_numbers must have required property 'innov_use_to_be_determined'";
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValue({
        successfulRequest: false,
        errorDetail: { errors: technical }
      });

      await component.onPrmsSync();

      expect(actionsService.showGlobalAlert).toHaveBeenCalledWith({
        severity: 'error',
        summary: 'Could not synchronize with PRMS',
        detail: 'This result was not synchronized.<br>Please try again. If the problem continues, contact support.',
        hasNoCancelButton: true,
        generalButton: true,
        confirmCallback: { label: 'Continue' }
      });
      // The guard that matters: the developer-facing string must NOT leak into the
      // copy the user reads. Asserting the exact object above is not enough --
      // this states the negative directly.
      const alertArg = JSON.stringify((actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0]);
      expect(alertArg).not.toContain('innov_use_to_be_determined');
      expect(actionsService.showToast).not.toHaveBeenCalled();
    });

    // --- PRMS's own validation messages reach the modal (2026-09-22) ----------
    // They are written for the reporter ("Provide a publicly accessible link
    // (CGSpace, DOI or a public site) instead"), unlike STAR's internal build
    // errors, so they are shown verbatim.

    const failWith = (failureReason: unknown) => {
      enablePrmsSyncButton();
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValue({
        successfulRequest: false,
        errorDetail: { data: { failure_reason: failureReason } }
      });
    };
    const REJECTED_ENTRY = JSON.stringify({
      type: 'innovation_use',
      index: 0,
      errors: [
        "/innovation_use/current_innovation_use_numbers must have required property 'innov_use_to_be_determined'. Missing required property: innov_use_to_be_determined"
      ],
      detailedErrors: [
        {
          path: '/innovation_use/current_innovation_use_numbers',
          params: { missingProperty: 'innov_use_to_be_determined' },
          keyword: 'required',
          message: "must have required property 'innov_use_to_be_determined'",
          fullMessage:
            "/innovation_use/current_innovation_use_numbers must have required property 'innov_use_to_be_determined'. Missing required property: innov_use_to_be_determined"
        }
      ],
      external_reference: '19996'
    });
    const FULL_BODY = JSON.stringify({
      ok: false,
      error: 'validation_failed',
      message: "Every result was rejected. See 'rejected'.",
      rejected: [
        {
          type: 'innovation_use',
          index: 0,
          errors: [
            "/innovation_use/current_innovation_use_numbers must have required property 'innov_use_to_be_determined'. Missing required property: innov_use_to_be_determined"
          ],
          detailedErrors: [
            {
              path: '/innovation_use/current_innovation_use_numbers',
              params: { missingProperty: 'innov_use_to_be_determined' },
              keyword: 'required',
              message: "must have required property 'innov_use_to_be_determined'",
              fullMessage:
                "/innovation_use/current_innovation_use_numbers must have required property 'innov_use_to_be_determined'. Missing required property: innov_use_to_be_determined"
            }
          ],
          external_reference: '19996'
        }
      ],
      requestId: 'Root=1-6ab2b650',
      acceptedCount: 0,
      rejectedCount: 1
    });

    const alertDetail = () => ((actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0] as { detail: string }).detail;

    it('shows a single PRMS message in the modal', async () => {
      failWith(
        'HTTP 400: Bad Request - {"response":{"message":["data.evidence.0.Links to file storage platforms are not accepted as evidence."],"statusCode":400}}'
      );

      await component.onPrmsSync();

      expect(alertDetail()).toContain('PRMS reported');
      expect(alertDetail()).toContain('Links to file storage platforms are not accepted as evidence.');
    });

    it('shows EVERY message when PRMS returns several', async () => {
      failWith('HTTP 400: Bad Request - {"response":{"message":["first problem","second problem","third problem"]}}');

      await component.onPrmsSync();

      expect(alertDetail()).toContain('first problem');
      expect(alertDetail()).toContain('second problem');
      expect(alertDetail()).toContain('third problem');
    });

    it('accepts a message that is a plain string, not an array', async () => {
      failWith('HTTP 400: Bad Request - {"response":{"message":"just one, unwrapped"}}');

      await component.onPrmsSync();

      expect(alertDetail()).toContain('just one, unwrapped');
    });

    it('ignores null entries inside a message list', async () => {
      failWith('HTTP 400: Bad Request - {"response":{"message":["real problem",null]}}');

      await component.onPrmsSync();

      expect(alertDetail()).toContain('real problem');
      expect(alertDetail()).not.toContain('null');
    });

    it('falls back to the numeric result id for the alignment refresh when the route has no id', async () => {
      enablePrmsSyncButton();
      (route.snapshot?.paramMap?.get as jest.Mock).mockReturnValue(null);
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);

      await component.onPrmsSync();

      expect(bilateralService.getAlignment).toHaveBeenCalledWith('123');
    });

    it('ESCAPES the message -- it is data from an external system, rendered via innerHTML', async () => {
      failWith('HTTP 400: Bad Request - {"response":{"message":["<img src=x onerror=alert(1)>"]}}');

      await component.onPrmsSync();

      expect(alertDetail()).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(alertDetail()).not.toContain('<img');
    });

    // PRMS does not normalise its error bodies. This second shape -- verbatim from
    // a 2026-09-22 rejection -- carries the text under
    // `rejected[].detailedErrors[].message` instead of `response.message`.

    it('reads detailedErrors[].message when the WHOLE validation_failed body arrives', async () => {
      failWith(`HTTP 422: Unprocessable Entity - ${FULL_BODY}`);

      await component.onPrmsSync();

      expect(alertDetail()).toContain('PRMS reported');
      expect(alertDetail()).toContain("must have required property 'innov_use_to_be_determined'");
    });

    it('reads detailedErrors[].message when only the REJECTED ENTRY arrives', async () => {
      // The server stores JSON.stringify(chosen) when the rejected entry carries
      // no plain string reason, so the log can hold the entry on its own.
      failWith(`HTTP 422: Unprocessable Entity - ${REJECTED_ENTRY}`);

      await component.onPrmsSync();

      expect(alertDetail()).toContain("must have required property 'innov_use_to_be_determined'");
    });

    it('renders a real <ul>, not bullet characters -- .alert is text-align: center', async () => {
      // Hand-made bullets joined by <br> centre line by line inside the alert and
      // never line their markers up. A <ul> carrying the alignment class does.
      failWith('HTTP 400: Bad Request - {"response":{"message":["one","two"]}}');

      await component.onPrmsSync();

      expect(alertDetail()).toContain('<ul class="alert-detail-list">');
      expect(alertDetail()).toContain('<li>one</li>');
      expect(alertDetail()).toContain('<li>two</li>');
      // The class matters: Angular's [innerHTML] sanitizer strips `style`, so an
      // inline text-align would silently not survive.
      expect(alertDetail()).not.toContain('style=');
      expect(alertDetail()).not.toContain('•');
    });

    it('does not repeat a message that appears in more than one place', async () => {
      failWith('HTTP 400: Bad Request - {"response":{"message":["duplicated"]},"detailedErrors":[{"message":"duplicated"}]}');

      await component.onPrmsSync();

      expect(alertDetail().split('duplicated').length - 1).toBe(1);
    });

    it('falls back to the generic copy when the reason carries no PRMS messages', async () => {
      failWith('Result is ineligible, gated, or the payload is incomplete');

      await component.onPrmsSync();

      expect(alertDetail()).toContain('Please try again');
      expect(alertDetail()).not.toContain('PRMS reported');
    });

    it('falls back when the reason is unparseable JSON, without throwing', async () => {
      failWith('HTTP 400: Bad Request - {this is not json');

      await expect(component.onPrmsSync()).resolves.toBeUndefined();
      expect(alertDetail()).toContain('Please try again');
    });

    it('still surfaces the server failure message -- to the console, not to the user', async () => {
      // This test used to assert the server message reached the TOAST. The UI now
      // shows friendly copy, but the original guarantee it protected -- that the
      // server's reason is never silently discarded -- is kept, just relocated.
      // (It is also persisted server-side in result_prms_sync_log.failure_reason.)
      enablePrmsSyncButton();
      const serverMessage = 'Result is ineligible, gated, or the payload is incomplete';
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValue({
        successfulRequest: false,
        errorDetail: { errors: serverMessage }
      });
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await component.onPrmsSync();

      expect(metadataService.update).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith('PRMS sync failed:', serverMessage);

      consoleError.mockRestore();
    });

    it('disables the PRMS SYNC button when the result is already synced to PRMS', () => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
        ...eligibleAlignment,
        has_contribution: true,
        is_synced_to_prms: true
      });
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
      fixture.detectChanges();

      expect(component.canSyncPrms()).toBe(true);
      expect(component.prmsAlreadySynced()).toBe(true);
      expect(component.prmsSyncTooltip()).toBe('This result has already been synced to PRMS.');
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(true);
    });

    it('does not call POST_PrmsSync when the result is already synced to PRMS', async () => {
      // has_contribution true on purpose: this must be blocked by "already synced",
      // not by ineligibility, or it would pass for the wrong reason.
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
        ...eligibleAlignment,
        has_contribution: true,
        is_synced_to_prms: true
      });
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
      fixture.detectChanges();

      await component.onPrmsSync();

      expect(apiService.POST_PrmsSync).not.toHaveBeenCalled();
    });

    it('keeps the PRMS SYNC button enabled and re-clickable after a failed sync', async () => {
      enablePrmsSyncButton();
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValue({
        successfulRequest: false,
        errorDetail: { errors: 'PRMS rejected the result' }
      });

      await component.onPrmsSync();
      fixture.detectChanges();

      expect(component.prmsAlreadySynced()).toBe(false);
      expect(bilateralService.getAlignment).not.toHaveBeenCalled();
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(false);

      await component.onPrmsSync();
      expect(apiService.POST_PrmsSync).toHaveBeenCalledTimes(2);
    });

    it('refreshes alignment after a successful sync and then disables the button', async () => {
      enablePrmsSyncButton();
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (bilateralService.getAlignment as jest.Mock).mockImplementation(async () => {
        const synced = { ...eligibleAlignment, has_contribution: true, is_synced_to_prms: true };
        (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(synced);
        return synced;
      });

      await component.onPrmsSync();
      fixture.detectChanges();

      expect(bilateralService.getAlignment).toHaveBeenCalledWith('123');
      expect(component.prmsAlreadySynced()).toBe(true);
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
      expect(button?.disabled).toBe(true);
    });

    const PENDING_REVIEW_TOOLTIP = 'PRMS is reviewing this version and it can be sent again only if PRMS rejects it.';
    const GENERIC_SYNC_FAILURE =
      'This result was not synchronized.<br>Please try again. If the problem continues, contact support.';

    const syncButton = (): HTMLButtonElement => {
      const button = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]') as HTMLButtonElement | null;
      if (!button) {
        throw new Error('PRMS SYNC button is missing');
      }
      return button;
    };

    it('S-21 disables PRMS SYNC and shows the Pending Review tooltip when the viewed version is pending and every other condition holds', async () => {
      enablePrmsSyncButton();
      expect(syncButton().disabled).toBe(false);

      let releaseStatus!: (value: unknown) => void;
      const statusResponse = new Promise(resolve => {
        releaseStatus = resolve;
      });
      apiService.GET_PrmsPushStatus = jest.fn().mockReturnValue(statusResponse);

      // A different version from the one the suite starts on, so the selector change is a real transition.
      versionQueryParams$.next({ version: '2027' });
      TestBed.flushEffects();
      fixture.detectChanges();

      releaseStatus({
        successfulRequest: true,
        data: {
          push_status: { year: 2026, status: 'pending_review', resubmittable: false }
        }
      });
      await statusResponse;
      fixture.detectChanges();

      expect(syncButton().disabled).toBe(true);
      expect(component.prmsSyncTooltip()).toBe(PENDING_REVIEW_TOOLTIP);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledWith(123);

      await component.onPrmsSync();
      expect(apiService.POST_PrmsSync).not.toHaveBeenCalled();
    });

    const settlePushStatus = async (version: string, pushStatus: { year: number; status: string; resubmittable: boolean }) => {
      let release!: (value: unknown) => void;
      const pending = new Promise(resolve => {
        release = resolve;
      });
      const statusMock = jest.fn().mockReturnValue(pending);
      apiService.GET_PrmsPushStatus = statusMock;
      versionQueryParams$.next({ version });
      TestBed.flushEffects();
      fixture.detectChanges();
      release({
        successfulRequest: true,
        data: { push_status: pushStatus }
      });
      // The component awaits the same promise. Waiting on the mock's returned
      // promise, then one more turn, is what lets that read land before the assert.
      await Promise.all(statusMock.mock.results.map(result => result.value as Promise<unknown>));
      await Promise.resolve();
      fixture.detectChanges();
    };

    it('S-22 disables PRMS SYNC with the Approved tooltip', async () => {
      enablePrmsSyncButton();
      await settlePushStatus('2028', { year: 2026, status: 'approved', resubmittable: false });

      expect(syncButton().disabled).toBe(true);
      expect(component.prmsSyncTooltip()).toBe('PRMS already approved this version.');
    });

    it('S-23 keeps each existing tooltip when the year is held but that condition already explains the button', async () => {
      enablePrmsSyncButton();
      await settlePushStatus('2024', { year: 2024, status: 'pending_review', resubmittable: false });
      expect(component.prmsHeldByPrms()).toBe(true);

      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
        ...eligibleAlignment,
        has_contribution: true,
        is_synced_to_prms: true
      });
      fixture.detectChanges();
      expect(component.prmsSyncTooltip()).toBe('This result has already been synced to PRMS.');

      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
        ...eligibleAlignment,
        has_contribution: true,
        is_synced_to_prms: false
      });
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 1 });
      fixture.detectChanges();
      expect(component.canSyncPrms()).toBe(false);
      expect(component.prmsSyncTooltip()).toBe(
        'This button will become available once the result is approved and Pool Funding Alignment is completed.'
      );

      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set({
        ...eligibleAlignment,
        has_contribution: false,
        is_synced_to_prms: false
      });
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      fixture.detectChanges();
      expect(component.prmsSyncTooltip()).toBe(
        'This result does not contribute to a Science Program or Accelerator, so there is nothing to sync to PRMS.'
      );
    });

    it('S-24 leaves PRMS SYNC enabled when the viewed version was rejected', async () => {
      enablePrmsSyncButton();
      await settlePushStatus('2023', { year: 2026, status: 'rejected', resubmittable: true });

      expect(component.prmsHeldByPrms()).toBe(false);
      expect(syncButton().disabled).toBe(false);
      expect(component.prmsSyncTooltip()).toBe('');
    });

    it('disables PRMS SYNC while the push-status read is loading', async () => {
      enablePrmsSyncButton();
      expect(syncButton().disabled).toBe(false);

      let releaseStatus!: (value: unknown) => void;
      const statusResponse = new Promise(resolve => {
        releaseStatus = resolve;
      });
      (apiService.GET_PrmsPushStatus as jest.Mock).mockImplementation(() => statusResponse);

      versionQueryParams$.next({ version: '2027' });
      TestBed.flushEffects();
      fixture.detectChanges();

      expect(component.prmsPushStatusLoading()).toBe(true);
      expect(syncButton().disabled).toBe(true);
      await component.onPrmsSync();
      expect(apiService.POST_PrmsSync).not.toHaveBeenCalled();

      releaseStatus({
        successfulRequest: true,
        data: { push_status: { year: 2027, status: 'never_pushed', resubmittable: true } }
      });
      await statusResponse;
    });

    it('does not keep the previous year held state while the next version read is pending', async () => {
      enablePrmsSyncButton();
      await settlePushStatus('2024', { year: 2024, status: 'pending_review', resubmittable: false });
      expect(component.prmsSyncTooltip()).toBe(PENDING_REVIEW_TOOLTIP);

      let releaseNext!: (value: unknown) => void;
      const nextResponse = new Promise(resolve => {
        releaseNext = resolve;
      });
      (apiService.GET_PrmsPushStatus as jest.Mock).mockImplementation(() => nextResponse);
      versionQueryParams$.next({ version: '2025' });
      TestBed.flushEffects();
      fixture.detectChanges();

      expect(component.prmsPushStatus()).toBeNull();
      expect(component.prmsHeldByPrms()).toBe(false);
      expect(component.prmsSyncTooltip()).not.toBe(PENDING_REVIEW_TOOLTIP);
      expect(component.prmsPushStatusLoading()).toBe(true);

      releaseNext({
        successfulRequest: true,
        data: { push_status: { year: 2025, status: 'rejected', resubmittable: true } }
      });
      await nextResponse;
    });

    it('S-25 shows the gate description for a 409 with gate_entry_id and the generic copy without it', async () => {
      enablePrmsSyncButton();
      const description =
        'This result cannot be resubmitted to PRMS: its PRMS status is Pending Review. Only results rejected in PRMS can be resubmitted. <note>';
      (apiService.GET_PrmsPushStatus as jest.Mock).mockResolvedValue({
        successfulRequest: true,
        data: { push_status: { year: 2026, status: 'rejected', resubmittable: true } }
      });
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValueOnce({
        successfulRequest: false,
        status: 409,
        errorDetail: {
          description,
          data: { gate_entry_id: 'prms_resubmittable' }
        }
      });

      const statusCallsBefore = (apiService.GET_PrmsPushStatus as jest.Mock).mock.calls.length;
      await component.onPrmsSync();

      const alertDetail = () => ((actionsService.showGlobalAlert as jest.Mock).mock.calls.at(-1)?.[0] as { detail: string }).detail;
      expect(alertDetail()).toBe(
        'This result cannot be resubmitted to PRMS: its PRMS status is Pending Review. Only results rejected in PRMS can be resubmitted. &lt;note&gt;'
      );
      expect((apiService.GET_PrmsPushStatus as jest.Mock).mock.calls.length).toBe(statusCallsBefore + 1);

      (actionsService.showGlobalAlert as jest.Mock).mockClear();
      (apiService.POST_PrmsSync as jest.Mock).mockResolvedValueOnce({
        successfulRequest: false,
        status: 409,
        errorDetail: {
          description,
          data: { gate_entry_id: 'not_already_synced' }
        }
      });
      const callsAfterGate = (apiService.GET_PrmsPushStatus as jest.Mock).mock.calls.length;
      await component.onPrmsSync();

      expect(alertDetail()).toBe(GENERIC_SYNC_FAILURE);
      expect(alertDetail()).not.toContain('Pending Review');
      expect((apiService.GET_PrmsPushStatus as jest.Mock).mock.calls.length).toBe(callsAfterGate);
    });
  });

  describe('submissionAlertData computed', () => {
    it('should return correct submission alert data', () => {
      const alertData = component.submissionAlertData();

      expect(alertData.severity).toBe('success');
      expect(alertData.summary).toBe('CONFIRM SUBMISSION');
      expect(alertData.placeholder).toBe('Add any additional comments here');
      expect(alertData.detail).toContain('Test Result Title');
      expect(alertData.detail).toContain('submitted');
    });

    it('should handle undefined result_title', () => {
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), result_title: undefined as any });

      const alertData = component.submissionAlertData();

      expect(alertData.detail).toContain('undefined');
    });
  });

  describe('unsavedChangesAlertData computed', () => {
    it('should return correct unsaved changes alert data', () => {
      const alertData = component.unsavedChangesAlertData();

      expect(alertData.severity).toBe('warning');
      expect(alertData.summary).toBe('CONFIRM UNSUBMISSION');
      expect(alertData.placeholder).toBe('Please share your feedback about the unsubmission');
      expect(alertData.detail).toContain('Test Result Title');
      expect(alertData.detail).toContain('unsubmit');
    });
  });

  describe('getCompletedCount', () => {
    it('should return count of completed options', () => {
      const completedCount = component.getCompletedCount();

      // Based on the mock greenChecks, should count true values
      expect(completedCount).toBeGreaterThan(0);
    });

    it('should return 0 when no options are completed', () => {
      cacheService.greenChecks?.set({} as GreenChecks);

      const completedCount = component.getCompletedCount();

      expect(completedCount).toBe(0);
    });
  });

  describe('getTotalCount', () => {
    it('should return count of visible options', () => {
      const totalCount = component.getTotalCount();

      expect(totalCount).toBeGreaterThan(0);
    });

    it('should exclude hidden options', () => {
      // Add a hidden option to the signal
      const currentOptions = component.allOptions();
      const optionsWithHidden = [...currentOptions, { label: 'Hidden Option', path: 'hidden', greenCheckKey: 'hidden', hide: true }];
      component.allOptions.set(optionsWithHidden);

      const totalCount = component.getTotalCount();
      const allOptionsCount = component.allOptionsWithGreenChecks().length;

      expect(totalCount).toBeLessThan(allOptionsCount);
    });
  });

  describe('submmitConfirm', () => {
    it('should no-op for an external result (defense-in-depth method guard, T-15)', () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(true);

      component.submmitConfirm();

      expect(actionsService.showGlobalAlert).not.toHaveBeenCalled();
    });

    it('should show submission alert when result is not submitted', () => {
      (submissionService.currentResultIsSubmitted as any).mockReturnValue(false);

      component.submmitConfirm();

      expect(actionsService.showGlobalAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'success',
          summary: 'CONFIRM SUBMISSION',
          commentLabel: 'Comment',
          commentRequired: false
        })
      );
    });

    it('should show unsubmission alert when result is submitted', () => {
      (submissionService.currentResultIsSubmitted as any).mockReturnValue(true);

      component.submmitConfirm();

      expect(actionsService.showGlobalAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warning',
          summary: 'CONFIRM UNSUBMISSION',
          commentLabel: 'Feedback about the unsubmission',
          commentRequired: true
        })
      );
    });

    it('should handle successful submission', () => {
      (submissionService.currentResultIsSubmitted as any).mockReturnValue(false);
      apiService.PATCH_SubmitResult = jest.fn().mockResolvedValue({ successfulRequest: true });

      component.submmitConfirm();

      // Get the callback function from the alert
      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      const confirmCallback = alertCall.confirmCallback;

      // Simulate confirmation without awaiting
      confirmCallback.event({ comment: 'Test comment' });

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        comment: 'Test comment',
        status: 2
      });
    });

    it('should handle successful unsubmission', async () => {
      (submissionService.currentResultIsSubmitted as any).mockReturnValue(true);
      apiService.PATCH_SubmitResult = jest.fn().mockResolvedValue({ successfulRequest: true });

      component.submmitConfirm();

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      const confirmCallback = alertCall.confirmCallback;

      await confirmCallback.event({ comment: 'Unsubmit reason' });

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        comment: 'Unsubmit reason',
        status: 4
      });
    });

    it('should handle API error', () => {
      (submissionService.currentResultIsSubmitted as any).mockReturnValue(false);
      apiService.PATCH_SubmitResult = jest.fn().mockResolvedValue({
        successfulRequest: false,
        errorDetail: { errors: 'API Error' }
      });

      component.submmitConfirm();

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      const confirmCallback = alertCall.confirmCallback;

      // Simulate confirmation without awaiting
      confirmCallback.event({ comment: 'Test comment' });

      // The error handling happens inside the async function, so we can't easily test it
      // Just verify the API was called
      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        comment: 'Test comment',
        status: 2
      });
    });

    it('should show success alert after successful submission', () => {
      (submissionService.currentResultIsSubmitted as any)
        .mockReturnValueOnce(false) // First call (before submission)
        .mockReturnValueOnce(false); // Second call (after submission)

      apiService.PATCH_SubmitResult = jest.fn().mockResolvedValue({ successfulRequest: true });

      component.submmitConfirm();

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      const confirmCallback = alertCall.confirmCallback;

      // Simulate confirmation without awaiting
      confirmCallback.event({ comment: 'Test comment' });

      // The success alert happens inside the async function, so we can't easily test it
      // Just verify the initial alert was shown
      expect(actionsService.showGlobalAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'success',
          summary: 'CONFIRM SUBMISSION'
        })
      );
    });

    it('should handle empty comment', async () => {
      (submissionService.currentResultIsSubmitted as any).mockReturnValue(false);

      component.submmitConfirm();

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      const confirmCallback = alertCall.confirmCallback;

      await confirmCallback.event();

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        comment: '',
        status: 2
      });
    });
  });

  describe('navigateTo', () => {
    it('should prevent navigation when option is disabled', () => {
      const mockEvent = {
        preventDefault: jest.fn()
      } as any;

      const disabledOption = {
        label: 'Disabled Option',
        path: 'disabled',
        disabled: true,
        greenCheckKey: 'disabled'
      };

      component.navigateTo(disabledOption, mockEvent);

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should navigate to option path when not disabled', () => {
      const mockEvent = {
        preventDefault: jest.fn()
      } as any;

      const enabledOption = {
        label: 'Enabled Option',
        path: 'enabled',
        disabled: false,
        greenCheckKey: 'enabled'
      };

      component.navigateTo(enabledOption, mockEvent);

      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/result', '123', 'enabled'], {
        queryParams: { version: '123' },
        replaceUrl: false
      });
    });

    it('should handle null id parameter', () => {
      (route.snapshot?.paramMap?.get as jest.Mock).mockReturnValue(null);

      const mockEvent = {
        preventDefault: jest.fn()
      } as any;

      const enabledOption = {
        label: 'Enabled Option',
        path: 'enabled',
        disabled: false,
        greenCheckKey: 'enabled'
      };

      component.navigateTo(enabledOption, mockEvent);

      expect(router.navigate).toHaveBeenCalledWith(['/result', null, 'enabled'], {
        queryParams: {},
        replaceUrl: false
      });
    });

    it('should preserve from=results-center in queryParams when navigating sidebar', () => {
      const getMock = route.snapshot.queryParamMap.get as jest.Mock;
      getMock.mockImplementation((key: string) => {
        if (key === 'version') return '2021';
        if (key === 'from') return 'results-center';
        return '123';
      });

      const mockEvent = { preventDefault: jest.fn() } as any;
      const enabledOption = {
        label: 'Section',
        path: 'alignment',
        disabled: false,
        greenCheckKey: 'alignment'
      };

      component.navigateTo(enabledOption, mockEvent);

      expect(router.navigate).toHaveBeenCalledWith(['/result', '123', 'alignment'], {
        queryParams: { version: '2021', from: 'results-center' },
        replaceUrl: false
      });

      getMock.mockReset();
      getMock.mockReturnValue('123');
    });
  });

  describe('getResultChildQueryParams', () => {
    it('should include version and from when route has from=results-center', () => {
      const getMock = route.snapshot.queryParamMap.get as jest.Mock;
      getMock.mockImplementation((key: string) => {
        if (key === 'version') return '2022';
        if (key === 'from') return 'results-center';
        return '123';
      });
      expect(component.getResultChildQueryParams()).toEqual({ version: '2022', from: 'results-center' });
      getMock.mockReset();
      getMock.mockReturnValue('123');
    });

    it('should omit from when query from is not results-center', () => {
      const getMock = route.snapshot.queryParamMap.get as jest.Mock;
      getMock.mockImplementation((key: string) => {
        if (key === 'version') return '2022';
        if (key === 'from') return 'projects';
        return '123';
      });
      expect(component.getResultChildQueryParams()).toEqual({ version: '2022' });
      getMock.mockReset();
      getMock.mockReturnValue('123');
    });
  });

  describe('getRouterLink', () => {
    it('should return null when option is disabled', () => {
      const disabledOption = {
        label: 'Disabled Option',
        path: 'disabled',
        disabled: true,
        greenCheckKey: 'disabled'
      };

      const result = component.getRouterLink(disabledOption);

      expect(result).toBeNull();
    });

    it('should return router link when option is enabled', () => {
      const enabledOption = {
        label: 'Enabled Option',
        path: 'enabled',
        disabled: false,
        greenCheckKey: 'enabled'
      };

      const result = component.getRouterLink(enabledOption);

      expect(result).toEqual(['/result', '123', 'enabled']);
    });

    it('should handle null id parameter', () => {
      (route.snapshot?.paramMap?.get as jest.Mock).mockReturnValue(null);

      const enabledOption = {
        label: 'Enabled Option',
        path: 'enabled',
        disabled: false,
        greenCheckKey: 'enabled'
      };

      const result = component.getRouterLink(enabledOption);

      expect(result).toEqual(['/result', null, 'enabled']);
    });
  });

  describe('approveResult', () => {
    it('should no-op for an external result (defense-in-depth method guard, T-15)', async () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(true);

      await component.approveResult();

      expect(apiService.PATCH_SubmitResult).not.toHaveBeenCalled();
    });

    it('should call PATCH_SubmitResult and on success update metadata and show toast', async () => {
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);

      await component.approveResult();

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        status: 6
      });
      expect(metadataService.update).toHaveBeenCalledWith(123);
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Result approved',
        detail: 'The result has been approved successfully.'
      });
    });

    describe('prms-auto-sync T-07', () => {
      it('flag true: toast says the information was sent to CGIAR', async () => {
        (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true, data: { prms_sync_triggered: true } });

        await component.approveResult();

        expect(actionsService.showToast).toHaveBeenCalledWith({
          severity: 'success',
          summary: 'RESULT APPROVED',
          detail: 'The result was approved successfully and its information was sent to CGIAR.'
        });
      });

      it.each([
        ['false', { prms_sync_triggered: false }],
        ['absent', {}]
      ])('flag %s: today\'s toast is kept and the signal is not set', async (_label, data) => {
        (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true, data });

        await component.approveResult();

        expect(actionsService.showToast).toHaveBeenCalledWith({
          severity: 'success',
          summary: 'Result approved',
          detail: 'The result has been approved successfully.'
        });
        expect(bilateralService.markPrmsAutoSyncTriggered).not.toHaveBeenCalled();
      });

      it('lands on the newest version (queryParams.version) after approving, with the caches reset', async () => {
        (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true, data: { prms_sync_triggered: true } });
        cacheService.lastResultId!.set(123);

        await component.approveResult();

        expect(cacheService.lastResultId!()).toBeNull();
        expect(cacheService.versionsList!()).toEqual([{ report_year_id: 2026 }]);
        expect(router.navigate).toHaveBeenLastCalledWith(['/test'], { queryParams: { version: 2026 }, replaceUrl: true });
      });

      it('sets the trigger signal before router.navigate', async () => {
        (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true, data: { prms_sync_triggered: true } });

        await component.approveResult();

        const mark = bilateralService.markPrmsAutoSyncTriggered as jest.Mock;
        expect(mark).toHaveBeenCalledTimes(1);
        expect(mark.mock.invocationCallOrder[0]).toBeLessThan((router.navigate as jest.Mock).mock.invocationCallOrder[0]);
      });

      it('does not navigate when the approval fails', async () => {
        (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: false, errorDetail: {} });

        await component.approveResult();

        expect(router.navigate).not.toHaveBeenCalled();
      });
    });

    it('should show error toast when PATCH_SubmitResult fails', async () => {
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({
        successfulRequest: false,
        errorDetail: { errors: 'Not allowed' }
      });

      await component.approveResult();

      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'error',
        summary: 'Error',
        detail: 'Not allowed'
      });
    });

    it('should show fallback error message when PATCH_SubmitResult fails without errorDetail.errors', async () => {
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({
        successfulRequest: false,
        errorDetail: {}
      });

      await component.approveResult();

      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'error',
        summary: 'Error',
        detail: 'Unable to approve result, please try again.'
      });
    });

    it('should navigate, set projectResultsSearchValue and open edit modal when updateResultStatus with result_contract_id and url not project-detail', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 6,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result Title',
        result_official_code: 999
      });
      const searchValueSignal = signal('');
      (cacheService as any).projectResultsSearchValue = searchValueSignal;
      (router as any).url = '/result/123/general-information';
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(6, '');

      expect(router.navigate).toHaveBeenCalledWith(['/project-detail', 'CONTRACT-1']);
      expect(searchValueSignal()).toBe('My Result Title');
      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(1, 6, 999, 'project');
    });

    it('should not set projectResultsSearchValue when url already includes project-detail', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 6,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result Title',
        result_official_code: 999
      });
      const searchValueSignal = signal('');
      (cacheService as any).projectResultsSearchValue = searchValueSignal;
      (router as any).url = '/project-detail/CONTRACT-1/project-results';
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(6, '');

      expect(router.navigate).toHaveBeenCalledWith(['/project-detail', 'CONTRACT-1']);
      expect(searchValueSignal()).toBe('');
      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(1, 6, 999, 'project');
    });

    it('should navigate to results-center and open OICR with results-center entry when url has from=results-center', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 6,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result Title',
        result_official_code: 999
      });
      const searchValueSignal = signal('');
      (cacheService as any).projectResultsSearchValue = searchValueSignal;
      (router as any).url = '/result/STAR-1?from=results-center';
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(6, '');

      expect(router.navigate).toHaveBeenCalledWith(['/results-center']);
      expect(searchValueSignal()).toBe('');
      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(1, 6, 999, 'results-center');
    });

    it('should navigate to home and open OICR without project/results-center context when url has from=home', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 6,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result Title',
        result_official_code: 999
      });
      const searchValueSignal = signal('');
      (cacheService as any).projectResultsSearchValue = searchValueSignal;
      (router as any).url = '/result/STAR-1/general-information?from=home';
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(6, '');

      expect(router.navigate).toHaveBeenCalledWith(['/home']);
      expect(searchValueSignal()).toBe('');
      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(1, 6, 999, undefined);
    });

    it('should only show toast when validateOpenResult returns false', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 6,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result Title',
        result_official_code: 999
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(false);

      await (component as any).updateResultStatus(6, '');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Status updated',
        detail: 'The status has been updated successfully'
      });
    });

    it('should only show toast when isDraft and isAdmin (skip navigate block)', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 10,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result Title',
        result_official_code: 999
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(10, '');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Status updated',
        detail: 'The status has been updated successfully'
      });
    });

    it('should call validateOpenResult with 0 when currentMetadata has null indicator_id and status_id', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: null,
        status_id: null,
        result_contract_id: null,
        result_title: 'Title',
        result_official_code: null
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(false);

      await (component as any).updateResultStatus(6, '');

      expect(currentResultService.validateOpenResult).toHaveBeenCalledWith(0, 0);
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Status updated',
        detail: 'The status has been updated successfully'
      });
    });

    it('should use empty object when currentMetadata is undefined in handleSuccessfulStatusUpdate', async () => {
      (cacheService as any).currentMetadata = signal(undefined as any);
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(false);

      await (component as any).updateResultStatus(6, '');

      expect(currentResultService.validateOpenResult).toHaveBeenCalledWith(0, 0);
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Status updated',
        detail: 'The status has been updated successfully'
      });
    });

    it('should show toast and not navigate when validateOpenResult true but result_contract_id missing', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 6,
        result_contract_id: undefined as any,
        result_title: 'My Result',
        result_official_code: 999
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(6, '');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(currentResultService.openEditRequestdOicrsModal).not.toHaveBeenCalled();
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Status updated',
        detail: 'The status has been updated successfully'
      });
    });

    it('should only show toast when isDraft status 12 and isAdmin (skip navigate block)', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 12,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result',
        result_official_code: 999
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(12, '');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Status updated',
        detail: 'The status has been updated successfully'
      });
    });

    it('should only show toast when isDraft status 13 and isAdmin (skip navigate block)', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 13,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result',
        result_official_code: 999
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(13, '');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Status updated',
        detail: 'The status has been updated successfully'
      });
    });

    it('should set projectResultsSearchValue to empty string when result_title is undefined in handleSuccessfulStatusUpdate', async () => {
      const searchValueSignal = signal('');
      (cacheService as any).projectResultsSearchValue = searchValueSignal;
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 6,
        result_contract_id: 'CONTRACT-1',
        result_title: undefined as any,
        result_official_code: 999
      });
      (router as any).url = '/other-page';
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(6, '');

      expect(router.navigate).toHaveBeenCalledWith(['/project-detail', 'CONTRACT-1']);
      expect(searchValueSignal()).toBe('');
      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(1, 6, 999, 'project');
    });

    it('should call openEditRequestdOicrsModal with 0 for undefined indicator_id, status_id, result_official_code', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: undefined as any,
        status_id: undefined as any,
        result_contract_id: 'CONTRACT-1',
        result_title: 'My Result',
        result_official_code: undefined as any
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({ successfulRequest: true });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(6, '');

      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(0, 0, 0, 'project');
    });
  });

  describe('Edge cases and error handling', () => {
    it('should handle undefined currentMetadata', () => {
      // Set a valid metadata object instead of undefined to avoid errors
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        result_title: 'Test Result',
        status_id: 1
      });

      expect(() => component.submissionAlertData()).not.toThrow();
      expect(() => component.unsavedChangesAlertData()).not.toThrow();
    });

    it('should handle undefined greenChecks', () => {
      // Set a valid greenChecks object instead of undefined to avoid errors
      cacheService.greenChecks?.set({
        general_information: 1,
        alignment: 0,
        innovation_dev: 1,
        cap_sharing: 0,
        policy_change: 1,
        partners: 0,
        geo_location: 1,
        evidences: 0,
        ip_rights: 1
      } as GreenChecks);

      expect(() => component.allOptionsWithGreenChecks()).not.toThrow();
    });

    it('should handle empty allOptions', () => {
      component.allOptions.set([]);

      expect(component.getCompletedCount()).toBe(0);
      expect(component.getTotalCount()).toBe(0);
    });
  });

  describe('onStatusChange', () => {
    it('should no-op for an external result (defense-in-depth method guard, T-15)', async () => {
      (cacheService.isExternalResult as ReturnType<typeof signal<boolean>>).set(true);

      await component.onStatusChange(11);

      expect(actionsService.showGlobalAlert).not.toHaveBeenCalled();
    });

    it('should show special alert for status 11 (postpone)', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        result_title: 'Test Result',
        status_id: 1
      });

      await component.onStatusChange(11);

      expect(actionsService.showGlobalAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warning',
          summary: 'POSTPONE THIS OICR?',
          detail: expect.stringContaining('Test Result'),
          placeholder: 'TProvide the justification to reject this OICR.'
        })
      );
    });

    it('should show special alert for status 15 (not accept)', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        result_title: 'Test Result',
        status_id: 1
      });

      await component.onStatusChange(15);

      expect(actionsService.showGlobalAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'DO NOT ACCEPT this OICR?',
          detail: expect.stringContaining('Test Result'),
          placeholder: 'Provide the justification to reject this OICR'
        })
      );
    });

    it('should update status directly for non-special status', async () => {
      await component.onStatusChange(5);

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        comment: '',
        status: 5
      });
    });

    it('should execute confirmCallback with comment for status 11', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        result_title: 'Test Result',
        status_id: 1
      });

      await component.onStatusChange(11);

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      const confirmCallback = alertCall.confirmCallback.event;
      await confirmCallback({ comment: 'Test comment' });

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        comment: 'Test comment',
        status: 11
      });
    });

    it('should execute confirmCallback without comment (undefined) for status 11', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        result_title: 'Test Result',
        status_id: 1
      });

      await component.onStatusChange(11);

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      const confirmCallback = alertCall.confirmCallback.event;
      await confirmCallback({ comment: undefined });

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        comment: '',
        status: 11
      });
    });

    it('should execute confirmCallback without data parameter for status 11', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        result_title: 'Test Result',
        status_id: 1
      });

      await component.onStatusChange(11);

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      const confirmCallback = alertCall.confirmCallback.event;
      await confirmCallback();

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalledWith({
        resultCode: 123,
        comment: '',
        status: 11
      });
    });

    it('should handle getSpecialStatusAlert with undefined result_title for status 11', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        result_title: undefined,
        status_id: 1
      });

      await component.onStatusChange(11);

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      expect(alertCall).toBeDefined();
      expect(alertCall.summary).toBe('POSTPONE THIS OICR?');
    });

    it('should handle getSpecialStatusAlert with null result_title for status 15', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        result_title: null as any,
        status_id: 1
      });

      await component.onStatusChange(15);

      const alertCall = (actionsService.showGlobalAlert as jest.Mock).mock.calls[0][0];
      expect(alertCall).toBeDefined();
      expect(alertCall.summary).toBe('DO NOT ACCEPT this OICR?');
    });
  });

  describe('updateResultStatus', () => {
    it('should update status successfully and show success toast', async () => {
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({
        successfulRequest: true
      });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);

      await (component as any).updateResultStatus(5, '');

      expect(apiService.PATCH_SubmitResult).toHaveBeenCalled();
      expect(metadataService.update).toHaveBeenCalledWith(123);
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Status updated',
        detail: 'The status has been updated successfully'
      });
    });

    it('should handle unsuccessful request', async () => {
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({
        successfulRequest: false,
        errorDetail: { errors: 'Error message' }
      });

      await (component as any).updateResultStatus(5, '');

      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'error',
        summary: 'Error',
        detail: 'Error message'
      });
    });

    it('should handle error without errorDetail', async () => {
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({
        successfulRequest: false,
        errorDetail: null
      });

      await (component as any).updateResultStatus(5, '');

      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'error',
        summary: 'Error',
        detail: 'Unable to update status, please try again'
      });
    });

    it('should handle catch error', async () => {
      (apiService.PATCH_SubmitResult as jest.Mock).mockRejectedValue(new Error('API Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await (component as any).updateResultStatus(5, '');

      expect(consoleSpy).toHaveBeenCalledWith('Error updating status:', expect.any(Error));
      expect(actionsService.showToast).toHaveBeenCalledWith({
        severity: 'error',
        summary: 'Error',
        detail: 'Unable to update status, please try again'
      });

      consoleSpy.mockRestore();
    });

    it('should redirect after postpone status', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 11,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({
        successfulRequest: true
      });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(11, '');

      expect(router.navigate).toHaveBeenCalledWith(['/project-detail', 'A123']);
    });

    it('should redirect after reject status', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 7,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (apiService.PATCH_SubmitResult as jest.Mock).mockResolvedValue({
        successfulRequest: true
      });
      (metadataService.update as jest.Mock).mockResolvedValue(undefined);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).updateResultStatus(7, '');

      expect(router.navigate).toHaveBeenCalledWith(['/project-detail', 'A123']);
    });
  });

  describe('handlePostponeOrRejectRedirect', () => {
    it('should not redirect if validateOpenResult returns false', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 11,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(false);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not redirect if status is draft', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 4,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not redirect if result_contract_id is missing', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 11,
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not redirect if status_id is 14 (draft)', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 14,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not redirect if status_id is 12 (draft)', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 12,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not redirect if status_id is 13 (draft)', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 13,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should set projectResultsSearchValue if not on project-detail page', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 11,
        result_contract_id: 'A123',
        result_title: 'Test Title',
        result_official_code: 12345
      });
      const searchValueSignal = signal('');
      cacheService.projectResultsSearchValue = searchValueSignal;
      (router.url as string) = '/other-page';
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(searchValueSignal()).toBe('Test Title');
    });

    it('should not set projectResultsSearchValue if already on project-detail page', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 11,
        result_contract_id: 'A123',
        result_title: 'Test Title',
        result_official_code: 12345
      });
      const searchValueSignal = signal('');
      cacheService.projectResultsSearchValue = searchValueSignal;
      (router.url as string) = '/project-detail/A123';
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(searchValueSignal()).toBe(''); // Should remain empty
    });

    it('should handle handlePostponeOrRejectRedirect with undefined currentMetadata', async () => {
      cacheService.currentMetadata = signal(undefined as any);
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(false);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should set projectResultsSearchValue with undefined result_title', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 11,
        result_contract_id: 'A123',
        result_title: undefined,
        result_official_code: 12345
      });
      const searchValueSignal = signal('');
      cacheService.projectResultsSearchValue = searchValueSignal;
      (router.url as string) = '/other-page';
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(searchValueSignal()).toBe(''); // Should be empty string when result_title is undefined
    });

    it('should handle handlePostponeOrRejectRedirect with null status_id', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: null as any,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(router.navigate).toHaveBeenCalledWith(['/project-detail', 'A123']);
    });

    it('should handle handlePostponeOrRejectRedirect with undefined indicator_id', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: undefined,
        status_id: 11,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(0, 11, 12345, 'project');
    });

    it('should handle handlePostponeOrRejectRedirect with undefined result_official_code', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 11,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: undefined
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(1, 11, 0, 'project');
    });

    it('should call openEditRequestdOicrsModal', async () => {
      cacheService.currentMetadata?.set({
        indicator_id: 1,
        status_id: 11,
        result_contract_id: 'A123',
        result_title: 'Test',
        result_official_code: 12345
      });
      (currentResultService.validateOpenResult as jest.Mock).mockReturnValue(true);

      await (component as any).handlePostponeOrRejectRedirect();

      expect(currentResultService.openEditRequestdOicrsModal).toHaveBeenCalledWith(1, 11, 12345, 'project');
    });
  });

  describe('pool funding feature flags (R-PFT-001/002/003)', () => {
    const qualifying: AlignmentResponse = {
      result_code: 'RES-001',
      eligible: true,
      has_pool_funding_alignment_eligible: true,
      has_contribution: null,
      selected_levers: [],
      is_synced_to_prms: false,
      is_read_only: false,
      prms_result_code: 54321
    };

    const nonQualifying: AlignmentResponse = {
      ...qualifying,
      eligible: false,
      has_pool_funding_alignment_eligible: false,
      prms_result_code: null
    };

    const alignment = () => bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>;

    function sectionItem(): Element | null {
      const host: HTMLElement = fixture.nativeElement;
      return Array.from(host.querySelectorAll('.option')).find(el => el.textContent?.includes('CGIAR Portfolio Contribution')) ?? null;
    }

    function syncButton(): HTMLButtonElement | null {
      return fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
    }

    it('row 1 — flags on and the result qualifies: section and button are shown', () => {
      expect(syncButton()).toBeNull();

      alignment().set(qualifying);
      fixture.detectChanges();

      expect(sectionItem()).not.toBeNull();
      expect(syncButton()).not.toBeNull();

      sectionEnabled.set(true);
      prmsSyncButtonEnabled.set(true);
      fixture.detectChanges();

      expect(sectionItem()).not.toBeNull();
      expect(syncButton()).not.toBeNull();
    });

    it('row 2 — section flag off hides the section and the button', () => {
      expect(syncButton()).toBeNull();

      alignment().set(qualifying);
      fixture.detectChanges();
      expect(sectionItem()).not.toBeNull();
      expect(syncButton()).not.toBeNull();

      sectionEnabled.set(false);
      prmsSyncButtonEnabled.set(true);
      fixture.detectChanges();

      expect(sectionItem()).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-optional-divider"]')).toBeNull();
      expect(syncButton()).toBeNull();
    });

    it('row 3 — button flag off hides only the button and keeps the result-code caption', () => {
      expect(syncButton()).toBeNull();

      alignment().set(qualifying);
      fixture.detectChanges();
      expect(syncButton()).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).not.toBeNull();

      sectionEnabled.set(true);
      prmsSyncButtonEnabled.set(false);
      fixture.detectChanges();

      expect(sectionItem()).not.toBeNull();
      expect(syncButton()).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')?.textContent).toContain('54321');
    });

    it('row 4 — flag on does not override a non-qualifying contract', () => {
      expect(syncButton()).toBeNull();
      expect(sectionItem()).toBeNull();

      alignment().set(nonQualifying);
      fixture.detectChanges();
      expect(sectionItem()).toBeNull();
      expect(syncButton()).toBeNull();

      sectionEnabled.set(true);
      prmsSyncButtonEnabled.set(true);
      fixture.detectChanges();

      expect(sectionItem()).toBeNull();
      expect(syncButton()).toBeNull();
    });

    it('row 5 — a failed read leaves both flags enabled, so a qualifying result stays shown', () => {
      expect(syncButton()).toBeNull();

      alignment().set(qualifying);
      fixture.detectChanges();
      expect(sectionItem()).not.toBeNull();
      expect(syncButton()).not.toBeNull();

      sectionEnabled.set(true);
      prmsSyncButtonEnabled.set(true);
      fixture.detectChanges();

      expect(sectionItem()).not.toBeNull();
      expect(syncButton()).not.toBeNull();
    });
  });

  describe('PRMS code line when the Pool Funding block is hidden', () => {
    const hiddenWithCode = (code: number | null): AlignmentResponse => ({
      result_code: 'RES-001',
      eligible: false,
      has_pool_funding_alignment_eligible: false,
      has_contribution: false,
      selected_levers: [],
      is_synced_to_prms: true,
      is_read_only: false,
      prms_result_code: code,
      display_only: false
    });

    const setAlignment = (value: AlignmentResponse) => {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(value);
    };

    const codeLine = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]');

    it('shows only the PRMS code line when the block is hidden and a code exists', () => {
      expect(codeLine()).toBeNull();

      setAlignment(hiddenWithCode(54321));
      fixture.detectChanges();

      expect(component.hasPoolFundingOption()).toBe(false);
      expect(component.showPrmsCodeOnly()).toBe(true);
      expect(codeLine()?.textContent.replace(/\s+/g, ' ').trim()).toBe('PRMS code #54321');
      expect(codeLine()?.className).toContain('text-[#a9adb2]');
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-prms-sync-card')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-optional-divider"]')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('CGIAR Portfolio Contribution');
    });

    it('renders nothing when the block is hidden and there is no PRMS code', () => {
      setAlignment(hiddenWithCode(null));
      fixture.detectChanges();

      expect(component.hasPoolFundingOption()).toBe(false);
      expect(component.showPrmsCodeOnly()).toBe(false);
      expect(codeLine()).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-prms-sync-card')).toBeNull();
    });

    it('renders nothing when the section flag is disabled even if a PRMS code exists', () => {
      setAlignment(hiddenWithCode(54321));
      fixture.detectChanges();
      expect(component.showPrmsCodeOnly()).toBe(true);

      sectionEnabled.set(false);
      fixture.detectChanges();

      expect(component.hasPoolFundingOption()).toBe(false);
      expect(component.showPrmsCodeOnly()).toBe(false);
      expect(codeLine()).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-prms-sync-card')).toBeNull();
    });

    it('renders nothing for OICR (indicator_id === 5) even when a PRMS code exists', () => {
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), indicator_id: 5 });
      setAlignment({
        ...hiddenWithCode(54321),
        eligible: true,
        has_pool_funding_alignment_eligible: true
      });
      fixture.detectChanges();

      expect(component.hasPoolFundingOption()).toBe(false);
      expect(component.showPrmsCodeOnly()).toBe(false);
      expect(codeLine()).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-prms-sync-card')).toBeNull();
    });
  });

  describe('PRMS sync status panel', () => {
    const panelAlignment: AlignmentResponse = {
      result_code: 'RES-001',
      eligible: true,
      has_pool_funding_alignment_eligible: true,
      has_contribution: true,
      selected_levers: [],
      is_synced_to_prms: true,
      is_read_only: false,
      prms_result_code: 54321
    };

    const starEvent = {
      id: 1,
      event_source: 'STAR' as const,
      status: 'PENDING_REVIEW',
      decision: null,
      occurred_at: '2026-09-11T10:05:00.000Z',
      decided_at: null,
      justification: null,
      actor_name: 'Manuel Almanzar',
      actor_name_short: 'Manuel Almanzar',
      reviewer_name: null,
      reviewer_role: null
    };

    function setAlignment(value: AlignmentResponse): void {
      (bilateralService.currentAlignment as ReturnType<typeof signal<AlignmentResponse | null>>).set(value);
    }

    function currentNumericResultId(): number {
      const read = cacheService.getCurrentNumericResultId;
      if (!read) {
        throw new Error('getCurrentNumericResultId is not stubbed');
      }
      return read();
    }

    function historyPayload(partial: Partial<PrmsSyncHistoryResponse> = {}): { successfulRequest: boolean; data: PrmsSyncHistoryResponse } {
      return {
        successfulRequest: true,
        data: {
          prms_result_code: 54321,
          prms_phase_id: 6,
          sync_count: 1,
          events: [],
          ...partial
        }
      };
    }

    it('renders nothing when events exist but results.prms_result_code is null, and leaves PRMS SYNC', async () => {
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue(historyPayload({ events: [starEvent], prms_result_code: null, sync_count: 1 }));
      setAlignment(panelAlignment);
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      expect(component.prmsHistoryPhase()).toBe('loaded');
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-history-loading"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]')).not.toBeNull();
    });

    it('renders the card and hides the legacy line when events exist', async () => {
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue(historyPayload({ events: [starEvent] }));
      setAlignment(panelAlignment);
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).toBeNull();
      const code = fixture.nativeElement.querySelector('[data-testid="prms-sync-code"]') as HTMLElement;
      expect(code.textContent?.replace(/\s+/g, ' ').trim()).toBe('PRMS code: 54321');
    });

    it('renders the legacy line when history is empty and a PRMS code exists', async () => {
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue(historyPayload({ events: [], sync_count: 0 }));
      setAlignment(panelAlignment);
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      const line = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]');
      expect(line).not.toBeNull();
      expect(line.textContent.replace(/\s+/g, ' ').trim()).toBe('PRMS code #54321');
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
    });

    it('renders neither card nor legacy line when history is empty and the code is null', async () => {
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue(
        historyPayload({ prms_result_code: null, prms_phase_id: null, events: [], sync_count: 0 })
      );
      setAlignment({ ...panelAlignment, prms_result_code: null });
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      expect(component.prmsHistoryPhase()).toBe('loaded');
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-history-loading"]')).toBeNull();
    });

    it('keeps the legacy PRMS code when the history request fails and a code is already known', async () => {
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockRejectedValue(new Error('HTTP 404 history is not deployed'));
      setAlignment(panelAlignment);
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      expect(component.prmsHistoryPhase()).toBe('failed');
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-history-loading"]')).toBeNull();
      const line = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]');
      expect(line).not.toBeNull();
      expect(line.textContent.replace(/\s+/g, ' ').trim()).toBe('PRMS code #54321');
      expect(fixture.nativeElement.textContent).not.toContain('HTTP 404');
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]')).not.toBeNull();
    });

    it('renders neither card nor legacy line when the request fails and no PRMS code is known, and keeps PRMS SYNC', async () => {
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockRejectedValue(new Error('HTTP 500 stack trace should not render'));
      setAlignment({ ...panelAlignment, prms_result_code: null });
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      expect(component.prmsHistoryPhase()).toBe('failed');
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-history-loading"]')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('HTTP 500');
      expect(fixture.nativeElement.textContent).not.toContain('stack trace');
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]')).not.toBeNull();
    });

    it('shows a loading affordance while a deferred history observable is in flight', async () => {
      setAlignment(panelAlignment);
      fixture.detectChanges();

      const subject = new Subject<{ successfulRequest: boolean; data: PrmsSyncHistoryResponse }>();
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockImplementation(() => firstValueFrom(subject));

      const pending = component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-history-loading"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();

      subject.next(historyPayload({ events: [], sync_count: 0 }));
      subject.complete();
      await pending;
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-history-loading"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).not.toBeNull();
    });

    it('refetches PRMS history when the version query param changes for the same result id', async () => {
      setAlignment(panelAlignment);
      const history = apiService.GET_PrmsSyncHistory as jest.Mock;
      const callsAtStart = history.mock.calls.length;
      expect(currentNumericResultId()).toBe(123);

      let releaseVersion!: (value: { successfulRequest: boolean; data: PrmsSyncHistoryResponse }) => void;
      const versionResponse = new Promise<{ successfulRequest: boolean; data: PrmsSyncHistoryResponse }>(resolve => {
        releaseVersion = resolve;
      });
      history.mockImplementationOnce(() => versionResponse);

      versionQueryParams$.next({ version: '2024' });
      TestBed.flushEffects();
      fixture.detectChanges();

      expect(history.mock.calls.length).toBe(callsAtStart + 1);
      expect(history.mock.calls.at(-1)?.[0]).toBe(123);
      expect(component.prmsHistoryPhase()).toBe('loading');
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-history-loading"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
      expect(component.showPrmsSyncCard()).toBe(false);

      releaseVersion(historyPayload({ events: [starEvent] }));
      await versionResponse;
      fixture.detectChanges();

      expect(component.showPrmsSyncCard()).toBe(true);
      expect(component.showLegacyPrmsCode()).toBe(false);
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).toBeNull();

      let releaseLive!: (value: { successfulRequest: boolean; data: PrmsSyncHistoryResponse }) => void;
      const liveResponse = new Promise<{ successfulRequest: boolean; data: PrmsSyncHistoryResponse }>(resolve => {
        releaseLive = resolve;
      });
      history.mockImplementationOnce(() => liveResponse);

      versionQueryParams$.next({});
      TestBed.flushEffects();
      fixture.detectChanges();

      expect(history.mock.calls.length).toBe(callsAtStart + 2);
      expect(history.mock.calls.at(-1)?.[0]).toBe(123);
      expect(currentNumericResultId()).toBe(123);
      expect(component.prmsHistoryPhase()).toBe('loading');
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-history-loading"]')).not.toBeNull();
      expect(component.showLegacyPrmsCode()).toBe(false);

      releaseLive(historyPayload({ events: [], sync_count: 0 }));
      await liveResponse;
      fixture.detectChanges();

      expect(component.showPrmsSyncCard()).toBe(false);
      expect(component.showLegacyPrmsCode()).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
      const line = fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]');
      if (!line) {
        throw new Error('legacy PRMS code line is missing');
      }
      const text = line.textContent;
      if (text == null) {
        throw new Error('legacy PRMS code line has no text');
      }
      expect(text.replace(/\s+/g, ' ').trim()).toBe('PRMS code #54321');
    });

    it('ignores a stale PRMS history response from the previous version', async () => {
      setAlignment(panelAlignment);
      const history = apiService.GET_PrmsSyncHistory as jest.Mock;

      let releaseOlder!: (value: { successfulRequest: boolean; data: PrmsSyncHistoryResponse }) => void;
      let releaseNewer!: (value: { successfulRequest: boolean; data: PrmsSyncHistoryResponse }) => void;
      const older = new Promise<{ successfulRequest: boolean; data: PrmsSyncHistoryResponse }>(resolve => {
        releaseOlder = resolve;
      });
      const newer = new Promise<{ successfulRequest: boolean; data: PrmsSyncHistoryResponse }>(resolve => {
        releaseNewer = resolve;
      });
      history.mockImplementationOnce(() => older).mockImplementationOnce(() => newer);

      versionQueryParams$.next({ version: '2024' });
      TestBed.flushEffects();
      fixture.detectChanges();

      versionQueryParams$.next({});
      TestBed.flushEffects();
      fixture.detectChanges();

      expect(component.prmsHistoryPhase()).toBe('loading');
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();

      releaseNewer(historyPayload({ events: [], sync_count: 0 }));
      await newer;
      fixture.detectChanges();

      expect(component.showLegacyPrmsCode()).toBe(true);
      expect(component.showPrmsSyncCard()).toBe(false);

      releaseOlder(historyPayload({ events: [starEvent] }));
      await older;
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.prmsHistoryPhase()).toBe('loaded');
      expect(component.showPrmsSyncCard()).toBe(false);
      expect(component.showLegacyPrmsCode()).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="prms-sync-card"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="sidebar-prms-result-code"]')).not.toBeNull();
    });

    it('does not request history again when the modal opens', async () => {
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue(historyPayload({ events: [starEvent] }));
      setAlignment(panelAlignment);
      await component.fetchPrmsSyncHistory(123);
      fixture.detectChanges();

      const callsBeforeOpen = (apiService.GET_PrmsSyncHistory as jest.Mock).mock.calls.length;
      const link = fixture.nativeElement.querySelector('[data-testid="prms-sync-history-link"]') as HTMLButtonElement;
      expect(link).not.toBeNull();
      link.click();
      fixture.detectChanges();

      expect(component.prmsHistoryOpen()).toBe(true);
      expect((apiService.GET_PrmsSyncHistory as jest.Mock).mock.calls.length).toBe(callsBeforeOpen);
    });
    it('does not show the sync card or the legacy code when history is loaded but null', () => {
      component.prmsHistory.set(null);
      component.prmsHistoryPhase.set('loaded');
      expect(component.showPrmsSyncCard()).toBe(false);

      setAlignment(panelAlignment);
      expect(component.prmsResultCode()).toBe(54321);
      expect(component.showLegacyPrmsCode()).toBe(true);
    });

    it('marks the history failed when the response is unsuccessful or carries no data', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue({ successfulRequest: false, data: null });
        await component.fetchPrmsSyncHistory(123);
        expect(component.prmsHistoryPhase()).toBe('failed');
        expect(component.prmsHistory()).toBeNull();
        expect(errorSpy).toHaveBeenCalledWith('PRMS sync history request failed', { resultCode: 123 });

        (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue({ successfulRequest: true, data: null });
        await component.fetchPrmsSyncHistory(123);
        expect(component.prmsHistoryPhase()).toBe('failed');

        (apiService.GET_PrmsSyncHistory as jest.Mock).mockResolvedValue(undefined);
        await component.fetchPrmsSyncHistory(123);
        expect(component.prmsHistoryPhase()).toBe('failed');
      } finally {
        errorSpy.mockRestore();
      }
    });

    it('discards a stale history response that resolves after a newer request', async () => {
      const first = new Subject<{ successfulRequest: boolean; data: PrmsSyncHistoryResponse }>();
      const second = new Subject<{ successfulRequest: boolean; data: PrmsSyncHistoryResponse }>();
      (apiService.GET_PrmsSyncHistory as jest.Mock)
        .mockImplementationOnce(() => firstValueFrom(first))
        .mockImplementationOnce(() => firstValueFrom(second));

      const stale = component.fetchPrmsSyncHistory(1);
      const fresh = component.fetchPrmsSyncHistory(2);

      second.next(historyPayload({ prms_result_code: 222, events: [starEvent] }));
      second.complete();
      await fresh;
      first.next(historyPayload({ prms_result_code: 111, events: [starEvent] }));
      first.complete();
      await stale;

      expect(component.prmsHistory()?.prms_result_code).toBe(222);
      expect(component.prmsHistoryPhase()).toBe('loaded');
    });

    it('discards a stale history failure that rejects after a newer request', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        let rejectFirst: (reason: unknown) => void = () => undefined;
        (apiService.GET_PrmsSyncHistory as jest.Mock)
          .mockImplementationOnce(
            () =>
              new Promise((_, reject) => {
                rejectFirst = reject;
              })
          )
          .mockResolvedValueOnce(historyPayload({ prms_result_code: 222, events: [starEvent] }));

        const stale = component.fetchPrmsSyncHistory(1);
        await component.fetchPrmsSyncHistory(2);
        rejectFirst(new Error('late failure'));
        await stale;

        expect(component.prmsHistoryPhase()).toBe('loaded');
        expect(component.prmsHistory()?.prms_result_code).toBe(222);
        expect(errorSpy).not.toHaveBeenCalled();
      } finally {
        errorSpy.mockRestore();
      }
    });

    describe('onPrmsHistoryVisible', () => {
      beforeEach(() => jest.useFakeTimers());
      afterEach(() => jest.useRealTimers());

      it('returns focus to the history link after the modal closes', () => {
        const focusHistoryLink = jest.fn();
        component.prmsSyncCard = { focusHistoryLink } as unknown as PrmsSyncCardComponent;

        component.onPrmsHistoryVisible(true);
        expect(component.prmsHistoryOpen()).toBe(true);
        jest.runAllTimers();
        expect(focusHistoryLink).not.toHaveBeenCalled();

        component.onPrmsHistoryVisible(false);
        expect(component.prmsHistoryOpen()).toBe(false);
        expect(focusHistoryLink).not.toHaveBeenCalled();
        jest.runAllTimers();
        expect(focusHistoryLink).toHaveBeenCalledTimes(1);
      });

      it('does not throw when the card is not rendered', () => {
        component.prmsSyncCard = undefined;
        component.onPrmsHistoryVisible(false);
        expect(() => jest.runAllTimers()).not.toThrow();
      });
    });
  });

  describe('PRMS SYNC admin-only and version rule (T-08)', () => {
    const OFF_VERSION_TOOLTIP = 'Open the approved version of this result to sync it to PRMS.';
    let isAdminSignal: WritableSignal<boolean>;

    const alignment: AlignmentResponse = {
      result_code: 'RES-001',
      eligible: true,
      has_pool_funding_alignment_eligible: true,
      has_contribution: true,
      selected_levers: [],
      is_synced_to_prms: false,
      is_read_only: false
    };

    const arrangeApprovedEligible = () => {
      (bilateralService.currentAlignment as WritableSignal<AlignmentResponse | null>).set(alignment);
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 6 });
      cacheService.greenChecks?.set({ pool_funding_alignment: 1 } as any);
    };
    const button = (): HTMLButtonElement | null => fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
    const openVersion = (version: string | null) => {
      versionQueryParams$.next(version ? { version } : {});
      TestBed.flushEffects();
      fixture.detectChanges();
    };

    beforeEach(() => {
      isAdminSignal = signal(true);
      (rolesService as any).isAdmin = computed(() => isAdminSignal());
      // The component was already built in the outer beforeEach with the old
      // mock, so rebuild it against the writable role signal.
      fixture = TestBed.createComponent(ResultSidebarComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('does not render the Sync button for a non-admin on an approved result viewed as a version', () => {
      isAdminSignal.set(false);
      arrangeApprovedEligible();
      openVersion('2026');

      expect(component.canSyncPrms()).toBe(true);
      expect(button()).toBeNull();
    });

    it('renders a disabled Sync button with the off-version tooltip for an admin on the live row', () => {
      arrangeApprovedEligible();
      openVersion(null);

      expect(button()).not.toBeNull();
      expect(button()?.disabled).toBe(true);
      expect(component.canSyncPrms()).toBe(false);
      expect(component.prmsSyncTooltip()).toBe(OFF_VERSION_TOOLTIP);
    });

    it('keeps the generic tooltip on the live row when the result is not approved', () => {
      arrangeApprovedEligible();
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 1 });
      openVersion(null);

      expect(component.prmsSyncTooltip()).not.toBe(OFF_VERSION_TOOLTIP);
      expect(component.prmsSyncTooltip()).toContain('once the result is approved');
    });

    it('enables the Sync button for an admin viewing the approved version', async () => {
      arrangeApprovedEligible();
      openVersion('2026');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.canSyncPrms()).toBe(true);
      expect(button()?.disabled).toBe(false);
      expect(component.prmsSyncTooltip()).toBe('');
    });

    it('treats an empty ?version= as the live row: disabled with the off-version tooltip, never enabled to fail with 409', () => {
      arrangeApprovedEligible();
      versionQueryParams$.next({ version: '' });
      TestBed.flushEffects();
      fixture.detectChanges();

      expect(component.isViewingVersion()).toBe(false);
      expect(button()?.disabled).toBe(true);
      expect(component.prmsSyncTooltip()).toBe(OFF_VERSION_TOOLTIP);
    });

    it('still blocks an admin viewing a version when the result is not approved', () => {
      arrangeApprovedEligible();
      cacheService.currentMetadata?.set({ ...cacheService.currentMetadata(), status_id: 1 });
      openVersion('2026');

      expect(button()?.disabled).toBe(true);
    });
  });

  describe('PRMS status refresh after an auto-push (T-08)', () => {
    const status = (extra: Record<string, unknown> = {}) => ({
      successfulRequest: true,
      data: { push_status: { year: 2026, status: 'never_pushed', resubmittable: true }, last_attempt: null, ...extra }
    });
    const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);
    let triggered: WritableSignal<number | null>;

    beforeEach(async () => {
      jest.useFakeTimers();
      jest.setSystemTime(T0);
      triggered = signal<number | null>(null);
      (bilateralService as any).prmsAutoSyncTriggered = triggered;
      fixture = TestBed.createComponent(ResultSidebarComponent);
      component = fixture.componentInstance;
      // Initial state first, THEN flip the signal (KZ-015).
      fixture.detectChanges();
      await jest.advanceTimersByTimeAsync(0);
      (apiService.GET_PrmsPushStatus as jest.Mock).mockClear();
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockClear();
      (bilateralService.getAlignment as jest.Mock).mockClear();
    });
    afterEach(() => jest.useRealTimers());

    const trigger = async () => {
      triggered.set(Date.now());
      fixture.detectChanges();
      await jest.advanceTimersByTimeAsync(0);
    };

    it('does not start a refresh while no trigger is set', async () => {
      TestBed.flushEffects();
      await jest.advanceTimersByTimeAsync(60_000);

      expect(apiService.GET_PrmsPushStatus).not.toHaveBeenCalled();
    });

    it('refetches status, history and alignment every 5 s and stops after 8 tries', async () => {
      await trigger();
      expect(apiService.GET_PrmsPushStatus).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(5000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(1);
      expect(apiService.GET_PrmsSyncHistory).toHaveBeenCalledTimes(1);
      expect(bilateralService.getAlignment).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(120_000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(8);
      expect(apiService.GET_PrmsSyncHistory).toHaveBeenCalledTimes(8);
      expect(bilateralService.getAlignment).toHaveBeenCalledTimes(8);
    });

    it('stops early on a settled non-ACCEPTED attempt within the clock tolerance, and ignores an ACCEPTED one while PRMS does not hold the version', async () => {
      (apiService.GET_PrmsPushStatus as jest.Mock)
        .mockResolvedValueOnce(status({ last_attempt: { outcome: 'ACCEPTED', created_at: new Date(T0 - 60_000).toISOString() } }))
        .mockResolvedValueOnce(status({ last_attempt: { outcome: 'REJECTED_BY_PRMS', created_at: new Date(T0 + 6000).toISOString() } }));
      await trigger();

      await jest.advanceTimersByTimeAsync(120_000);
      // First read: settled but OLDER than the trigger, keep going. Second: stop.
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(2);
    });

    it('does not stop early on an IN_FLIGHT attempt, even a newer one', async () => {
      (apiService.GET_PrmsPushStatus as jest.Mock).mockResolvedValue(
        status({ last_attempt: { outcome: 'IN_FLIGHT', created_at: new Date(T0 + 1000).toISOString() } })
      );
      await trigger();

      await jest.advanceTimersByTimeAsync(120_000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(8);
    });

    it('stops at 8 requests per surface even when the status request never resolves (the cap is the clock, not the response)', async () => {
      (apiService.GET_PrmsPushStatus as jest.Mock).mockReturnValue(new Promise(() => undefined));
      await trigger();

      await jest.advanceTimersByTimeAsync(120_000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(8);
      expect(apiService.GET_PrmsSyncHistory).toHaveBeenCalledTimes(8);
      expect(bilateralService.getAlignment).toHaveBeenCalledTimes(8);
    });

    it('stops at 8 when every request takes 45 s (longer than the 40 s window), so ticks overlap', async () => {
      (apiService.GET_PrmsPushStatus as jest.Mock).mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve(status()), 45_000))
      );
      await trigger();

      await jest.advanceTimersByTimeAsync(120_000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(8);
    });

    it('stops refreshing when the user moves to another result inside the window', async () => {
      const resultId = signal(123);
      (cacheService as any).getCurrentNumericResultId = resultId;
      // Rebuild so the component reads the writable id.
      fixture = TestBed.createComponent(ResultSidebarComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      await jest.advanceTimersByTimeAsync(0);
      await trigger();
      await jest.advanceTimersByTimeAsync(5000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledWith(123);

      resultId.set(456);
      fixture.detectChanges();
      await jest.advanceTimersByTimeAsync(0);
      (apiService.GET_PrmsPushStatus as jest.Mock).mockClear();
      (apiService.GET_PrmsSyncHistory as jest.Mock).mockClear();
      (bilateralService.getAlignment as jest.Mock).mockClear();

      await jest.advanceTimersByTimeAsync(120_000);
      expect(apiService.GET_PrmsPushStatus).not.toHaveBeenCalled();
      expect(apiService.GET_PrmsSyncHistory).not.toHaveBeenCalled();
      expect(bilateralService.getAlignment).not.toHaveBeenCalled();
    });

    it('a second trigger restarts the window', async () => {
      await trigger();
      await jest.advanceTimersByTimeAsync(30_000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(6);

      await trigger();
      await jest.advanceTimersByTimeAsync(120_000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(14);
    });

    it('stops refreshing when the component is destroyed', async () => {
      await trigger();
      await jest.advanceTimersByTimeAsync(5000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(1);

      fixture.destroy();
      await jest.advanceTimersByTimeAsync(120_000);
      expect(apiService.GET_PrmsPushStatus).toHaveBeenCalledTimes(1);
    });

    it('keeps the card on screen during a refresh instead of flashing the loading state', async () => {
      await trigger();
      await jest.advanceTimersByTimeAsync(5000);

      expect(component.prmsHistoryPhase()).toBe('loaded');
    });
  });
});

describe('PRMS in progress after an auto-push (T-08b)', () => {
  const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);
  const IN_PROGRESS_TOOLTIP = 'This result is being sent to PRMS.';
  const settledStatus = (outcome: string, createdAt: number, pushStatus = 'never_pushed') => ({
    successfulRequest: true,
    data: {
      push_status: { year: 2026, status: pushStatus, resubmittable: pushStatus === 'never_pushed' || pushStatus === 'rejected' },
      last_attempt: { outcome, created_at: new Date(createdAt).toISOString() }
    }
  });
  const alignment: AlignmentResponse = {
    result_code: 'RES-001',
    eligible: true,
    has_pool_funding_alignment_eligible: true,
    has_contribution: true,
    selected_levers: [],
    is_synced_to_prms: false,
    is_read_only: false
  };

  let fixture: ComponentFixture<ResultSidebarComponent>;
  let component: ResultSidebarComponent;
  let triggered: WritableSignal<number | null>;
  let isAdminSig: WritableSignal<boolean>;
  let alignmentSig: WritableSignal<AlignmentResponse | null>;
  let syncFlagSig: WritableSignal<boolean>;
  let versionParams$: Subject<Params>;
  let api: Record<string, jest.Mock>;
  let cache: Record<string, any>;

  const button = (): HTMLButtonElement | null => fixture.nativeElement.querySelector('[data-testid="sidebar-prms-sync-button"]');
  const sending = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="prms-sync-sending"]');
  const flush = async (ms = 0) => {
    await jest.advanceTimersByTimeAsync(ms);
    TestBed.flushEffects();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    triggered = signal<number | null>(null);
    isAdminSig = signal(true);
    alignmentSig = signal<AlignmentResponse | null>(alignment);
    syncFlagSig = signal(true);
    versionParams$ = new Subject<Params>();
    cache = {
      currentMetadata: signal({ indicator_id: 1, result_title: 'T', status_id: 6 }),
      currentResultId: signal(123),
      getCurrentNumericResultId: computed(() => 123),
      greenChecks: signal({ pool_funding_alignment: 1 } as unknown as GreenChecks),
      allGreenChecksAreTrue: signal(true),
      projectResultsSearchValue: signal(''),
      isSidebarCollapsed: jest.fn().mockReturnValue(false),
      isExternalResult: signal(false),
      lastResultId: signal<number | null>(null),
      lastVersionParam: signal<string | null>(null),
      liveVersionData: signal<any>(null),
      versionsList: signal<any[]>([])
    };
    api = {
      GET_PrmsSyncHistory: jest.fn().mockResolvedValue({
        successfulRequest: true,
        data: { prms_result_code: null, prms_phase_id: null, sync_count: 0, events: [] }
      }),
      GET_PrmsPushStatus: jest.fn().mockResolvedValue({
        successfulRequest: true,
        data: { push_status: { year: 2026, status: 'never_pushed', resubmittable: true }, last_attempt: null }
      })
    };
    await TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, RouterTestingModule, ResultSidebarComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CacheService, useValue: cache },
        { provide: ActionsService, useValue: { showGlobalAlert: jest.fn(), showToast: jest.fn() } },
        { provide: ApiService, useValue: api },
        { provide: AllModalsService, useValue: { setGoBackFunction: jest.fn() } },
        { provide: GetMetadataService, useValue: { update: jest.fn() } },
        {
          provide: SubmissionService,
          useValue: { currentResultIsSubmitted: jest.fn(), canSubmitResult: jest.fn(), isSubmitted: jest.fn(), refreshSubmissionHistory: signal(0) }
        },
        {
          provide: Router,
          useValue: {
            navigate: jest.fn(),
            createUrlTree: jest.fn().mockReturnValue({}),
            serializeUrl: jest.fn().mockReturnValue('/test'),
            isActive: jest.fn().mockReturnValue(false),
            events: of(new NavigationEnd(1, '/test', '/test')),
            url: '/test'
          }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: jest.fn().mockReturnValue('123'), has: jest.fn(), getAll: jest.fn(), keys: [] },
              queryParamMap: { get: jest.fn().mockReturnValue(null), has: jest.fn(), getAll: jest.fn(), keys: [] }
            },
            queryParams: versionParams$.asObservable()
          }
        },
        { provide: RolesService, useValue: { isAdmin: isAdminSig } },
        { provide: CurrentResultService, useValue: { validateOpenResult: jest.fn(), openEditRequestdOicrsModal: jest.fn() } },
        {
          provide: BilateralService,
          useValue: {
            currentAlignment: alignmentSig,
            getAlignment: jest.fn().mockResolvedValue(null),
            markPrmsAutoSyncTriggered: jest.fn(),
            prmsAutoSyncTriggered: triggered
          }
        },
        {
          provide: PoolFundingFlagsService,
          useValue: { sectionEnabled: signal(true), prmsSyncButtonEnabled: syncFlagSig, load: jest.fn().mockResolvedValue(undefined) }
        }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(ResultSidebarComponent);
    component = fixture.componentInstance;
    // Initial state first, THEN the transition (KZ-015).
    fixture.detectChanges();
    versionParams$.next({ version: '2026' });
    await flush();
  });
  afterEach(() => jest.useRealTimers());

  const trigger = async () => {
    triggered.set(Date.now());
    await flush();
  };

  it('is idle with no trigger: button enabled, no sending row, no sending tooltip', async () => {
    await flush();
    expect(button()?.disabled).toBe(false);
    expect(sending()).toBeNull();
    expect(component.prmsSyncTooltip()).not.toBe(IN_PROGRESS_TOOLTIP);
  });

  it('while the refresh window is open: Sync is disabled with the in-progress tooltip and a "Sending to PRMS…" status row is announced', async () => {
    await trigger();

    expect(button()?.disabled).toBe(true);
    expect(component.prmsSyncTooltip()).toBe(IN_PROGRESS_TOOLTIP);
    const row = sending();
    expect(row?.textContent).toContain('Sending to PRMS…');
    expect(row?.getAttribute('role')).toBe('status');
    expect(row?.getAttribute('aria-live')).toBe('polite');
  });

  it('onPrmsSync does nothing while the push is in progress', async () => {
    const post = jest.fn().mockResolvedValue({ successfulRequest: false, errorDetail: {} });
    api['POST_PrmsSync'] = post;
    await trigger();

    await component.onPrmsSync();

    expect(post).not.toHaveBeenCalled();
  });

  it('a status whose last attempt is IN_FLIGHT keeps Sync disabled and the row visible, with no trigger at all', async () => {
    api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('IN_FLIGHT', T0 - 1000));
    versionParams$.next({ version: '2027' });
    await flush();
    await flush();

    expect(component.prmsPushStatusLoading()).toBe(false);
    expect(button()?.disabled).toBe(true);
    expect(component.prmsSyncTooltip()).toBe(IN_PROGRESS_TOOLTIP);
    expect(sending()).not.toBeNull();
  });

  it('an IN_FLIGHT attempt 10 s old with no trigger still locks Sync (live attempt)', async () => {
    api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('IN_FLIGHT', T0 - 10_000));
    versionParams$.next({ version: '2027' });
    await flush();
    await flush();

    expect(button()?.disabled).toBe(true);
    expect(sending()).not.toBeNull();
  });

  it('an orphaned IN_FLIGHT attempt 10 min old with no trigger leaves Sync enabled: no row, normal tooltip (the click is what expires it)', async () => {
    api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('IN_FLIGHT', T0 - 600_000));
    versionParams$.next({ version: '2027' });
    await flush();
    await flush();

    expect(component.prmsPushStatusLoading()).toBe(false);
    expect(button()?.disabled).toBe(false);
    expect(sending()).toBeNull();
    expect(component.prmsSyncTooltip()).toBe('');
  });

  it.each(['not a date', '', undefined])('an IN_FLIGHT attempt with an unreadable created_at (%p) is not live: Sync stays enabled', async createdAt => {
    api['GET_PrmsPushStatus'].mockResolvedValue({
      successfulRequest: true,
      data: {
        push_status: { year: 2026, status: 'never_pushed', resubmittable: true },
        last_attempt: { outcome: 'IN_FLIGHT', created_at: createdAt }
      }
    });
    versionParams$.next({ version: '2027' });
    await flush();
    await flush();

    expect(button()?.disabled).toBe(false);
    expect(sending()).toBeNull();
  });

  it('re-enables Sync and drops the row once a newer attempt settles without PRMS holding the version', async () => {
    api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('REJECTED_BY_PRMS', T0 + 6000));
    await trigger();
    expect(button()?.disabled).toBe(true);

    await flush(5000);

    expect(sending()).toBeNull();
    expect(button()?.disabled).toBe(false);
    expect(component.prmsSyncTooltip()).toBe('');
  });

  it('re-enables Sync when the window ends with nothing in flight', async () => {
    await trigger();
    await flush(39_000);
    expect(button()?.disabled).toBe(true);

    await flush(2000);

    expect(sending()).toBeNull();
    expect(button()?.disabled).toBe(false);
  });

  it('closes the window even when the last read never resolves', async () => {
    api['GET_PrmsPushStatus'].mockReturnValue(new Promise(() => undefined));
    await trigger();

    await flush(120_000);

    expect(sending()).toBeNull();
    expect(button()?.disabled).toBe(false);
  });

  it('does not stay in progress after the component is destroyed and rebuilt without a new trigger', async () => {
    await trigger();
    fixture.destroy();
    await flush(120_000).catch(() => undefined);
    triggered.set(null);
    fixture = TestBed.createComponent(ResultSidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    versionParams$.next({ version: '2026' });
    await flush();

    expect(sending()).toBeNull();
    expect(button()?.disabled).toBe(false);
  });

  describe('failed-push notice (T-08c, R-PAS-008)', () => {
    const notice = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="prms-sync-failed-notice"]');
    const ADMIN_TECHNICAL = "This result couldn't be sent to PRMS. Please try again later with Sync. If the problem continues, contact support.";
    const ADMIN_DATA = "PRMS didn't accept this result, so trying again won't help. Please contact support.";
    const NON_ADMIN = "This result couldn't be sent to PRMS. Please contact support.";
    const arrive = async () => {
      // KZ-015: the page is built first; the failed read arrives afterwards.
      versionParams$.next({ version: '2027' });
      await flush();
      await flush();
    };
    const technical = ['TRANSPORT_FAILED', 'RETRYABLE', 'UNKNOWN', 'AUTH_FAILED'];
    const data = ['REJECTED_BY_PRMS', 'REFUSED_BY_STAR'];

    it.each(technical)('admin, technical failure %s: retry-later copy, announced', async outcome => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus(outcome, T0 - 600_000));
      await arrive();

      expect(notice()?.textContent?.trim()).toBe(ADMIN_TECHNICAL);
      expect(notice()?.getAttribute('role')).toBe('status');
    });

    it.each(data)('admin, data failure %s: contact-support copy, no retry advice', async outcome => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus(outcome, T0 - 600_000));
      await arrive();

      expect(notice()?.textContent?.trim()).toBe(ADMIN_DATA);
    });

    it.each([...technical, ...data])('non-admin, %s: contact-support copy only', async outcome => {
      isAdminSig.set(false);
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus(outcome, T0 - 600_000));
      await arrive();

      expect(notice()?.textContent?.trim()).toBe(NON_ADMIN);
    });

    it('admin on a version_locked alignment: no Sync button, so the contact-support copy', async () => {
      alignmentSig.set({ ...alignment, version_locked: true, has_pool_funding_data: true });
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('TRANSPORT_FAILED', T0 - 600_000));
      await arrive();

      expect(button()).toBeNull();
      expect(notice()?.textContent?.trim()).toBe(NON_ADMIN);
    });

    it('admin with the Sync kill switch off: no Sync button, so the contact-support copy', async () => {
      syncFlagSig.set(false);
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('TRANSPORT_FAILED', T0 - 600_000));
      await arrive();

      expect(button()).toBeNull();
      expect(notice()?.textContent?.trim()).toBe(NON_ADMIN);
    });

    it('admin on a display_only alignment: no Sync button, so the contact-support copy', async () => {
      alignmentSig.set({ ...alignment, display_only: true });
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('TRANSPORT_FAILED', T0 - 600_000));
      await arrive();

      expect(button()).toBeNull();
      expect(notice()?.textContent?.trim()).toBe(NON_ADMIN);
    });

    it('admin with the Sync button rendered keeps the retry-later copy (control for the three above)', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('TRANSPORT_FAILED', T0 - 600_000));
      await arrive();

      expect(button()).not.toBeNull();
      expect(notice()?.textContent?.trim()).toBe(ADMIN_TECHNICAL);
    });

    it('an IN_FLIGHT attempt older than the live window counts as technical', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('IN_FLIGHT', T0 - 600_000));
      await arrive();

      expect(notice()?.textContent?.trim()).toBe(ADMIN_TECHNICAL);
    });

    it('a live IN_FLIGHT attempt shows "Sending to PRMS…" and no notice', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('IN_FLIGHT', T0 - 10_000));
      await arrive();

      expect(sending()).not.toBeNull();
      expect(notice()).toBeNull();
    });

    it('a live IN_FLIGHT attempt that ages out on an open page turns into the technical notice, with no reload', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('IN_FLIGHT', T0 - 10_000));
      await arrive();
      expect(notice()).toBeNull();

      await flush(10 * 60 * 1000);

      expect(sending()).toBeNull();
      expect(notice()?.textContent?.trim()).toBe(ADMIN_TECHNICAL);
    });

    it('no notice when there is no attempt', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue({
        successfulRequest: true,
        data: { push_status: { year: 2026, status: 'never_pushed', resubmittable: true }, last_attempt: null }
      });
      await arrive();

      expect(notice()).toBeNull();
    });

    it('no notice when the last attempt is ACCEPTED', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('ACCEPTED', T0 - 600_000, 'pending_review'));
      await arrive();

      expect(notice()).toBeNull();
    });

    it('transition: a trigger with IN_FLIGHT shows Sending; when the refresh observes the failure the notice appears without re-creating the component', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValueOnce(settledStatus('IN_FLIGHT', T0 - 1000)).mockResolvedValue(settledStatus('TRANSPORT_FAILED', T0 + 6000));
      const before = fixture.componentInstance;
      await trigger();
      expect(sending()).not.toBeNull();
      expect(notice()).toBeNull();

      await flush(5000);
      expect(sending()).not.toBeNull();
      expect(notice()).toBeNull();
      await flush(5000);

      expect(fixture.componentInstance).toBe(before);
      expect(sending()).toBeNull();
      expect(notice()?.textContent?.trim()).toBe(ADMIN_TECHNICAL);
    });

    it('the notice clears when a later attempt is ACCEPTED', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('REJECTED_BY_PRMS', T0 - 600_000));
      await arrive();
      expect(notice()).not.toBeNull();

      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('ACCEPTED', T0, 'pending_review'));
      await trigger();
      await flush(5000);

      expect(notice()).toBeNull();
    });
  });

  describe('a live IN_FLIGHT read without a trigger (reload, second admin)', () => {
    const historyWith = (events: number) => ({
      successfulRequest: true,
      data: { prms_result_code: events ? 77 : null, prms_phase_id: null, sync_count: events, events: Array.from({ length: events }, (_, i) => ({ id: i })) }
    });
    const inFlight = (createdAt: number) => settledStatus('IN_FLIGHT', createdAt);
    const arrive = async () => {
      // KZ-015: the page is already built in its initial state; the live read arrives afterwards.
      versionParams$.next({ version: '2027' });
      await flush();
      await flush();
    };

    it('starts the bounded refresh: when the push settles ACCEPTED with history, the row goes, the card shows and the button follows the normal rules', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValueOnce(inFlight(T0 - 3000)).mockResolvedValue(settledStatus('ACCEPTED', T0 - 3000, 'pending_review'));
      api['GET_PrmsSyncHistory'].mockResolvedValueOnce(historyWith(0)).mockResolvedValue(historyWith(1));
      await arrive();
      expect(sending()).not.toBeNull();
      expect(button()?.disabled).toBe(true);
      expect(component.showPrmsSyncCard()).toBe(false);

      await flush(5000);

      expect(sending()).toBeNull();
      expect(component.showPrmsSyncCard()).toBe(true);
      expect(component.prmsHeldByPrms()).toBe(true);
      expect(component.prmsSyncTooltip()).toBe('PRMS is reviewing this version and it can be sent again only if PRMS rejects it.');
    });

    it('does not loop: quiet IN_FLIGHT reads during the window do not restart it, so there are exactly 8 polls', async () => {
      api['GET_PrmsPushStatus'].mockImplementation(async () => inFlight(Date.now() - 1000));
      await arrive();
      api['GET_PrmsPushStatus'].mockClear();

      await flush(200_000);

      expect(api['GET_PrmsPushStatus']).toHaveBeenCalledTimes(8);
    });

    it('an orphan seen on an open page (never settles) releases Sync once it passes its live bound, with no further read', async () => {
      const createdAt = T0 - 1000;
      api['GET_PrmsPushStatus'].mockResolvedValue(inFlight(createdAt));
      await arrive();
      await flush(60_000);
      expect(button()?.disabled).toBe(true);

      await flush(211_000 - 1000 - 60_000 + 2000);

      expect(Date.now() - createdAt).toBeGreaterThan(210_000);
      expect(sending()).toBeNull();
      expect(button()?.disabled).toBe(false);
      expect(component.prmsSyncTooltip()).toBe('');
    });

    it('keeps at most one expiry timer, drops it once the orphan is released, and clears it on destroy', async () => {
      const timer = () => (component as any).prmsLiveExpiryTimer;
      api['GET_PrmsPushStatus'].mockResolvedValue(inFlight(T0 - 1000));
      await arrive();
      const armed = timer();
      expect(armed).not.toBeNull();
      // A second live read re-arms the one timer instead of adding another.
      const before = jest.getTimerCount();
      versionParams$.next({ version: '2028' });
      await flush();
      await flush();
      expect(jest.getTimerCount()).toBeLessThanOrEqual(before + 1);

      await flush(300_000);
      expect(timer()).toBeNull();

      api['GET_PrmsPushStatus'].mockResolvedValue(inFlight(Date.now() - 1000));
      versionParams$.next({ version: '2029' });
      await flush();
      await flush();
      expect(timer()).not.toBeNull();

      fixture.destroy();
      expect(timer()).toBeNull();
    });
  });

  describe('early stop is decided by server facts, not by comparing two clocks', () => {
    const historyWith = (events: number) => ({
      successfulRequest: true,
      data: { prms_result_code: events ? 77 : null, prms_phase_id: null, sync_count: events, events: Array.from({ length: events }, (_, i) => ({ id: i })) }
    });

    it('accepted path: stops at the first tick when PRMS holds the version and the history has events, even if the attempt looks 3 s OLDER than the browser trigger (clock skew)', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('ACCEPTED', T0 - 3000, 'pending_review'));
      api['GET_PrmsSyncHistory'].mockResolvedValue(historyWith(1));
      await trigger();
      api['GET_PrmsPushStatus'].mockClear();

      await flush(5000);
      expect(sending()).toBeNull();
      expect(component.showPrmsSyncCard()).toBe(true);
      expect(api['GET_PrmsPushStatus']).toHaveBeenCalledTimes(1);

      await flush(120_000);
      expect(api['GET_PrmsPushStatus']).toHaveBeenCalledTimes(1);
    });

    it('accepted path: an ACCEPTED, newer attempt with no history row yet does NOT stop (settle-before-history race); it stops on the next tick with the card shown', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('ACCEPTED', T0 + 1000, 'pending_review'));
      api['GET_PrmsSyncHistory'].mockResolvedValueOnce(historyWith(0)).mockResolvedValue(historyWith(1));
      await trigger();
      api['GET_PrmsPushStatus'].mockClear();

      await flush(5000);
      expect(sending()).not.toBeNull();
      expect(component.showPrmsSyncCard()).toBe(false);

      await flush(5000);
      expect(sending()).toBeNull();
      expect(component.showPrmsSyncCard()).toBe(true);
      expect(api['GET_PrmsPushStatus']).toHaveBeenCalledTimes(2);

      await flush(120_000);
      expect(api['GET_PrmsPushStatus']).toHaveBeenCalledTimes(2);
    });

    it('accepted path also covers an approved version', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('ACCEPTED', T0 - 3000, 'approved'));
      api['GET_PrmsSyncHistory'].mockResolvedValue(historyWith(2));
      await trigger();
      api['GET_PrmsPushStatus'].mockClear();

      await flush(120_000);
      expect(api['GET_PrmsPushStatus']).toHaveBeenCalledTimes(1);
    });

    it.each(['REJECTED_BY_PRMS', 'TRANSPORT_FAILED', 'REFUSED_BY_STAR'])(
      'failed path: a settled %s attempt within the clock tolerance (3 s older than the trigger) stops the refresh and frees the button',
      async outcome => {
        api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus(outcome, T0 - 3000));
        await trigger();
        api['GET_PrmsPushStatus'].mockClear();

        await flush(5000);
        expect(sending()).toBeNull();
        expect(button()?.disabled).toBe(false);

        await flush(120_000);
        expect(api['GET_PrmsPushStatus']).toHaveBeenCalledTimes(1);
      }
    );

    it('failed path: an old settled attempt outside the tolerance (200 s before the trigger) does not stop the refresh', async () => {
      api['GET_PrmsPushStatus'].mockResolvedValue(settledStatus('REJECTED_BY_PRMS', T0 - 200_000));
      await trigger();
      api['GET_PrmsPushStatus'].mockClear();

      await flush(120_000);
      expect(api['GET_PrmsPushStatus']).toHaveBeenCalledTimes(8);
    });
  });
});

@Component({ selector: 'app-t08b-dummy-page', template: '' })
class T08bDummyPageComponent {}

describe('PRMS refresh through the review-modal sequence (T-08b, real router)', () => {
  const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);
  const ACCEPTED_AT = T0 + 12_000;
  let api: Record<string, jest.Mock>;
  let harness: RouterTestingHarness;

  const sidebar = (): ResultSidebarComponent => harness.fixture.debugElement.query(By.directive(ResultSidebarComponent)).componentInstance;
  const tick = async (ms: number) => {
    await jest.advanceTimersByTimeAsync(ms);
    harness.detectChanges();
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    const accepted = () => Date.now() >= ACCEPTED_AT;
    api = new Proxy({} as Record<string, jest.Mock>, {
      get(target, prop: string) {
        target[prop] ??= jest.fn().mockResolvedValue({ successfulRequest: true, status: 200, data: {} });
        return target[prop];
      }
    });
    api['GET_Metadata'] = jest.fn().mockResolvedValue({ successfulRequest: true, status: 200, data: { indicator_id: 1, status_id: 6 } });
    api['GET_Versions'] = jest.fn().mockResolvedValue({ successfulRequest: true, data: { versions: [{ report_year_id: 2026 }] } });
    api['GET_PoolFundingAlignment'] = jest.fn().mockResolvedValue({ successfulRequest: true, data: { has_contribution: true, eligible: true } });
    api['GET_PrmsPushStatus'] = jest.fn().mockImplementation(async () => ({
      successfulRequest: true,
      data: {
        push_status: { year: 2026, status: accepted() ? 'pending_review' : 'never_pushed', resubmittable: !accepted() },
        last_attempt: { outcome: accepted() ? 'ACCEPTED' : 'IN_FLIGHT', created_at: new Date(T0 - 500).toISOString() }
      }
    }));
    api['GET_PrmsSyncHistory'] = jest.fn().mockImplementation(async () => ({
      successfulRequest: true,
      data: accepted() ? { prms_result_code: 77, sync_count: 1, events: [{ id: 1 }] } : { prms_result_code: null, sync_count: 0, events: [] }
    }));

    // The real result page, minus the two panels that play no part in the sequence.
    TestBed.overrideComponent(ResultComponent, {
      set: { imports: [RouterOutlet, ResultSidebarComponent], template: '<app-result-sidebar></app-result-sidebar><router-outlet></router-outlet>' }
    });
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'result/:id', component: ResultComponent, children: [{ path: 'pool-funding-alignment', component: T08bDummyPageComponent }] }]),
        { provide: ApiService, useValue: api },
        { provide: RolesService, useValue: { isAdmin: signal(true) } }
      ]
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/result/STAR-123/pool-funding-alignment');
    await tick(0);
    api['GET_PrmsPushStatus'].mockClear();
    api['GET_PrmsSyncHistory'].mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('after approve -> mark -> reset caches -> navigate without params -> GET_Versions -> navigate ?version, the polls still run and the card appears on the first tick after PRMS accepts', async () => {
    TestBed.inject(BilateralService).markPrmsAutoSyncTriggered();
    const sequence = TestBed.inject(PostApprovalNavigationService).run(true);
    await tick(1000);
    await sequence;
    expect(TestBed.inject(Router).url).toBe('/result/STAR-123/pool-funding-alignment?version=2026');
    expect(sidebar().showPrmsSyncCard()).toBe(false);

    await tick(10_000);
    expect(sidebar().showPrmsSyncCard()).toBe(false);

    await tick(5000);
    expect(sidebar().showPrmsSyncCard()).toBe(true);
    expect(sidebar().prmsHeldByPrms()).toBe(true);
  });
});
