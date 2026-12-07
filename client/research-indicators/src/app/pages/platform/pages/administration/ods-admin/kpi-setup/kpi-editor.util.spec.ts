import { FrameworkObjective } from '@shared/interfaces/strategy-framework.interface';
import { buildObjectiveOptions, preselectObjective } from './kpi-editor.util';

// @akili-spec institutional-performance/institutional-indicators T-16 — R-KPI-007 (amended 2026-12-07): only linked objectives.

const objective = (id: number, code: string, linkedTo: number[]): FrameworkObjective => ({
  id,
  portfolioId: 2,
  year: 2026,
  code,
  statement: `Statement ${code}`,
  elements: linkedTo.map(element => ({ id: element, code: `E${element}`, name: `Element ${element}` })),
  deletable: true,
  blockers: []
});

const OBJECTIVES = [objective(1, 'IOB1', [10]), objective(2, 'IOB2', [10, 20]), objective(3, 'IOB3', [20]), objective(4, 'IOB4', [])];

describe('buildObjectiveOptions (R-KPI-007)', () => {
  it('returns only the objectives linked to the indicator', () => {
    expect(buildObjectiveOptions(OBJECTIVES, 10, 'E10').map(o => o.id)).toEqual([1, 2]);
  });

  it('returns nothing when no indicator is selected', () => {
    expect(buildObjectiveOptions(OBJECTIVES, null, null, 1)).toEqual([]);
  });

  it('returns nothing when the indicator has no linked objectives', () => {
    expect(buildObjectiveOptions(OBJECTIVES, 99, 'E99')).toEqual([]);
  });

  it('keeps the current objective as a suffixed extra option when it is not linked', () => {
    const options = buildObjectiveOptions(OBJECTIVES, 10, 'E10', 3);
    expect(options.map(o => o.label)).toEqual(['IOB1 Statement IOB1', 'IOB2 Statement IOB2', 'IOB3 Statement IOB3 (not linked to E10)']);
    expect(options[2].linked).toBe(false);
  });

  it('does not duplicate a current objective that is linked', () => {
    expect(buildObjectiveOptions(OBJECTIVES, 10, 'E10', 2).map(o => o.id)).toEqual([1, 2]);
  });

  it('ignores a current objective that is not in the year list', () => {
    expect(buildObjectiveOptions(OBJECTIVES, 10, 'E10', 77).map(o => o.id)).toEqual([1, 2]);
  });
});

describe('preselectObjective (R-KPI-007)', () => {
  it('preselects exactly one linked option', () => {
    expect(preselectObjective(buildObjectiveOptions(OBJECTIVES, 20, 'E20').slice(0, 1))).toBe(2);
    expect(preselectObjective(buildObjectiveOptions(OBJECTIVES, 10, 'E10'))).toBeNull();
  });

  it('ignores the not-linked extra option', () => {
    expect(preselectObjective(buildObjectiveOptions([OBJECTIVES[0], OBJECTIVES[3]], 10, 'E10', 4))).toBe(1);
  });
});
