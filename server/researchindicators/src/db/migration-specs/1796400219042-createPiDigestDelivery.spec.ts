// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { QueryRunner } from 'typeorm';
import { CreatePiDigestDelivery1796400219042 } from '../migrations/1796400219042-createPiDigestDelivery';

/**
 * UNIT test (`npm test`), no MySQL connection: runs `up()` / `down()` against a
 * recording QueryRunner. Lives in `migration-specs/`, never beside the
 * migration (`src/CLAUDE.md`: a `.spec.ts` in `db/migrations/` crashes the
 * migration runner).
 *
 * The real execution proof (named-placeholder behaviour, DDL validity) is the
 * scratch-schema run; a mock cannot represent the driver. This spec locks the
 * two things the mock CAN see: every app_config insert passes a parameter
 * array (P-17, `orm.config` sets `namedPlaceholders`), and `down` deletes
 * exactly the same five keys.
 *
 * Expected keys are transcribed from design.md §3.3, not imported from the
 * migration.
 */
const EXPECTED_KEYS = [
  'EMAIL.PI_DIGEST.ENABLED',
  'EMAIL.PI_DIGEST.FREQUENCY',
  'EMAIL.PI_DIGEST.SEND_DAY',
  'EMAIL.PI_DIGEST.SEND_TIME',
  'EMAIL.PI_DIGEST.TEST_TO_EMAIL',
];

type Call = { sql: string; params: unknown[] | undefined };

function recordingRunner(): { runner: QueryRunner; calls: Call[] } {
  const calls: Call[] = [];
  const runner = {
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return undefined;
    }),
  } as unknown as QueryRunner;
  return { runner, calls };
}

describe('CreatePiDigestDelivery1796400219042', () => {
  describe('up()', () => {
    let calls: Call[];

    beforeAll(async () => {
      const { runner, calls: recorded } = recordingRunner();
      await new CreatePiDigestDelivery1796400219042().up(runner);
      calls = recorded;
    });

    it('creates the two tables, run table first (FK target), then seeds five rows', () => {
      const kinds = calls.map((c) =>
        /CREATE TABLE `pi_digest_runs`/.test(c.sql)
          ? 'runs'
          : /CREATE TABLE `pi_digest_delivery_log`/.test(c.sql)
            ? 'log'
            : /INSERT INTO app_config/.test(c.sql)
              ? 'seed'
              : 'other',
      );
      expect(kinds).toEqual([
        'runs',
        'log',
        'seed',
        'seed',
        'seed',
        'seed',
        'seed',
      ]);
    });

    it('declares the slot uniqueness and the FK from log to run', () => {
      const runs = calls[0].sql;
      const log = calls[1].sql;
      expect(runs).toContain(
        'UNIQUE KEY `uq_pi_digest_runs_slot_env` (`slot_at`, `environment`)',
      );
      expect(log).toMatch(
        /FOREIGN KEY \(`pi_digest_run_id`\) REFERENCES `pi_digest_runs` \(`pi_digest_run_id`\)/,
      );
      for (const sql of [runs, log]) {
        expect(sql).toContain('COLLATE=utf8mb4_0900_ai_ci');
      }
    });

    it('every app_config insert is parameterised: six `?`, a six-element array, no value inlined', () => {
      const seeds = calls.filter((c) => /INSERT INTO app_config/.test(c.sql));
      expect(seeds).toHaveLength(5);
      for (const seed of seeds) {
        expect((seed.sql.match(/\?/g) ?? []).length).toBe(6);
        expect(seed.params).toHaveLength(6);
        expect(seed.sql).not.toMatch(/EMAIL\.PI_DIGEST/);
        expect(seed.sql).not.toMatch(/'/);
      }
    });

    it('seeds exactly the five design §3.3 keys and the seeded values send nothing', () => {
      const seeds = calls.filter((c) => /INSERT INTO app_config/.test(c.sql));
      const byKey = Object.fromEntries(
        seeds.map((s) => [s.params![0] as string, s.params as string[]]),
      );
      expect(Object.keys(byKey).sort()).toEqual([...EXPECTED_KEYS].sort());
      // params: key, description, category, subcategory, field, simple_value
      expect(byKey['EMAIL.PI_DIGEST.ENABLED'][5]).toBe('false');
      expect(byKey['EMAIL.PI_DIGEST.FREQUENCY'][5]).toBe('weekly');
      expect(byKey['EMAIL.PI_DIGEST.SEND_DAY'][5]).toBe('MONDAY');
      expect(byKey['EMAIL.PI_DIGEST.SEND_TIME'][5]).toBe('08:00');
      expect(byKey['EMAIL.PI_DIGEST.TEST_TO_EMAIL'][5]).toBe('');
      for (const params of Object.values(byKey)) {
        expect(params[2]).toBe('EMAIL');
        expect(params[3]).toBe('PI_DIGEST');
        expect(params[0]).toBe(`EMAIL.PI_DIGEST.${params[4]}`);
      }
    });
  });

  describe('down()', () => {
    let calls: Call[];

    beforeAll(async () => {
      const { runner, calls: recorded } = recordingRunner();
      await new CreatePiDigestDelivery1796400219042().down(runner);
      calls = recorded;
    });

    it('deletes exactly the same five keys, by parameter', () => {
      const deletes = calls.filter((c) =>
        /^DELETE FROM app_config/.test(c.sql),
      );
      expect(deletes).toHaveLength(5);
      for (const del of deletes) {
        expect(del.sql).toMatch(/WHERE `key` = \?/);
      }
      expect(deletes.map((d) => d.params![0] as string).sort()).toEqual(
        [...EXPECTED_KEYS].sort(),
      );
    });

    it('drops the log table before the run table (FK order) and nothing else', () => {
      const drops = calls
        .filter((c) => /DROP TABLE/.test(c.sql))
        .map((c) => c.sql.match(/DROP TABLE `([a-z_]+)`/)![1]);
      expect(drops).toEqual(['pi_digest_delivery_log', 'pi_digest_runs']);
      expect(calls).toHaveLength(7);
    });
  });
});
