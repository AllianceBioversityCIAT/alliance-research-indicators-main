// @akili-spec institutional-performance/institutional-indicators
import { diffFields, EMPTY_KPI_FIELDS, snapshotChanges } from './kpi-diff.util';
import { KpiFields } from './kpi-fields.types';

const base = (over: Partial<KpiFields> = {}): KpiFields => ({
  ...EMPTY_KPI_FIELDS,
  indicatorElementId: 31,
  statement: 'S',
  ...over,
});

describe('diffFields (R-KPI-014, D-KPI-7)', () => {
  it('reports nothing for identical fields', () => {
    const d = diffFields(base(), base());
    expect(d.changes).toEqual({});
    expect(d.scalars).toEqual([]);
    expect([d.owners, d.custodians, d.units]).toEqual([false, false, false]);
  });

  it('reports each changed scalar once with old and new', () => {
    const d = diffFields(
      base(),
      base({ statement: 'T', targetValue: 3, presentToSmt: false }),
    );
    expect(d.changes).toEqual({
      statement: { old: 'S', new: 'T' },
      targetValue: { old: null, new: 3 },
      presentToSmt: { old: null, new: false },
    });
  });

  it('treats a null to false change of SMT as a change (unset is not No)', () => {
    expect(
      diffFields(base({ presentToSmt: null }), base({ presentToSmt: false }))
        .scalars,
    ).toEqual(['presentToSmt']);
  });

  it('one field per collection, order matters', () => {
    const d = diffFields(
      base({
        owners: ['A', 'B'],
        units: [
          { orgUnitId: 1, unitTarget: null },
          { orgUnitId: 2, unitTarget: null },
        ],
      }),
      base({
        owners: ['B', 'A'],
        units: [
          { orgUnitId: 2, unitTarget: null },
          { orgUnitId: 1, unitTarget: null },
        ],
      }),
    );
    expect(d.owners).toBe(true);
    expect(d.units).toBe(true);
    expect(d.changes.owners).toEqual({ old: ['A', 'B'], new: ['B', 'A'] });
    expect(d.changes.units).toEqual({ old: [1, 2], new: [2, 1] });
    expect(d.changes.unitTargets).toBeUndefined();
  });

  it('a unit target change is its own field and flags the unit rows', () => {
    const d = diffFields(
      base({ units: [{ orgUnitId: 1, unitTarget: 2 }] }),
      base({ units: [{ orgUnitId: 1, unitTarget: 5 }] }),
    );
    expect(d.changes).toEqual({
      unitTargets: {
        old: [{ orgUnitId: 1, unitTarget: 2 }],
        new: [{ orgUnitId: 1, unitTarget: 5 }],
      },
    });
    expect(d.units).toBe(true);
  });
});

describe('snapshotChanges (R-KPI-013, design 3.1)', () => {
  it('lists every field as {old, new: null}, the empty ones included, and the collections', () => {
    const changes = snapshotChanges(
      base({
        targetValue: 7,
        owners: ['A1'],
        units: [
          { orgUnitId: 1, unitTarget: 4 },
          { orgUnitId: 2, unitTarget: null },
        ],
      }),
    );
    expect(Object.keys(changes)).toHaveLength(20);
    expect(changes.statement).toEqual({ old: 'S', new: null });
    expect(changes.baseline).toEqual({ old: null, new: null });
    expect(changes.jointReporting).toEqual({ old: false, new: null });
    expect(changes.targetValue).toEqual({ old: 7, new: null });
    expect(changes.owners).toEqual({ old: ['A1'], new: null });
    expect(changes.custodians).toEqual({ old: [], new: null });
    expect(changes.units).toEqual({ old: [1, 2], new: null });
    expect(changes.unitTargets).toEqual({
      old: [{ orgUnitId: 1, unitTarget: 4 }],
      new: null,
    });
  });
});
