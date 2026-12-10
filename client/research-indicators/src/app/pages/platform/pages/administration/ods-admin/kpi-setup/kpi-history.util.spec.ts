import { KpiChangeEntry } from '@shared/interfaces/institutional-kpis.interface';
import { toHistoryView } from './kpi-history.util';

// @akili-spec institutional-performance/institutional-indicators — R-KPI-014 (readable before/after lists, QA rework).
const entry = (over: Partial<KpiChangeEntry> = {}): KpiChangeEntry => ({
  id: 1,
  kpiId: 501,
  code: 'KPI-001',
  action: 'create',
  by: 'Ana',
  at: '2026-05-02T08:00:00.000Z',
  changes: {},
  ...over
});

describe('toHistoryView (R-KPI-014)', () => {
  it('titles the publish and unpublish actions (kpi-reporting T-01)', () => {
    expect(toHistoryView(entry({ action: 'publish' })).title).toBe('Published');
    expect(toHistoryView(entry({ action: 'unpublish' })).title).toBe('Back to draft');
  });

  it('shows the server display text instead of the stored ids', () => {
    const view = toHistoryView(
      entry({
        changes: { unitValueId: { old: null, new: 1 }, units: { old: null, new: [2, 17] } },
        display: { unitValueId: { old: null, new: 'Count' }, units: { old: null, new: 'OPD · Office for Program Delivery (OPD), DT · Digital' } }
      })
    );

    expect(view.lines).toEqual([
      { label: 'Unit of measure', text: 'Count' },
      { label: 'Contributing units', text: 'OPD · Office for Program Delivery (OPD), DT · Digital' }
    ]);
  });

  it('falls back to the stored value when there is no display text (an older payload)', () => {
    const view = toHistoryView(entry({ changes: { unitValueId: { old: null, new: 1 }, units: { old: null, new: [2, 17] } } }));

    expect(view.lines.map(l => l.text)).toEqual(['1', '2, 17']);
  });

  it('writes before and after with display text on an update, and "empty" for a null side', () => {
    const view = toHistoryView(
      entry({
        action: 'update',
        changes: { levelValueId: { old: null, new: 16 }, directionValueId: { old: 8, new: 9 } },
        display: { levelValueId: { old: null, new: 'Strategic' }, directionValueId: { old: 'Increase', new: 'Decrease' } }
      })
    );

    expect(view.lines).toEqual([
      { label: 'Direction', text: 'Increase → Decrease' },
      { label: 'KPI level', text: 'empty → Strategic' }
    ]);
  });

  it('reads a delete snapshot from the old side', () => {
    const view = toHistoryView(
      entry({
        action: 'delete',
        changes: { frequencyValueId: { old: 14, new: null } },
        display: { frequencyValueId: { old: 'Annual', new: null } }
      })
    );

    expect(view.lines).toEqual([{ label: 'Frequency', text: 'Annual' }]);
  });

  it('hides rowVersion, and code when it is the entry badge, but keeps a code that differs', () => {
    const hidden = toHistoryView(
      entry({ changes: { rowVersion: { old: 1, new: 2 }, code: { old: null, new: 'KPI-001' }, statement: { old: null, new: 'S' } } })
    );
    const shown = toHistoryView(entry({ changes: { code: { old: null, new: 'KPI-009' } } }));

    expect(hidden.lines.map(l => l.label)).toEqual(['Statement']);
    expect(shown.lines).toEqual([{ label: 'KPI Id', text: 'KPI-009' }]);
  });

  it('orders the lines as the editor orders its fields, keeping unknown keys last and never dropping one', () => {
    const keys = [
      'zebraNote',
      'comments',
      'units',
      'levelValueId',
      'owners',
      'targetMode',
      'evidence',
      'dataSource',
      'directionValueId',
      'frequencyValueId',
      'targetValue',
      'baseline',
      'unitValueId',
      'calculationMethod',
      'statement',
      'objectiveId',
      'indicatorElementId',
      'alphaNote'
    ];
    const changes = Object.fromEntries(keys.map(k => [k, { old: null, new: 'x' }]));

    const labels = toHistoryView(entry({ changes })).lines.map(l => l.label);

    expect(labels).toEqual([
      'Indicator',
      'Objective',
      'Statement',
      'Calculation method',
      'Unit of measure',
      'Baseline',
      'Target',
      'Frequency',
      'Direction',
      'Data source',
      'Evidence',
      'Target mode',
      'KPI owners',
      'KPI level',
      'Contributing units',
      'Comments',
      'Zebra note',
      'Alpha note'
    ]);
  });
});
