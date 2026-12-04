import { IndicatorsEnum } from '../indicators/enum/indicators.enum';
import { ResultStatusEnum } from '../result-status/enum/result-status.enum';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { PrmsAutoSyncTrigger } from './prms-auto-sync.trigger';
import type { PrmsSyncGateFacts } from './repositories/result-prms-sync-log.repository';

// @akili-spec changes/prms-auto-sync
const CALLER_ROW_ID = 11;
const VERSION_ID = 987;
const USER_ID = 42;

const eligibleFacts = (
  overrides: Partial<PrmsSyncGateFacts> = {},
): PrmsSyncGateFacts =>
  ({
    exists: true,
    result_id: VERSION_ID,
    result_official_code: 1234,
    is_synced_to_prms: false,
    result_status_id: ResultStatusEnum.APPROVED,
    pool_funding_alignment_green: true,
    primary_contract: {
      agreement_id: 'A100',
      is_pool_funding_contributor: true,
    },
    indicator_id: IndicatorsEnum.CAPACITY_SHARING_FOR_DEVELOPMENT,
    prms_policy_type_id: null,
    prms_sync_button_enabled: true,
    report_year: 2025,
    reporting_year: 2025,
    platform_code: 'STAR',
    is_snapshot: true,
    ...overrides,
  }) as PrmsSyncGateFacts;

describe('PrmsAutoSyncTrigger', () => {
  let trigger: PrmsAutoSyncTrigger;
  let dataSource: { query: jest.Mock };
  let logRepository: {
    loadGateSnapshot: jest.Mock;
    insertRefusedByStar: jest.Mock;
  };
  let syncService: { sync: jest.Mock };
  let logSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;
  let versionRows: unknown[];
  let alignmentRows: unknown[];

  const input = { resultOfficialCode: 1234, year: 2025, actingUserId: USER_ID };

  beforeEach(() => {
    versionRows = [{ result_id: String(VERSION_ID) }];
    alignmentRows = [{ has_contribution: 1 }];
    dataSource = {
      query: jest.fn((sql: string) =>
        Promise.resolve(
          sql.includes('result_pool_funding_alignment')
            ? alignmentRows
            : versionRows,
        ),
      ),
    };
    logRepository = {
      loadGateSnapshot: jest.fn().mockResolvedValue(eligibleFacts()),
      insertRefusedByStar: jest.fn(),
    };
    syncService = { sync: jest.fn().mockResolvedValue({}) };
    logSpy = jest.spyOn(LoggerUtil.prototype, '_log').mockImplementation();
    errorSpy = jest.spyOn(LoggerUtil.prototype, '_error').mockImplementation();
    trigger = new PrmsAutoSyncTrigger(
      dataSource as never,
      logRepository as never,
      syncService as never,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('starts the push with the resolved version id and the acting user, not the caller row', async () => {
    expect(CALLER_ROW_ID).not.toBe(VERSION_ID);
    await expect(
      trigger.triggerAfterCommit({ ...input, savedRowIsVersion: true }),
    ).resolves.toBe(true);
    expect(syncService.sync).toHaveBeenCalledTimes(1);
    expect(syncService.sync).toHaveBeenCalledWith(VERSION_ID, {
      actingUserId: USER_ID,
    });
    expect(logRepository.loadGateSnapshot).toHaveBeenCalledWith(VERSION_ID);
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('PRMS auto-sync started result 1234 year 2025'),
    );
  });

  it('resolves the version when its platform_code is NULL, via a query that admits NULL as STAR', async () => {
    versionRows = [{ result_id: VERSION_ID }];
    logRepository.loadGateSnapshot.mockResolvedValue(
      eligibleFacts({ platform_code: null }),
    );
    await expect(trigger.triggerAfterCommit(input)).resolves.toBe(true);
    const sql = dataSource.query.mock.calls[0][0] as string;
    expect(sql).toMatch(/platform_code = 'STAR' OR r\.platform_code IS NULL/);
    expect(sql).toContain('is_snapshot = TRUE');
    expect(sql).toContain('is_active = TRUE');
    expect(dataSource.query.mock.calls[0][1]).toEqual([1234, 2025]);
  });

  describe('skips without starting a push and without writing a log row', () => {
    const expectSkipped = async (entry: string) => {
      await expect(trigger.triggerAfterCommit(input)).resolves.toBe(false);
      expect(syncService.sync).not.toHaveBeenCalled();
      expect(logRepository.insertRefusedByStar).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          `PRMS auto-sync skipped(${entry}) result 1234 year 2025`,
        ),
      );
    };

    it('live save', async () => {
      await expect(
        trigger.triggerAfterCommit({ ...input, savedRowIsVersion: false }),
      ).resolves.toBe(false);
      expect(dataSource.query).not.toHaveBeenCalled();
      expect(syncService.sync).not.toHaveBeenCalled();
      expect(logRepository.insertRefusedByStar).not.toHaveBeenCalled();
    });

    it('no version', async () => {
      versionRows = [];
      await expectSkipped('no_version');
    });

    it.each([
      ['approved', { result_status_id: ResultStatusEnum.EDITING }],
      ['alignment_green', { pool_funding_alignment_green: false }],
      [
        'prms_resubmittable',
        {
          prms_push_status: {
            year: 2025,
            status: 'pending_review',
            resubmittable: false,
          },
        },
      ],
      ['reporting_year', { report_year: 2024 }],
      ['feature_enabled', { prms_sync_button_enabled: false }],
    ])('gate refusal %s', async (entry, overrides) => {
      logRepository.loadGateSnapshot.mockResolvedValue(
        eligibleFacts(overrides as Partial<PrmsSyncGateFacts>),
      );
      await expectSkipped(entry);
    });

    it('has_contribution is false', async () => {
      alignmentRows = [{ has_contribution: 0 }];
      await expectSkipped('no_contribution');
    });

    it('no active alignment row', async () => {
      alignmentRows = [];
      await expectSkipped('no_contribution');
    });

    it('acting user is null at runtime', async () => {
      await expect(
        trigger.triggerAfterCommit({
          ...input,
          actingUserId: null as unknown as number,
        }),
      ).resolves.toBe(false);
      expect(syncService.sync).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('skipped(no_acting_user)'),
      );
    });
  });

  it('resolves true and logs when the background sync rejects, with no unhandled rejection', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    syncService.sync.mockRejectedValue(new Error('PRMS exploded'));
    await expect(trigger.triggerAfterCommit(input)).resolves.toBe(true);
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('PRMS exploded'),
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('result 1234 year 2025'),
    );
  });

  it('resolves even when the background sync never settles (NFR-PAS-002)', async () => {
    syncService.sync.mockReturnValue(new Promise(() => {}));
    await expect(trigger.triggerAfterCommit(input)).resolves.toBe(true);
  });

  it('never throws: a pre-flight error is logged and resolves false', async () => {
    dataSource.query.mockRejectedValue(new Error('db down'));
    await expect(trigger.triggerAfterCommit(input)).resolves.toBe(false);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('db down'));
    expect(syncService.sync).not.toHaveBeenCalled();
  });
});
