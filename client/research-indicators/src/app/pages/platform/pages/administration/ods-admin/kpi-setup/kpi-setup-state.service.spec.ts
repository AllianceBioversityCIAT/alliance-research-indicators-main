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
  // RY 2027: 2026 is past, 2027 is the reporting year, the rest are planning (three phases, so a year switch can be told apart).
  reportingYear: 2027,
  years: [
    { year: 2026, count: 67, phase: 'past' },
    { year: 2027, count: 0, phase: 'reporting' },
    { year: 2028, count: 1, phase: 'planning' },
    { year: 2029, count: 0, phase: 'planning' },
    { year: 2030, count: 0, phase: 'planning' }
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
        reportingYear: null,
        years: [
          { year: 2020, count: 3, phase: null },
          { year: 2021, count: 0, phase: null }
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

  // @akili-spec changes/kpi-reporting-year T-04 — R-KRY-003, R-KRY-005, R-KRY-006 (state half), NFR-KRY-001.
  // KZ-017: mocked K0 responses; whether the real server sends these phases is the server specs' proof.
  describe('year phase and read-only (changes/kpi-reporting-year T-04)', () => {
    it('follows the selected year across a year switch: past, then reporting, then planning', async () => {
      await service.load();
      expect(service.reportingYear()).toBe(2027);
      expect(service.yearPhase()).toBe('past');
      expect(service.readOnly()).toBe(true);
      await service.selectYear(2027);
      expect(service.yearPhase()).toBe('reporting');
      expect(service.readOnly()).toBe(false);
      await service.selectYear(2028);
      expect(service.yearPhase()).toBe('planning');
      expect(service.readOnly()).toBe(false);
    });

    it('takes the phase the server sends and never compares years (a year below RY marked planning is not read-only)', async () => {
      api.GET_InstitutionalKpiContext.mockResolvedValue(
        ok({ ...KPI_CONTEXT, years: KPI_CONTEXT.years.map(row => (row.year === 2026 ? { ...row, phase: 'planning' } : row)) })
      );
      await service.load();
      expect(service.year()).toBe(2026);
      expect(service.yearPhase()).toBe('planning');
      expect(service.readOnly()).toBe(false);
    });

    it('has no phase and is not read-only when the reporting year is unset', async () => {
      api.GET_InstitutionalKpiContext.mockResolvedValue(
        ok({ ...KPI_CONTEXT, reportingYear: null, years: KPI_CONTEXT.years.map(row => ({ ...row, phase: null })) })
      );
      await service.load();
      expect(service.reportingYear()).toBeNull();
      expect(service.yearPhase()).toBeNull();
      expect(service.readOnly()).toBe(false);
    });

    describe('refreshContext', () => {
      const MOVED: KpiContext = {
        ...KPI_CONTEXT,
        reportingYear: 2026,
        years: KPI_CONTEXT.years.map(row => ({ ...row, phase: row.year === 2026 ? 'reporting' : 'planning' }))
      } as KpiContext;

      it('updates years and the reporting year, so the selected year changes phase, and touches nothing else', async () => {
        await service.load();
        service.deadlineDraft.set('typed, not saved');
        const rows = service.rows();
        const cards = service.cards();
        const deadline = service.deadline();
        const yearReads = api.GET_InstitutionalKpiYear.mock.calls.length;
        const frameworkReads = api.GET_StrategyFramework.mock.calls.length;
        expect(service.readOnly()).toBe(true);
        api.GET_InstitutionalKpiContext.mockResolvedValue(ok(MOVED));
        await service.refreshContext();
        expect(service.reportingYear()).toBe(2026);
        expect(service.years().map(row => row.phase)).toEqual(['reporting', 'planning', 'planning', 'planning', 'planning']);
        expect(service.yearPhase()).toBe('reporting');
        expect(service.readOnly()).toBe(false);
        expect(service.rows()).toBe(rows);
        expect(service.cards()).toBe(cards);
        expect(service.deadline()).toBe(deadline);
        expect(service.deadlineDraft()).toBe('typed, not saved');
        expect(service.loading()).toBe(false);
        expect(service.year()).toBe(2026);
        expect(api.GET_InstitutionalKpiYear.mock.calls.length).toBe(yearReads);
        expect(api.GET_StrategyFramework.mock.calls.length).toBe(frameworkReads);
        expect(api.GET_InstitutionalKpiContext).toHaveBeenLastCalledWith(2);
      });

      it('does not touch loading or drop a year read that is in flight', async () => {
        await service.load();
        let resolve: (value: MainResponse<ReturnType<typeof yearView>>) => void = () => undefined;
        api.GET_InstitutionalKpiYear.mockReturnValue(new Promise(done => (resolve = done)));
        const switching = service.selectYear(2028);
        expect(service.loading()).toBe(true);
        api.GET_InstitutionalKpiContext.mockResolvedValue(ok(MOVED));
        await service.refreshContext();
        expect(service.loading()).toBe(true);
        resolve(ok(yearView(2028, 'June 2028', [])));
        await switching;
        expect(service.loading()).toBe(false);
        expect(service.deadline()).toBe('June 2028');
        expect(service.loadError()).toBeNull();
      });

      it.each([
        ['an unsuccessful response', () => Promise.resolve(failed(500, { description: 'down' }))],
        ['a rejected request', () => Promise.reject(new Error('network'))]
      ])('stays silent on %s: nothing is replaced and no error is shown', async (_name, answer) => {
        await service.load();
        const years = service.years();
        api.GET_InstitutionalKpiContext.mockImplementation(answer);
        await expect(service.refreshContext()).resolves.toBeUndefined();
        expect(service.years()).toBe(years);
        expect(service.reportingYear()).toBe(2027);
        expect(service.loadError()).toBeNull();
      });

      it('does nothing before a portfolio is known', async () => {
        await service.refreshContext();
        expect(api.GET_InstitutionalKpiContext).not.toHaveBeenCalled();
      });
    });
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

    it('on a 409 year_read_only refreshes the context, keeps the draft and shows the server message', async () => {
      const refresh = jest.spyOn(service, 'refreshContext');
      api.PUT_InstitutionalKpiDeadline.mockResolvedValue(
        failed(409, {
          description: 'ConflictException',
          errors: {
            description: '2026 is read-only: years before the reporting year (2027) cannot be changed.',
            rule: 'year_read_only',
            year: 2026,
            reportingYear: 2027
          }
        })
      );
      service.deadlineDraft.set('March 2027');
      await service.saveDeadline();
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(service.deadlineDraft()).toBe('March 2027');
      expect(service.deadlineError()).toBe('2026 is read-only: years before the reporting year (2027) cannot be changed.');
    });

    it('does not refresh the context on a 409 that is not year_read_only', async () => {
      const refresh = jest.spyOn(service, 'refreshContext');
      api.PUT_InstitutionalKpiDeadline.mockResolvedValue(failed(409, { description: 'Another change is in progress, try again' }));
      service.deadlineDraft.set('March 2027');
      await service.saveDeadline();
      expect(refresh).not.toHaveBeenCalled();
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
