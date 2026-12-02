import { TestBed } from '@angular/core/testing';
import { FrameworkContext } from '@shared/interfaces/strategy-framework.interface';
import { KpiContext } from '@shared/interfaces/institutional-kpis.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ApiService } from '@shared/services/api.service';
import { FRAMEWORK_VIEW, kpiRow, yearView } from '../../../../../../testing/kpi-list.fixtures';
import { KpiSetupStateService, kpiYearLabel } from './kpi-setup-state.service';

// @akili-spec institutional-performance/institutional-indicators T-14 — R-KPI-017 AC.1, R-KPI-018.
// KZ-017: this reads mocked responses; it cannot show that the real K0/K1/K9 return these shapes (the server specs do).

const ok = <T>(data: T): MainResponse<T> =>
  ({ data, status: 200, description: 'ok', timestamp: '', path: '', successfulRequest: true }) as MainResponse<T>;

const failed = (status: number, errorDetail: unknown): MainResponse<never> =>
  ({
    data: undefined,
    status,
    description: 'error',
    timestamp: '',
    path: '',
    successfulRequest: false,
    errorDetail
  }) as unknown as MainResponse<never>;

const FRAMEWORK: FrameworkContext = {
  currentYear: 2026,
  defaultPortfolioId: 2,
  portfolios: [
    { id: 1, name: 'Portfolio 1', startYear: 2020, endYear: 2021, configured: false },
    { id: 2, name: 'Portfolio 2', startYear: 2026, endYear: 2030, configured: true }
  ]
};

const KPI_CONTEXT: KpiContext = {
  currentYear: 2026,
  startYear: 2026,
  endYear: 2030,
  defaultYear: 2026,
  years: [
    { year: 2026, count: 67 },
    { year: 2027, count: 0 },
    { year: 2028, count: 1 },
    { year: 2029, count: 0 },
    { year: 2030, count: 0 }
  ]
};

describe('KpiSetupStateService', () => {
  let api: {
    GET_StrategyFrameworkContext: jest.Mock;
    GET_InstitutionalKpiContext: jest.Mock;
    GET_StrategyFramework: jest.Mock;
    GET_InstitutionalKpiYear: jest.Mock;
    PUT_InstitutionalKpiDeadline: jest.Mock;
  };
  let service: KpiSetupStateService;

  beforeEach(() => {
    api = {
      GET_StrategyFrameworkContext: jest.fn().mockResolvedValue(ok(FRAMEWORK)),
      GET_InstitutionalKpiContext: jest.fn().mockResolvedValue(ok(KPI_CONTEXT)),
      GET_StrategyFramework: jest.fn().mockResolvedValue(ok(FRAMEWORK_VIEW)),
      GET_InstitutionalKpiYear: jest.fn().mockResolvedValue(ok(yearView(2026, 'end of February 2027 (to be confirmed)'))),
      PUT_InstitutionalKpiDeadline: jest.fn().mockResolvedValue(ok({ text: 'March 2027' }))
    };
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }] });
    service = TestBed.inject(KpiSetupStateService);
  });

  it('labels a year "<Y> · <n> KPIs", singular for one', () => {
    expect(kpiYearLabel(2026, 67)).toBe('2026 · 67 KPIs');
    expect(kpiYearLabel(2028, 1)).toBe('2028 · 1 KPI');
    expect(kpiYearLabel(2027, 0)).toBe('2027 · 0 KPIs');
  });

  it('defaults to the portfolio the server marks and to the server default year (2026, inside the range)', async () => {
    await service.load();
    expect(service.portfolioId()).toBe(2);
    expect(api.GET_InstitutionalKpiContext).toHaveBeenCalledWith(2);
    expect(service.year()).toBe(2026);
    expect(service.yearOptions().map(option => option.label)).toEqual([
      '2026 · 67 KPIs',
      '2027 · 0 KPIs',
      '2028 · 1 KPI',
      '2029 · 0 KPIs',
      '2030 · 0 KPIs'
    ]);
    expect(service.portfolioOptions().map(option => option.label)).toEqual(['Portfolio 1 · 2020–2021 (not configured)', 'Portfolio 2 · 2026–2030']);
    expect(service.deadline()).toBe('end of February 2027 (to be confirmed)');
    expect(service.deadlineDraft()).toBe('end of February 2027 (to be confirmed)');
    expect(service.loading()).toBe(false);
  });

  it('falls back to the first year when the server default is out of the list, and first portfolio without a default', async () => {
    api.GET_StrategyFrameworkContext.mockResolvedValue(ok({ ...FRAMEWORK, defaultPortfolioId: null }));
    api.GET_InstitutionalKpiContext.mockResolvedValue(ok({ ...KPI_CONTEXT, defaultYear: undefined as unknown as number }));
    await service.load();
    expect(service.portfolioId()).toBe(1);
    expect(service.year()).toBe(2026);
  });

  it('shows an empty deadline when the server holds none (null)', async () => {
    api.GET_InstitutionalKpiYear.mockResolvedValue(ok(yearView(2026, null)));
    await service.load();
    expect(service.deadline()).toBeNull();
    expect(service.deadlineDraft()).toBe('');
  });

  it('reloads the deadline of the chosen year and does not touch the other year', async () => {
    await service.load();
    api.GET_InstitutionalKpiYear.mockResolvedValue(ok(yearView(2027, null)));
    await service.selectYear(2027);
    expect(api.GET_InstitutionalKpiYear).toHaveBeenLastCalledWith(2, 2027);
    expect(service.year()).toBe(2027);
    expect(service.deadlineDraft()).toBe('');
    expect(api.PUT_InstitutionalKpiDeadline).not.toHaveBeenCalled();
  });

  it('switching portfolio reloads the years and picks the server default year again', async () => {
    await service.load();
    api.GET_InstitutionalKpiContext.mockResolvedValue(
      ok({
        ...KPI_CONTEXT,
        defaultYear: 2020,
        years: [
          { year: 2020, count: 3 },
          { year: 2021, count: 0 }
        ]
      })
    );
    api.GET_InstitutionalKpiYear.mockResolvedValue(ok(yearView(2020, null)));
    await service.selectPortfolio(1);
    expect(service.portfolioId()).toBe(1);
    expect(service.year()).toBe(2020);
    expect(service.years()).toHaveLength(2);
  });

  it('shows the error and keeps the page retryable when the context fails', async () => {
    api.GET_InstitutionalKpiContext.mockResolvedValue(failed(404, { description: 'Portfolio not found' }));
    await service.load();
    expect(service.loadError()).toBe('Portfolio not found');
    expect(service.loading()).toBe(false);
  });

  describe('saveDeadline', () => {
    beforeEach(async () => {
      await service.load();
    });

    it('saves the changed text for the portfolio and year, and adopts the response text', async () => {
      service.deadlineDraft.set('  March 2027  ');
      await service.saveDeadline();
      expect(api.PUT_InstitutionalKpiDeadline).toHaveBeenCalledWith({ portfolioId: 2, year: 2026, text: 'March 2027' });
      expect(service.deadline()).toBe('March 2027');
      expect(service.deadlineDraft()).toBe('March 2027');
    });

    it('does not call the server when the text is unchanged', async () => {
      await service.saveDeadline();
      expect(api.PUT_InstitutionalKpiDeadline).not.toHaveBeenCalled();
    });

    it('clears with an empty string and reads the cleared deadline back as null', async () => {
      api.PUT_InstitutionalKpiDeadline.mockResolvedValue(ok({ text: null }));
      service.deadlineDraft.set('');
      await service.saveDeadline();
      expect(api.PUT_InstitutionalKpiDeadline).toHaveBeenCalledWith({ portfolioId: 2, year: 2026, text: '' });
      expect(service.deadline()).toBeNull();
      expect(service.deadlineDraft()).toBe('');
    });

    it('sends one request when Enter and blur both fire while the save is in flight', async () => {
      service.deadlineDraft.set('March 2027');
      const first = service.saveDeadline();
      const second = service.saveDeadline();
      await Promise.all([first, second]);
      expect(api.PUT_InstitutionalKpiDeadline).toHaveBeenCalledTimes(1);
    });

    it('keeps the draft and shows the server message when the save fails (lock conflict 409)', async () => {
      api.PUT_InstitutionalKpiDeadline.mockResolvedValue(
        failed(409, { description: 'Another change is in progress, try again', errors: { retryable: true } })
      );
      service.deadlineDraft.set('March 2027');
      await service.saveDeadline();
      expect(service.deadlineError()).toBe('Another change is in progress, try again');
      expect(service.deadlineDraft()).toBe('March 2027');
      expect(service.deadline()).toBe('end of February 2027 (to be confirmed)');
      expect(service.deadlineSaving()).toBe(false);
    });

    it('drops the response of a save that finished after the year changed', async () => {
      let resolve: (value: MainResponse<{ text: string | null }>) => void = () => undefined;
      api.PUT_InstitutionalKpiDeadline.mockReturnValue(new Promise(done => (resolve = done)));
      service.deadlineDraft.set('March 2027');
      const saving = service.saveDeadline();
      api.GET_InstitutionalKpiYear.mockResolvedValue(ok(yearView(2027, null)));
      await service.selectYear(2027);
      resolve(ok({ text: 'March 2027' }));
      await saving;
      expect(service.year()).toBe(2027);
      expect(service.deadline()).toBeNull();
      expect(service.deadlineDraft()).toBe('');
    });
  });
});

// @akili-spec institutional-performance/institutional-indicators T-15 — list state (R-KPI-018, R-KPI-010 data).
describe('KpiSetupStateService list state', () => {
  const build = () => {
    const api = {
      GET_StrategyFrameworkContext: jest.fn().mockResolvedValue(ok(FRAMEWORK)),
      GET_StrategyFramework: jest.fn().mockResolvedValue(ok(FRAMEWORK_VIEW)),
      GET_InstitutionalKpiContext: jest.fn().mockResolvedValue(ok(KPI_CONTEXT)),
      GET_InstitutionalKpiYear: jest.fn().mockResolvedValue(ok(yearView(2026, null))),
      PUT_InstitutionalKpiDeadline: jest.fn()
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }] });
    return { api, service: TestBed.inject(KpiSetupStateService) };
  };

  it('keeps an equal sort as the same object, so a table that re-emits its sort cannot loop', () => {
    const { service } = build();
    service.setSort({ field: 'kpi', order: 1 });
    const first = service.sort();
    service.setSort({ field: 'kpi', order: 1 });
    expect(service.sort()).toBe(first);
    service.setSort({ field: 'kpi', order: -1 });
    expect(service.sort()).toEqual({ field: 'kpi', order: -1 });
  });

  it('keeps filters across a reload of the same portfolio and year, and drops them for another portfolio', async () => {
    const { service } = build();
    await service.load();
    service.patchFilters({ levelId: 11, smt: 'yes' });
    await service.load();
    expect(service.filters()).toMatchObject({ levelId: 11, smt: 'yes' });
    await service.selectPortfolio(1);
    expect(service.filters()).toMatchObject({ levelId: null, smt: 'any' });
  });

  it('opens and closes the editor, taking the indicator filter only for a blank one', () => {
    const { service } = build();
    service.patchFilters({ indicatorId: 5 });
    service.openEditor(9);
    expect(service.view()).toBe('editor');
    expect(service.editorTarget()).toEqual({ kpiYearId: 9, indicatorId: null });
    service.openEditor(null);
    expect(service.editorTarget()).toEqual({ kpiYearId: null, indicatorId: 5 });
    service.closeEditor();
    expect(service.view()).toBe('list');
    expect(service.editorTarget()).toBeNull();
  });

  it('does not ask for the year History before a portfolio and year are known', () => {
    const { service } = build();
    service.openYearHistory();
    expect(service.yearHistoryRequest()).toBeNull();
  });

  it('still loads the list when the framework tree fails, with options taken from the rows', async () => {
    const { api, service } = build();
    api.GET_StrategyFramework.mockResolvedValue({ data: undefined, status: 500, successfulRequest: false });
    api.GET_InstitutionalKpiYear.mockResolvedValue(ok(yearView(2026, null, [kpiRow({ code: 'KPI-1' })])));
    await service.load();
    expect(service.loadError()).toBeNull();
    expect(service.framework()).toBeNull();
    expect(service.filterOptions().indicators.map(option => option.value)).toEqual([101]);
    expect(service.filterOptions().areas).toEqual([]);
  });

  describe('previousYear (T-17, the empty-year carry forward offer)', () => {
    it('is the year before when that year holds KPIs, and null otherwise', async () => {
      const { service } = build();
      await service.load();
      expect(service.previousYear()).toBeNull(); // 2026 is the first year: nothing before it
      await service.selectYear(2027);
      expect(service.previousYear()).toBe(2026); // 2026 has 67
      await service.selectYear(2028);
      expect(service.previousYear()).toBeNull(); // 2027 has 0
      await service.selectYear(2029);
      expect(service.previousYear()).toBe(2028); // 2028 has 1
    });
  });

  it('closes the year History request', async () => {
    const { service } = build();
    await service.load();
    service.openYearHistory();
    expect(service.yearHistoryRequest()).toEqual({ portfolioId: 2, year: 2026 });
    service.closeYearHistory();
    expect(service.yearHistoryRequest()).toBeNull();
  });
});
