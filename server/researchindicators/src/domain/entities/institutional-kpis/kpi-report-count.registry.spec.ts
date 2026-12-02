// @akili-spec institutional-performance/institutional-indicators
import { KpiReportCountRegistry } from './kpi-report-count.registry';

describe('KpiReportCountRegistry (design 5.6)', () => {
  it('reads zeros for every id when nothing is registered', async () => {
    const registry = new KpiReportCountRegistry();
    await expect(registry.countByKpiYearIds([1, 2])).resolves.toEqual({
      1: { reports: 0, sharedContributions: 0 },
      2: { reports: 0, sharedContributions: 0 },
    });
  });

  it('sums providers and treats a missing id as zero', async () => {
    const registry = new KpiReportCountRegistry();
    registry.register({
      consumerName: 'a',
      countByKpiYearIds: async () => ({
        1: { reports: 2, sharedContributions: 1 },
      }),
    });
    registry.register({
      consumerName: 'b',
      countByKpiYearIds: async () => ({
        1: { reports: 1, sharedContributions: 0 },
        2: { reports: 4, sharedContributions: 5 },
      }),
    });
    await expect(registry.countByKpiYearIds([1, 2, 3])).resolves.toEqual({
      1: { reports: 3, sharedContributions: 1 },
      2: { reports: 4, sharedContributions: 5 },
      3: { reports: 0, sharedContributions: 0 },
    });
  });

  it('deduplicates by consumerName: a second registration replaces the first', async () => {
    const registry = new KpiReportCountRegistry();
    const make = (reports: number) => ({
      consumerName: 'same',
      countByKpiYearIds: async () => ({
        1: { reports, sharedContributions: 0 },
      }),
    });
    registry.register(make(5));
    registry.register(make(5));
    expect(registry.getConsumerNames()).toEqual(['same']);
    expect((await registry.countByKpiYearIds([1]))[1].reports).toBe(5);
  });
});
