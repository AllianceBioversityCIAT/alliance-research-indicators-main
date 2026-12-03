// @akili-spec changes/kpi-reporting-year
import { DataSource } from 'typeorm';
import { AppConfig } from '../app-config/entities/app-config.entity';
import { AppConfigKey } from '../app-config/enum/app-config-key.enum';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { KpiReportingYearResolver } from './kpi-reporting-year.resolver';

type ConfigRow = {
  key: string;
  simple_value: string | null;
  is_active: boolean;
};
type FindWhere = { key?: string; is_active?: boolean };

/** Applies the `where` the resolver sends, so dropping `is_active` is seen. */
function matchingRow(rows: ConfigRow[], where: FindWhere): ConfigRow | null {
  return (
    rows.find(
      (row) =>
        (where.key === undefined || row.key === where.key) &&
        (where.is_active === undefined || row.is_active === where.is_active),
    ) ?? null
  );
}

describe('KpiReportingYearResolver (R-KRY-001)', () => {
  let resolver: KpiReportingYearResolver;
  let rows: ConfigRow[];
  let findOne: jest.Mock;
  let getRepository: jest.Mock;
  let warnSpy: jest.SpyInstance;

  const seed = (value: string | null, is_active = true) => {
    rows = [{ key: 'KPI.REPORTING_YEAR', simple_value: value, is_active }];
  };

  beforeEach(() => {
    rows = [];
    findOne = jest.fn(async (options?: { where?: FindWhere }) =>
      matchingRow(rows, options?.where ?? {}),
    );
    getRepository = jest.fn().mockReturnValue({ findOne });
    warnSpy = jest
      .spyOn(LoggerUtil.prototype, '_warn')
      .mockImplementation(() => undefined);
    resolver = new KpiReportingYearResolver({
      getRepository,
    } as unknown as DataSource);
  });

  afterEach(() => jest.restoreAllMocks());

  it('reads the active KPI.REPORTING_YEAR row of AppConfig', async () => {
    seed('2026');
    await resolver.resolve();
    expect(getRepository).toHaveBeenCalledWith(AppConfig);
    expect(findOne).toHaveBeenCalledWith({
      where: { key: AppConfigKey.KPI_REPORTING_YEAR, is_active: true },
    });
  });

  it.each([
    ['2026', 2026],
    [' 2027 ', 2027],
    ['2000', 2000],
    ['2100', 2100],
  ])('value %j resolves to %i without a warning', async (value, expected) => {
    seed(value);
    await expect(resolver.resolve()).resolves.toBe(expected);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('a missing row resolves to null with a warning naming the key', async () => {
    await expect(resolver.resolve()).resolves.toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('KPI.REPORTING_YEAR');
  });

  it('an inactive row resolves to null', async () => {
    seed('2027', false);
    await expect(resolver.resolve()).resolves.toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it.each(['abc', '26', '2026.5', '1999', '2101', ''])(
    'invalid value %j resolves to null and warns with key and raw value',
    async (value) => {
      seed(value);
      await expect(resolver.resolve()).resolves.toBeNull();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const message = warnSpy.mock.calls[0][0] as string;
      expect(message).toContain('KPI.REPORTING_YEAR');
      expect(message).toContain(JSON.stringify(value));
    },
  );

  it('a failed query rejects (fail closed, D-KRY-8)', async () => {
    findOne.mockRejectedValueOnce(new Error('db down'));
    await expect(resolver.resolve()).rejects.toThrow('db down');
  });

  it('reads on every call: a changed row is seen by the next call', async () => {
    seed('2026');
    await expect(resolver.resolve()).resolves.toBe(2026);
    seed('2030');
    await expect(resolver.resolve()).resolves.toBe(2030);
    expect(findOne).toHaveBeenCalledTimes(2);
  });
});
