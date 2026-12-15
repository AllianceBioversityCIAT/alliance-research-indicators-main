// @akili-spec institutional-performance/kpi-reporting
import {
  ReportRules,
  ReportRuleCode,
  ReportSnapshot,
  SubmitMissingKey,
  sumOfEntries,
} from './report-rules';

/**
 * Value bounds per unit of measure (R-RPT-006) and the missing-items list
 * (R-RPT-007). Metadata mirrors the seeded unit-of-measure values (child 4
 * R-KPI-004); expected results are literals from the requirement text.
 */

type Meta = ReportSnapshot['unitMetadata'];

const OWN = 41;

const PERCENT: Meta = { value_type: 'percent', min: 0, max: 100, decimals: 1 };
const COUNT: Meta = { value_type: 'integer', min: 0, max: null, decimals: 0 };
const USD: Meta = { value_type: 'decimal', min: 0, max: null, decimals: 2 };
const YESNO: Meta = {
  value_type: 'boolean',
  min: null,
  max: null,
  decimals: 0,
};

const snap = (
  unitMetadata: Meta,
  isStar = false,
  label = 'unit',
  code = 'UOM-X',
): ReportSnapshot => ({
  unitMetadata,
  isStar,
  jointReporting: false,
  ownUnitId: OWN,
  structureUnitIds: [],
  unitLabel: label,
  unitCode: code,
});

interface VRow {
  id: string;
  meta: Meta;
  value: number | null | undefined;
  expected: ReportRuleCode | null;
}

const VALIDATION: VRow[] = [
  { id: 'percent 0 accepted', meta: PERCENT, value: 0, expected: null },
  { id: 'percent 100 accepted', meta: PERCENT, value: 100, expected: null },
  {
    id: 'percent 101 refused (AC.1)',
    meta: PERCENT,
    value: 101,
    expected: 'above_max',
  },
  {
    id: 'percent -0.1 refused',
    meta: PERCENT,
    value: -0.1,
    expected: 'below_min',
  },
  {
    id: 'percent 55.5 accepted (1 decimal)',
    meta: PERCENT,
    value: 55.5,
    expected: null,
  },
  {
    id: 'percent 55.55 refused (2 decimals)',
    meta: PERCENT,
    value: 55.55,
    expected: 'too_many_decimals',
  },
  { id: 'count 7 accepted', meta: COUNT, value: 7, expected: null },
  {
    id: 'count 7.5 refused: no decimals (AC.1)',
    meta: COUNT,
    value: 7.5,
    expected: 'too_many_decimals',
  },
  { id: 'count -1 refused', meta: COUNT, value: -1, expected: 'below_min' },
  {
    id: 'count with no max accepts 1e9',
    meta: COUNT,
    value: 1e9,
    expected: null,
  },
  { id: 'usd 10.25 accepted', meta: USD, value: 10.25, expected: null },
  {
    id: 'usd 10.255 refused',
    meta: USD,
    value: 10.255,
    expected: 'too_many_decimals',
  },
  { id: 'yes/no 1 accepted', meta: YESNO, value: 1, expected: null },
  { id: 'yes/no 0 accepted', meta: YESNO, value: 0, expected: null },
  {
    id: 'yes/no 2 refused (AC.1)',
    meta: YESNO,
    value: 2,
    expected: 'not_yes_no',
  },
  { id: 'yes/no 0.5 refused', meta: YESNO, value: 0.5, expected: 'not_yes_no' },
  { id: 'yes/no -1 refused', meta: YESNO, value: -1, expected: 'not_yes_no' },
  {
    id: 'non-finite refused',
    meta: COUNT,
    value: Number.NaN,
    expected: 'not_a_number',
  },
  {
    id: 'null accepted (a draft may be empty)',
    meta: PERCENT,
    value: null,
    expected: null,
  },
  { id: 'undefined accepted', meta: PERCENT, value: undefined, expected: null },
  {
    id: 'decimal without declared decimals allows 4',
    meta: { value_type: 'decimal', min: null, max: null, decimals: null },
    value: 1.2345,
    expected: null,
  },
  {
    id: 'decimal without declared decimals refuses 5',
    meta: { value_type: 'decimal', min: null, max: null, decimals: null },
    value: 1.23456,
    expected: 'too_many_decimals',
  },
];

const renamedPass = (s: ReportSnapshot): ReportSnapshot => ({
  ...s,
  unitLabel: 'Renamed unit',
  unitCode: 'ZZ-901',
});
const passes: [string, (s: ReportSnapshot) => ReportSnapshot][] = [
  ['original labels', (s) => s],
  ['renamed labels and changed codes', renamedPass],
];

describe('ReportRules (R-RPT-006, R-RPT-007)', () => {
  const rules = new ReportRules();

  describe.each(passes)('validate (%s)', (_n, tweak) => {
    it.each(VALIDATION)('$id', ({ meta, value, expected }) => {
      const errors = rules.validate(
        tweak(snap(meta, false, 'Count', 'UOM-2')),
        {
          value,
        },
      );
      expect(
        errors.map((e) => ({ field: e.field, rule: e.rule })),
      ).toStrictEqual(
        expected === null ? [] : [{ field: 'value', rule: expected }],
      );
    });
  });

  describe.each(passes)('missingForSubmit (%s)', (_n, tweak) => {
    const s = tweak(snap(PERCENT));
    const full = { value: 10, description: 'text', evidenceCount: 1 };
    const missing = (
      input: Partial<typeof full> & { value?: number | null },
      evidenceRequired: boolean,
      snapshot = s,
    ): SubmitMissingKey[] =>
      rules.missingForSubmit(
        snapshot,
        { ...full, ...input },
        { evidenceRequired },
      );

    it('nothing missing when complete', () => {
      expect(missing({}, true)).toStrictEqual([]);
    });
    it('value alone', () => {
      expect(missing({ value: null }, true)).toStrictEqual(['value']);
    });
    it('description alone', () => {
      expect(missing({ description: '' }, true)).toStrictEqual(['description']);
    });
    it('whitespace-only description is missing', () => {
      expect(missing({ description: '  \n ' }, false)).toStrictEqual([
        'description',
      ]);
    });
    it('evidence alone, when required (I3)', () => {
      expect(missing({ evidenceCount: 0 }, true)).toStrictEqual(['evidence']);
    });
    it('evidence is not checked before I3 (evidenceRequired=false)', () => {
      expect(missing({ evidenceCount: 0 }, false)).toStrictEqual([]);
    });
    it('a value of 0 is a value', () => {
      expect(missing({ value: 0 }, true)).toStrictEqual([]);
    });
    it('combined, in the fixed order value, description, evidence', () => {
      expect(
        missing({ value: null, description: null, evidenceCount: 0 }, true),
      ).toStrictEqual(['value', 'description', 'evidence']);
    });
    it('value + evidence without description keeps the order', () => {
      expect(missing({ value: null, evidenceCount: 0 }, true)).toStrictEqual([
        'value',
        'evidence',
      ]);
    });
    it('Draft BOF case: value without description, evidence not required', () => {
      expect(
        missing({ description: null, evidenceCount: 0 }, false),
      ).toStrictEqual(['description']);
    });
    it('STAR KPI needs neither value nor evidence, only the description', () => {
      const star = tweak(snap(PERCENT, true));
      expect(
        missing(
          { value: null, description: null, evidenceCount: 0 },
          true,
          star,
        ),
      ).toStrictEqual(['description']);
    });
  });
});

/**
 * Shared contribution entries (R-RPT-020, design 5.1 step 4, A-7, B-7). Expected
 * rules are literals from the requirement text; the fixtures use values 1 and 3
 * so a count-instead-of-sum bug cannot hide (task disqualifier).
 */
describe('ReportRules shared contributions (R-RPT-020)', () => {
  const rules = new ReportRules();
  const DMOS = 51;
  const DT = 52;
  const ADG = 53;

  const joint = (
    meta: Meta,
    tweak: (s: ReportSnapshot) => ReportSnapshot,
    over: Partial<ReportSnapshot> = {},
  ): ReportSnapshot =>
    tweak({
      ...snap(meta),
      jointReporting: true,
      structureUnitIds: [OWN, DMOS, DT, ADG],
      ...over,
    });
  const entry = (
    value: number | null,
    orgUnitIds: number[],
    description: string | null = 'shared work',
  ) => ({ value, description, orgUnitIds });
  const rulesOf = (
    errors: ReturnType<ReportRules['validate']>,
  ): Array<[string, string, number | undefined]> =>
    errors.map((e) => [e.field, e.rule, e.index]);

  describe.each(passes)('validate with entries (%s)', (_n, tweak) => {
    it('accepts the two-entry scenario (DMOS + DT value 1, ADG value 1)', () => {
      const s = joint(COUNT, tweak);
      expect(
        rules.validate(s, {
          sharedContributions: [entry(1, [DMOS, DT]), entry(1, [ADG])],
        }),
      ).toStrictEqual([]);
    });

    it('refuses the own unit with its entry index (scenario BUT: PISA cannot be picked)', () => {
      const s = joint(COUNT, tweak);
      expect(
        rulesOf(
          rules.validate(s, {
            sharedContributions: [entry(1, [DMOS]), entry(1, [DT, OWN])],
          }),
        ),
      ).toStrictEqual([['sharedContributions', 'own_unit', 1]]);
    });

    it('refuses an entry with no unit', () => {
      const s = joint(COUNT, tweak);
      expect(
        rulesOf(rules.validate(s, { sharedContributions: [entry(1, [])] })),
      ).toStrictEqual([['sharedContributions', 'unit_required', 0]]);
    });

    it('refuses a unit that is not in the reporting year structure (B-7)', () => {
      const s = joint(COUNT, tweak);
      expect(
        rulesOf(
          rules.validate(s, { sharedContributions: [entry(1, [DMOS, 999])] }),
        ),
      ).toStrictEqual([['sharedContributions', 'unit_not_in_structure', 0]]);
    });

    it('refuses the same unit twice in one entry', () => {
      const s = joint(COUNT, tweak);
      expect(
        rulesOf(
          rules.validate(s, {
            sharedContributions: [entry(1, [DMOS, DMOS])],
          }),
        ),
      ).toStrictEqual([['sharedContributions', 'duplicate_unit', 0]]);
    });

    it.each([[''], ['   '], [null]])(
      'refuses a blank description (%j)',
      (description) => {
        const s = joint(COUNT, tweak);
        expect(
          rulesOf(
            rules.validate(s, {
              sharedContributions: [entry(1, [DMOS], description)],
            }),
          ),
        ).toStrictEqual([['sharedContributions', 'description_required', 0]]);
      },
    );

    it('refuses an entry without a value', () => {
      const s = joint(COUNT, tweak);
      expect(
        rulesOf(
          rules.validate(s, { sharedContributions: [entry(null, [DMOS])] }),
        ),
      ).toStrictEqual([['sharedContributions', 'entry_value_required', 0]]);
    });

    it('applies the unit-of-measure rules to each entry value (Count: no decimals)', () => {
      const s = joint(COUNT, tweak);
      expect(
        rulesOf(
          rules.validate(s, {
            sharedContributions: [entry(1, [DMOS]), entry(1.5, [DT])],
          }),
        ),
      ).toStrictEqual([['sharedContributions', 'too_many_decimals', 1]]);
    });

    it('refuses a typed value while entries exist (R-RPT-020)', () => {
      const s = joint(COUNT, tweak);
      expect(
        rulesOf(
          rules.validate(s, {
            value: 5,
            sharedContributions: [entry(1, [DMOS])],
          }),
        ),
      ).toStrictEqual([['value', 'value_with_entries', undefined]]);
    });

    it('treats a null value with entries as not typed', () => {
      const s = joint(COUNT, tweak);
      expect(
        rules.validate(s, {
          value: null,
          sharedContributions: [entry(1, [DMOS])],
        }),
      ).toStrictEqual([]);
    });

    it('refuses entries on a KPI without joint reporting, and reports only that (B-7)', () => {
      const s = joint(COUNT, tweak, { jointReporting: false });
      expect(
        rulesOf(
          rules.validate(s, {
            value: 5,
            sharedContributions: [entry(1, [OWN])],
          }),
        ),
      ).toStrictEqual([
        ['sharedContributions', 'entries_not_joint', undefined],
      ]);
    });

    it('validates the SUM against the unit rules: 60 + 60 on a 0-100 percentage (A-7)', () => {
      const s = joint(PERCENT, tweak);
      const errors = rules.validate(s, {
        sharedContributions: [entry(60, [DMOS]), entry(60, [DT])],
      });
      expect(rulesOf(errors)).toStrictEqual([
        ['value', 'above_max', undefined],
      ]);
      expect(errors[0].ofSum).toBe(true);
    });

    it('accepts entries whose sum is exactly the maximum: 60 + 40', () => {
      const s = joint(PERCENT, tweak);
      expect(
        rules.validate(s, {
          sharedContributions: [entry(60, [DMOS]), entry(40, [DT])],
        }),
      ).toStrictEqual([]);
    });

    it('refuses a Yes/No sum of 2 (1 + 1): the sum is not Yes or No', () => {
      const s = joint(YESNO, tweak);
      expect(
        rulesOf(
          rules.validate(s, {
            sharedContributions: [entry(1, [DMOS]), entry(1, [DT])],
          }),
        ),
      ).toStrictEqual([['value', 'not_yes_no', undefined]]);
    });

    it('refuses a sum that does not fit the storage column', () => {
      const s = joint(USD, tweak);
      expect(
        rulesOf(
          rules.validate(s, {
            sharedContributions: [
              entry(99999999999999, [DMOS]),
              entry(99999999999999, [DT]),
            ],
          }),
        ),
      ).toStrictEqual([['value', 'out_of_range', undefined]]);
    });

    it('returns every failing entry, not only the first', () => {
      const s = joint(COUNT, tweak);
      expect(
        rulesOf(
          rules.validate(s, {
            sharedContributions: [entry(1, []), entry(1, [OWN], '')],
          }),
        ),
      ).toStrictEqual([
        ['sharedContributions', 'unit_required', 0],
        ['sharedContributions', 'own_unit', 1],
        ['sharedContributions', 'description_required', 1],
      ]);
    });

    it('an empty list is no entries: the typed value is validated as before', () => {
      const s = joint(PERCENT, tweak);
      expect(
        rulesOf(rules.validate(s, { value: 101, sharedContributions: [] })),
      ).toStrictEqual([['value', 'above_max', undefined]]);
      expect(
        rules.validate(s, { value: 5, sharedContributions: [] }),
      ).toStrictEqual([]);
    });
  });

  describe('sumOfEntries', () => {
    it('adds the values (1 and 3 give 4, never the count 2)', () => {
      expect(sumOfEntries([entry(1, [DMOS]), entry(3, [DT])])).toBe(4);
    });
    it('adds in decimal, not binary floating point (0.1 + 0.2 = 0.3)', () => {
      expect(sumOfEntries([entry(0.1, [DMOS]), entry(0.2, [DT])])).toBe(0.3);
    });
  });

  describe('reciprocalWarnings (R-RPT-022, design 5.6)', () => {
    const OWN = [DMOS, DT]; // the unit and one sub-unit
    const DMOS2 = 54;
    const cand = (
      reportUnitId: number,
      entryId: number,
      value: number,
      orgUnitIds: number[],
    ) => ({
      reportUnitId,
      entryId,
      value,
      orgUnitIds,
    });

    it("warns once per entry of a named unit that names the unit or a sub-unit, with that entry's value", () => {
      expect(
        rules.reciprocalWarnings({
          ownUnitIds: OWN,
          entries: [entry(1, [ADG])],
          candidates: [
            cand(ADG, 1, 4, [DT]), // names a sub-unit
            cand(ADG, 2, 6, [DMOS, 999]), // names the unit
            cand(ADG, 3, 8, [999]), // names neither
          ],
        }),
      ).toStrictEqual([
        { unitId: ADG, value: 4 },
        { unitId: ADG, value: 6 },
      ]);
    });

    it('ignores units the saved entries do not name, and orders by the first entry naming each unit', () => {
      expect(
        rules.reciprocalWarnings({
          ownUnitIds: OWN,
          entries: [entry(1, [ADG]), entry(2, [DMOS2])],
          candidates: [
            cand(DMOS2, 1, 2, [DMOS]),
            cand(ADG, 2, 3, [DMOS]),
            cand(777, 3, 5, [DMOS]),
          ],
        }),
      ).toStrictEqual([
        { unitId: ADG, value: 3 },
        { unitId: DMOS2, value: 2 },
      ]);
    });

    it('gives nothing without candidates or without entries, and never alters any value', () => {
      expect(
        rules.reciprocalWarnings({
          ownUnitIds: OWN,
          entries: [entry(1, [ADG])],
          candidates: [],
        }),
      ).toStrictEqual([]);
      expect(
        rules.reciprocalWarnings({
          ownUnitIds: OWN,
          entries: [],
          candidates: [cand(ADG, 1, 4, [DMOS])],
        }),
      ).toStrictEqual([]);
    });
  });
});

describe('ReportRules evidence (R-RPT-023, R-RPT-007 I3)', () => {
  const rules = new ReportRules();

  it.each([
    ['https://example.org/a', true],
    ['http://example.org', true],
    ['ftp://example.org/a', false],
    ['javascript:alert(1)', false],
    ['data:text/html,x', false],
    ['example.org', false],
    ['https://', false],
    ['https://a b.org', false],
    ['', false],
  ])('validateEvidence url %s -> ok=%s', (url, ok) => {
    const errors = rules.validateEvidence([{ url }], 1);
    expect(errors.map((e) => e.rule)).toEqual(ok ? [] : ['link_url_invalid']);
  });

  it('refuses a URL over 2048 characters and a label over 255, by link index', () => {
    expect(
      rules.validateEvidence(
        [
          { url: 'https://example.org' },
          { url: `https://e.org/${'a'.repeat(2048)}`, label: 'x'.repeat(256) },
        ],
        2,
      ),
    ).toEqual([
      { field: 'links', rule: 'link_url_too_long', index: 1 },
      { field: 'links', rule: 'link_label_too_long', index: 1 },
    ]);
  });

  it('allows ten items and refuses the eleventh', () => {
    expect(rules.validateEvidence([], 10)).toEqual([]);
    expect(rules.validateEvidence([], 11)).toEqual([
      { field: 'links', rule: 'too_many_links' },
    ]);
  });

  it('missingForSubmit lists evidence when required and none, and not when STAR or required=false', () => {
    const input = { value: 1, description: 'd', evidenceCount: 0 };
    expect(
      rules.missingForSubmit(snap(COUNT), input, { evidenceRequired: true }),
    ).toEqual(['evidence']);
    expect(
      rules.missingForSubmit(
        snap(COUNT),
        { ...input, evidenceCount: 1 },
        { evidenceRequired: true },
      ),
    ).toEqual([]);
    expect(
      rules.missingForSubmit(snap(COUNT), input, { evidenceRequired: false }),
    ).toEqual([]);
  });
});
