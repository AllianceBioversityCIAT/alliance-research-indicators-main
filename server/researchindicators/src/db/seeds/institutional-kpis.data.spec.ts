// @akili-spec institutional-performance/institutional-indicators
import { SEED_ENTRIES } from './org-structure.seed';
import {
  SEED_ELEMENTS,
  SEED_OBJECTIVES,
} from './seed-data/strategy-framework.data';
import {
  KPI_SEED_DEADLINE,
  SEED_KPIS,
} from './seed-data/institutional-kpis.data';

/**
 * Recounts the committed KPI seed constants (R-KPI-022 AC.1, execution.md
 * T-12 owner decisions 1-7). Expected values are literals taken from the
 * owner's CSV (sha256 3b956b1a...), not recomputed from the data file.
 *
 * CANNOT PROVE (KZ-017): this file cannot see the CSV, so a wrong constant
 * still passes until compared with the source. That comparison is the
 * generator's own assertions and the spot checks recorded in execution.md.
 */

const row = (code: string) => {
  const found = SEED_KPIS.find((kpi) => kpi.code === code);
  if (!found) throw new Error(`${code} is not seeded`);
  return found;
};

describe('institutional KPI seed data (R-KPI-022)', () => {
  it('holds the 72 KPIs with data and no duplicate code', () => {
    expect(SEED_KPIS).toHaveLength(72);
    expect(new Set(SEED_KPIS.map((k) => k.code)).size).toBe(72);
    for (const k of SEED_KPIS) expect(k.code).toMatch(/^KPI-\d{3}$/);
  });

  it('skips the Id-only rows (KPI-029 is blank, KPI-011 has no statement)', () => {
    expect(SEED_KPIS.find((k) => k.code === 'KPI-029')).toBeUndefined();
    expect(SEED_KPIS.find((k) => k.code === 'KPI-011')).toBeUndefined();
    expect(SEED_KPIS.every((k) => k.statement.trim().length > 0)).toBe(true);
  });

  it('uses only fixed control-list value ids 1-17 or null', () => {
    for (const k of SEED_KPIS) {
      for (const id of [
        k.unitValueId,
        k.directionValueId,
        k.frequencyValueId,
        k.levelValueId,
      ]) {
        if (id !== null) {
          expect(id).toBeGreaterThanOrEqual(1);
          expect(id).toBeLessThanOrEqual(17);
        }
      }
    }
  });

  it('resolves every indicator, objective and org unit against the seeds', () => {
    const elements = new Set(SEED_ELEMENTS.map((e) => e.code));
    const objectives = new Set(SEED_OBJECTIVES.map((o) => o.code));
    const orgs = new Set(SEED_ENTRIES.map((e) => e[0]));
    for (const k of SEED_KPIS) {
      expect(elements.has(k.indicatorCode)).toBe(true);
      if (k.objectiveCode !== null) {
        expect(objectives.has(k.objectiveCode)).toBe(true);
      }
      for (const id of k.orgUnitIds) expect(orgs.has(id)).toBe(true);
    }
  });

  it('applies the framework-wins indicator remaps and no others (decision 2)', () => {
    expect(row('KPI-111').indicatorCode).toBe('4.4.1');
    expect(row('KPI-115').indicatorCode).toBe('4.4.2');
    expect(row('KPI-131').indicatorCode).toBe('4.5.1');
    expect(row('KPI-107').indicatorCode).toBe('4.1.1');
    expect(row('KPI-123').indicatorCode).toBe('4.2.2');
    expect(SEED_KPIS.filter((k) => k.indicatorCode === '4.4.1')).toHaveLength(
      1,
    );
  });

  it('seeds KPI-017 and KPI-018 with the marked units and no target (decision 3)', () => {
    for (const code of ['KPI-017', 'KPI-018']) {
      const k = row(code);
      expect(k.targetValue).toBeNull();
      expect(k.targetMode).toBe('ORGANIZATION');
      expect([...k.orgUnitIds].sort((a, b) => a - b)).toEqual([
        88, 89, 96, 103,
      ]);
      expect(k.jointReporting).toBe(true);
    }
  });

  it('keeps baselines within 100 characters and moves the long text to comments (KPI-015)', () => {
    for (const k of SEED_KPIS) {
      if (k.baseline !== null)
        expect(k.baseline.length).toBeLessThanOrEqual(100);
    }
    const k = row('KPI-015');
    expect(k.baseline).toBeNull();
    expect(k.comments).toContain(
      '[Source sheet] Baseline: Based on 2025 results: Funder - ODA: 28%',
    );
    expect(k.comments?.startsWith('Enrico to discuss with Stephanie')).toBe(
      true,
    );
  });

  it('leaves Bi-annual and Once frequencies empty with the text in comments (decision 4 as amended)', () => {
    for (const code of ['KPI-008', 'KPI-009', 'KPI-010']) {
      expect(row(code).frequencyValueId).toBeNull();
      expect(row(code).comments).toContain(
        '[Source sheet] Measurement Frequency: Bi-annual',
      );
    }
    const once = row('KPI-036');
    expect(once.frequencyValueId).toBeNull();
    expect(once.comments).toContain(
      '[Source sheet] Measurement Frequency: Once',
    );
  });

  it('moves text targets to comments and parses numeric and Yes/No targets (decisions 4, 6)', () => {
    expect(row('KPI-098').targetValue).toBeNull();
    expect(row('KPI-098').comments).toContain(
      '[Source sheet] 2026 Target (Value): The baseline need to be built during 2026',
    );
    expect(row('KPI-014').targetValue).toBe(240000000);
    expect(row('KPI-014').baseline).toBe('180000000');
    expect(row('KPI-044').targetValue).toBe(1);
    expect(row('KPI-085').targetValue).toBe(1);
    expect(row('KPI-075').targetValue).toBe(1.65);
  });

  it('empties KPI-068 NA values and keeps the original text in comments', () => {
    const k = row('KPI-068');
    expect(k.unitValueId).toBeNull();
    expect(k.directionValueId).toBeNull();
    expect(k.frequencyValueId).toBeNull();
    expect(k.baseline).toBeNull();
    expect(k.targetValue).toBeNull();
    expect(k.comments).toContain('[Source sheet] Unit of Measure: NA');
  });

  it('maps PISA to 12 and Regions (all) to 88 and gives KPI-007 and KPI-055 no unit (decisions 5, 6)', () => {
    expect(row('KPI-082').orgUnitIds).toEqual(expect.arrayContaining([2, 12]));
    expect(row('KPI-035').orgUnitIds).toEqual([88]);
    expect(row('KPI-007').orgUnitIds).toEqual([]);
    expect(row('KPI-055').orgUnitIds).toEqual([]);
  });

  it('seeds KPI-035, 036 and 037 with no objective (decision 6)', () => {
    for (const code of ['KPI-035', 'KPI-036', 'KPI-037']) {
      expect(row(code).objectiveCode).toBeNull();
    }
    expect(row('KPI-035').unitValueId).toBe(1);
  });

  it('declares the 2026 default deadline text (R-KPI-017)', () => {
    expect(KPI_SEED_DEADLINE).toBe('end of February 2027 (to be confirmed)');
  });
});
