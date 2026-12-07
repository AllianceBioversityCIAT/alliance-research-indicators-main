import { DataSource } from 'typeorm';
import { EnvAppConfigUtil } from './env-app-config.util';
import { CgiarLogger } from './cgiar-logs/logs.util';

describe('EnvAppConfigUtil', () => {
  let errorSpy: jest.SpyInstance;

  const buildUtil = (findOneResult: unknown): EnvAppConfigUtil => {
    const findOne = jest.fn().mockResolvedValue(findOneResult);
    const dataSource = {
      getRepository: jest.fn().mockReturnValue({ findOne }),
    } as unknown as DataSource;
    return new EnvAppConfigUtil(dataSource);
  };

  beforeEach(() => {
    // Spy on the prototype: EnvAppConfigUtil builds its own CgiarLogger
    // instance internally (not injected), so this is the only seam that
    // catches a call regardless of which instance made it.
    errorSpy = jest.spyOn(CgiarLogger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  // Same reading as the client's isFeatureFlagEnabled: on unless "false".
  describe('POOL_FUNDING_SECTION_ENABLED', () => {
    it.each([
      ['false', false],
      [' FALSE ', false],
      ['true', true],
      ['', true],
      [null, true],
    ])('simple_value %p -> %p', async (value, expected) => {
      const util = buildUtil({ simple_value: value });
      await expect(util.POOL_FUNDING_SECTION_ENABLED()).resolves.toBe(expected);
    });

    it('absent row or a failed read: open (fail-open, as the client), never an error log', async () => {
      await expect(
        buildUtil(null).POOL_FUNDING_SECTION_ENABLED(),
      ).resolves.toBe(true);
      const findOne = jest.fn().mockRejectedValue(new Error('db down'));
      const util = new EnvAppConfigUtil({
        getRepository: jest.fn().mockReturnValue({ findOne }),
      } as unknown as DataSource);
      const warnSpy = jest
        .spyOn(CgiarLogger.prototype, 'warn')
        .mockImplementation();
      await expect(util.POOL_FUNDING_SECTION_ENABLED()).resolves.toBe(true);
      // open, but never silently: the failed read is a warning
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('POOL_FUNDING.SECTION.ENABLED'),
      );
      warnSpy.mockRestore();
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('reads the POOL_FUNDING.SECTION.ENABLED key', async () => {
      const findOne = jest.fn().mockResolvedValue({ simple_value: 'true' });
      const util = new EnvAppConfigUtil({
        getRepository: jest.fn().mockReturnValue({ findOne }),
      } as unknown as DataSource);
      await util.POOL_FUNDING_SECTION_ENABLED();
      expect(findOne.mock.calls[0][0].where.key).toBe(
        'POOL_FUNDING.SECTION.ENABLED',
      );
    });
  });

  describe('CAPDEV_BULK_UPLOAD_ENABLED', () => {
    it('returns {value: false, defaulted: true} when the row is absent, and neither throws nor logs an error', async () => {
      const util = buildUtil(null);
      let caught: unknown = null;
      let result: { value: boolean; defaulted: boolean } | undefined;

      try {
        result = await util.CAPDEV_BULK_UPLOAD_ENABLED();
      } catch (error) {
        caught = error;
      }

      // The disqualifying condition this task exists to prevent: a
      // try/catch around the throwing `getConfig` would still produce
      // the same returned value while an ERROR log line escaped first.
      // Both assertions below are required for that reason.
      expect(caught).toBeNull();
      expect(result).toEqual({ value: false, defaulted: true });
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('returns {value: false, defaulted: false} when the row is present with simple_value "false"', async () => {
      const util = buildUtil({ simple_value: 'false' });

      const result = await util.CAPDEV_BULK_UPLOAD_ENABLED();

      expect(result).toEqual({ value: false, defaulted: false });
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('returns {value: true, defaulted: false} when the row is present with simple_value "true"', async () => {
      const util = buildUtil({ simple_value: 'true' });

      const result = await util.CAPDEV_BULK_UPLOAD_ENABLED();

      expect(result).toEqual({ value: true, defaulted: false });
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  describe('CAPDEV_BULK_UPLOAD_CC_EMAIL', () => {
    it('returns {value: [], defaulted: true} when the row is absent, and neither throws nor logs an error', async () => {
      const util = buildUtil(null);
      let caught: unknown = null;
      let result: { value: string[]; defaulted: boolean } | undefined;

      try {
        result = await util.CAPDEV_BULK_UPLOAD_CC_EMAIL();
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeNull();
      expect(result).toEqual({ value: [], defaulted: true });
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('trims entries and returns {value: [...], defaulted: false} when the row is present with a comma-separated list', async () => {
      const util = buildUtil({ simple_value: 'a@x.org, b@y.org ' });

      const result = await util.CAPDEV_BULK_UPLOAD_CC_EMAIL();

      expect(result).toEqual({
        value: ['a@x.org', 'b@y.org'],
        defaulted: false,
      });
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('returns {value: [], defaulted: false} when the row is present but empty — seeded-but-empty is distinct from absent', async () => {
      const util = buildUtil({ simple_value: '' });

      const result = await util.CAPDEV_BULK_UPLOAD_CC_EMAIL();

      expect(result).toEqual({ value: [], defaulted: false });
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  // Design §5.1 "Reading the rows": raw reads, never throw, never log. The
  // repository mock honours `is_active` the way the real query does, so an
  // inactive row reads as missing only if the method filters on it.
  describe('PI digest config reads', () => {
    const buildActiveAwareUtil = (
      row: Record<string, unknown> | null,
    ): { util: EnvAppConfigUtil; findOne: jest.Mock } => {
      const findOne = jest
        .fn()
        .mockImplementation(
          async (options: { where: { is_active?: boolean } }) =>
            row && options.where.is_active && row.is_active === false
              ? null
              : row,
        );
      const dataSource = {
        getRepository: jest.fn().mockReturnValue({ findOne }),
      } as unknown as DataSource;
      return { util: new EnvAppConfigUtil(dataSource), findOne };
    };

    const methods = [
      ['PI_DIGEST_ENABLED', 'EMAIL.PI_DIGEST.ENABLED', 'true'],
      ['PI_DIGEST_FREQUENCY', 'EMAIL.PI_DIGEST.FREQUENCY', 'biweekly'],
      ['PI_DIGEST_SEND_DAY', 'EMAIL.PI_DIGEST.SEND_DAY', 'FRIDAY'],
      ['PI_DIGEST_SEND_TIME', 'EMAIL.PI_DIGEST.SEND_TIME', '08:15'],
      ['PI_DIGEST_TEST_TO_EMAIL', 'EMAIL.PI_DIGEST.TEST_TO_EMAIL', 'a@x.org'],
    ] as const;

    describe.each(methods)('%s', (method, key, stored) => {
      it('present row: raw stored string, found true, reads its own key', async () => {
        const { util, findOne } = buildActiveAwareUtil({
          simple_value: stored,
          is_active: true,
        });
        await expect(util[method]()).resolves.toEqual({
          value: stored,
          found: true,
        });
        expect(findOne.mock.calls[0][0].where.key).toBe(key);
      });

      it('missing row: {value: null, found: false}, no throw, no error log', async () => {
        const { util } = buildActiveAwareUtil(null);
        await expect(util[method]()).resolves.toEqual({
          value: null,
          found: false,
        });
        expect(errorSpy).not.toHaveBeenCalled();
      });

      it('inactive row (is_active = 0): found false even though a value is stored', async () => {
        const { util } = buildActiveAwareUtil({
          simple_value: stored,
          is_active: false,
        });
        await expect(util[method]()).resolves.toEqual({
          value: null,
          found: false,
        });
        expect(errorSpy).not.toHaveBeenCalled();
      });
    });

    it('present row with a null simple_value is found with value null (raw, T-02 parses)', async () => {
      const { util } = buildActiveAwareUtil({
        simple_value: null,
        is_active: true,
      });
      await expect(util.PI_DIGEST_ENABLED()).resolves.toEqual({
        value: null,
        found: true,
      });
    });

    describe('PI_DIGEST_ENABLED_UPDATED_AT', () => {
      it('returns the enabled row updated_at and reads the enabled key', async () => {
        const updatedAt = new Date('2026-12-01T09:30:00.000Z');
        const { util, findOne } = buildActiveAwareUtil({
          simple_value: 'true',
          is_active: true,
          updated_at: updatedAt,
        });
        await expect(util.PI_DIGEST_ENABLED_UPDATED_AT()).resolves.toEqual(
          updatedAt,
        );
        expect(findOne.mock.calls[0][0].where.key).toBe(
          'EMAIL.PI_DIGEST.ENABLED',
        );
      });

      it.each([
        ['missing row', null],
        [
          'inactive row',
          { is_active: false, updated_at: new Date('2026-12-01T09:30:00Z') },
        ],
        ['null updated_at', { is_active: true, updated_at: null }],
        ['no updated_at', { is_active: true }],
      ])('%s: null, no throw, no error log', async (_label, row) => {
        const { util } = buildActiveAwareUtil(row);
        await expect(util.PI_DIGEST_ENABLED_UPDATED_AT()).resolves.toBeNull();
        expect(errorSpy).not.toHaveBeenCalled();
      });
    });

    describe('DATE_FORMAT_TIMEZONE', () => {
      it('returns json_value.timezone.iana from the date-format row', async () => {
        const { util, findOne } = buildActiveAwareUtil({
          json_value: { timezone: { iana: 'Europe/Paris' } },
          is_active: true,
        });
        await expect(util.DATE_FORMAT_TIMEZONE()).resolves.toBe('Europe/Paris');
        expect(findOne.mock.calls[0][0].where.key).toBe('date-format');
      });

      it.each([
        ['missing row', null],
        [
          'inactive row',
          {
            is_active: false,
            json_value: { timezone: { iana: 'Europe/Paris' } },
          },
        ],
        ['null json_value', { is_active: true, json_value: null }],
        ['no timezone object', { is_active: true, json_value: {} }],
        [
          'non-string iana',
          { is_active: true, json_value: { timezone: { iana: 5 } } },
        ],
      ])('%s: null, no throw, no error log', async (_label, row) => {
        const { util } = buildActiveAwareUtil(row);
        await expect(util.DATE_FORMAT_TIMEZONE()).resolves.toBeNull();
        expect(errorSpy).not.toHaveBeenCalled();
      });
    });
  });
});
