// @akili-spec institutional-performance/institutional-indicators
import 'reflect-metadata';
import 'dotenv/config';
import { TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { KpiReadService } from '../src/domain/entities/institutional-kpis/kpi-read.service';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';
import {
  bootKpiModule,
  bulkSeedKpis,
  createKpiWorld,
  deleteKpiRows,
  KpiWorld,
} from './support/kpi-read-fixtures';

/**
 * T-09, NFR-KPI-001: the server read of a year of 300 KPI years (K1) takes
 * at most 500 ms (p95).
 *
 * Method: 300 KPIs in one `__T10_` portfolio-year (two people and three
 * units each, so the joins do real work), a full UNTIMED pass of 20 calls,
 * then 3 runs of 100 timed calls each. p95 of a run is its 95th smallest value
 * (nearest rank). The verdict is the p95 of every run against the budget, so
 * the disqualifier gates on the spread of the p95 values: (max - min) / min
 * over the three run p95s. The spread of the run medians is gated too. Above
 * 30 % on either the verdict is INCONCLUSIVE and the test fails with that
 * word, so a noisy reading can never be read as a pass (tasks.md T-09
 * Disqualifier). 100 calls per run (not 20) make the p95 stable: on 20 samples
 * it is the second largest, so one slow call moved it by 20 %.
 *
 * KZ-017, what this cannot reach: local MySQL on this machine, the service
 * only (no HTTP, no JSON serialisation, no network), the steady state after
 * the warm-up. Timings are meaningful only when nothing else runs; the
 * integration config uses `maxWorkers: 1`, but a parallel build or another
 * agent still distorts them.
 */
describe('KPI read service NFR-KPI-001 timing against real MySQL (T-09)', () => {
  const ROWS = 300;
  const RUNS = 3;
  const CALLS = 100;
  const WARM_UP_CALLS = 20;
  const BUDGET_MS = 500;
  const MAX_SPREAD = 0.3;

  let dataSource: DataSource;
  let fixtures: StrategyFrameworkFixtures;
  let moduleRef: TestingModule;
  let reader: KpiReadService;
  let world: KpiWorld;

  const p95 = (samples: number[]): number => {
    const sorted = [...samples].sort((a, b) => a - b);
    return sorted[Math.ceil(0.95 * sorted.length) - 1];
  };
  const round = (value: number): number => Math.round(value * 100) / 100;

  beforeAll(async () => {
    dataSource = await createStfDataSource('institutional-kpis-read-timing');
    fixtures = new StrategyFrameworkFixtures(dataSource);
    moduleRef = await bootKpiModule(dataSource);
    reader = moduleRef.get(KpiReadService, { strict: false });
    const carnet = (
      (await dataSource.query(
        'SELECT carnet FROM alliance_user_staff WHERE is_active = 1 ORDER BY carnet LIMIT 1',
      )) as Array<{ carnet: string }>
    )[0].carnet;
    world = await createKpiWorld(dataSource, fixtures, 'TIMING');
    await bulkSeedKpis(dataSource, world, 2026, ROWS, 1, carnet);
  }, 120000);

  afterAll(async () => {
    try {
      await deleteKpiRows(dataSource, fixtures?.portfolioIds ?? []);
      await fixtures?.cleanup();
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  it('K1 of 300 KPI years: p95 <= 500 ms, three runs with a spread under 30 %', async () => {
    const call = async () => {
      const list = await reader.getYearList(world.portfolioId, 2026);
      expect(list.rows).toHaveLength(ROWS);
    };
    for (let w = 0; w < WARM_UP_CALLS; w++) await call();

    const p95s: number[] = [];
    const medians: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      const samples: number[] = [];
      for (let c = 0; c < CALLS; c++) {
        const started = process.hrtime.bigint();
        await call();
        samples.push(Number(process.hrtime.bigint() - started) / 1e6);
      }
      p95s.push(p95(samples));
      medians.push([...samples].sort((a, b) => a - b)[CALLS / 2]);
    }
    const spreadOf = (values: number[]) =>
      (Math.max(...values) - Math.min(...values)) / Math.min(...values);
    const spread = spreadOf(medians);
    const p95Spread = spreadOf(p95s);
    console.log(
      `[T-09] K1 ${ROWS} rows, ${RUNS} runs x ${CALLS} calls: ` +
        `p95 per run = ${p95s.map((v) => round(v)).join(' / ')} ms, ` +
        `median per run = ${medians.map((v) => round(v)).join(' / ')} ms, ` +
        `median spread = ${round(spread * 100)} %, p95 spread = ${round(p95Spread * 100)} %`,
    );

    const fmt = (values: number[]) => values.map((v) => round(v)).join(' / ');
    if (p95Spread > MAX_SPREAD || spread > MAX_SPREAD) {
      throw new Error(
        `INCONCLUSIVE: spread above ${MAX_SPREAD * 100} % (p95 spread ${round(p95Spread * 100)} %, median spread ${round(spread * 100)} %; p95 per run ${fmt(p95s)} ms, median per run ${fmt(medians)} ms); this is not a pass`,
      );
    }
    expect(Math.max(...p95s)).toBeLessThanOrEqual(BUDGET_MS);
  }, 120000);

  it('removes every row it seeded', async () => {
    await deleteKpiRows(dataSource, fixtures.portfolioIds);

    const [left] = (await dataSource.query(
      `SELECT COUNT(*) AS n FROM institutional_kpi_years WHERE portfolio_id = ?`,
      [world.portfolioId],
    )) as Array<{ n: number | string }>;
    expect(Number(left.n)).toBe(0);
  });
});
