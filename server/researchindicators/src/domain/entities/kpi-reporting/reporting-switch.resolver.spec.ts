// @akili-spec institutional-performance/kpi-reporting
import { DataSource } from 'typeorm';
import { AppConfig } from '../app-config/entities/app-config.entity';
import { AppConfigKey } from '../app-config/enum/app-config-key.enum';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { ReportingSwitchResolver } from './reporting-switch.resolver';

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

describe('ReportingSwitchResolver (R-RPT-002, DC-8)', () => {
  let resolver: ReportingSwitchResolver;
  let rows: ConfigRow[];
  let findOne: jest.Mock;
  let getRepository: jest.Mock;
  let warnSpy: jest.SpyInstance;

  const seed = (value: string | null, is_active = true) => {
    rows = [{ key: 'KPI.REPORTING_OPEN', simple_value: value, is_active }];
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
    resolver = new ReportingSwitchResolver({
      getRepository,
    } as unknown as DataSource);
  });

  afterEach(() => jest.restoreAllMocks());

  it('the key is the literal KPI.REPORTING_OPEN', () => {
    expect(AppConfigKey.KPI_REPORTING_OPEN).toBe('KPI.REPORTING_OPEN');
  });

  it('reads the active KPI.REPORTING_OPEN row of AppConfig', async () => {
    seed('true');
    await resolver.isOpen();
    expect(getRepository).toHaveBeenCalledWith(AppConfig);
    expect(findOne).toHaveBeenCalledWith({
      where: { key: AppConfigKey.KPI_REPORTING_OPEN, is_active: true },
    });
  });

  it.each([
    ['true', true],
    [' TRUE ', true],
    ['True', true],
    ['false', false],
    [' False ', false],
  ])('value %j -> %s, with no warning', async (value, expected) => {
    seed(value);
    await expect(resolver.isOpen()).resolves.toBe(expected);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each([['yes'], ['1'], [''], ['   '], ['truee']])(
    'unparseable value %j -> false plus a warning',
    async (value) => {
      seed(value);
      await expect(resolver.isOpen()).resolves.toBe(false);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    },
  );

  it('a null simple_value -> false plus a warning', async () => {
    seed(null);
    await expect(resolver.isOpen()).resolves.toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('a missing row -> false plus a warning', async () => {
    await expect(resolver.isOpen()).resolves.toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('an inactive row saying true -> false plus a warning', async () => {
    seed('true', false);
    await expect(resolver.isOpen()).resolves.toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('does not cache: two calls read twice and the second sees the new value (K-016)', async () => {
    seed('false');
    await expect(resolver.isOpen()).resolves.toBe(false);
    seed('true');
    await expect(resolver.isOpen()).resolves.toBe(true);
    expect(findOne).toHaveBeenCalledTimes(2);
  });

  it('a failed query is not swallowed', async () => {
    findOne.mockRejectedValueOnce(new Error('db down'));
    await expect(resolver.isOpen()).rejects.toThrow('db down');
  });
});
