// @akili-spec institutional-performance/kpi-reporting
import { HttpException } from '@nestjs/common';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { RequestUser } from '../../shared/global-dto/request-with-user.dto';
import { KpiReportAction, KpiReportStatus } from './kpi-reporting.types';
import { ReportWriteService } from './report-write.service';

/**
 * Gate-by-gate and status-by-status spec of the write pipeline (kpi-reporting
 * design 5.1, 5.2, 5.4; R-RPT-002 .. R-RPT-009). Every expected value is a
 * literal from the design's gate table or the requirement text, never a value
 * read back from the service (TDD: no tautology).
 *
 * KZ-017, what this cannot reach: the manager is an in-memory fake that
 * understands the five SELECT shapes and the insert/update calls of the
 * service, so it proves the DECISIONS (which gate fires, which row and history
 * entry result). The generated SQL, the lock order and the unique key are
 * proven on the real MySQL by `test/kpi-reporting-write.integration-spec.ts`.
 * No controller exists yet, so a "403" here is the thrown exception's status;
 * the HTTP statuses are proven by T-10.
 */

type Row = Record<string, any>;

const YEAR = 2026;
const KPI_YEAR_ID = 500;
const UNIT = 41;
const OTHER_UNIT = 42;
const OUTSIDE_UNIT = 99;

const COUNT_META = { value_type: 'integer', min: 0, max: null, decimals: 0 };
const PERCENT_META = {
  value_type: 'percent',
  min: 0,
  max: 100,
  decimals: 1,
};

interface Scenario {
  kpiYear: Row | null;
  code: string;
  contributing: number[];
  report: Row | null;
  reportingYear: number | null;
  switchOpen: boolean;
  editor: boolean;
  capacity: { allowed: boolean; capacity: string | null };
  metadata: Record<string, boolean | number | string | null>;
}

const base = (): Scenario => ({
  kpiYear: {
    id: KPI_YEAR_ID,
    kpi_id: 9,
    year: YEAR,
    status: 'PUBLISHED',
    unit_value_id: 2,
  },
  code: 'KPI-003',
  contributing: [UNIT, OTHER_UNIT],
  report: null,
  reportingYear: YEAR,
  switchOpen: true,
  editor: false,
  capacity: { allowed: true, capacity: 'BOF' },
  metadata: COUNT_META,
});

const reportRow = (over: Row = {}): Row => ({
  id: 100,
  kpi_year_id: KPI_YEAR_ID,
  org_unit_id: UNIT,
  status: 'DRAFT',
  value: null,
  description: null,
  row_version: 1,
  last_saved_by: 7,
  last_saved_at: new Date('2026-03-01T10:00:00'),
  last_saved_capacity: 'UNIT',
  submitted_by: null,
  submitted_at: null,
  ...over,
});

const USERS: Record<number, Row> = {
  7: {
    first_name: 'Ana',
    last_name: 'Mora',
    email: 'ana@x.org',
    carnet: 'C07',
  },
  8: {
    first_name: 'Olga',
    last_name: 'Admin',
    email: 'olga@x.org',
    carnet: null,
  },
  9: { first_name: null, last_name: null, email: 'noname@x.org', carnet: null },
};
const UNIT_LABELS: Record<number, string> = {
  [UNIT]: 'BOF',
  [OTHER_UNIT]: 'PISA',
  [OUTSIDE_UNIT]: 'XYZ',
};

const harness = (scenario: Scenario, failInsertInto?: string) => {
  const store: { report: Row | null; history: Row[] } = {
    report: scenario.report ? { ...scenario.report } : null,
    history: [],
  };
  const resolveValue = (key: string, value: unknown, current?: Row) => {
    if (typeof value !== 'function') return value;
    const text = String(value());
    if (text === 'NOW()') return new Date('2026-04-01T12:00:00');
    if (text === 'row_version + 1') return Number(current?.row_version) + 1;
    throw new Error(`fake manager: unknown raw value ${text} for ${key}`);
  };
  const manager = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      if (/FROM institutional_kpi_years\b/.test(sql)) {
        return scenario.kpiYear && scenario.kpiYear.id === params[0]
          ? [scenario.kpiYear]
          : [];
      }
      if (/FROM institutional_kpis\b/.test(sql)) {
        return [{ code: scenario.code }];
      }
      if (/FROM institutional_kpi_year_units\b/.test(sql)) {
        return scenario.contributing.map((id) => ({ org_unit_id: id }));
      }
      if (/FROM institutional_kpi_reports\b/.test(sql)) {
        return store.report ? [{ ...store.report }] : [];
      }
      if (/FROM sec_users\b/.test(sql)) {
        const user = USERS[Number(params[0])];
        return user ? [user] : [];
      }
      throw new Error(`fake manager: unexpected SQL ${sql}`);
    }),
    insert: jest.fn(async (target: { name: string }, values: Row) => {
      if (target.name === failInsertInto) {
        throw new Error(`${failInsertInto} write failed`);
      }
      const resolved: Row = {};
      for (const [key, value] of Object.entries(values)) {
        resolved[key] = resolveValue(key, value);
      }
      if (target.name === 'KpiReport') {
        store.report = { id: 100, ...resolved };
      } else if (target.name === 'KpiReportHistory') {
        store.history.push({ id: store.history.length + 1, ...resolved });
      } else {
        throw new Error(`fake manager: insert into ${target.name}`);
      }
      return { identifiers: [], generatedMaps: [], raw: {} };
    }),
    update: jest.fn(
      async (target: { name: string }, criteria: Row, values: Row) => {
        if (target.name !== 'KpiReport' || !store.report)
          return { affected: 0 };
        if (
          store.report.id !== criteria.id ||
          store.report.row_version !== criteria.row_version
        ) {
          return { affected: 0 };
        }
        const next = { ...store.report };
        for (const [key, value] of Object.entries(values)) {
          next[key] = resolveValue(key, value, store.report);
        }
        store.report = next;
        return { affected: 1 };
      },
    ),
  };
  const dataSource = {
    // Rolls the fake store back when the callback throws, like a real transaction.
    transaction: jest.fn(
      async (work: (m: typeof manager) => Promise<unknown>) => {
        const before = {
          report: store.report ? { ...store.report } : null,
          history: store.history.map((h) => ({ ...h })),
        };
        try {
          return await work(manager);
        } catch (error) {
          store.report = before.report;
          store.history = before.history;
          throw error;
        }
      },
    ),
  };
  const access = {
    isEditor: jest.fn(() => scenario.editor),
    capacityFor: jest.fn(async () => scenario.capacity),
  };
  const switchResolver = { isOpen: jest.fn(async () => scenario.switchOpen) };
  const reportingYear = {
    resolve: jest.fn(async () => scenario.reportingYear),
  };
  const controlLists = {
    forValueIds: jest.fn(
      async (ids: number[]) =>
        new Map(
          ids.map((id) => [
            id,
            {
              listKey: 'kpi.unit_of_measure',
              isActive: true,
              metadata: scenario.metadata,
            },
          ]),
        ),
    ),
  };
  const orgStructure = {
    resolve: jest.fn(async (ids: number[]) =>
      ids.map((id) => ({
        id,
        code: `ORG-${id}`,
        year: YEAR,
        version: { acronym: UNIT_LABELS[id], name: `Unit ${id}` },
      })),
    ),
  };
  const service = new ReportWriteService(
    dataSource as never,
    access as never,
    switchResolver as never,
    reportingYear as never,
    controlLists as never,
    orgStructure as never,
  );
  return { service, store, access, switchResolver, manager };
};

const unitUser: RequestUser = {
  sec_user_id: 7,
  roles: [SecRolesEnum.CONTRIBUTOR],
};
const adminUser: RequestUser = {
  sec_user_id: 8,
  roles: [SecRolesEnum.ODS_ADMIN],
};

type Kind = 'save' | 'submit' | 'reopen';
const call = (
  service: ReportWriteService,
  kind: Kind,
  user: RequestUser,
  dto: Row,
  unitId = UNIT,
) =>
  kind === 'reopen'
    ? service.reopen(user, KPI_YEAR_ID, unitId, dto as never)
    : service[kind](user, KPI_YEAR_ID, unitId, dto as never);

/** What a refused write threw: the HTTP status and the envelope's `message` object. */
const refusal = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    const http = error as HttpException;
    return {
      status: http.getStatus(),
      message: (http.getResponse() as { message: Row }).message,
    };
  }
  throw new Error('expected the write to be refused, but it succeeded');
};

describe('ReportWriteService (kpi-reporting T-06)', () => {
  describe('gates, each alone (design 5.1 step 3 table)', () => {
    it('KPI-year not found -> 404', async () => {
      const { service } = harness({ ...base(), kpiYear: null });
      expect(
        await refusal(call(service, 'save', unitUser, { rowVersion: null })),
      ).toEqual({
        status: 404,
        message: { description: `KPI year ${KPI_YEAR_ID} not found` },
      });
    });

    it('KPI-year is Draft -> 409 "<KPI> is not published for <Y>." (R-RPT-003), for an ODS Admin too', async () => {
      const draft = { ...base().kpiYear, status: 'DRAFT' };
      const { service } = harness({ ...base(), kpiYear: draft, editor: true });
      expect(
        await refusal(call(service, 'save', adminUser, { rowVersion: null })),
      ).toEqual({
        status: 409,
        message: { description: 'KPI-003 is not published for 2026.' },
      });
    });

    it('year is not the reporting year -> 409 "<Y> is closed for reporting.", for an ODS Admin too (R-RPT-003 AC.2)', async () => {
      const past = { ...base().kpiYear, year: 2025 };
      const { service, store } = harness({
        ...base(),
        kpiYear: past,
        editor: true,
      });
      expect(
        await refusal(
          call(service, 'save', adminUser, { rowVersion: null, value: 1 }),
        ),
      ).toEqual({
        status: 409,
        message: { description: '2025 is closed for reporting.' },
      });
      expect(store.report).toBeNull();
      expect(store.history).toEqual([]);
    });

    it('no reporting year is set -> the KPI-year is closed for reporting', async () => {
      const { service } = harness({ ...base(), reportingYear: null });
      expect(
        await refusal(call(service, 'save', unitUser, { rowVersion: null })),
      ).toEqual({
        status: 409,
        message: { description: '2026 is closed for reporting.' },
      });
    });

    it('unit is not a contributing unit -> 403 "<unit> does not contribute to this KPI." (T-05 forward pointer)', async () => {
      const { service, access } = harness(base());
      expect(
        await refusal(
          call(service, 'save', unitUser, { rowVersion: null }, OUTSIDE_UNIT),
        ),
      ).toEqual({
        status: 403,
        message: { description: 'XYZ does not contribute to this KPI.' },
      });
      // the contribution gate sits BEFORE the access gate: access is never asked
      expect(access.capacityFor).not.toHaveBeenCalled();
    });

    it('an ODS Admin writing a non-contributing unit is refused too (contribution gate precedes access)', async () => {
      const { service } = harness({
        ...base(),
        editor: true,
        capacity: { allowed: true, capacity: 'Admin' },
      });
      expect(
        await refusal(
          call(service, 'save', adminUser, { rowVersion: null }, OUTSIDE_UNIT),
        ),
      ).toMatchObject({ status: 403 });
    });

    it('caller not allowed for the unit -> 403 (R-RPT-004 AC.1)', async () => {
      const { service, store } = harness({
        ...base(),
        capacity: { allowed: false, capacity: null },
      });
      expect(
        await refusal(call(service, 'save', unitUser, { rowVersion: null })),
      ).toEqual({
        status: 403,
        message: { description: "You are not allowed to write BOF's report." },
      });
      expect(store.report).toBeNull();
    });

    it('unit caller and switch off -> 409 "Reporting is closed." for save, submit and reopen (R-RPT-002)', async () => {
      const stored = reportRow({
        status: 'SUBMITTED',
        value: '5.0000',
        description: 'd',
      });
      for (const kind of ['save', 'submit', 'reopen'] as const) {
        const { service, store } = harness({
          ...base(),
          switchOpen: false,
          report: stored,
        });
        expect(
          await refusal(
            call(service, kind, unitUser, {
              rowVersion: 1,
              value: 6,
              description: 'd',
            }),
          ),
        ).toEqual({
          status: 409,
          message: { description: 'Reporting is closed.' },
        });
        expect(store.report).toEqual(stored);
        expect(store.history).toEqual([]);
      }
    });

    it('the switch is read on every call, not cached (K-016)', async () => {
      const { service, switchResolver } = harness(base());
      await call(service, 'save', unitUser, { rowVersion: null });
      await call(service, 'save', unitUser, { rowVersion: 1, value: 1 });
      expect(switchResolver.isOpen).toHaveBeenCalledTimes(2);
    });

    it('version mismatch -> 409 with field, changedBy and changedAt (R-RPT-005 AC.2)', async () => {
      const stored = reportRow({ row_version: 3, value: '5.0000' });
      const { service, store } = harness({ ...base(), report: stored });
      const refused = await refusal(
        call(service, 'save', unitUser, { rowVersion: 2, value: 9 }),
      );
      expect(refused.status).toBe(409);
      expect(refused.message).toMatchObject({
        description:
          'This report was changed by Ana Mora at 10:00. Reload to see it.',
        field: 'rowVersion',
        changedBy: 'Ana Mora',
      });
      expect(refused.message.changedAt).toBe(
        new Date('2026-03-01T10:00:00').toISOString(),
      );
      expect(store.report).toEqual(stored);
    });

    it('rowVersion null while a report exists -> version 409', async () => {
      const { service } = harness({ ...base(), report: reportRow() });
      expect(
        await refusal(call(service, 'save', unitUser, { rowVersion: null })),
      ).toMatchObject({
        status: 409,
        message: { field: 'rowVersion' },
      });
    });

    it('a number while no report exists -> version 409 naming "another user"', async () => {
      const { service } = harness(base());
      expect(
        await refusal(call(service, 'save', unitUser, { rowVersion: 1 })),
      ).toMatchObject({
        status: 409,
        message: {
          description:
            'This report was changed by another user at . Reload to see it.',
          field: 'rowVersion',
          changedAt: null,
        },
      });
    });

    it.each(['save', 'submit'] as const)(
      'unit caller, stored Submitted, %s -> 409 "This report is submitted. Reopen it to make changes." (R-RPT-008 AC.1)',
      async (kind) => {
        const stored = reportRow({
          status: 'SUBMITTED',
          value: '5.0000',
          description: 'd',
          submitted_by: 7,
        });
        const { service, store } = harness({ ...base(), report: stored });
        expect(
          await refusal(
            call(service, kind, unitUser, {
              rowVersion: 1,
              value: 6,
              description: 'd',
            }),
          ),
        ).toEqual({
          status: 409,
          message: {
            description: 'This report is submitted. Reopen it to make changes.',
          },
        });
        expect(store.report).toEqual(stored);
        expect(store.history).toEqual([]);
      },
    );

    it('reopen while the stored status is Draft -> 409 "Only a submitted report can be reopened."', async () => {
      const { service, store } = harness({ ...base(), report: reportRow() });
      expect(
        await refusal(call(service, 'reopen', unitUser, { rowVersion: 1 })),
      ).toEqual({
        status: 409,
        message: { description: 'Only a submitted report can be reopened.' },
      });
      expect(store.history).toEqual([]);
    });

    it('reopen with no report -> version 409 (the expected version names a row that does not exist)', async () => {
      const { service } = harness(base());
      expect(
        await refusal(call(service, 'reopen', unitUser, { rowVersion: 1 })),
      ).toMatchObject({
        status: 409,
        message: { field: 'rowVersion' },
      });
    });
  });

  describe('gate order (design 5.1 step 3 table, top to bottom)', () => {
    const submitted = reportRow({
      status: 'SUBMITTED',
      value: '5.0000',
      description: 'd',
    });
    const cases: Array<[string, Scenario, Kind, string]> = [
      [
        'Draft beats closed year',
        {
          ...base(),
          kpiYear: { ...base().kpiYear, status: 'DRAFT', year: 2025 },
        },
        'save',
        'KPI-003 is not published for 2025.',
      ],
      [
        'closed year beats contribution',
        { ...base(), kpiYear: { ...base().kpiYear, year: 2025 } },
        'save',
        '2025 is closed for reporting.',
      ],
      [
        'switch beats version',
        { ...base(), switchOpen: false, report: reportRow({ row_version: 5 }) },
        'save',
        'Reporting is closed.',
      ],
      [
        'switch beats the submitted lock',
        { ...base(), switchOpen: false, report: submitted },
        'save',
        'Reporting is closed.',
      ],
      [
        'version beats the submitted lock',
        { ...base(), report: { ...submitted, row_version: 4 } },
        'save',
        'This report was changed by Ana Mora at 10:00. Reload to see it.',
      ],
      [
        'the submitted lock beats the reopen gate on a non-reopen call',
        { ...base(), report: submitted },
        'submit',
        'This report is submitted. Reopen it to make changes.',
      ],
    ];
    it.each(cases)('%s', async (_name, scenario, kind, expected) => {
      const { service } = harness(scenario);
      const refused = await refusal(
        call(service, kind, unitUser, {
          rowVersion: 1,
          value: 1,
          description: 'd',
        }),
      );
      expect(refused.status).toBe(409);
      expect(refused.message.description).toBe(expected);
    });

    it('capacity is asked with the KPI-year year (the reporting year), after the year gate', async () => {
      const { service, access } = harness(base());
      await call(service, 'save', unitUser, { rowVersion: null });
      expect(access.capacityFor).toHaveBeenCalledWith(unitUser, UNIT, YEAR);
    });
  });

  describe('save (R3): status outcome and history action (design 4, R3 semantics)', () => {
    it('first save with nothing entered creates a Draft with no value (R-RPT-005 scenario)', async () => {
      const { service, store } = harness(base());
      const view = await call(service, 'save', unitUser, { rowVersion: null });
      expect(view).toMatchObject({
        status: 'DRAFT',
        value: null,
        description: null,
        rowVersion: 1,
        lastSavedBy: 7,
        lastSavedCapacity: 'UNIT',
        submittedBy: null,
      });
      expect(store.report).toMatchObject({
        status: 'DRAFT',
        value: null,
        row_version: 1,
      });
      expect(store.history).toHaveLength(1);
      expect(store.history[0]).toMatchObject({
        report_id: 100,
        action: KpiReportAction.SAVE_DRAFT,
        sec_user_id: 7,
        user_name: 'Ana Mora',
        carnet: 'C07',
        capacity: 'BOF',
        changes: { status: { old: null, new: 'DRAFT' } },
      });
    });

    it('stores the entered value and description; blank text is no text', async () => {
      const { service, store } = harness(base());
      const view = await call(service, 'save', unitUser, {
        rowVersion: null,
        value: 12,
        description: '  Done  ',
      });
      expect(view).toMatchObject({ value: 12, description: 'Done' });
      expect(store.report).toMatchObject({
        value: '12.0000',
        description: 'Done',
      });
      const blank = harness(base());
      await call(blank.service, 'save', unitUser, {
        rowVersion: null,
        description: '   ',
      });
      expect(blank.store.report).toMatchObject({ description: null });
    });

    it('an update bumps the version and records old and new of each changed field only', async () => {
      const stored = reportRow({ value: '5.0000', description: 'old' });
      const { service, store } = harness({ ...base(), report: stored });
      const view = await call(service, 'save', unitUser, {
        rowVersion: 1,
        value: 7,
      });
      expect(view).toMatchObject({
        rowVersion: 2,
        value: 7,
        description: 'old',
        status: 'DRAFT',
      });
      expect(store.history).toHaveLength(1);
      expect(store.history[0].changes).toEqual({ value: { old: 5, new: 7 } });
    });

    it('an omitted field is unchanged; null clears it', async () => {
      const stored = reportRow({ value: '5.0000', description: 'keep' });
      const { service, store } = harness({ ...base(), report: stored });
      await call(service, 'save', unitUser, {
        rowVersion: 1,
        description: undefined,
        value: null,
      });
      expect(store.report).toMatchObject({ value: null, description: 'keep' });
      expect(store.history[0].changes).toEqual({
        value: { old: 5, new: null },
      });
    });

    it('nothing changed and the status stays: no write, no history, same version (R-RPT-009 AC.1)', async () => {
      const stored = reportRow({
        value: '5.0000',
        description: 'same',
        row_version: 4,
      });
      const { service, store } = harness({ ...base(), report: stored });
      const view = await call(service, 'save', unitUser, {
        rowVersion: 4,
        value: 5,
        description: 'same',
      });
      expect(view).toMatchObject({ rowVersion: 4, status: 'DRAFT', value: 5 });
      expect(store.report).toEqual(stored);
      expect(store.history).toEqual([]);
    });

    it('an ODS editor on a Submitted report keeps it Submitted and records ADMIN_EDIT with the admin (R-RPT-008 scenario)', async () => {
      const stored = reportRow({
        status: 'SUBMITTED',
        value: '5.0000',
        description: 'd',
        submitted_by: 7,
        submitted_at: new Date('2026-03-02T09:00:00'),
      });
      const { service, store } = harness({
        ...base(),
        report: stored,
        editor: true,
        capacity: { allowed: true, capacity: 'Admin' },
      });
      const view = await call(service, 'save', adminUser, {
        rowVersion: 1,
        value: 9,
        description: 'd',
      });
      expect(view).toMatchObject({
        status: 'SUBMITTED',
        value: 9,
        rowVersion: 2,
        lastSavedBy: 8,
        lastSavedCapacity: 'ADMIN',
        submittedBy: 7,
      });
      expect(store.report?.submitted_at).toEqual(
        new Date('2026-03-02T09:00:00'),
      );
      expect(store.history).toHaveLength(1);
      expect(store.history[0]).toMatchObject({
        action: KpiReportAction.ADMIN_EDIT,
        sec_user_id: 8,
        user_name: 'Olga Admin',
        carnet: null,
        capacity: 'Admin',
        changes: { value: { old: 5, new: 9 } },
      });
    });

    it.each([
      ['clears the value', { value: null }, ['value']],
      ['blanks the description', { description: '  ' }, ['description']],
      [
        'clears both',
        { value: null, description: null },
        ['value', 'description'],
      ],
    ])(
      'an ODS editor edit that %s of a Submitted report is a 400 { missing } and nothing is written (R-RPT-008 AC.4, D-RPT-14)',
      async (_name, change, missing) => {
        const stored = reportRow({
          status: 'SUBMITTED',
          value: '5.0000',
          description: 'd',
          submitted_by: 7,
        });
        const { service, store } = harness({
          ...base(),
          report: stored,
          editor: true,
          capacity: { allowed: true, capacity: 'Admin' },
        });
        const refused = await refusal(
          call(service, 'save', adminUser, { rowVersion: 1, ...change }),
        );
        expect(refused.status).toBe(400);
        expect(refused.message).toMatchObject({ missing });
        expect(store.report).toEqual(stored);
        expect(store.history).toEqual([]);
      },
    );

    it('an ODS editor clearing the value of a DRAFT is still a plain save: the completeness check is for Submitted reports only', async () => {
      const { service, store } = harness({
        ...base(),
        report: reportRow({ value: '5.0000', description: 'd' }),
        editor: true,
        capacity: { allowed: true, capacity: 'Admin' },
      });
      await call(service, 'save', adminUser, { rowVersion: 1, value: null });
      expect(store.report).toMatchObject({ status: 'DRAFT', value: null });
      expect(store.history[0].action).toBe('SAVE_DRAFT');
    });

    it('step 0 / D-RPT-13: the KPI-year lock is the first query and the report read is plain (no FOR UPDATE)', async () => {
      const { service, manager } = harness({ ...base(), report: reportRow() });
      await call(service, 'save', unitUser, { rowVersion: 1, value: 3 });
      const sqls = manager.query.mock.calls.map(([sql]) => String(sql));
      expect(sqls[0]).toMatch(/FROM institutional_kpi_years[\s\S]*FOR UPDATE/);
      const reportReads = sqls.filter((sql) =>
        /FROM institutional_kpi_reports\b/.test(sql),
      );
      expect(reportReads).toHaveLength(2); // step 2 and the re-read after the write
      for (const sql of reportReads) expect(sql).not.toMatch(/FOR UPDATE/);
    });

    it('an ODS editor saving a Draft is a SAVE_DRAFT, not an admin edit (R3 table)', async () => {
      const { service, store } = harness({
        ...base(),
        report: reportRow(),
        editor: true,
        capacity: { allowed: true, capacity: 'Admin' },
      });
      await call(service, 'save', adminUser, { rowVersion: 1, value: 3 });
      expect(store.history[0]).toMatchObject({
        action: 'SAVE_DRAFT',
        capacity: 'Admin',
      });
      expect(store.report).toMatchObject({
        status: 'DRAFT',
        last_saved_capacity: 'ADMIN',
      });
    });

    it('the history name falls back to the e-mail when the user has no first or last name', async () => {
      const { service, store } = harness(base());
      await call(
        service,
        'save',
        { sec_user_id: 9, roles: [3] },
        { rowVersion: null },
      );
      expect(store.history[0]).toMatchObject({
        user_name: 'noname@x.org',
        carnet: null,
      });
    });
  });

  describe('field rules on save and submit (R-RPT-006 AC.1; 400 in the child-4 shape)', () => {
    it.each(['save', 'submit'] as const)(
      '%s: Percentage 101 -> 400 naming the rule; nothing saved',
      async (kind) => {
        const { service, store } = harness({
          ...base(),
          metadata: PERCENT_META,
        });
        const refused = await refusal(
          call(service, kind, unitUser, {
            rowVersion: null,
            value: 101,
            description: 'd',
          }),
        );
        expect(refused.status).toBe(400);
        expect(refused.message).toMatchObject({
          description: '1 field(s) are not valid',
          field: 'value',
          errors: [
            {
              field: 'value',
              rule: 'above_max',
              message: 'value must be at most 100',
            },
          ],
        });
        expect(store.report).toBeNull();
        expect(store.history).toEqual([]);
      },
    );

    it('Count with a decimal -> too_many_decimals; Percentage 100 is accepted', async () => {
      const count = harness(base());
      expect(
        (
          await refusal(
            call(count.service, 'save', unitUser, {
              rowVersion: null,
              value: 1.5,
            }),
          )
        ).message,
      ).toMatchObject({ errors: [{ rule: 'too_many_decimals' }] });
      const pct = harness({ ...base(), metadata: PERCENT_META });
      expect(
        await call(pct.service, 'save', unitUser, {
          rowVersion: null,
          value: 100,
        }),
      ).toMatchObject({
        value: 100,
      });
    });

    it('Yes/No accepts only 0 and 1', async () => {
      const yesNo = {
        value_type: 'boolean',
        min: null,
        max: null,
        decimals: 0,
      };
      const refused = harness({ ...base(), metadata: yesNo });
      expect(
        (
          await refusal(
            call(refused.service, 'save', unitUser, {
              rowVersion: null,
              value: 2,
            }),
          )
        ).message,
      ).toMatchObject({ errors: [{ rule: 'not_yes_no' }] });
      const ok = harness({ ...base(), metadata: yesNo });
      expect(
        await call(ok.service, 'save', unitUser, {
          rowVersion: null,
          value: 1,
        }),
      ).toMatchObject({
        value: 1,
      });
    });

    it('the stored value is checked again on submit (the metadata may have changed since the draft)', async () => {
      const stored = reportRow({ value: '150.0000', description: 'd' });
      const { service } = harness({
        ...base(),
        report: stored,
        metadata: PERCENT_META,
      });
      const refused = await refusal(
        call(service, 'submit', unitUser, { rowVersion: 1 }),
      );
      expect(refused.message).toMatchObject({
        errors: [{ rule: 'above_max' }],
      });
    });
  });

  describe('submit (R4, R-RPT-007)', () => {
    it.each([
      [
        { rowVersion: null, value: 1 },
        ['an overall description'],
        'To submit, add an overall description.',
      ],
      [
        { rowVersion: null, description: 'd' },
        ['a numeric value'],
        'To submit, add a numeric value.',
      ],
      [
        { rowVersion: null },
        ['a numeric value', 'an overall description'],
        'To submit, add a numeric value, an overall description.',
      ],
    ])(
      'missing items %j -> 400 listing them in one message; status unchanged',
      async (dto, _labels, text) => {
        const { service, store } = harness(base());
        const refused = await refusal(call(service, 'submit', unitUser, dto));
        expect(refused.status).toBe(400);
        expect(refused.message.description).toBe(text);
        expect(store.report).toBeNull();
        expect(store.history).toEqual([]);
      },
    );

    it('a Draft with a value and no description stays Draft when submit is refused (R-RPT-007 scenario BUT clause)', async () => {
      const stored = reportRow({ value: '5.0000' });
      const { service, store } = harness({ ...base(), report: stored });
      const refused = await refusal(
        call(service, 'submit', unitUser, { rowVersion: 1 }),
      );
      expect(refused.message).toMatchObject({ missing: ['description'] });
      expect(store.report).toEqual(stored);
    });

    it('the missing list is computed on the merged state: a stored description counts', async () => {
      const stored = reportRow({ description: 'stored text' });
      const { service } = harness({ ...base(), report: stored });
      const view = await call(service, 'submit', unitUser, {
        rowVersion: 1,
        value: 4,
      });
      expect(view.status).toBe('SUBMITTED');
    });

    it('evidence is never in the missing list before I3 (R-RPT-007)', async () => {
      const { service } = harness(base());
      const view = await call(service, 'submit', unitUser, {
        rowVersion: null,
        value: 1,
        description: 'd',
      });
      expect(view.status).toBe('SUBMITTED');
    });

    it('a complete submit records the submitter and one SUBMIT entry (R-RPT-007 AC.2, R-RPT-009)', async () => {
      const stored = reportRow({ value: '5.0000', description: 'd' });
      const { service, store } = harness({ ...base(), report: stored });
      const view = await call(service, 'submit', unitUser, {
        rowVersion: 1,
        value: 5,
        description: 'd',
      });
      expect(view).toMatchObject({
        status: 'SUBMITTED',
        rowVersion: 2,
        submittedBy: 7,
        lastSavedBy: 7,
      });
      expect(view.submittedAt).toEqual(new Date('2026-04-01T12:00:00'));
      expect(store.history).toHaveLength(1);
      expect(store.history[0]).toMatchObject({
        action: KpiReportAction.SUBMIT,
        capacity: 'BOF',
        changes: { status: { old: 'DRAFT', new: 'SUBMITTED' } },
      });
    });

    it('submit as the first action (no report yet) creates a Submitted report', async () => {
      const { service, store } = harness(base());
      await call(service, 'submit', unitUser, {
        rowVersion: null,
        value: 2,
        description: 'd',
      });
      expect(store.report).toMatchObject({
        status: 'SUBMITTED',
        submitted_by: 7,
        row_version: 1,
      });
      expect(store.history[0].changes).toEqual({
        value: { old: null, new: 2 },
        description: { old: null, new: 'd' },
        status: { old: null, new: 'SUBMITTED' },
      });
    });

    it('an ODS editor submitting an already Submitted report with a change is an ADMIN_EDIT, submitter kept (assumption A-2)', async () => {
      const stored = reportRow({
        status: 'SUBMITTED',
        value: '5.0000',
        description: 'd',
        submitted_by: 7,
      });
      const { service, store } = harness({
        ...base(),
        report: stored,
        editor: true,
        capacity: { allowed: true, capacity: 'Admin' },
      });
      await call(service, 'submit', adminUser, {
        rowVersion: 1,
        value: 6,
        description: 'd',
      });
      expect(store.report).toMatchObject({
        status: 'SUBMITTED',
        submitted_by: 7,
      });
      expect(store.history[0].action).toBe('ADMIN_EDIT');
    });
  });

  describe('reopen (R5, design 5.4)', () => {
    const submitted = reportRow({
      status: 'SUBMITTED',
      value: '5.0000',
      description: 'd',
      submitted_by: 7,
      submitted_at: new Date('2026-03-02T09:00:00'),
    });

    it('returns the report to Draft, clears the submission, keeps the value, writes one REOPEN entry (R-RPT-008 AC.1)', async () => {
      const { service, store } = harness({ ...base(), report: submitted });
      const view = await call(service, 'reopen', unitUser, { rowVersion: 1 });
      expect(view).toMatchObject({
        status: 'DRAFT',
        value: 5,
        rowVersion: 2,
        submittedBy: null,
        submittedAt: null,
      });
      expect(store.history).toHaveLength(1);
      expect(store.history[0]).toMatchObject({
        action: KpiReportAction.REOPEN,
        capacity: 'BOF',
        changes: { status: { old: 'SUBMITTED', new: 'DRAFT' } },
      });
    });

    it('an ODS editor reopens while the switch is off (R-RPT-008: editors always)', async () => {
      const { service, store } = harness({
        ...base(),
        report: submitted,
        switchOpen: false,
        editor: true,
        capacity: { allowed: true, capacity: 'Admin' },
      });
      await call(service, 'reopen', adminUser, { rowVersion: 1 });
      expect(store.report?.status).toBe(KpiReportStatus.DRAFT);
      expect(store.history[0]).toMatchObject({
        action: 'REOPEN',
        capacity: 'Admin',
      });
    });
  });

  describe('all or nothing (NFR-RPT-003)', () => {
    it('a failing history write leaves no report change', async () => {
      const stored = reportRow({ value: '5.0000', description: 'd' });
      const { service, store } = harness(
        { ...base(), report: stored },
        'KpiReportHistory',
      );
      await expect(
        call(service, 'save', unitUser, { rowVersion: 1, value: 9 }),
      ).rejects.toThrow('KpiReportHistory write failed');
      expect(store.report).toEqual(stored);
      expect(store.history).toEqual([]);
    });

    it('a failing first insert leaves no report and no history', async () => {
      const { service, store } = harness(base(), 'KpiReport');
      await expect(
        call(service, 'save', unitUser, { rowVersion: null }),
      ).rejects.toThrow('KpiReport write failed');
      expect(store.report).toBeNull();
      expect(store.history).toEqual([]);
    });
  });
});
