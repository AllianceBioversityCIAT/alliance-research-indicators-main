// @sdd-spec docs/specs/bilateral-module/center-admin-project-mapping (T-BIL-CAM-03, T-BIL-CAM-05, T-BIL-CAM-06)
// @sdd-spec docs/specs/bilateral/mapping-status-in-edit-modal (T-03 / R-MSE-001..004)
jest.mock('../../../my-pi-delegates/utils/pi-delegates-export.util', () => ({
  downloadBlob: jest.fn()
}));

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { Tooltip } from 'primeng/tooltip';
import BilateralMappingComponent from './bilateral-mapping.component';
import { BilateralMappingService } from '@services/bilateral-mapping.service';
import { ActionsService } from '@services/actions.service';
import { ClarityService } from '@services/clarity.service';
import { ApiService } from '@services/api.service';
import { ToPromiseService } from '@services/to-promise.service';
import { CacheService } from '@services/cache/cache.service';
import { ControlListCacheService } from '@services/control-list-cache.service';
import { SignalEndpointService } from '@services/signal-endpoint.service';
import { ImpersonationService } from '@services/impersonation.service';
import { httpErrorInterceptor } from '@interceptors/http-error.interceptor';
import { downloadBlob } from '../../../my-pi-delegates/utils/pi-delegates-export.util';
import {
  BilateralMappingListPage,
  BilateralProjectMapping,
  ClarisaBilateralProjectOption
} from '@interfaces/bilateral/bilateral-project-mapping.interface';
import { GlobalAlert } from '@shared/interfaces/global-alert.interface';
import { mockBilateralMapping, mockBilateralMappingListPage } from 'src/app/testing/bilateral-project-mapping.fixture';
import { DateFormatConfigService } from '@shared/services/date-format-config.service';
import { DateFormatJsonValue } from '@shared/interfaces/date-format-config.interface';

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeRow(overrides: Partial<BilateralProjectMapping> = {}): BilateralProjectMapping {
  return {
    id: 1,
    reporting_year: 2026,
    agresso_agreement_id: 'A511',
    clarisa_project_id: 22,
    clarisa_project_short_name: 'ACIAR',
    source: 'MANUAL',
    confidence_score: null,
    is_active: true,
    notes: null,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-06-01T00:00:00.000Z',
    created_by: null,
    updated_by: null,
    ...overrides
  };
}

function makePage(items: BilateralProjectMapping[], total = items.length): BilateralMappingListPage {
  return {
    items,
    meta: { total, page: 1, limit: 20, totalPages: Math.ceil(total / 20) }
  };
}

const AGRESSO_OPTIONS = [
  { agreement_id: 'A511', description: 'ACIAR Bilateral' },
  { agreement_id: 'D527', description: 'DFAT Bilateral' }
];

const CLARISA_OPTIONS: ClarisaBilateralProjectOption[] = [
  {
    id: 22,
    short_name: 'ACIAR',
    source_of_funding: 'BILATERAL',
    science_programs: [{ code: 'SP1', name: 'Food Systems', allocation: 60 }]
  },
  {
    id: 99,
    short_name: 'USAID',
    source_of_funding: 'BILATERAL',
    science_programs: []
  }
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function delayMs(ms = 0): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function exportButton(root: HTMLElement): HTMLButtonElement {
  const host = root.querySelector('[data-testid="header-export-btn"]');
  return (host?.querySelector('button') ?? host) as HTMLButtonElement;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('BilateralMappingComponent', () => {
  let fixture: ComponentFixture<BilateralMappingComponent>;
  let component: BilateralMappingComponent;
  let mockService: {
    list: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    deactivate: jest.Mock;
    activate: jest.Mock;
    loadAgressoOptions: jest.Mock;
    loadClarisaProjectOptions: jest.Mock;
    getCoverage: jest.Mock;
    previewAutoMap: jest.Mock;
    applyAutoMap: jest.Mock;
    exportXlsx: jest.Mock;
  };
  let mockActions: { showToast: jest.Mock; showGlobalAlert: jest.Mock };
  let mockClarity: { trackEvent: jest.Mock };
  let dateFormatConfig: { config: ReturnType<typeof signal<DateFormatJsonValue | null>> };

  beforeEach(async () => {
    jest.setTimeout(15000);
    mockService = {
      list: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deactivate: jest.fn(),
      activate: jest.fn(),
      loadAgressoOptions: jest.fn().mockResolvedValue(AGRESSO_OPTIONS),
      loadClarisaProjectOptions: jest.fn().mockResolvedValue(CLARISA_OPTIONS),
      getCoverage: jest.fn().mockResolvedValue({ mapped: 4, pending: 194, reachable: 198 }),
      previewAutoMap: jest.fn().mockResolvedValue(null),
      applyAutoMap: jest.fn().mockResolvedValue({ ok: true, data: null }),
      exportXlsx: jest.fn().mockResolvedValue({
        ok: true,
        data: { blob: new Blob(['xlsx']), headers: new HttpHeaders() }
      })
    };
    mockActions = { showToast: jest.fn(), showGlobalAlert: jest.fn() };
    mockClarity = { trackEvent: jest.fn() };
    dateFormatConfig = { config: signal<DateFormatJsonValue | null>(null) };

    await TestBed.configureTestingModule({
      imports: [BilateralMappingComponent],
      providers: [
        provideNoopAnimations(),
        { provide: BilateralMappingService, useValue: mockService },
        { provide: ActionsService, useValue: mockActions },
        { provide: ClarityService, useValue: mockClarity },
        { provide: DateFormatConfigService, useValue: dateFormatConfig }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(BilateralMappingComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ── R-BTE-003: Status filter defaults to "all" ───────────────────────────

  it('defaults statusFilter to "all" and issues the initial list (R-BTE-003)', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));

    // Before init the default signal value is 'all'
    expect(component.statusFilter()).toBe('all');

    fixture.detectChanges(); // triggers ngOnInit → load()
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const firstCall = mockService.list.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(firstCall?.['page']).toBe(1);
    expect(component.statusFilter()).toBe('all');
  });

  // ── AC-03.1: renders table rows on successful list ─────────────────────────

  it('renders table rows on successful list response', async () => {
    const rows = [makeRow({ id: 1 }), makeRow({ id: 2, agresso_agreement_id: 'D527' })];
    mockService.list.mockResolvedValue(makePage(rows));

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.loadError()).toBe(false);
    expect(component.rows()).toHaveLength(2);

    const tableRows = fixture.nativeElement.querySelectorAll('[data-testid="mapping-row"]');
    expect(tableRows.length).toBe(2);
  });

  // ── AC-03.4: renders empty state when items is empty ──────────────────────

  it('renders the empty state when list returns an empty items array', async () => {
    mockService.list.mockResolvedValue(makePage([]));

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.rows()).toHaveLength(0);
    const emptyState = fixture.nativeElement.querySelector('[data-testid="empty-state"]');
    expect(emptyState).not.toBeNull();
    const table = fixture.nativeElement.querySelector('[data-testid="mappings-table"]');
    expect(table).toBeNull();
  });

  // ── AC-03.3: renders error state with Retry when list returns null ─────────

  it('renders the error state (with role="alert") when list returns null', async () => {
    mockService.list.mockResolvedValue(null);

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.loadError()).toBe(true);
    const errorBlock = fixture.nativeElement.querySelector('[data-testid="error-state"]');
    expect(errorBlock).not.toBeNull();
    expect(errorBlock.getAttribute('role')).toBe('alert');

    const retryBtn = fixture.nativeElement.querySelector('[data-testid="retry-button"]');
    expect(retryBtn).not.toBeNull();
  });

  it('Retry button calls load() again (AC-03.3)', async () => {
    mockService.list.mockResolvedValue(null);

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    // Now fix the service and click Retry
    const successPage = makePage([makeRow()]);
    mockService.list.mockResolvedValue(successPage);

    const retryBtn: HTMLButtonElement = fixture.nativeElement.querySelector('[data-testid="retry-button"]');
    retryBtn.click();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.loadError()).toBe(false);
    expect(component.rows()).toHaveLength(1);
  });

  // ── AC-04.1: search resets to page 1 and calls service.list with search ───

  it('entering a search term resets page to 1 and calls list with the search param', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    // Simulate being on page 2
    component.page.set(2);
    mockService.list.mockClear();

    // Trigger via the subject (bypass debounce by calling the subject directly)
    const filteredPage = makePage([makeRow({ agresso_agreement_id: 'A511' })]);
    mockService.list.mockResolvedValue(filteredPage);

    // Push directly into the subject used for debounce
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (component as any).searchInput$.next('A511');
    await delayMs(350); // past the 300 ms debounce
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.page()).toBe(1);
    const lastCall = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastCall?.['search']).toBe('A511');
  });

  // ── R-BTE-003: status filter resets page and maps to status param ─────────

  it('changing status filter to "mapped" calls list with status=mapped and resets page', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    component.page.set(3);
    mockService.list.mockClear();
    mockService.list.mockResolvedValue(makePage([makeRow()]));

    component.onStatusFilterChange('mapped');
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.page()).toBe(1);
    const args = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(args?.['status']).toBe('mapped');
  });

  it('changing status filter to "pending" calls list with status=pending and resets page', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    mockService.list.mockClear();
    mockService.list.mockResolvedValue(makePage([]));
    component.onStatusFilterChange('pending');
    await fixture.whenStable();
    await delayMs(0);

    const args = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(args?.['status']).toBe('pending');
  });

  it('changing status filter to "inactive" calls list with status=inactive', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    mockService.list.mockClear();
    mockService.list.mockResolvedValue(makePage([]));
    component.onStatusFilterChange('inactive');
    await fixture.whenStable();
    await delayMs(0);

    const args = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(args?.['status']).toBe('inactive');
  });

  it('changing status filter to "all" omits status from the query', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    mockService.list.mockClear();
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    component.onStatusFilterChange('all');
    await fixture.whenStable();
    await delayMs(0);

    const args = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(args?.['status']).toBeUndefined();
  });

  // ── AC-04.3: source filter resets page and maps source enum ───────────────

  it('changing source filter to "MANUAL" calls list with source=MANUAL and resets page', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    component.page.set(5);
    mockService.list.mockClear();
    mockService.list.mockResolvedValue(makePage([makeRow()]));

    component.onSourceFilterChange('MANUAL');
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.page()).toBe(1);
    const args = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(args?.['source']).toBe('MANUAL');
  });

  it('changing source filter to "AI_SUGGESTED" sends source=AI_SUGGESTED', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);

    mockService.list.mockClear();
    mockService.list.mockResolvedValue(makePage([]));
    component.onSourceFilterChange('AI_SUGGESTED');
    await fixture.whenStable();
    await delayMs(0);

    const args = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(args?.['source']).toBe('AI_SUGGESTED');
  });

  it('changing source filter to "all" omits source from the query', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);

    mockService.list.mockClear();
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    component.onSourceFilterChange('all');
    await fixture.whenStable();
    await delayMs(0);

    const args = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(args?.['source']).toBeUndefined();
  });

  // ── AC-04.4: search + both filters AND-compose into ONE list() query ───────

  it('composes search + is_active + source (plus page/limit) into a single list() call', async () => {
    // Seed via the shared fixture so the mapping wire-shape is canonical.
    mockService.list.mockResolvedValue(mockBilateralMappingListPage([mockBilateralMapping()]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    // Apply source and active filters, then a search term. Each change reloads;
    // the LAST call must carry all three predicates together (AND-composition).
    component.onSourceFilterChange('MANUAL');
    component.onActiveFilterChange('active');
    await fixture.whenStable();
    await delayMs(0);

    mockService.list.mockClear();
    mockService.list.mockResolvedValue(mockBilateralMappingListPage([mockBilateralMapping()]));

    (component as unknown as { searchInput$: { next: (v: string) => void } }).searchInput$.next('ACIAR');
    await delayMs(350); // past the 300 ms debounce
    await fixture.whenStable();
    await delayMs(0);

    const args = mockService.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(args).toEqual({
      page: 1,
      limit: component.limit(),
      search: 'ACIAR',
      status: 'mapped',
      source: 'MANUAL'
    });
  });

  // ── R-BTE-001: Confidence column removed from table header & body ──────────

  it('does not render Confidence column header or cells (R-BTE-001)', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow({ source: 'AI_SUGGESTED', confidence_score: 0.85 })]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).not.toContain('Confidence');
    expect(fixture.nativeElement.querySelector('[data-testid="confidence-value"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="confidence-cell"]')).toBeNull();
  });

  // ── R-BTE-002: 2-line rendering for AGRESSO and CLARISA columns ───────────

  it('renders 2-line cells with tooltips for AGRESSO and CLARISA descriptions (R-BTE-002)', async () => {
    const row = makeRow({
      agresso_agreement_id: 'A1676',
      agresso_description: 'Rice Initiative Agreement',
      clarisa_project_id: 1403,
      clarisa_project_short_name: 'B-A1676',
      clarisa_project_full_name: 'Sustainable Rice Systems in Asia'
    });
    mockService.list.mockResolvedValue(makePage([row]));

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const agressoTooltip = fixture.nativeElement.querySelector('[data-testid="agresso-description-tooltip"]');
    const clarisaTooltip = fixture.nativeElement.querySelector('[data-testid="clarisa-fullname-tooltip"]');

    expect(agressoTooltip).not.toBeNull();
    expect(agressoTooltip.textContent.trim()).toBe('Rice Initiative Agreement');
    expect(clarisaTooltip).not.toBeNull();
    expect(clarisaTooltip.textContent.trim()).toBe('Sustainable Rice Systems in Asia');
  });

  // ── R-BTE-003: Badges and + Map button for Pending ────────────────────────

  it('renders Mapped, Pending, and Inactive badges correctly and triggers map dialog on pending (R-BTE-003)', async () => {
    const mappedRow = makeRow({ id: 1, mapping_status: 'Mapped', is_active: true });
    const pendingRow = makeRow({ id: -1403, mapping_status: 'Pending', source: 'UNMAPPED', is_active: true, clarisa_project_id: 1403 });
    const inactiveRow = makeRow({ id: 2, mapping_status: 'Inactive', is_active: false });

    mockService.list.mockResolvedValue(makePage([mappedRow, pendingRow, inactiveRow]));

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="mapped-badge"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="pending-badge"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="inactive-badge"]')).not.toBeNull();

    const pendingMapBtn = fixture.nativeElement.querySelector('[data-testid="pending-map-btn"]');
    expect(pendingMapBtn).not.toBeNull();

    const spyOpenMap = jest.spyOn(component, 'openMapDialogForPending');
    pendingMapBtn.click();
    expect(spyOpenMap).toHaveBeenCalledWith(pendingRow);
  });

  // ── R-BTE-004: Interactive Column Sorting ─────────────────────────────────

  describe('Interactive Column Sorting (R-BTE-004)', () => {
    it('sorts data by agreement ID ascending and descending via custom sort', () => {
      const data = [
        makeRow({ id: 1, agresso_agreement_id: 'D527' }),
        makeRow({ id: 2, agresso_agreement_id: 'A1676' }),
        makeRow({ id: 3, agresso_agreement_id: 'C300' })
      ];

      // Ascending sort
      component.onSort({ data, field: 'agresso_agreement_id', order: 1 });
      expect(data.map(r => r.agresso_agreement_id)).toEqual(['A1676', 'C300', 'D527']);

      // Descending sort
      component.onSort({ data, field: 'agresso_agreement_id', order: -1 });
      expect(data.map(r => r.agresso_agreement_id)).toEqual(['D527', 'C300', 'A1676']);
    });

    it('sorts data by CLARISA project short name ascending and descending', () => {
      const data = [
        makeRow({ id: 1, clarisa_project_short_name: 'USAID' }),
        makeRow({ id: 2, clarisa_project_short_name: 'ACIAR' }),
        makeRow({ id: 3, clarisa_project_short_name: 'BMGF' })
      ];

      component.onSort({ data, field: 'clarisa_project_short_name', order: 1 });
      expect(data.map(r => r.clarisa_project_short_name)).toEqual(['ACIAR', 'BMGF', 'USAID']);

      component.onSort({ data, field: 'clarisa_project_short_name', order: -1 });
      expect(data.map(r => r.clarisa_project_short_name)).toEqual(['USAID', 'BMGF', 'ACIAR']);
    });

    it('sorts data by mapping status ascending and descending', () => {
      const data = [
        makeRow({ id: 1, mapping_status: 'Pending' }),
        makeRow({ id: 2, mapping_status: 'Inactive' }),
        makeRow({ id: 3, mapping_status: 'Mapped' })
      ];

      component.onSort({ data, field: 'mapping_status', order: 1 });
      expect(data.map(r => r.mapping_status)).toEqual(['Inactive', 'Mapped', 'Pending']);

      component.onSort({ data, field: 'mapping_status', order: -1 });
      expect(data.map(r => r.mapping_status)).toEqual(['Pending', 'Mapped', 'Inactive']);
    });

    it('sorts data by last updated date ascending and descending', () => {
      const data = [
        makeRow({ id: 1, updated_at: '2024-03-01T00:00:00.000Z' }),
        makeRow({ id: 2, updated_at: '2024-01-01T00:00:00.000Z' }),
        makeRow({ id: 3, updated_at: '2024-06-01T00:00:00.000Z' })
      ];

      component.onSort({ data, field: 'updated_at', order: 1 });
      expect(data.map(r => r.id)).toEqual([2, 1, 3]);

      component.onSort({ data, field: 'updated_at', order: -1 });
      expect(data.map(r => r.id)).toEqual([3, 1, 2]);
    });

    it('sorts the Year column by reporting_year', () => {
      const data = [makeRow({ id: 1, reporting_year: 2028 }), makeRow({ id: 2, reporting_year: 2026 }), makeRow({ id: 3, reporting_year: 2027 })];

      component.onSort({ data, field: 'reporting_year', order: 1 });
      expect(data.map(r => r.reporting_year)).toEqual([2026, 2027, 2028]);
    });
  });

  // ── NFR-BTE-001: Accessibility and keyboard focus for tooltips ────────────

  it('renders tooltips with keyboard accessibility attributes (NFR-BTE-001)', async () => {
    const row = makeRow({
      agresso_agreement_id: 'A1676',
      agresso_description: 'Rice Initiative Agreement',
      clarisa_project_id: 1403,
      clarisa_project_short_name: 'B-A1676',
      clarisa_project_full_name: 'Sustainable Rice Systems in Asia'
    });
    mockService.list.mockResolvedValue(makePage([row]));

    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const agressoTooltip = fixture.nativeElement.querySelector('[data-testid="agresso-description-tooltip"]');
    expect(agressoTooltip.getAttribute('tabindex')).toBe('0');
    expect(agressoTooltip.getAttribute('role')).toBe('note');

    const clarisaTooltip = fixture.nativeElement.querySelector('[data-testid="clarisa-fullname-tooltip"]');
    expect(clarisaTooltip.getAttribute('tabindex')).toBe('0');
    expect(clarisaTooltip.getAttribute('role')).toBe('note');
  });

  // ── R-BTE-005: Auto-map button contrast ───────────────────────────────────

  it('renders styled Auto-map button in header (R-BTE-005)', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    fixture.detectChanges();
    await fixture.whenStable();

    const autoMapBtn = fixture.nativeElement.querySelector('[data-testid="header-automap-btn"]');
    expect(autoMapBtn).not.toBeNull();
  });

  // ── NF-06: loading signal resets to false on both success and failure ──────

  it('loading returns to false after a successful list call', async () => {
    mockService.list.mockResolvedValue(makePage([makeRow()]));
    fixture.detectChanges(); // triggers ngOnInit → load()
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
  });

  it('loading returns to false after a failed list call', async () => {
    mockService.list.mockResolvedValue(null);
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.loadError()).toBe(true);
  });

  // ── sourceLabel() helper ───────────────────────────────────────────────────

  it('sourceLabel returns human-readable labels for all enum values', () => {
    expect(component.sourceLabel('MANUAL')).toBe('Manual');
    expect(component.sourceLabel('AI_SUGGESTED')).toBe('AI Suggested');
    expect(component.sourceLabel('AI_AUTO')).toBe('AI Auto');
  });

  // ── T-BIL-CAM-05: Dialog open / picker loading ────────────────────────────

  describe('openCreateDialog (AC-05.1 / AC-05.2)', () => {
    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
      fixture.detectChanges();
    });

    it('opens the dialog in create mode and loads picker options', async () => {
      component.openCreateDialog();
      expect(component.dialogOpen()).toBe(true);
      expect(component.dialogMode()).toBe('create');
      expect(component.optionsLoading()).toBe(true);

      await fixture.whenStable();
      await delayMs(0);
      fixture.detectChanges();

      expect(component.optionsLoading()).toBe(false);
      expect(mockService.loadAgressoOptions).toHaveBeenCalledTimes(1);
      expect(mockService.loadClarisaProjectOptions).toHaveBeenCalledTimes(1);
      expect(component.agressoOptions()).toEqual(AGRESSO_OPTIONS);
      expect(component.clarisaOptions()).toEqual(CLARISA_OPTIONS);
    });

    it('resets form fields when opening create dialog', () => {
      // Set some state first
      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);
      component.notes.set('some note');
      component.saveError.set('previous error');

      component.openCreateDialog();

      expect(component.selectedAgreement()).toBeNull();
      expect(component.selectedProjectId()).toBeNull();
      expect(component.notes()).toBe('');
      expect(component.saveError()).toBeNull();
      expect(component.editingId()).toBeNull();
    });
  });

  // ── AC-05.3: Save disabled until BOTH pickers are set ─────────────────────

  describe('canSave — CREATE mode (AC-05.3)', () => {
    beforeEach(() => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      component.openCreateDialog();
    });

    it('is false when neither picker is set', () => {
      expect(component.canSave()).toBe(false);
    });

    it('is false when only AGRESSO is set', () => {
      component.selectedAgreement.set('A511');
      expect(component.canSave()).toBe(false);
    });

    it('is false when only CLARISA is set', () => {
      component.selectedProjectId.set(22);
      expect(component.canSave()).toBe(false);
    });

    it('is true when both pickers have a value', () => {
      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);
      expect(component.canSave()).toBe(true);
    });

    it('is false while saving is in progress', () => {
      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);
      component.saving.set(true);
      expect(component.canSave()).toBe(false);
    });
  });

  // ── AC-05.4: successful create → service called, toast shown, list reloaded, trackEvent ──

  describe('successful CREATE (AC-05.4)', () => {
    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    });

    it('calls service.create with the correct body, shows success toast, reloads list, fires trackEvent', async () => {
      const newRow = makeRow({ id: 5, agresso_agreement_id: 'A511', clarisa_project_id: 22 });
      mockService.create.mockResolvedValue({ ok: true, data: newRow });
      mockService.list.mockResolvedValue(makePage([newRow]));

      component.openCreateDialog();
      await fixture.whenStable();
      await delayMs(0);

      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);
      component.notes.set('Test note');

      expect(component.canSave()).toBe(true);

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.create).toHaveBeenCalledWith({
        agresso_agreement_id: 'A511',
        clarisa_project_id: 22,
        notes: 'Test note'
      });

      // Dialog closed
      expect(component.dialogOpen()).toBe(false);

      // Toast shown (AC-05.4)
      expect(mockActions.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Bilateral Mapping',
        detail: 'Mapping created'
      });

      // List reloaded (AC-05.4) — list() was called again after create
      expect(mockService.list).toHaveBeenCalledTimes(2); // initial + reload

      // Telemetry (AC-05.4 / design §10)
      expect(mockClarity.trackEvent).toHaveBeenCalledWith('bilateral.mapping.created', {
        agresso_agreement_id: 'A511',
        clarisa_project_id: 22
      });
    });

    it('does not include notes in the create body when notes is empty', async () => {
      const newRow = makeRow({ id: 6 });
      mockService.create.mockResolvedValue({ ok: true, data: newRow });
      mockService.list.mockResolvedValue(makePage([newRow]));

      component.openCreateDialog();
      await fixture.whenStable();
      await delayMs(0);

      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);
      component.notes.set('');

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.create).toHaveBeenCalledWith({
        agresso_agreement_id: 'A511',
        clarisa_project_id: 22
      });
      expect(mockService.create.mock.calls[0][0]).not.toHaveProperty('notes');
    });

    it('R-APM-006 — toast says Mapping updated when the create outcome is updated', async () => {
      const existing = makeRow({ id: 6, agresso_agreement_id: 'A511', clarisa_project_id: 22 });
      mockService.create.mockResolvedValue({ ok: true, data: { ...existing, outcome: 'updated' } });
      mockService.list.mockResolvedValue(makePage([existing]));

      component.openCreateDialog();
      await fixture.whenStable();
      await delayMs(0);

      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);
      await component.onSave();

      expect(mockActions.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Bilateral Mapping',
        detail: 'Mapping updated'
      });
    });
  });

  // ── AC-05.5: CREATE 409 conflict → dialog stays open, message surfaced ─────

  describe('CREATE 409 conflict (AC-05.5)', () => {
    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    });

    it('keeps dialog open and surfaces result.message (from errorDetail.errors) on 409', async () => {
      const conflictMessage = 'Active mapping already exists for this contract';
      mockService.create.mockResolvedValue({ ok: false, status: 409, message: conflictMessage });

      component.openCreateDialog();
      await fixture.whenStable();
      await delayMs(0);

      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      // Dialog remains open (AC-05.5)
      expect(component.dialogOpen()).toBe(true);

      // The exact message from result.message is surfaced (not a generic string)
      expect(component.saveError()).toBe(conflictMessage);

      // No duplicate row added — list NOT reloaded on failure
      expect(mockService.list).toHaveBeenCalledTimes(1); // only initial load

      // No success toast
      expect(mockActions.showToast).not.toHaveBeenCalled();
    });

    it('message shown is result.message, not a generic string (AC-05.5)', async () => {
      const specificMessage = 'Active mapping already exists for this contract';
      mockService.create.mockResolvedValue({ ok: false, status: 409, message: specificMessage });

      component.openCreateDialog();
      await fixture.whenStable();
      await delayMs(0);
      component.selectedAgreement.set('D527');
      component.selectedProjectId.set(99);

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      // Must be the exact error text from result.message, not "ConflictException" or generic
      expect(component.saveError()).toBe(specificMessage);
      expect(component.saveError()).not.toBe('ConflictException');
      expect(component.saveError()).not.toBe('An unexpected error occurred. Please try again.');
    });
  });

  // ── AC-05.6: CREATE 400 validation error → message surfaced ───────────────

  describe('CREATE 400 validation error (AC-05.6)', () => {
    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    });

    it('surfaces result.message inline on a 400 error', async () => {
      const validationMessage = 'clarisa_project_id must be a number';
      mockService.create.mockResolvedValue({ ok: false, status: 400, message: validationMessage });

      component.openCreateDialog();
      await fixture.whenStable();
      await delayMs(0);
      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      expect(component.dialogOpen()).toBe(true);
      expect(component.saveError()).toBe(validationMessage);
    });
  });

  // ── T-BIL-CAM-05: Edit mode (AC-06.1 / AC-06.4) ──────────────────────────

  describe('openEditDialog (AC-06.1 / AC-06.4)', () => {
    const editRow = makeRow({ id: 11, agresso_agreement_id: 'D504', clarisa_project_id: 22, notes: 'original note' });

    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([editRow]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    });

    it('pre-fills form fields from the row when opened in edit mode (AC-06.1)', () => {
      component.openEditDialog(editRow);

      expect(component.dialogMode()).toBe('edit');
      expect(component.editingId()).toBe(11);
      expect(component.editingAgreementId()).toBe('D504');
      expect(component.selectedProjectId()).toBe(22);
      expect(component.notes()).toBe('original note');
    });

    it('AGRESSO agreement shown as read-only (editingAgreementId set, not in selectedAgreement picker for edit)', () => {
      component.openEditDialog(editRow);

      // editingAgreementId holds the readonly value; selectedAgreement is set for reference
      expect(component.editingAgreementId()).toBe('D504');
    });

    it('Save is disabled when nothing changed (AC-06.4)', () => {
      component.openEditDialog(editRow);

      // No changes made — canSave must be false
      expect(component.canSave()).toBe(false);
    });

    it('Save is enabled when CLARISA project changes (AC-06.4)', () => {
      component.openEditDialog(editRow);
      component.selectedProjectId.set(99); // changed from 22

      expect(component.canSave()).toBe(true);
    });

    it('Save is enabled when notes changes (AC-06.4)', () => {
      component.openEditDialog(editRow);
      component.notes.set('updated note'); // changed

      expect(component.canSave()).toBe(true);
    });
  });

  // ── AC-06.2: successful edit → service.update called with ONLY changed fields ──

  describe('successful EDIT (AC-06.2)', () => {
    const editRow = makeRow({ id: 11, agresso_agreement_id: 'D504', clarisa_project_id: 22, notes: 'original' });

    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([editRow]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    });

    it('calls service.update with only the changed fields (project id changed)', async () => {
      const updatedRow = makeRow({ id: 11, clarisa_project_id: 99 });
      mockService.update.mockResolvedValue({ ok: true, data: updatedRow });
      mockService.list.mockResolvedValue(makePage([updatedRow]));

      component.openEditDialog(editRow);
      await fixture.whenStable();
      await delayMs(0);

      // Change only the project
      component.selectedProjectId.set(99);

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      // Only clarisa_project_id in body — not notes (unchanged)
      expect(mockService.update).toHaveBeenCalledWith(11, { clarisa_project_id: 99 });

      // Dialog closed
      expect(component.dialogOpen()).toBe(false);

      // Success toast (AC-06.2)
      expect(mockActions.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Bilateral Mapping',
        detail: 'Mapping updated'
      });

      // Telemetry (AC-06.2 / design §10)
      expect(mockClarity.trackEvent).toHaveBeenCalledWith('bilateral.mapping.updated', {
        mapping_id: 11,
        clarisa_project_id: 99
      });

      // List reloaded
      expect(mockService.list).toHaveBeenCalledTimes(2);
    });

    it('calls service.update with only notes when only notes changed', async () => {
      const updatedRow = makeRow({ id: 11, notes: 'new note' });
      mockService.update.mockResolvedValue({ ok: true, data: updatedRow });
      mockService.list.mockResolvedValue(makePage([updatedRow]));

      component.openEditDialog(editRow);
      await fixture.whenStable();
      await delayMs(0);

      component.notes.set('new note');

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      // Only notes in body — not clarisa_project_id (unchanged)
      expect(mockService.update).toHaveBeenCalledWith(11, { notes: 'new note' });
    });
  });

  // ── AC-06.3: EDIT 400 error → message surfaced inline ─────────────────────

  describe('EDIT 400 error (AC-06.3)', () => {
    const editRow = makeRow({ id: 11, agresso_agreement_id: 'D504', clarisa_project_id: 22, notes: 'original' });

    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([editRow]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    });

    it('surfaces result.message inline on a 400 PATCH error and keeps dialog open (AC-06.3)', async () => {
      const errorMessage = 'clarisa_project_id does not exist';
      mockService.update.mockResolvedValue({ ok: false, status: 400, message: errorMessage });

      component.openEditDialog(editRow);
      await fixture.whenStable();
      await delayMs(0);

      component.selectedProjectId.set(999); // change so canSave is true

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      expect(component.dialogOpen()).toBe(true);
      expect(component.saveError()).toBe(errorMessage);
      expect(mockActions.showToast).not.toHaveBeenCalled();
    });
  });

  // ── closeDialog resets error ───────────────────────────────────────────────

  it('closeDialog() sets dialogOpen to false and clears saveError', () => {
    component.dialogOpen.set(true);
    component.saveError.set('some error');

    component.closeDialog();

    expect(component.dialogOpen()).toBe(false);
    expect(component.saveError()).toBeNull();
  });

  // ── agressoOptionLabel helper ──────────────────────────────────────────────

  describe('agressoOptionLabel', () => {
    it('returns "id — description" when description is present', () => {
      expect(component.agressoOptionLabel({ agreement_id: 'A511', description: 'ACIAR Bilateral' })).toBe('A511 — ACIAR Bilateral');
    });

    it('returns just the id when description is empty', () => {
      expect(component.agressoOptionLabel({ agreement_id: 'A511', description: '' })).toBe('A511');
    });
  });

  // ── Lazy AGRESSO picker search (onAgressoFilter / agressoFilter$) ──────────

  describe('onAgressoFilter — lazy server-side AGRESSO search', () => {
    const filteredOpts = [{ agreement_id: 'PHIL001', description: 'Philippines Bilateral' }];

    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    });

    it('calls loadAgressoOptions with the term after debounce and updates agressoOptions', async () => {
      mockService.loadAgressoOptions.mockResolvedValue(filteredOpts);

      // Bypass debounce by pushing directly into the subject
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (component as any).agressoFilter$.next('phil');
      await delayMs(350); // past the 300 ms debounce
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.loadAgressoOptions).toHaveBeenCalledWith('phil');
      expect(component.agressoOptions()).toEqual(filteredOpts);
    });

    it('sets agressoOptionsLoading to true during the search and false after', async () => {
      let loadingDuringCall = false;
      mockService.loadAgressoOptions.mockImplementation(() => {
        loadingDuringCall = component.agressoOptionsLoading();
        return Promise.resolve(filteredOpts);
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (component as any).agressoFilter$.next('phil');
      await delayMs(350);
      await fixture.whenStable();
      await delayMs(0);

      expect(loadingDuringCall).toBe(true);
      expect(component.agressoOptionsLoading()).toBe(false);
    });

    it('onAgressoFilter("") calls loadAgressoOptions with undefined (reloads initial set)', async () => {
      mockService.loadAgressoOptions.mockResolvedValue(AGRESSO_OPTIONS);

      component.onAgressoFilter('');
      await delayMs(350);
      await fixture.whenStable();
      await delayMs(0);

      // Empty string → the stream receives '' → undefined passed to service
      expect(mockService.loadAgressoOptions).toHaveBeenCalledWith(undefined);
    });

    it('onAgressoFilter(term) pushes into agressoFilter$ subject', async () => {
      mockService.loadAgressoOptions.mockResolvedValue(filteredOpts);

      component.onAgressoFilter('A5');
      await delayMs(350);
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.loadAgressoOptions).toHaveBeenCalledWith('A5');
    });
  });

  // ── Lazy CLARISA picker search (onClarisaFilter / clarisaFilter$) ──────────

  describe('onClarisaFilter — lazy server-side CLARISA search', () => {
    const filteredClarisa: ClarisaBilateralProjectOption[] = [
      { id: 55, short_name: 'USAID Kenya', source_of_funding: 'BILATERAL', science_programs: [] }
    ];

    beforeEach(async () => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    });

    it('calls loadClarisaProjectOptions with the term after debounce and updates clarisaOptions', async () => {
      mockService.loadClarisaProjectOptions.mockResolvedValue(filteredClarisa);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (component as any).clarisaFilter$.next('kenya');
      await delayMs(350);
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.loadClarisaProjectOptions).toHaveBeenCalledWith('kenya');
      expect(component.clarisaOptions()).toEqual(filteredClarisa);
    });

    it('sets clarisaOptionsLoading to true during the search and false after', async () => {
      let loadingDuringCall = false;
      mockService.loadClarisaProjectOptions.mockImplementation(() => {
        loadingDuringCall = component.clarisaOptionsLoading();
        return Promise.resolve(filteredClarisa);
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (component as any).clarisaFilter$.next('kenya');
      await delayMs(350);
      await fixture.whenStable();
      await delayMs(0);

      expect(loadingDuringCall).toBe(true);
      expect(component.clarisaOptionsLoading()).toBe(false);
    });
  });

  // ── R-MSE-001..004: status lives in the Edit modal ─────────────────────────

  describe('Mapping status in the Edit modal (R-MSE-001..004)', () => {
    function byTestId(id: string): HTMLElement | null {
      return (
        (fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null) ??
        (document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null)
      );
    }

    async function renderClosed(rows: BilateralProjectMapping[]): Promise<void> {
      mockService.list.mockResolvedValue(makePage(rows));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
      fixture.detectChanges();
    }

    async function openEdit(row: BilateralProjectMapping): Promise<void> {
      component.openEditDialog(row);
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
      fixture.detectChanges();
    }

    function clickStatusToggle(): void {
      const host = byTestId('status-toggle');
      expect(host).not.toBeNull();
      const clickable = host!.querySelector('[data-pc-section="root"]') as HTMLElement | null;
      expect(clickable).not.toBeNull();
      clickable!.click();
      fixture.detectChanges();
    }

    /** p-select applies the selected label in an effect, after the binding CD. */
    async function flushPickerLabel(): Promise<void> {
      await fixture.whenStable();
      await delayMs(0);
      fixture.detectChanges();
    }

    function setJustification(value: string): void {
      const area = byTestId('justification-input') as HTMLTextAreaElement | null;
      expect(area).not.toBeNull();
      area!.value = value;
      area!.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    }

    function statusInput(): HTMLInputElement | null {
      return byTestId('status-toggle')?.querySelector('input') ?? null;
    }

    afterEach(() => {
      document.body.querySelectorAll('.p-dialog, .p-dialog-mask, .p-component-overlay').forEach(node => node.remove());
    });

    it('renders edit on active and inactive rows and no deactivate or activate action (R-MSE-001)', async () => {
      const activeRow = makeRow({ id: 1, is_active: true, mapping_status: 'Mapped' });
      const inactiveRow = makeRow({ id: 2, is_active: false, mapping_status: 'Inactive', agresso_agreement_id: 'A1697' });
      await renderClosed([activeRow, inactiveRow]);

      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelectorAll('[data-testid="deactivate-btn"]').length).toBe(0);
      expect(root.querySelectorAll('[data-testid="activate-btn"]').length).toBe(0);
      expect(root.querySelectorAll('[data-testid="edit-btn"]').length).toBe(2);
      expect(root.querySelectorAll('[data-testid="pending-map-btn"]').length).toBe(0);
    });

    it('renders only + Map on a Pending row and on an UNMAPPED row (R-MSE-001)', async () => {
      const pending = makeRow({ id: 3, mapping_status: 'Pending', is_active: false, source: 'MANUAL' });
      const unmapped = makeRow({ id: 4, source: 'UNMAPPED', is_active: true, mapping_status: 'Mapped' });
      await renderClosed([pending, unmapped]);

      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelectorAll('[data-testid="pending-map-btn"]').length).toBe(2);
      expect(root.querySelectorAll('[data-testid="edit-btn"]').length).toBe(0);
      expect(root.querySelectorAll('[data-testid="deactivate-btn"]').length).toBe(0);
      expect(root.querySelectorAll('[data-testid="activate-btn"]').length).toBe(0);
    });

    it('shows a Status control that reads Active in edit and omits it from create and + Map (R-MSE-002)', async () => {
      const activeRow = makeRow({ id: 11, is_active: true, agresso_agreement_id: 'A511' });
      await renderClosed([activeRow]);
      await openEdit(activeRow);

      const input = statusInput();
      expect(input).not.toBeNull();
      expect(input!.getAttribute('aria-label')).toBe('Mapping status: Active');
      expect(input!.getAttribute('aria-checked')).toBe('true');
      const statusLabel = document.querySelector('label[for="bilMapStatusToggle"]');
      expect(statusLabel?.textContent).toContain('Status');
      expect(byTestId('status-toggle')?.parentElement?.textContent).toContain('Active');

      component.closeDialog();
      fixture.detectChanges();
      component.openCreateDialog();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(byTestId('status-toggle')).toBeNull();

      component.closeDialog();
      fixture.detectChanges();
      component.openMapDialogForPending(makeRow({ id: 3, mapping_status: 'Pending', source: 'MANUAL' }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(byTestId('status-toggle')).toBeNull();
      expect(mockService.activate).not.toHaveBeenCalled();
      expect(mockService.deactivate).not.toHaveBeenCalled();
    });

    it('shows the stored justification under Status as soon as Edit opens (R-MSE-008)', async () => {
      const row = makeRow({
        id: 60,
        is_active: true,
        status_justification: 'Contract closed',
        agresso_agreement_id: 'A511'
      });
      await renderClosed([row]);
      await openEdit(row);

      const line = byTestId('last-justification');
      expect(line).not.toBeNull();
      expect(line!.textContent).toContain('Last justification');
      expect(line!.textContent).toContain('Contract closed');
      expect(byTestId('justification-input')).toBeNull();
    });

    it('hides Last justification when the row has none (R-MSE-008)', async () => {
      const row = makeRow({ id: 61, status_justification: null, agresso_agreement_id: 'A1697' });
      await renderClosed([row]);
      await openEdit(row);

      expect(byTestId('last-justification')).toBeNull();
    });

    it('hides Last justification in the create dialog (R-MSE-008)', async () => {
      await renderClosed([]);
      component.openCreateDialog();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(byTestId('last-justification')).toBeNull();
    });

    it('enables Save when an inactive mapping is switched to Active and nothing else changes (R-MSE-002)', async () => {
      const inactiveRow = makeRow({
        id: 4,
        is_active: false,
        mapping_status: 'Inactive',
        agresso_agreement_id: 'A1697',
        notes: 'kept'
      });
      await renderClosed([inactiveRow]);
      await openEdit(inactiveRow);

      expect(statusInput()?.getAttribute('aria-label')).toBe('Mapping status: Inactive');
      expect(component.canSave()).toBe(false);
      clickStatusToggle();

      expect(component.canSave()).toBe(true);
      const saveBtn = byTestId('dialog-save-btn') as HTMLButtonElement | null;
      expect(saveBtn).not.toBeNull();
      expect(saveBtn!.disabled).toBe(false);
      expect(mockService.activate).not.toHaveBeenCalled();
      expect(mockService.update).not.toHaveBeenCalled();
    });

    it('restores the picked project after a status round trip and the deactivate plan carries no project (R-MSE-002)', async () => {
      const row = makeRow({
        id: 7,
        is_active: true,
        clarisa_project_id: 22,
        agresso_agreement_id: 'A511',
        notes: 'old note'
      });
      await renderClosed([row]);
      await openEdit(row);

      component.selectedProjectId.set(99);
      fixture.detectChanges();
      await flushPickerLabel();
      expect(component.selectedProjectId()).toBe(99);
      expect(byTestId('clarisa-picker')?.textContent).toContain('USAID');

      clickStatusToggle();
      await flushPickerLabel();
      expect(component.selectedProjectId()).toBe(22);
      expect(byTestId('clarisa-picker')?.classList.contains('p-disabled')).toBe(true);
      expect(byTestId('clarisa-picker')?.textContent).toContain('ACIAR');

      clickStatusToggle();
      await flushPickerLabel();
      expect(component.selectedProjectId()).toBe(99);
      expect(byTestId('clarisa-picker')?.classList.contains('p-disabled')).toBe(false);
      expect(byTestId('clarisa-picker')?.textContent).toContain('USAID');

      clickStatusToggle();
      setJustification('Contract closed');
      mockService.deactivate.mockResolvedValue({ ok: true, data: { ...row, is_active: false } });
      await component.onSave();
      const alert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      alert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.deactivate).toHaveBeenCalledTimes(1);
      expect(mockService.deactivate).toHaveBeenCalledWith(7, 'Contract closed');
      expect(mockService.update).not.toHaveBeenCalled();
      expect(mockService.activate).not.toHaveBeenCalled();
    });

    it('keeps Notes and shows an empty Justification below Status (R-MSE-003, R-MSE-006)', async () => {
      const row = makeRow({ id: 8, is_active: true, notes: 'old note', agresso_agreement_id: 'A511' });
      await renderClosed([row]);
      await openEdit(row);

      expect(byTestId('notes-input')).not.toBeNull();
      clickStatusToggle();

      const area = byTestId('justification-input') as HTMLTextAreaElement | null;
      const notes = byTestId('notes-input');
      const picker = byTestId('clarisa-picker');
      expect(area).not.toBeNull();
      expect(notes).not.toBeNull();
      expect((notes as HTMLTextAreaElement).value).toBe('old note');
      expect(area!.compareDocumentPosition(picker!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(area!.value).toBe('');
      expect(area!.getAttribute('placeholder')).toBe('Why is this mapping being inactivated?');
      expect(component.canSave()).toBe(false);

      setJustification('   ');
      expect(component.canSave()).toBe(false);
      await component.onSave();
      expect(mockService.deactivate).not.toHaveBeenCalled();
      expect(mockService.update).not.toHaveBeenCalled();
      expect(mockService.activate).not.toHaveBeenCalled();
      expect(mockActions.showGlobalAlert).not.toHaveBeenCalled();

      setJustification('reason');
      expect(component.canSave()).toBe(true);
      clickStatusToggle();
      expect(byTestId('notes-input')).not.toBeNull();
      clickStatusToggle();
      const reentered = byTestId('justification-input') as HTMLTextAreaElement | null;
      expect(reentered).not.toBeNull();
      expect(reentered!.value).toBe('');
      expect(component.canSave()).toBe(false);
    });

    it('opens one confirmation and ignores a second Save, hide, and close until Cancel (R-MSE-004)', async () => {
      const row = makeRow({ id: 9, is_active: true, notes: 'old note', agresso_agreement_id: 'D504' });
      await renderClosed([row]);
      await openEdit(row);
      clickStatusToggle();
      setJustification('  Contract closed  ');

      await component.onSave();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(mockActions.showGlobalAlert).toHaveBeenCalledTimes(1);
      expect(mockService.deactivate).not.toHaveBeenCalled();

      const alert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      expect(alert).toEqual(
        expect.objectContaining({
          severity: 'secondary',
          summary: 'Inactivate mapping',
          detail: 'The mapping for agreement D504 will be inactivated. Continue?',
          hideCloseButton: true
        })
      );
      expect(alert.confirmCallback?.label).toBe('Inactivate');
      expect(alert.cancelCallback?.label).toBe('Cancel');
      expect(component.canSave()).toBe(false);
      expect((byTestId('dialog-save-btn') as HTMLButtonElement).disabled).toBe(true);
      expect((byTestId('dialog-cancel-btn') as HTMLButtonElement).disabled).toBe(true);
      expect(byTestId('status-toggle')?.querySelector('[data-pc-section="root"]')?.classList.contains('p-disabled')).toBe(true);
      expect((byTestId('justification-input') as HTMLTextAreaElement).disabled).toBe(true);

      await component.onSave();
      expect(mockActions.showGlobalAlert).toHaveBeenCalledTimes(1);
      expect(mockService.deactivate).not.toHaveBeenCalled();

      component.onDialogVisibleChange(false);
      expect(component.dialogOpen()).toBe(true);
      expect(component.justification().trim()).toBe('Contract closed');
      component.closeDialog();
      expect(component.dialogOpen()).toBe(true);
      expect(component.statusActive()).toBe(false);

      alert.cancelCallback?.event?.();
      fixture.detectChanges();
      expect(mockService.deactivate).not.toHaveBeenCalled();
      expect(component.dialogOpen()).toBe(true);
      expect(component.confirmPending()).toBe(false);
      expect(component.justification()).toBe('  Contract closed  ');
      expect(component.canSave()).toBe(true);
    });

    it('sends the justification captured at Save, then closes with the inactivated toast (R-MSE-003, R-MSE-004)', async () => {
      const row = makeRow({ id: 10, is_active: true, notes: 'old note', agresso_agreement_id: 'A511' });
      await renderClosed([row]);
      await openEdit(row);
      clickStatusToggle();
      setJustification('  Contract closed  ');
      mockService.deactivate.mockResolvedValue({
        ok: true,
        data: { ...row, is_active: false, status_justification: 'Contract closed' }
      });
      mockService.list.mockResolvedValue(
        makePage([{ ...row, is_active: false, status_justification: 'Contract closed', mapping_status: 'Inactive' }])
      );
      const listCallsBefore = mockService.list.mock.calls.length;
      const coverageBefore = mockService.getCoverage.mock.calls.length;

      await component.onSave();
      expect(mockService.deactivate).not.toHaveBeenCalled();
      component.justification.set('changed after save');
      const alert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      alert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);
      fixture.detectChanges();

      expect(mockService.deactivate).toHaveBeenCalledTimes(1);
      expect(mockService.deactivate).toHaveBeenCalledWith(10, 'Contract closed');
      expect(component.dialogOpen()).toBe(false);
      expect(mockActions.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Bilateral Mapping',
        detail: 'Mapping inactivated'
      });
      expect(mockClarity.trackEvent).toHaveBeenCalledWith('bilateral.mapping.deactivated', {
        mapping_id: 10,
        agresso_agreement_id: 'A511'
      });
      expect(mockService.list.mock.calls.length).toBeGreaterThan(listCallsBefore);
      expect(mockService.getCoverage.mock.calls.length).toBeGreaterThan(coverageBefore);
    });

    it('activates with edited notes and omits notes when they were not edited (R-MSE-004)', async () => {
      const edited = makeRow({
        id: 12,
        is_active: false,
        mapping_status: 'Inactive',
        notes: 'old note',
        agresso_agreement_id: 'A1697'
      });
      await renderClosed([edited]);
      await openEdit(edited);
      component.notes.set('kept note');
      clickStatusToggle();
      mockService.activate.mockResolvedValue({ ok: true, data: { ...edited, is_active: true, notes: 'kept note' } });

      await component.onSave();
      const editedAlert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      expect(editedAlert.summary).toBe('Activate mapping');
      expect(editedAlert.detail).toBe('The mapping for agreement A1697 will be activated. Continue?');
      expect(editedAlert.confirmCallback?.label).toBe('Activate');
      expect(editedAlert.hideCloseButton).toBe(true);
      expect(mockService.activate).not.toHaveBeenCalled();
      editedAlert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.activate).toHaveBeenCalledTimes(1);
      expect(mockService.activate).toHaveBeenCalledWith(12, { notes: 'kept note' });
      expect(mockActions.showToast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Bilateral Mapping',
        detail: 'Mapping activated'
      });
    });

    it('omits notes on activate when they were not edited (R-MSE-004)', async () => {
      const plain = makeRow({
        id: 13,
        is_active: false,
        mapping_status: 'Inactive',
        notes: 'unchanged',
        agresso_agreement_id: 'D527'
      });
      await renderClosed([plain]);
      await openEdit(plain);
      clickStatusToggle();
      mockService.activate.mockResolvedValue({ ok: true, data: { ...plain, is_active: true } });

      await component.onSave();
      const plainAlert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      expect(mockService.activate).not.toHaveBeenCalled();
      plainAlert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.activate).toHaveBeenCalledTimes(1);
      expect(mockService.activate).toHaveBeenCalledWith(13);
    });

    it('keeps the dialog open with the inline error when the status request fails (R-MSE-004)', async () => {
      const row = makeRow({ id: 14, is_active: true, notes: 'old note', agresso_agreement_id: 'A511' });
      await renderClosed([row]);
      await openEdit(row);
      clickStatusToggle();
      setJustification('Contract closed');

      let resolveDeactivate: (value: { ok: boolean; status: number; message: string }) => void = () => undefined;
      mockService.deactivate.mockReturnValue(
        new Promise(resolve => {
          resolveDeactivate = resolve;
        })
      );

      await component.onSave();
      const alert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      alert.confirmCallback?.event?.();
      expect(component.saving()).toBe(true);
      component.onDialogVisibleChange(false);
      expect(component.dialogOpen()).toBe(true);
      component.closeDialog();
      expect(component.dialogOpen()).toBe(true);

      resolveDeactivate({ ok: false, status: 400, message: 'Agreement is closed' });
      await fixture.whenStable();
      await delayMs(0);
      fixture.detectChanges();

      expect(component.dialogOpen()).toBe(true);
      expect(component.saving()).toBe(false);
      expect(byTestId('save-error')?.textContent).toContain('Agreement is closed');
      expect(mockActions.showToast).not.toHaveBeenCalled();
      expect(mockClarity.trackEvent).not.toHaveBeenCalled();
    });

    it('closes the dialog when visibleChange is false and nothing is pending (R2-1)', async () => {
      const row = makeRow({ id: 15, is_active: true });
      await renderClosed([row]);
      await openEdit(row);
      expect(component.dialogOpen()).toBe(true);

      const gate = (component as unknown as { onDialogVisibleChange?: (visible: boolean) => void }).onDialogVisibleChange;
      expect(typeof gate).toBe('function');
      gate!.call(component, false);
      expect(component.dialogOpen()).toBe(false);
    });

    it('saves a notes-only edit with one update and no confirmation (R-MSE-004)', async () => {
      const row = makeRow({ id: 16, is_active: true, clarisa_project_id: 22, notes: 'original' });
      await renderClosed([row]);
      await openEdit(row);
      component.notes.set('only notes');
      mockService.update.mockResolvedValue({ ok: true, data: { ...row, notes: 'only notes' } });

      await component.onSave();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockActions.showGlobalAlert).not.toHaveBeenCalled();
      expect(mockService.update).toHaveBeenCalledTimes(1);
      expect(mockService.update).toHaveBeenCalledWith(16, { notes: 'only notes' });
      expect(mockService.deactivate).not.toHaveBeenCalled();
      expect(mockService.activate).not.toHaveBeenCalled();
    });

    it('keeps the CLARISA picker enabled when activating and disabled when inactivating (R-MSE-007)', async () => {
      const inactive = makeRow({
        id: 21,
        is_active: false,
        mapping_status: 'Inactive',
        clarisa_project_id: 22,
        agresso_agreement_id: 'A1697'
      });
      await renderClosed([inactive]);
      await openEdit(inactive);

      expect(byTestId('clarisa-picker')?.classList.contains('p-disabled')).toBe(false);
      clickStatusToggle();
      expect(component.statusActive()).toBe(true);
      expect(byTestId('clarisa-picker')?.classList.contains('p-disabled')).toBe(false);
      expect(component.canSave()).toBe(true);
      component.selectedProjectId.set(null);
      fixture.detectChanges();
      expect(component.canSave()).toBe(false);
    });

    it('disables the CLARISA picker while inactivating (R-MSE-007)', async () => {
      const active = makeRow({ id: 22, is_active: true, clarisa_project_id: 22, agresso_agreement_id: 'A511' });
      await renderClosed([active]);
      await openEdit(active);
      clickStatusToggle();
      expect(byTestId('clarisa-picker')?.classList.contains('p-disabled')).toBe(true);
    });

    it('sends the changed project on activate and edited notes on deactivate (R-MSE-006, R-MSE-007)', async () => {
      const inactive = makeRow({
        id: 30,
        is_active: false,
        mapping_status: 'Inactive',
        clarisa_project_id: 22,
        notes: 'old note',
        agresso_agreement_id: 'A1697'
      });
      await renderClosed([inactive]);
      await openEdit(inactive);
      clickStatusToggle();
      component.selectedProjectId.set(99);
      fixture.detectChanges();
      mockService.activate.mockResolvedValue({ ok: true, data: { ...inactive, is_active: true, clarisa_project_id: 99 } });

      await component.onSave();
      const activateAlert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      expect(mockService.activate).not.toHaveBeenCalled();
      activateAlert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.activate).toHaveBeenCalledTimes(1);
      expect(mockService.activate).toHaveBeenCalledWith(30, { clarisa_project_id: 99 });
      expect(mockService.update).not.toHaveBeenCalled();

      const active = makeRow({
        id: 31,
        is_active: true,
        clarisa_project_id: 22,
        notes: 'old note',
        agresso_agreement_id: 'A511'
      });
      await renderClosed([active]);
      await openEdit(active);
      clickStatusToggle();
      setJustification('Contract closed');
      const notes = byTestId('notes-input') as HTMLTextAreaElement;
      notes.value = 'fresh note';
      notes.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      mockService.deactivate.mockResolvedValue({ ok: true, data: { ...active, is_active: false } });

      await component.onSave();
      const deactivateAlert = mockActions.showGlobalAlert.mock.calls.at(-1)?.[0] as GlobalAlert;
      deactivateAlert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.deactivate).toHaveBeenCalledWith(31, 'Contract closed', 'fresh note');
    });

    it('shows the inactive row project when the loaded options omit it (R-MSE-007)', async () => {
      const row = makeRow({
        id: 40,
        is_active: false,
        mapping_status: 'Inactive',
        clarisa_project_id: 77,
        clarisa_project_short_name: 'ORPHAN',
        clarisa_project_full_name: 'Orphan bilateral',
        clarisa_external_code: 'B-A1697',
        agresso_agreement_id: 'A1697'
      });
      await renderClosed([row]);
      await openEdit(row);
      await flushPickerLabel();

      expect(component.clarisaOptions().some(option => option.id === 77)).toBe(true);
      expect(byTestId('clarisa-picker')?.textContent).toContain('B-A1697 — Orphan bilateral');
    });

    it('does not keep the previous row project once the next edit project is already in the cohort', async () => {
      const rowA = makeRow({
        id: 41,
        is_active: false,
        mapping_status: 'Inactive',
        clarisa_project_id: 77,
        clarisa_project_short_name: 'ORPHAN',
        clarisa_project_full_name: 'Orphan bilateral'
      });
      const rowB = makeRow({
        id: 42,
        is_active: true,
        clarisa_project_id: 22,
        clarisa_project_short_name: 'ACIAR'
      });
      await renderClosed([rowA, rowB]);
      await openEdit(rowA);
      await flushPickerLabel();
      expect(component.clarisaOptions().some(option => option.id === 77)).toBe(true);

      component.closeDialog();
      fixture.detectChanges();
      await openEdit(rowB);
      await flushPickerLabel();

      expect(component.clarisaOptions().some(option => option.id === 77)).toBe(false);
      expect(component.clarisaOptions().filter(option => option.id === 22)).toHaveLength(1);
    });

    it('shows an optional Justification when activating and clears it on the way back (R-MSE-008)', async () => {
      const row = makeRow({
        id: 50,
        is_active: false,
        mapping_status: 'Inactive',
        clarisa_project_id: 22,
        agresso_agreement_id: 'A1697'
      });
      await renderClosed([row]);
      await openEdit(row);

      expect(byTestId('justification-input')).toBeNull();
      clickStatusToggle();

      const area = byTestId('justification-input') as HTMLTextAreaElement | null;
      const label = document.querySelector('label[for="bilMapJustification"]');
      expect(area).not.toBeNull();
      expect(label?.textContent).toContain('Justification');
      expect(label?.textContent).toContain('(optional)');
      expect(label?.querySelector('.atc-red-1')).toBeNull();
      expect(area!.getAttribute('aria-required')).not.toBe('true');
      expect(area!.getAttribute('placeholder')).toBe('Why is this mapping being activated?');
      expect(area!.value).toBe('');
      expect(component.canSave()).toBe(true);

      setJustification('Contract renewed');
      clickStatusToggle();
      clickStatusToggle();
      const reopened = byTestId('justification-input') as HTMLTextAreaElement | null;
      expect(reopened).not.toBeNull();
      expect(reopened!.value).toBe('');
      expect(component.canSave()).toBe(true);
    });

    it('sends the trimmed justification captured at Save when activating (R-MSE-008)', async () => {
      const row = makeRow({
        id: 51,
        is_active: false,
        mapping_status: 'Inactive',
        clarisa_project_id: 22,
        notes: 'old note',
        agresso_agreement_id: 'A1697'
      });
      await renderClosed([row]);
      await openEdit(row);
      clickStatusToggle();
      setJustification('  Contract renewed  ');
      mockService.activate.mockResolvedValue({ ok: true, data: { ...row, is_active: true } });

      await component.onSave();
      expect(mockService.activate).not.toHaveBeenCalled();
      component.justification.set('changed after save');
      const alert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      expect(alert.severity).toBe('confirm');
      alert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.activate).toHaveBeenCalledTimes(1);
      expect(mockService.activate).toHaveBeenCalledWith(51, { justification: 'Contract renewed' });
    });

    it('omits justification on activate when the field is blank or whitespace (R-MSE-008)', async () => {
      const row = makeRow({
        id: 52,
        is_active: false,
        mapping_status: 'Inactive',
        clarisa_project_id: 22,
        agresso_agreement_id: 'D527'
      });
      await renderClosed([row]);
      await openEdit(row);
      clickStatusToggle();
      setJustification('   ');
      expect(component.canSave()).toBe(true);
      mockService.activate.mockResolvedValue({ ok: true, data: { ...row, is_active: true } });

      await component.onSave();
      const alert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      alert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);

      expect(mockService.activate).toHaveBeenCalledTimes(1);
      expect(mockService.activate).toHaveBeenCalledWith(52);
    });

    it('warns when inactivating and confirms when activating (R-MSE-008)', async () => {
      const active = makeRow({ id: 53, is_active: true, clarisa_project_id: 22, agresso_agreement_id: 'A511' });
      await renderClosed([active]);
      await openEdit(active);
      clickStatusToggle();
      setJustification('Contract closed');
      await component.onSave();
      const inactivateAlert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      expect(inactivateAlert.severity).toBe('secondary');
      expect(inactivateAlert.summary).toBe('Inactivate mapping');
    });

    it('names the Status control and marks Justification required (NFR-MSE-001)', async () => {
      const row = makeRow({ id: 17, is_active: true, notes: 'old note' });
      await renderClosed([row]);
      await openEdit(row);

      const input = statusInput();
      expect(input?.getAttribute('aria-label')).toBe('Mapping status: Active');
      const statusLabel = document.querySelector('label[for="bilMapStatusToggle"]');
      expect(statusLabel).not.toBeNull();
      expect(statusLabel?.getAttribute('for')).toBe('bilMapStatusToggle');
      expect(input?.id).toBe('bilMapStatusToggle');

      clickStatusToggle();
      const area = byTestId('justification-input');
      expect(area?.getAttribute('aria-required')).toBe('true');
      const justificationLabel = document.querySelector('label[for="bilMapJustification"]');
      expect(justificationLabel?.textContent).toContain('Justification');
      expect(justificationLabel?.querySelector('.atc-red-1')?.textContent).toBe('*');
    });
  });

  // ── onNotesInput clips at max length ──────────────────────────────────────

  it('onNotesInput clips the input at notesMaxLength (500 chars)', () => {
    const long = 'a'.repeat(510);
    component.onNotesInput(long);
    expect(component.notes().length).toBe(500);
  });

  // ── selectedProject computed signal ───────────────────────────────────────

  it('selectedProject returns the matching CLARISA option when a project is selected', async () => {
    mockService.list.mockResolvedValue(makePage([]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);

    component.openCreateDialog();
    await fixture.whenStable();
    await delayMs(0);

    component.selectedProjectId.set(22);

    expect(component.selectedProject()).toEqual(CLARISA_OPTIONS[0]);
  });

  it('selectedProject returns null when no project is selected', async () => {
    mockService.list.mockResolvedValue(makePage([]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);

    component.openCreateDialog();

    expect(component.selectedProject()).toBeNull();
  });

  // ── R-BPF-003: CLARISA picker filterBy client-side search (K-004 / KZ-001) ──

  describe('R-BPF-003: CLARISA picker filterBy client-side search', () => {
    // 255-character full_name fixture pinned to measured maximum (KZ-001)
    const FULL_NAME_255 =
      'Alliance Bioversity-CIAT Global Research Program on Sustainable Agriculture and Climate Resilient Crops with Integrated Pest Management, Advanced Genomic Breeding, Multi-Location Yield Trials, and Smallholder Farmer Technology Transfer Packages across Africa'.slice(
        0,
        255
      );

    const testClarisaOptions: ClarisaBilateralProjectOption[] = [
      {
        id: 101,
        short_name: 'A1806',
        full_name: 'WTO-Phase 1: MusaSentinel'
      },
      {
        id: 102,
        short_name: 'B-A1080',
        full_name: 'Fertilize Right Colombia'
      },
      {
        id: 103,
        short_name: 'C-A480',
        full_name: FULL_NAME_255
      },
      {
        id: 104,
        short_name: 'D-A200'
        // full_name absent
      },
      {
        id: 105,
        short_name: 'Fertilize Right Colombia',
        full_name: 'Fertilize Right Colombia',
        external_code: 'B-A1080'
      }
    ];

    it('asserts FULL_NAME_255 fixture is exactly 255 characters (KZ-001)', () => {
      expect(FULL_NAME_255.length).toBe(255);
    });

    it('survives client-side filtering when searching by full_name, short_name, and external_code (R-BPF-003 / D-2)', async () => {
      const { Select } = await import('primeng/select');

      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);

      component.openCreateDialog();
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);

      const selects = fixture.debugElement.queryAll(d => d.componentInstance instanceof Select);
      const inst = selects.map(s => s.componentInstance as Select).find(i => i.inputId === 'bilMapClarisaPicker');
      expect(inst).toBeDefined();

      inst!.options = testClarisaOptions;

      // 1. Search by name term "musasentinel" -> matches A1806
      inst!._filterValue.set('musasentinel');
      const visibleByName = inst!.visibleOptions();
      expect(visibleByName.map((o: ClarisaBilateralProjectOption) => o.short_name)).toEqual(['A1806']);

      // 2. Search by name term "fertilize" (case-insensitive) -> matches B-A1080 and id 105
      inst!._filterValue.set('fertilize');
      const visibleByFertilize = inst!.visibleOptions();
      expect(visibleByFertilize.map((o: ClarisaBilateralProjectOption) => o.id)).toEqual([102, 105]);

      // 3. Search by code term "A1806" -> matches A1806
      inst!._filterValue.set('A1806');
      const visibleByCode = inst!.visibleOptions();
      expect(visibleByCode.map((o: ClarisaBilateralProjectOption) => o.short_name)).toEqual(['A1806']);

      // 4. Search by code term "D-A200" on option without full_name -> does not throw, matches
      inst!._filterValue.set('D-A200');
      const visibleWithoutFullName = inst!.visibleOptions();
      expect(visibleWithoutFullName.map((o: ClarisaBilateralProjectOption) => o.short_name)).toEqual(['D-A200']);

      // 5. Search by term from 255-character name -> matches C-A480
      inst!._filterValue.set('bioversity');
      const visibleByLongName = inst!.visibleOptions();
      expect(visibleByLongName.map((o: ClarisaBilateralProjectOption) => o.short_name)).toEqual(['C-A480']);

      // 6. Search by external_code "B-A1080" when short_name and full_name are project name -> matches id 105 (and short_name B-A1080 on 102)
      inst!._filterValue.set('B-A1080');
      const visibleByExternalCode = inst!.visibleOptions();
      expect(visibleByExternalCode.map((o: ClarisaBilateralProjectOption) => o.id)).toEqual([102, 105]);

      // 7. Search by external_code lowercase "b-a1080" -> matches id 102 and 105
      inst!._filterValue.set('b-a1080');
      const visibleByExternalCodeLower = inst!.visibleOptions();
      expect(visibleByExternalCodeLower.map((o: ClarisaBilateralProjectOption) => o.id)).toEqual([102, 105]);
    });
  });

  // ── R-BPF-004 / R-BPF-005: clarisaOptionLabel helper ────────────────────────

  describe('clarisaOptionLabel helper (R-BPF-004 / R-BPF-005)', () => {
    const FULL_NAME_255 =
      'Alliance Bioversity-CIAT Global Research Program on Sustainable Agriculture and Climate Resilient Crops with Integrated Pest Management, Advanced Genomic Breeding, Multi-Location Yield Trials, and Smallholder Farmer Technology Transfer Packages across Africa'.slice(
        0,
        255
      );

    it('returns "short_name — full_name" when both are present and differ', () => {
      const opt: ClarisaBilateralProjectOption = {
        id: 101,
        short_name: 'A1806',
        full_name: 'WTO-Phase 1: MusaSentinel'
      };
      expect(component.clarisaOptionLabel(opt)).toBe('A1806 — WTO-Phase 1: MusaSentinel');
    });

    it('returns the title once when short_name equals full_name (R-BPF-004 de-duplication)', () => {
      // Mandatory input (a) from bug report
      const optFertilize: ClarisaBilateralProjectOption = {
        id: 102,
        short_name: 'Fertilize Right Colombia',
        full_name: 'Fertilize Right Colombia'
      };
      expect(component.clarisaOptionLabel(optFertilize)).toBe('Fertilize Right Colombia');

      const optSemillas: ClarisaBilateralProjectOption = {
        id: 103,
        short_name: 'Semillas del Futuro - AGROSAVIA',
        full_name: 'Semillas del Futuro - AGROSAVIA'
      };
      expect(component.clarisaOptionLabel(optSemillas)).toBe('Semillas del Futuro - AGROSAVIA');

      const optAtlas: ClarisaBilateralProjectOption = {
        id: 104,
        short_name: 'BMGF-Adaptation Atlas: Refinement and Transition',
        full_name: 'BMGF-Adaptation Atlas: Refinement and Transition'
      };
      expect(component.clarisaOptionLabel(optAtlas)).toBe('BMGF-Adaptation Atlas: Refinement and Transition');
    });

    it('de-duplicates case-insensitively and ignores surrounding whitespace (R-BPF-004)', () => {
      const optWhitespace: ClarisaBilateralProjectOption = {
        id: 105,
        short_name: '  fertilize right colombia  ',
        full_name: 'Fertilize Right Colombia'
      };
      expect(component.clarisaOptionLabel(optWhitespace)).toBe('Fertilize Right Colombia');

      const optCase: ClarisaBilateralProjectOption = {
        id: 106,
        short_name: 'A1806',
        full_name: '  a1806  '
      };
      expect(component.clarisaOptionLabel(optCase)).toBe('a1806');
    });

    it('prefers external_code over short_name as the code (R-BPF-004)', () => {
      // Mandatory input (b) from bug report
      const optWithExternalCode: ClarisaBilateralProjectOption = {
        id: 107,
        short_name: 'Fertilize Right Colombia',
        full_name: 'Fertilize Right Colombia',
        external_code: 'B-A1080'
      };
      expect(component.clarisaOptionLabel(optWithExternalCode)).toBe('B-A1080 — Fertilize Right Colombia');

      const optCustomCode: ClarisaBilateralProjectOption = {
        id: 108,
        short_name: 'A1806',
        full_name: 'WTO-Phase 1: MusaSentinel',
        external_code: 'C-A480'
      };
      expect(component.clarisaOptionLabel(optCustomCode)).toBe('C-A480 — WTO-Phase 1: MusaSentinel');
    });

    it('de-duplicates when external_code equals full_name (R-BPF-004)', () => {
      const optCodeEqualsName: ClarisaBilateralProjectOption = {
        id: 109,
        short_name: 'A1806',
        full_name: 'Fertilize Right Colombia',
        external_code: 'Fertilize Right Colombia'
      };
      expect(component.clarisaOptionLabel(optCodeEqualsName)).toBe('Fertilize Right Colombia');
    });

    it('renders external_code alone when full_name is absent or empty (R-BPF-004)', () => {
      const optNoFullName: ClarisaBilateralProjectOption = {
        id: 110,
        short_name: 'Fertilize Right Colombia',
        external_code: 'B-A1080'
      };
      expect(component.clarisaOptionLabel(optNoFullName)).toBe('B-A1080');

      const optEmptyFullName: ClarisaBilateralProjectOption = {
        id: 111,
        short_name: 'Fertilize Right Colombia',
        full_name: '',
        external_code: 'B-A1080'
      };
      expect(component.clarisaOptionLabel(optEmptyFullName)).toBe('B-A1080');

      const optWhitespaceFullName: ClarisaBilateralProjectOption = {
        id: 112,
        short_name: 'Fertilize Right Colombia',
        full_name: '   ',
        external_code: 'B-A1080'
      };
      expect(component.clarisaOptionLabel(optWhitespaceFullName)).toBe('B-A1080');
    });

    it('falls back to short_name when external_code is whitespace-only or empty (R-BPF-004)', () => {
      const optEmptyExternal: ClarisaBilateralProjectOption = {
        id: 113,
        short_name: 'A1806',
        full_name: 'WTO-Phase 1: MusaSentinel',
        external_code: ''
      };
      expect(component.clarisaOptionLabel(optEmptyExternal)).toBe('A1806 — WTO-Phase 1: MusaSentinel');

      const optWhitespaceExternal: ClarisaBilateralProjectOption = {
        id: 114,
        short_name: 'A1806',
        full_name: 'WTO-Phase 1: MusaSentinel',
        external_code: '   '
      };
      expect(component.clarisaOptionLabel(optWhitespaceExternal)).toBe('A1806 — WTO-Phase 1: MusaSentinel');

      const optWhitespaceExternalDeDupe: ClarisaBilateralProjectOption = {
        id: 115,
        short_name: 'Fertilize Right Colombia',
        full_name: 'Fertilize Right Colombia',
        external_code: '   '
      };
      expect(component.clarisaOptionLabel(optWhitespaceExternalDeDupe)).toBe('Fertilize Right Colombia');
    });

    it('returns just "short_name" when full_name is absent / undefined', () => {
      const opt: ClarisaBilateralProjectOption = {
        id: 104,
        short_name: 'D-A200'
      };
      expect(component.clarisaOptionLabel(opt)).toBe('D-A200');
    });

    it('returns just "short_name" when full_name is an empty string', () => {
      const opt: ClarisaBilateralProjectOption = {
        id: 105,
        short_name: 'B-A1080',
        full_name: ''
      };
      expect(component.clarisaOptionLabel(opt)).toBe('B-A1080');
    });

    it('returns just "short_name" when full_name is whitespace only', () => {
      const opt: ClarisaBilateralProjectOption = {
        id: 106,
        short_name: 'B-A1080',
        full_name: '   '
      };
      expect(component.clarisaOptionLabel(opt)).toBe('B-A1080');
    });

    it('handles a 255-character full_name correctly (KZ-001 / R-BPF-005)', () => {
      const opt: ClarisaBilateralProjectOption = {
        id: 103,
        short_name: 'C-A480',
        full_name: FULL_NAME_255
      };
      const label = component.clarisaOptionLabel(opt);
      expect(label).toBe(`C-A480 — ${FULL_NAME_255}`);
      expect(label.startsWith('C-A480 — ')).toBe(true);
    });

    it('never renders the literal "undefined", "null", or a bare trailing separator', () => {
      const optWithoutName: ClarisaBilateralProjectOption = { id: 107, short_name: 'A1806' };
      const label = component.clarisaOptionLabel(optWithoutName);

      expect(label).not.toContain('undefined');
      expect(label).not.toContain('null');
      expect(label.endsWith(' — ')).toBe(false);
      expect(label.endsWith('—')).toBe(false);
    });

    it('returns empty string when opt is nullish', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(component.clarisaOptionLabel(null as any)).toBe('');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(component.clarisaOptionLabel(undefined as any)).toBe('');
    });
  });

  // ── Automapper & DERIVED source tests (S2 — T-06) ──────────────────────────

  describe('Automapper integration (T-06)', () => {
    it('supports DERIVED source in SOURCE_OPTIONS and sourceLabel', () => {
      const derivedOpt = component.sourceOptions.find(opt => opt.value === 'DERIVED');
      expect(derivedOpt).toEqual({ label: 'Derived', value: 'DERIVED' });
      expect(component.sourceLabel('DERIVED')).toBe('Derived');
    });

    it('opens automapper dialog when openAutomapperDialog is called', () => {
      expect(component.automapperDialogOpen()).toBe(false);
      component.openAutomapperDialog();
      expect(component.automapperDialogOpen()).toBe(true);
    });

    it('reloads mapping list and refreshes coverage strip when automapper run is applied (Issue 2)', async () => {
      mockService.list.mockResolvedValue(makePage([makeRow()]));
      mockService.getCoverage.mockResolvedValue({ mapped: 6, pending: 192, reachable: 198 });

      fixture.detectChanges();
      await fixture.whenStable();
      mockService.getCoverage.mockClear();

      component.onAutomapperApplied();
      await fixture.whenStable();

      expect(mockService.list).toHaveBeenCalled();
      expect(mockService.getCoverage).toHaveBeenCalled();
    });

    it('renders the mapping list table successfully even when coverage service errors (Hard Requirement 4)', async () => {
      // Coverage returns null (error state)
      mockService.getCoverage.mockResolvedValue(null);
      // Main table list succeeds
      const rows = [makeRow({ id: 10, agresso_agreement_id: 'A511' })];
      mockService.list.mockResolvedValue(makePage(rows));

      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
      fixture.detectChanges();

      // Main table data loaded and rendered
      expect(component.rows().length).toBe(1);
      expect(component.loadError()).toBe(false);
      expect(mockService.list).toHaveBeenCalled();

      // Coverage strip child component receives error but does NOT throw or hide parent table
      const table = fixture.nativeElement.querySelector('[data-testid="mappings-table"]');
      expect(table).not.toBeNull();
    });
  });

  // ── UI Refinements (2026-08 — R-BIL-UI-001, R-BIL-UI-002, R-BIL-UI-003) ───

  describe('Bilateral Mapping UI Refinements (2026-08)', () => {
    it('R-BIL-UI-001 — renders Auto-map and New mapping buttons side-by-side in header', async () => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();

      const root: HTMLElement = fixture.nativeElement;
      const automapHost = root.querySelector('[data-testid="header-automap-btn"]');
      const newMappingHost = root.querySelector('[data-testid="new-mapping-btn"]');

      expect(automapHost).not.toBeNull();
      expect(newMappingHost).not.toBeNull();

      // Clicking header-automap-btn opens automapper dialog
      expect(component.automapperDialogOpen()).toBe(false);
      const btnToClick = (automapHost?.querySelector('button') ?? automapHost) as HTMLElement;
      btnToClick.click();
      fixture.detectChanges();
      expect(component.automapperDialogOpen()).toBe(true);
    });

    it('R-BIL-UI-002 — renders Help (?) button with popover explaining module and active phase', async () => {
      mockService.list.mockResolvedValue(makePage([]));
      fixture.detectChanges();
      await fixture.whenStable();

      const root: HTMLElement = fixture.nativeElement;
      const helpBtn = (root.querySelector('[data-testid="help-popover-btn"] button') ??
        root.querySelector('[data-testid="help-popover-btn"]')) as HTMLElement;
      expect(helpBtn).not.toBeNull();
      expect(helpBtn.getAttribute('aria-label') ?? helpBtn.parentElement?.getAttribute('aria-label')).toBe('About Bilateral Project Mapping');

      // Click to open popover
      helpBtn.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const popoverContent =
        document.querySelector('[data-testid="help-popover-content"]') ?? root.querySelector('[data-testid="help-popover-content"]');
      expect(popoverContent).not.toBeNull();
      expect(popoverContent?.textContent).toContain('About Bilateral Project Mapping');
      expect(popoverContent?.textContent).not.toContain('Phase');
      expect(popoverContent?.textContent).toContain('CLARISA');
      expect(popoverContent?.textContent).toContain('AGRESSO');
    });

    it('R-BIL-UI-003 — table headers explicitly display Agreement ID (AGRESSO) and CLARISA Project (Bilateral)', async () => {
      mockService.list.mockResolvedValue(makePage([makeRow()]));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      const tableHeaders = Array.from(root.querySelectorAll('thead th')).map(th => th.textContent?.trim());

      expect(tableHeaders.some(h => h?.includes('Agreement ID (AGRESSO)'))).toBe(true);
      expect(tableHeaders.some(h => h?.includes('CLARISA Project (Bilateral)'))).toBe(true);

      const lastUpdated = tableHeaders.findIndex(h => h?.includes('Last Updated'));
      const year = tableHeaders.findIndex(h => h?.trim().startsWith('Year'));
      const actions = tableHeaders.findIndex(h => h?.includes('Actions'));
      expect(year).toBeGreaterThan(lastUpdated);
      expect(actions).toBeGreaterThan(year);

      const yearCell = root.querySelector('[data-testid="year-cell"]');
      expect(yearCell?.textContent?.trim()).toBe(String(makeRow().reporting_year));
    });
  });

  // ── R-APM-007: year comes from coverage, never a template literal ────────

  it('R-APM-007 — header and help show the year emitted after coverage loads, never a literal', async () => {
    let resolveCoverage: (
      value: {
        reporting_year: number;
        mapped: number;
        pending: number;
        inactive: number;
        reachable: number;
      } | null
    ) => void = () => {};
    mockService.getCoverage.mockReturnValue(
      new Promise(resolve => {
        resolveCoverage = resolve;
      })
    );
    mockService.list.mockResolvedValue(makePage([]));

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const helpBtn = (root.querySelector('[data-testid="help-popover-btn"] button') ??
      root.querySelector('[data-testid="help-popover-btn"]')) as HTMLElement;
    helpBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const readHelp = (): string => {
      const node = document.querySelector('[data-testid="help-popover-content"]') ?? root.querySelector('[data-testid="help-popover-content"]');
      return node?.textContent ?? '';
    };

    // KZ-015: coverage has not resolved, so the emitted year is not on screen yet.
    expect(readHelp()).not.toContain('2027');
    expect(root.querySelector('[data-testid="reporting-year-badge"]')).toBeNull();

    resolveCoverage({ reporting_year: 2027, mapped: 1, pending: 0, inactive: 0, reachable: 1 });
    await fixture.whenStable();
    fixture.detectChanges();

    const badge = root.querySelector('[data-testid="reporting-year-badge"]');
    expect(badge?.textContent?.trim()).toBe('2027');
    expect(readHelp()).toContain('2027');
    expect(readHelp()).not.toContain('Phase 2026');
  });

  // ── Coverage completion: edge branches ────────────────────────────────────

  describe('edge branches (coverage completion)', () => {
    beforeEach(() => {
      mockService.list.mockResolvedValue(makePage([makeRow()]));
    });

    async function init(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      await delayMs(0);
    }

    it('exposes legacy activeFilter / activeOptions aliases', () => {
      expect(component.activeFilter).toBe(component.statusFilter);
      expect(component.activeOptions).toBe(component.statusOptions);
    });

    it('selectedProject is null when the selected id is not in clarisaOptions', () => {
      component.clarisaOptions.set(CLARISA_OPTIONS);
      component.selectedProjectId.set(12345);
      expect(component.selectedProject()).toBeNull();
      component.selectedProjectId.set(22);
      expect(component.selectedProject()?.short_name).toBe('ACIAR');
    });

    it('canSave is false in edit mode when there is no snapshot', () => {
      component.dialogMode.set('edit');
      expect(component['editSnapshot']).toBeNull();
      expect(component.canSave()).toBe(false);
    });

    it('onSearchInput debounces and applies the term, resetting to page 1', async () => {
      await init();
      mockService.list.mockClear();
      component.page.set(3);
      component.onSearchInput('aciar');
      await delayMs(350);
      expect(component.search()).toBe('aciar');
      expect(component.page()).toBe(1);
      expect(mockService.list.mock.calls[0][0]).toMatchObject({ search: 'aciar', page: 1 });
    });

    it('onClarisaFilter with empty term loads options without a query', async () => {
      await init();
      mockService.loadClarisaProjectOptions.mockClear();
      component.onClarisaFilter('');
      await delayMs(350);
      expect(mockService.loadClarisaProjectOptions).toHaveBeenCalledWith(undefined);
      expect(component.clarisaOptions()).toEqual(CLARISA_OPTIONS);
      expect(component.clarisaOptionsLoading()).toBe(false);
    });

    it('onClarisaFilter with a term forwards it; nullish term is coerced to empty', async () => {
      await init();
      mockService.loadClarisaProjectOptions.mockClear();
      component.onClarisaFilter('usa');
      await delayMs(350);
      expect(mockService.loadClarisaProjectOptions).toHaveBeenCalledWith('usa');
      component.onClarisaFilter(null as unknown as string);
      await delayMs(350);
      expect(mockService.loadClarisaProjectOptions).toHaveBeenLastCalledWith(undefined);
    });

    it('onAgressoFilter coerces a nullish term to empty', async () => {
      await init();
      mockService.loadAgressoOptions.mockClear();
      component.onAgressoFilter(null as unknown as string);
      await delayMs(350);
      expect(mockService.loadAgressoOptions).toHaveBeenCalledWith(undefined);
    });

    it('onActiveFilterChange maps "active" to "mapped" and passes other values through', async () => {
      await init();
      component.onActiveFilterChange('active');
      expect(component.statusFilter()).toBe('mapped');
      component.onActiveFilterChange('all');
      expect(component.statusFilter()).toBe('all');
    });

    it('onPageChange converts the zero-based page and defaults a missing page to 1', async () => {
      await init();
      component.onPageChange({ page: 2 });
      expect(component.page()).toBe(3);
      component.onPageChange({});
      expect(component.page()).toBe(1);
    });

    it('onSort ignores events without data, field or order', () => {
      const data = [makeRow({ id: 2 }), makeRow({ id: 1 })];
      component.onSort({ field: 'id', order: 1 });
      component.onSort({ data, order: 1 });
      component.onSort({ data, field: 'id' });
      expect(data.map(r => r.id)).toEqual([2, 1]);
    });

    it('onSort sorts, treats null values as empty strings and returns 0 for ties', () => {
      const data = [
        makeRow({ id: 1, notes: 'b' }),
        makeRow({ id: 2, notes: null }),
        makeRow({ id: 3, notes: null }),
        makeRow({ id: 4, notes: 'A' })
      ];
      component.onSort({ data, field: 'notes', order: 1 });
      expect(data.map(r => r.id)).toEqual([2, 3, 4, 1]);
      component.onSort({ data, field: 'notes', order: -1 });
      expect(data.map(r => r.id)).toEqual([1, 4, 2, 3]);
    });

    it('openMapDialogForPending drops placeholder / derived / empty agreement ids', () => {
      component.openMapDialogForPending(makeRow({ agresso_agreement_id: '—' }));
      expect(component.selectedAgreement()).toBeNull();
      component.openMapDialogForPending(makeRow({ agresso_agreement_id: 'Derived from X' }));
      expect(component.selectedAgreement()).toBeNull();
      component.openMapDialogForPending(makeRow({ agresso_agreement_id: '' }));
      expect(component.selectedAgreement()).toBeNull();
      component.openMapDialogForPending(makeRow({ agresso_agreement_id: 'A511' }));
      expect(component.selectedAgreement()).toBe('A511');
      expect(component.selectedProjectId()).toBe(22);
    });

    it('openEditDialog uses an empty string when the row has no notes', () => {
      component.openEditDialog(makeRow({ notes: null }));
      expect(component.notes()).toBe('');
      expect(component['editSnapshot']).toEqual({ clarisa_project_id: 22, notes: '' });
    });

    it('onNotesInput keeps short values untouched', () => {
      component.onNotesInput('short');
      expect(component.notes()).toBe('short');
    });

    it('clarisaOptionLabel returns the title when there is no code', () => {
      const opt = { id: 5, short_name: '', full_name: 'Only Title' } as ClarisaBilateralProjectOption;
      expect(component.clarisaOptionLabel(opt)).toBe('Only Title');
    });

    it('onSave does nothing when canSave is false', async () => {
      await component.onSave();
      expect(mockService.create).not.toHaveBeenCalled();
      expect(mockService.update).not.toHaveBeenCalled();
      expect(component.saving()).toBe(false);
    });

    it('handleCreate returns early when the form selection is incomplete', async () => {
      component.selectedAgreement.set(null);
      component.selectedProjectId.set(null);
      await component['handleCreate']();
      expect(mockService.create).not.toHaveBeenCalled();
    });

    it('create failure without a message surfaces the generic error', async () => {
      mockService.create.mockResolvedValue({ ok: false, status: 500, message: '' });
      component.openCreateDialog();
      component.selectedAgreement.set('A511');
      component.selectedProjectId.set(22);
      await component.onSave();
      expect(component.saveError()).toBe('An error occurred. Please try again.');
      expect(component.dialogOpen()).toBe(true);
    });

    it('deactivate failure without a message keeps the dialog open with the generic save error', async () => {
      expect(component.dialogOpen()).toBe(false);
      mockService.deactivate.mockResolvedValue({ ok: false, status: 500, message: '' });
      component.openEditDialog(makeRow({ id: 7, is_active: true }));
      component.onStatusToggle(false);
      component.justification.set('Contract closed');
      await component.onSave();
      const alert = mockActions.showGlobalAlert.mock.calls[0][0] as GlobalAlert;
      alert.confirmCallback?.event?.();
      await fixture.whenStable();
      await delayMs(0);

      expect(component.saveError()).toBe('An error occurred. Please try again.');
      expect(component.dialogOpen()).toBe(true);
      expect(mockActions.showToast).not.toHaveBeenCalled();
    });

    it('deactivate failure without a message shows the generic save error', async () => {
      mockService.deactivate.mockResolvedValue({ ok: false, status: 500, message: '' });
      await component['applyStatusChange']({ id: 9, agreementId: 'A9', target: 'deactivate', justification: 'Closed' });
      expect(mockService.deactivate).toHaveBeenCalledWith(9, 'Closed');
      expect(component.saveError()).toBe('An error occurred. Please try again.');
      expect(component.saving()).toBe(false);
    });

    it('handleUpdate returns early without an editing id or snapshot', async () => {
      await component['handleUpdate']();
      expect(mockService.update).not.toHaveBeenCalled();
      component.editingId.set(7);
      await component['handleUpdate']();
      expect(mockService.update).not.toHaveBeenCalled();
    });

    it('update sends only notes and tracks an empty project id when the project is cleared', async () => {
      mockService.update.mockResolvedValue({ ok: true, data: null });
      component.openEditDialog(makeRow({ id: 9, notes: 'old' }));
      component.selectedProjectId.set(null);
      component.notes.set(' new ');
      await component.onSave();
      expect(mockService.update).toHaveBeenCalledWith(9, { notes: 'new' });
      expect(mockClarity.trackEvent).toHaveBeenCalledWith('bilateral.mapping.updated', {
        mapping_id: 9,
        clarisa_project_id: ''
      });
    });

    it('update failure without a message surfaces the generic error', async () => {
      mockService.update.mockResolvedValue({ ok: false, status: 400, message: '' });
      component.openEditDialog(makeRow({ id: 9, notes: 'old' }));
      component.notes.set('changed');
      await component.onSave();
      expect(component.saveError()).toBe('An error occurred. Please try again.');
    });
  });

  // ── R-MFE-009: Export to Excel ────────────────────────────────────────────

  async function buildPage(): Promise<void> {
    mockService.list.mockResolvedValue(makePage([]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
  }

  it('sends the Search, Status and Source changed after the page is built, and omits all (R-MFE-009 AC.1)', async () => {
    await buildPage();
    expect(component.search()).toBe('');
    expect(component.statusFilter()).toBe('all');
    expect(component.sourceFilter()).toBe('all');

    component.search.set('rice systems');
    component.statusFilter.set('inactive');
    component.sourceFilter.set('DERIVED');
    await component.exportToExcel();

    expect(mockService.exportXlsx).toHaveBeenCalledTimes(1);
    expect(mockService.exportXlsx).toHaveBeenCalledWith({
      search: 'rice systems',
      status: 'inactive',
      source: 'DERIVED'
    });

    mockService.exportXlsx.mockClear();
    component.search.set('   ');
    component.statusFilter.set('all');
    component.sourceFilter.set('all');
    await component.exportToExcel();

    expect(mockService.exportXlsx).toHaveBeenCalledTimes(1);
    expect(mockService.exportXlsx).toHaveBeenCalledWith({});
  });

  it('starts one export when the button is pressed twice while the first is pending (R-MFE-009 AC.2)', async () => {
    await buildPage();
    let resolveExport: (value: unknown) => void = () => undefined;
    mockService.exportXlsx.mockReturnValue(
      new Promise(resolve => {
        resolveExport = resolve;
      })
    );

    const first = component.exportToExcel();
    const second = component.exportToExcel();
    expect(mockService.exportXlsx).toHaveBeenCalledTimes(1);
    expect(component.exporting()).toBe(true);

    fixture.detectChanges();
    const button = exportButton(fixture.nativeElement);
    expect(button.disabled).toBe(true);

    resolveExport({
      ok: true,
      data: { blob: new Blob(['x']), headers: new HttpHeaders() }
    });
    await first;
    await second;
    expect(mockService.exportXlsx).toHaveBeenCalledTimes(1);
    expect(component.exporting()).toBe(false);
  });

  it('downloads the name from Content-Disposition, and falls back in UTC with and without the year (R-MFE-005)', async () => {
    await buildPage();

    mockService.exportXlsx.mockResolvedValue({
      ok: true,
      data: {
        blob: new Blob(['server']),
        headers: new HttpHeaders({ 'Content-Disposition': 'attachment; filename="From_Server.xlsx"' })
      }
    });
    await component.exportToExcel();
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'From_Server.xlsx');

    jest.useFakeTimers({ doNotFake: ['setTimeout', 'setInterval', 'queueMicrotask', 'nextTick'] });
    jest.setSystemTime(new Date('2026-10-20T02:30:00.000Z'));
    try {
      (downloadBlob as jest.Mock).mockClear();
      component.reportingYear.set(2026);
      mockService.exportXlsx.mockResolvedValue({
        ok: true,
        data: { blob: new Blob(['fallback']), headers: new HttpHeaders() }
      });
      await component.exportToExcel();
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'Bilateral_Mapping_2026_20261020.xlsx');

      (downloadBlob as jest.Mock).mockClear();
      component.reportingYear.set(null);
      await component.exportToExcel();
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'Bilateral_Mapping_20261020.xlsx');
    } finally {
      jest.useRealTimers();
    }
  });

  it('places an outlined Export to Excel button to the left of Auto-map', async () => {
    await buildPage();
    const root: HTMLElement = fixture.nativeElement;
    const exportHost = root.querySelector('[data-testid="header-export-btn"]') as HTMLElement;
    const autoMapHost = root.querySelector('[data-testid="header-automap-btn"]') as HTMLElement;
    const exportBtn = exportButton(root);
    expect(exportHost).not.toBeNull();
    expect(exportBtn.textContent).toContain('Export to Excel');
    expect(exportBtn.className).toContain('p-button-outlined');
    expect(exportBtn.getAttribute('aria-label')).toBe('Export to Excel');
    expect(exportHost.compareDocumentPosition(autoMapHost) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // ── R-MFE-010: Inactive badge tooltip ─────────────────────────────────────

  it('shows the status-change icon only on Inactive rows, with a name and tabindex (R-MFE-010 AC.1 AC.2)', async () => {
    mockService.list.mockResolvedValue(
      makePage([
        makeRow({ id: 1, mapping_status: 'Mapped', is_active: true }),
        makeRow({ id: 2, mapping_status: 'Pending', is_active: true, source: 'UNMAPPED' }),
        makeRow({ id: 3, mapping_status: 'Inactive', is_active: false })
      ])
    );
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const icons = fixture.nativeElement.querySelectorAll('[data-testid="inactive-status-help"]');
    expect(icons.length).toBe(1);
    expect(icons[0].getAttribute('tabindex')).toBe('0');
    expect(icons[0].getAttribute('aria-label')).toBe('Last status change');
    expect(icons[0].className).toContain('pi-question-circle');

    const tooltip = fixture.debugElement.query(By.css('[data-testid="inactive-status-help"]')).injector.get(Tooltip);
    expect(tooltip.tooltipEvent).toBe('both');
    expect(tooltip.escape).toBe(true);
  });

  it('lists every status-change value when all three exist, and only the present ones otherwise (R-MFE-010)', async () => {
    const full = makeRow({
      id: 3,
      mapping_status: 'Inactive',
      is_active: false,
      status_justification: 'Contract closed',
      status_changed_by: 9,
      status_changed_by_name: 'Ada Lovelace',
      status_changed_at: '2019-06-01T00:00:00.000Z'
    });
    mockService.list.mockResolvedValue(makePage([full]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const fullText = 'Justification: Contract closed\nUser: Ada Lovelace\nDate: 01/06/2019 at 12:00 am (UTC)';
    const tooltip = fixture.debugElement.query(By.css('[data-testid="inactive-status-help"]')).injector.get(Tooltip);
    expect(tooltip.content).toBe(fullText);
    expect(component.statusChangeTooltip(full)).toBe(fullText);

    const partial = makeRow({
      id: 4,
      mapping_status: 'Inactive',
      is_active: false,
      status_justification: null,
      status_changed_by: null,
      status_changed_by_name: null,
      status_changed_at: '2019-06-01T00:00:00.000Z'
    });
    component.rows.set([partial]);
    fixture.detectChanges();
    const partialText = 'Date: 01/06/2019 at 12:00 am (UTC)';
    const partialTooltip = fixture.debugElement.query(By.css('[data-testid="inactive-status-help"]')).injector.get(Tooltip);
    expect(partialTooltip.content).toBe(partialText);
    expect(partialText).not.toContain('null');
    expect(partialText).not.toContain('undefined');
    expect(partialText).not.toContain('User:');
    expect(partialText).not.toContain('Justification:');
  });

  /** Seeded `date-format` app_config shape (locale en-US, Europe/Paris, DMY, AUTO_TZ_ABBR). */
  const APP_DATE_FORMAT: DateFormatJsonValue = {
    locale: 'en-US',
    timezone: { iana: 'Europe/Paris', displayName: 'CET', abbreviationMode: 'AUTO' },
    date: {
      style: 'numeric',
      order: 'DMY',
      separator: '/',
      twoDigitDay: true,
      twoDigitMonth: true,
      fourDigitYear: true,
      monthName: { enabled: false, format: 'long', uppercase: true }
    },
    time: { hour12: true, twoDigitMinute: true },
    display: {
      order: 'DATE_TIME',
      separator: ' at ',
      suffix: { enabled: true, style: 'AUTO_TZ_ABBR', fallback: 'CET', wrap: 'PAREN' }
    }
  };

  it('formats the Inactive tooltip date with the configured date format (R-MFE-010)', async () => {
    dateFormatConfig.config.set(APP_DATE_FORMAT);
    const full = makeRow({
      id: 3,
      mapping_status: 'Inactive',
      is_active: false,
      status_justification: 'Contract closed',
      status_changed_by: 9,
      status_changed_by_name: 'Ada Lovelace',
      status_changed_at: '2019-06-01T00:00:00.000Z'
    });
    mockService.list.mockResolvedValue(makePage([full]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const fullText = 'Justification: Contract closed\nUser: Ada Lovelace\nDate: 01/06/2019 at 2:00 AM (CEST)';
    const tooltip = fixture.debugElement.query(By.css('[data-testid="inactive-status-help"]')).injector.get(Tooltip);
    expect(tooltip.content).toBe(fullText);
    expect(component.statusChangeTooltip(full)).toBe(fullText);
  });

  it('falls back to the UTC display when the date-format config is null (R-MFE-010)', async () => {
    dateFormatConfig.config.set(null);
    const full = makeRow({
      id: 3,
      mapping_status: 'Inactive',
      is_active: false,
      status_justification: 'Contract closed',
      status_changed_by_name: 'Ada Lovelace',
      status_changed_at: '2019-06-01T00:00:00.000Z'
    });
    mockService.list.mockResolvedValue(makePage([full]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const fullText = 'Justification: Contract closed\nUser: Ada Lovelace\nDate: 01/06/2019 at 12:00 am (UTC)';
    const tooltip = fixture.debugElement.query(By.css('[data-testid="inactive-status-help"]')).injector.get(Tooltip);
    expect(tooltip.content).toBe(fullText);
    expect(fullText).not.toContain('2019-06-01T00:00:00.000Z');
  });

  it('omits the Date line when the timestamp cannot be formatted (R-MFE-010 partial data)', async () => {
    dateFormatConfig.config.set(APP_DATE_FORMAT);
    const row = makeRow({
      id: 5,
      mapping_status: 'Inactive',
      is_active: false,
      status_justification: 'Contract closed',
      status_changed_by_name: null,
      status_changed_at: 'not-a-date'
    });
    mockService.list.mockResolvedValue(makePage([row]));
    fixture.detectChanges();
    await fixture.whenStable();
    await delayMs(0);
    fixture.detectChanges();

    const tooltip = fixture.debugElement.query(By.css('[data-testid="inactive-status-help"]')).injector.get(Tooltip);
    expect(tooltip.content).toBe('Justification: Contract closed');
    expect(tooltip.content).not.toContain('Date:');
  });
});

describe('Bilateral mapping export toasts through the real interceptor (R-MFE-009 AC.3)', () => {
  let fixture: ComponentFixture<BilateralMappingComponent>;
  let component: BilateralMappingComponent;
  let http: HttpTestingController;
  let actions: { showToast: jest.Mock; showGlobalAlert: jest.Mock };

  const envelopeBlob = (body: unknown): Blob => new Blob([JSON.stringify(body)], { type: 'application/json' });

  beforeEach(async () => {
    TestBed.resetTestingModule();
    actions = { showToast: jest.fn(), showGlobalAlert: jest.fn() };
    await TestBed.configureTestingModule({
      imports: [BilateralMappingComponent],
      providers: [
        provideNoopAnimations(),
        provideHttpClient(withInterceptors([httpErrorInterceptor])),
        provideHttpClientTesting(),
        BilateralMappingService,
        ApiService,
        ToPromiseService,
        { provide: ActionsService, useValue: actions },
        { provide: ClarityService, useValue: { trackEvent: jest.fn() } },
        {
          provide: CacheService,
          useValue: {
            isLoggedIn: jest.fn().mockReturnValue(true),
            dataCache: jest.fn().mockReturnValue({
              user: { sec_user_id: 1, first_name: 'Ada', last_name: 'Lovelace', email: 'ada@test.com' }
            }),
            currentResultIsLoading: signal(false),
            greenChecks: signal({}),
            currentResultId: jest.fn().mockReturnValue(null),
            getCurrentNumericResultId: jest.fn().mockReturnValue(0)
          }
        },
        { provide: ControlListCacheService, useValue: {} },
        { provide: SignalEndpointService, useValue: { createEndpoint: () => ({ get: jest.fn(), post: jest.fn() }) } },
        { provide: Router, useValue: { url: '/platform/administration/bilateral-mapping' } },
        { provide: ImpersonationService, useValue: { active: jest.fn().mockReturnValue(false), end: jest.fn() } }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(BilateralMappingComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    for (const req of http.match(() => true)) {
      if (req.request.responseType === 'blob') {
        req.flush(new Blob(['{}']));
      } else {
        req.flush({});
      }
    }
    http.verify();
  });

  async function ready(): Promise<void> {
    fixture.detectChanges();
    const initial = http.match(req => !req.url.includes('reports/bilateralMapping/xlsx'));
    for (const req of initial) {
      if (req.request.url.includes('coverage')) {
        req.flush({
          data: { reporting_year: 2026, mapped: 1, pending: 0, inactive: 0, reachable: 1 },
          status: 200,
          description: 'ok',
          timestamp: '',
          path: ''
        });
      } else {
        req.flush({
          data: { items: [], meta: { total: 0, page: 1, limit: 20, totalPages: 0 } },
          status: 200,
          description: 'ok',
          timestamp: '',
          path: ''
        });
      }
    }
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function failExport(body: Blob): Promise<void> {
    const pending = component.exportToExcel();
    const exportReq = http.expectOne(req => req.url.includes('reports/bilateralMapping/xlsx'));
    exportReq.flush(body, { status: 400, statusText: 'Bad Request' });
    for (const req of http.match(req => req.url.includes('workers.dev'))) {
      req.flush({});
    }
    await pending;
    fixture.detectChanges();
  }

  it('shows exactly one toast with the string errors from the Blob envelope, and resets the button', async () => {
    await ready();
    await failExport(
      envelopeBlob({
        description: 'BadRequestException',
        status: 400,
        errors: 'Search is not valid',
        timestamp: 't',
        path: '/api/reports/bilateralMapping/xlsx'
      })
    );

    expect(actions.showToast).toHaveBeenCalledTimes(1);
    expect(actions.showToast).toHaveBeenCalledWith({
      severity: 'error',
      summary: 'Error',
      detail: 'Search is not valid'
    });
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(component.exporting()).toBe(false);
    expect(exportButton(fixture.nativeElement).disabled).toBe(false);
  });

  it('shows exactly one toast with the errors array joined, not the exception class name', async () => {
    await ready();
    await failExport(
      envelopeBlob({
        description: 'UnprocessableEntityException',
        status: 422,
        errors: ['Quota exceeded', 'Year is closed'],
        timestamp: 't',
        path: '/api/reports/bilateralMapping/xlsx'
      })
    );

    expect(actions.showToast).toHaveBeenCalledTimes(1);
    expect(actions.showToast.mock.calls[0][0].detail).toBe('Quota exceeded, Year is closed');
  });

  it('shows the fallback toast when the error body is not JSON, and resets the button', async () => {
    await ready();
    await failExport(new Blob(['<html>nope</html>'], { type: 'text/html' }));

    expect(actions.showToast).toHaveBeenCalledTimes(1);
    expect(actions.showToast).toHaveBeenCalledWith({
      severity: 'error',
      summary: 'Error',
      detail: 'The export could not be downloaded. Please try again.'
    });
    expect(component.exporting()).toBe(false);
  });
});
