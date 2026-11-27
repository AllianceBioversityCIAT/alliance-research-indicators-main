// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import 'dotenv/config';
import { DataSource } from 'typeorm';
import {
  PiDigestRepository,
  PiDigestScope,
} from '../src/domain/entities/pi-digest/repositories/pi-digest.repository';
import { PiDigestPeriodBounds } from '../src/domain/entities/pi-digest/period/pi-digest-period';

// Q1–Q7 against a real MySQL. Fixtures are TEMPORARY tables on one connection
// (connectionLimit 1) so nothing is written to a shared schema. PID_MYSQL_PASSWORD
// has no default and the suite never reads ARI_MYSQL_*.

interface PidConnectionConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

function resolvePidConfig(): PidConnectionConfig {
  const password = process.env.PID_MYSQL_PASSWORD;
  if (!password) {
    throw new Error(
      'PID_MYSQL_PASSWORD is not set. This suite refuses to fall back to a ' +
        'committed default credential or to the shared DEV database. Set it ' +
        'to a local/scratch MySQL password before running.',
    );
  }
  return {
    host: process.env.PID_MYSQL_HOST || '127.0.0.1',
    port: parseInt(process.env.PID_MYSQL_PORT || '3307', 10),
    username: process.env.PID_MYSQL_USER || 'root',
    password,
    database: process.env.PID_MYSQL_DATABASE || 'ari_scratch_test',
  };
}

const PERIOD: PiDigestPeriodBounds = {
  start: new Date('2026-11-18T10:00:00.000Z'),
  end: new Date('2026-11-25T10:00:00.000Z'),
};
const ALL: PiDigestScope = { kind: 'all' };
const INSIDE = '2026-11-20 12:00:00';
const BEFORE = '2024-11-20 12:00:00';
const AT_START = '2026-11-18 10:00:00';
const AT_END = '2026-11-25 10:00:00';
const AFTER = '2026-11-26 10:00:00';
const YEAR = 2026;

const TABLES = [
  'result_prms_sync_history',
  'result_prms_sync_log',
  'submission_history',
  'result_knowledge_products',
  'result_contracts',
  'results',
  'pi_delegate_history',
  'pi_delegates',
  'bilateral_project_mapping',
  'sec_users',
  'alliance_user_staff',
  'agresso_contracts',
];

describe('PiDigestRepository Q1–Q7 (real MySQL)', () => {
  let dataSource: DataSource;
  let repository: PiDigestRepository;

  beforeAll(async () => {
    const config = resolvePidConfig();
    dataSource = new DataSource({
      type: 'mysql',
      host: config.host,
      port: config.port,
      username: config.username,
      password: config.password,
      database: config.database,
      synchronize: false,
      migrationsRun: false,
      logging: false,
      charset: 'utf8mb4_0900_ai_ci',
      extra: {
        connectionLimit: 1,
        charset: 'utf8mb4_0900_ai_ci',
      },
    });
    await dataSource.initialize();
    await dataSource.query("SET time_zone = '+00:00'");

    await dataSource.query(
      `CREATE TEMPORARY TABLE agresso_contracts (
        agreement_id varchar(36) COLLATE utf8mb4_0900_ai_ci NOT NULL,
        projectLeadId varchar(15) COLLATE utf8mb4_0900_ai_ci NULL,
        description text COLLATE utf8mb4_0900_ai_ci NULL,
        is_active tinyint NOT NULL,
        is_pool_funding_contributor tinyint NOT NULL DEFAULT 0,
        created_at timestamp(6) NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE alliance_user_staff (
        carnet varchar(15) COLLATE utf8mb4_0900_ai_ci NOT NULL,
        first_name text COLLATE utf8mb4_0900_ai_ci NOT NULL,
        last_name text COLLATE utf8mb4_0900_ai_ci NOT NULL,
        email text COLLATE utf8mb4_0900_ai_ci NULL,
        created_at timestamp(6) NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE sec_users (
        sec_user_id bigint NOT NULL,
        first_name varchar(60) COLLATE utf8mb4_0900_ai_ci NULL,
        last_name varchar(60) COLLATE utf8mb4_0900_ai_ci NULL,
        email varchar(150) COLLATE utf8mb4_0900_ai_ci NOT NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE pi_delegates (
        project_id varchar(36) COLLATE utf8mb4_0900_ai_ci NOT NULL,
        delegate_user_id bigint NOT NULL,
        is_active tinyint NOT NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE pi_delegate_history (
        pi_delegate_history_id bigint NOT NULL,
        project_id varchar(36) COLLATE utf8mb3_general_ci NOT NULL,
        delegate_user_id bigint NOT NULL,
        action varchar(10) COLLATE utf8mb3_general_ci NOT NULL,
        created_by bigint NULL,
        created_at timestamp(6) NULL
      ) DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE bilateral_project_mapping (
        id bigint NOT NULL,
        agresso_agreement_id varchar(50) COLLATE utf8mb4_0900_ai_ci NOT NULL,
        is_active tinyint NOT NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE results (
        result_id bigint NOT NULL,
        result_official_code bigint NOT NULL,
        title text COLLATE utf8mb4_0900_ai_ci NULL,
        indicator_id bigint NULL,
        report_year_id year NULL,
        result_status_id bigint NULL,
        is_snapshot tinyint NULL,
        is_active tinyint NOT NULL,
        platform_code varchar(50) COLLATE utf8mb4_0900_ai_ci NULL,
        is_synced_to_prms tinyint NOT NULL DEFAULT 0,
        created_at timestamp(6) NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE result_contracts (
        result_contract_id bigint NOT NULL,
        result_id bigint NOT NULL,
        contract_id varchar(36) COLLATE utf8mb4_0900_ai_ci NOT NULL,
        is_primary tinyint NOT NULL,
        is_active tinyint NOT NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE result_knowledge_products (
        result_id bigint NOT NULL,
        created_at timestamp(6) NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE indicators (
        indicator_id bigint NOT NULL,
        name text COLLATE utf8mb4_0900_ai_ci NOT NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE submission_history (
        submission_history_id bigint NOT NULL,
        result_id bigint NOT NULL,
        to_status_id bigint NOT NULL,
        custom_date timestamp(6) NULL,
        created_at timestamp(6) NULL,
        is_active tinyint NOT NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE result_prms_sync_log (
        id bigint NOT NULL,
        platform_code varchar(50) COLLATE utf8mb4_0900_ai_ci NOT NULL,
        external_reference varchar(191) COLLATE utf8mb4_0900_ai_ci NULL,
        result_year year NULL,
        outcome varchar(40) COLLATE utf8mb4_0900_ai_ci NOT NULL,
        is_active tinyint NOT NULL,
        created_at timestamp(6) NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `CREATE TEMPORARY TABLE result_prms_sync_history (
        id bigint NOT NULL,
        platform_code varchar(50) COLLATE utf8mb4_0900_ai_ci NULL,
        result_official_code varchar(191) COLLATE utf8mb4_0900_ai_ci NULL,
        result_year year NULL,
        correlation_outcome varchar(40) COLLATE utf8mb4_0900_ai_ci NOT NULL,
        duplicate_of_id bigint NULL,
        is_active tinyint NOT NULL,
        status varchar(30) COLLATE utf8mb4_0900_ai_ci NULL,
        decided_at timestamp(6) NULL,
        occurred_at timestamp(6) NOT NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );

    await dataSource.query(
      `INSERT INTO indicators (indicator_id, name) VALUES (1, 'Knowledge product')`,
    );

    repository = new PiDigestRepository(dataSource);
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await dataSource.query("SET time_zone = '+00:00'");
    for (const table of TABLES) {
      await dataSource.query(`DELETE FROM ${table}`);
    }
  });

  async function contract(row: {
    code: string;
    carnet: string;
    title: string;
    active?: number;
    pool?: number;
    createdAt?: string;
  }): Promise<void> {
    await dataSource.query(
      `INSERT INTO agresso_contracts
        (agreement_id, projectLeadId, description, is_active, is_pool_funding_contributor, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        row.code,
        row.carnet,
        row.title,
        row.active ?? 1,
        row.pool ?? 0,
        row.createdAt ?? BEFORE,
      ],
    );
  }

  async function staff(row: {
    carnet: string;
    first: string;
    last: string;
    email: string;
    createdAt?: string;
  }): Promise<void> {
    await dataSource.query(
      `INSERT INTO alliance_user_staff (carnet, first_name, last_name, email, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [row.carnet, row.first, row.last, row.email, row.createdAt ?? BEFORE],
    );
  }

  async function user(row: {
    id: number;
    first: string;
    last: string;
    email: string;
  }): Promise<void> {
    await dataSource.query(
      `INSERT INTO sec_users (sec_user_id, first_name, last_name, email)
       VALUES (?, ?, ?, ?)`,
      [row.id, row.first, row.last, row.email],
    );
  }

  async function result(row: {
    id: number;
    code: number;
    title: string;
    status: number;
    platform: string | null;
    snapshot?: number;
    synced?: number;
    createdAt?: string;
    year?: number;
    active?: number;
  }): Promise<void> {
    await dataSource.query(
      `INSERT INTO results
        (result_id, result_official_code, title, indicator_id, report_year_id,
         result_status_id, is_snapshot, is_active, platform_code, is_synced_to_prms, created_at)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.code,
        row.title,
        row.year ?? YEAR,
        row.status,
        row.snapshot ?? 0,
        row.active ?? 1,
        row.platform,
        row.synced ?? 0,
        row.createdAt ?? INSIDE,
      ],
    );
  }

  async function link(row: {
    id: number;
    resultId: number;
    contractId: string;
    primary?: number;
    active?: number;
  }): Promise<void> {
    await dataSource.query(
      `INSERT INTO result_contracts
        (result_contract_id, result_id, contract_id, is_primary, is_active)
       VALUES (?, ?, ?, ?, ?)`,
      [row.id, row.resultId, row.contractId, row.primary ?? 1, row.active ?? 1],
    );
  }

  async function knowledge(resultId: number, createdAt: string): Promise<void> {
    await dataSource.query(
      `INSERT INTO result_knowledge_products (result_id, created_at) VALUES (?, ?)`,
      [resultId, createdAt],
    );
  }

  async function statusHistory(row: {
    id: number;
    resultId: number;
    toStatus: number;
    customDate?: string | null;
    createdAt?: string;
  }): Promise<void> {
    await dataSource.query(
      `INSERT INTO submission_history
        (submission_history_id, result_id, to_status_id, custom_date, created_at, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [
        row.id,
        row.resultId,
        row.toStatus,
        row.customDate === undefined ? INSIDE : row.customDate,
        row.createdAt ?? INSIDE,
      ],
    );
  }

  async function delegateHistory(row: {
    id: number;
    project: string;
    delegateId: number;
    actorId: number;
    action?: string;
    at: string;
  }): Promise<void> {
    await dataSource.query(
      `INSERT INTO pi_delegate_history
        (pi_delegate_history_id, project_id, delegate_user_id, action, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.project,
        row.delegateId,
        row.action ?? 'assign',
        row.actorId,
        row.at,
      ],
    );
  }

  async function syncLog(row: {
    id: number;
    platform: string;
    reference: string;
    at: string;
    year?: number;
  }): Promise<void> {
    await dataSource.query(
      `INSERT INTO result_prms_sync_log
        (id, platform_code, external_reference, result_year, outcome, is_active, created_at)
       VALUES (?, ?, ?, ?, 'ACCEPTED', 1, ?)`,
      [row.id, row.platform, row.reference, row.year ?? YEAR, row.at],
    );
  }

  async function prmsHistory(row: {
    id: number;
    code: string;
    status: string;
    at?: string;
    decidedAt?: string | null;
    occurredAt?: string;
  }): Promise<void> {
    const occurredAt = row.occurredAt ?? row.at ?? INSIDE;
    const decidedAt =
      row.decidedAt === undefined ? (row.at ?? INSIDE) : row.decidedAt;
    await dataSource.query(
      `INSERT INTO result_prms_sync_history
        (id, result_official_code, result_year, correlation_outcome, duplicate_of_id,
         is_active, status, decided_at, occurred_at)
       VALUES (?, ?, ?, 'CORRELATED', NULL, 1, ?, ?, ?)`,
      [row.id, row.code, YEAR, row.status, decidedAt, occurredAt],
    );
  }

  async function delegation(
    project: string,
    userId: number,
    active = 1,
  ): Promise<void> {
    await dataSource.query(
      `INSERT INTO pi_delegates (project_id, delegate_user_id, is_active) VALUES (?, ?, ?)`,
      [project, userId, active],
    );
  }

  it('F01 drops an OICR history that exists only on the version row', async () => {
    await contract({ code: 'P01', carnet: 'C01', title: 'One' });
    await staff({
      carnet: 'C01',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 101,
      code: 501,
      title: 'Live bean',
      status: 6,
      platform: 'STAR',
    });
    await result({
      id: 102,
      code: 501,
      title: 'Version bean',
      status: 6,
      platform: 'STAR',
      snapshot: 1,
    });
    await link({ id: 101, resultId: 101, contractId: 'P01' });
    await statusHistory({ id: 101, resultId: 101, toStatus: 6 });
    // Status 10 exists only on the version, so grouping cannot hide it.
    await statusHistory({ id: 102, resultId: 102, toStatus: 10 });

    const events = await repository.findStatusEvents(ALL, PERIOD);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      result_id: 101,
      result_code: 'STAR-501',
      event: 'approved',
      project_code: 'P01',
    });
  });

  it('F02 ignores a back-dated custom_date even when created_at is inside', async () => {
    await contract({ code: 'P02', carnet: 'C02', title: 'Two' });
    await staff({
      carnet: 'C02',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 201,
      code: 502,
      title: 'Back dated',
      status: 6,
      platform: 'STAR',
    });
    await link({ id: 201, resultId: 201, contractId: 'P02' });
    await statusHistory({
      id: 201,
      resultId: 201,
      toStatus: 6,
      customDate: BEFORE,
      createdAt: INSIDE,
    });

    const events = await repository.findStatusEvents(ALL, PERIOD);

    expect(events).toHaveLength(0);
  });

  it('F03 treats a NULL platform_code live row as STAR', async () => {
    await contract({ code: 'P03', carnet: 'C03', title: 'Three' });
    await staff({
      carnet: 'C03',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 301,
      code: 503,
      title: 'Null platform',
      status: 6,
      platform: null,
      createdAt: INSIDE,
    });
    await link({ id: 301, resultId: 301, contractId: 'P03' });
    await statusHistory({ id: 301, resultId: 301, toStatus: 6 });

    const events = await repository.findStatusEvents(ALL, PERIOD);
    const counters = await repository.findResultCounters(ALL, PERIOD, YEAR);

    expect(events.map((event) => event.result_code)).toEqual(['STAR-503']);
    expect(counters).toEqual([
      expect.objectContaining({ project_code: 'P03', new_in_period: 1 }),
    ]);
  });

  it('F04 collapses two staff rows of one carnet to one project', async () => {
    await contract({ code: 'P04', carnet: 'C04', title: 'Four' });
    await staff({
      carnet: 'C04',
      first: 'Ada',
      last: 'Lovelace',
      email: '  Ada@Example.com ',
      createdAt: '2020-01-01 00:00:00',
    });
    await staff({
      carnet: 'C04',
      first: 'Grace',
      last: 'Hopper',
      email: 'grace@example.com',
      createdAt: '2021-01-01 00:00:00',
    });
    await user({
      id: 41,
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@example.com',
    });
    await user({
      id: 42,
      first: 'Grace',
      last: 'Hopper',
      email: 'grace@example.com',
    });
    await delegation('P04', 41, 1);
    await delegation('P04', 42, 0);

    const rows = await repository.findPortfolio(
      { kind: 'pi', carnet: 'C04' },
      PERIOD,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      carnet: 'C04',
      name: 'Ada Lovelace',
      email: 'Ada@Example.com',
      sec_user_id: 41,
      project_code: 'P04',
      active_delegate_count: 1,
    });
  });

  it('F05 counts a result with two primary contracts once, on the lowest id', async () => {
    await contract({ code: 'P05A', carnet: 'C05', title: 'Winner' });
    await contract({ code: 'P05B', carnet: 'C05', title: 'Loser' });
    await staff({
      carnet: 'C05',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 501,
      code: 505,
      title: 'Two primaries',
      status: 6,
      platform: 'STAR',
      createdAt: INSIDE,
    });
    await result({
      id: 502,
      code: 506,
      title: 'Requested',
      status: 9,
      platform: 'STAR',
      createdAt: BEFORE,
    });
    await link({ id: 10, resultId: 501, contractId: 'P05A' });
    await link({ id: 20, resultId: 501, contractId: 'P05B' });
    await link({ id: 30, resultId: 502, contractId: 'P05A' });

    const counters = await repository.findResultCounters(ALL, PERIOD, YEAR);
    const totalNew = counters.reduce((sum, row) => sum + row.new_in_period, 0);
    const byProject = Object.fromEntries(
      counters.map((row) => [row.project_code, row]),
    );

    expect(totalNew).toBe(1);
    expect(byProject['P05A']).toMatchObject({
      new_in_period: 1,
      submitted_reporting_year: 1,
    });
    expect(byProject['P05B']).toBeUndefined();
  });

  it('F06 does not call a result Not sent when only a version row is synced', async () => {
    await contract({ code: 'P06', carnet: 'C06', title: 'Pool', pool: 1 });
    await staff({
      carnet: 'C06',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 601,
      code: 601,
      title: 'Flag on version',
      status: 6,
      platform: 'STAR',
      synced: 0,
    });
    await result({
      id: 602,
      code: 601,
      title: 'Version',
      status: 6,
      platform: 'STAR',
      snapshot: 1,
      synced: 1,
    });
    await result({
      id: 603,
      code: 603,
      title: 'Never synced',
      status: 6,
      platform: 'STAR',
      synced: 0,
    });
    await link({ id: 601, resultId: 601, contractId: 'P06' });
    await link({ id: 603, resultId: 603, contractId: 'P06' });
    await prmsHistory({ id: 601, code: '601', status: 'APPROVED' });

    const pending = await repository.findPending(ALL);
    const codes = pending.bilateral_not_synced.map((row) => row.result_code);

    expect(codes).toEqual(['STAR-603']);
    expect(codes).not.toContain('STAR-601');
  });

  it('F07 counts two ACCEPTED log rows as one sync, dated by the later in-period stamp', async () => {
    await contract({ code: 'P07', carnet: 'C07', title: 'Seven' });
    await staff({
      carnet: 'C07',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 701,
      code: 701,
      title: 'Synced twice',
      status: 6,
      platform: 'STAR',
    });
    await link({ id: 701, resultId: 701, contractId: 'P07' });
    await syncLog({
      id: 1,
      platform: 'STAR',
      reference: '701',
      at: '2026-11-19 10:00:00',
    });
    await syncLog({
      id: 2,
      platform: 'STAR',
      reference: '701',
      at: '2026-11-21 10:00:00',
    });
    await syncLog({ id: 3, platform: 'STAR', reference: '701', at: AFTER });

    const events = await repository.findPrmsAccepted(ALL, PERIOD);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      result_code: 'STAR-701',
      event: 'synced_to_prms',
      at: '2026-11-21T10:00:00Z',
    });
  });

  it('F08 includes an event at start and excludes one at end under time_zone -05:00', async () => {
    await contract({ code: 'P08', carnet: 'C08', title: 'Eight' });
    await staff({
      carnet: 'C08',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await user({
      id: 81,
      first: 'Start',
      last: 'Delegate',
      email: 'start@ex.com',
    });
    await user({ id: 82, first: 'End', last: 'Delegate', email: 'end@ex.com' });
    await user({ id: 80, first: 'Alan', last: 'Turing', email: 'alan@ex.com' });
    await delegateHistory({
      id: 1,
      project: 'P08',
      delegateId: 81,
      actorId: 80,
      at: AT_START,
    });
    await delegateHistory({
      id: 2,
      project: 'P08',
      delegateId: 82,
      actorId: 80,
      at: AT_END,
    });

    await dataSource.query("SET time_zone = '-05:00'");
    try {
      const rows = await repository.findDelegateHistory(ALL, PERIOD);
      expect(rows.map((row) => row.delegate_name)).toEqual(['Start Delegate']);
      expect(rows.map((row) => row.at)).toEqual(['2026-11-18T10:00:00Z']);
    } finally {
      await dataSource.query("SET time_zone = '+00:00'");
    }
  });

  it('F09 leaves an inactive contract out of every query', async () => {
    for (const project of [
      { code: 'ACT', carnet: 'C-ACT', active: 1, base: 910, userId: 91 },
      { code: 'INACT', carnet: 'C-INA', active: 0, base: 810, userId: 81 },
    ]) {
      await contract({
        code: project.code,
        carnet: project.carnet,
        title: project.code,
        active: project.active,
        createdAt: INSIDE,
      });
      await staff({
        carnet: project.carnet,
        first: project.code,
        last: 'Lead',
        email: `${project.code}@ex.com`,
      });
      await user({
        id: project.userId,
        first: 'Actor',
        last: project.code,
        email: `actor-${project.code}@ex.com`,
      });
      await user({
        id: project.userId + 1,
        first: 'Delegate',
        last: project.code,
        email: `del-${project.code}@ex.com`,
      });
      await delegateHistory({
        id: project.base,
        project: project.code,
        delegateId: project.userId + 1,
        actorId: project.userId,
        at: INSIDE,
      });
      await result({
        id: project.base,
        code: project.base,
        title: 'Approved',
        status: 6,
        platform: 'STAR',
        createdAt: INSIDE,
      });
      await result({
        id: project.base + 1,
        code: project.base + 1,
        title: 'Submitted',
        status: 2,
        platform: 'STAR',
        createdAt: BEFORE,
      });
      await result({
        id: project.base + 2,
        code: project.base + 2,
        title: 'Tip',
        status: 20,
        platform: 'TIP',
        createdAt: BEFORE,
      });
      await link({
        id: project.base,
        resultId: project.base,
        contractId: project.code,
      });
      await link({
        id: project.base + 1,
        resultId: project.base + 1,
        contractId: project.code,
      });
      await link({
        id: project.base + 2,
        resultId: project.base + 2,
        contractId: project.code,
      });
      await statusHistory({
        id: project.base,
        resultId: project.base,
        toStatus: 6,
      });
      await knowledge(project.base + 2, INSIDE);
      await syncLog({
        id: project.base,
        platform: 'STAR',
        reference: String(project.base),
        at: INSIDE,
      });
    }

    const portfolio = await repository.findPortfolio(ALL, PERIOD);
    const history = await repository.findDelegateHistory(ALL, PERIOD);
    const status = await repository.findStatusEvents(ALL, PERIOD);
    const tip = await repository.findTipCompletions(ALL, PERIOD);
    const synced = await repository.findPrmsAccepted(ALL, PERIOD);
    const counters = await repository.findResultCounters(ALL, PERIOD, YEAR);
    const pending = await repository.findPending(ALL);
    const codes = [
      ...portfolio,
      ...history,
      ...status,
      ...tip,
      ...synced,
      ...counters,
      ...pending.results_pending_approval,
      ...pending.bilateral_not_synced,
    ].map((row) => row.project_code);

    for (const rows of [
      portfolio,
      history,
      status,
      tip,
      synced,
      counters,
      pending.results_pending_approval,
    ]) {
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.map((row) => row.project_code)).toEqual(
        rows.map(() => 'ACT'),
      );
    }
    expect(pending.bilateral_not_synced).toEqual([]);
    expect(codes).not.toContain('INACT');
  });

  it('F10 still lists a SUBMITTED result created before the period', async () => {
    await contract({ code: 'P10', carnet: 'C10', title: 'Ten' });
    await staff({
      carnet: 'C10',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 1001,
      code: 1001,
      title: 'Old submission',
      status: 2,
      platform: 'STAR',
      createdAt: BEFORE,
    });
    await link({ id: 1001, resultId: 1001, contractId: 'P10' });

    const pending = await repository.findPending(ALL);

    expect(pending.results_pending_approval).toEqual([
      expect.objectContaining({
        result_code: 'STAR-1001',
        project_code: 'P10',
      }),
    ]);
  });

  it('F11 joins delegate history and the PRMS reference under the real collations', async () => {
    await contract({ code: 'P11', carnet: 'C11', title: 'Eleven' });
    await staff({
      carnet: 'C11',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await user({
      id: 111,
      first: 'Grace',
      last: 'Hopper',
      email: 'grace@ex.com',
    });
    await user({
      id: 110,
      first: 'Alan',
      last: 'Turing',
      email: 'alan@ex.com',
    });
    await delegateHistory({
      id: 111,
      project: 'P11',
      delegateId: 111,
      actorId: 110,
      at: INSIDE,
    });
    await result({
      id: 1101,
      code: 1101,
      title: 'Star sync',
      status: 6,
      platform: 'STAR',
    });
    await result({
      id: 1102,
      code: 1102,
      title: 'Tip sync',
      status: 6,
      platform: 'TIP',
    });
    await link({ id: 1101, resultId: 1101, contractId: 'P11' });
    await link({ id: 1102, resultId: 1102, contractId: 'P11' });
    await syncLog({
      id: 1101,
      platform: 'STAR',
      reference: '1101',
      at: INSIDE,
    });
    await syncLog({
      id: 1102,
      platform: 'TIP',
      reference: 'TIP-1102',
      at: INSIDE,
    });

    const history = await repository.findDelegateHistory(ALL, PERIOD);
    const synced = await repository.findPrmsAccepted(ALL, PERIOD);

    expect(history.map((row) => row.project_code)).toEqual(['P11']);
    expect(synced.map((row) => row.result_code).sort()).toEqual([
      'STAR-1101',
      'TIP-1102',
    ]);
  });

  it('F12 returns one PI for a pi scope and both PIs for all', async () => {
    await contract({ code: 'PA', carnet: 'C-A', title: 'Alpha' });
    await contract({ code: 'PB', carnet: 'C-B', title: 'Beta' });
    await staff({
      carnet: 'C-A',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await staff({
      carnet: 'C-B',
      first: 'Grace',
      last: 'Hopper',
      email: 'grace@ex.com',
    });
    await user({
      id: 121,
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 1201,
      code: 1201,
      title: 'Only beta',
      status: 6,
      platform: 'STAR',
    });
    await link({ id: 1201, resultId: 1201, contractId: 'PB' });
    await statusHistory({ id: 1201, resultId: 1201, toStatus: 6 });

    const one = await repository.findPortfolio(
      { kind: 'pi', carnet: 'C-A' },
      PERIOD,
    );
    const both = await repository.findPortfolio(ALL, PERIOD);
    const eventsForA = await repository.findStatusEvents(
      { kind: 'pi', carnet: 'C-A' },
      PERIOD,
    );
    const eventsForAll = await repository.findStatusEvents(ALL, PERIOD);
    const nobody = await repository.findPortfolio(
      { kind: 'pi', carnet: 'NOBODY' },
      PERIOD,
    );

    expect(one.map((row) => row.project_code)).toEqual(['PA']);
    expect(one[0].sec_user_id).toBe(121);
    expect(both.map((row) => row.project_code)).toEqual(['PA', 'PB']);
    expect(
      both.find((row) => row.project_code === 'PB')?.sec_user_id,
    ).toBeNull();
    expect(eventsForA).toHaveLength(0);
    expect(eventsForAll.map((row) => row.project_code)).toEqual(['PB']);
    expect(nobody).toEqual([]);
  });

  it('F13 dates a TIP completion by the live knowledge-product stamp', async () => {
    await contract({ code: 'KP-IN', carnet: 'C13', title: 'Inside' });
    await contract({ code: 'KP-OUT', carnet: 'C13', title: 'Outside' });
    await staff({
      carnet: 'C13',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 1301,
      code: 1301,
      title: 'Arrived now',
      status: 20,
      platform: 'TIP',
      createdAt: BEFORE,
    });
    await result({
      id: 1302,
      code: 1302,
      title: 'Arrived earlier',
      status: 20,
      platform: 'TIP',
      createdAt: INSIDE,
    });
    await link({ id: 1301, resultId: 1301, contractId: 'KP-IN' });
    await link({ id: 1302, resultId: 1302, contractId: 'KP-OUT' });
    await knowledge(1301, INSIDE);
    await knowledge(1302, BEFORE);

    const events = await repository.findTipCompletions(ALL, PERIOD);
    const counters = await repository.findResultCounters(ALL, PERIOD, YEAR);
    const byProject = Object.fromEntries(
      counters.map((row) => [row.project_code, row.new_in_period]),
    );

    expect(events.map((event) => event.result_code)).toEqual(['TIP-1301']);
    expect(events[0].at).toBe('2026-11-20T12:00:00Z');
    expect(events[0].event).toBe('completed_in_tip');
    expect(byProject['KP-IN']).toBe(1);
    expect(byProject['KP-OUT']).toBe(0);
  });

  it('F14 omits a TIP result that has no primary contract', async () => {
    await contract({
      code: 'TIPOK',
      carnet: 'C14',
      title: 'Has primary',
      pool: 1,
    });
    await contract({
      code: 'ORPHAN',
      carnet: 'C14',
      title: 'No primary',
      pool: 1,
    });
    await staff({
      carnet: 'C14',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 1401,
      code: 1401,
      title: 'With primary',
      status: 20,
      platform: 'TIP',
      createdAt: BEFORE,
      synced: 0,
    });
    await result({
      id: 1402,
      code: 1402,
      title: 'Without primary',
      status: 20,
      platform: 'TIP',
      createdAt: BEFORE,
      synced: 0,
    });
    await link({ id: 1401, resultId: 1401, contractId: 'TIPOK' });
    await link({ id: 1402, resultId: 1402, contractId: 'ORPHAN', primary: 0 });
    await knowledge(1401, INSIDE);
    await knowledge(1402, INSIDE);

    const tip = await repository.findTipCompletions(ALL, PERIOD);
    const counters = await repository.findResultCounters(ALL, PERIOD, YEAR);
    const pending = await repository.findPending(ALL);
    const projects = [
      ...tip.map((row) => row.project_code),
      ...counters.map((row) => row.project_code),
      ...pending.bilateral_not_synced.map((row) => row.project_code),
      ...pending.results_pending_approval.map((row) => row.project_code),
    ];

    expect(tip.map((row) => row.result_code)).toEqual(['TIP-1401']);
    expect(
      counters.find((row) => row.project_code === 'TIPOK')?.new_in_period,
    ).toBe(1);
    expect(projects).not.toContain('ORPHAN');
    expect(pending.bilateral_not_synced.map((row) => row.result_code)).toEqual([
      'TIP-1401',
    ]);
  });

  it('F15 collapses two approvals of one live result to the latest stamp', async () => {
    await contract({ code: 'P15', carnet: 'C15', title: 'Fifteen' });
    await staff({
      carnet: 'C15',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 1501,
      code: 1501,
      title: 'Approved twice',
      status: 6,
      platform: 'STAR',
    });
    await link({ id: 1501, resultId: 1501, contractId: 'P15' });
    await statusHistory({
      id: 1501,
      resultId: 1501,
      toStatus: 6,
      customDate: null,
      createdAt: '2026-11-19 10:00:00',
    });
    await statusHistory({
      id: 1502,
      resultId: 1501,
      toStatus: 6,
      customDate: null,
      createdAt: '2026-11-21 15:00:00',
    });

    const events = await repository.findStatusEvents(ALL, PERIOD);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      result_id: 1501,
      result_code: 'STAR-1501',
      event: 'approved',
      at: '2026-11-21T15:00:00Z',
    });
  });

  it('F16 lists a family-synced STAR result only when the latest PRMS verdict is REJECTED', async () => {
    await contract({ code: 'P16', carnet: 'C16', title: 'Pool', pool: 1 });
    await staff({
      carnet: 'C16',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 1601,
      code: 1601,
      title: 'Latest rejected',
      status: 6,
      platform: 'STAR',
      synced: 1,
    });
    await result({
      id: 1602,
      code: 1602,
      title: 'Approved after an older reject',
      status: 6,
      platform: 'STAR',
      synced: 1,
    });
    await link({ id: 1601, resultId: 1601, contractId: 'P16' });
    await link({ id: 1602, resultId: 1602, contractId: 'P16' });
    await prmsHistory({ id: 1601, code: '1601', status: 'REJECTED' });
    // Latest key is COALESCE(decided_at, occurred_at). The APPROVED row's
    // decided_at is null, so its occurred_at is the key and it is later.
    await prmsHistory({
      id: 1602,
      code: '1602',
      status: 'REJECTED',
      decidedAt: '2026-11-20 12:00:00',
      occurredAt: BEFORE,
    });
    await prmsHistory({
      id: 1603,
      code: '1602',
      status: 'APPROVED',
      decidedAt: null,
      occurredAt: '2026-11-22 12:00:00',
    });

    const pending = await repository.findPending(ALL);

    expect(pending.bilateral_not_synced).toEqual([
      expect.objectContaining({
        result_code: 'STAR-1601',
        source: 'STAR',
        project_code: 'P16',
      }),
    ]);
    expect(
      pending.bilateral_not_synced.map((row) => row.result_code),
    ).not.toContain('STAR-1602');
  });

  it('F17 returns one oicr_approved event for a live status-10 history in the period', async () => {
    await contract({ code: 'P17', carnet: 'C17', title: 'Seventeen' });
    await staff({
      carnet: 'C17',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await result({
      id: 1701,
      code: 1701,
      title: 'OICR approved',
      status: 10,
      platform: 'STAR',
    });
    await link({ id: 1701, resultId: 1701, contractId: 'P17' });
    await statusHistory({
      id: 1701,
      resultId: 1701,
      toStatus: 10,
      customDate: null,
      createdAt: INSIDE,
    });

    const events = await repository.findStatusEvents(ALL, PERIOD);

    expect(events).toEqual([
      expect.objectContaining({
        result_code: 'STAR-1701',
        event: 'oicr_approved',
        at: '2026-11-20T12:00:00Z',
      }),
    ]);
  });

  it('F18 returns a revoke naming the delegate and the actor who revoked', async () => {
    await contract({ code: 'P18', carnet: 'C18', title: 'Eighteen' });
    await staff({
      carnet: 'C18',
      first: 'Ada',
      last: 'Lovelace',
      email: 'ada@ex.com',
    });
    await user({
      id: 1801,
      first: 'Actor',
      last: 'Alpha',
      email: 'actor@ex.com',
    });
    await user({
      id: 1802,
      first: 'Delegate',
      last: 'Delta',
      email: 'delta@ex.com',
    });
    await delegateHistory({
      id: 1801,
      project: 'P18',
      delegateId: 1802,
      actorId: 1801,
      action: 'revoke',
      at: INSIDE,
    });

    const rows = await repository.findDelegateHistory(ALL, PERIOD);

    expect(rows).toEqual([
      expect.objectContaining({
        action: 'revoke',
        delegate_name: 'Delegate Delta',
        delegate_email: 'delta@ex.com',
        actor_name: 'Actor Alpha',
        project_code: 'P18',
      }),
    ]);
  });

  it('F19 returns the portfolio row of a PI whose staff email has no STAR account', async () => {
    await contract({ code: 'P19', carnet: 'C19', title: 'Nineteen' });
    await staff({
      carnet: 'C19',
      first: 'Una',
      last: 'Starless',
      email: 'unastar@ex.com',
    });

    const rows = await repository.findPortfolio(ALL, PERIOD);

    expect(rows).toEqual([
      expect.objectContaining({
        carnet: 'C19',
        name: 'Una Starless',
        email: 'unastar@ex.com',
        sec_user_id: null,
        project_code: 'P19',
      }),
    ]);
  });
});
