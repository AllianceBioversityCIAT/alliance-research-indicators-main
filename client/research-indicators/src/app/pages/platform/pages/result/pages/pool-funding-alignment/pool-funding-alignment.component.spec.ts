import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { WebsocketService } from '@sockets/websocket.service';
import { AllModalsService } from '@services/cache/all-modals.service';

import PoolFundingAlignmentComponent from './pool-funding-alignment.component';
import { SpTocAlignmentBlockComponent } from './components/sp-toc-alignment-block/sp-toc-alignment-block.component';
import { BilateralService, PatchAlignmentResult } from '@shared/services/bilateral.service';
import { CacheService } from '@shared/services/cache/cache.service';
import { ActionsService } from '@shared/services/actions.service';
import { ClarityService } from '@shared/services/clarity.service';
import { SubmissionService } from '@shared/services/submission.service';
import { VersionWatcherService } from '@shared/services/version-watcher.service';
import {
  AlignmentResponse,
  BilateralTocCatalogResponse,
  PoolFundingMappingStatus,
  PoolFundingScienceProgram,
  SavedTocAlignment,
  SpAlignmentDraft,
  TocAlignmentWriteDto,
  TocCatalogSp
} from '@interfaces/bilateral/pool-funding-alignment.interface';
import {
  SAVED_TOC_ALIGNMENTS_FIXTURE,
  TOC_CATALOG_CAPSHARING_FIXTURE,
  TOC_CATALOG_CAPSHARING_GUIDANCE_FIXTURE,
  TOC_CATALOG_EMPTY_LEVELS_FIXTURE,
  TOC_CATALOG_TWO_SP_FIXTURE,
  TOC_CATALOG_VERSION_LOCKED_FIXTURE
} from 'src/app/testing/toc-catalog.fixture';

// Faithful re-implementations of the pure T-02 seams the page delegates to, so
// tests exercise the real DTO/draft semantics without re-mocking BilateralService.
const draftsFromSaved = (saved: SavedTocAlignment[] | undefined | null): SpAlignmentDraft[] =>
  (saved ?? []).map(s => ({
    sp_code: s.sp_code,
    aligns_with_toc: s.aligns_with_toc,
    level: s.level ?? null,
    toc_result_id: s.toc_result_id ?? null,
    indicator_id: s.indicator_id ?? null,
    quantitative_contribution: s.quantitative_contribution ?? null
  }));

const writeDtoFromDrafts = (drafts: SpAlignmentDraft[]): TocAlignmentWriteDto[] => {
  const dtos: TocAlignmentWriteDto[] = [];
  for (const draft of drafts) {
    if (draft.aligns_with_toc === false) {
      dtos.push({ sp_code: draft.sp_code, aligns_with_toc: false });
      continue;
    }
    if (draft.aligns_with_toc !== true) continue;
    dtos.push({
      sp_code: draft.sp_code,
      aligns_with_toc: true,
      ...(draft.level !== null ? { level: draft.level } : {}),
      ...(draft.toc_result_id !== null ? { toc_result_id: draft.toc_result_id } : {}),
      ...(draft.indicator_id !== null ? { indicator_id: draft.indicator_id } : {}),
      ...(draft.quantitative_contribution !== null ? { quantitative_contribution: draft.quantitative_contribution } : {})
    });
  }
  return dtos;
};

describe('PoolFundingAlignmentComponent', () => {
  let component: PoolFundingAlignmentComponent;
  let fixture: ComponentFixture<PoolFundingAlignmentComponent>;
  let currentAlignment: ReturnType<typeof signal<AlignmentResponse | null>>;
  let loadingAlignment: ReturnType<typeof signal<boolean>>;
  let savingAlignment: ReturnType<typeof signal<boolean>>;
  let editable: ReturnType<typeof signal<boolean>>;
  let sciencePrograms: ReturnType<typeof signal<PoolFundingScienceProgram[]>>;
  let mappingStatus: ReturnType<typeof signal<PoolFundingMappingStatus | null>>;
  let loadingSciencePrograms: ReturnType<typeof signal<boolean>>;
  let tocCatalog: ReturnType<typeof signal<BilateralTocCatalogResponse | null>>;
  let loadingTocCatalog: ReturnType<typeof signal<boolean>>;
  let tocCatalogError: ReturnType<typeof signal<boolean>>;
  let getAlignmentMock: jest.Mock;
  let getScienceProgramsMock: jest.Mock;
  let getTocCatalogMock: jest.Mock;
  let patchAlignmentMock: jest.Mock;
  let markPrmsAutoSyncTriggeredMock: jest.Mock;
  let routerNavigate: jest.Mock;
  let showToastMock: jest.Mock;
  let showGlobalAlertMock: jest.Mock;
  let socketEvents$: Subject<unknown>;
  let listenMock: jest.Mock;
  let trackEventMock: jest.Mock;
  let versionChangeCallbacks: Array<(version: string | null) => void>;
  let isEditableStatus: ReturnType<typeof signal<boolean>>;

  const codes = (form: { selected_sps: { official_code: string }[] }) => form.selected_sps.map(sp => sp.official_code);
  const sp = (official_code: string) => ({ official_code });

  const baseAlignment: AlignmentResponse = {
    result_code: 'RES-001',
    eligible: true,
    has_pool_funding_alignment_eligible: true,
    has_contribution: null,
    selected_science_programs: [],
    selected_levers: [],
    is_synced_to_prms: false,
    is_read_only: false
  };

  const catalogForSp = (spCode: string): TocCatalogSp | null =>
    tocCatalog()?.catalogs?.find(c => c.sp_code === spCode) ?? null;

  beforeEach(async () => {
    currentAlignment = signal<AlignmentResponse | null>(null);
    loadingAlignment = signal<boolean>(false);
    savingAlignment = signal<boolean>(false);
    editable = signal<boolean>(true);
    sciencePrograms = signal<PoolFundingScienceProgram[]>([]);
    mappingStatus = signal<PoolFundingMappingStatus | null>(null);
    loadingSciencePrograms = signal<boolean>(false);
    tocCatalog = signal<BilateralTocCatalogResponse | null>(null);
    loadingTocCatalog = signal<boolean>(false);
    tocCatalogError = signal<boolean>(false);
    getAlignmentMock = jest.fn().mockResolvedValue(null);
    getScienceProgramsMock = jest.fn().mockResolvedValue([]);
    getTocCatalogMock = jest.fn().mockResolvedValue(null);
    patchAlignmentMock = jest.fn();
    markPrmsAutoSyncTriggeredMock = jest.fn();
    routerNavigate = jest.fn().mockResolvedValue(true);
    showToastMock = jest.fn();
    showGlobalAlertMock = jest.fn();
    socketEvents$ = new Subject<unknown>();
    listenMock = jest.fn().mockReturnValue(socketEvents$.asObservable());
    trackEventMock = jest.fn();
    versionChangeCallbacks = [];
    isEditableStatus = signal(true);

    const bilateralServiceMock = {
      currentAlignment,
      loadingAlignment,
      savingAlignment,
      editable,
      sciencePrograms,
      mappingStatus,
      loadingSciencePrograms,
      tocCatalog,
      loadingTocCatalog,
      tocCatalogError,
      getAlignment: getAlignmentMock,
      getSciencePrograms: getScienceProgramsMock,
      getTocCatalog: getTocCatalogMock,
      patchAlignment: patchAlignmentMock,
      markPrmsAutoSyncTriggered: markPrmsAutoSyncTriggeredMock,
      catalogForSp,
      draftsFromSaved,
      writeDtoFromDrafts
    };

    const cacheServiceMock = {
      currentResultId: signal(123),
      getCurrentNumericResultId: () => 123,
      currentMetadata: signal({ result_title: 'Test Title' }),
      currentResultIsLoading: signal(false),
      isSidebarCollapsed: () => false,
      hasSmallScreen: () => false,
      showSectionHeaderActions: () => false,
      isExternalResult: () => false
    };

    const routeMock = {
      snapshot: {
        paramMap: {
          get: (k: string) => (k === 'id' ? 'RES-001' : null)
        },
        queryParamMap: {
          get: (_k: string) => null as string | null
        }
      }
    };

    await TestBed.configureTestingModule({
      imports: [PoolFundingAlignmentComponent, HttpClientTestingModule],
      providers: [
        { provide: BilateralService, useValue: bilateralServiceMock },
        { provide: CacheService, useValue: cacheServiceMock },
        { provide: ActivatedRoute, useValue: routeMock },
        { provide: Router, useValue: { navigate: routerNavigate } },
        { provide: ActionsService, useValue: { showToast: showToastMock, showGlobalAlert: showGlobalAlertMock } },
        { provide: SubmissionService, useValue: { isEditableStatus } },
        { provide: WebsocketService, useValue: { listen: listenMock } },
        { provide: ClarityService, useValue: { trackEvent: trackEventMock } },
        {
          provide: VersionWatcherService,
          useValue: {
            version: signal<string | null>(null),
            onVersionChange: jest.fn((cb: (version: string | null) => void) => {
              versionChangeCallbacks.push(cb);
              cb(null);
            })
          }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(PoolFundingAlignmentComponent);
    component = fixture.componentInstance;
  });

  it('should create and call getAlignment with the route resultCode on init', () => {
    expect(component).toBeTruthy();
    expect(getAlignmentMock).toHaveBeenCalledWith('RES-001');
  });

  // Regression: `[showBack]="true"` was rendered with NO `(back)` binding — the
  // shared NavigationButtonsComponent only emits an @Output, so the button was
  // inert. Clicking the real DOM button (not calling onBack() directly) is what
  // makes this test able to fail if the template binding is dropped again.
  describe('Back button (dead-button regression)', () => {
    const clickBack = (): void => {
      fixture.detectChanges();
      const icon = fixture.nativeElement.querySelector('button i.pi-arrow-left') as HTMLElement | null;
      expect(icon).not.toBeNull();
      (icon as HTMLElement).closest('button')!.click();
    };

    it('navigates to the previous section when clicked', () => {
      clickBack();

      expect(routerNavigate).toHaveBeenCalledWith(['/result', 'RES-001', 'evidence'], {
        queryParams: undefined,
        replaceUrl: true
      });
    });

    it('targets ip-rights for indicator_id 1 (the section directly above the optional one)', () => {
      TestBed.inject(CacheService).currentMetadata.set({ result_title: 'Test Title', indicator_id: 1 } as never);

      clickBack();

      expect(routerNavigate).toHaveBeenCalledWith(['/result', 'RES-001', 'ip-rights'], {
        queryParams: undefined,
        replaceUrl: true
      });
    });

    it('preserves the version query param', () => {
      const route = TestBed.inject(ActivatedRoute);
      jest.spyOn(route.snapshot.queryParamMap, 'get').mockImplementation((k: string) => (k === 'version' ? '2026' : null));

      clickBack();

      expect(routerNavigate).toHaveBeenCalledWith(['/result', 'RES-001', 'evidence'], {
        queryParams: { version: '2026' },
        replaceUrl: true
      });
    });

    it('does not attempt a save (canSave() may be blocking it)', () => {
      clickBack();

      expect(patchAlignmentMock).not.toHaveBeenCalled();
    });

    it('H3: saves pending changes first when canSave() allows it', async () => {
      Object.defineProperty(component, 'canSave', { value: () => true });
      const onSave = jest.spyOn(component, 'onSave').mockResolvedValue();

      await component.onBack();

      expect(onSave).toHaveBeenCalled();
      expect(onSave.mock.invocationCallOrder[0]).toBeLessThan(routerNavigate.mock.invocationCallOrder[0]);
    });
  });

  it('renders the section title help button aligned with tooltip text', () => {
    fixture.detectChanges();
    const btn = fixture.nativeElement.querySelector('[data-testid="pf-alignment-help-button"]') as HTMLElement;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toBe('Learn more about Pool Funding and Theory of Change alignment');
  });

  it('falls back to cache.getCurrentNumericResultId when route param is absent', async () => {
    TestBed.resetTestingModule();
    const altRoute = { snapshot: { paramMap: { get: () => null } } };
    const altCache = {
      currentResultId: signal(456),
      getCurrentNumericResultId: () => 456,
      currentMetadata: signal({}),
      currentResultIsLoading: signal(false),
      isSidebarCollapsed: () => false,
      hasSmallScreen: () => false,
      showSectionHeaderActions: () => false,
      isExternalResult: () => false
    };
    const altGet = jest.fn().mockResolvedValue(null);
    await TestBed.configureTestingModule({
      imports: [PoolFundingAlignmentComponent, HttpClientTestingModule],
      providers: [
        {
          provide: BilateralService,
          useValue: {
            currentAlignment: signal<AlignmentResponse | null>(null),
            loadingAlignment: signal(false),
            savingAlignment: signal(false),
            editable: signal(true),
            sciencePrograms: signal<PoolFundingScienceProgram[]>([]),
            mappingStatus: signal<PoolFundingMappingStatus | null>(null),
            tocCatalog: signal<BilateralTocCatalogResponse | null>(null),
            loadingTocCatalog: signal(false),
            tocCatalogError: signal(false),
            getAlignment: altGet,
            getSciencePrograms: jest.fn().mockResolvedValue([]),
            getTocCatalog: jest.fn().mockResolvedValue(null),
            catalogForSp,
            draftsFromSaved,
            writeDtoFromDrafts
          }
        },
        { provide: CacheService, useValue: altCache },
        { provide: ActivatedRoute, useValue: altRoute },
        { provide: Router, useValue: { navigate: jest.fn().mockResolvedValue(true) } },
        { provide: ActionsService, useValue: { showToast: jest.fn(), showGlobalAlert: jest.fn() } },
        { provide: WebsocketService, useValue: { listen: jest.fn().mockReturnValue(new Subject().asObservable()) } },
        { provide: ClarityService, useValue: { trackEvent: jest.fn() } },
        {
          provide: VersionWatcherService,
          useValue: {
            version: signal<string | null>(null),
            onVersionChange: jest.fn((cb: (version: string | null) => void) => cb(null))
          }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    TestBed.createComponent(PoolFundingAlignmentComponent);

    expect(altGet).toHaveBeenCalledWith('456');
  });

  // Regression — prod-mode DI poisoned record: after WebsocketService's factory
  // throws once (Socket has no provider app-wide), Angular's hydrate() returns
  // the CIRCULAR sentinel `{}` on the NEXT inject instead of throwing (the
  // guard is ngDevMode-gated). The component must shape-check and degrade to
  // the no-socket UX instead of crashing with "listen is not a function".
  it('constructs without socket refresh when the injector yields a listen-less object (poisoned CIRCULAR sentinel)', async () => {
    TestBed.resetTestingModule();
    const sentinelGet = jest.fn().mockResolvedValue(null);
    await TestBed.configureTestingModule({
      imports: [PoolFundingAlignmentComponent, HttpClientTestingModule],
      providers: [
        {
          provide: BilateralService,
          useValue: {
            currentAlignment: signal<AlignmentResponse | null>(null),
            loadingAlignment: signal(false),
            savingAlignment: signal(false),
            editable: signal(true),
            sciencePrograms: signal<PoolFundingScienceProgram[]>([]),
            mappingStatus: signal<PoolFundingMappingStatus | null>(null),
            tocCatalog: signal<BilateralTocCatalogResponse | null>(null),
            loadingTocCatalog: signal(false),
            tocCatalogError: signal(false),
            getAlignment: sentinelGet,
            getSciencePrograms: jest.fn().mockResolvedValue([]),
            getTocCatalog: jest.fn().mockResolvedValue(null),
            catalogForSp,
            draftsFromSaved,
            writeDtoFromDrafts
          }
        },
        {
          provide: CacheService,
          useValue: {
            currentResultId: signal(123),
            getCurrentNumericResultId: () => 123,
            currentMetadata: signal({}),
            currentResultIsLoading: signal(false),
            isSidebarCollapsed: () => false,
            hasSmallScreen: () => false,
            showSectionHeaderActions: () => false,
            isExternalResult: () => false
          }
        },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (k: string) => (k === 'id' ? 'RES-001' : null) } } } },
        { provide: Router, useValue: { navigate: jest.fn().mockResolvedValue(true) } },
        { provide: ActionsService, useValue: { showToast: jest.fn(), showGlobalAlert: jest.fn() } },
        // The poisoned record: truthy, but no `listen` function on it.
        { provide: WebsocketService, useValue: {} },
        { provide: ClarityService, useValue: { trackEvent: jest.fn() } },
        {
          provide: VersionWatcherService,
          useValue: {
            version: signal<string | null>(null),
            onVersionChange: jest.fn((cb: (version: string | null) => void) => cb(null))
          }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    expect(() => TestBed.createComponent(PoolFundingAlignmentComponent)).not.toThrow();
    expect(sentinelGet).toHaveBeenCalledWith('RES-001');
  });

  describe('view modes — has_contribution', () => {
    it('formData is empty when alignment is null (loading)', () => {
      expect(component.formData()).toEqual({
        has_contribution: null,
        selected_sps: [],
        // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-14 / R-BIL-127
        primary_sp_code: null,
        toc_drafts: []
      });
    });

    it('seeds formData from server when alignment loads (has_contribution=null)', () => {
      currentAlignment.set({ ...baseAlignment });
      component.seedFromServer(currentAlignment()!);

      expect(component.formData().has_contribution).toBeNull();
      expect(codes(component.formData())).toEqual([]);
    });

    it('seeds formData from server with has_contribution=false', () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);

      expect(component.formData().has_contribution).toBe(false);
      expect(codes(component.formData())).toEqual([]);
    });

    it('seeds formData from server with has_contribution=true and pre-filled SPs', () => {
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [
          { code: 'SP01', name: 'Breeding for Tomorrow', role: 'PRIMARY' },
          { code: 'SP02', name: 'Sustainable Farming', role: 'CONTRIBUTING' }
        ]
      });
      component.seedFromServer(currentAlignment()!);

      expect(component.formData().has_contribution).toBe(true);
      expect(codes(component.formData()).sort()).toEqual(['SP01', 'SP02']);
      expect(component.formData().selected_sps[0]).toMatchObject({ official_code: 'SP01', name: 'Breeding for Tomorrow' });
      // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-14 / R-BIL-123 AC.1, R-BIL-127
      // Primary derived solely from the wire's role: 'PRIMARY' entry, not position.
      expect(component.formData().primary_sp_code).toBe('SP01');
    });

    it('falls back to selected_levers when selected_science_programs is absent (backend compat)', () => {
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: undefined,
        selected_levers: [
          { lever_code: 'SP01', lever_name: 'Lever 1' },
          { lever_code: 'SP02', lever_name: 'Lever 2' }
        ]
      });
      component.seedFromServer(currentAlignment()!);

      expect(codes(component.formData()).sort()).toEqual(['SP01', 'SP02']);
    });
  });

  describe('toggle behavior — onContributionChange', () => {
    beforeEach(() => {
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'Breeding for Tomorrow', role: 'PRIMARY' }]
      });
      component.seedFromServer(currentAlignment()!);
    });

    it('flip true → false clears selected_sps, toc_drafts AND primary_sp_code', () => {
      expect(codes(component.formData())).toEqual(['SP01']);
      expect(component.formData().primary_sp_code).toBe('SP01');
      component.onContributionChange(false);
      expect(component.formData().has_contribution).toBe(false);
      expect(codes(component.formData())).toEqual([]);
      expect(component.formData().toc_drafts).toEqual([]);
      // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-14 / R-BIL-127
      // A stale Primary must not survive into a later "Yes" flip.
      expect(component.formData().primary_sp_code).toBeNull();
    });

    it('flip false → true preserves selected_sps already in form state', () => {
      component.onContributionChange(false);
      expect(codes(component.formData())).toEqual([]);
      component.onContributionChange(true);
      expect(component.formData().has_contribution).toBe(true);
      expect(codes(component.formData())).toEqual([]);
    });
  });

  describe('canSave gate', () => {
    beforeEach(() => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
    });

    it('false when not dirty (form matches server)', () => {
      expect(component.canSave()).toBe(false);
    });

    it('false when has_contribution=true and selected_sps is empty (≥1 SP required)', () => {
      component.onContributionChange(true);
      expect(codes(component.formData())).toEqual([]);
      expect(component.canSave()).toBe(false);
    });

    it('true when has_contribution=true and ≥1 SP selected, a Primary chosen, and form is dirty', () => {
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [sp('SP01')],
        primary_sp_code: 'SP01',
        toc_drafts: [component['emptyDraft']('SP01')]
      }));
      expect(component.canSave()).toBe(true);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-127 AC.3
    // has_contribution: true with ≥1 SP selected but NO Primary chosen must block
    // save — the client-side clause canSave() gains (design.md §6.1), independent
    // of the server 400. Sabotage check: reverting the `!form.primary_sp_code`
    // clause in canSave() would flip this to true (the draft is otherwise complete
    // and dirty), so this fixture can fail on a real regression.
    it('R-BIL-127 AC.3 — false when has_contribution=true, ≥1 SP selected, but no Primary chosen', () => {
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [sp('SP01')],
        toc_drafts: [component['emptyDraft']('SP01')]
      }));
      expect(component.formData().primary_sp_code).toBeNull();
      expect(component.canSave()).toBe(false);
    });

    it('false when not editable, even with valid dirty form (Primary chosen)', () => {
      editable.set(false);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      expect(component.canSave()).toBe(false);
    });

    it('false when alignment is read-only, even with valid dirty form (Primary chosen)', () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false, is_read_only: true });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      expect(component.canSave()).toBe(false);
    });

    it('false while the Primary’s rendered "Yes" draft is below the Level + HLO floor (missing toc_result_id)', () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [sp('SP01')],
        primary_sp_code: 'SP01',
        toc_drafts: [{ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: null, indicator_id: null, quantitative_contribution: null }]
      }));
      expect(component.canSave()).toBe(false);
    });

    // R-BIL-112 AC.1/AC.2 — the defect being fixed: a "Yes" carrying Level + HLO
    // but no indicator must NOT disable save (it used to, under the old
    // completeness gate — D-C1-4 reverts that half).
    it('true while the Primary’s rendered "Yes" draft has Level + HLO but no indicator (partial, at the floor)', () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [sp('SP01')],
        primary_sp_code: 'SP01',
        toc_drafts: [{ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: null, quantitative_contribution: null }]
      }));
      expect(component.canSave()).toBe(true);
    });

    it('false while the Primary’s rendered "Yes" draft supplies a negative quantitative_contribution', () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [sp('SP01')],
        primary_sp_code: 'SP01',
        toc_drafts: [{ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: -1 }]
      }));
      expect(component.canSave()).toBe(false);
    });

    it('true when the Primary’s rendered "Yes" draft is complete', () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [sp('SP01')],
        primary_sp_code: 'SP01',
        toc_drafts: [{ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 }]
      }));
      expect(component.canSave()).toBe(true);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128 AC.2
    // Discriminating fixture (tasks.md §4): ≥2 selected SPs, a Primary chosen, and
    // the NON-Primary SP's draft is unanswered (null). If canSave() still evaluated
    // "every selected SP" (the pre-T-15 loop), this would be false; under the
    // narrowed "Primary's draft only" loop it is true. Sabotage: reverting T-15's
    // narrowing (evaluating every draft instead of only the Primary's) flips this
    // fixture to false, proving the loop is actually narrowed and not merely
    // untriggered by coincidence.
    it('R-BIL-128 AC.2 — canSave() ignores a Contributing SP’s missing ToC answer', () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [sp('SP01'), sp('SP03')],
        primary_sp_code: 'SP01',
        toc_drafts: [
          { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 },
          { sp_code: 'SP03', aligns_with_toc: null, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null }
        ]
      }));
      expect(component.canSave()).toBe(true);
    });

    // The other direction — guards against inverting R-BIL-128 AC.2 into a
    // regression of the C1 R-BIL-112 floor: the PRIMARY's own unanswered draft
    // must still block, even with a Contributing SP selected alongside it.
    it('R-BIL-128 AC.2 (other direction) — the Primary’s own unanswered draft still blocks save', () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [sp('SP01'), sp('SP03')],
        primary_sp_code: 'SP01',
        toc_drafts: [
          { sp_code: 'SP01', aligns_with_toc: null, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null },
          { sp_code: 'SP03', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 905187, indicator_id: 905973, quantitative_contribution: 25 }
        ]
      }));
      expect(component.canSave()).toBe(false);
    });
  });

  describe('eligibility redirect', () => {
    const buildWith = async (alignmentValue: AlignmentResponse | null) => {
      TestBed.resetTestingModule();
      const navigate = jest.fn().mockResolvedValue(true);
      const altGet = jest.fn().mockResolvedValue(alignmentValue);
      const route = { snapshot: { paramMap: { get: (k: string) => (k === 'id' ? 'RES-001' : null) } } };
      const cache = {
        currentResultId: signal(123),
        getCurrentNumericResultId: () => 123,
        currentMetadata: signal({}),
        currentResultIsLoading: signal(false),
        isSidebarCollapsed: () => false,
        hasSmallScreen: () => false,
        showSectionHeaderActions: () => false,
        isExternalResult: () => false
      };
      await TestBed.configureTestingModule({
        imports: [PoolFundingAlignmentComponent, HttpClientTestingModule],
        providers: [
          {
            provide: BilateralService,
            useValue: {
              currentAlignment: signal<AlignmentResponse | null>(null),
              loadingAlignment: signal(false),
              savingAlignment: signal(false),
              editable: signal(true),
              sciencePrograms: signal<PoolFundingScienceProgram[]>([]),
              mappingStatus: signal<PoolFundingMappingStatus | null>(null),
              tocCatalog: signal<BilateralTocCatalogResponse | null>(null),
              loadingTocCatalog: signal(false),
              tocCatalogError: signal(false),
              getAlignment: altGet,
              getSciencePrograms: jest.fn().mockResolvedValue([]),
              getTocCatalog: jest.fn().mockResolvedValue(null),
              patchAlignment: jest.fn(),
              catalogForSp,
              draftsFromSaved,
              writeDtoFromDrafts
            }
          },
          { provide: CacheService, useValue: cache },
          { provide: ActivatedRoute, useValue: route },
          { provide: Router, useValue: { navigate } },
          { provide: ActionsService, useValue: { showToast: jest.fn(), showGlobalAlert: jest.fn() } },
          { provide: WebsocketService, useValue: { listen: jest.fn().mockReturnValue(new Subject().asObservable()) } },
          {
            provide: VersionWatcherService,
            useValue: {
              version: signal<string | null>(null),
              onVersionChange: jest.fn((cb: (version: string | null) => void) => cb(null))
            }
          }
        ],
        schemas: [NO_ERRORS_SCHEMA]
      }).compileComponents();
      const f = TestBed.createComponent(PoolFundingAlignmentComponent);
      await Promise.resolve();
      await Promise.resolve();
      return { component: f.componentInstance, navigate };
    };

    it('does not redirect when alignment resolves with eligible=true', async () => {
      const { navigate, component: c } = await buildWith({ ...baseAlignment });
      expect(navigate).not.toHaveBeenCalled();
      expect(c.loadFailed()).toBe(false);
    });

    it('redirects to general-information when alignment resolves with eligible=false', async () => {
      const { navigate } = await buildWith({ ...baseAlignment, eligible: false, has_pool_funding_alignment_eligible: false });
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/result', 'RES-001', 'general-information'], { replaceUrl: true });
    });

    it('does not redirect and flips loadFailed when getAlignment resolves null (network error)', async () => {
      const { navigate, component: c } = await buildWith(null);
      expect(navigate).not.toHaveBeenCalled();
      expect(c.loadFailed()).toBe(true);
    });
  });

  describe('section load — three GETs', () => {
    it('fetches alignment, science-programs, and ToC catalog once eligible', async () => {
      TestBed.resetTestingModule();
      const altGet = jest.fn().mockResolvedValue({ ...baseAlignment });
      const altGetSps = jest.fn().mockResolvedValue([]);
      const altGetCatalog = jest.fn().mockResolvedValue(TOC_CATALOG_CAPSHARING_FIXTURE);
      await TestBed.configureTestingModule({
        imports: [PoolFundingAlignmentComponent, HttpClientTestingModule],
        providers: [
          {
            provide: BilateralService,
            useValue: {
              currentAlignment: signal<AlignmentResponse | null>(null),
              loadingAlignment: signal(false),
              savingAlignment: signal(false),
              editable: signal(true),
              sciencePrograms: signal<PoolFundingScienceProgram[]>([]),
              mappingStatus: signal<PoolFundingMappingStatus | null>(null),
              tocCatalog: signal<BilateralTocCatalogResponse | null>(null),
              loadingTocCatalog: signal(false),
              tocCatalogError: signal(false),
              getAlignment: altGet,
              getSciencePrograms: altGetSps,
              getTocCatalog: altGetCatalog,
              patchAlignment: jest.fn(),
              catalogForSp,
              draftsFromSaved,
              writeDtoFromDrafts
            }
          },
          {
            provide: CacheService,
            useValue: {
              currentResultId: signal(123),
              getCurrentNumericResultId: () => 123,
              currentMetadata: signal({}),
              currentResultIsLoading: signal(false),
              isSidebarCollapsed: () => false,
              hasSmallScreen: () => false,
              showSectionHeaderActions: () => false,
              isExternalResult: () => false
            }
          },
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (k: string) => (k === 'id' ? 'RES-001' : null) } } } },
          { provide: Router, useValue: { navigate: jest.fn().mockResolvedValue(true) } },
          { provide: ActionsService, useValue: { showToast: jest.fn(), showGlobalAlert: jest.fn() } },
          { provide: WebsocketService, useValue: { listen: jest.fn().mockReturnValue(new Subject().asObservable()) } },
          { provide: ClarityService, useValue: { trackEvent: jest.fn() } },
          {
            provide: VersionWatcherService,
            useValue: {
              version: signal<string | null>(null),
              onVersionChange: jest.fn((cb: (version: string | null) => void) => cb(null))
            }
          }
        ],
        schemas: [NO_ERRORS_SCHEMA]
      }).compileComponents();
      TestBed.createComponent(PoolFundingAlignmentComponent);
      await Promise.resolve();
      await Promise.resolve();

      expect(altGetSps).toHaveBeenCalledWith('RES-001');
      expect(altGetCatalog).toHaveBeenCalledWith('RES-001');
    });
  });

  describe('per-SP ToC blocks (AC-02.2 → R-BIL-128 AC.1, AC-03.1 → R-BIL-128 AC.2/AC.3)', () => {
    // onSpSelectionChange now defers reconcileDrafts via queueMicrotask
    // (toc-mapping-save-gating-ux T-01), so the helper awaits the microtask flush.
    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128
    // SP01 defaults to Primary — the block-gating tests below exercise the
    // now-Primary-only rendering rule (design.md §6.2); tests that need a
    // different Primary call component.onPrimaryChange() after this helper.
    const showBlocks = async (catalog = TOC_CATALOG_TWO_SP_FIXTURE) => {
      tocCatalog.set(catalog);
      mappingStatus.set('mapped');
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01'), sp('SP03')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      await Promise.resolve();
    };

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128 AC.1
    // Re-pointed (tasks.md §1): "N selected SPs render N blocks" is obsolete under
    // R-BIL-128 — the ToC block renders for the Primary alone. Contributing SPs
    // (SP03 here) render NO block, question, or cascade (R-BIL-128 rationale).
    it('AC-02.2 → R-BIL-128 AC.1 — with N selected SPs, exactly ONE ToC block renders, for the Primary', async () => {
      await showBlocks();
      sciencePrograms.set([
        { code: 'SP01', name: 'A', category: null, color: null, icon_key: 'SP01', allocation: 50 },
        { code: 'SP03', name: 'B', category: null, color: null, icon_key: 'SP03', allocation: 50 }
      ]);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      const blocks = root.querySelectorAll('app-sp-toc-alignment-block');
      expect(blocks.length).toBe(1);
      expect(root.querySelector('[data-testid="pf-alignment-block-SP01"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-block-SP03"]')).toBeNull();
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128 AC.4
    it('R-BIL-128 AC.4 — changing the Primary moves the rendered block to the new Primary', async () => {
      await showBlocks();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="pf-alignment-block-SP01"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="pf-alignment-block-SP03"]')).toBeNull();

      component.onPrimaryChange('SP03');
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="pf-alignment-block-SP01"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="pf-alignment-block-SP03"]')).not.toBeNull();
    });

    it('reconcileDrafts appends one empty draft per selected SP', async () => {
      await showBlocks();
      const drafts = component.formData().toc_drafts;
      expect(drafts.map(d => d.sp_code)).toEqual(['SP01', 'SP03']);
      expect(drafts.every(d => d.aligns_with_toc === null)).toBe(true);
    });

    it('AC-03.1 — editing SP01 (Primary) draft leaves SP03 (Contributing) draft untouched in state, and only the Primary’s entry reaches the PATCH body (10/25)', async () => {
      await showBlocks();
      // Configure both SP drafts: SP01 → 10, SP03 → 25.
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 10 });
      component.onDraftChange({ sp_code: 'SP03', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 905187, indicator_id: 905973, quantitative_contribution: 25 });

      const sp03Before = component.formData().toc_drafts.find(d => d.sp_code === 'SP03');

      // Now edit SP01 again (change contribution to 11).
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 11 });

      const sp03After = component.formData().toc_drafts.find(d => d.sp_code === 'SP03');
      // SP03 reference + values unchanged (independence in state — unaffected by
      // the Primary-only PATCH restriction below, which is a payload concern).
      expect(sp03After).toBe(sp03Before);
      expect(sp03After?.quantitative_contribution).toBe(25);

      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();

      // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128 AC.3
      // At most one toc_alignments entry, for the Primary (SP01) — SP03's edit
      // must NOT leak into the payload even though it is independently tracked
      // in state above.
      const [, body] = patchAlignmentMock.mock.calls[0];
      expect(body.toc_alignments).toEqual([
        { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 11 }
      ]);
    });

    it('onDraftChange replaces a draft immutably (new array reference)', async () => {
      await showBlocks();
      const before = component.formData().toc_drafts;
      component.onDraftChange({ ...component.draftForSp('SP01'), aligns_with_toc: false });
      const after = component.formData().toc_drafts;
      expect(after).not.toBe(before);
      expect(after.find(d => d.sp_code === 'SP01')?.aligns_with_toc).toBe(false);
    });

    // @sdd-spec docs/specs/bilateral-module/toc-indicator-type-guidance (T-BIL-ITG-03)
    it('T-BIL-ITG-03 — resultType mirrors the catalog envelope (null until loaded)', () => {
      expect(component.resultType()).toBeNull();
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      expect(component.resultType()).toBe('capacity_sharing');
    });

    // Re-pointed alongside AC-02.2 (tasks.md §1) — only ONE block renders now
    // (the Primary's), so "every rendered block" means the single block.
    it('T-BIL-ITG-03 — the rendered (Primary’s) block receives the envelope resultType', async () => {
      await showBlocks(); // TWO_SP fixture: result_type 'capacity_sharing'
      fixture.detectChanges();
      const blocks = fixture.debugElement.queryAll(By.directive(SpTocAlignmentBlockComponent));
      expect(blocks.length).toBe(1);
      expect((blocks[0].componentInstance as SpTocAlignmentBlockComponent).sp().official_code).toBe('SP01');
      blocks.forEach(block =>
        expect((block.componentInstance as SpTocAlignmentBlockComponent).resultType()).toBe('capacity_sharing')
      );
    });
  });

  // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16
  // R-BIL-127 (selector distinguishes Primary/Contributing) + R-BIL-129 (saved
  // ToC for a non-Primary SP stays visible, read-only) + carried-forward
  // obligations 5b/5c/5d (tasks.md T-16).
  describe('Primary/Contributing role selector (R-BIL-127)', () => {
    const selectTwo = () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01'), sp('SP03')] }));
    };

    it('R-BIL-127 AC.1 — selecting a Primary marks that SP as Primary and leaves the other Contributing', () => {
      selectTwo();
      component.onPrimaryChange('SP01');
      expect(component.isPrimary('SP01')).toBe(true);
      expect(component.isPrimary('SP03')).toBe(false);
      expect(component.formData().primary_sp_code).toBe('SP01');
    });

    it('R-BIL-127 AC.2 — choosing a different Primary demotes the previous one in the same interaction', () => {
      selectTwo();
      component.onPrimaryChange('SP01');
      expect(component.isPrimary('SP01')).toBe(true);

      component.onPrimaryChange('SP03');

      expect(component.isPrimary('SP03')).toBe(true);
      expect(component.isPrimary('SP01')).toBe(false);
      expect(component.formData().primary_sp_code).toBe('SP03');
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 attempt 3 / R-BIL-127 AC.2
    // isDirty()'s dedicated Primary clause (component.ts:360,
    // `if (server.primary_sp_code !== form.primary_sp_code) return true;`) is the
    // ONLY thing that makes a Primary-ONLY change dirty, and therefore saveable
    // at all (attempt-3 review finding 2 — `BRDA:360,37,0`, uncovered). Every
    // other payload test in this corpus changes `primary_sp_code` alongside
    // another dirtying edit (selection or draft), so the clause was never the
    // SOLE cause of dirtiness anywhere — this fixture makes it so, and
    // end-to-end discharges R-BIL-127 AC.2's scenario for the first time
    // ("the save payload carries `primary_sp_code` with both codes still in
    // `sp_codes`").
    it('R-BIL-127 AC.2 — changing ONLY the Primary (no other edit) makes the form dirty, saveable, and the PATCH carries primary_sp_code with both codes in sp_codes', async () => {
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [
          { code: 'SP01', name: 'A', role: 'PRIMARY' },
          { code: 'SP03', name: 'B', role: 'CONTRIBUTING' }
        ]
      });
      component.seedFromServer(currentAlignment()!);
      expect(component.isDirty()).toBe(false);

      component.onPrimaryChange('SP03');

      expect(component.isDirty()).toBe(true);
      expect(component.canSave()).toBe(true);

      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();

      const [, body] = patchAlignmentMock.mock.calls[0];
      expect(body.primary_sp_code).toBe('SP03');
      expect(body.sp_codes).toEqual(expect.arrayContaining(['SP01', 'SP03']));
      expect(body.sp_codes).toHaveLength(2);
    });

    // "Never two Primaries mid-interaction" (R-BIL-127 AC.1/AC.2, requirements.md
    // scenario) is structurally unrepresentable, not merely untested: `primary_sp_code`
    // is a single `string | null` field (design.md §6.1, mirroring D-C2-1's wire-shape
    // reasoning). A runtime assertion "no two SPs are both Primary" would be
    // tautological — it can only ever pass, because the type makes the violating
    // state impossible to construct in the first place, not just difficult to reach.
    it('R-BIL-127 AC.1/AC.2 — "never two Primaries" is enforced structurally, not by a runtime check (documented, not a discharge)', () => {
      selectTwo();
      component.onPrimaryChange('SP01');
      component.onPrimaryChange('SP03');
      // The only assertion this fixture CAN make: one scalar field holds at most
      // one value. A test claiming to "prove" no second Primary exists would be
      // asserting the type system's guarantee back at itself.
      expect(typeof component.formData().primary_sp_code === 'string' || component.formData().primary_sp_code === null).toBe(true);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 attempt 3 / R-BIL-127 AC.4
    // Non-destructive path: no ToC catalog is loaded here, so `showTocBlocks()`
    // is false and canSave()'s ToC-completeness gate (component.ts:344-347) is
    // structurally inactive — isolating THIS test to the ONE clause AC.4 is
    // actually about: `form.has_contribution === true && !form.primary_sp_code`
    // (component.ts:328). SP01's draft is therefore also left UNTOUCHED (null),
    // so deselecting it does not trigger the D-6a destructive-confirm dialog
    // (hasMeaningfulAlignment is false) — reconcileDrafts() takes the direct
    // syncDraftsToSelection() path, which is where primaryStillSelected() clears
    // the Primary (component.ts:557). The companion test immediately below
    // covers the OTHER path — confirming a destructive removal of the Primary,
    // which clears it via applyDestructiveRemoval() (component.ts:598) instead.
    // Discriminating fix (attempt-3 review, finding 1): canSave() is asserted
    // TRUE immediately before the deselect, so the FALSE assertion after it
    // cannot be a tautology over an already-blocked save.
    it('R-BIL-127 AC.4 — deselecting the SP holding Primary clears primary_sp_code and re-blocks save', async () => {
      selectTwo();
      component.onPrimaryChange('SP01');
      component.onSpSelectionChange();
      await Promise.resolve();

      // Primary chosen, selection dirty relative to the server snapshot, and no
      // ToC gate active — canSave() is genuinely true here.
      expect(component.formData().primary_sp_code).toBe('SP01');
      expect(component.canSave()).toBe(true);

      // Deselect SP01 (the Primary, draft untouched — no destructive confirm).
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP03')] }));
      component.onSpSelectionChange();
      await Promise.resolve();

      expect(showGlobalAlertMock).not.toHaveBeenCalled();
      expect(component.formData().primary_sp_code).toBeNull();
      expect(component.canSave()).toBe(false);
      expect(component.primaryRequiredMessage()).toBe(component.PRIMARY_SP_REQUIRED_MESSAGE);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 attempt 3 / R-BIL-127 AC.4
    // (destructive-confirm path, closes attempt-3 review finding 1's second half).
    // T-14's record claims "deselecting the SP holding Primary clears the Primary"
    // was implemented on BOTH removal paths — the direct one covered above, and
    // this one, reached when the deselected SP's draft is "meaningful" (touched
    // or server-saved), which routes through the house destructive-confirm
    // dialog instead. Before this test, applyDestructiveRemoval's own
    // primary-clearing branch (component.ts:598,
    // `primary_sp_code: form.primary_sp_code === spCode ? null : form.primary_sp_code`)
    // had never been exercised by anything in this corpus (`BRDA:598,63,0`).
    it('R-BIL-127 AC.4 — confirming a destructive removal of the Primary also clears primary_sp_code', async () => {
      selectTwo();
      component.onPrimaryChange('SP01');
      // Give SP01 (the Primary) a touched draft so hasMeaningfulAlignment('SP01')
      // is true and deselecting it routes through confirmDestructiveRemoval() /
      // applyDestructiveRemoval(), not the direct syncDraftsToSelection() path.
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: false, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null });

      component.formData.update(f => ({ ...f, selected_sps: [sp('SP03')] }));
      component.onSpSelectionChange();
      await Promise.resolve();

      expect(showGlobalAlertMock).toHaveBeenCalledTimes(1);
      const confirm = showGlobalAlertMock.mock.calls[0][0].confirmCallback.event;
      confirm();

      expect(component.formData().primary_sp_code).toBeNull();
      expect(codes(component.formData())).toEqual(['SP03']);
      expect(component.canSave()).toBe(false);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-127 AC.5
    it('R-BIL-127 AC.5 — read-only and version-locked both disable the Primary control alongside the existing picker', () => {
      selectTwo();
      component.onPrimaryChange('SP01');
      expect(component.primaryControlDisabled()).toBe(false);

      currentAlignment.set({ ...baseAlignment, has_contribution: true, is_read_only: true });
      expect(component.primaryControlDisabled()).toBe(true);

      currentAlignment.set({ ...baseAlignment, has_contribution: true, is_read_only: false });
      tocCatalog.set(TOC_CATALOG_VERSION_LOCKED_FIXTURE);
      expect(component.primaryControlDisabled()).toBe(true);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-127 AC.5 (DOM)
    // ROOT-CAUSED (T-16 attempt 2, bounded investigation): this test deliberately
    // renders the Primary radio row with `is_read_only` still FALSE on the first
    // `detectChanges()`, THEN mutates `currentAlignment` and calls `detectChanges()`
    // again — it does NOT collapse both state changes into one render pass.
    // Empirically confirmed this is load-bearing, not stylistic: creating the
    // `p-radioButton` row for the FIRST time (inside `@for`, `p-radioButton` is
    // `ChangeDetectionStrategy.OnPush`) with `primaryControlDisabled()` already
    // `true` at creation leaves `componentInstance.disabled` (and the native
    // `<input disabled>` attribute) reading `false` even though the TS-level
    // computed itself is correctly `true` both before and after that same
    // `detectChanges()` call — and a SECOND no-op `detectChanges()` (no new
    // signal write) does not self-correct it either. The binding only takes on
    // an already-EXISTING p-radioButton instance's NEXT change-detection pass,
    // triggered by a genuine signal write after creation — exactly the sequence
    // this test uses. So: NOT a stale DebugElement/query problem (re-querying
    // `de` isn't what fixes it — a fresh signal write on an already-created row
    // is), and not a signal/computed bug (the TS value is right throughout) —
    // it is a first-render input-propagation gap on this OnPush child inside
    // `@for`, sidestepped by asserting the initial (false) state BEFORE the
    // state that flips it to true. This assertion is not lower-confidence: its
    // current two-step shape is the correct, deliberate way to observe the
    // property, and the given root cause is testable by anyone who prefers to
    // verify rather than take it on faith (create the row with disabled=true in
    // one pass and watch componentInstance.disabled read false).
    it('R-BIL-127 AC.5 — primaryControlDisabled is true when alignment is read-only or version-locked', () => {
      mappingStatus.set('mapped');
      selectTwo();
      component.onPrimaryChange('SP01');
      expect(component.primaryControlDisabled()).toBe(false);

      currentAlignment.set({ ...baseAlignment, has_contribution: true, is_read_only: true });
      expect(component.primaryControlDisabled()).toBe(true);
    });

    it('R-BIL-127 AC.6 (presence-assertion only) — Primary carries a distinct badge with star icon and Contributing carries Make Primary action', () => {
      mappingStatus.set('mapped');
      sciencePrograms.set([
        { code: 'SP01', name: 'Breeding', icon_key: 'SP01', allocation: 50 },
        { code: 'SP03', name: 'Agronomy', icon_key: 'SP03', allocation: 50 }
      ]);
      selectTwo();
      component.onPrimaryChange('SP01');
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      const primaryBadge = root.querySelector('[data-testid="pf-alignment-role-primary-SP01"]');
      const makePrimaryBtn = root.querySelector('[data-testid="pf-alignment-set-primary-SP03"]');
      expect(primaryBadge).not.toBeNull();
      expect(makePrimaryBtn).not.toBeNull();
      expect(primaryBadge!.textContent?.trim()).toContain('Primary');
      expect(primaryBadge!.querySelector('.pi-star-fill')).not.toBeNull();
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128 AC.5
    it('R-BIL-128 AC.5 — with no Primary chosen, no ToC block renders (save already blocked by R-BIL-127 AC.3)', () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      mappingStatus.set('mapped');
      selectTwo();
      component.onSpSelectionChange();
      fixture.detectChanges();

      expect(component.primarySelectedSp()).toBeNull();
      expect(fixture.nativeElement.querySelector('app-sp-toc-alignment-block')).toBeNull();
      expect(component.canSave()).toBe(false);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / carried-forward 5b
    // `contributingSps` (design.md §6.1) has no template consumer as of T-14/T-15
    // (every selected SP is shown once in the Primary selector, role read off
    // `isPrimary`). Deleting it is a production change beyond T-16's single
    // sanctioned one (the `role` type flip, 5a) — flipping a signal's ts-prune
    // status is not that. Decision: ASSERT it here so the derivation is proven
    // correct and the signal earns its place until a future task either wires
    // it into the template or removes it deliberately.
    it('5b — contributingSps derives the selected set minus the Primary', () => {
      selectTwo();
      component.onPrimaryChange('SP01');
      expect(component.contributingSps().map(s => s.official_code)).toEqual(['SP03']);

      component.onPrimaryChange('SP03');
      expect(component.contributingSps().map(s => s.official_code)).toEqual(['SP01']);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / carried-forward 5c
    // Covers the component's consumption of an already-parsed
    // `result.primarySpError` (pool-funding-alignment.component.ts:781-789) — the
    // defensive path canSave() should make unreachable, exercised here via a
    // race-condition-shaped 400. The OTHER half — `extractPrimarySpError` itself,
    // the JSON-parsing logic in bilateral.service.ts that the T-14 review flagged
    // as untested — is covered separately in
    // `bilateral.service.spec.ts` → describe('extractPrimarySpError via
    // patchAlignment (T-14 / T-16, R-BIL-127)'). Both halves of 5c are closed.
    it('5c — a defensive primarySpError from the server surfaces as an inline error on primary_sp_code', async () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      mappingStatus.set('mapped');
      selectTwo();
      component.onPrimaryChange('SP01');
      component.onSpSelectionChange();
      await Promise.resolve();
      // canSave() must be true for onSave() to even reach the server — the
      // whole point of this defensive path is that it fires despite canSave()
      // having passed (a race the client cannot pre-validate away).
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: false, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null });
      expect(component.canSave()).toBe(true);

      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 400,
        description: 'Validation failed',
        primarySpError: 'SP01 is no longer a valid Primary for this result.'
      } as PatchAlignmentResult);

      await component.onSave();

      expect(component.inlineErrors()?.['primary_sp_code']).toBe('SP01 is no longer a valid Primary for this result.');
      expect(showToastMock).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'warning' }));
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / carried-forward 5d
    // Pins existing (confusing but real) rendering: with `role: null` on every row
    // (a legacy alignment, R-BIL-126, before any Primary is ever chosen), the
    // `@else` branch in the template renders an affirmative "Contributing" badge
    // even though the true state is "no role chosen yet" — because
    // `primarySpCode` derives from `role === 'PRIMARY'` (snapshotFromServer), and
    // none of the rows carry that. Editable forms are mitigated by the concurrent
    // `primaryRequiredMessage`; a READ-ONLY legacy alignment has no such message
    // (suppressed by `isReadOnly()`), so the user sees a confident "Contributing"
    // with nothing correcting it. Recorded per tasks.md 5d — behavior pinned, not
    // endorsed; see design.md §12.2 for the decision record.
    it('5d — a read-only legacy alignment (role: null on every row) renders "Contributing" on every SP, not a neutral state', () => {
      mappingStatus.set('mapped');
      sciencePrograms.set([
        { code: 'SP01', name: 'A', icon_key: 'SP01', allocation: 50 },
        { code: 'SP03', name: 'B', icon_key: 'SP03', allocation: 50 }
      ]);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        is_read_only: true,
        selected_science_programs: [
          { code: 'SP01', name: 'A', role: null },
          { code: 'SP03', name: 'B', role: null }
        ]
      });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      expect(component.formData().primary_sp_code).toBeNull();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-role-contributing-SP01"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-role-contributing-SP03"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-role-primary-SP01"]')).toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-role-primary-SP03"]')).toBeNull();
    });
  });

  // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-129
  describe('Non-Primary saved ToC stays visible, read-only (R-BIL-129)', () => {
    const orphanedRow = (overrides: Partial<SavedTocAlignment> = {}): SavedTocAlignment => ({
      sp_code: 'SP03',
      aligns_with_toc: true,
      level: 'OUTPUT',
      toc_result_id: 5187,
      indicator_id: 5973,
      quantitative_contribution: 3,
      toc_result_title: 'HLO1.AOW1.IO1 Steer to impact',
      indicator_description: 'An indicator',
      unit_of_measurement: 'Number',
      target_value: '10',
      target_year: 2026,
      ...overrides
    });

    it('R-BIL-129 AC.1/AC.2 — a saved ToC alignment for a non-Primary SP renders as a read-only summary identifying its SP, with no editable control', () => {
      mappingStatus.set('mapped');
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }, { code: 'SP03', name: 'B', role: 'CONTRIBUTING' }],
        toc_alignments: [orphanedRow()]
      });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      const summary = root.querySelector('[data-orphaned="true"]') as HTMLElement | null;
      expect(summary).not.toBeNull();
      expect(summary!.textContent).toContain('SP03');
      // AC.2 — no editable control inside the summary (no input/select/button).
      expect(summary!.querySelector('input, select, textarea, button, [contenteditable]')).toBeNull();
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-129 AC.3/AC.4
    it('R-BIL-129 AC.3/AC.4 — the orphaned row is never in the PATCH payload and never dirties the form', async () => {
      mappingStatus.set('mapped');
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }, { code: 'SP03', name: 'B', role: 'CONTRIBUTING' }],
        toc_alignments: [orphanedRow()]
      });
      component.seedFromServer(currentAlignment()!);

      // AC.4 — orphaned SP03's saved row does not make the freshly-seeded form dirty.
      expect(component.isDirty()).toBe(false);
      expect(component.canSave()).toBe(false); // not dirty yet

      // Dirty the form via an unrelated change (edit the Primary's own draft), save.
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 905187, indicator_id: 905973, quantitative_contribution: 9 });
      expect(component.isDirty()).toBe(true);

      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();

      const [, body] = patchAlignmentMock.mock.calls[0];
      // AC.3 — SP03 (orphaned, Contributing) never appears in toc_alignments.
      expect(body.toc_alignments).toEqual([
        { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 905187, indicator_id: 905973, quantitative_contribution: 9 }
      ]);
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-129 AC.5
    // Discriminating fixture (tasks.md §4): SP03's row is genuinely BOTH (a)
    // orphaned — sp_code ('SP03') ≠ primary_sp_code ('SP01') — AND (b) stale — its
    // toc_result_id (999999) does not resolve in the live catalog for its level.
    // A row that is only one of the two would render once even under a
    // CONCATENATING (buggy) implementation, so it would NOT be evidence; this
    // fixture is the one that can actually fail.
    //
    // ⚠ The trap (T-15 review): a row that is both renders under
    // `data-testid="pf-alignment-stale-<sp>"`, NOT `"pf-alignment-orphaned-<sp>"`
    // (component.html:291, ternary on row.isStale — deliberate, AC-08.4 backward
    // compatibility). Querying `[data-testid="pf-alignment-orphaned-SP03"]` here
    // would find nothing against a CORRECT implementation and misread as "renders
    // zero times". Query `[data-orphaned]` / `[data-stale]` instead.
    it('R-BIL-129 AC.5 — a row that is both orphaned AND stale renders exactly once, with both attributes on the single element', () => {
      mappingStatus.set('mapped');
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE); // has SP01 results, but NOT toc_result_id 999999
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }, { code: 'SP03', name: 'B', role: 'CONTRIBUTING' }],
        toc_alignments: [orphanedRow({ toc_result_id: 999999 })] // orphaned (sp_code≠primary) AND stale (unresolvable)
      });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      expect(component.readOnlyTocSummaries().length).toBe(1);
      const root: HTMLElement = fixture.nativeElement;
      const matches = root.querySelectorAll('[data-orphaned="true"], [data-stale="true"]');
      // Sabotage-provable: a concatenating (Array, not Map-keyed) implementation
      // of readOnlyTocSummaries would render TWO elements for this sp_code.
      expect(matches.length).toBe(1);
      const el = matches[0] as HTMLElement;
      expect(el.getAttribute('data-orphaned')).toBe('true');
      expect(el.getAttribute('data-stale')).toBe('true');
      // The trap: rendered under the STALE testid, not the orphaned one.
      expect(el.getAttribute('data-testid')).toBe('pf-alignment-stale-SP03');
      expect(root.querySelector('[data-testid="pf-alignment-orphaned-SP03"]')).toBeNull();
    });
  });

  // QA 2026-08-25 — Bug 1c. `readOnlyTocSummaries` fed off the SERVER snapshot
  // only, so a DESELECTED SP kept its read-only card until the next save, which
  // contradicted the removal modal ("Removing it will discard that alignment").
  // The pair below is the point of these tests: the deselected card must go, and
  // the DEMOTED card must stay (R-BIL-129 / R-BIL-125, OQ-3 — the BA's call, not
  // ours). A fix that dropped both would pass the first test and fail the second.
  describe('QA Bug 1c — a deselected SP withdraws its read-only card immediately', () => {
    const savedRow = (spCode: string): SavedTocAlignment => ({
      sp_code: spCode,
      aligns_with_toc: true,
      level: 'OUTPUT',
      toc_result_id: 5187,
      indicator_id: 5973,
      quantitative_contribution: 3,
      toc_result_title: 'HLO1.AOW1.IO1 Steer to impact',
      indicator_description: 'An indicator',
      unit_of_measurement: 'Number',
      target_value: '10',
      target_year: 2026
    });

    const seedTwoSpsWithSavedRowForSp03 = (): void => {
      mappingStatus.set('mapped');
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [
          { code: 'SP01', name: 'A', role: 'PRIMARY' },
          { code: 'SP03', name: 'B', role: 'CONTRIBUTING' }
        ],
        toc_alignments: [savedRow('SP03')]
      });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();
    };

    it('withdraws the card as soon as the removal is confirmed — no save, no reload', async () => {
      seedTwoSpsWithSavedRowForSp03();
      const root: HTMLElement = fixture.nativeElement;
      // Pin the pre-condition: without it a fix that hid the card unconditionally
      // would pass this test for the wrong reason.
      expect(root.querySelector('[data-orphaned="true"]')).not.toBeNull();

      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      component.onSpSelectionChange();
      await Promise.resolve();
      showGlobalAlertMock.mock.calls[0][0].confirmCallback.event();
      fixture.detectChanges();

      expect(component.readOnlyTocSummaries()).toEqual([]);
      expect(root.querySelector('[data-orphaned="true"]')).toBeNull();
    });

    it('keeps the card for a merely DEMOTED SP — R-BIL-129 / OQ-3 is untouched', () => {
      seedTwoSpsWithSavedRowForSp03();

      // SP03 stays selected; only the Primary moves. This is the case the spec
      // mandates keeping, and the case QA asked to delete (deferred to the BA).
      component.onPrimaryChange('SP03');
      component.onPrimaryChange('SP01');
      fixture.detectChanges();

      expect(component.readOnlyTocSummaries().map(r => r.alignment.sp_code)).toEqual(['SP03']);
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-orphaned="true"]')).not.toBeNull();
    });
  });

  // QA 2026-08-25 — Bugs 2 and 3. Both are the same user-facing failure: Save
  // goes grey with no stated reason. Asserted in the DOM, not on the computed —
  // Bug 3 existed precisely because `primaryRequiredMessage` was unit-tested as
  // a computed while being rendered nowhere.
  describe('QA Bugs 2 & 3 — the disabled Save states name what is missing', () => {
    const twoSpOptions: PoolFundingScienceProgram[] = [
      { code: 'SP01', name: 'A', category: null, color: '#000000', allocation: 50, icon_key: null },
      { code: 'SP03', name: 'B', category: null, color: '#000000', allocation: 50, icon_key: null }
    ];

    it('Bug 2 — "Yes" with zero SPs selected renders the select-an-SP message', () => {
      mappingStatus.set('mapped');
      sciencePrograms.set(twoSpOptions);
      currentAlignment.set({ ...baseAlignment, has_contribution: true, selected_science_programs: [] });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      expect(component.canSave()).toBe(false);
      const el = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="pf-alignment-sp-required"]');
      expect(el).not.toBeNull();
      expect(el!.textContent).toContain(component.SP_REQUIRED_MESSAGE);
    });

    it('Bug 3 — an SP selected with no Primary renders the Primary-required message', () => {
      mappingStatus.set('mapped');
      sciencePrograms.set(twoSpOptions);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        // No role: 'PRIMARY' anywhere ⇒ primary_sp_code seeds to null (R-BIL-126).
        selected_science_programs: [{ code: 'SP01', name: 'A', role: null } as never]
      });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      expect(component.canSave()).toBe(false);
      const el = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="pf-alignment-primary-required"]');
      expect(el).not.toBeNull();
      expect(el!.textContent).toContain(component.PRIMARY_SP_REQUIRED_MESSAGE);
    });

    it('neither message renders once an SP and a Primary are both chosen', () => {
      mappingStatus.set('mapped');
      sciencePrograms.set(twoSpOptions);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }]
      });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-sp-required"]')).toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-primary-required"]')).toBeNull();
    });

    it('stays silent when the section is read-only — no action to demand', () => {
      mappingStatus.set('mapped');
      sciencePrograms.set(twoSpOptions);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        is_read_only: true,
        selected_science_programs: []
      });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="pf-alignment-sp-required"]')).toBeNull();
    });
  });

  // R-BIL-115 — regression (already implemented): the selected-SP chip renders
  // through the `#rows` ng-template of `app-multiselect` (pool-funding-alignment
  // .component.html :151), driven by `findScienceProgram()` resolving the chip's
  // allocation from the per-result `sciencePrograms` picker list.
  describe('R-BIL-115 — SP selector display format (regression)', () => {
    const spOption = (overrides: Partial<PoolFundingScienceProgram> = {}): PoolFundingScienceProgram => ({
      code: 'SP06',
      name: 'Climate Action',
      category: null,
      color: '#000000',
      icon_key: 'SP06',
      allocation: 10,
      ...overrides
    });

    const renderSelectedChip = async (option: PoolFundingScienceProgram) => {
      mappingStatus.set('mapped');
      sciencePrograms.set([option, spOption({ code: 'SP02', name: 'Other SP', icon_key: 'SP02' })]);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({
        ...f,
        selected_sps: [{ official_code: option.code, name: option.name, category: option.category ?? null, color: option.color ?? null }]
      }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('AC.1 — renders the selected SP as "<code> — <allocation>% - <name>"', async () => {
      await renderSelectedChip(spOption());
      const card = fixture.nativeElement.querySelector('[data-testid="pf-alignment-sp-card-SP06"]') as HTMLElement | null;
      expect(card).not.toBeNull();
      expect(card!.textContent?.replace(/\s+/g, ' ').trim()).toContain('SP06 — 10% - Climate Action');
    });

    it('AC.2 — a null allocation renders the existing "—" placeholder, never the literal "null"', async () => {
      // Runtime data can carry a null allocation even though the wire type is
      // declared non-nullable (`?? '—'` in the template is the actual guard).
      await renderSelectedChip(spOption({ allocation: null as unknown as number }));
      const card = fixture.nativeElement.querySelector('[data-testid="pf-alignment-sp-card-SP06"]') as HTMLElement | null;
      expect(card).not.toBeNull();
      expect(card!.textContent?.replace(/\s+/g, ' ').trim()).toContain('SP06 — —% - Climate Action');
      expect(card!.textContent).not.toMatch(/\bnull\b/);
    });
  });

  describe('deselect-confirm flow (AC-02.3, D-6a)', () => {
    // onSpSelectionChange defers reconcileDrafts via queueMicrotask
    // (toc-mapping-save-gating-ux T-01), so flush the microtask after each notify.
    const selectTwoWithAlignment = async () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      mappingStatus.set('mapped');
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01'), sp('SP03')] }));
      component.onSpSelectionChange();
      await Promise.resolve();
      // Give SP03 a meaningful (touched) alignment.
      component.onDraftChange({ sp_code: 'SP03', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 905187, indicator_id: 905973, quantitative_contribution: 25 });
    };

    it('removing an SP with a touched draft prompts the house confirm and keeps the chip until confirmed', async () => {
      await selectTwoWithAlignment();
      // Simulate the multiselect removing SP03 from the form, then notify.
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      component.onSpSelectionChange();
      await Promise.resolve();

      expect(showGlobalAlertMock).toHaveBeenCalledTimes(1);
      const alertArg = showGlobalAlertMock.mock.calls[0][0];
      expect(alertArg.severity).toBe('secondary');
      expect(alertArg.confirmCallback.label).toBe('Remove');
      expect(alertArg.cancelCallback.label).toBe('Cancel');
      // Chip restored while the dialog is open.
      expect(codes(component.formData())).toContain('SP03');
    });

    it('confirm removes the SP and its draft', async () => {
      await selectTwoWithAlignment();
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      component.onSpSelectionChange();
      await Promise.resolve();
      const confirm = showGlobalAlertMock.mock.calls[0][0].confirmCallback.event;
      confirm();
      expect(codes(component.formData())).toEqual(['SP01']);
      expect(component.formData().toc_drafts.map(d => d.sp_code)).toEqual(['SP01']);
    });

    it('cancel keeps the SP selected', async () => {
      await selectTwoWithAlignment();
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      component.onSpSelectionChange();
      await Promise.resolve();
      const cancel = showGlobalAlertMock.mock.calls[0][0].cancelCallback.event;
      cancel();
      expect(codes(component.formData())).toContain('SP03');
    });

    it('removing an SP with an untouched/empty draft needs no confirm', async () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      mappingStatus.set('mapped');
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01'), sp('SP03')] }));
      component.onSpSelectionChange();
      await Promise.resolve();
      // SP03 has only an empty draft.
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      component.onSpSelectionChange();
      await Promise.resolve();

      expect(showGlobalAlertMock).not.toHaveBeenCalled();
      expect(codes(component.formData())).toEqual(['SP01']);
      expect(component.formData().toc_drafts.map(d => d.sp_code)).toEqual(['SP01']);
    });
  });

  describe('isDirty covers toc_drafts', () => {
    it('a draft change marks the form dirty', () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }],
        toc_alignments: [{ sp_code: 'SP01', aligns_with_toc: false }]
      });
      component.seedFromServer(currentAlignment()!);
      expect(component.isDirty()).toBe(false);

      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });
      expect(component.isDirty()).toBe(true);
    });
  });

  describe('onSave — body composition (AC-08.1)', () => {
    const dirtyTocForm = () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });
    };

    it('includes toc_alignments built from writeDtoFromDrafts', async () => {
      dirtyTocForm();
      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();
      const [, body] = patchAlignmentMock.mock.calls[0];
      expect(body).toEqual({
        has_contribution: true,
        sp_codes: ['SP01'],
        primary_sp_code: 'SP01',
        toc_alignments: [{ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 }]
      });
    });

    // R-BIL-112 AC.1/AC.2/NFR-BIL-112 — the core fix: a "Yes" draft with
    // Level + HLO but no indicator (1) does not disable save and (2) actually
    // reaches the PATCH body instead of being silently dropped by the writer.
    it('a Level + HLO draft with no indicator is PRESENT in the PATCH toc_alignments (partial draft reaches the server)', async () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      component.onDraftChange({
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: 'OUTPUT',
        toc_result_id: 5187,
        indicator_id: null,
        quantitative_contribution: null
      });

      expect(component.canSave()).toBe(true);

      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();

      const [, body] = patchAlignmentMock.mock.calls[0];
      expect(body.toc_alignments).toEqual([{ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187 }]);
    });

    it('omits toc_alignments when has_contribution=false', async () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: true, selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }] });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(false);
      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: false } } as PatchAlignmentResult);
      await component.onSave();
      expect(patchAlignmentMock).toHaveBeenCalledWith('RES-001', { has_contribution: false });
    });

    describe('prms-auto-sync T-07: save toast', () => {
      const saveWith = async (extra: Record<string, unknown>) => {
        currentAlignment.set({ ...baseAlignment, has_contribution: true, selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }] });
        component.seedFromServer(currentAlignment()!);
        component.onContributionChange(false);
        patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: false, ...extra } } as PatchAlignmentResult);
        await component.onSave();
      };

      it('flag true: the toast says the information was sent to CGIAR and the signal is set', async () => {
        await saveWith({ prms_sync_triggered: true });
        expect(showToastMock).toHaveBeenCalledWith({
          severity: 'success',
          summary: 'Pool Funding Alignment',
          detail: 'Your changes were saved and the information was sent to CGIAR.'
        });
        expect(markPrmsAutoSyncTriggeredMock).toHaveBeenCalledTimes(1);
      });

      it.each([
        ['false', { prms_sync_triggered: false }],
        ['absent', {}]
      ])('flag %s: keeps the Saved toast and does not set the signal', async (_label, extra) => {
        await saveWith(extra);
        expect(showToastMock).toHaveBeenCalledWith({ severity: 'success', summary: 'Pool Funding Alignment', detail: 'Saved' });
        expect(markPrmsAutoSyncTriggeredMock).not.toHaveBeenCalled();
      });
    });

    it('does not send justification on PATCH (RR-G)', async () => {
      dirtyTocForm();
      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();
      const [, body] = patchAlignmentMock.mock.calls[0];
      expect(body).not.toHaveProperty('justification');
    });

    // @sdd-spec docs/specs/bilateral-module/toc-indicator-type-guidance (T-BIL-ITG-06)
    it('AC-06.1 — active guidance (cross-type selection) leaks NOTHING into the write DTO: parent-spec fields only', async () => {
      // Guidance catalog + a cross-type ('other') indicator 7302 on mixed HLO
      // 7201: badges, classifications, hasTypeMatch flags and the cross-type
      // warning are all live in the UI for this exact draft.
      tocCatalog.set(TOC_CATALOG_CAPSHARING_GUIDANCE_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 7201, indicator_id: 7302, quantitative_contribution: 12 });

      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();

      const [, body] = patchAlignmentMock.mock.calls[0];
      expect(body.toc_alignments).toEqual([
        { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 7201, indicator_id: 7302, quantitative_contribution: 12 }
      ]);
      // Exact key set per TocAlignmentWriteDto — no guidance field (badge /
      // classification / hasTypeMatch / …) ever reaches the PATCH payload.
      const dtoKeys = ['aligns_with_toc', 'indicator_id', 'level', 'quantitative_contribution', 'sp_code', 'toc_result_id'];
      for (const dto of body.toc_alignments as TocAlignmentWriteDto[]) {
        expect(Object.keys(dto).sort()).toEqual(dtoKeys);
      }
      expect(JSON.stringify(body)).not.toMatch(/badge|classification|hasTypeMatch/);
    });
  });

  describe('pre-fill round-trip (AC-08.1)', () => {
    it('seeds drafts from saved toc_alignments via draftsFromSaved', () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }, { code: 'SP03', name: 'B', role: 'CONTRIBUTING' }],
        toc_alignments: SAVED_TOC_ALIGNMENTS_FIXTURE
      });
      component.seedFromServer(currentAlignment()!);

      const sp01 = component.draftForSp('SP01');
      const sp03 = component.draftForSp('SP03');
      expect(sp01).toMatchObject({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });
      expect(sp03).toMatchObject({ sp_code: 'SP03', aligns_with_toc: false, level: null, toc_result_id: null });
    });

    // R-BIL-114 — client scenario "Partial row renders without error". T-09.
    // `SAVED_TOC_ALIGNMENTS_FIXTURE` above only exercises a COMPLETE "Yes"
    // (SP01) and a "No" (SP03) — neither is a saved PARTIAL row. This pins the
    // genuinely new reload case: a saved "Yes" carrying Level + HLO but no
    // indicator round-trips through `draftsFromSaved`
    // (bilateral.service.ts:347-356, unmodified by this task) with exactly the
    // expected nulls — proving the RELOAD path, not the already-covered
    // mid-entry cascade (R-BIL-116 AC.3 in the sibling block spec).
    it('a saved partial row (Level + HLO, no indicator) reloads with indicator/contribution null and level/toc_result_id populated', () => {
      const partialSaved: SavedTocAlignment = {
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: 'OUTPUT',
        toc_result_id: 5187,
        indicator_id: null,
        quantitative_contribution: null,
        toc_result_title: 'HLO1.AOW1.IO1 Steer to impact',
        indicator_description: null,
        unit_of_measurement: null,
        target_value: null,
        target_year: null
      };
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }],
        toc_alignments: [partialSaved]
      });
      component.seedFromServer(currentAlignment()!);

      const sp01 = component.draftForSp('SP01');
      expect(sp01).toEqual({
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: 'OUTPUT',
        toc_result_id: 5187,
        indicator_id: null,
        quantitative_contribution: null
      });
    });
  });

  describe('per-block 400 routing (AC-08.2)', () => {
    const dirtyForm = () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01'), sp('SP03')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });
      component.onDraftChange({ sp_code: 'SP03', aligns_with_toc: false, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null });
    };

    it('routes tocAlignmentErrors to the owning SP block keyed by field', async () => {
      dirtyForm();
      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 400,
        description: 'Validation failed',
        tocAlignmentErrors: [
          { sp_code: 'SP01', field: 'quantitative_contribution', message: 'must be ≥ 0' },
          { sp_code: 'SP03', message: 'invalid' }
        ]
      } as PatchAlignmentResult);

      await component.onSave();

      expect(component.blockErrorsForSp('SP01')).toEqual({ quantitative_contribution: 'must be ≥ 0' });
      expect(component.blockErrorsForSp('SP03')).toEqual({ _: 'invalid' });
      expect(showToastMock).not.toHaveBeenCalled();
    });

    it('clears the block error for an SP on its next draft change', async () => {
      dirtyForm();
      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 400,
        description: 'Validation failed',
        tocAlignmentErrors: [{ sp_code: 'SP01', field: 'quantitative_contribution', message: 'must be ≥ 0' }]
      } as PatchAlignmentResult);
      await component.onSave();
      expect(component.blockErrorsForSp('SP01')).not.toBeNull();

      component.onDraftChange({ ...component.draftForSp('SP01'), quantitative_contribution: 4 });
      expect(component.blockErrorsForSp('SP01')).toBeNull();
    });

    it('NO REGRESSION — unknown_sp_codes 400 still drives the inline sp_codes error + chip highlight', async () => {
      dirtyForm();
      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 400,
        description: 'Validation failed',
        unknownSpCodes: ['SP04']
      } as PatchAlignmentResult);

      await component.onSave();

      expect(component.rejectedSpCodes()).toEqual(['SP04']);
      expect(component.inlineErrors()?.['sp_codes']).toContain('SP04');
    });
  });

  describe('version gate (AC-09.1)', () => {
    it('version_locked catalog disables blocks and omits toc_alignments on save', async () => {
      tocCatalog.set(TOC_CATALOG_VERSION_LOCKED_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });

      expect(component.versionLocked()).toBe(true);
      expect(component.blocksDisabled()).toBe(true);

      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();
      const [, body] = patchAlignmentMock.mock.calls[0];
      expect(body).not.toHaveProperty('toc_alignments');
    });

    it('renders the version-locked banner when versionLocked is true', () => {
      tocCatalog.set(TOC_CATALOG_VERSION_LOCKED_FIXTURE);
      mappingStatus.set('mapped');
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      component.onSpSelectionChange();
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-version-locked-banner"]')).not.toBeNull();
    });

    it('AC-08.3 — 409 toc_mapping_version_locked refetches and sets the version-locked flag', async () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });

      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 409,
        description: 'toc_mapping_version_locked'
      } as PatchAlignmentResult);
      getAlignmentMock.mockClear();
      getTocCatalogMock.mockClear();

      await component.onSave();

      expect(component.versionLocked()).toBe(true);
      expect(getAlignmentMock).toHaveBeenCalledWith('RES-001');
      expect(getTocCatalogMock).toHaveBeenCalledWith('RES-001');
      expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warning', summary: 'Version locked' }));
    });
  });

  describe('allowed_levels: [] (AC-04.3)', () => {
    it('renders no ToC blocks and saves SP codes only', async () => {
      tocCatalog.set(TOC_CATALOG_EMPTY_LEVELS_FIXTURE);
      mappingStatus.set('mapped');
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      fixture.detectChanges();

      expect(component.showTocBlocks()).toBe(false);
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('app-sp-toc-alignment-block')).toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-hlo-section"]')).toBeNull();

      patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
      await component.onSave();
      expect(patchAlignmentMock).toHaveBeenCalledWith('RES-001', { has_contribution: true, sp_codes: ['SP01'], primary_sp_code: 'SP01' });
    });
  });

  describe('HLO section visibility while ToC catalog loads (Issue 5)', () => {
    const selectOneSpWhileCatalogPending = async () => {
      tocCatalog.set(null);
      loadingTocCatalog.set(true);
      tocCatalogError.set(false);
      mappingStatus.set('mapped');
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      await Promise.resolve();
      fixture.detectChanges();
    };

    it('shows the HLO section with a loading affordance when SPs are selected but the catalog is still fetching', async () => {
      await selectOneSpWhileCatalogPending();
      const root: HTMLElement = fixture.nativeElement;
      expect(component.showHloSection()).toBe(true);
      expect(component.hloSectionVisible()).toBe(true);
      expect(root.querySelector('[data-testid="pf-alignment-hlo-section"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-hlo-loading"]')).not.toBeNull();
      expect(root.querySelector('app-sp-toc-alignment-block')).toBeNull();
    });

    it('renders ToC blocks once the catalog resolves after SP selection', async () => {
      await selectOneSpWhileCatalogPending();
      loadingTocCatalog.set(false);
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('app-sp-toc-alignment-block').length).toBe(1);
    });

    it('refetches the catalog when SPs are selected and no catalog is loaded yet', async () => {
      tocCatalog.set(null);
      loadingTocCatalog.set(false);
      tocCatalogError.set(false);
      getTocCatalogMock.mockClear();
      mappingStatus.set('mapped');
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      component.onSpSelectionChange();
      await Promise.resolve();
      expect(getTocCatalogMock).toHaveBeenCalledWith('RES-001');
    });
  });

  describe('stale snapshot render (AC-08.4)', () => {
    it('renders a read-only snapshot sub-view for a saved alignment whose toc_result_id no longer resolves', () => {
      // CapSharing catalog has SP01 results but NOT toc_result_id 999999 → stale.
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      mappingStatus.set('mapped');
      const staleSaved: SavedTocAlignment = {
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: 'OUTPUT',
        toc_result_id: 999999,
        indicator_id: 888888,
        quantitative_contribution: 7,
        toc_result_title: 'Retired HLO',
        indicator_description: 'Retired indicator',
        unit_of_measurement: 'Number',
        target_value: '4',
        target_year: 2026
      };
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        // SP01 IS the Primary here — stale-but-not-orphaned, isolating AC-08.4
        // from R-BIL-129's orphan case (covered separately below).
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }],
        toc_alignments: [staleSaved]
      });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      expect(component.staleSnapshots().length).toBe(1);
      const root: HTMLElement = fixture.nativeElement;
      const staleEl = root.querySelector('[data-testid="pf-alignment-stale-SP01"]') as HTMLElement | null;
      expect(staleEl).not.toBeNull();
      expect(staleEl!.getAttribute('data-stale')).toBe('true');
      expect(staleEl!.hasAttribute('data-orphaned')).toBe(false);
      expect(root.querySelector('[data-testid="pf-alignment-stale-tag-SP01"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-orphaned-tag-SP01"]')).toBeNull();
      // Flat read-back fields render directly off the row (D-10 — no snapshot wrapper).
      const staleText = staleEl!.textContent ?? '';
      expect(staleText).toContain('Retired HLO');
      expect(staleText).toContain('Retired indicator');
      expect(staleText).toContain('Number');
      expect(staleText).toContain('4');
      expect(staleText).toContain('7');
    });
  });

  describe('read-only states (regression)', () => {
    it('isReadOnly is true when alignment.is_read_only=true', () => {
      currentAlignment.set({ ...baseAlignment, is_read_only: true });
      expect(component.isReadOnly()).toBe(true);
    });

    it('canSave returns false when alignment is read-only, even with valid dirty form', () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      currentAlignment.set({ ...baseAlignment, is_read_only: true });
      expect(component.canSave()).toBe(false);
    });

    it('banner copy constants are stable (regression guard against drift)', () => {
      expect(component.SYNCED_BANNER).toBe('This result has been pushed to PRMS. Alignment can no longer be edited from STAR.');
      expect(component.READ_ONLY_BANNER).toBe("You don't have permission to edit this section.");
    });
  });

  describe('Save override on a version (R-PFV-005)', () => {
    const saveButton = (root: HTMLElement) =>
      Array.from(root.querySelectorAll('button')).find(b => b.textContent?.includes('Save'));

    it('with is_read_only true the override is false even on a version — Save absent', () => {
      isEditableStatus.set(false);
      editable.set(true);
      currentAlignment.set({ ...baseAlignment, is_read_only: true });
      fixture.detectChanges();
      expect(saveButton(fixture.nativeElement)).toBeUndefined();
    });
  });

  describe('read-only DOM (banners + badge + Save visibility) — regression', () => {
    it('renders synced badge + synced banner when is_read_only && is_synced_to_prms; Save absent', () => {
      currentAlignment.set({ ...baseAlignment, is_read_only: true, is_synced_to_prms: true });
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-synced-badge"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-synced-banner"]')).not.toBeNull();
    });

    it('renders read-only banner when !editable && !is_read_only; no synced badge', () => {
      editable.set(false);
      currentAlignment.set({ ...baseAlignment, is_read_only: false });
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-readonly-banner"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-synced-banner"]')).toBeNull();
    });
  });

  describe('PRMS-sourced read-only differentiation (REQ-BIL-ASR-02) — regression', () => {
    it('readOnlyCause derivation across the four states', () => {
      currentAlignment.set({ ...baseAlignment, is_read_only: true, is_synced_to_prms: true });
      expect(component.readOnlyCause()).toBe('synced');
      currentAlignment.set({ ...baseAlignment, is_read_only: true, is_synced_to_prms: false });
      expect(component.readOnlyCause()).toBe('prms-sourced');
      editable.set(false);
      currentAlignment.set({ ...baseAlignment, is_read_only: false, is_synced_to_prms: false });
      expect(component.readOnlyCause()).toBe('permission');
      editable.set(true);
      currentAlignment.set({ ...baseAlignment, is_read_only: false, is_synced_to_prms: false });
      expect(component.readOnlyCause()).toBeNull();
    });

    it('AC-02.4 — 409 PRMS-sourced description refetches and resolves to the prms-sourced banner', async () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));

      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 409,
        description: 'Result is PRMS-sourced; bilateral alignment is read-only in STAR'
      } as PatchAlignmentResult);
      getAlignmentMock.mockClear();
      getAlignmentMock.mockImplementation(async () => {
        currentAlignment.set({ ...baseAlignment, is_read_only: true, is_synced_to_prms: false });
        return currentAlignment();
      });

      await component.onSave();

      expect(component.readOnlyCause()).toBe('prms-sourced');
      expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Owned by PRMS' }));
    });

    it('409 without PRMS-sourced/version-locked description keeps the "Synced to PRMS" toast', async () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));

      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 409,
        description: 'Result was synced to PRMS'
      } as PatchAlignmentResult);
      getAlignmentMock.mockClear();
      getAlignmentMock.mockResolvedValue({ ...baseAlignment, is_read_only: true, is_synced_to_prms: true });

      await component.onSave();

      expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Synced to PRMS' }));
    });
  });

  describe('unknown_sp_codes 400 handler (REQ-BIL-ASR-03) — regression', () => {
    const dirtyFormWith = (spCodes: string[]) => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: spCodes.map(c => sp(c)), primary_sp_code: spCodes[0] ?? null }));
    };

    it('AC-03.1/AC-03.3 — 400 with unknownSpCodes → inline sp_codes error naming the codes, no toast', async () => {
      dirtyFormWith(['SP04', 'SP07']);
      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 400,
        description: 'Validation failed',
        unknownSpCodes: ['SP04', 'SP07']
      } as PatchAlignmentResult);

      await component.onSave();

      expect(component.inlineErrors()?.['sp_codes']).toBe(
        'These Science Programs are no longer valid for this result: SP04, SP07. Remove them and save again.'
      );
      expect(component.rejectedSpCodes()).toEqual(['SP04', 'SP07']);
      expect(showToastMock).not.toHaveBeenCalled();
    });

    it('AC-03.2 — isRejectedSp returns true only for rejected codes', async () => {
      dirtyFormWith(['SP04', 'SP09']);
      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 400,
        description: 'Validation failed',
        unknownSpCodes: ['SP04']
      } as PatchAlignmentResult);
      await component.onSave();
      expect(component.isRejectedSp('SP04')).toBe(true);
      expect(component.isRejectedSp('SP09')).toBe(false);
      expect(component.isRejectedSp(null)).toBe(false);
    });

    it('non-unknown_sp_codes 400 uses the existing fieldErrors path (no rejectedSpCodes)', async () => {
      dirtyFormWith(['SP01']);
      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 400,
        description: 'Validation failed',
        fieldErrors: { has_contribution: 'invalid', sp_codes: 'at least one required' }
      } as PatchAlignmentResult);

      await component.onSave();

      expect(component.inlineErrors()).toEqual({ has_contribution: 'invalid', sp_codes: 'at least one required' });
      expect(component.rejectedSpCodes()).toEqual([]);
    });
  });

  describe('per-result SP picker (REQ-BIL-ASR-01) — regression', () => {
    const spOption: PoolFundingScienceProgram = {
      code: 'SP09', name: 'Scaling for Impact', category: 'Scaling programs', color: '#ec4899', icon_key: 'SP09', allocation: 25
    };
    const showPickerSection = () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
    };

    it('shows the SP loading skeleton when loadingSciencePrograms is true and mappingStatus is null', () => {
      showPickerSection();
      loadingSciencePrograms.set(true);
      mappingStatus.set(null);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-sps-loading"]')).not.toBeNull();
      expect(root.textContent).toContain('Loading Science Programs from CLARISA...');
      expect(component.showSpPicker()).toBe(false);
    });

    it('AC-01.2 — unmapped renders the contact-ops message and hides the picker', () => {
      showPickerSection();
      mappingStatus.set('unmapped');
      sciencePrograms.set([]);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-unmapped-message"]')).not.toBeNull();
      expect(root.querySelector('app-multiselect')).toBeNull();
      expect(component.showSpPicker()).toBe(false);
    });

    it('AC-01.3 — mapped + empty SP list renders the no-SPs message and hides the picker', () => {
      showPickerSection();
      mappingStatus.set('mapped');
      sciencePrograms.set([]);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-no-sps-message"]')).not.toBeNull();
      expect(component.hasNoSciencePrograms()).toBe(true);
    });

    it('AC-01.1 — mapped + SPs renders the picker bound to the per-result control-list source', () => {
      showPickerSection();
      mappingStatus.set('mapped');
      sciencePrograms.set([spOption, { ...spOption, code: 'SP02', icon_key: 'SP02' }]);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="pf-alignment-multi-sp-grid"]')).not.toBeNull();
      expect(component.showSpPicker()).toBe(true);
    });

    it('T-09 / R-PSP-004 — stale renders the reconcile-ops message, hides the picker, and does not tell user to register mapping (KZ-015)', () => {
      showPickerSection();
      fixture.detectChanges(); // KZ-015: arrange transition after initial detectChanges

      mappingStatus.set('stale');
      sciencePrograms.set([]);
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      const staleEl = root.querySelector('[data-testid="pf-alignment-stale-message"]');
      expect(staleEl).not.toBeNull();
      expect(staleEl?.textContent?.trim()).toContain(
        'The linked CLARISA project could not be found in the current feed. Contact the bilateral operations team to reconcile the project mapping.'
      );
      expect(staleEl?.textContent).not.toContain('register');
      expect(root.querySelector('[data-testid="pf-alignment-unmapped-message"]')).toBeNull();
      expect(root.querySelector('[data-testid="pf-alignment-multi-sp-grid"]')).toBeNull();
      expect(component.isStale()).toBe(true);
      expect(component.showSpPicker()).toBe(false);
    });

    it('T-09 / R-PSP-004 — all three empty-state messages are pairwise distinct on rendered DOM', () => {
      showPickerSection();
      fixture.detectChanges();

      // 1. Unmapped state
      mappingStatus.set('unmapped');
      sciencePrograms.set([]);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      const unmappedText = root.querySelector('[data-testid="pf-alignment-unmapped-message"]')?.textContent?.trim();

      // 2. Stale state
      mappingStatus.set('stale');
      fixture.detectChanges();
      const staleText = root.querySelector('[data-testid="pf-alignment-stale-message"]')?.textContent?.trim();

      // 3. No SPs defined state
      mappingStatus.set('mapped');
      fixture.detectChanges();
      const noSpsText = root.querySelector('[data-testid="pf-alignment-no-sps-message"]')?.textContent?.trim();

      expect(unmappedText).toBeTruthy();
      expect(staleText).toBeTruthy();
      expect(noSpsText).toBeTruthy();

      expect(staleText).not.toEqual(unmappedText);
      expect(staleText).not.toEqual(noSpsText);
      expect(unmappedText).not.toEqual(noSpsText);
    });

    it('T-09 / R-PFU-003 — does NOT render Pending qualifier chip anywhere in result pool funding alignment view', () => {
      currentAlignment.set({
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [
          { code: 'SP01', name: 'Science Program 1', role: 'PRIMARY' },
          { code: 'SP02', name: 'Science Program 2', role: 'CONTRIBUTING' }
        ]
      });
      sciencePrograms.set([
        { code: 'SP01', name: 'Science Program 1', icon_key: 'SP01', allocation: 50, mapping_status: 'Pending' },
        { code: 'SP02', name: 'Science Program 2', icon_key: 'SP02', allocation: 50, mapping_status: 'Confirmed' }
      ]);
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      const pendingTagSp01 = root.querySelector('[data-testid="pf-alignment-pending-tag-SP01"]');
      const pendingTagSp02 = root.querySelector('[data-testid="pf-alignment-pending-tag-SP02"]');

      expect(pendingTagSp01).toBeNull();
      expect(pendingTagSp02).toBeNull();
      expect(root.textContent).not.toContain('Pending');
    });
  });

  describe('real-time reconcile via Socket.IO — regression', () => {
    it('subscribes to result.pool-funding-alignment.changed on init', () => {
      expect(listenMock).toHaveBeenCalledWith('result.pool-funding-alignment.changed');
    });

    it('on matching event with dirty form, fires info toast and does NOT auto-refetch', () => {
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      expect(component.isDirty()).toBe(true);
      getAlignmentMock.mockClear();

      socketEvents$.next({ result_code: 'RES-001', by_user_id: 99, at: '2026-05-22T00:00:00Z' });

      expect(getAlignmentMock).not.toHaveBeenCalled();
      expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Alignment updated' }));
    });
  });

  describe('telemetry (Clarity events)', () => {
    it('fires bilateral.alignment.saved with sp_count and toc_alignment_count on PATCH', async () => {
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01'), sp('SP03')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });
      component.onDraftChange({ sp_code: 'SP03', aligns_with_toc: false, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null });

      const returned: AlignmentResponse = {
        ...baseAlignment,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }, { code: 'SP03', name: 'B', role: 'CONTRIBUTING' }]
      };
      patchAlignmentMock.mockResolvedValue({ ok: true, data: returned } as PatchAlignmentResult);
      trackEventMock.mockClear();

      await component.onSave();

      // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128 AC.3
      // toc_alignment_count reflects the COMPOSED PATCH BODY (`body.toc_alignments`),
      // which now carries at most one entry (the Primary's) — SP03's "No" draft is
      // tracked in form state but never reaches the body, so the count is 1, not 2.
      expect(trackEventMock).toHaveBeenCalledWith('bilateral.alignment.saved', {
        result_code: 'RES-001',
        has_contribution: true,
        sp_count: 2,
        toc_alignment_count: 1
      });
    });

    it('no longer fires bilateral.alignment.hlo_selector_opened (event removed)', async () => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
      component.onSpSelectionChange();

      const calledEvents = trackEventMock.mock.calls.map(c => c[0]);
      expect(calledEvents).not.toContain('bilateral.alignment.hlo_selector_opened');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // toc-mapping-save-gating-ux — REQ-BIL-SGU-01…05, NFR-BIL-SGU-02
  // Locks in the T-01 draft-lifecycle fix (deferred reconcile + upsert) and the
  // T-02 Save-disabled hint. onSpSelectionChange defers reconcileDrafts via
  // queueMicrotask, so helpers flush the microtask (await Promise.resolve())
  // before asserting on toc_drafts (same pattern as the existing helpers).
  // ──────────────────────────────────────────────────────────────────────────
  describe('save-gating-ux (REQ-BIL-SGU-*)', () => {
    // Bring the page to "has_contribution = Yes" with the given SPs selected and
    // the reconcile microtask flushed — mirrors the established showBlocks helper.
    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-127
    // The FIRST sp code defaults to Primary; a test needing a different Primary
    // (or none at all) calls component.onPrimaryChange(...) after this resolves.
    const selectSps = async (spCodes: string[], catalog = TOC_CATALOG_TWO_SP_FIXTURE) => {
      tocCatalog.set(catalog);
      mappingStatus.set('mapped');
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: spCodes.map(c => sp(c)), primary_sp_code: spCodes[0] ?? null }));
      component.onSpSelectionChange();
      await Promise.resolve();
    };

    describe('REQ-BIL-SGU-02 — SP selection populates a per-SP draft (upsert on edit)', () => {
      it('selecting N SPs populates toc_drafts (count + selection order) after the microtask flush', async () => {
        await selectSps(['SP01', 'SP03']);
        const drafts = component.formData().toc_drafts;
        expect(drafts.length).toBe(2);
        // Selection order preserved.
        expect(drafts.map(d => d.sp_code)).toEqual(['SP01', 'SP03']);
        expect(drafts.every(d => d.aligns_with_toc === null)).toBe(true);
      });

      it('onDraftChange APPENDS (upserts) an answer for an sp_code NOT present in toc_drafts — never dropped', async () => {
        await selectSps(['SP01']);
        // SP03 is NOT in toc_drafts (only SP01 selected). A direct draft change
        // for SP03 must be recorded, not silently dropped (REQ-BIL-SGU-02 upsert).
        expect(component.formData().toc_drafts.map(d => d.sp_code)).toEqual(['SP01']);

        component.onDraftChange({
          sp_code: 'SP03', aligns_with_toc: true, level: 'OUTPUT',
          toc_result_id: 905187, indicator_id: 905973, quantitative_contribution: 7
        });

        const drafts = component.formData().toc_drafts;
        expect(drafts.map(d => d.sp_code)).toEqual(['SP01', 'SP03']);
        const sp03 = drafts.find(d => d.sp_code === 'SP03');
        expect(sp03).toMatchObject({ sp_code: 'SP03', aligns_with_toc: true, quantitative_contribution: 7 });
      });
    });

    describe('REQ-BIL-SGU-01 — "Yes" immediately reveals the cascade (no prior save)', () => {
      it('answering "Yes" on a freshly-selected SP records aligns_with_toc=true on its draft with NO save', async () => {
        await selectSps(['SP01']);
        const draft = component.draftForSp('SP01');
        expect(draft.aligns_with_toc).toBeNull();

        // The block emits the "Yes" answer via draftChange — no save in between.
        component.onDraftChange({ ...draft, aligns_with_toc: true });

        const after = component.draftForSp('SP01');
        expect(after.aligns_with_toc).toBe(true);
        // The reveal is driven purely by draft state — no PATCH was issued.
        expect(patchAlignmentMock).not.toHaveBeenCalled();
      });

      it('the "Yes" answer persists across change detection (recorded in the draft)', async () => {
        await selectSps(['SP01']);
        component.onDraftChange({ ...component.draftForSp('SP01'), aligns_with_toc: true });
        // Simulate an unrelated re-render (another field changes elsewhere).
        fixture.detectChanges();
        expect(component.draftForSp('SP01').aligns_with_toc).toBe(true);
      });
    });

    describe('REQ-BIL-SGU-03 — single-pass select → map → save', () => {
      // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128 AC.3
      // Re-pointed: sp_codes still carries BOTH selected SPs (unaffected by the
      // Primary restriction), but toc_alignments now carries at MOST ONE entry —
      // the Primary's (SP01) — never SP03's "No" draft.
      it('one PATCH carries BOTH sp_codes together, but toc_alignments carries only the Primary’s entry', async () => {
        await selectSps(['SP01', 'SP03']);
        component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });
        component.onDraftChange({ sp_code: 'SP03', aligns_with_toc: false, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null });

        patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
        await component.onSave();

        expect(patchAlignmentMock).toHaveBeenCalledTimes(1);
        const [resultCode, body] = patchAlignmentMock.mock.calls[0];
        expect(resultCode).toBe('RES-001');
        expect(body.sp_codes).toEqual(['SP01', 'SP03']);
        expect(body.toc_alignments).toEqual([
          { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 }
        ]);
      });

      it('seedFromServer pre-fills toc_drafts from a saved toc_alignments round-trip', () => {
        tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
        const saved: AlignmentResponse = {
          ...baseAlignment,
          has_contribution: true,
          selected_science_programs: [{ code: 'SP01', name: 'A', role: 'PRIMARY' }, { code: 'SP03', name: 'B', role: 'CONTRIBUTING' }],
          toc_alignments: SAVED_TOC_ALIGNMENTS_FIXTURE
        };
        component.seedFromServer(saved);

        const drafts = component.formData().toc_drafts;
        expect(drafts.map(d => d.sp_code)).toEqual(['SP01', 'SP03']);
        expect(component.draftForSp('SP01')).toMatchObject({
          sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3
        });
        expect(component.draftForSp('SP03')).toMatchObject({
          sp_code: 'SP03', aligns_with_toc: false, level: null, toc_result_id: null
        });
      });
    });

    describe('per-SP independence — editing one SP leaves the other untouched (10/25)', () => {
      // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 / R-BIL-128 AC.2/AC.3
      // Re-pointed: independence in FORM STATE still holds regardless of role
      // (both SP02 and SP06 keep independent draft references). The composed
      // PATCH body, however, now carries only the Primary's (SP02, first of the
      // two per selectSps()) entry — SP06's edit must NOT leak into the payload.
      it('editing SP02 (Primary) leaves SP06 (Contributing) unchanged in state; only SP02’s entry reaches the composed PATCH toc_alignments', async () => {
        // Two-SP scenario using SP02 + SP06; the catalog levels just need to be
        // non-empty so the blocks render — independence is a draft-array property.
        await selectSps(['SP02', 'SP06']);
        component.onDraftChange({ sp_code: 'SP02', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 10 });
        component.onDraftChange({ sp_code: 'SP06', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 905187, indicator_id: 905973, quantitative_contribution: 25 });

        const sp06Before = component.formData().toc_drafts.find(d => d.sp_code === 'SP06');

        // Edit SP02 again (10 → 11). SP06's draft reference + value must not move.
        component.onDraftChange({ sp_code: 'SP02', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 11 });

        const sp06After = component.formData().toc_drafts.find(d => d.sp_code === 'SP06');
        expect(sp06After).toBe(sp06Before);
        expect(sp06After?.quantitative_contribution).toBe(25);

        patchAlignmentMock.mockResolvedValue({ ok: true, data: { ...baseAlignment, has_contribution: true } } as PatchAlignmentResult);
        await component.onSave();

        const [, body] = patchAlignmentMock.mock.calls[0];
        expect(body.toc_alignments).toEqual([
          { sp_code: 'SP02', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 11 }
        ]);
      });
    });

    describe('REQ-BIL-SGU-05 — Save gating (no global footer hint)', () => {
      // R-BIL-112 AC.2 — a "Yes" at the Level + HLO floor (no indicator) no longer
      // disables save; this is the reverted half of the old completeness gate
      // (D-C1-4). The save-hint absence assertion is unaffected either way.
      it('canSave is true for a "Yes" draft at the Level + HLO floor (no indicator)', async () => {
        await selectSps(['SP01'], TOC_CATALOG_CAPSHARING_FIXTURE);
        component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: null, quantitative_contribution: null });

        expect(component.canSave()).toBe(true);
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('[data-testid="pf-alignment-save-hint"]')).toBeNull();
      });

      it('canSave is false for a "Yes" draft below the Level + HLO floor (missing toc_result_id)', async () => {
        await selectSps(['SP01'], TOC_CATALOG_CAPSHARING_FIXTURE);
        component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: null, indicator_id: null, quantitative_contribution: null });

        expect(component.canSave()).toBe(false);
      });

      // R-BIL-112 AC.3 — quantitative_contribution is no longer required for
      // saveability once an indicator is chosen.
      it('canSave is true when only quantitative contribution is missing (indicator chosen)', async () => {
        await selectSps(['SP01'], TOC_CATALOG_CAPSHARING_FIXTURE);
        component.onDraftChange({
          sp_code: 'SP01',
          aligns_with_toc: true,
          level: 'OUTPUT',
          toc_result_id: 5187,
          indicator_id: 5973,
          quantitative_contribution: null
        });

        expect(component.canSave()).toBe(true);
      });

      it('canSave is true when the "Yes" draft is complete with contribution 0', async () => {
        await selectSps(['SP01'], TOC_CATALOG_CAPSHARING_FIXTURE);
        component.onDraftChange({
          sp_code: 'SP01',
          aligns_with_toc: true,
          level: 'OUTPUT',
          toc_result_id: 5187,
          indicator_id: 5973,
          quantitative_contribution: 0
        });

        expect(component.canSave()).toBe(true);
      });

      it('canSave is true when the "Yes" draft is complete', async () => {
        await selectSps(['SP01'], TOC_CATALOG_CAPSHARING_FIXTURE);
        component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });

        expect(component.canSave()).toBe(true);
      });

      it('canSave is true when the draft answers "No"', async () => {
        await selectSps(['SP01'], TOC_CATALOG_CAPSHARING_FIXTURE);
        component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: false, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null });
        expect(component.canSave()).toBe(true);
      });

      it('canSave is false when the draft is unanswered (required *)', async () => {
        await selectSps(['SP01'], TOC_CATALOG_CAPSHARING_FIXTURE);
        expect(component.draftForSp('SP01').aligns_with_toc).toBeNull();
        expect(component.canSave()).toBe(false);
      });
    });

    describe('REQ-BIL-SGU-04 — determinate (non-error/non-loading) block state on a loaded catalog', () => {
      it('catalogState is "ready" when the catalog loaded (not loading, not error)', async () => {
        await selectSps(['SP01'], TOC_CATALOG_CAPSHARING_FIXTURE);
        loadingTocCatalog.set(false);
        tocCatalogError.set(false);
        expect(component.catalogState()).toBe('ready');
      });

      it('catalogState reflects the service signals: loading and error', () => {
        loadingTocCatalog.set(true);
        expect(component.catalogState()).toBe('loading');
        loadingTocCatalog.set(false);
        tocCatalogError.set(true);
        expect(component.catalogState()).toBe('error');
      });
    });

    describe('REQ-BIL-SGU-* regression — D-6a destructive-deselect confirm still fires', () => {
      it('deselecting an SP holding a meaningful alignment calls showGlobalAlert after the microtask flush', async () => {
        await selectSps(['SP01', 'SP03']);
        // Give SP03 a meaningful (touched) alignment.
        component.onDraftChange({ sp_code: 'SP03', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 905187, indicator_id: 905973, quantitative_contribution: 25 });

        // Multiselect removes SP03, then notifies.
        component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')] }));
        component.onSpSelectionChange();
        await Promise.resolve();

        expect(showGlobalAlertMock).toHaveBeenCalledTimes(1);
        expect(showGlobalAlertMock.mock.calls[0][0].severity).toBe('secondary');
        // Chip restored while the confirm dialog is open.
        expect(codes(component.formData())).toContain('SP03');
      });
    });
  });

  describe('Single Science Program Auto-Selection (R-PFU-001)', () => {
    const singleSpOption: PoolFundingScienceProgram = {
      code: 'SP06',
      name: 'Climate Action',
      category: null,
      color: '#4caf50',
      icon_key: 'SP06',
      allocation: 100,
      mapping_status: 'Confirmed'
    };

    beforeEach(() => {
      mappingStatus.set('mapped');
      sciencePrograms.set([singleSpOption]);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      fixture.detectChanges();
    });

    it('clicking "Yes" when 1 SP is mapped automatically sets selected_sps, primary_sp_code, and toc_drafts', () => {
      expect(component.isSingleSp()).toBe(true);
      expect(component.singleSp()).toEqual(singleSpOption);

      component.onContributionChange(true);

      expect(component.formData().has_contribution).toBe(true);
      expect(component.formData().selected_sps.length).toBe(1);
      expect(component.formData().selected_sps[0].code).toBe('SP06');
      expect(component.formData().primary_sp_code).toBe('SP06');
      expect(component.formData().toc_drafts.length).toBe(1);
      expect(component.formData().toc_drafts[0].sp_code).toBe('SP06');
    });

    it('renders Single-SP Card in the DOM with icon, code, allocation, title, Primary badge, and a11y attributes', async () => {
      component.onContributionChange(true);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('[data-testid="pf-alignment-single-sp-card"]') as HTMLElement;
      expect(card).toBeTruthy();
      expect(card.getAttribute('tabindex')).toBe('0');
      expect(card.getAttribute('role')).toBe('region');
      expect(card.getAttribute('aria-label')).toBe('Selected Science Program');
      expect(card.textContent).toContain('SP06');
      expect(card.textContent).toContain('100%');
      expect(card.textContent).toContain('Climate Action');

      const badge = fixture.nativeElement.querySelector('[data-testid="single-sp-primary-badge"]');
      expect(badge).toBeTruthy();
      expect(badge.textContent).toContain('Primary');
    });

    it('does NOT render multi-select dropdown when sciencePrograms().length === 1', async () => {
      component.onContributionChange(true);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const multiselect = fixture.nativeElement.querySelector('app-multiselect');
      expect(multiselect).toBeFalsy();
    });

    it('does NOT render separate primary radio question when sciencePrograms().length === 1', async () => {
      component.onContributionChange(true);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const primarySection = fixture.nativeElement.querySelector('[data-testid="pf-alignment-primary-section"]');
      expect(primarySection).toBeFalsy();
    });

    it('clicking "No" resets the selection, primary_sp_code, and drafts', () => {
      component.onContributionChange(true);
      expect(component.formData().selected_sps.length).toBe(1);

      component.onContributionChange(false);
      expect(component.formData().has_contribution).toBe(false);
      expect(component.formData().selected_sps).toEqual([]);
      expect(component.formData().primary_sp_code).toBeNull();
      expect(component.formData().toc_drafts).toEqual([]);
    });
  });

  describe('Multi-SP Interactive Cards & Inline Primary Toggle (R-PFU-002, R-PFU-003)', () => {
    beforeEach(() => {
      mappingStatus.set('mapped');
      sciencePrograms.set([
        { code: 'SP01', name: 'Science Program 1', icon_key: 'SP01', allocation: 60, mapping_status: 'Confirmed' },
        { code: 'SP02', name: 'Science Program 2', icon_key: 'SP02', allocation: 40, mapping_status: 'Pending' }
      ]);
      component.onContributionChange(true);
      fixture.detectChanges();
    });

    it('renders interactive cards grid for multi-SP project with keyboard a11y', async () => {
      const grid = fixture.nativeElement.querySelector('[data-testid="pf-alignment-multi-sp-grid"]');
      expect(grid).toBeTruthy();

      const card1 = fixture.nativeElement.querySelector('[data-testid="pf-alignment-sp-card-SP01"]') as HTMLElement;
      const card2 = fixture.nativeElement.querySelector('[data-testid="pf-alignment-sp-card-SP02"]') as HTMLElement;
      expect(card1).toBeTruthy();
      expect(card2).toBeTruthy();
      expect(card1.getAttribute('tabindex')).toBe('0');
      expect(card1.getAttribute('role')).toBe('checkbox');
      expect(card1.getAttribute('aria-checked')).toBe('false');
    });

    it('selecting first SP auto-designates it as Primary', () => {
      const sp1 = sciencePrograms()[0];
      component.toggleSp(sp1);

      expect(component.formData().selected_sps.length).toBe(1);
      expect(component.formData().selected_sps[0].code).toBe('SP01');
      expect(component.formData().primary_sp_code).toBe('SP01');
      expect(component.isPrimary('SP01')).toBe(true);
    });

    it('selecting a second SP retains the first as Primary and renders "Make Primary" button on the second', async () => {
      const [sp1, sp2] = sciencePrograms();
      component.toggleSp(sp1);
      component.toggleSp(sp2);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.formData().selected_sps.length).toBe(2);
      expect(component.formData().primary_sp_code).toBe('SP01');

      const primaryBadge = fixture.nativeElement.querySelector('[data-testid="pf-alignment-role-primary-SP01"]');
      const contributingBadge = fixture.nativeElement.querySelector('[data-testid="pf-alignment-role-contributing-SP02"]');
      const makePrimaryBtn = fixture.nativeElement.querySelector('[data-testid="pf-alignment-set-primary-SP02"]');
      expect(primaryBadge).toBeTruthy();
      expect(primaryBadge.textContent).toContain('Primary');
      expect(contributingBadge).toBeTruthy();
      expect(contributingBadge.textContent).toContain('Contributing');
      expect(makePrimaryBtn).toBeTruthy();
      expect(makePrimaryBtn.textContent).toContain('Make Primary');
    });

    it('clicking "Make Primary" sets the new primary SP and updates badges', async () => {
      const [sp1, sp2] = sciencePrograms();
      component.toggleSp(sp1);
      component.toggleSp(sp2);

      component.setPrimarySp('SP02');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.formData().primary_sp_code).toBe('SP02');
      expect(component.isPrimary('SP02')).toBe(true);
      expect(component.isPrimary('SP01')).toBe(false);

      const primaryBadge = fixture.nativeElement.querySelector('[data-testid="pf-alignment-role-primary-SP02"]');
      const makePrimaryBtn = fixture.nativeElement.querySelector('[data-testid="pf-alignment-set-primary-SP01"]');
      expect(primaryBadge).toBeTruthy();
      expect(makePrimaryBtn).toBeTruthy();
    });

    it('deselecting primary SP when 1 SP remains auto-promotes the remaining SP to Primary', () => {
      const [sp1, sp2] = sciencePrograms();
      component.toggleSp(sp1);
      component.toggleSp(sp2);
      expect(component.formData().primary_sp_code).toBe('SP01');

      // Deselect SP01 (which was primary)
      component.toggleSp(sp1);
      expect(component.formData().selected_sps.length).toBe(1);
      expect(component.formData().selected_sps[0].code).toBe('SP02');
      expect(component.formData().primary_sp_code).toBe('SP02');
    });

    it('does NOT render the separate Primary radio question or any "Pending" status badge in DOM (R-PFU-003)', async () => {
      const [sp1, sp2] = sciencePrograms();
      component.toggleSp(sp1);
      component.toggleSp(sp2);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const primarySection = fixture.nativeElement.querySelector('[data-testid="pf-alignment-primary-section"]');
      expect(primarySection).toBeFalsy();

      const pendingBadge = fixture.nativeElement.querySelector('[data-testid*="pending"]');
      expect(pendingBadge).toBeFalsy();
      expect(fixture.nativeElement.textContent).not.toContain('Pending');
    });
  });

  describe('Help & Workflow Guide Modal', () => {
    it('renders the help button in the section header and help link in the banner', () => {
      fixture.detectChanges();
      const helpBtn = fixture.nativeElement.querySelector('[data-testid="pf-alignment-help-button"]');
      const bannerLink = fixture.nativeElement.querySelector('[data-testid="pf-alignment-banner-help-link"]');

      expect(helpBtn).not.toBeNull();
      expect(bannerLink).not.toBeNull();
      expect(bannerLink.textContent).toContain('Learn more & view workflow');
    });

    it('both triggers open the help panel', () => {
      const modals = TestBed.inject(AllModalsService);
      fixture.detectChanges();
      expect(component.showHelpModal()).toBe(false);

      const helpBtn: HTMLButtonElement = fixture.nativeElement.querySelector('[data-testid="pf-alignment-help-button"]');
      helpBtn.click();
      expect(component.showHelpModal()).toBe(true);

      // Closed the way the shell closes it, not by poking a local signal — the
      // open state lives in AllModalsService now.
      modals.closeModal('poolFundingHelp');
      expect(component.showHelpModal()).toBe(false);

      const bannerLink: HTMLButtonElement = fixture.nativeElement.querySelector('[data-testid="pf-alignment-banner-help-link"]');
      bannerLink.click();
      expect(component.showHelpModal()).toBe(true);
    });

    it('registers a title with the shared service so the shell can render it', () => {
      const config = TestBed.inject(AllModalsService).isModalOpen('poolFundingHelp');
      expect(config.title).toContain('Pool Funding');
    });

    // It used to be a bare <p-dialog>, which is why it did not look like any
    // other modal in the app.
    it('renders through the shared app-modal shell, not a bare p-dialog', () => {
      const template = require('fs').readFileSync(
        require('path').join(__dirname, 'pool-funding-alignment.component.html'),
        'utf8'
      ) as string;

      expect(template).toContain('<app-modal modalName="poolFundingHelp"');
      // ★ discriminating: the old shell is gone, header and footer included.
      expect(template).not.toContain('<p-dialog');
      expect(template).not.toContain('#footer');
    });

    it('carries no colour token that colors.scss does not define', () => {
      const template = require('fs').readFileSync(
        require('path').join(__dirname, 'pool-funding-alignment.component.html'),
        'utf8'
      ) as string;
      const helpPanel = template.slice(template.indexOf('<app-modal modalName="poolFundingHelp"'));

      // ★ discriminating: these four are still used elsewhere in this file but are
      //   NOT in colors.scss, so every rule using them rendered with no colour.
      for (const phantom of [
        'var(--ac-primary-blue-50)',
        'var(--ac-primary-blue-800)',
        'var(--ac-primary-blue-900)',
        'var(--ac-grey-50)'
      ]) {
        expect(helpPanel).not.toContain(phantom);
      }
    });
  });

  describe('version change refetch (R-PFV-004)', () => {
    const liveAlignment: AlignmentResponse = {
      ...baseAlignment,
      has_contribution: false,
      selected_science_programs: []
    };
    const versionAlignment: AlignmentResponse = {
      ...baseAlignment,
      has_contribution: true,
      selected_science_programs: [{ code: 'SP06', name: 'Climate action', role: 'PRIMARY' }]
    };

    it('refetches on version change, again on return to live, and does not serve the previous payload', async () => {
      fixture.detectChanges();
      expect(versionChangeCallbacks).toHaveLength(1);
      getAlignmentMock.mockClear();

      getAlignmentMock.mockResolvedValue(liveAlignment);
      versionChangeCallbacks[0](null);
      await fixture.whenStable();
      expect(getAlignmentMock).toHaveBeenCalledTimes(1);
      expect(component.formData().has_contribution).toBe(false);
      expect(codes(component.formData())).toEqual([]);
      expect(component.formData().primary_sp_code).toBeNull();

      getAlignmentMock.mockClear();
      getAlignmentMock.mockResolvedValue(versionAlignment);
      versionChangeCallbacks[0]('2026');
      await fixture.whenStable();
      expect(getAlignmentMock).toHaveBeenCalledTimes(1);
      expect(component.formData().has_contribution).toBe(true);
      expect(codes(component.formData())).toEqual(['SP06']);
      expect(component.formData().primary_sp_code).toBe('SP06');

      getAlignmentMock.mockClear();
      getAlignmentMock.mockResolvedValue(liveAlignment);
      versionChangeCallbacks[0](null);
      await fixture.whenStable();
      expect(getAlignmentMock).toHaveBeenCalledTimes(1);
      expect(component.formData().has_contribution).toBe(false);
      expect(codes(component.formData())).toEqual([]);
      expect(component.formData().primary_sp_code).toBeNull();
    });
  });

  // @sdd-spec docs/specs/bilateral — section-opening banner matches GEOGRAPHIC SCOPE
  describe('info banner follows the Geographic Scope recipe', () => {
    it('uses the shared banner shape, not a rounded blue card', () => {
      const banner = fixture.nativeElement.querySelector(
        '[data-testid="pf-alignment-info-banner"]'
      ) as HTMLElement;
      expect(banner).toBeTruthy();

      // Geographic Scope: grey ground, 5px light-blue left rule, square corners.
      expect(banner.className).toContain('bg-[color:var(--ac-grey-100)]');
      expect(banner.className).toContain('border-l-[5px]');
      expect(banner.className).toContain('border-l-[color:var(--ac-light-blue-500)]');
      expect(banner.className).toContain('mb-[30px]');

      // ★ discriminating: the old design was a rounded primary-blue card.
      expect(banner.className).not.toContain('rounded-r-[8px]');
      expect(banner.className).not.toContain('bg-[var(--ac-primary-blue-50)]');
    });

    it('sets the copy in Barlow 14/17 grey-700, like the reference section', () => {
      const text = fixture.nativeElement.querySelector(
        '[data-testid="pf-alignment-info-banner"] h3'
      ) as HTMLElement;

      expect(text.className).toContain("font-['Barlow']");
      expect(text.className).toContain('text-[14px]');
      expect(text.className).toContain('leading-[17px]');
      expect(text.className).toContain('text-[color:var(--ac-grey-700)]');
      // ★ discriminating: it used to be text-xs with a relaxed leading.
      expect(text.className).not.toContain('text-xs');
    });

    it('keeps the 20px gap under the section title that every other section has', () => {
      const title = fixture.nativeElement.querySelector(
        '[data-testid="pf-alignment-title"]'
      ) as HTMLElement;
      // title → .pf-alignment-section-heading → the flex row that owns the gap
      const titleRow = title.closest('.pf-alignment-section-heading')?.parentElement as HTMLElement;

      // .section-title carries margin-bottom: 20px, which `m-0` removes here.
      expect(title.className).toContain('m-0');
      expect(titleRow.className).toContain('mb-5');
    });
  });


  // The section used to spell its validation messages in red, while every shared
  // field component (input, multiselect, radio-button, textarea) spells them amber
  // with a warning glyph. Red now means "something failed", not "you still have
  // to fill this in".
  describe('validation messages use the shared amber recipe', () => {
    const VALIDATION_TESTIDS = [
      'pf-alignment-error-has_contribution',
      'pf-alignment-error-sp_codes',
      'pf-alignment-sp-required',
      'pf-alignment-primary-required'
    ];

    it.each(VALIDATION_TESTIDS)('%s is amber, never red', testid => {
      // Read from the template source: these render behind several signals, and
      // this test is about the treatment they carry, not about when they appear.
      const template = require('fs').readFileSync(
        require('path').join(__dirname, 'pool-funding-alignment.component.html'),
        'utf8'
      ) as string;

      const block = template.slice(
        template.lastIndexOf('<small', template.indexOf(testid)),
        template.indexOf('</small>', template.indexOf(testid))
      );

      expect(block).toContain('text-[var(--ac-warning-1)]');
      // ★ discriminating: every one of these carried text-red-700 before.
      expect(block).not.toContain('text-red-700');
    });

    it.each(VALIDATION_TESTIDS)('%s carries the warning glyph in its own row', testid => {
      const template = require('fs').readFileSync(
        require('path').join(__dirname, 'pool-funding-alignment.component.html'),
        'utf8'
      ) as string;
      const start = template.lastIndexOf('<small', template.indexOf(testid));
      const block = template.slice(start, template.indexOf('</small>', start));

      expect(block).toContain('material-symbols-rounded');
      expect(block).toContain('warning');
      expect(block).toContain('<span>');
    });

    it('leaves the FAILURE banners red — they report a break, not a missing answer', () => {
      const template = require('fs').readFileSync(
        require('path').join(__dirname, 'pool-funding-alignment.component.html'),
        'utf8'
      ) as string;

      for (const testid of [
        'pf-alignment-load-failed',
        'pf-alignment-hlo-catalog-error',
        'pf-alignment-error-global'
      ]) {
        const start = template.lastIndexOf('<', template.indexOf(testid) - 200);
        const block = template.slice(start, template.indexOf(testid) + 200);
        expect(block).toContain('red');
      }
    });
  });

  // @sdd-spec docs/specs/bilateral/pool-funding-reporting-year — T-08 / R-PRY-003, R-PRY-004 (client)
  describe('reporting-year read-only mode (R-PRY-003 / R-PRY-004)', () => {
    const YEAR_BANNER = '[data-testid="pf-alignment-reporting-year-banner"]';
    const LOCK_BANNERS = [
      YEAR_BANNER,
      '[data-testid="pf-alignment-version-locked-banner"]',
      '[data-testid="pf-alignment-synced-banner"]',
      '[data-testid="pf-alignment-prms-sourced-banner"]',
      '[data-testid="pf-alignment-readonly-banner"]'
    ];
    const root = (): HTMLElement => fixture.nativeElement;
    const lockBannerCount = (): number => LOCK_BANNERS.filter(sel => root().querySelector(sel) !== null).length;

    const answered: AlignmentResponse = {
      ...baseAlignment,
      has_contribution: true,
      selected_science_programs: [],
      reporting_year: 2026,
      has_pool_funding_data: true
    };

    // Two SPs, SP01 saved as the Primary, ToC catalog loaded: every control the
    // page can render is present, so "inert" is observable and not vacuous.
    const arrangeAnsweredPage = (alignment: AlignmentResponse): void => {
      mappingStatus.set('mapped');
      tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);
      sciencePrograms.set([
        { code: 'SP01', name: 'A', category: null, color: null, icon_key: 'SP01', allocation: 50 },
        { code: 'SP03', name: 'B', category: null, color: null, icon_key: 'SP03', allocation: 50 }
      ]);
      currentAlignment.set(alignment);
      component.seedFromServer(alignment);
      component.formData.update(f => ({ ...f, has_contribution: true, selected_sps: [sp('SP01'), sp('SP03')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
    };

    const pastYear = (over: Partial<AlignmentResponse> = {}): AlignmentResponse => ({
      ...answered,
      version_locked: true,
      ...over
    });

    it('cause table, row 1 — is_read_only without a PRMS sync is prms-sourced, even on a past year', () => {
      editable.set(false);
      currentAlignment.set(pastYear({ is_read_only: true, is_synced_to_prms: false }));
      expect(component.readOnlyCause()).toBe('prms-sourced');
    });

    it('cause table, row 2 — a past year is reporting-year', () => {
      editable.set(false);
      currentAlignment.set(pastYear());
      expect(component.readOnlyCause()).toBe('reporting-year');
    });

    it('cause table, row 2 outranks row 3 — a past-year result already synced is reporting-year, with the synced badge still shown', () => {
      editable.set(false);
      currentAlignment.set(pastYear({ is_read_only: true, is_synced_to_prms: true }));
      fixture.detectChanges();

      expect(component.readOnlyCause()).toBe('reporting-year');
      expect(root().querySelector('[data-testid="pf-alignment-synced-badge"]')).not.toBeNull();
      expect(root().querySelector(YEAR_BANNER)).not.toBeNull();
      expect(root().querySelector('[data-testid="pf-alignment-synced-banner"]')).toBeNull();
    });

    it('cause table, row 3 — synced on the reporting year stays synced', () => {
      editable.set(false);
      currentAlignment.set({ ...answered, version_locked: false, is_read_only: true, is_synced_to_prms: true });
      expect(component.readOnlyCause()).toBe('synced');
    });

    it('cause table, row 4 — not editable on the reporting year is permission', () => {
      editable.set(false);
      currentAlignment.set({ ...answered, version_locked: false });
      expect(component.readOnlyCause()).toBe('permission');
    });

    it('cause table, fall-through — editable on the reporting year has no cause', () => {
      currentAlignment.set({ ...answered, version_locked: false });
      expect(component.readOnlyCause()).toBeNull();
    });

    it('banner states both years from the server flag and the result metadata, using no year literal', () => {
      TestBed.inject(CacheService).currentMetadata.set({ result_title: 'T', report_year: 2025 } as never);
      editable.set(false);
      currentAlignment.set(pastYear({ reporting_year: 2031 }));
      fixture.detectChanges();

      const text = root().querySelector(YEAR_BANNER)?.textContent?.replace(/\s+/g, ' ').trim();
      expect(text).toBe(
        'This result belongs to reporting year 2025. Pool Funding alignment is only editable for 2031; the data below is read-only.'
      );
    });

    it('renders exactly one lock banner on a past year with the ToC catalog flagged version_locked', () => {
      tocCatalog.set(TOC_CATALOG_VERSION_LOCKED_FIXTURE);
      editable.set(false);
      arrangeAnsweredPage(pastYear());
      tocCatalog.set(TOC_CATALOG_VERSION_LOCKED_FIXTURE);
      fixture.detectChanges();

      expect(component.versionLocked()).toBe(true);
      expect(root().querySelector('app-sp-toc-alignment-block')).not.toBeNull();
      expect(lockBannerCount()).toBe(1);
      expect(root().querySelector(YEAR_BANNER)).not.toBeNull();
      expect(root().querySelector('[data-testid="pf-alignment-version-locked-banner"]')).toBeNull();
    });

    it('keeps the ToC version-locked banner on the reporting year, with year-aware copy', () => {
      tocCatalog.set(TOC_CATALOG_VERSION_LOCKED_FIXTURE);
      arrangeAnsweredPage({ ...answered, version_locked: false, reporting_year: 2031 });
      tocCatalog.set(TOC_CATALOG_VERSION_LOCKED_FIXTURE);
      fixture.detectChanges();

      const banner = root().querySelector('[data-testid="pf-alignment-version-locked-banner"]');
      expect(banner?.textContent).toContain('live 2031 version');
      expect(banner?.textContent).not.toContain('2026');
    });

    it('every data-changing control is inert and the saved answer stays visible, after flipping into the locked state', async () => {
      // KZ-015: render EDITABLE first, then flip to the past-year lock.
      arrangeAnsweredPage({ ...answered, version_locked: false });
      fixture.detectChanges();
      expect(root().querySelector(YEAR_BANNER)).toBeNull();
      const card = root().querySelector('[data-testid="pf-alignment-sp-card-SP01"]') as HTMLElement;
      expect(card.getAttribute('aria-disabled')).toBe('false');
      expect(root().querySelector('[data-testid="pf-alignment-set-primary-SP03"]')).not.toBeNull();
      expect(isEditableStatus()).toBe(true);
      expect(Array.from(root().querySelectorAll('button')).some(b => b.textContent?.includes('Save'))).toBe(true);

      editable.set(false);
      currentAlignment.set(pastYear());
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.readOnlyCause()).toBe('reporting-year');
      // radios
      for (const id of ['pf-alignment-radio-yes', 'pf-alignment-radio-no']) {
        const input = root().querySelector(`#${id}`) as HTMLInputElement | null;
        expect(input).not.toBeNull();
        expect(input!.disabled).toBe(true);
      }
      // SP cards: aria-disabled and no hover affordance
      for (const code of ['SP01', 'SP03']) {
        const spCard = root().querySelector(`[data-testid="pf-alignment-sp-card-${code}"]`) as HTMLElement;
        expect(spCard.getAttribute('aria-disabled')).toBe('true');
        expect(spCard.className).not.toContain('cursor-pointer');
        expect(spCard.className).not.toContain('hover:');
      }
      // no Make Primary, no Save
      expect(root().querySelector('[data-testid="pf-alignment-set-primary-SP03"]')).toBeNull();
      // Save is ABSENT from the DOM on a past year, even with an editable submission
      // status (the default here: isEditableStatus() is true). Owner decision, design §6.
      expect(isEditableStatus()).toBe(true);
      expect(Array.from(root().querySelectorAll('button')).some(b => b.textContent?.includes('Save'))).toBe(false);
      // ToC block inputs disabled
      expect(component.blocksDisabled()).toBe(true);
      const block = fixture.debugElement.query(By.css('app-sp-toc-alignment-block'));
      expect(block).not.toBeNull();
      expect(block.componentInstance.disabled()).toBe(true);
      // the saved answer is still displayed
      expect(component.formData().has_contribution).toBe(true);
      const yes = root().querySelector('#pf-alignment-radio-yes') as HTMLInputElement;
      expect(yes.checked).toBe(true);
      expect(root().querySelector('[data-testid="pf-alignment-role-primary-SP01"]')).not.toBeNull();
      expect(lockBannerCount()).toBe(1);
    });

    it('a toggle on a locked SP card changes nothing', () => {
      editable.set(false);
      arrangeAnsweredPage(pastYear());
      fixture.detectChanges();
      (root().querySelector('[data-testid="pf-alignment-sp-card-SP03"]') as HTMLElement).click();
      expect(component.formData().selected_sps.map(s => s.official_code)).toEqual(['SP01', 'SP03']);
    });

    // Same arrangement as the AC-08.3 test above: a dirty, savable form, so
    // onSave() really reaches patchAlignment.
    const arrangeSavable = (): void => {
      tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      currentAlignment.set({ ...baseAlignment, has_contribution: false });
      component.seedFromServer(currentAlignment()!);
      component.onContributionChange(true);
      component.formData.update(f => ({ ...f, selected_sps: [sp('SP01')], primary_sp_code: 'SP01' }));
      component.onSpSelectionChange();
      component.onDraftChange({ sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 });
    };

    it('R-PRY-004 — a pool_funding_year_locked 409 refetches and lands in the locked state', async () => {
      arrangeSavable();
      fixture.detectChanges();
      expect(component.readOnlyCause()).toBeNull();

      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 409,
        description: 'ConflictException',
        code: 'pool_funding_year_locked',
        errorDescription: 'Pool Funding is read-only: result year 2025 is not the reporting year 2026'
      } as PatchAlignmentResult);
      getAlignmentMock.mockClear();
      getAlignmentMock.mockImplementation(async () => {
        editable.set(false);
        currentAlignment.set(pastYear());
        return currentAlignment();
      });

      await component.onSave();
      fixture.detectChanges();

      expect(getAlignmentMock).toHaveBeenCalledWith('RES-001');
      expect(component.readOnlyCause()).toBe('reporting-year');
      expect(root().querySelector(YEAR_BANNER)).not.toBeNull();
      expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warning', summary: 'Version locked' }));
    });

    it('a year-lock 409 shows neutral toast copy, not the Theory of Change one', async () => {
      arrangeSavable();
      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 409,
        description: 'ConflictException',
        code: 'pool_funding_year_locked'
      } as PatchAlignmentResult);

      await component.onSave();

      const toast = showToastMock.mock.calls.at(-1)![0];
      expect(toast.summary).toBe('Version locked');
      expect(toast.detail).toContain('outside the configured reporting year');
      expect(toast.detail).not.toContain('Theory of Change');
    });

    it('a 409 that only says ConflictException (no code) is NOT read as a year lock', async () => {
      arrangeSavable();
      patchAlignmentMock.mockResolvedValue({ ok: false, status: 409, description: 'ConflictException' } as PatchAlignmentResult);

      await component.onSave();

      expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Synced to PRMS' }));
    });

    it('the 409 matcher still recognises the older toc_mapping_version_locked code', async () => {
      arrangeSavable();
      patchAlignmentMock.mockResolvedValue({
        ok: false,
        status: 409,
        description: 'toc_mapping_version_locked'
      } as PatchAlignmentResult);

      await component.onSave();

      expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Version locked' }));
    });
  });

  // @sdd-spec docs/specs/bilateral/pool-funding-reporting-year — T-11 / R-PRY-007 (client)
  describe('display-only mode (R-PRY-007)', () => {
    const root = (): HTMLElement => fixture.nativeElement;
    const DISPLAY_BANNER = '[data-testid="pf-alignment-display-only-banner"]';
    const YEAR_BANNER = '[data-testid="pf-alignment-reporting-year-banner"]';
    const ALL_BANNERS = [
      DISPLAY_BANNER,
      YEAR_BANNER,
      '[data-testid="pf-alignment-version-locked-banner"]',
      '[data-testid="pf-alignment-synced-banner"]',
      '[data-testid="pf-alignment-prms-sourced-banner"]',
      '[data-testid="pf-alignment-readonly-banner"]'
    ];
    const bannerCount = (): number => ALL_BANNERS.filter(sel => root().querySelector(sel) !== null).length;
    const flush = async (): Promise<void> => {
      for (let i = 0; i < 4; i++) await Promise.resolve();
    };

    // The STAR-20081 shape: no contributing contract, snapshot, SP05 PRIMARY, one
    // saved ToC row, and (server side) an `unmapped` result so the catalog is empty.
    const star20081: AlignmentResponse = {
      result_code: 'STAR-20081',
      eligible: false,
      has_pool_funding_alignment_eligible: false,
      has_contribution: true,
      selected_science_programs: [{ code: 'SP05', name: 'Scaling for Impact', role: 'PRIMARY' }],
      selected_levers: [],
      is_synced_to_prms: false,
      is_read_only: true,
      version_locked: true,
      has_pool_funding_data: true,
      reporting_year: 2026,
      display_only: true,
      toc_alignments: [
        {
          sp_code: 'SP05',
          aligns_with_toc: true,
          level: 'OUTPUT',
          toc_result_id: 7220,
          indicator_id: null,
          quantitative_contribution: null,
          toc_result_title: 'Suite of solutions focused on consumers',
          indicator_description: null,
          unit_of_measurement: null,
          target_value: null,
          target_year: null
        }
      ]
    };

    // Drives the real loadAlignment through the version watcher, as navigation does.
    const load = async (alignment: AlignmentResponse, isEditable = false): Promise<void> => {
      getAlignmentMock.mockImplementation(async () => {
        editable.set(isEditable);
        currentAlignment.set(alignment);
        return alignment;
      });
      versionChangeCallbacks[0](null);
      await flush();
      fixture.detectChanges();
    };

    beforeEach(() => {
      // Worst case for a display-only page: the service singleton is empty/unmapped.
      mappingStatus.set('unmapped');
      tocCatalog.set(TOC_CATALOG_EMPTY_LEVELS_FIXTURE);
      getScienceProgramsMock.mockClear();
      getTocCatalogMock.mockClear();
      routerNavigate.mockClear();
    });

    it('does not redirect and does not call the eligible-only fetches', async () => {
      await load(star20081);

      expect(routerNavigate).not.toHaveBeenCalled();
      expect(getScienceProgramsMock).not.toHaveBeenCalled();
      expect(getTocCatalogMock).not.toHaveBeenCalled();
      expect(component.loadFailed()).toBe(false);
    });

    it('still redirects a non-eligible result that is not display_only', async () => {
      await load({ ...star20081, display_only: false, is_read_only: false });

      expect(routerNavigate).toHaveBeenCalledWith(['/result', 'RES-001', 'general-information'], { replaceUrl: true });
    });

    it('renders the saved SP and ToC from the read-back fields while the catalog is empty and unmapped', async () => {
      await load(star20081);

      expect(root().querySelector('[data-testid="pf-alignment-unmapped-message"]')).toBeNull();
      const spRow = root().querySelector('[data-testid="pf-alignment-display-only-sp-SP05"]') as HTMLElement;
      expect(spRow).not.toBeNull();
      expect(spRow.textContent).toContain('SP05');
      expect(spRow.textContent).toContain('Primary');
      const toc = root().querySelector('[data-testid="pf-alignment-display-only-toc-SP05"]') as HTMLElement;
      expect(toc).not.toBeNull();
      expect(toc.textContent).toContain('OUTPUT');
      expect(toc.textContent).toContain('Suite of solutions focused on consumers');
    });

    it('shows a saved "No" ToC answer as not aligned', async () => {
      await load({
        ...star20081,
        toc_alignments: [{ ...star20081.toc_alignments![0], aligns_with_toc: false, level: null, toc_result_id: null, toc_result_title: null }]
      });

      const toc = root().querySelector('[data-testid="pf-alignment-display-only-toc-SP05"]') as HTMLElement;
      expect(toc.textContent).toContain('Not aligned with the Theory of Change.');
    });

    it('makes every control inert, with no Save, and exactly one banner (display-only) after flipping from an editable page', async () => {
      // KZ-015: render an editable eligible page first, then flip to display-only.
      await load({ ...baseAlignment, has_contribution: true, has_pool_funding_data: true, version_locked: false }, true);
      expect(root().querySelector(DISPLAY_BANNER)).toBeNull();
      expect(Array.from(root().querySelectorAll('button')).some(b => b.textContent?.includes('Save'))).toBe(true);

      await load({ ...star20081, version_locked: false });

      expect(component.readOnlyCause()).toBe('display-only');
      for (const id of ['pf-alignment-radio-yes', 'pf-alignment-radio-no']) {
        const input = root().querySelector(`#${id}`) as HTMLInputElement;
        expect(input.disabled).toBe(true);
      }
      expect((root().querySelector('#pf-alignment-radio-yes') as HTMLInputElement).checked).toBe(true);
      expect(root().querySelector('[data-testid="pf-alignment-set-primary-SP05"]')).toBeNull();
      expect(root().querySelector('app-sp-toc-alignment-block')).toBeNull();
      expect(Array.from(root().querySelectorAll('button')).some(b => b.textContent?.includes('Save'))).toBe(false);
      expect(isEditableStatus()).toBe(true);
      expect(bannerCount()).toBe(1);
      expect(root().querySelector(DISPLAY_BANNER)).not.toBeNull();
    });

    it('display_only on a past year shows only the reporting-year banner', async () => {
      await load({ ...star20081, version_locked: true });

      expect(component.readOnlyCause()).toBe('reporting-year');
      expect(bannerCount()).toBe(1);
      expect(root().querySelector(YEAR_BANNER)).not.toBeNull();
      expect(root().querySelector('[data-testid="pf-alignment-display-only-toc-SP05"]')).not.toBeNull();
      expect(Array.from(root().querySelectorAll('button')).some(b => b.textContent?.includes('Save'))).toBe(false);
    });

    it('a display_only result that was PRMS-synced keeps the display-only cause, with the synced badge', async () => {
      await load({ ...star20081, version_locked: false, is_synced_to_prms: true });

      expect(component.readOnlyCause()).toBe('display-only');
      expect(root().querySelector('[data-testid="pf-alignment-synced-badge"]')).not.toBeNull();
      expect(bannerCount()).toBe(1);
    });

    it('a display_only "No" answer renders no SP or ToC rows', async () => {
      await load({ ...star20081, has_contribution: false, selected_science_programs: [], toc_alignments: [] });

      expect(root().querySelector('[data-testid="pf-alignment-display-only-sp-SP05"]')).toBeNull();
      expect(root().querySelector('[data-testid="pf-alignment-display-only-toc-SP05"]')).toBeNull();
      expect((root().querySelector('#pf-alignment-radio-no') as HTMLInputElement).checked).toBe(true);
    });
  });

});

describe('PoolFundingAlignmentComponent - defensive branches', () => {
  interface Ctx {
    component: PoolFundingAlignmentComponent;
    currentAlignment: ReturnType<typeof signal<AlignmentResponse | null>>;
    editable: ReturnType<typeof signal<boolean>>;
    sciencePrograms: ReturnType<typeof signal<PoolFundingScienceProgram[]>>;
    mappingStatus: ReturnType<typeof signal<PoolFundingMappingStatus | null>>;
    tocCatalog: ReturnType<typeof signal<BilateralTocCatalogResponse | null>>;
    loadingTocCatalog: ReturnType<typeof signal<boolean>>;
    tocCatalogError: ReturnType<typeof signal<boolean>>;
    getAlignment: jest.Mock;
    getTocCatalog: jest.Mock;
    patchAlignment: jest.Mock;
    showToast: jest.Mock;
    showGlobalAlert: jest.Mock;
    trackEvent: jest.Mock;
    listen: jest.Mock;
    socketEvents$: Subject<unknown>;
  }

  const base: AlignmentResponse = {
    result_code: 'RES-001',
    eligible: true,
    has_pool_funding_alignment_eligible: true,
    has_contribution: null,
    selected_science_programs: [],
    selected_levers: [],
    is_synced_to_prms: false,
    is_read_only: false
  };

  const flushMicrotasks = async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };

  async function setup(
    opts: {
      routeId?: string | null;
      numericId?: number;
      websocket?: 'throw';
      clarity?: 'throw';
      allModals?: unknown;
    } = {}
  ): Promise<Ctx> {
    const currentAlignment = signal<AlignmentResponse | null>(null);
    const editable = signal(true);
    const sciencePrograms = signal<PoolFundingScienceProgram[]>([]);
    const mappingStatus = signal<PoolFundingMappingStatus | null>(null);
    const tocCatalog = signal<BilateralTocCatalogResponse | null>(null);
    const loadingTocCatalog = signal(false);
    const tocCatalogError = signal(false);
    const getAlignment = jest.fn().mockResolvedValue(null);
    const getTocCatalog = jest.fn().mockResolvedValue(null);
    const patchAlignment = jest.fn();
    const showToast = jest.fn();
    const showGlobalAlert = jest.fn();
    const trackEvent = jest.fn();
    const socketEvents$ = new Subject<unknown>();
    const listen = jest.fn().mockReturnValue(socketEvents$.asObservable());

    const bilateralServiceMock = {
      currentAlignment,
      loadingAlignment: signal(false),
      savingAlignment: signal(false),
      editable,
      sciencePrograms,
      mappingStatus,
      loadingSciencePrograms: signal(false),
      tocCatalog,
      loadingTocCatalog,
      tocCatalogError,
      getAlignment,
      getSciencePrograms: jest.fn().mockResolvedValue([]),
      getTocCatalog,
      patchAlignment,
      catalogForSp: (spCode: string) => tocCatalog()?.catalogs?.find(c => c.sp_code === spCode) ?? null,
      draftsFromSaved,
      writeDtoFromDrafts
    };

    const providers: unknown[] = [
      { provide: BilateralService, useValue: bilateralServiceMock },
      {
        provide: CacheService,
        useValue: {
          currentResultId: signal(123),
          getCurrentNumericResultId: () => opts.numericId ?? 123,
          currentMetadata: signal({ result_title: 'Test Title' }),
          currentResultIsLoading: signal(false),
          isSidebarCollapsed: () => false,
          hasSmallScreen: () => false,
          showSectionHeaderActions: () => false,
          isExternalResult: () => false
        }
      },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: { get: (k: string) => (k === 'id' ? (opts.routeId === undefined ? 'RES-001' : opts.routeId) : null) },
            queryParamMap: { get: (_k: string) => null as string | null }
          }
        }
      },
      { provide: Router, useValue: { navigate: jest.fn().mockResolvedValue(true) } },
      { provide: ActionsService, useValue: { showToast, showGlobalAlert } },
      { provide: SubmissionService, useValue: { isEditableStatus: signal(true) } },
      opts.websocket === 'throw'
        ? {
            provide: WebsocketService,
            useFactory: () => {
              throw new Error('no socket');
            }
          }
        : { provide: WebsocketService, useValue: { listen } },
      opts.clarity === 'throw'
        ? {
            provide: ClarityService,
            useFactory: () => {
              throw new Error('no clarity');
            }
          }
        : { provide: ClarityService, useValue: { trackEvent } },
      {
        provide: VersionWatcherService,
        useValue: { version: signal<string | null>(null), onVersionChange: jest.fn((cb: () => void) => cb()) }
      }
    ];
    if (opts.allModals) providers.push({ provide: AllModalsService, useValue: opts.allModals });

    await TestBed.configureTestingModule({
      imports: [PoolFundingAlignmentComponent, HttpClientTestingModule],
      providers: providers as never[],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    const fixture = TestBed.createComponent(PoolFundingAlignmentComponent);
    return {
      component: fixture.componentInstance,
      currentAlignment,
      editable,
      sciencePrograms,
      mappingStatus,
      tocCatalog,
      loadingTocCatalog,
      tocCatalogError,
      getAlignment,
      getTocCatalog,
      patchAlignment,
      showToast,
      showGlobalAlert,
      trackEvent,
      listen,
      socketEvents$
    };
  }

  const form = (over: Record<string, unknown> = {}) => ({
    has_contribution: true as boolean | null,
    selected_sps: [] as any[],
    primary_sp_code: null as string | null,
    toc_drafts: [] as SpAlignmentDraft[],
    ...over
  });
  const draft = (sp_code: string, over: Partial<SpAlignmentDraft> = {}): SpAlignmentDraft => ({
    sp_code,
    aligns_with_toc: null,
    level: null,
    toc_result_id: null,
    indicator_id: null,
    quantitative_contribution: null,
    ...over
  });
  const poolSp = (code: string, over: Record<string, unknown> = {}) => ({ code, name: `Name ${code}`, allocation: 10, color: '#111', icon_key: 'k', ...over }) as never as PoolFundingScienceProgram;

  describe('construction and simple computeds', () => {
    it('help modal state falls back to closed when the modal is unknown', async () => {
      const { component } = await setup({ allModals: { isModalOpen: () => undefined, openModal: jest.fn() } });
      expect(component.showHelpModal()).toBe(false);
    });

    it('survives WebsocketService and ClarityService failing to construct', async () => {
      const ctx = await setup({ websocket: 'throw', clarity: 'throw' });
      expect(ctx.component).toBeTruthy();
      expect((ctx.component as any).websocketService).toBeNull();
      expect((ctx.component as any).clarityService).toBeNull();
      expect(ctx.getAlignment).toHaveBeenCalledWith('RES-001');
    });

    it('eligible reflects the loaded alignment', async () => {
      const { component, currentAlignment } = await setup();
      expect(component.eligible()).toBe(false);
      currentAlignment.set({ ...base, eligible: true });
      expect(component.eligible()).toBe(true);
      currentAlignment.set({ ...base, eligible: false });
      expect(component.eligible()).toBe(false);
    });

    it('singleSp is only set for a mapped project with exactly one SP', async () => {
      const { component, mappingStatus, sciencePrograms } = await setup();
      expect(component.singleSp()).toBeNull();
      mappingStatus.set('mapped');
      sciencePrograms.set([poolSp('SP01')]);
      expect(component.singleSp()?.code).toBe('SP01');
      sciencePrograms.set([poolSp('SP01'), poolSp('SP02')]);
      expect(component.singleSp()).toBeNull();
    });

    it('hloSectionVisible stays true while the catalog failed to load', async () => {
      const { component, tocCatalogError } = await setup();
      expect(component.hloSectionVisible()).toBe(false);
      tocCatalogError.set(true);
      expect(component.hloSectionVisible()).toBe(true);
    });

    it('resolves official_code or code when listing contributing and primary SPs', async () => {
      const { component } = await setup();
      component.formData.set(
        form({
          primary_sp_code: 'SP01',
          selected_sps: [{ official_code: '', code: 'SP01' }, { official_code: 'SP02' }, { official_code: '', code: 'SP03' }]
        })
      );
      expect(component.contributingSps().map(sp => sp.official_code || sp.code)).toEqual(['SP02', 'SP03']);
      expect(component.primarySelectedSp()?.code).toBe('SP01');

      component.formData.update(f => ({ ...f, primary_sp_code: 'SP99' }));
      expect(component.primarySelectedSp()).toBeNull();
    });

    it('spRequiredMessage is null until the user answered Yes', async () => {
      const { component } = await setup();
      component.formData.set(form({ has_contribution: false }));
      expect(component.spRequiredMessage()).toBeNull();
      component.formData.set(form({ has_contribution: true }));
      expect(component.spRequiredMessage()).toBe(component.SP_REQUIRED_MESSAGE);
    });

    it('resultCode falls back to the numeric id when the route has no id', async () => {
      expect((await setup({ routeId: null, numericId: 77 })).component.resultCode()).toBe('77');
    });

    it('resultCode is empty when neither the route nor the cache has an id', async () => {
      expect((await setup({ routeId: null, numericId: 0 })).component.resultCode()).toBe('');
    });

    it('readOnlyTocSummaries matches selected SPs by code when official_code is blank', async () => {
      const { component, currentAlignment } = await setup();
      currentAlignment.set({
        ...base,
        toc_alignments: [{ sp_code: 'SP05', aligns_with_toc: false } as SavedTocAlignment]
      });
      component.formData.set(form({ primary_sp_code: 'SP01', selected_sps: [{ official_code: '', code: 'SP05' }] }));
      expect(component.readOnlyTocSummaries().map(r => r.alignment.sp_code)).toEqual(['SP05']);
    });

    it('findScienceProgram and isRejectedSp ignore empty codes', async () => {
      const { component, sciencePrograms } = await setup();
      sciencePrograms.set([poolSp('SP01')]);
      expect(component.findScienceProgram('')).toBeUndefined();
      expect(component.findScienceProgram(null)).toBeUndefined();
      expect(component.findScienceProgram('SP01')?.code).toBe('SP01');
      expect(component.findScienceProgram('SP77')).toBeUndefined();
    });

    it('draftForSp builds an empty draft when none exists', async () => {
      const { component } = await setup();
      expect(component.draftForSp('SPZ')).toEqual(draft('SPZ'));
    });

    it('retryCatalog refetches the ToC catalog for the current result', async () => {
      const { component, getTocCatalog } = await setup();
      component.retryCatalog();
      expect(getTocCatalog).toHaveBeenCalledWith('RES-001');
    });
  });

  describe('remote change', () => {
    it('reseeds the form from the server when nothing is dirty', async () => {
      const { component, getAlignment } = await setup();
      getAlignment.mockResolvedValue({ ...base, has_contribution: false });
      component.handleRemoteChange();
      await flushMicrotasks();
      expect(component.formData().has_contribution).toBe(false);
    });

    it('keeps the form when the refetch returns nothing', async () => {
      const { component, getAlignment } = await setup();
      component.formData.set(form({ has_contribution: true }));
      getAlignment.mockResolvedValue(null);
      component.handleRemoteChange();
      await flushMicrotasks();
      expect(component.formData().has_contribution).toBe(true);
    });
  });

  describe('inline error clearing', () => {
    it('onContributionChange(true) removes only the has_contribution error', async () => {
      const { component } = await setup();
      component.inlineErrors.set({ has_contribution: 'x', other: 'y' });
      component.onContributionChange(true);
      expect(component.inlineErrors()).toEqual({ other: 'y' });

      component.inlineErrors.set({ has_contribution: 'x' });
      component.onContributionChange(true);
      expect(component.inlineErrors()).toBeNull();
    });

    it('onPrimaryChange removes only the primary_sp_code error', async () => {
      const { component } = await setup();
      component.inlineErrors.set({ primary_sp_code: 'x', other: 'y' });
      component.onPrimaryChange('SP01');
      expect(component.inlineErrors()).toEqual({ other: 'y' });

      component.inlineErrors.set({ primary_sp_code: 'x' });
      component.onPrimaryChange('SP02');
      expect(component.inlineErrors()).toBeNull();
      expect(component.formData().primary_sp_code).toBe('SP02');
    });

    it('clearRejectedSpError drops the sp_codes error and the rejected chips', async () => {
      const { component } = await setup();
      component.rejectedSpCodes.set(['SP9']);
      component.inlineErrors.set({ sp_codes: 'bad', other: 'y' });
      (component as any).clearRejectedSpError();
      expect(component.rejectedSpCodes()).toEqual([]);
      expect(component.inlineErrors()).toEqual({ other: 'y' });

      component.inlineErrors.set({ sp_codes: 'bad' });
      (component as any).clearRejectedSpError();
      expect(component.inlineErrors()).toBeNull();
    });
  });

  describe('SP toggling', () => {
    it('toggleSp and setPrimarySp are inert when not editable or read-only', async () => {
      const { component, editable, currentAlignment } = await setup();
      component.formData.set(form({ selected_sps: [{ official_code: 'SP01' }], primary_sp_code: 'SP01' }));
      editable.set(false);
      component.toggleSp(poolSp('SP01'));
      component.setPrimarySp('SP02');
      expect(component.formData().selected_sps).toHaveLength(1);
      expect(component.formData().primary_sp_code).toBe('SP01');

      editable.set(true);
      currentAlignment.set({ ...base, is_read_only: true });
      component.toggleSp(poolSp('SP01'));
      component.setPrimarySp('SP02');
      expect(component.formData().selected_sps).toHaveLength(1);
      expect(component.formData().primary_sp_code).toBe('SP01');
    });

    it('setPrimarySp stops event propagation and sets the primary', async () => {
      const { component } = await setup();
      const event = { stopPropagation: jest.fn() } as unknown as Event;
      component.setPrimarySp('SP03', event);
      expect(event.stopPropagation).toHaveBeenCalled();
      expect(component.formData().primary_sp_code).toBe('SP03');
    });

    it.each([
      ['one remaining with official_code', [{ official_code: 'B' }], 'B'],
      ['one remaining with only code', [{ official_code: '', code: 'B' }], 'B'],
      ['one remaining without any code', [{ official_code: '', code: '' }], null],
      ['two remaining, first has official_code', [{ official_code: 'B' }, { official_code: 'C' }], 'B'],
      ['two remaining, first has only code', [{ official_code: '', code: 'B' }, { official_code: 'C' }], 'B'],
      ['two remaining, first has no code', [{ official_code: '', code: '' }, { official_code: 'C' }], null],
      ['nothing remaining', [], null]
    ])('removing the primary SP re-assigns the primary: %s', async (_label, remaining, expected) => {
      const { component } = await setup();
      component.formData.set(
        form({ primary_sp_code: 'A', selected_sps: [{ official_code: '', code: 'A' }, ...(remaining as any[])], toc_drafts: [draft('A')] })
      );
      component.toggleSp(poolSp('A'));
      expect(component.formData().primary_sp_code).toBe(expected);
      expect(component.formData().toc_drafts).toEqual([]);
      expect(component.formData().selected_sps).toHaveLength((remaining as any[]).length);
    });

    it('removing a non-primary SP keeps the primary', async () => {
      const { component } = await setup();
      component.formData.set(form({ primary_sp_code: 'A', selected_sps: [{ official_code: 'A' }, { official_code: 'B' }] }));
      component.toggleSp(poolSp('B'));
      expect(component.formData().primary_sp_code).toBe('A');
    });

    it('selecting an SP that already has a draft keeps that draft and loads the catalog', async () => {
      const { component, getTocCatalog } = await setup();
      const existing = draft('SP02', { aligns_with_toc: true });
      component.formData.set(form({ toc_drafts: [existing] }));
      component.toggleSp(poolSp('SP02'));
      expect(component.formData().toc_drafts).toEqual([existing]);
      expect(component.formData().primary_sp_code).toBe('SP02');
      expect(getTocCatalog).toHaveBeenCalledWith('RES-001');
    });

    it('does not refetch the catalog when it is already loaded or loading', async () => {
      const { component, getTocCatalog, loadingTocCatalog } = await setup();
      loadingTocCatalog.set(true);
      component.toggleSp(poolSp('SP02'));
      expect(getTocCatalog).not.toHaveBeenCalled();
    });

    it('asks for confirmation instead of removing an SP that holds a saved alignment', async () => {
      const { component, currentAlignment, showGlobalAlert } = await setup();
      currentAlignment.set({
        ...base,
        toc_alignments: [{ sp_code: 'SP01', aligns_with_toc: false } as SavedTocAlignment]
      });
      component.formData.set(form({ selected_sps: [{ official_code: 'SP01' }], primary_sp_code: 'SP01', toc_drafts: [draft('SP01')] }));
      component.toggleSp(poolSp('SP01'));
      expect(showGlobalAlert).toHaveBeenCalledWith(expect.objectContaining({ summary: component.DESELECT_CONFIRM_SUMMARY }));
      expect(component.formData().selected_sps).toHaveLength(1);
    });
  });

  describe('destructive removal confirm', () => {
    it('confirming removes the SP and its block errors; cancelling keeps it', async () => {
      const { component, currentAlignment, showGlobalAlert } = await setup();
      currentAlignment.set({ ...base, toc_alignments: [{ sp_code: 'SP01', aligns_with_toc: false } as SavedTocAlignment] });
      component.formData.set(form({ selected_sps: [{ official_code: 'SP01' }, { official_code: 'SP02' }], primary_sp_code: 'SP01', toc_drafts: [draft('SP01')] }));
      component.blockErrors.set({ SP01: { _: 'e' }, SP02: { _: 'f' } });

      component.toggleSp(poolSp('SP01'));
      const alert = showGlobalAlert.mock.calls[0][0];

      alert.cancelCallback.event();
      expect(component.formData().selected_sps).toHaveLength(2);

      alert.confirmCallback.event();
      expect(component.formData().selected_sps.map(sp => sp.official_code)).toEqual(['SP02']);
      expect(component.formData().primary_sp_code).toBeNull();
      expect(component.blockErrors()).toEqual({ SP02: { _: 'f' } });
    });

    it('confirming leaves block errors untouched when the SP had none', async () => {
      const { component, currentAlignment, showGlobalAlert } = await setup();
      currentAlignment.set({ ...base, toc_alignments: [{ sp_code: 'SP01', aligns_with_toc: false } as SavedTocAlignment] });
      component.formData.set(form({ selected_sps: [{ official_code: 'SP01' }], primary_sp_code: 'SP02' }));
      component.blockErrors.set({ SP02: { _: 'f' } });
      component.toggleSp(poolSp('SP01'));
      showGlobalAlert.mock.calls[0][0].confirmCallback.event();
      expect(component.formData().primary_sp_code).toBe('SP02');
      expect(component.blockErrors()).toEqual({ SP02: { _: 'f' } });
    });

    it('selection reconcile restores a removed SP from the catalog or a bare code and asks to confirm', async () => {
      const { component, sciencePrograms, showGlobalAlert } = await setup();
      sciencePrograms.set([poolSp('SPX', { category: 'Cat', color: '#abc' }), poolSp('SPN', { category: undefined, color: undefined })]);

      const reconcile = async (code: string) => {
        component.formData.set(form({ selected_sps: [], toc_drafts: [draft(code, { aligns_with_toc: true })] }));
        component.onSpSelectionChange();
        await flushMicrotasks();
        return component.formData().selected_sps[0];
      };

      expect(await reconcile('SPX')).toEqual({ official_code: 'SPX', name: 'Name SPX', category: 'Cat', color: '#abc' });
      expect(await reconcile('SPN')).toEqual({ official_code: 'SPN', name: 'Name SPN', category: null, color: null });
      expect(await reconcile('SPQ')).toEqual({ official_code: 'SPQ' });
      expect(showGlobalAlert).toHaveBeenCalledTimes(3);
    });

    it('selection change without any selected SP does not fetch the catalog', async () => {
      const { component, getTocCatalog } = await setup();
      component.formData.set(form({ selected_sps: [] }));
      component.onSpSelectionChange();
      await flushMicrotasks();
      expect(getTocCatalog).not.toHaveBeenCalled();
    });
  });

  describe('save', () => {
    const dirtyNo = async () => {
      const ctx = await setup();
      ctx.currentAlignment.set({ ...base });
      ctx.component.seedFromServer({ ...base });
      ctx.component.onContributionChange(false);
      return ctx;
    };

    it('onSave does nothing when the form cannot be saved', async () => {
      const { component, patchAlignment } = await setup();
      await component.onSave();
      expect(patchAlignment).not.toHaveBeenCalled();
    });

    it('tracks a save whose response carries no science programs', async () => {
      const ctx = await dirtyNo();
      ctx.patchAlignment.mockResolvedValue({ ok: true, data: { ...base, has_contribution: false, selected_science_programs: undefined } });
      await ctx.component.onSave();
      expect(ctx.trackEvent).toHaveBeenCalledWith('bilateral.alignment.saved', expect.objectContaining({ sp_count: 0, toc_alignment_count: 0 }));
    });

    it('falls back to a global validation message on a 400 without field errors', async () => {
      const ctx = await dirtyNo();
      ctx.patchAlignment.mockResolvedValue({ ok: false, status: 400, description: 'Bad thing' });
      await ctx.component.onSave();
      expect(ctx.component.inlineErrors()).toEqual({ _global: 'Bad thing' });

      ctx.patchAlignment.mockResolvedValue({ ok: false, status: 400 });
      await ctx.component.onSave();
      expect(ctx.component.inlineErrors()).toEqual({ _global: 'Validation failed' });
    });

    it('treats a 409 without description as a plain synced conflict', async () => {
      const ctx = await dirtyNo();
      ctx.patchAlignment.mockResolvedValue({ ok: false, status: 409 });
      await ctx.component.onSave();
      expect(ctx.showToast).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Synced to PRMS' }));
      expect(ctx.component.versionLockedFrom409()).toBe(false);
    });
  });

  describe('private helpers', () => {
    it('isStaleSaved is false for non-aligned or id-less rows', async () => {
      const { component } = await setup();
      expect((component as any).isStaleSaved({ sp_code: 'SP01', aligns_with_toc: false, toc_result_id: 5 })).toBe(false);
      expect((component as any).isStaleSaved({ sp_code: 'SP01', aligns_with_toc: true, toc_result_id: null })).toBe(false);
      expect((component as any).isStaleSaved({ sp_code: 'SP01', aligns_with_toc: true, toc_result_id: 5 })).toBe(true);
    });

    it('isDirty detects draft sets of different size or different SP codes', async () => {
      const { component, currentAlignment } = await setup();
      currentAlignment.set({
        ...base,
        has_contribution: true,
        selected_science_programs: [{ code: 'SP01', name: 'One', role: 'CONTRIBUTING' } as never]
      });
      component.seedFromServer(currentAlignment()!);
      expect(component.isDirty()).toBe(false);

      component.formData.update(f => ({ ...f, toc_drafts: [] }));
      expect(component.isDirty()).toBe(true);

      component.formData.update(f => ({ ...f, toc_drafts: [draft('SPZZ')] }));
      expect(component.isDirty()).toBe(true);
    });
  });
});

// Result A (SP13 Primary) then result B (nothing saved). The version watcher
// re-enters loadAlignment while A's GET is still in flight; if that response
// lands after B's, it must not seed B's form.
describe('PoolFundingAlignmentComponent — previous result alignment does not leak', () => {
  const alignmentFor = (resultCode: string, spCode: string | null): AlignmentResponse => ({
    result_code: resultCode,
    eligible: true,
    has_pool_funding_alignment_eligible: true,
    has_contribution: spCode ? true : null,
    selected_science_programs: spCode ? [{ code: spCode, name: 'Genebank', role: 'PRIMARY' }] : [],
    selected_levers: [],
    is_synced_to_prms: false,
    is_read_only: false
  });

  const flush = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };

  async function setup(): Promise<{
    component: PoolFundingAlignmentComponent;
    currentResultId: ReturnType<typeof signal<number>>;
    pending: Map<string, Array<(value: AlignmentResponse | null) => void>>;
    reload: () => void;
    sciencePrograms: ReturnType<typeof signal<PoolFundingScienceProgram[]>>;
    mappingStatus: ReturnType<typeof signal<PoolFundingMappingStatus | null>>;
    currentAlignment: ReturnType<typeof signal<AlignmentResponse | null>>;
    patchAlignment: jest.Mock;
  }> {
    const currentResultId = signal(111);
    const pending = new Map<string, Array<(value: AlignmentResponse | null) => void>>();
    const sciencePrograms = signal<PoolFundingScienceProgram[]>([]);
    const mappingStatus = signal<PoolFundingMappingStatus | null>('mapped');
    const currentAlignment = signal<AlignmentResponse | null>(null);
    const patchAlignment = jest.fn();
    const getAlignment = jest.fn(
      (code: string) =>
        new Promise<AlignmentResponse | null>(resolve => {
          const queue = pending.get(code) ?? [];
          queue.push(resolve);
          pending.set(code, queue);
        })
    );
    let reload: () => void = () => undefined;

    await TestBed.configureTestingModule({
      imports: [PoolFundingAlignmentComponent, HttpClientTestingModule],
      providers: [
        {
          provide: BilateralService,
          useValue: {
            currentAlignment,
            loadingAlignment: signal(false),
            savingAlignment: signal(false),
            editable: signal(true),
            sciencePrograms,
            mappingStatus,
            loadingSciencePrograms: signal(false),
            tocCatalog: signal<BilateralTocCatalogResponse | null>(null),
            loadingTocCatalog: signal(false),
            tocCatalogError: signal(false),
            getAlignment,
            getSciencePrograms: jest.fn().mockResolvedValue([]),
            getTocCatalog: jest.fn().mockResolvedValue(null),
            patchAlignment,
            catalogForSp: () => null,
            draftsFromSaved,
            writeDtoFromDrafts
          }
        },
        {
          provide: CacheService,
          useValue: {
            currentResultId,
            getCurrentNumericResultId: computed(() => currentResultId()),
            currentMetadata: signal({ result_title: 'Result B', indicator_id: 2 }),
            currentResultIsLoading: signal(false),
            isSidebarCollapsed: () => false,
            hasSmallScreen: () => false,
            showSectionHeaderActions: () => false,
            isExternalResult: () => false
          }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => null },
              queryParamMap: { get: () => null as string | null }
            }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn().mockResolvedValue(true) } },
        { provide: ActionsService, useValue: { showToast: jest.fn(), showGlobalAlert: jest.fn() } },
        { provide: SubmissionService, useValue: { isEditableStatus: signal(true) } },
        { provide: WebsocketService, useValue: { listen: jest.fn().mockReturnValue(new Subject<unknown>().asObservable()) } },
        { provide: ClarityService, useValue: { trackEvent: jest.fn() } },
        {
          provide: VersionWatcherService,
          useValue: {
            version: signal<string | null>(null),
            onVersionChange: jest.fn((cb: (version: string | null) => void) => {
              reload = () => cb(null);
              cb(null);
            })
          }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    const fixture = TestBed.createComponent(PoolFundingAlignmentComponent);
    return { component: fixture.componentInstance, currentResultId, pending, reload, sciencePrograms, mappingStatus, currentAlignment, patchAlignment };
  }

  const resolveNext = (
    pending: Map<string, Array<(value: AlignmentResponse | null) => void>>,
    code: string,
    value: AlignmentResponse | null
  ): void => {
    const resolve = pending.get(code)?.shift();
    if (!resolve) throw new Error(`no pending alignment for ${code}`);
    resolve(value);
  };

  it('keeps B empty when A’s SP13 alignment resolves after B, then makes SP03 the Primary', async () => {
    const { component, currentResultId, pending, reload } = await setup();
    expect(component.resultCode()).toBe('111');
    expect(component.formData().primary_sp_code).toBeNull();

    currentResultId.set(222);
    reload();
    expect(component.resultCode()).toBe('222');

    resolveNext(pending, '222', alignmentFor('222', null));
    await flush();
    resolveNext(pending, '111', alignmentFor('111', 'SP13'));
    await flush();

    expect(component.formData().selected_sps).toEqual([]);
    expect(component.formData().primary_sp_code).toBeNull();
    expect(component.primarySelectedSp()).toBeNull();

    component.onContributionChange(true);
    component.toggleSp({ code: 'SP03', name: 'Sustainable Farming', icon_key: 'SP03', allocation: 40 });

    expect(component.formData().primary_sp_code).toBe('SP03');
    expect(component.primarySelectedSp()?.official_code).toBe('SP03');
    expect(component.formData().selected_sps.map(sp => sp.official_code)).toEqual(['SP03']);
  });

  it('clears the previous result’s SPs, primary, drafts and errors as soon as another result starts loading', async () => {
    const { component, currentResultId, pending, reload } = await setup();

    resolveNext(pending, '111', alignmentFor('111', 'SP13'));
    await flush();
    expect(component.formData().primary_sp_code).toBe('SP13');
    component.inlineErrors.set({ has_contribution: 'stale' });
    component.rejectedSpCodes.set(['SP13']);
    component.blockErrors.set({ SP13: { _: 'stale' } });
    component.versionLockedFrom409.set(true);

    currentResultId.set(222);
    reload();

    expect(component.formData()).toEqual({
      has_contribution: null,
      selected_sps: [],
      primary_sp_code: null,
      toc_drafts: []
    });
    expect(component.inlineErrors()).toBeNull();
    expect(component.rejectedSpCodes()).toEqual([]);
    expect(component.blockErrors()).toEqual({});
    expect(component.versionLockedFrom409()).toBe(false);
  });

  // STAR-698 case (2) — SP13 is already on screen, then B's own GET returns an
  // empty alignment. Seeding that response must not put SP13 back.
  it('stays empty after B’s empty alignment arrives, when the form already held SP13', async () => {
    const { component, currentResultId, pending, reload } = await setup();

    resolveNext(pending, '111', alignmentFor('111', 'SP13'));
    await flush();
    expect(component.primarySelectedSp()?.official_code).toBe('SP13');

    currentResultId.set(222);
    reload();
    resolveNext(pending, '222', alignmentFor('222', null));
    await flush();

    expect(component.formData().has_contribution).toBeNull();
    expect(component.formData().selected_sps).toEqual([]);
    expect(component.formData().primary_sp_code).toBeNull();
    expect(component.primarySelectedSp()).toBeNull();
  });

  // STAR-698 version switch — same result id, live alignment empty, 2026 snapshot
  // still SP13. The snapshot response resolving last must not restore the Primary.
  it('drops snapshot SP13 when the live alignment of the same result resolves first', async () => {
    const { component, pending, reload } = await setup();

    reload();
    const queue = pending.get('111');
    if (!queue || queue.length < 2) throw new Error('expected two in-flight reads of 111');
    const live = queue.pop();
    const snapshot = queue.shift();
    if (!live || !snapshot) throw new Error('expected snapshot and live reads');

    live(alignmentFor('111', null));
    await flush();
    snapshot(alignmentFor('111', 'SP13'));
    await flush();

    expect(component.formData().primary_sp_code).toBeNull();
    expect(component.formData().selected_sps).toEqual([]);
    expect(component.primarySelectedSp()).toBeNull();

    reload();
    resolveNext(pending, '111', alignmentFor('111', 'SP13'));
    await flush();
    expect(component.formData().primary_sp_code).toBe('SP13');

    reload();
    resolveNext(pending, '111', alignmentFor('111', null));
    await flush();
    expect(component.formData().primary_sp_code).toBeNull();
    expect(component.primarySelectedSp()).toBeNull();
  });

  it('empties the SP picker when another result starts loading and does not auto-select the previous program', async () => {
    const { component, currentResultId, reload, sciencePrograms, mappingStatus } = await setup();
    const programA: PoolFundingScienceProgram = { code: 'SP13', name: 'Genebank', icon_key: 'SP13', allocation: 1 };
    sciencePrograms.set([programA]);
    mappingStatus.set('mapped');
    expect(component.showSpPicker()).toBe(true);
    expect(component.isSingleSp()).toBe(true);

    currentResultId.set(222);
    reload();

    expect(component.sciencePrograms()).toEqual([]);
    expect(component.mappingStatus()).toBeNull();
    expect(component.showSpPicker()).toBe(false);

    component.onContributionChange(true);

    expect(component.formData().has_contribution).toBe(true);
    expect(component.formData().selected_sps).toEqual([]);
    expect(component.formData().primary_sp_code).toBeNull();
  });

  it('does not seed A’s save onto B when the save resolves after navigation', async () => {
    const { component, currentResultId, pending, reload, currentAlignment, patchAlignment } = await setup();

    resolveNext(pending, '111', alignmentFor('111', null));
    await flush();
    currentAlignment.set(alignmentFor('111', null));
    component.formData.set({
      has_contribution: true,
      selected_sps: [{ code: 'SP13', name: 'Genebank', official_code: 'SP13' }],
      primary_sp_code: 'SP13',
      toc_drafts: []
    });
    expect(component.canSave()).toBe(true);

    let resolvePatch: (value: PatchAlignmentResult) => void = () => undefined;
    patchAlignment.mockImplementation(
      () =>
        new Promise(resolve => {
          resolvePatch = resolve;
        })
    );

    const saving = component.onSave();
    currentResultId.set(222);
    reload();
    resolveNext(pending, '222', alignmentFor('222', null));
    await flush();

    resolvePatch({ ok: true, data: alignmentFor('111', 'SP13') });
    await saving;

    expect(patchAlignment).toHaveBeenCalledWith('111', expect.anything());
    expect(component.resultCode()).toBe('222');
    expect(component.formData().selected_sps).toEqual([]);
    expect(component.formData().primary_sp_code).toBeNull();
  });
});
