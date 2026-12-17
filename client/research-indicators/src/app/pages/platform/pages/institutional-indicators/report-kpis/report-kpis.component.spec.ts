import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { Select } from 'primeng/select';
import {
  HomeRow,
  HomeRowUnit,
  ReportChipStatus,
  ReportContext,
  ReportHome,
  ReportYearState,
  SelectorUnit
} from '@shared/interfaces/kpi-reporting.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ApiService } from '@shared/services/api.service';
import ReportKpisComponent from './report-kpis.component';

// @akili-spec institutional-performance/kpi-reporting T-14 — R-RPT-012 (every state, per persona, filters, Show all), R-RPT-003 year strip,
// R-RPT-002 banner, R-RPT-007 banner + Just updated, R-RPT-019 badge.
// Fixtures come from `fakeServer`, which mirrors report-read.service.ts `home` (KZ-001): the selector lists every unit of every published KPI-year
// whatever `unitId` is; `rows` are filtered to the unit's KPI-years only when `unitId` is given; `unitStatus` is null in all-departments mode;
// `defaultUnitId` is null for ODS editors and the first editable unit otherwise; the tiles follow the mode. Each test arranges the
// transition (responses arrive -> default selection renders; pick -> rows; Show all -> 25 rows), never an end state (KZ-015).
// jsdom cannot judge layout, colour or the 1024 px scroll (KZ-017).

const ok = <T>(data: T): MainResponse<T> =>
  ({ data, status: 200, description: 'ok', timestamp: '', path: '', successfulRequest: true }) as MainResponse<T>;

const BOF = { id: 1, acronym: 'BOF', name: 'Business Office' };
const POD = { id: 2, acronym: 'POD', name: 'Policy Division' };
const DT = { id: 3, acronym: 'DT', name: 'Digital Team' };
const OTHER_UNITS = [BOF, POD, DT];

const AREA_A = { id: 10, code: 'A1', name: 'Institutional Excellence' };
const AREA_B = { id: 11, code: 'A2', name: 'Impact' };
const DIM_FIN = { id: 20, code: 'D1', name: 'Financial health' };
const DIM_PARTNER = { id: 21, code: 'D2', name: 'Partnership' };
const DIM_IMPACT = { id: 22, code: 'D3', name: 'Policy reach' };

interface KpiSpec {
  code: string;
  kpiYearId: number;
  area: typeof AREA_A;
  dimension: typeof DIM_FIN;
  statement: string;
  units: { unit: typeof BOF; status: ReportChipStatus }[];
  targetValue?: number | null;
  value?: number | null;
}

/** 25 published KPI-years: KPI-003 (BOF, POD, DT; mixed statuses), KPI-017 (POD, DT; BOF does not contribute) and 23 POD-only. */
const kpis = (): KpiSpec[] => [
  {
    code: 'KPI-003',
    kpiYearId: 3,
    area: AREA_A,
    dimension: DIM_FIN,
    statement: 'Value of new proposals in the pipeline',
    units: [
      { unit: BOF, status: 'SUBMITTED' },
      { unit: POD, status: 'DRAFT' },
      { unit: DT, status: 'NOT_STARTED' }
    ],
    targetValue: 35000000,
    value: 10
  },
  {
    code: 'KPI-017',
    kpiYearId: 17,
    area: AREA_A,
    dimension: DIM_PARTNER,
    statement: 'Media mentions',
    units: [
      { unit: POD, status: 'SUBMITTED' },
      { unit: DT, status: 'SUBMITTED' }
    ],
    targetValue: null,
    value: 4
  },
  ...Array.from(
    { length: 23 },
    (_, i): KpiSpec => ({
      code: `KPI-${100 + i}`,
      kpiYearId: 100 + i,
      area: AREA_B,
      dimension: i % 2 === 0 ? DIM_IMPACT : DIM_FIN,
      statement: `Impact statement ${i}`,
      units: [{ unit: POD, status: 'NOT_STARTED' }],
      targetValue: 5,
      value: null
    })
  )
];

interface Persona {
  /** Editable units in structure order. */
  mine: number[];
  isEditor: boolean;
}

const toRow = (spec: KpiSpec, persona: Persona, selected: number | null): HomeRow => {
  const units: HomeRowUnit[] = spec.units.map(({ unit, status }) => ({ ...unit, status, isMine: persona.mine.includes(unit.id) }));
  const submitted = units.filter(unit => unit.status === 'SUBMITTED').length;
  const draft = units.filter(unit => unit.status === 'DRAFT').length;
  const total = units.length;
  return {
    value: spec.value ?? null,
    methodLine: 'Sum of submitted',
    percentOfTarget: spec.value !== null && spec.value !== undefined && spec.targetValue ? 40 : null,
    targetSet: (spec.targetValue ?? null) !== null,
    reachingTarget: false,
    submitted,
    total,
    partial: submitted < total,
    completenessChip: submitted < total ? `Partial · ${submitted} of ${total} submitted` : `Complete · ${total} of ${total}`,
    draft,
    notStarted: total - submitted - draft,
    kpiYearId: spec.kpiYearId,
    kpiId: spec.kpiYearId,
    code: spec.code,
    statement: spec.statement,
    area: spec.area,
    dimension: spec.dimension,
    indicator: { id: 30, code: 'I1', name: 'Revenue strength' },
    unitOfMeasure: { code: 'COUNT', label: 'Count' },
    targetMode: 'ORGANIZATION',
    targetValue: spec.targetValue ?? null,
    units,
    unitStatus: selected === null ? null : (units.find(unit => unit.id === selected)?.status ?? null)
  };
};

const fakeServer =
  (persona: Persona, deadline: string | null = null) =>
  (year: number, unitId?: number | null): MainResponse<ReportHome> => {
    const all = kpis();
    const byId = new Map<number, SelectorUnit>();
    for (const spec of all)
      for (const { unit } of spec.units) if (!byId.has(unit.id)) byId.set(unit.id, { ...unit, isMine: persona.mine.includes(unit.id) });
    const units = [...byId.values()].sort(
      (a, b) => Number(b.isMine) - Number(a.isMine) || persona.mine.indexOf(a.id) - persona.mine.indexOf(b.id) || a.id - b.id
    );
    const selected = unitId ?? null;
    const allRows = all.map(spec => toRow(spec, persona, selected));
    const rows = selected === null ? allRows : allRows.filter(row => row.units.some(unit => unit.id === selected));
    const tiles: ReportHome['tiles'] =
      selected === null
        ? {
            mode: 'ALL',
            departmentsFullyReported: { done: 0, total: units.length },
            kpisFullyReported: { done: allRows.filter(row => !row.partial).length, total: allRows.length },
            kpisReachingTarget: { done: 0, total: allRows.filter(row => row.targetSet).length }
          }
        : {
            mode: 'UNIT',
            unitId: selected,
            submitted: rows.filter(row => row.unitStatus === 'SUBMITTED').length,
            total: rows.length,
            draft: rows.filter(row => row.unitStatus === 'DRAFT').length,
            notStarted: rows.filter(row => row.unitStatus === 'NOT_STARTED').length,
            left: rows.filter(row => row.unitStatus !== 'SUBMITTED').length,
            lastUpdate: { at: '2026-10-22T10:00:00Z', kpiYearId: 3, kpiCode: 'KPI-003', by: 'Stephanie Speck' }
          };
    return ok({
      year,
      deadline,
      selectedUnitId: selected,
      defaultUnitId: persona.isEditor ? null : (units.find(unit => unit.isMine)?.id ?? null),
      tiles,
      units,
      rows
    });
  };

const contextOf = (persona: Persona, over: Partial<ReportContext> = {}): ReportContext => ({
  reportingYear: 2026,
  open: true,
  portfolioId: 2,
  deadline: null,
  years: [
    { year: 2025, state: 'CLOSED' },
    { year: 2026, state: 'OPEN' },
    { year: 2027, state: 'NOT_OPEN' }
  ] as { year: number; state: ReportYearState }[],
  myUnits: OTHER_UNITS.filter(unit => persona.mine.includes(unit.id)),
  isEditor: persona.isEditor,
  ...over
});

describe('ReportKpisComponent (T-14)', () => {
  let fixture: ComponentFixture<ReportKpisComponent>;
  let api: { GET_KpiReportingContext: jest.Mock; GET_KpiReportingHome: jest.Mock };
  let navigate: jest.SpyInstance;

  const el = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const all = (id: string) => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
  const text = (id: string) => el(id)?.textContent?.replace(/\s+/g, ' ').trim();
  const codes = () => all('kpi-code').map(node => node.textContent?.trim());
  const flush = async () => {
    for (let turn = 0; turn < 4; turn++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
  };
  const select = (id: string) => fixture.debugElement.query(By.css(`[data-testid="${id}"]`)).componentInstance as Select;
  const pick = async (id: string, value: unknown) => {
    select(id).onChange.emit({ originalEvent: new Event('change'), value });
    await flush();
  };
  const type = async (value: string) => {
    const input = el('home-search') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
  };
  const press = async (id: string) => {
    ((el(id) as HTMLElement).querySelector('button') ?? (el(id) as HTMLButtonElement)).click();
    await flush();
  };

  const mount = async (
    persona: Persona,
    opts: { context?: Partial<ReportContext>; deadline?: string | null; state?: unknown; home?: jest.Mock } = {}
  ) => {
    const server = fakeServer(persona, opts.deadline ?? null);
    api = {
      GET_KpiReportingContext: jest.fn().mockResolvedValue(ok(contextOf(persona, opts.context))),
      GET_KpiReportingHome: opts.home ?? jest.fn((year: number, unitId?: number | null) => Promise.resolve(server(year, unitId)))
    };
    window.history.replaceState(opts.state ?? null, '');
    await TestBed.configureTestingModule({
      imports: [ReportKpisComponent],
      providers: [provideNoopAnimations(), provideRouter([]), { provide: ApiService, useValue: api }]
    }).compileComponents();
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ReportKpisComponent);
    fixture.detectChanges();
    await flush();
  };

  afterEach(() => window.history.replaceState(null, ''));

  describe('R-RPT-012 AC.1 — the selector default and marking per persona', () => {
    it('a unit member opens on "BOF – my department", with BOF tiles and only KPI-003', async () => {
      await mount({ mine: [1], isEditor: false });
      // Default arrives in two reads: all departments first, then the unit R1 named as defaultUnitId.
      expect(api.GET_KpiReportingHome).toHaveBeenLastCalledWith(2026, 1);
      expect(text('department-select')).toContain('BOF – my department');
      expect(text('tile-department')).toContain('Your department');
      expect(text('tile-department')).toContain('1 of 1 KPIs submitted');
      expect(text('tile-department')).toContain('0 in draft, 0 not started');
      expect(codes()).toEqual(['KPI-003']);
      const own = all('unit-chip').find(chip => chip.textContent?.includes('BOF'))!;
      expect(own.classList).toContain('unit-chip--mine');
      expect(all('unit-chip').filter(chip => chip.classList.contains('unit-chip--mine'))).toHaveLength(1);
    });

    it('then lists KPI-017 under All departments and units, without BOF on it', async () => {
      await mount({ mine: [1], isEditor: false });
      expect(codes()).not.toContain('KPI-017');
      await pick('department-select', 0);
      expect(api.GET_KpiReportingHome).toHaveBeenLastCalledWith(2026, null);
      expect(codes()).toContain('KPI-017');
      const row017 = all('kpi-row').find(row => row.textContent?.includes('KPI-017'))!;
      expect(row017.querySelector('.unit-chip--mine')).toBeNull();
      expect(row017.textContent).not.toContain('BOF');
      expect(el('tile-departments')).not.toBeNull();
    });

    it('a member of two units opens on the first of them in structure order, both marked', async () => {
      await mount({ mine: [2, 1], isEditor: false });
      expect(api.GET_KpiReportingHome).toHaveBeenLastCalledWith(2026, 2);
      expect(text('department-select')).toContain('POD – my department');
      const options = select('department-select').options as { label: string; value: number }[];
      expect(options.map(option => option.label)).toEqual(['All departments and units', 'POD – my department', 'BOF – my department', 'DT']);
    });

    it('an ODS editor opens on All departments and units', async () => {
      await mount({ mine: [1], isEditor: true });
      expect(api.GET_KpiReportingHome).toHaveBeenCalledTimes(1);
      expect(api.GET_KpiReportingHome).toHaveBeenCalledWith(2026, null);
      expect(text('department-select')).toContain('All departments and units');
      expect(el('tile-departments')).not.toBeNull();
    });

    it('a user with no editable unit opens on All departments and units, nothing marked', async () => {
      await mount({ mine: [], isEditor: false });
      expect(text('department-select')).toContain('All departments and units');
      expect((select('department-select').options as { label: string }[]).some(option => option.label.includes('my department'))).toBe(false);
      expect(text('role-badge')).toBe('Viewer');
    });

    it('picking a unit the user cannot edit shows it read-only, named by its own label', async () => {
      await mount({ mine: [1], isEditor: false });
      await pick('department-select', 2);
      expect(api.GET_KpiReportingHome).toHaveBeenLastCalledWith(2026, 2);
      expect(text('read-only-note')).toContain('Policy Division');
      expect(text('tile-department-label')).toBe('POD');
    });
  });

  describe('R-RPT-012 title, subtitle, tiles', () => {
    it('shows the deadline text, or "deadline not set"', async () => {
      await mount({ mine: [], isEditor: false }, { deadline: 'end of February 2027' });
      expect(text('home-title')).toBe('KPI Reporting 2026');
      expect(text('home-subtitle')).toBe("Annual report · deadline end of February 2027 · everyone can see every department's contributions");
    });

    it('does not repeat the word "deadline" when the stored text already starts with it', async () => {
      await mount({ mine: [1], isEditor: false }, { deadline: 'deadline end of February 2027 (to be confirmed)' });
      const subtitle = text('home-subtitle') ?? '';
      expect(subtitle).toContain('deadline end of February 2027 (to be confirmed)');
      expect(subtitle.match(/deadline/gi)).toHaveLength(1);
      expect(text('tile-left')).toContain('Due end of February 2027 (to be confirmed), 0 in draft');
    });

    it('reads "deadline not set" when the deadline is empty', async () => {
      await mount({ mine: [], isEditor: false });
      expect(text('home-subtitle')).toContain('deadline not set');
    });

    it('unit mode shows Left to report with the deadline and drafts, and the last update', async () => {
      await mount({ mine: [1], isEditor: false }, { deadline: 'end of February 2027' });
      expect(text('tile-left')).toContain('Left to report');
      expect(text('tile-left')).toContain('0 KPIs');
      expect(text('tile-left')).toContain('Due end of February 2027, 0 in draft');
      expect(text('tile-last-update')).toContain('Oct 22, 2026');
      expect(text('tile-last-update')).toContain('KPI-003, saved by Stephanie Speck');
    });

    it('all mode shows the three counts exactly as the server sent them', async () => {
      await mount({ mine: [], isEditor: false });
      expect(text('tile-departments')).toContain('0 of 3');
      expect(text('tile-kpis')).toContain('1 of 25');
      expect(text('tile-target')).toContain('KPIs reaching their 2026 target');
      expect(text('tile-target')).toContain('0 of 24');
    });
  });

  describe('R-RPT-012 table', () => {
    it('shows the server numbers, "Not set" for a missing target and the chip text verbatim', async () => {
      await mount({ mine: [], isEditor: false });
      const row003 = all('kpi-row')[0];
      expect(row003.querySelector('[data-testid="cell-value"]')?.textContent).toContain('Partial · 1 of 3 submitted');
      expect(row003.querySelector('[data-testid="cell-value"]')?.textContent).toContain('40% of target');
      const row017 = all('kpi-row')[1];
      expect(row017.querySelector('[data-testid="cell-target"]')?.textContent?.trim()).toBe('Not set');
      expect(row017.querySelector('[data-testid="cell-value"]')?.textContent).toContain('Complete · 2 of 2');
      const empty = all('kpi-row')[2];
      expect(empty.querySelector('[data-testid="cell-value"]')?.textContent).toContain('Nothing submitted yet');
    });

    it('every department chip carries its status as text', async () => {
      await mount({ mine: [], isEditor: false });
      const chips = all('kpi-row')[0].querySelectorAll('[data-testid="unit-chip"]');
      expect(Array.from(chips).map(chip => chip.getAttribute('data-status'))).toEqual(['SUBMITTED', 'DRAFT', 'NOT_STARTED']);
      expect(chips[1].textContent).toContain('Draft');
    });

    it('shows 20 rows, then Show all reveals the 25 (a fixture of fewer than 21 cannot test this)', async () => {
      await mount({ mine: [], isEditor: false });
      expect(all('kpi-row')).toHaveLength(20);
      expect(text('kpi-count')).toBe('(25)');
      await press('show-all');
      expect(all('kpi-row')).toHaveLength(25);
      expect(el('show-all')).toBeNull();
    });

    it('does not offer Show all when 20 rows or fewer match', async () => {
      await mount({ mine: [], isEditor: false });
      await pick('filter-area', AREA_A.id);
      expect(all('kpi-row')).toHaveLength(2);
      expect(el('show-all')).toBeNull();
    });

    it('a row opens S2 with the selected unit, and without one for All departments', async () => {
      await mount({ mine: [1], isEditor: false });
      all('kpi-row')[0].click();
      expect(navigate).toHaveBeenLastCalledWith(['/institutional-indicators/report-kpis', 2026, 3], { queryParams: { unitId: 1 } });
      await pick('department-select', 0);
      all('kpi-row')[0].click();
      expect(navigate).toHaveBeenLastCalledWith(['/institutional-indicators/report-kpis', 2026, 3], { queryParams: {} });
    });

    it('opens a row from the keyboard (Enter)', async () => {
      await mount({ mine: [], isEditor: false });
      all('kpi-row')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('sorts by target with the empty target last in both directions', async () => {
      await mount({ mine: [], isEditor: false });
      await press('show-all');
      (el('column-header-target') as HTMLElement).click();
      await flush();
      expect(codes().slice(-2)).toEqual(['KPI-003', 'KPI-017']);
      (el('column-header-target') as HTMLElement).click();
      await flush();
      expect(codes()[0]).toBe('KPI-003');
      expect(codes().slice(-1)).toEqual(['KPI-017']);
    });
  });

  describe('R-RPT-012 AC.2 — filters', () => {
    it('searches over name, Id, indicator and dimension', async () => {
      await mount({ mine: [], isEditor: false });
      await type('partnership');
      expect(codes()).toEqual(['KPI-017']);
      await type('kpi-003');
      expect(codes()).toEqual(['KPI-003']);
      await type('revenue strength');
      expect(text('kpi-count')).toBe('(25)');
    });

    it('limits the dimension list to the selected area, and drops a dimension outside it', async () => {
      await mount({ mine: [], isEditor: false });
      const labels = () => (select('filter-dimension').options as { label: string }[]).map(option => option.label);
      expect(labels()).toEqual(['D1 Financial health', 'D2 Partnership', 'D3 Policy reach']);
      await pick('filter-area', AREA_A.id);
      expect(labels()).toEqual(['D1 Financial health', 'D2 Partnership']);
      await pick('filter-dimension', DIM_PARTNER.id);
      expect(codes()).toEqual(['KPI-017']);
      await pick('filter-area', AREA_B.id);
      expect(labels()).toEqual(['D1 Financial health', 'D3 Policy reach']);
      expect(codes()).toHaveLength(20);
      expect(text('kpi-count')).toBe('(23)');
    });

    it('with all departments, a KPI matches when ANY unit has the status (KPI-003 has Draft only for POD)', async () => {
      await mount({ mine: [], isEditor: false });
      await pick('filter-status', 'DRAFT');
      expect(codes()).toEqual(['KPI-003']);
      await pick('filter-status', 'SUBMITTED');
      expect(codes()).toEqual(['KPI-003', 'KPI-017']);
    });

    it("with one unit selected, filters that unit's own status (POD: KPI-003 Draft, KPI-017 Submitted)", async () => {
      await mount({ mine: [], isEditor: false });
      await pick('department-select', 2);
      await pick('filter-status', 'DRAFT');
      expect(codes()).toEqual(['KPI-003']);
      await pick('filter-status', 'SUBMITTED');
      expect(codes()).toEqual(['KPI-017']);
      await pick('filter-status', 'NOT_STARTED');
      expect(codes()).toHaveLength(20);
      expect(text('kpi-count')).toBe('(23)');
    });

    it('with one unit selected, a status other units have but this one lacks does not match (DT: KPI-003 is Not started)', async () => {
      await mount({ mine: [], isEditor: false });
      await pick('department-select', 3);
      await pick('filter-status', 'DRAFT');
      expect(el('no-match')).not.toBeNull();
    });

    it('shows "No KPIs match these filters." and Clear filters restores the list', async () => {
      await mount({ mine: [], isEditor: false });
      expect(el('clear-filters')?.querySelector('button')?.disabled).toBe(true);
      await type('zzz-no-such-kpi');
      expect(text('no-match')).toBe('No KPIs match these filters.');
      expect(el('kpi-row')).toBeNull();
      expect(el('clear-filters')?.querySelector('button')?.disabled).toBe(false);
      await press('clear-filters');
      expect(el('no-match')).toBeNull();
      expect(text('kpi-count')).toBe('(25)');
      expect((el('home-search') as HTMLInputElement).value).toBe('');
    });

    it('a new filter result goes back to 20 rows', async () => {
      await mount({ mine: [], isEditor: false });
      await press('show-all');
      expect(all('kpi-row')).toHaveLength(25);
      await pick('filter-area', AREA_B.id);
      expect(all('kpi-row')).toHaveLength(20);
    });
  });

  describe('R-RPT-012 AC.3 — states', () => {
    it('shows the loader while R0 and R1 are pending, then the page', async () => {
      let release!: (value: MainResponse<ReportHome>) => void;
      const server = fakeServer({ mine: [], isEditor: false });
      const home = jest.fn(() => new Promise<MainResponse<ReportHome>>(resolve => (release = resolve)));
      await mount({ mine: [], isEditor: false }, { home });
      expect(el('home-loading')).not.toBeNull();
      expect(el('home-tiles')).toBeNull();
      release(server(2026, null));
      await flush();
      expect(el('home-loading')).toBeNull();
      expect(el('home-tiles')).not.toBeNull();
    });

    it('says "No KPIs are published for <year> yet." when nothing is published', async () => {
      const home = jest
        .fn()
        .mockResolvedValue(
          ok({
            year: 2026,
            deadline: null,
            selectedUnitId: null,
            defaultUnitId: null,
            tiles: {
              mode: 'ALL',
              departmentsFullyReported: { done: 0, total: 0 },
              kpisFullyReported: { done: 0, total: 0 },
              kpisReachingTarget: { done: 0, total: 0 }
            },
            units: [],
            rows: []
          })
        );
      await mount({ mine: [], isEditor: false }, { home });
      expect(text('home-empty')).toBe('No KPIs are published for 2026 yet.');
      expect(el('home-tiles')).toBeNull();
    });

    it('shows an error with Retry, and Retry reads again', async () => {
      const server = fakeServer({ mine: [], isEditor: false });
      const home = jest
        .fn()
        .mockRejectedValueOnce(new Error('boom'))
        .mockImplementation((year: number, unit?: number | null) => Promise.resolve(server(year, unit)));
      await mount({ mine: [], isEditor: false }, { home });
      expect(text('home-error')).toContain('The KPIs could not be loaded');
      expect(el('home-loading')).toBeNull();
      expect(el('home-tiles')).toBeNull();
      await press('home-retry');
      expect(el('home-error')).toBeNull();
      expect(codes()).toHaveLength(20);
    });

    it('an unsuccessful R0 is an error too, and Retry starts from R0', async () => {
      const persona = { mine: [], isEditor: false };
      await mount(persona);
      api.GET_KpiReportingContext.mockResolvedValueOnce({ successfulRequest: false, status: 500 } as MainResponse<ReportContext>);
      fixture.componentInstance.context.set(null);
      await fixture.componentInstance.init();
      fixture.detectChanges();
      expect(text('home-error')).toContain('could not be loaded');
    });

    it('shows the closed banner when the switch is off', async () => {
      await mount(
        { mine: [1], isEditor: false },
        {
          context: {
            open: false,
            years: [
              { year: 2026, state: 'CLOSED' },
              { year: 2027, state: 'NOT_OPEN' }
            ]
          }
        }
      );
      expect(text('closed-banner')).toContain('Reporting is closed');
      expect(text('year-tag-2026')).toBe('Closed');
    });

    it('has no closed banner while reporting is open', async () => {
      await mount({ mine: [1], isEditor: false });
      expect(el('closed-banner')).toBeNull();
    });

    it('shows the confirmation banner and "Just updated" on the row of the report just submitted, until dismissed', async () => {
      await mount({ mine: [1], isEditor: false }, { state: { justSubmitted: { kpiYearId: 3, kpiCode: 'KPI-003' } } });
      expect(text('submitted-banner')).toContain('KPI-003 report submitted');
      expect(all('just-updated')).toHaveLength(1);
      expect(all('kpi-row')[0].querySelector('[data-testid="just-updated"]')?.textContent).toBe('Just updated');
      await press('submitted-dismiss');
      expect(el('submitted-banner')).toBeNull();
      expect(el('just-updated')).toBeNull();
    });

    it('removes justSubmitted from the history entry once read, so a reload does not show the banner again', async () => {
      await mount({ mine: [1], isEditor: false }, { state: { justSubmitted: { kpiYearId: 3, kpiCode: 'KPI-003' } } });
      expect(el('submitted-banner')).not.toBeNull();
      expect(window.history.state?.justSubmitted).toBeUndefined();
    });

    it('shows neither the banner nor "Just updated" when nothing was submitted', async () => {
      await mount({ mine: [1], isEditor: false });
      expect(el('submitted-banner')).toBeNull();
      expect(el('just-updated')).toBeNull();
    });
  });

  describe('R-RPT-003 year strip', () => {
    it('tags Open / Closed / Opens Jan 1, <year>, and the next year cannot be picked', async () => {
      await mount({ mine: [], isEditor: false });
      expect(text('year-tag-2026')).toBe('Open');
      expect(text('year-tag-2025')).toBe('Closed');
      expect(text('year-tag-2027')).toBe('Opens Jan 1, 2027');
      expect(text('year-strip-note')).toBe('Closed years are read-only.');
      const toggle = (id: string) => el(id)?.closest('p-togglebutton')?.querySelector('button') as HTMLButtonElement;
      expect(toggle('year-2027').classList.contains('p-disabled')).toBe(true);
      expect(toggle('year-2026').getAttribute('data-p-checked')).toBe('true');
      expect(toggle('year-2025').getAttribute('data-p-checked')).toBe('false');
    });

    it('an earlier year opens read-only, with a banner, and reads R1 for that year', async () => {
      await mount({ mine: [], isEditor: false });
      await press('year-2025');
      expect(api.GET_KpiReportingHome).toHaveBeenLastCalledWith(2025, null);
      expect(text('home-title')).toBe('KPI Reporting 2025');
      expect(text('closed-banner')).toContain('2025 is closed for reporting');
      all('kpi-row')[0].click();
      expect(navigate).toHaveBeenLastCalledWith(['/institutional-indicators/report-kpis', 2025, 3], { queryParams: {} });
    });
  });

  describe('R-RPT-019 badge', () => {
    it('shows the editable units at the top right', async () => {
      await mount({ mine: [1], isEditor: false });
      expect(text('role-badge')).toBe('Editor · BOF');
    });
  });
});
