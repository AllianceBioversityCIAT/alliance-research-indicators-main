import { draftErrors, draftsOf, hasErrors, payloadOf, previewSum, sumLine, warningText } from './shared-contributions.util';

// @akili-spec institutional-performance/kpi-reporting T-19 — R-RPT-020, R-RPT-022. Pure helpers; the rendered behaviour is in the page spec.

const COUNT = { value_type: 'integer', min: 0 };

describe('shared-contributions.util', () => {
  it('draftsOf keeps the order and the units of each stored entry, and copies them', () => {
    const stored = [
      { value: 2, description: 'B', orgUnitIds: [3, 1] },
      { value: 1, description: 'A', orgUnitIds: [2] }
    ];
    const drafts = draftsOf(stored);
    expect(drafts).toEqual([
      { value: '2', description: 'B', orgUnitIds: [3, 1] },
      { value: '1', description: 'A', orgUnitIds: [2] }
    ]);
    drafts[0].orgUnitIds.push(9);
    expect(stored[0].orgUnitIds).toEqual([3, 1]);
  });

  it('draftErrors asks for a unit, a value and a description, one result per entry', () => {
    const errors = draftErrors(
      [
        { value: '', description: '', orgUnitIds: [] },
        { value: '2', description: 'ok', orgUnitIds: [4] }
      ],
      COUNT
    );
    expect(errors).toEqual([{ units: 'Pick at least one unit', value: 'Enter the value shared', description: 'Describe what was shared' }, {}]);
    expect(hasErrors(errors)).toBe(true);
    expect(hasErrors([{}, {}])).toBe(false);
  });

  it('draftErrors applies the unit-of-measure rules to the value (a count has no decimals)', () => {
    expect(draftErrors([{ value: '1.5', description: 'x', orgUnitIds: [1] }], COUNT)).toEqual([{ value: 'Must be a whole number' }]);
    expect(draftErrors([{ value: 'abc', description: 'x', orgUnitIds: [1] }], COUNT)).toEqual([{ value: 'Enter a number' }]);
  });

  it('payloadOf parses the value and trims the description', () => {
    expect(payloadOf([{ value: '4', description: '  Joint  ', orgUnitIds: [20] }])).toEqual([{ value: 4, description: 'Joint', orgUnitIds: [20] }]);
  });

  it('previewSum adds what parses and ignores the rest, without float drift', () => {
    expect(
      previewSum([
        { value: '0.1', description: '', orgUnitIds: [] },
        { value: '0.2', description: '', orgUnitIds: [] },
        { value: 'x', description: '', orgUnitIds: [] }
      ])
    ).toBe(0.3);
    expect(previewSum([])).toBe(0);
  });

  it('sumLine and warningText read as the requirements say', () => {
    expect(sumLine(1)).toBe('Sum of your 1 shared contribution');
    expect(sumLine(2)).toBe('Sum of your 2 shared contributions');
    expect(warningText({ unitId: 1, unitName: 'SPEC', value: 4 }, 'Africa', null)).toBe(
      'SPEC already reported a shared contribution with Africa (4). If it is the same result, do not add it again.'
    );
  });
});
