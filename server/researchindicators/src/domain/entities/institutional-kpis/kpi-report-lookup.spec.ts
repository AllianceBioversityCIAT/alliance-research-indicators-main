// @akili-spec institutional-performance/kpi-reporting
import { KpiReportLookup } from './kpi-report-lookup';

describe('KpiReportLookup (design 5.3, D-RPT-7)', () => {
  it('is empty when nothing is registered', async () => {
    const lookup = new KpiReportLookup();
    await expect(lookup.findByKpiYearUnits(1, [5, 6])).resolves.toEqual([]);
  });

  it('passes the KPI-year id and the unit ids to every provider and concatenates', async () => {
    const lookup = new KpiReportLookup();
    const a = jest.fn(async () => [{ orgUnitId: 5, status: 'DRAFT' as const }]);
    const b = jest.fn(async () => [
      { orgUnitId: 6, status: 'SUBMITTED' as const },
    ]);
    lookup.register({ consumerName: 'a', findByKpiYearUnits: a });
    lookup.register({ consumerName: 'b', findByKpiYearUnits: b });
    await expect(lookup.findByKpiYearUnits(70, [5, 6])).resolves.toEqual([
      { orgUnitId: 5, status: 'DRAFT' },
      { orgUnitId: 6, status: 'SUBMITTED' },
    ]);
    expect(a).toHaveBeenCalledWith(70, [5, 6]);
    expect(b).toHaveBeenCalledWith(70, [5, 6]);
  });

  it('does not call a provider when no unit is asked about', async () => {
    const lookup = new KpiReportLookup();
    const provider = jest.fn(async () => []);
    lookup.register({ consumerName: 'a', findByKpiYearUnits: provider });
    await lookup.findByKpiYearUnits(70, []);
    expect(provider).not.toHaveBeenCalled();
  });

  it('deduplicates by consumerName: a second registration replaces the first', async () => {
    const lookup = new KpiReportLookup();
    const make = () => ({
      consumerName: 'same',
      findByKpiYearUnits: async () => [
        { orgUnitId: 5, status: 'DRAFT' as const },
      ],
    });
    lookup.register(make());
    lookup.register(make());
    expect(lookup.getConsumerNames()).toEqual(['same']);
    await expect(lookup.findByKpiYearUnits(1, [5])).resolves.toHaveLength(1);
  });
});
