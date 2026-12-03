import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PfmScopeEnum } from './enum/pfm-scope.enum';
import { PfmChipEnum } from './enum/pfm-chip.enum';
import { PfmSyncedStatusEnum } from './enum/pfm-synced-status.enum';
import { PooledFundingMonitorService } from './pooled-funding-monitor.service';
import {
  PfmMonitoredRow,
  PooledFundingMonitorRepository,
} from './repositories/pooled-funding-monitor.repository';

// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-05
// Orchestration only (scope hand-off, 404 rule, error mapping, response shape).
// What the SQL returns is asserted on real rows in the integration spec / e2e.

const row = (o: Partial<PfmMonitoredRow> = {}): PfmMonitoredRow =>
  ({
    result_id: 1,
    result_official_code: 1001,
    report_year: 2026,
    platform_code: 'STAR',
    title: 'T',
    indicator_id: 1,
    indicator_name: 'Knowledge Product',
    result_status_id: 6,
    result_status_name: 'Approved',
    updated_at: new Date('2026-10-01T10:20:00Z'),
    approved_at: new Date('2026-03-05T10:00:00Z'),
    project_code: 'P-A',
    project_name: 'Project A',
    donor: 'D',
    lead_pi: 'Lead',
    snapshot_years: [2025],
    has_alignment: true,
    has_contribution: true,
    mapping_complete: true,
    is_synced_to_prms: false,
    primary_sp: { code: 'SP01', name: 'Alpha', color: '#111', category: null },
    contributing_sps: [],
    contributing_sp_names: [],
    prms_history_status: null,
    prms_justification: null,
    creator: 'Ana Perez',
    synced_months: [],
    ...o,
  }) as PfmMonitoredRow;

describe('PooledFundingMonitorService', () => {
  let repo: jest.Mocked<PooledFundingMonitorRepository>;
  let service: PooledFundingMonitorService;

  beforeEach(() => {
    repo = {
      findMonitoredResults: jest.fn().mockResolvedValue([
        row(),
        row({
          result_id: 2,
          result_official_code: 1002,
          result_status_id: 4,
          result_status_name: 'Draft',
          approved_at: null,
          project_code: 'P-B',
          updated_at: null,
        }),
      ]),
      findReportYear: jest.fn().mockResolvedValue(2031),
      countContributingProjects: jest.fn().mockResolvedValue(9),
      findContributingProjects: jest.fn().mockResolvedValue([]),
      findMonthlySyncs: jest.fn().mockResolvedValue([]),
      countSyncedThisYear: jest.fn().mockResolvedValue(4),
      isPiOfAnyContributingProject: jest.fn().mockResolvedValue(true),
      managesAnyProject: jest.fn().mockResolvedValue(true),
      findFilterOptions: jest.fn().mockResolvedValue({
        projects: [],
        science_programs: [],
        types: [],
      }),
    } as unknown as jest.Mocked<PooledFundingMonitorRepository>;
    service = new PooledFundingMonitorService(repo);
  });

  describe('scope resolution (NFR-PFM-001)', () => {
    it('defaults to mine and hands the AUTHENTICATED user id to every scoped read', async () => {
      const summary = await service.getSummary(77);
      expect(summary.scope).toBe(PfmScopeEnum.MINE);
      const mine = { scope: PfmScopeEnum.MINE, userId: 77, reportYear: 2031 };
      expect(repo.findMonitoredResults).toHaveBeenCalledWith(mine);
      expect(repo.findMonthlySyncs).toHaveBeenCalledWith(
        mine,
        expect.any(Date),
      );
      expect(repo.countSyncedThisYear).toHaveBeenCalledWith(
        mine,
        expect.any(Date),
      );
      expect(repo.isPiOfAnyContributingProject).toHaveBeenCalledWith(77);
    });

    it('reports the configured report year in the summary', async () => {
      expect((await service.getSummary(77, PfmScopeEnum.ALL)).report_year).toBe(
        2031,
      );
    });

    it('scope=all uses the portfolio and still reports is_pi_of_any for the user', async () => {
      repo.isPiOfAnyContributingProject.mockResolvedValue(false);
      const summary = await service.getSummary(77, PfmScopeEnum.ALL);
      expect(repo.findMonitoredResults).toHaveBeenCalledWith({
        scope: PfmScopeEnum.ALL,
        reportYear: 2031,
      });
      expect(summary.is_pi_of_any).toBe(false);
      expect(summary.synced_this_year).toBe(4);
      expect(summary.kpis.projects_total).toBe(9);
    });

    it('reads the report year once per request and gives every scoped read the same one', async () => {
      await service.getSummary(77, PfmScopeEnum.ALL);
      expect(repo.findReportYear).toHaveBeenCalledTimes(1);
      const years = [
        repo.findMonitoredResults.mock.calls[0][0],
        repo.findMonthlySyncs.mock.calls[0][0],
        repo.countSyncedThisYear.mock.calls[0][0],
        repo.findContributingProjects.mock.calls[0][0],
      ].map((scope) => scope.reportYear);
      expect(years).toEqual([2031, 2031, 2031, 2031]);

      repo.findReportYear.mockClear();
      await service.getQueue(77, { scope: PfmScopeEnum.ALL });
      expect(repo.findReportYear).toHaveBeenCalledTimes(1);
      expect(repo.findFilterOptions.mock.calls[0][0].reportYear).toBe(2031);
    });

    // The m.lundy case: PI of many projects, none contributing. The page must
    // say "your projects do not contribute", not "you lead nothing".
    it('tells "leads projects, none contributing" apart from "leads nothing"', async () => {
      repo.isPiOfAnyContributingProject.mockResolvedValue(false);
      repo.managesAnyProject.mockResolvedValue(true);
      const leadsOthers = await service.getSummary(77, PfmScopeEnum.MINE);
      expect([
        leadsOthers.is_pi_of_any,
        leadsOthers.manages_any_project,
      ]).toEqual([false, true]);
      expect(repo.managesAnyProject).toHaveBeenCalledWith(77);

      repo.managesAnyProject.mockResolvedValue(false);
      const leadsNothing = await service.getSummary(77, PfmScopeEnum.MINE);
      expect([
        leadsNothing.is_pi_of_any,
        leadsNothing.manages_any_project,
      ]).toEqual([false, false]);
    });

    it.each([undefined, null, NaN, '7' as unknown as number])(
      'maps a non-integer user id (%p) to 403, never a raw Error, never the portfolio',
      async (userId) => {
        await expect(service.getSummary(userId)).rejects.toBeInstanceOf(
          ForbiddenException,
        );
        await expect(
          service.getQueue(userId, { scope: PfmScopeEnum.MINE }),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(repo.findMonitoredResults).not.toHaveBeenCalled();
      },
    );
  });

  it('summary KPIs come from one derivation of the scope rows', async () => {
    const s = await service.getSummary(1, PfmScopeEnum.ALL);
    expect(s.kpis.monitored).toBe(2);
    expect(s.kpis.projects).toBe(2);
    expect(s.pipeline.total).toBe(2);
  });

  describe('queue', () => {
    it('DD-PFM-45: a synced month keeps only the results synced that month', async () => {
      repo.findMonitoredResults.mockResolvedValueOnce([
        row({ synced_months: ['2026-05', '2026-09'] }),
        row({
          result_id: 2,
          result_official_code: 1002,
          project_code: 'P-B',
          synced_months: ['2026-06'],
        }),
      ]);
      const q = await service.getQueue(77, {
        scope: PfmScopeEnum.ALL,
        synced_month: '2026-09',
      });
      expect(q.totals.results).toBe(1);
      expect(q.groups.map((g) => g.code)).toEqual(['P-A']);
    });

    it('adds filter_options from the repository and applies the chip after counting', async () => {
      // Ready to sync = mapping complete, so P-B's row needs an incomplete mapping here.
      repo.findMonitoredResults.mockResolvedValueOnce([
        row(),
        row({ result_id: 2, project_code: 'P-B', mapping_complete: false }),
      ]);
      const q = await service.getQueue(1, {
        scope: PfmScopeEnum.ALL,
        chip: PfmChipEnum.READY_TO_SYNC,
      });
      expect(q.filter_options).toEqual({
        projects: [],
        science_programs: [],
        types: [],
      });
      expect(q.chip_counts.all).toBe(2);
      expect(q.totals).toEqual({ results: 1, projects: 1, monitored_total: 2 });
      expect(q.groups.map((g) => g.code)).toEqual(['P-A']);
    });

    it('filters combine with AND', async () => {
      const q = await service.getQueue(1, {
        scope: PfmScopeEnum.ALL,
        project: 'P-A',
        type: 2,
      });
      expect(q.totals.results).toBe(0);
    });
  });

  describe('project results', () => {
    it('404s for a project that is not in the viewer scope, whether or not it exists', async () => {
      await expect(
        service.getProjectResults(1, 'P-NOPE', {}),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns design §4 fields, with a null updated_at formatted as an em dash', async () => {
      const [r] = await service.getProjectResults(1, 'P-B', {
        scope: PfmScopeEnum.ALL,
      });
      expect(r).toEqual({
        result_code: 'STAR-1002',
        platform_code: 'STAR',
        is_external: false,
        official_code: 1002,
        report_year: 2026,
        snapshot_years: [2025],
        title: 'T',
        type: 'Knowledge Product',
        creator: 'Ana Perez',
        star_label: 'Draft',
        star_status_id: 4,
        pi_line: expect.any(String),
        mapping_state: 'Complete',
        mapping_note: expect.any(String),
        sp_line: expect.any(String),
        primary_sp: { code: 'SP01', name: 'Alpha', color: '#111' },
        contributing: [],
        prms_status: 'Not sent',
        prms_hint: expect.any(String),
        updated_at: '—',
        updated_at_iso: null,
        star_status_name: null,
        star_status_description: null,
        star_approved_label: null,
        science_programs: [
          { code: 'SP01', name: 'Alpha', primary: true, color: '#111' },
        ],
        star_status_config: null,
      });
    });

    it('passes the STAR status description and the approved label through; science_programs lists primary first', async () => {
      repo.findMonitoredResults.mockResolvedValue([
        row({
          star_status_description: 'PI approved it',
          contributing_sps: [
            { code: 'SP00', name: 'Zero', color: null, category: null },
          ],
        }),
      ]);
      const [r] = await service.getProjectResults(1, 'P-A', {
        scope: PfmScopeEnum.ALL,
      });
      expect(r.star_status_description).toBe('PI approved it');
      expect(r.updated_at).toBe('01 Oct, 10:20');
      expect(r.updated_at_iso).toBe('2026-10-01T10:20:00.000Z');
      expect(r.star_approved_label).toBe('Approved 05 Mar 2026');
      expect(r.science_programs.map((s) => [s.code, s.primary])).toEqual([
        ['SP01', true],
        ['SP00', false],
      ]);
    });

    it('passes the STAR status name through for the displayed tag text', async () => {
      repo.findMonitoredResults.mockResolvedValue([
        row({ star_status_name: 'Rejected' }),
      ]);
      const [r] = await service.getProjectResults(1, 'P-A', {
        scope: PfmScopeEnum.ALL,
      });
      expect(r.star_status_name).toBe('Rejected');
    });

    it('passes the STAR status config through so the client can colour the tag like the Results Center', async () => {
      const config = { color: { border: 'b', text: 't', background: 'g' } };
      repo.findMonitoredResults.mockResolvedValue([
        row({ star_status_config: config }),
      ]);
      const [r] = await service.getProjectResults(1, 'P-A', {
        scope: PfmScopeEnum.ALL,
      });
      expect(r.star_status_config).toEqual(config);
    });

    it('200 with an empty list when the project is in scope but filters exclude its rows', async () => {
      const out = await service.getProjectResults(1, 'P-A', {
        chip: PfmChipEnum.SYNCED,
      });
      expect(out).toEqual([]);
    });
  });

  describe('synced results', () => {
    const sp2 = { code: 'SP02', name: 'Beta', color: null, category: null };
    const sent = (o: Partial<PfmMonitoredRow>) =>
      row({ is_synced_to_prms: true, ...o });
    // 7 rows: 5 in PRMS (3 statuses, two SPs, two types, one out of scope but synced), 2 not sent.
    const fixture = [
      sent({
        result_id: 1,
        result_official_code: 1001,
        prms_history_status: 'APPROVED',
        updated_at: new Date('2026-10-05T00:00:00Z'),
      }),
      sent({
        result_id: 2,
        result_official_code: 1002,
        prms_history_status: null,
        indicator_id: 2,
        indicator_name: 'Capacity Sharing',
        updated_at: new Date('2026-10-07T00:00:00Z'),
      }),
      sent({
        result_id: 3,
        result_official_code: 1003,
        prms_history_status: 'REJECTED',
        primary_sp: sp2,
        title: 'Rice Genetics',
        project_code: 'P-B',
        project_name: 'Beta Project',
        updated_at: null,
      }),
      sent({
        result_id: 4,
        result_official_code: 1004,
        prms_history_status: 'APPROVED',
        platform_code: 'TIP',
        indicator_id: 2,
        indicator_name: 'Capacity Sharing',
        updated_at: new Date('2026-10-05T00:00:00Z'),
      }),
      sent({
        result_id: 5,
        result_official_code: 1005,
        prms_history_status: 'APPROVED',
        has_contribution: false,
        updated_at: new Date('2026-09-01T00:00:00Z'),
      }),
      row({ result_id: 6, result_official_code: 1006 }),
      row({ result_id: 7, result_official_code: 1007, primary_sp: sp2 }),
    ];
    const load = (query = {}) => service.getSyncedResults(5, query);
    const summary = () => service.getSummary(5);

    beforeEach(() => {
      repo.findMonitoredResults.mockResolvedValue(fixture);
    });

    it('no filter lists every result in PRMS: total = sum of the three stage values', async () => {
      const { pipeline } = await summary();
      const stage = (k: string) =>
        pipeline.stages.find((s) => s.key === k)?.value ?? 0;
      const sum =
        stage('approved') + stage('pending_review') + stage('rejected');
      const page = await load({ limit: 100 });
      expect(page.total).toBe(sum);
      expect(page.total).toBe(5);
      expect(page.items.map((i) => i.official_code)).not.toContain(1006);
    });

    it.each([
      [PfmSyncedStatusEnum.APPROVED, 'approved'],
      [PfmSyncedStatusEnum.PENDING_REVIEW, 'pending_review'],
      [PfmSyncedStatusEnum.REJECTED, 'rejected'],
    ])('status=%s total equals pipeline stage %s', async (status, key) => {
      const { pipeline } = await summary();
      const expected = pipeline.stages.find((s) => s.key === key)?.value;
      expect(expected).toBeGreaterThan(0);
      const page = await load({ status });
      expect(page.total).toBe(expected);
    });

    it('sp=X total equals sp_coverage synced (primary only, out of scope excluded)', async () => {
      const { sp_coverage } = await summary();
      for (const sp of sp_coverage) {
        const page = await load({ sp: sp.code });
        expect(page.total).toBe(sp.synced);
      }
      // SP01 has 4 synced rows, one of them out of scope: 3 counted.
      expect((await load({ sp: 'SP01' })).total).toBe(3);
      expect((await load({ sp: 'SP02' })).total).toBe(1);
      expect((await load({ sp: 'SP99' })).total).toBe(0);
    });

    it('type=N total equals synced_by_type for N', async () => {
      const { synced_by_type } = await summary();
      for (const t of synced_by_type) {
        expect((await load({ type: t.id })).total).toBe(t.synced);
      }
      expect((await load({ type: 1 })).total).toBe(3);
      expect((await load({ type: 2 })).total).toBe(2);
    });

    it('combines filters with AND', async () => {
      const page = await load({
        sp: 'SP01',
        type: 2,
        status: PfmSyncedStatusEnum.APPROVED,
      });
      expect(page.items.map((i) => i.official_code)).toEqual([1004]);
    });

    it('searches code (with and without platform), title, project code and name, case-insensitively', async () => {
      const codes = async (search: string) =>
        (await load({ search })).items.map((i) => i.official_code);
      expect(await codes('star-1003')).toEqual([1003]);
      expect(await codes('STAR 1003')).toEqual([1003]);
      expect(await codes('1003')).toEqual([1003]);
      expect(await codes('rice gen')).toEqual([1003]);
      expect(await codes('p-b')).toEqual([1003]);
      expect(await codes('BETA PROJ')).toEqual([1003]);
      expect(await codes('TIP-1004')).toEqual([1004]);
      expect(await codes('  1003  ')).toEqual([1003]);
      expect(await codes('nothing-here')).toEqual([]);
    });

    it('sorts by updated_at desc, nulls last, then official code desc', async () => {
      const page = await load({ limit: 100 });
      // 1002 (10-07), then 10-05 tie -> 1004 before 1001, then 1005 (09-01), then null 1003.
      expect(page.items.map((i) => i.official_code)).toEqual([
        1002, 1004, 1001, 1005, 1003,
      ]);
    });

    it('paginates after filtering and echoes page and limit', async () => {
      const p1 = await load({ page: 1, limit: 2 });
      const p3 = await load({ page: 3, limit: 2 });
      const p4 = await load({ page: 4, limit: 2 });
      expect(p1).toMatchObject({ total: 5, page: 1, limit: 2 });
      expect(p1.items).toHaveLength(2);
      expect(p3.items.map((i) => i.official_code)).toEqual([1003]);
      expect(p4.items).toEqual([]);
      expect((await load()).limit).toBe(10);
    });

    it('maps a row to the contract shape', async () => {
      const [first] = (await load({ search: '1004' })).items;
      expect(first).toEqual({
        result_code: 'TIP-1004',
        platform_code: 'TIP',
        is_external: true,
        official_code: 1004,
        report_year: 2026,
        snapshot_years: [2025],
        star_status_id: 6,
        title: 'T',
        indicator_id: 2,
        type: 'Capacity Sharing',
        project_code: 'P-A',
        project_name: 'Project A',
        primary_sp: { code: 'SP01', name: 'Alpha', color: '#111' },
        prms_status: 'Approved',
      });
    });

    it('mine scope hands the authenticated user to the repository', async () => {
      await service.getSyncedResults(5, {});
      expect(repo.findMonitoredResults).toHaveBeenCalledWith({
        scope: PfmScopeEnum.MINE,
        userId: 5,
        reportYear: 2031,
      });
      await service.getSyncedResults(5, { scope: PfmScopeEnum.ALL });
      expect(repo.findMonitoredResults).toHaveBeenLastCalledWith({
        scope: PfmScopeEnum.ALL,
        reportYear: 2031,
      });
    });

    it('refuses a missing user id', async () => {
      await expect(
        service.getSyncedResults(undefined as unknown as number, {}),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
