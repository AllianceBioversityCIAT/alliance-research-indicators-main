// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { CurrentUserUtil } from '../../shared/utils/current-user.util';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { ReportingYearResolver } from '../../shared/utils/reporting-year.resolver';
import { PiDigestPeriodBounds } from './period/pi-digest-period';
import { PiDigestService } from './pi-digest.service';
import { PiDigestRepository } from './repositories/pi-digest.repository';

const period: PiDigestPeriodBounds = {
  start: new Date('2026-11-18T10:00:00.000Z'),
  end: new Date('2026-11-25T10:00:00.000Z'),
};

const portfolioRow = (index: number) => ({
  carnet: `PI-${String(index).padStart(2, '0')}`,
  name: `PI ${index}`,
  email: `pi-${String(index).padStart(2, '0')}@example.test`,
  sec_user_id: index + 1,
  project_code: `P-${String(index).padStart(2, '0')}`,
  project_title: `Project ${index}`,
  project_created_at: '2020-01-01 00:00:00',
  active_delegate_count: 1,
});

describe('PiDigestService', () => {
  const query = jest.fn();
  const resolve = jest.fn();
  let service: PiDigestService;
  let debug: jest.SpyInstance;

  beforeEach(async () => {
    query.mockReset();
    resolve.mockReset();
    resolve.mockResolvedValue(2026);
    query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (!String(sql).includes('active_delegate_count')) return [];
      const scopedToOnePi = params.some((param) => typeof param === 'string');
      return scopedToOnePi
        ? [portfolioRow(0)]
        : Array.from({ length: 50 }, (_, index) => portfolioRow(index));
    });

    const throwingUser = new Proxy(
      {},
      {
        get(_target, prop) {
          if (
            prop === 'user' ||
            prop === 'email' ||
            prop === 'user_id' ||
            prop === 'roles' ||
            prop === 'audit'
          ) {
            throw new Error('CurrentUserUtil accessed without a request');
          }
          return undefined;
        },
      },
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        PiDigestService,
        PiDigestRepository,
        { provide: DataSource, useValue: { query } },
        { provide: ReportingYearResolver, useValue: { resolve } },
        { provide: CurrentUserUtil, useValue: throwingUser },
      ],
    }).compile();

    service = moduleRef.get(PiDigestService);
    debug = jest.spyOn(LoggerUtil.prototype, '_debug').mockImplementation();
  });

  afterEach(() => {
    debug.mockRestore();
  });

  it('issues 7 queries for 1 PI and for 50 different PIs', async () => {
    await service.aggregateForPi('PI-00', period);
    expect(query).toHaveBeenCalledTimes(7);
    expect(resolve).toHaveBeenCalledTimes(1);

    query.mockClear();
    debug.mockClear();
    const payloads = await service.aggregateAll(period);

    expect(query).toHaveBeenCalledTimes(7);
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(payloads).toHaveLength(50);
    expect(new Set(payloads.map((payload) => payload.pi.carnet)).size).toBe(50);
    for (const [sql] of query.mock.calls) {
      expect(String(sql)).not.toMatch(
        /\b(INSERT\s+(IGNORE\s+)?INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|REPLACE\s+INTO)\b/i,
      );
    }
    expect(debug).toHaveBeenCalledTimes(1);
    const line = String(debug.mock.calls[0][0]);
    expect(line).toContain('pi_count=50');
    expect(line).toMatch(/ms=\d+/);
    expect(line).not.toContain('PI-');
    expect(line).not.toContain('@');
  });

  it('does not read CurrentUserUtil when there is no request', async () => {
    await expect(service.aggregateAll(period)).resolves.toHaveLength(50);
    await expect(
      service.aggregateForPi('PI-00', period),
    ).resolves.toMatchObject({ pi: { carnet: 'PI-00' } });
  });

  it('follows the reporting year returned on each call', async () => {
    resolve.mockReset();
    resolve.mockResolvedValueOnce(2026).mockResolvedValueOnce(2027);

    const first = await service.aggregateForPi('PI-00', period);
    const second = await service.aggregateForPi('PI-00', period);

    expect(first.statistics.reporting_year).toBe(2026);
    expect(second.statistics.reporting_year).toBe(2027);
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it('throws NotFoundException when the single-PI portfolio is empty', async () => {
    query.mockImplementation(async () => []);

    await expect(service.aggregateForPi('NOPE', period)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.aggregateAll(period)).resolves.toEqual([]);
  });
});
