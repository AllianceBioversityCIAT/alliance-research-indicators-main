import { UNIT_TREE } from '../../../../../../testing/kpi-units.fixtures';
import {
  applyTreeSelection,
  buildUnitTree,
  descendantCountText,
  descendantStats,
  setExpanded,
  suggestUnits,
  unitOptionLabel,
  unitTypeOf,
  unitView,
  withoutUnits
} from './kpi-unit.util';

// @akili-spec institutional-performance/institutional-indicators T-17 — R-KPI-012.

describe('kpi-unit.util', () => {
  describe('withoutUnits (T-19)', () => {
    it('drops the excluded unit and moves its children to the nearest unit that stays', () => {
      const result = withoutUnits(UNIT_TREE, new Set([20]));
      expect(result.map(unit => unit.id)).toEqual([10, 21, 30, 31, 11]);
      expect(result.find(unit => unit.id === 30)?.parentId).toBe(10);
    });

    it('skips a whole excluded chain, and leaves everything alone when nothing is excluded', () => {
      const chain = withoutUnits(UNIT_TREE, new Set([10, 20]));
      expect(chain.find(unit => unit.id === 30)?.parentId).toBeNull();
      expect(chain.find(unit => unit.id === 21)?.parentId).toBeNull();
      expect(withoutUnits(UNIT_TREE, new Set())).toEqual(UNIT_TREE);
    });
  });

  describe('unitOptionLabel', () => {
    it('puts the acronym before the name, and falls back to the name', () => {
      expect(unitOptionLabel(UNIT_TREE[0])).toBe('ALL · Alliance');
      expect(unitOptionLabel(UNIT_TREE[1])).toBe('Africa');
    });
  });

  describe('suggestUnits', () => {
    it('matches the name, the acronym and the code, ignoring case', () => {
      expect(suggestUnits(UNIT_TREE, 'kenya', new Set()).map(s => s.id)).toEqual([30]);
      expect(suggestUnits(UNIT_TREE, 'ALL', new Set()).map(s => s.id)).toEqual([10]);
      expect(suggestUnits(UNIT_TREE, 'eth', new Set()).map(s => s.id)).toEqual([31]);
    });

    it('leaves out the units already picked, offers nothing for an empty query and sorts by label', () => {
      expect(suggestUnits(UNIT_TREE, 'office', new Set([30])).map(s => s.id)).toEqual([31, 11]);
      expect(suggestUnits(UNIT_TREE, '  ', new Set())).toEqual([]);
      expect(suggestUnits(UNIT_TREE, 'a', new Set()).map(s => s.label)).toEqual([
        'Africa',
        'ALL · Alliance',
        'Americas',
        'Ethiopia office',
        'Kenya office',
        'Legal Office'
      ]);
    });

    it('caps the list at 20', () => {
      const many = Array.from({ length: 30 }, (_, i) => ({ ...UNIT_TREE[1], id: 100 + i, name: `Unit ${i}` }));
      expect(suggestUnits(many, 'unit', new Set())).toHaveLength(20);
    });
  });

  describe('buildUnitTree', () => {
    it('nests three levels by parent and keeps every unit', () => {
      const tree = buildUnitTree(UNIT_TREE, []);
      expect(tree.roots.map(n => n.key)).toEqual(['10', '11']);
      const africa = tree.byKey.get('20')!;
      expect(africa.parent?.key).toBe('10');
      expect(africa.children?.map(n => n.key)).toEqual(['30', '31']);
      expect(tree.byKey.get('30')!.parent?.key).toBe('20');
      expect([...tree.ids].sort()).toEqual([10, 11, 20, 21, 30, 31]);
    });

    it('makes a unit with an unknown parent a root, so nothing is lost', () => {
      const tree = buildUnitTree([{ ...UNIT_TREE[3], parentId: 999 }], []);
      expect(tree.roots.map(n => n.key)).toEqual(['30']);
    });

    it('expands the roots and the ancestors of a picked unit, and nothing else', () => {
      const tree = buildUnitTree(UNIT_TREE, [30]);
      expect(tree.byKey.get('10')!.expanded).toBe(true);
      expect(tree.byKey.get('20')!.expanded).toBe(true);
      expect(tree.byKey.get('21')!.expanded).toBe(false);
      const plain = buildUnitTree(UNIT_TREE, []);
      expect(plain.byKey.get('20')!.expanded).toBe(false);
    });

    it('expands and collapses every branch', () => {
      const tree = buildUnitTree(UNIT_TREE, []);
      setExpanded(tree.roots, true);
      expect(tree.byKey.get('20')!.expanded).toBe(true);
      setExpanded(tree.roots, false);
      expect(tree.byKey.get('10')!.expanded).toBe(false);
      expect(tree.byKey.get('20')!.expanded).toBe(false);
    });
  });

  describe('applyTreeSelection', () => {
    const treeIds = new Set([10, 11, 20, 21, 30, 31]);

    it('adds a pick last and keeps the others in order', () => {
      expect(applyTreeSelection([30], treeIds, [30, 20])).toEqual([30, 20]);
    });

    it('drops a tree unit that is no longer selected', () => {
      expect(applyTreeSelection([30, 20], treeIds, [20])).toEqual([20]);
    });

    it('keeps a stored unit the tree does not hold, whatever the tree reports', () => {
      expect(applyTreeSelection([999, 30], treeIds, [])).toEqual([999]);
      expect(applyTreeSelection([999], treeIds, [20])).toEqual([999, 20]);
    });
  });

  describe('unitView (visual rework A4)', () => {
    const byId = new Map(UNIT_TREE.map(unit => [unit.id, unit]));
    const withLevel = (id: number, level: string) => ({ ...UNIT_TREE.find(unit => unit.id === id)!, level });

    it('bold = acronym else name; second line = type and the full name when it has an acronym', () => {
      expect(unitView(UNIT_TREE[0], byId)).toEqual({ title: 'ALL', sub: 'Alliance · Alliance', type: 'unit' });
      expect(unitView(UNIT_TREE[1], byId).title).toBe('Africa');
    });

    it('names the parent unless the parent is a Division', () => {
      const parentOffice = { ...UNIT_TREE[0], level: 'Office', acronym: 'HQ' };
      const child = { ...UNIT_TREE[1], level: 'Unit', parentId: 10 };
      expect(unitView(child, new Map([[10, parentOffice]])).sub).toBe('Unit · HQ');
      const parentDivision = { ...UNIT_TREE[0], level: 'Division' };
      expect(unitView(child, new Map([[10, parentDivision]])).sub).toBe('Unit');
    });

    it('maps the level to a colour type, a plain Unit when unknown', () => {
      expect(unitTypeOf('Department')).toBe('department');
      expect(unitTypeOf('Region')).toBe('region');
      expect(unitTypeOf('Regional office')).toBe('region');
      expect(unitTypeOf('Office')).toBe('office');
      expect(unitTypeOf('Division')).toBe('division');
      expect(unitTypeOf('Alliance')).toBe('unit');
      expect(unitTypeOf(null)).toBe('unit');
      expect(unitView(withLevel(20, 'Department'), byId).type).toBe('department');
    });
  });

  describe('descendantStats and descendantCountText (A11)', () => {
    const tree = buildUnitTree(UNIT_TREE, []);

    it('counts units below each node and how many are picked', () => {
      const stats = descendantStats(tree.roots, new Set([30]));
      expect(stats.get('10')).toEqual({ total: 4, selected: 1, hasSubUnits: false });
      expect(stats.get('20')).toEqual({ total: 2, selected: 1, hasSubUnits: false });
      expect(stats.get('30')).toEqual({ total: 0, selected: 0, hasSubUnits: false });
    });

    it('calls the units below `sub-units` when one of them is an office, department or region', () => {
      const typed = UNIT_TREE.map(unit => (unit.id === 30 ? { ...unit, level: 'Office' } : unit));
      expect(descendantStats(buildUnitTree(typed, []).roots, new Set()).get('20')?.hasSubUnits).toBe(true);
    });

    it('reads `x of y selected`, else `n sub-units` / `n units` / `1 unit`, and nothing for a leaf', () => {
      expect(descendantCountText({ total: 4, selected: 1, hasSubUnits: false })).toBe('1 of 4 selected');
      expect(descendantCountText({ total: 2, selected: 0, hasSubUnits: true })).toBe('2 sub-units');
      expect(descendantCountText({ total: 3, selected: 0, hasSubUnits: false })).toBe('3 units');
      expect(descendantCountText({ total: 1, selected: 0, hasSubUnits: false })).toBe('1 unit');
      expect(descendantCountText({ total: 0, selected: 0, hasSubUnits: false })).toBe('');
      expect(descendantCountText(undefined)).toBe('');
    });
  });
});
