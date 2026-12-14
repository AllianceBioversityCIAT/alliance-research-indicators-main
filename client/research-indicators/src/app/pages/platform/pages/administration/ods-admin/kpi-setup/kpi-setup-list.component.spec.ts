import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Select } from 'primeng/select';
import { KpiChangeEntry, KpiContext, KpiYearCount, KpiYearDetail, KpiYearView } from '@shared/interfaces/institutional-kpis.interface';
import { FrameworkContext } from '@shared/interfaces/strategy-framework.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ActionsService } from '@shared/services/actions.service';
import { ApiService } from '@shared/services/api.service';
import { exportRowsToXlsx } from '@shared/utils/xlsx-export.util';
import { LISTS_BY_KEY, OBJECTIVES, ORG_UNITS, kpiDetail } from '../../../../../../testing/kpi-editor.fixtures';
import { FRAMEWORK_VIEW, KPI_LEVEL_STRATEGIC, KPI_LEVEL_TACTICAL, kpiRow, orgUnit, yearView } from '../../../../../../testing/kpi-list.fixtures';
import { historyEntry } from '../../../../../../testing/kpi-units.fixtures';
import { KpiTableComponent } from './components/kpi-table/kpi-table.component';
import KpiSetupComponent from './kpi-setup.component';
import { KpiSetupStateService } from './kpi-setup-state.service';

// @akili-spec institutional-performance/institutional-indicators T-15 — R-KPI-018 AC.1, AC.2, AC.3; R-KPI-014; NFR-KPI-004.
// Driven through the DOM (select events, typing, clicks), not through the service (KZ-015).
// KZ-017: jsdom has no layout, no column resize and no colour, so the left bar is asserted as a state class only.

jest.mock('@shared/utils/xlsx-export.util', () => ({ exportRowsToXlsx: jest.fn().mockResolvedValue(undefined) }));

const ok = <T>(data: T): MainResponse<T> =>
  ({ data, status: 200, description: 'ok', timestamp: '', path: '', successfulRequest: true }) as MainResponse<T>;

const FRAMEWORK: FrameworkContext = {
  currentYear: 2026,
  defaultPortfolioId: 2,
  portfolios: [{ id: 2, name: 'Portfolio 2', startYear: 2026, endYear: 2030, configured: true }]
};
const KPI_CONTEXT: KpiContext = {
  currentYear: 2026,
  startYear: 2026,
  endYear: 2030,
  defaultYear: 2026,
  reportingYear: 2026,
  years: [
    { year: 2026, count: 4, phase: 'reporting' },
    { year: 2027, count: 0, phase: 'planning' }
  ]
};

const u1 = orgUnit(1, 'Africa', 'AFR');
const u2 = orgUnit(2, 'Americas', 'AME');
const person = (name: string) => ({ carnet: name, name, email: null, isActive: true });

// One field differs per row (see kpi-list.util.spec): strategic {1,3}; SMT yes {1,4}; area 2 {3,4}.
const buildRows = () => [
  kpiRow({
    code: 'KPI-10',
    indicator: { id: 110, code: '1.10', name: 'Indicator ten' },
    level: KPI_LEVEL_STRATEGIC,
    presentToSmt: true,
    units: [u1],
    owners: [person('Ana Perez')]
  }),
  kpiRow({
    code: 'KPI-2',
    indicator: { id: 102, code: '1.2', name: 'Indicator two' },
    level: KPI_LEVEL_TACTICAL,
    presentToSmt: false,
    units: [u2],
    completeness: ['Owner'],
    status: 'PUBLISHED'
  }),
  kpiRow({
    code: 'KPI-9',
    indicator: { id: 201, code: '2.1', name: 'Indicator twenty-one' },
    level: KPI_LEVEL_STRATEGIC,
    presentToSmt: null,
    units: [u1, u2],
    status: 'PUBLISHED'
  }),
  kpiRow({
    code: 'KPI-4',
    indicator: { id: 201, code: '2.1', name: 'Indicator twenty-one' },
    level: KPI_LEVEL_TACTICAL,
    presentToSmt: true,
    completeness: ['Baseline', 'Owner']
  })
];

const viewOf = (rows = buildRows()): KpiYearView =>
  yearView(2026, 'end of February 2027', rows, {
    cards: {
      kpisDefined: { count: 4, indicatorsWithKpis: 3, indicatorsWithoutKpis: 1 },
      kpisToSmt: { count: 2, indicatorsWithKpisNoneSelected: 1 },
      requiredDataMissing: { itemCount: 3, kpisAffected: 2 }
    },
    indicatorSmt: [
      { indicatorId: 110, smtCount: 1 },
      { indicatorId: 102, smtCount: 0 },
      { indicatorId: 201, smtCount: 1 }
    ]
  });

describe('KpiSetupComponent list (T-15)', () => {
  let fixture: ComponentFixture<KpiSetupComponent>;
  let api: Record<string, jest.Mock>;

  const el = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  const all = (testId: string) => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`)) as HTMLElement[];
  const flush = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
  };
  const rowCodes = () => all('kpi-code').map(node => node.textContent?.trim());
  const select = (testId: string) => fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).componentInstance as Select;
  const choose = async (testId: string, value: unknown) => {
    select(testId).onChange.emit({ originalEvent: new Event('change'), value });
    await flush();
  };
  const type = async (value: string) => {
    const input = el('kpi-search') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
  };
  const button = (testId: string) => el(testId)?.querySelector('button') as HTMLButtonElement;

  let details: Partial<KpiYearDetail>[] = [];
  const buildRowsById = new Map<number, { code: string; statement: string }>();
  let toast: jest.SpyInstance;
  const mount = async (year: KpiYearView | Promise<MainResponse<KpiYearView>> = viewOf(), context: KpiContext = KPI_CONTEXT) => {
    details = [];
    buildRowsById.clear();
    if (!(year instanceof Promise)) year.rows.forEach(row => buildRowsById.set(row.id, { code: row.code, statement: row.statement }));
    api = {
      GET_StrategyFrameworkContext: jest.fn().mockResolvedValue(ok(FRAMEWORK)),
      GET_StrategyFramework: jest.fn().mockResolvedValue(ok(FRAMEWORK_VIEW)),
      GET_InstitutionalKpiContext: jest.fn().mockResolvedValue(ok(context)),
      POST_InstitutionalKpiCarryForward: jest.fn().mockResolvedValue(ok({ copied: 4, withoutObjective: 0 })),
      GET_InstitutionalKpiHistory: jest.fn().mockResolvedValue(ok([])),
      GET_InstitutionalKpiYear: jest.fn().mockImplementation(() => (year instanceof Promise ? year : Promise.resolve(ok(year)))),
      GET_InstitutionalKpiRead: jest.fn().mockImplementation(() => Promise.resolve(ok(details))),
      PUT_InstitutionalKpiDeadline: jest.fn(),
      // The editor (T-16) reads these when a row or Add KPI opens it.
      GET_InstitutionalKpiDetail: jest.fn().mockImplementation((id: number) => {
        const row = buildRowsById.get(id);
        return Promise.resolve(ok(kpiDetail({ id, code: row?.code ?? 'KPI-0', statement: row?.statement ?? 'Statement' })));
      }),
      GET_InstitutionalKpiNextCode: jest.fn().mockResolvedValue(ok({ code: 'KPI-136' })),
      GET_ControlListValuesByKey: jest.fn().mockImplementation((key: string) => Promise.resolve(ok(LISTS_BY_KEY[key] ?? []))),
      GET_InstitutionalKpiUnits: jest.fn().mockResolvedValue(ok(ORG_UNITS)),
      GET_StrategyFrameworkObjectives: jest.fn().mockResolvedValue(ok(OBJECTIVES)),
      GET_StrategyFrameworkStaff: jest.fn().mockResolvedValue(ok([]))
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [KpiSetupComponent],
      providers: [provideNoopAnimations(), { provide: ApiService, useValue: api }]
    }).compileComponents();
    toast = jest.spyOn(TestBed.inject(ActionsService), 'showToast').mockImplementation(() => undefined);
    fixture = TestBed.createComponent(KpiSetupComponent);
    fixture.detectChanges();
    await flush();
  };

  afterEach(() => {
    fixture?.destroy();
    document.querySelectorAll('.p-select-overlay, .p-dialog-mask').forEach(node => node.remove());
    jest.clearAllMocks();
  });

  it('shows the three cards with the numbers K1 computed for the whole year', async () => {
    await mount();
    expect(el('card-defined-count')?.textContent?.trim()).toBe('4');
    expect(el('card-defined-text')?.textContent?.trim()).toBe('across 3 indicators · 1 indicator without KPIs');
    expect(el('card-smt-count')?.textContent?.trim()).toBe('2');
    expect(el('card-smt-text')?.textContent?.trim()).toBe('Strategic only, max. 2 per indicator · 1 indicator with KPIs but none selected');
    expect(el('card-missing-count')?.textContent?.trim()).toBe('3');
    expect(el('card-missing-text')?.textContent?.trim()).toBe('empty required fields in 2 KPIs');
  });

  it('keeps the deadline row above the cards and puts Portfolio and Year on the find row', async () => {
    await mount();
    const deadline = el('deadline-row') as HTMLElement;
    const cards = el('kpi-cards') as HTMLElement;
    expect(deadline.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const findLine = fixture.nativeElement.querySelector('.ods-find-line') as HTMLElement;
    expect(findLine.querySelector('[data-testid="portfolio-select"]')).not.toBeNull();
    expect(findLine.querySelector('[data-testid="year-select"]')).not.toBeNull();
    expect(deadline.contains(findLine)).toBe(false);
  });

  it('lists the rows in the natural default order and marks each row with its bar state', async () => {
    await mount();
    // Indicator 1.2, then 1.10, then 2.1 (KPI-4 before KPI-9): a lexical order would put 1.10 first.
    expect(rowCodes()).toEqual(['KPI-2', 'KPI-10', 'KPI-4', 'KPI-9']);
    expect(all('kpi-row').map(row => row.getAttribute('data-bar'))).toEqual(['missing', 'smt', 'missing', 'complete']);
    expect(el('count-line')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('KPIs · 4 of 4');
  });

  it('renders the KPI cell badges, the missing text, the target and the Data cue', async () => {
    const rows = [
      kpiRow({
        code: 'KPI-1',
        jointReporting: true,
        targetMode: 'BY_UNIT',
        targetValue: null,
        completeness: ['2026 target', 'Owner'],
        presentToSmt: true
      }),
      kpiRow({ code: 'KPI-2', targetValue: 7 })
    ];
    await mount(viewOf(rows));
    const first = all('kpi-row')[0];
    expect(first.querySelector('[data-testid="kpi-level"]')?.textContent?.trim()).toBe('Strategic');
    expect(first.querySelector('[data-testid="kpi-joint"]')?.textContent?.trim()).toBe('Joint');
    expect(first.querySelector('[data-testid="kpi-by-unit"]')?.textContent?.trim()).toBe('Target by unit');
    expect(first.querySelector('[data-testid="kpi-missing"]')?.textContent?.trim()).toBe('Missing: 2026 target, Owner');
    expect(first.querySelector('[data-testid="cell-target"]')?.textContent?.trim()).toBe('by unit');
    expect(first.querySelector('[data-testid="cell-smt"]')?.textContent?.trim()).toBe('Yes');
    expect(first.querySelector('[data-testid="cell-data"]')?.textContent?.trim()).toBe('2 missing');
    const second = all('kpi-row')[1];
    expect(second.querySelector('[data-testid="kpi-missing"]')).toBeNull();
    expect(second.querySelector('[data-testid="cell-target"]')?.textContent?.trim()).toBe('7%');
    expect(second.querySelector('[data-testid="cell-data"]')?.textContent?.trim()).toBe('Complete');
  });

  it('shows the status as a column with a chip per row (R-RPT-001 AC.4)', async () => {
    await mount(viewOf([kpiRow({ code: 'KPI-1', status: 'DRAFT' }), kpiRow({ code: 'KPI-2', status: 'PUBLISHED' })]));
    expect(el('column-header-status')?.textContent?.trim()).toBe('Status');
    const chips = all('kpi-row').map(row => row.querySelector('[data-testid="cell-status"] [data-testid="kpi-status-chip"]') as HTMLElement);
    expect(chips.map(chip => chip.textContent?.trim())).toEqual(['Draft', 'Published']);
    expect(chips.map(chip => chip.dataset['status'])).toEqual(['DRAFT', 'PUBLISHED']);
    expect(chips[1].classList.contains('kpi-status-chip--published')).toBe(true);
    expect(chips[0].classList.contains('kpi-status-chip--published')).toBe(false);
  });

  // jsdom cannot measure layout (KZ-017): this asserts the hooks the no-mid-word-break styles rely on; the real wrap is checked in Chrome.
  it('marks the Data, Objective and Status columns with the no-break column classes (T-12 fix)', async () => {
    await mount(viewOf([kpiRow({ code: 'KPI-1', status: 'DRAFT' })]));
    for (const id of ['objective', 'data', 'status']) {
      expect(el(`column-header-${id}`)?.classList.contains(`kpi-col--${id}`)).toBe(true);
      expect(all('kpi-row')[0].querySelector(`[data-testid="cell-${id}"]`)?.classList.contains(`kpi-col--${id}`)).toBe(true);
    }
  });

  it('draws the level badge by tone, the amber Joint badge and the 2-line statement', async () => {
    const rows = [
      kpiRow({ code: 'KPI-1', level: KPI_LEVEL_STRATEGIC, jointReporting: true }),
      kpiRow({ code: 'KPI-2', level: KPI_LEVEL_TACTICAL }),
      kpiRow({ code: 'KPI-3', level: null })
    ];
    await mount(viewOf(rows));
    const levels = all('kpi-level');
    expect(levels.map(node => node.textContent?.trim())).toEqual(['Strategic', 'Tactical', 'Level not set']);
    expect(levels.map(node => node.classList.contains('kpi-badge--strategic'))).toEqual([true, false, false]);
    expect(levels[1].classList.contains('kpi-badge--tactical')).toBe(true);
    expect(levels[2].classList.contains('kpi-badge--unset')).toBe(true);
    expect(el('kpi-joint')?.classList.contains('kpi-badge--joint')).toBe(true);
    expect(el('kpi-statement')?.getAttribute('title')).toBe('Statement of KPI-1');
  });

  it('shows the indicator with its area dot, "Obj. n" with the objective text, Yes or a dash for SMT', async () => {
    const rows = [
      kpiRow({ code: 'KPI-1', presentToSmt: true, objective: { id: 5, code: 'IOB-3', statement: 'Objective three text' } }),
      kpiRow({ code: 'KPI-2', presentToSmt: false, indicator: { id: 201, code: '2.1', name: 'Indicator twenty-one' } })
    ];
    await mount(viewOf(rows));
    const [first, second] = all('kpi-row');
    expect(first.querySelector('[data-testid="cell-indicator"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('1.1 Indicator one');
    expect((first.querySelector('[data-testid="indicator-dot"]') as HTMLElement).style.getPropertyValue('--kpi-area-accent')).toBe(
      'var(--ac-framework-accent-1)'
    );
    expect((second.querySelector('[data-testid="indicator-dot"]') as HTMLElement).style.getPropertyValue('--kpi-area-accent')).toBe(
      'var(--ac-framework-accent-2)'
    );
    const objective = first.querySelector('[data-testid="cell-objective"] span') as HTMLElement;
    expect(objective.textContent?.trim()).toBe('Obj. 3');
    expect(objective.getAttribute('title')).toBe('Objective three text');
    expect(second.querySelector('[data-testid="cell-objective"]')?.textContent?.trim()).toBe('—');
    expect(first.querySelector('[data-testid="cell-smt"]')?.textContent?.trim()).toBe('Yes');
    expect(second.querySelector('[data-testid="cell-smt"] [aria-hidden="true"]')?.textContent?.trim()).toBe('—');
    expect(second.querySelector('[data-testid="cell-smt"] .kpi-sr-only')?.textContent?.trim()).toBe('No');
    expect(first.querySelector('[data-testid="cell-smt"] .kpi-sr-only')).toBeNull();
  });

  it('sorts the Objective column naturally: Obj. 2 before Obj. 10', async () => {
    const objective = (code: string) => ({ id: Number(code.replace(/\D/g, '')), code, statement: code });
    await mount(
      viewOf([
        kpiRow({ code: 'KPI-1', objective: objective('IOB-10') }),
        kpiRow({ code: 'KPI-2', objective: objective('IOB-2') }),
        kpiRow({ code: 'KPI-3', objective: null })
      ])
    );
    (el('column-header-objective') as HTMLElement).click();
    await flush();
    expect(all('cell-objective').map(node => node.textContent?.trim())).toEqual(['Obj. 2', 'Obj. 10', '—']);
    (el('column-header-objective') as HTMLElement).click();
    await flush();
    expect(all('cell-objective').map(node => node.textContent?.trim())).toEqual(['—', 'Obj. 10', 'Obj. 2']);
  });

  it('shows at most three unit chips then +N, and None when there are no units', async () => {
    const units = [1, 2, 3, 4, 5].map(id => orgUnit(id, `Unit ${id}`, `U${id}`));
    await mount(viewOf([kpiRow({ code: 'KPI-1', units }), kpiRow({ code: 'KPI-2', units: [u1] }), kpiRow({ code: 'KPI-3', units: [] })]));
    const [many, one, none] = all('kpi-row');
    expect(many.querySelectorAll('.kpi-pill--unit')).toHaveLength(3);
    expect(many.querySelector('[data-testid="units-more"]')?.textContent?.trim()).toBe('+2');
    expect(many.querySelector('[data-testid="units-more"]')?.getAttribute('title')).toBe('Unit 4, Unit 5');
    expect(one.querySelector('[data-testid="units-more"]')).toBeNull();
    expect(none.querySelector('[data-testid="units-none"]')?.textContent?.trim()).toBe('None');
    expect(one.querySelector('[data-testid="units-none"]')).toBeNull();
  });

  it('offers 10, 25, 50 and 100 rows per page, 25 by default', async () => {
    await mount();
    const table = fixture.debugElement.query(By.directive(KpiTableComponent)).componentInstance as KpiTableComponent;
    expect(table.pageSizes).toEqual([10, 25, 50, 100]);
    expect(TestBed.inject(KpiSetupStateService).pageSize()).toBe(25);
  });

  it('exposes aria-sort on the headers and sorts on a header click, then back the other way', async () => {
    await mount();
    const header = (id: string) => el(`column-header-${id}`) as HTMLElement;
    expect(header('kpi').getAttribute('aria-sort')).toBe('none');
    header('kpi').click();
    await flush();
    expect(header('kpi').getAttribute('aria-sort')).toBe('ascending');
    expect(rowCodes()).toEqual(['KPI-2', 'KPI-4', 'KPI-9', 'KPI-10']);
    header('kpi').click();
    await flush();
    expect(header('kpi').getAttribute('aria-sort')).toBe('descending');
    expect(rowCodes()).toEqual(['KPI-10', 'KPI-9', 'KPI-4', 'KPI-2']);
    expect(header('data').getAttribute('aria-sort')).toBe('none');
  });

  describe('filters', () => {
    beforeEach(() => mount());

    it('filters by each control alone', async () => {
      await choose('filter-level', KPI_LEVEL_STRATEGIC.id);
      expect(rowCodes()).toEqual(['KPI-10', 'KPI-9']);
      await choose('filter-level', null);
      await choose('filter-area', 2);
      expect(rowCodes()).toEqual(['KPI-4', 'KPI-9']);
      await choose('filter-area', null);
      await choose('filter-indicator', 102);
      expect(rowCodes()).toEqual(['KPI-2']);
      await choose('filter-indicator', null);
      await choose('filter-unit', 2);
      expect(rowCodes()).toEqual(['KPI-2', 'KPI-9']);
      await choose('filter-unit', null);
      await choose('filter-smt', 'yes');
      expect(rowCodes()).toEqual(['KPI-10', 'KPI-4']);
      await choose('filter-smt', 'any');
      await choose('filter-data', 'complete');
      expect(rowCodes()).toEqual(['KPI-10', 'KPI-9']);
      await choose('filter-data', 'any');
      // R-RPT-001: Published {2, 9}, Draft {10, 4}; the fixture mixes both, so a broken filter shows.
      await choose('filter-status', 'PUBLISHED');
      expect(rowCodes()).toEqual(['KPI-2', 'KPI-9']);
      await choose('filter-status', 'DRAFT');
      expect(rowCodes()).toEqual(['KPI-10', 'KPI-4']);
      await choose('filter-status', 'any');
      expect(rowCodes()).toHaveLength(4);
      await type('americas');
      expect(rowCodes()).toEqual(['KPI-2', 'KPI-9']);
    });

    it('combines the controls with AND', async () => {
      await choose('filter-level', KPI_LEVEL_STRATEGIC.id);
      await choose('filter-smt', 'yes');
      // Strategic {10, 9} AND SMT yes {10, 4} is {10}; an OR would list three rows.
      expect(rowCodes()).toEqual(['KPI-10']);
      expect(el('count-line')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('KPIs · 1 of 4');
      await type('zzz');
      expect(el('no-match')?.textContent).toContain('No KPIs match these filters.');
    });

    it('Clear filters restores every row and the controls', async () => {
      await choose('filter-level', KPI_LEVEL_TACTICAL.id);
      await type('kpi');
      button('clear-filters').click();
      await flush();
      expect(rowCodes()).toHaveLength(4);
      expect((el('kpi-search') as HTMLInputElement).value).toBe('');
      expect(button('clear-filters').disabled).toBe(true);
    });

    it('the no-match state has its own Clear filters', async () => {
      await type('nothing like this');
      expect(el('kpi-table')).toBeNull();
      button('no-match-clear').click();
      await flush();
      expect(rowCodes()).toHaveLength(4);
    });
  });

  describe('list to editor and back (R-KPI-018 persistence)', () => {
    it('keeps filters, search and sort after a row click and a return', async () => {
      await mount();
      await choose('filter-level', KPI_LEVEL_TACTICAL.id);
      await type('kpi');
      (el('column-header-kpi') as HTMLElement).click();
      await flush();
      expect(rowCodes()).toEqual(['KPI-2', 'KPI-4']);

      all('kpi-row')[1].click();
      await flush();
      expect(el('kpi-editor')).not.toBeNull();
      expect(el('editor-code')?.textContent?.trim()).toBe('KPI-4');
      expect(el('kpi-table')).toBeNull();

      button('editor-back').click();
      await flush();
      expect(el('kpi-editor')).toBeNull();
      expect(rowCodes()).toEqual(['KPI-2', 'KPI-4']);
      expect((el('kpi-search') as HTMLInputElement).value).toBe('kpi');
      expect(el('filter-level')?.textContent).toContain('Tactical');
      expect((el('column-header-kpi') as HTMLElement).getAttribute('aria-sort')).toBe('ascending');
    });

    it('opens a blank editor from Add KPI with the indicator filter as its indicator', async () => {
      await mount();
      await choose('filter-indicator', 201);
      button('add-kpi-header').click();
      await flush();
      expect(TestBed.inject(KpiSetupStateService).editorTarget()).toEqual({ kpiYearId: null, indicatorId: 201 });
      expect(el('editor-code')?.textContent?.trim()).toBe('KPI-136');
      expect(fixture.componentInstance.state.editorTarget()?.indicatorId).toBe(201);
    });

    it('has no Add KPI inside the list card; the header one stays', async () => {
      await mount();
      expect(el('add-kpi')).toBeNull();
      const cardButtons = Array.from(el('kpi-list-card')?.querySelectorAll('button') ?? []);
      expect(cardButtons.length).toBeGreaterThan(0);
      expect(cardButtons.filter(node => node.textContent?.includes('Add KPI'))).toEqual([]);
      expect(el('kpi-list-card')?.textContent).toContain('use Add KPI above');
      expect(el('add-kpi-header')).not.toBeNull();
    });

    it('disables the header Add KPI and Export while the editor is open, and enables them again on close', async () => {
      await mount();
      expect(button('add-kpi-header').disabled).toBe(false);
      expect(button('export-button').disabled).toBe(false);
      all('kpi-row')[0].click();
      await flush();
      expect(el('kpi-editor')).not.toBeNull();
      expect(button('add-kpi-header').disabled).toBe(true);
      expect(button('export-button').disabled).toBe(true);
      button('editor-back').click();
      await flush();
      expect(button('add-kpi-header').disabled).toBe(false);
      expect(button('export-button').disabled).toBe(false);
    });

    it('disables Export when the year has no KPIs, and keeps the empty-state Add KPI', async () => {
      await mount(viewOf([]));
      expect(button('export-button').disabled).toBe(true);
      expect(el('empty-add-kpi')).not.toBeNull();
    });

    it('opens a blank editor without an indicator when no indicator filter is set', async () => {
      await mount();
      button('add-kpi-header').click();
      await flush();
      expect(TestBed.inject(KpiSetupStateService).editorTarget()).toEqual({ kpiYearId: null, indicatorId: null });
    });

    it('drops the filters when the year changes, since their ids belong to the old year', async () => {
      await mount();
      await choose('filter-level', KPI_LEVEL_TACTICAL.id);
      api['GET_InstitutionalKpiYear'].mockResolvedValue(ok(yearView(2027, null, [])));
      await choose('year-select', 2027);
      expect(TestBed.inject(KpiSetupStateService).filters().levelId).toBeNull();
    });
  });

  describe('states', () => {
    it('shows the loading bar while the year is read', async () => {
      let release!: (value: MainResponse<KpiYearView>) => void;
      await mount(new Promise<MainResponse<KpiYearView>>(resolve => (release = resolve)));
      expect(fixture.nativeElement.querySelector('app-custom-progress-bar')).not.toBeNull();
      expect(el('kpi-table')).toBeNull();
      release(ok(viewOf()));
      await flush();
      expect(fixture.nativeElement.querySelector('app-custom-progress-bar')).toBeNull();
      expect(el('kpi-table')).not.toBeNull();
    });

    it('shows the error with Retry that reads the year again', async () => {
      await mount(
        Promise.resolve({
          data: undefined,
          status: 500,
          successfulRequest: false,
          errorDetail: 'Server down'
        } as unknown as MainResponse<KpiYearView>)
      );
      expect(el('error-state')?.textContent).toContain('Server down');
      api['GET_InstitutionalKpiYear'].mockImplementation(() => Promise.resolve(ok(viewOf())));
      button('retry-button').click();
      await flush();
      expect(el('error-state')).toBeNull();
      expect(rowCodes()).toHaveLength(4);
    });

    it('shows the empty year with an Add KPI that opens a blank editor', async () => {
      await mount(viewOf([]));
      expect(el('empty-year')?.textContent).toContain('No KPIs for 2026 yet.');
      expect(el('kpi-table')).toBeNull();
      button('empty-add-kpi').click();
      await flush();
      expect(el('kpi-editor')).not.toBeNull();
    });
  });

  describe('export (R-KPI-018 AC.3)', () => {
    const exported = () =>
      (exportRowsToXlsx as jest.Mock).mock.calls[0][0] as { columns: { header: string }[]; rows: Record<string, string>[]; fileName: string };

    it('writes the filtered and sorted rows of the year, across pages, not the whole year', async () => {
      await mount();
      await choose('filter-level', KPI_LEVEL_TACTICAL.id);
      (el('column-header-kpi') as HTMLElement).click();
      await flush();
      (el('column-header-kpi') as HTMLElement).click();
      await flush();
      button('export-button').click();
      await flush();
      expect(exportRowsToXlsx).toHaveBeenCalledTimes(1);
      expect(exported().rows.map(row => row['kpiId'])).toEqual(['KPI-4', 'KPI-2']);
      expect(exported().columns[0].header).toBe('KPI Id');
      expect(exported().fileName).toBe('institutional-kpis-2026.xlsx');
    });

    it('reads the year through K11 and joins the tracking-tool fields onto the rows by id, in the table order', async () => {
      await mount();
      const state = TestBed.inject(KpiSetupStateService);
      const idOf = (code: string) => state.rows().find(row => row.code === code)!.id;
      // Deliberately not in table order, and one KPI with no K11 row.
      details = [
        { id: idOf('KPI-9'), baseline: 'B9', calculationMethod: 'method 9' },
        { id: idOf('KPI-2'), baseline: 'B2', direction: { ...KPI_LEVEL_STRATEGIC, label: 'Decrease' } }
      ];
      button('export-button').click();
      await flush();
      expect(api['GET_InstitutionalKpiRead']).toHaveBeenCalledWith(2, 2026);
      const byCode = Object.fromEntries(exported().rows.map(row => [row['kpiId'], row]));
      expect(exported().rows.map(row => row['kpiId'])).toEqual(['KPI-2', 'KPI-10', 'KPI-4', 'KPI-9']);
      expect(byCode['KPI-2']).toMatchObject({ baseline: 'B2', direction: 'Decrease' });
      expect(byCode['KPI-9']).toMatchObject({ baseline: 'B9', calculationMethod: 'method 9' });
      expect(byCode['KPI-10']).toMatchObject({ baseline: '', calculationMethod: '' });
      expect(
        exported()
          .columns.map(column => column.header)
          .slice(0, 8)
      ).toEqual(['KPI Id', 'Indicators', 'Objective', 'KPI Statement', 'Calculation Method', 'Unit of Measure', 'Baseline', '2026 Target (Value)']);
    });

    it('does not write a file when the year read fails, and says so', async () => {
      await mount();
      api['GET_InstitutionalKpiRead'].mockResolvedValue({ data: undefined, status: 500, successfulRequest: false });
      button('export-button').click();
      await flush();
      expect(exportRowsToXlsx).not.toHaveBeenCalled();
      expect(el('export-error')?.textContent).toContain('could not be created');
    });

    it('writes every row of the year when no filter is set, in the default order', async () => {
      await mount();
      button('export-button').click();
      await flush();
      expect(exported().rows.map(row => row['kpiId'])).toEqual(['KPI-2', 'KPI-10', 'KPI-4', 'KPI-9']);
    });

    it('is disabled when the filters leave no rows', async () => {
      await mount();
      await type('nothing like this');
      expect(button('export-button').disabled).toBe(true);
    });

    it('shows a message when the file cannot be created', async () => {
      await mount();
      (exportRowsToXlsx as jest.Mock).mockImplementationOnce(async () => {
        throw new Error('boom');
      });
      button('export-button').click();
      await flush();
      expect(el('export-error')?.textContent).toContain('could not be created');
    });
  });

  it('the year History button asks for the year dialog of the selected portfolio and year', async () => {
    await mount();
    button('history-button').click();
    await flush();
    expect(TestBed.inject(KpiSetupStateService).yearHistoryRequest()).toEqual({ portfolioId: 2, year: 2026 });
  });

  describe('year History dialog (T-17, R-KPI-014 AC.2)', () => {
    const dialogRows = () => Array.from(document.body.querySelectorAll('[data-testid="history-entry"]'));
    const entryCodes = () => dialogRows().map(row => row.querySelector('[data-testid="history-code"]')?.textContent?.trim() ?? '(none)');

    it('reads every KPI of the year, so a KPI deleted in it is listed although it has no row in the list', async () => {
      const deleted: KpiChangeEntry = historyEntry({
        id: 9,
        kpiId: 99,
        code: 'KPI-099',
        action: 'delete',
        changes: { statement: { old: 'Gone', new: null } }
      });
      await mount();
      api['GET_InstitutionalKpiHistory'].mockResolvedValue(ok([deleted, historyEntry({ id: 8, kpiId: 1, code: 'KPI-010' })]));
      expect(rowCodes()).not.toContain('KPI-99');
      button('history-button').click();
      await flush();
      expect(api['GET_InstitutionalKpiHistory']).toHaveBeenCalledWith(2, 2026, null);
      expect(entryCodes()).toEqual(['KPI-099', 'KPI-010']);
      expect(document.body.querySelector('[data-testid="history-action"]')?.textContent?.trim()).toBe('Deleted');
    });

    it('closes on Esc, clears the request and gives focus back to the History button', async () => {
      await mount();
      button('history-button').focus();
      button('history-button').click();
      await flush();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await flush();
      expect(TestBed.inject(KpiSetupStateService).yearHistoryRequest()).toBeNull();
      expect(document.activeElement).toBe(button('history-button'));
    });
  });

  describe('carry forward (T-17, R-KPI-016, R-KPI-018)', () => {
    const lastYear: KpiContext = {
      currentYear: 2026,
      startYear: 2026,
      endYear: 2026,
      defaultYear: 2026,
      reportingYear: 2026,
      years: [{ year: 2026, count: 4, phase: 'reporting' }]
    };
    const conflict = (description: string) => ({
      status: 409,
      successfulRequest: false,
      errorDetail: { description: 'ConflictException', errors: { description } }
    });

    it('names the next year on the header button and sends the selected year', async () => {
      await mount();
      expect(button('carry-forward-button').textContent?.trim()).toBe('Carry forward to 2027');
      expect(button('carry-forward-button').disabled).toBe(false);
      button('carry-forward-button').click();
      await flush();
      expect(api['POST_InstitutionalKpiCarryForward']).toHaveBeenCalledWith({ portfolioId: 2, fromYear: 2026 });
    });

    it('says how many were copied and how many have no matching objective, then reads the portfolio again', async () => {
      await mount();
      api['POST_InstitutionalKpiCarryForward'].mockResolvedValue(ok({ copied: 67, withoutObjective: 3 }));
      const reads = api['GET_InstitutionalKpiContext'].mock.calls.length;
      button('carry-forward-button').click();
      await flush();
      expect(toast).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Carried forward',
        detail: '67 KPIs copied to 2027; 2026 is unchanged; 3 without a matching objective'
      });
      expect(api['GET_InstitutionalKpiContext'].mock.calls.length).toBe(reads + 1);
    });

    it('leaves out the unmatched count when every objective matched, and says KPI once', async () => {
      await mount();
      api['POST_InstitutionalKpiCarryForward'].mockResolvedValue(ok({ copied: 1, withoutObjective: 0 }));
      button('carry-forward-button').click();
      await flush();
      expect(toast).toHaveBeenCalledWith({ severity: 'success', summary: 'Carried forward', detail: '1 KPI copied to 2027; 2026 is unchanged' });
    });

    it.each([
      ['next year has no objectives', 'Add the 2027 Institutional Objectives first (ODS Admin › Institutional Objectives).'],
      ['next year already has KPIs', '2027 already has KPIs. A carry forward only fills a year that has none.'],
      ['a lock conflict', 'Another change is in progress, try again']
    ])('shows the server text of a 409 (%s) and does not reload', async (_name, description) => {
      await mount();
      api['POST_InstitutionalKpiCarryForward'].mockResolvedValue(conflict(description));
      const reads = api['GET_InstitutionalKpiContext'].mock.calls.length;
      button('carry-forward-button').click();
      await flush();
      expect(toast).toHaveBeenCalledWith({ severity: 'warn', summary: 'Carry forward not available yet', detail: description, life: 8000 });
      expect(api['GET_InstitutionalKpiContext'].mock.calls.length).toBe(reads);
    });

    it('keeps a real failure (500) as a red "Carry forward failed" toast', async () => {
      await mount();
      api['POST_InstitutionalKpiCarryForward'].mockResolvedValue({
        data: undefined,
        status: 500,
        successfulRequest: false,
        errorDetail: { description: 'Boom' }
      });
      button('carry-forward-button').click();
      await flush();
      expect(toast).toHaveBeenCalledWith({ severity: 'error', summary: 'Carry forward failed', detail: 'Boom' });
    });

    it('is unavailable in the last year of the portfolio, with the reason, and sends nothing', async () => {
      await mount(viewOf(), lastYear);
      expect(button('carry-forward-button').disabled).toBe(true);
      expect(el('carry-forward-wrap')?.getAttribute('title')).toBe('2026 is the last year of this portfolio');
      button('carry-forward-button').click();
      await flush();
      expect(api['POST_InstitutionalKpiCarryForward']).not.toHaveBeenCalled();
    });

    it('is unavailable while the year has no KPIs', async () => {
      await mount(viewOf([]));
      expect(button('carry-forward-button').disabled).toBe(true);
      expect(el('carry-forward-wrap')?.getAttribute('title')).toBe('2026 has no KPIs to carry forward');
    });

    it('offers, on an empty year, to carry forward from the year before when that one has KPIs', async () => {
      await mount();
      api['GET_InstitutionalKpiYear'].mockImplementation((_portfolio: number, year: number) =>
        Promise.resolve(ok(year === 2027 ? yearView(2027, null, []) : viewOf()))
      );
      await choose('year-select', 2027);
      expect(el('empty-year')?.textContent).toContain('No KPIs for 2027 yet.');
      expect(button('empty-carry-forward').textContent?.trim()).toBe('Carry forward from 2026');
      button('empty-carry-forward').click();
      await flush();
      expect(api['POST_InstitutionalKpiCarryForward']).toHaveBeenCalledWith({ portfolioId: 2, fromYear: 2026 });
      expect(toast).toHaveBeenCalledWith({ severity: 'success', summary: 'Carried forward', detail: '4 KPIs copied to 2027; 2026 is unchanged' });
    });

    it('offers nothing on an empty year with no earlier year that has KPIs', async () => {
      await mount(viewOf([]));
      expect(el('empty-year')).not.toBeNull();
      expect(el('empty-carry-forward')).toBeNull();
    });
  });

  // @akili-spec changes/kpi-reporting-year T-04 — R-KRY-003, R-KRY-005, R-KRY-006 (list), NFR-KRY-001, NFR-KRY-003.
  // KZ-017: jsdom proves text, presence and state only. The chip and banner look, placement and contrast go to the T-05 HITL.
  describe('year phase and read-only (changes/kpi-reporting-year T-04)', () => {
    const context = (reportingYear: number | null, years: [number, number, KpiYearCount['phase']][], defaultYear = years[0][0]): KpiContext => ({
      currentYear: 2026,
      startYear: years[0][0],
      endYear: years[years.length - 1][0],
      defaultYear,
      reportingYear,
      years: years.map(([year, count, phase]) => ({ year, count, phase }))
    });
    const deadlineInputReadOnly = () => (el('deadline-input') as HTMLInputElement).readOnly;
    const text = (testId: string) => el(testId)?.textContent?.replace(/\s+/g, ' ').trim();
    const conflict = (rule?: string) => ({
      status: 409,
      successfulRequest: false,
      errorDetail: {
        description: 'ConflictException',
        errors: { description: '2027 is read-only: years before the reporting year (2028) cannot be changed.', ...(rule ? { rule } : {}) }
      }
    });
    // RY 2027: 2026 past (4 KPIs), 2027 reporting (empty), 2028 planning.
    const MOVING = context(2027, [
      [2026, 4, 'past'],
      [2027, 0, 'reporting'],
      [2028, 0, 'planning']
    ]);

    it('reporting year: shows the chip, the green banner with the lock-open icon, and no past note', async () => {
      await mount();
      expect(text('year-phase-chip')).toBe('2026 · Reporting year');
      expect(text('year-phase-banner')).toBe(
        '2026 is the reporting year: departments report against these definitions and targets. Earlier years are read-only.'
      );
      expect(el('year-phase-banner')?.querySelector('i.pi-lock-open')?.getAttribute('aria-hidden')).toBe('true');
      expect(el('year-phase-note')).toBeNull();
    });

    it('switching the year after the first render changes the chip to Planning and removes the banner, without a reload', async () => {
      await mount();
      const loads = api['GET_StrategyFrameworkContext'].mock.calls.length;
      api['GET_InstitutionalKpiYear'].mockResolvedValue(ok(yearView(2027, null, [kpiRow({ code: 'KPI-9' })])));
      await choose('year-select', 2027);
      expect(text('year-phase-chip')).toBe('2027 · Planning');
      expect(el('year-phase-banner')).toBeNull();
      expect(el('year-phase-note')).toBeNull();
      expect(api['GET_StrategyFrameworkContext'].mock.calls.length).toBe(loads);
    });

    it('past year: shows the chip and the grey note naming the reporting year', async () => {
      await mount(viewOf(), MOVING);
      expect(text('year-phase-chip')).toBe('2026 · Read-only');
      expect(text('year-phase-note')).toBe('2026 is before the reporting year (2027). Its KPIs can be viewed and exported, not changed.');
      expect(el('year-phase-banner')).toBeNull();
    });

    it('shows no strip when the reporting year is unset', async () => {
      await mount(
        viewOf(),
        context(null, [
          [2026, 4, null],
          [2027, 0, null]
        ])
      );
      expect(el('year-phase-chip')).toBeNull();
      expect(el('year-phase-banner')).toBeNull();
      expect(el('year-phase-note')).toBeNull();
      expect(el('deadline-row')).not.toBeNull();
    });

    it('renders the phase it receives and never compares years: a year below RY marked planning shows Planning and stays editable', async () => {
      await mount(
        viewOf(),
        context(2027, [
          [2026, 4, 'planning'],
          [2027, 0, 'reporting']
        ])
      );
      expect(text('year-phase-chip')).toBe('2026 · Planning');
      expect(el('year-phase-note')).toBeNull();
      expect(el('add-kpi-header')).not.toBeNull();
      expect(deadlineInputReadOnly()).toBe(false);
    });

    it('past year: hides Add KPI in the header, keeps History and Export enabled, and makes the deadline read-only', async () => {
      await mount(viewOf(), MOVING);
      expect(el('add-kpi-header')).toBeNull();
      expect(button('history-button').disabled).toBe(false);
      expect(button('export-button').disabled).toBe(false);
      expect(deadlineInputReadOnly()).toBe(true);
    });

    it('a year that is not past keeps Add KPI and an editable deadline', async () => {
      await mount();
      expect(el('add-kpi-header')).not.toBeNull();
      expect(deadlineInputReadOnly()).toBe(false);
    });

    it('past year with no KPIs: the empty state offers neither Add KPI nor Carry forward from the year before', async () => {
      // 2026 has KPIs, 2027 is empty: the empty-year offer would carry 2026 into 2027, which is past.
      await mount(
        viewOf(),
        context(2028, [
          [2026, 4, 'past'],
          [2027, 0, 'past'],
          [2028, 0, 'reporting']
        ])
      );
      api['GET_InstitutionalKpiYear'].mockResolvedValue(ok(yearView(2027, null, [])));
      await choose('year-select', 2027);
      expect(el('empty-year')).not.toBeNull();
      expect(el('empty-add-kpi')).toBeNull();
      expect(el('empty-carry-forward')).toBeNull();
    });

    it('an empty year that is not past still offers Add KPI and Carry forward from the year before', async () => {
      await mount(viewOf(), MOVING);
      api['GET_InstitutionalKpiYear'].mockResolvedValue(ok(yearView(2027, null, [])));
      await choose('year-select', 2027);
      expect(el('empty-add-kpi')).not.toBeNull();
      expect(el('empty-carry-forward')).not.toBeNull();
    });

    it('hides the header Carry forward when the phase of the next year is past, and shows it when that phase is planning', async () => {
      // The selected year is planning here on purpose: only the next year's own phase can hide the button.
      await mount(
        viewOf(),
        context(2028, [
          [2026, 4, 'planning'],
          [2027, 0, 'past'],
          [2028, 0, 'reporting']
        ])
      );
      expect(el('carry-forward-button')).toBeNull();
      await mount(
        viewOf(),
        context(2026, [
          [2026, 4, 'reporting'],
          [2027, 0, 'planning']
        ])
      );
      expect(el('carry-forward-button')).not.toBeNull();
    });

    it('a 409 year_read_only on carry forward reads the context again, without reloading the list or the deadline', async () => {
      await mount();
      api['POST_InstitutionalKpiCarryForward'].mockResolvedValue(conflict('year_read_only'));
      api['GET_InstitutionalKpiContext'].mockResolvedValue(
        ok(
          context(2028, [
            [2026, 4, 'past'],
            [2027, 0, 'past'],
            [2028, 0, 'reporting']
          ])
        )
      );
      const contextReads = api['GET_InstitutionalKpiContext'].mock.calls.length;
      const yearReads = api['GET_InstitutionalKpiYear'].mock.calls.length;
      button('carry-forward-button').click();
      await flush();
      expect(toast).toHaveBeenCalledWith({
        severity: 'warn',
        summary: 'Carry forward not available yet',
        life: 8000,
        detail: '2027 is read-only: years before the reporting year (2028) cannot be changed.'
      });
      expect(api['GET_InstitutionalKpiContext'].mock.calls.length).toBe(contextReads + 1);
      expect(api['GET_InstitutionalKpiYear'].mock.calls.length).toBe(yearReads);
      expect(text('year-phase-chip')).toBe('2026 · Read-only');
      expect(el('add-kpi-header')).toBeNull();
    });
  });

  it('hands the editor the R-KPI-010 data: indicators with KPIs and no SMT KPI, and the SMT count per indicator', async () => {
    await mount();
    const state = TestBed.inject(KpiSetupStateService);
    expect([...state.indicatorsWithoutSmt()]).toEqual([102]);
    expect(state.smtCountByIndicator().get(110)).toBe(1);
  });
});
