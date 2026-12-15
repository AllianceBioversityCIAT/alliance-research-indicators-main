// @akili-spec institutional-performance/kpi-reporting T-16 — NFR-RPT-006, design §10.
// An in-memory stand-in for /api/kpi-reporting, used ONLY through page.route at the /api edge so no write ever reaches the
// shared Dev server (T-16 constraint 1). It models just what the screens observe (statuses, sums, chips, the 409/400 refusals);
// the server's own rules are the Jest suites' job. KZ-017: a story shown through this fake proves the CLIENT path, not the server's.
import type { Page, Route } from '@playwright/test';

export type Status = 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED';

export interface FakeUnit {
  id: number;
  acronym: string | null;
  name: string;
}

export interface FakeReport {
  status: Status;
  value: number | null;
  description: string | null;
  rowVersion: number | null;
  lastSavedAt: string | null;
  lastSavedBy: string | null;
  lastSavedCapacity: 'UNIT' | 'ADMIN' | null;
  submittedAt: string | null;
  unitTarget?: number | null;
  /** [I2] The report's own shared contributions, in order (server `SharedContributionView`, report-read.service.ts:338). */
  entries?: FakeEntry[];
  /** [I3] The report's evidence links, in the order added (server `EvidenceLinkView`, kpi-reporting.types.ts:222). */
  evidence?: FakeEvidence[];
}

export interface FakeEvidence {
  id: number;
  url: string;
  label: string | null;
}

export interface FakeEntry {
  value: number;
  description: string;
  orgUnitIds: number[];
}

export interface FakeKpi {
  kpiYearId: number;
  code: string;
  statement: string;
  target: number | null;
  byUnit?: boolean;
  /** [I2] The KPI-year allows shared contributions: R2 `jointReporting` + `structure[]`. */
  joint?: boolean;
  /** Unit id -> report. Absent report = Not started. */
  reports: Record<number, FakeReport>;
}

export interface Persona {
  isEditor: boolean;
  myUnitIds: number[];
}

export interface FakeCall {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}

export const UNITS = {
  BOF: { id: 101, acronym: 'BOF', name: 'Budget and Finance' },
  POD: { id: 102, acronym: 'POD', name: 'People and Organizational Development' },
  DT: { id: 103, acronym: 'DT', name: 'Digital Transformation' },
  AFR: { id: 104, acronym: 'Africa', name: 'Africa Region' },
  AMR: { id: 105, acronym: 'Americas', name: 'Americas Region' },
  ASIA: { id: 106, acronym: 'Asia', name: 'Asia Region' },
  MENA: { id: 107, acronym: 'MENA', name: 'Middle East and North Africa Region' },
  PISA: { id: 12, acronym: 'PISA', name: 'Policy, Inclusion and Socio-Economic Analyses' },
  ADG: { id: 2, acronym: 'ADG Research', name: 'Office of the Associate Director General, Research' },
  DMOS: { id: 108, acronym: 'DMOS', name: 'Data Management and Open Science' },
  SPEC: { id: 110, acronym: 'SPEC', name: 'Strategic Programs and Engagement' },
  AFRW: { id: 111, acronym: 'Africa West', name: 'Africa West Hub' }
} satisfies Record<string, FakeUnit>;

/** The reporting year's structure R2 returns for a joint KPI-year (server `KpiReportStructureUnit`, kpi-reporting.types.ts:290). Only Africa West has a parent. */
const PARENT: Record<number, number | null> = { [UNITS.AFRW.id]: UNITS.AFR.id };

const SAVED_AT = '2026-12-01T10:00:00.000Z';
const NOW = '2026-12-14T12:00:00.000Z';
export const NOT_STARTED: FakeReport = {
  status: 'NOT_STARTED',
  value: null,
  description: null,
  rowVersion: null,
  lastSavedAt: null,
  lastSavedBy: null,
  lastSavedCapacity: null,
  submittedAt: null
};
export const submitted = (value: number, unitTarget: number | null = null): FakeReport => ({
  status: 'SUBMITTED',
  value,
  description: `Submitted summary ${value}`,
  rowVersion: 2,
  lastSavedAt: SAVED_AT,
  lastSavedBy: 'Ana Unit',
  lastSavedCapacity: 'UNIT',
  submittedAt: SAVED_AT,
  unitTarget,
  // A submitted report holds at least one link (R-RPT-024); the seeds mirror that so a reopen or an admin edit stays complete.
  evidence: [{ id: 1, url: 'https://example.org/evidence', label: 'Evidence' }]
});
export const draft = (value: number | null, description: string | null = null): FakeReport => ({
  status: 'DRAFT',
  value,
  description,
  rowVersion: 1,
  lastSavedAt: SAVED_AT,
  lastSavedBy: 'Ana Unit',
  lastSavedCapacity: 'UNIT',
  submittedAt: null
});

/** The source §5.9 scenarios the stories use: KPI-003 Partial (BOF submitted, POD draft, DT not started), KPI-017 by unit, KPI-002 complete, KPI-039 PISA/ADG. */
export function seedKpis(): FakeKpi[] {
  return [
    {
      kpiYearId: 3,
      code: 'KPI-003',
      statement: 'Number of finance processes digitised',
      target: 10,
      reports: { 101: submitted(4), 102: draft(2, 'Work in progress'), 103: { ...NOT_STARTED } }
    },
    {
      kpiYearId: 17,
      code: 'KPI-017',
      statement: 'Number of regional partnerships signed',
      target: 12,
      byUnit: true,
      reports: {
        104: { ...submitted(3, 4) },
        105: { ...NOT_STARTED, unitTarget: 3 },
        106: { ...NOT_STARTED, unitTarget: 3 },
        107: { ...NOT_STARTED, unitTarget: 2 }
      }
    },
    {
      kpiYearId: 2,
      code: 'KPI-002',
      statement: 'Number of internal controls reviewed',
      target: 6,
      reports: { 102: submitted(3), 103: submitted(2) }
    },
    {
      kpiYearId: 39,
      code: 'KPI-039',
      statement: 'Number of data management policies',
      target: 1,
      reports: { 12: submitted(2), 2: draft(1, 'Draft policy') }
    }
  ];
}

/** Two joint KPI-years for I2: KPI-039 (PISA draft, ADG Research draft 1) and KPI-127 (Africa draft 7 with SPEC draft 4 naming Africa; Americas submitted 2 naming Africa West). */
export function seedJointKpis(): FakeKpi[] {
  return [
    {
      kpiYearId: 39,
      code: 'KPI-039',
      statement: 'Number of data management policies',
      target: 1,
      joint: true,
      reports: { 12: draft(null, 'Policy work'), 2: draft(1, 'Draft policy') }
    },
    {
      kpiYearId: 127,
      code: 'KPI-127',
      statement: 'Number of joint regional initiatives',
      target: 20,
      joint: true,
      reports: {
        104: draft(7, 'Africa own initiatives'),
        110: {
          ...draft(4, 'SPEC overall'),
          entries: [{ value: 4, description: 'Joint seed-system initiative', orgUnitIds: [UNITS.AFR.id] }]
        },
        105: {
          ...submitted(2),
          entries: [{ value: 2, description: 'Hub pilot in West Africa', orgUnitIds: [UNITS.AFRW.id] }]
        }
      }
    }
  ];
}

const metadata = { aggregation: 'SUM', allows_unit_targets: true, decimals: 0, max: null, min: 0, value_type: 'integer' };

export class ReportingFake {
  readonly calls: FakeCall[] = [];
  readonly persona: Persona;
  readonly kpis: FakeKpi[];
  open = true;
  /** Person name stamped on writes. */
  private readonly actor = 'Test Reporter';

  constructor(persona: Persona, kpis: FakeKpi[] = seedKpis()) {
    this.persona = persona;
    this.kpis = kpis;
  }

  private unitOf(id: number): FakeUnit {
    return Object.values(UNITS).find(u => u.id === id) as FakeUnit;
  }

  private reportOf(kpi: FakeKpi, unitId: number): FakeReport {
    return kpi.reports[unitId] ?? { ...NOT_STARTED };
  }

  private envelope(path: string, data: unknown, status = 200) {
    return { data, status, description: 'stub', timestamp: NOW, path };
  }

  private progress(kpi: FakeKpi) {
    const entries = Object.entries(kpi.reports).map(([id, r]) => ({ id: Number(id), r }));
    const subs = entries.filter(e => e.r.status === 'SUBMITTED');
    const total = entries.length;
    const value = subs.length ? subs.reduce((s, e) => s + (e.r.value ?? 0), 0) : null;
    const percent = value !== null && kpi.target ? Math.round((value / kpi.target) * 100) : null;
    const partial = subs.length < total;
    return {
      value,
      methodLine: value === null ? 'Nothing submitted yet' : 'Sum of submitted reports',
      percentOfTarget: percent,
      targetSet: kpi.target !== null,
      reachingTarget: percent !== null && percent >= 100,
      submitted: subs.length,
      total,
      partial,
      completenessChip: partial ? `Partial · ${subs.length} of ${total} submitted` : `Complete · ${total} of ${total}`,
      draft: entries.filter(e => e.r.status === 'DRAFT').length,
      notStarted: entries.filter(e => e.r.status === 'NOT_STARTED').length
    };
  }

  context() {
    return {
      reportingYear: 2026,
      open: this.open,
      portfolioId: 2,
      deadline: 'deadline end of February 2027',
      years: [
        { year: 2026, state: 'OPEN' },
        { year: 2027, state: 'NOT_OPEN' }
      ],
      myUnits: this.persona.myUnitIds.map(id => this.unitOf(id)),
      isEditor: this.persona.isEditor
    };
  }

  private mine(unitId: number): boolean {
    return this.persona.myUnitIds.includes(unitId);
  }

  home(unitId: number | null) {
    const kpis = this.kpis.filter(k => unitId === null || unitId in k.reports);
    const rows = kpis.map(kpi => ({
      ...this.progress(kpi),
      kpiYearId: kpi.kpiYearId,
      kpiId: kpi.kpiYearId,
      code: kpi.code,
      statement: kpi.statement,
      area: { id: 1, code: '1', name: 'Embody Institutional Excellence' },
      dimension: { id: 8, code: '1.4', name: 'Digital and data enablement' },
      indicator: { id: 26, code: '1.4.1', name: 'Data governance' },
      unitOfMeasure: { code: 'UOM-02', label: 'Count' },
      targetMode: kpi.byUnit ? 'BY_UNIT' : 'ORGANIZATION',
      targetValue: kpi.target,
      units: Object.keys(kpi.reports).map(id => ({
        ...this.unitOf(Number(id)),
        status: this.reportOf(kpi, Number(id)).status,
        isMine: this.mine(Number(id))
      })),
      unitStatus: unitId === null ? null : this.reportOf(kpi, unitId).status
    }));
    const unitIds = [...new Set(this.kpis.flatMap(k => Object.keys(k.reports).map(Number)))];
    const units = unitIds.map(id => ({ ...this.unitOf(id), isMine: this.mine(id) }));
    let tiles: unknown;
    if (unitId === null) {
      const withUnit = unitIds.filter(id => this.kpis.some(k => id in k.reports));
      const full = withUnit.filter(id => this.kpis.filter(k => id in k.reports).every(k => k.reports[id].status === 'SUBMITTED'));
      const prog = this.kpis.map(k => this.progress(k));
      tiles = {
        mode: 'ALL',
        departmentsFullyReported: { done: full.length, total: withUnit.length },
        kpisFullyReported: { done: prog.filter(p => !p.partial).length, total: prog.length },
        kpisReachingTarget: { done: prog.filter(p => p.reachingTarget).length, total: prog.filter(p => p.targetSet).length }
      };
    } else {
      const states = kpis.map(k => this.reportOf(k, unitId));
      const subs = states.filter(s => s.status === 'SUBMITTED');
      const last = states
        .map((s, i) => ({ s, k: kpis[i] }))
        .filter(x => x.s.lastSavedAt)
        .sort((a, b) => String(b.s.lastSavedAt).localeCompare(String(a.s.lastSavedAt)))[0];
      tiles = {
        mode: 'UNIT',
        unitId,
        submitted: subs.length,
        total: states.length,
        draft: states.filter(s => s.status === 'DRAFT').length,
        notStarted: states.filter(s => s.status === 'NOT_STARTED').length,
        left: states.length - subs.length,
        lastUpdate: last ? { at: last.s.lastSavedAt, kpiYearId: last.k.kpiYearId, kpiCode: last.k.code, by: last.s.lastSavedBy } : null
      };
    }
    const defaultUnitId = this.persona.isEditor ? null : (this.persona.myUnitIds.find(id => unitIds.includes(id)) ?? null);
    return { year: 2026, deadline: 'deadline end of February 2027', selectedUnitId: unitId, defaultUnitId, tiles, units, rows };
  }

  page(kpiYearId: number, unitId: number | null) {
    const kpi = this.kpis.find(k => k.kpiYearId === kpiYearId) as FakeKpi;
    const contributing = Object.keys(kpi.reports).map(Number);
    const own = this.persona.myUnitIds.find(id => contributing.includes(id)) ?? null;
    const selected = unitId ?? (this.persona.isEditor ? null : own);
    const orgTarget = kpi.target;
    return {
      kpiYearId,
      kpiId: kpiYearId,
      code: kpi.code,
      year: 2026,
      portfolioId: 2,
      statement: kpi.statement,
      calculationMethod: 'Count of submitted items',
      area: { id: 1, code: '1', name: 'Embody Institutional Excellence' },
      dimension: { id: 8, code: '1.4', name: 'Digital and data enablement' },
      indicator: { id: 26, code: '1.4.1', name: 'Data governance' },
      unitOfMeasure: { id: 2, code: 'UOM-02', label: 'Count', metadata },
      direction: { code: 'DIR-03', label: 'Maintain within range', lowerIsBetter: false },
      owners: [{ carnet: '1', name: 'Olga Owner' }],
      custodians: [],
      contributingUnits: contributing.length,
      targetMode: kpi.byUnit ? 'BY_UNIT' : 'ORGANIZATION',
      cards: {
        target: {
          value: orgTarget,
          byUnit: kpi.byUnit ? contributing.map(id => ({ ...this.unitOf(id), unitTarget: kpi.reports[id].unitTarget ?? null })) : null
        },
        progress: this.progress(kpi)
      },
      reports: contributing.map(id => {
        const r = this.reportOf(kpi, id);
        return {
          ...this.unitOf(id),
          status: r.status,
          value: r.value,
          description: r.description,
          rowVersion: r.rowVersion,
          lastSavedAt: r.lastSavedAt,
          lastSavedBy: r.lastSavedBy,
          lastSavedCapacity: r.lastSavedCapacity,
          submittedAt: r.submittedAt,
          unitTarget: r.unitTarget ?? null,
          progress:
            kpi.byUnit && r.status === 'SUBMITTED'
              ? { value: r.value, percent: r.unitTarget ? Math.round(((r.value ?? 0) / r.unitTarget) * 100) : null }
              : null,
          canEdit: this.persona.isEditor || this.mine(id),
          isMine: this.mine(id),
          sharedContributions: r.entries ?? [],
          evidence: r.evidence ?? []
        };
      }),
      selectedUnit: selected === null ? null : { ...this.unitOf(selected), contributes: contributing.includes(selected) },
      sharedWithMe: kpi.joint ? this.sharedWithMe(kpi, selected) : [],
      jointReporting: kpi.joint === true,
      structure: kpi.joint
        ? Object.values(UNITS)
            .sort((a, b) => a.id - b.id)
            .map(u => ({ id: u.id, name: u.name, acronym: u.acronym, parentId: PARENT[u.id] ?? null }))
        : []
    };
  }

  /** The unit and its sub-units in the year's structure (server `orgStructure.descendants`). */
  private withDescendants(unitId: number): Set<number> {
    const ids = new Set([unitId]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const [child, parent] of Object.entries(PARENT)) {
        if (parent !== null && ids.has(parent) && !ids.has(Number(child))) {
          ids.add(Number(child));
          grew = true;
        }
      }
    }
    return ids;
  }

  /** R-RPT-021: other units' entries that name the unit or a sub-unit, in any status (server report-read.service.ts:635). */
  private sharedWithMe(kpi: FakeKpi, unitId: number | null) {
    if (unitId === null) return [];
    const mine = this.withDescendants(unitId);
    return Object.entries(kpi.reports)
      .filter(([id]) => Number(id) !== unitId)
      .flatMap(([id, r]) =>
        (r.entries ?? [])
          .filter(e => e.orgUnitIds.some(u => mine.has(u)))
          .map(e => ({ fromUnit: this.unitOf(Number(id)), status: r.status, value: e.value, description: e.description, date: r.lastSavedAt }))
      );
  }

  /** R-RPT-022 (server report-write.service.ts reciprocalWarnings): for each unit X the saved entries name, X's entries naming this unit or a sub-unit. */
  private warningsFor(kpi: FakeKpi, unitId: number, entries: FakeEntry[]) {
    const own = this.withDescendants(unitId);
    const order = [...new Set(entries.flatMap(e => e.orgUnitIds))];
    return order.flatMap(x =>
      (kpi.reports[x]?.entries ?? [])
        .filter(e => e.orgUnitIds.some(u => own.has(u)))
        .map(e => ({ unitId: x, unitName: this.unitOf(x).acronym ?? this.unitOf(x).name, value: e.value }))
    );
  }

  /** R3 / R4 / R5. Mirrors only the refusals the screens react to (stale version, locked, missing items). */
  write(kind: 'save' | 'submit' | 'reopen', kpiYearId: number, unitId: number, body: Record<string, unknown>, path: string) {
    const kpi = this.kpis.find(k => k.kpiYearId === kpiYearId) as FakeKpi;
    const current = this.reportOf(kpi, unitId);
    if ((body['rowVersion'] ?? null) !== current.rowVersion) {
      return {
        status: 409,
        body: {
          ...this.envelope(path, null, 409),
          errors: { description: 'This report was changed by Someone at 10:00. Reload to see it.', field: 'rowVersion' }
        }
      };
    }
    if (current.status === 'SUBMITTED' && kind === 'save' && !this.persona.isEditor) {
      return { status: 409, body: { ...this.envelope(path, null, 409), errors: { description: 'The report is submitted and locked.' } } };
    }
    const next: FakeReport = { ...current };
    const entries = kind === 'reopen' ? undefined : (body['sharedContributions'] as FakeEntry[] | undefined);
    if (entries?.length && 'value' in body) {
      // Server rule (report-rules.ts validate): a typed value with entries is refused.
      return {
        status: 400,
        body: { ...this.envelope(path, null, 400), errors: { description: 'The value is the sum of the shared contributions; do not send it.' } }
      };
    }
    if (kind !== 'reopen') {
      if (entries !== undefined) next.entries = entries;
      if (entries?.length) next.value = Math.round(entries.reduce((s, e) => s + e.value, 0) * 10000) / 10000;
      else if ('value' in body) next.value = (body['value'] as number | null) ?? null;
      if ('description' in body) next.description = (body['description'] as string | null) ?? null;
    }
    if (kind !== 'reopen') {
      // [I3] Server rules (report-rules.ts validateEvidence, report-write.service.ts): `links` omitted = unchanged, `[]` removes all, a sent list replaces the stored one.
      const stored = current.evidence ?? [];
      const sent = body['links'] as { url: string; label?: string | null }[] | undefined;
      if (sent !== undefined) {
        const bad = sent.findIndex(link => !/^https?:\/\/[^\s/]+\S*$/.test(link.url.trim()));
        if (bad >= 0) {
          return {
            status: 400,
            body: {
              ...this.envelope(path, null, 400),
              errors: { description: `links[${bad}].url must be an http(s) address`, field: `links[${bad}].url` }
            }
          };
        }
        if (sent.length > 10) {
          return {
            status: 400,
            body: {
              ...this.envelope(path, null, 400),
              errors: { description: 'a report holds at most 10 evidence links; remove one to add another' }
            }
          };
        }
        next.evidence = sent.map((link, i) => ({ id: i + 1, url: link.url.trim(), label: link.label?.trim() ? link.label.trim() : null }));
      } else {
        next.evidence = stored;
      }
    }
    const missing = [
      next.value === null ? 'value' : null,
      !next.description?.trim() ? 'description' : null,
      (next.evidence ?? []).length < 1 ? 'evidence' : null
    ].filter((m): m is string => m !== null);
    if ((kind === 'submit' || (kind === 'save' && current.status === 'SUBMITTED')) && missing.length) {
      // Same text the server builds in report-write.service.ts (MISSING_TEXT + the SUBMIT / edit-of-submitted wording).
      const text: Record<string, string> = { value: 'a numeric value', description: 'an overall description', evidence: 'at least one link' };
      const items = missing.map(m => text[m]).join(', ');
      const description = kind === 'submit' ? `To submit, add ${items}.` : `A submitted report must keep ${items}.`;
      return { status: 400, body: { ...this.envelope(path, null, 400), errors: { description, missing } } };
    }
    if (kind === 'submit') {
      next.status = 'SUBMITTED';
      next.submittedAt = NOW;
    } else if (kind === 'reopen') {
      next.status = 'DRAFT';
      next.submittedAt = null;
    } else if (current.status !== 'SUBMITTED') {
      next.status = 'DRAFT';
    }
    next.rowVersion = (current.rowVersion ?? 0) + 1;
    next.lastSavedAt = NOW;
    next.lastSavedBy = this.actor;
    next.lastSavedCapacity = this.persona.isEditor ? 'ADMIN' : 'UNIT';
    kpi.reports[unitId] = next;
    const view = {
      id: unitId * 1000,
      kpiYearId,
      orgUnitId: unitId,
      status: next.status,
      value: next.value,
      description: next.description,
      rowVersion: next.rowVersion,
      lastSavedBy: 1,
      lastSavedAt: NOW,
      lastSavedCapacity: next.lastSavedCapacity,
      submittedBy: next.submittedAt ? 1 : null,
      submittedAt: next.submittedAt,
      // R3 / R4 only; R5 omits it (kpi-reporting.types.ts:42).
      ...(kind === 'reopen' ? {} : { warnings: this.warningsFor(kpi, unitId, next.entries ?? []) })
    };
    return { status: 200, body: this.envelope(path, view) };
  }

  /** Registers the /api/kpi-reporting stub on a page. Every response is fulfilled here; nothing reaches the server. */
  async install(page: Page): Promise<void> {
    await page.route(
      url => url.pathname.startsWith('/api/kpi-reporting'),
      async (route: Route) => this.handle(route)
    );
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const cors = {
      'access-control-allow-origin': request.headers()['origin'] ?? '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
      'access-control-allow-credentials': 'true'
    };
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = url.pathname;
    const sub = path.replace(/^\/api\/kpi-reporting\/?/, '');
    const unitParam = url.searchParams.get('unitId');
    const unitId = unitParam === null ? null : Number(unitParam);
    let result: { status: number; body: unknown };
    if (method === 'GET') {
      if (sub === 'context') result = { status: 200, body: this.envelope(path, this.context()) };
      else if (sub === '') result = { status: 200, body: this.envelope(path, this.home(unitId)) };
      else result = { status: 200, body: this.envelope(path, this.page(Number(sub), unitId)) };
    } else {
      const match = /^(\d+)\/units\/(\d+)(?:\/(submit|reopen))?$/.exec(sub);
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      this.calls.push({ method, path, body });
      if (!match) result = { status: 404, body: this.envelope(path, null, 404) };
      else result = this.write((match[3] as 'submit' | 'reopen' | undefined) ?? 'save', Number(match[1]), Number(match[2]), body, path);
    }
    await route.fulfill({ status: result.status, headers: cors, contentType: 'application/json', body: JSON.stringify(result.body) });
  }
}
