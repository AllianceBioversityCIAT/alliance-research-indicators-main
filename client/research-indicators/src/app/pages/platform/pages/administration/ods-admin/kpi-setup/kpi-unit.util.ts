import { TreeNode } from 'primeng/api';
import { KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';

// @akili-spec institutional-performance/institutional-indicators T-17 — design §6.5; R-KPI-012.
// Pure helpers of the contributing-unit picker: the label of a unit, the type-ahead filter and the tree of the year's structure.

export const MAX_UNIT_SUGGESTIONS = 20;

/** `ACR · Name` when the unit has an acronym, else its name. */
export function unitOptionLabel(option: Pick<KpiUnitOption, 'name' | 'acronym'>): string {
  return option.acronym ? `${option.acronym} · ${option.name}` : option.name;
}

export interface KpiUnitSuggestion {
  id: number;
  label: string;
  /** Level and code, shown under the name. */
  detail: string;
  /** Bold line of the option: the acronym, else the name. */
  title: string;
  /** Second line: type and parent (or full name). */
  sub: string;
  type: KpiUnitType;
}

/** The org-unit types the mock colours: anything else reads as a plain Unit. */
export type KpiUnitType = 'division' | 'department' | 'region' | 'office' | 'unit';

export function unitTypeOf(level: string | null | undefined): KpiUnitType {
  const text = (level ?? '').toLowerCase();
  for (const type of ['division', 'department', 'region', 'office'] as const) {
    if (text.includes(type)) return type;
  }
  return 'unit';
}

export interface KpiUnitView {
  /** Bold line: the acronym, else the name. */
  title: string;
  /** `Type · parent`, or `Type · full name` when the unit has no non-division parent. */
  sub: string;
  type: KpiUnitType;
}

/** How a unit reads as a chip, a search option and a tree row (mock: acronym bold, `Type · Parent` under it). */
export function unitView(option: KpiUnitOption, byId: ReadonlyMap<number, KpiUnitOption>): KpiUnitView {
  const parent = option.parentId === null ? undefined : byId.get(option.parentId);
  const parentName = parent && unitTypeOf(parent.level) !== 'division' ? parent.acronym || parent.name : '';
  const tail = parentName || (option.acronym ? option.name : '');
  return { title: option.acronym || option.name, sub: [option.level, tail].filter(Boolean).join(' · '), type: unitTypeOf(option.level) };
}

const normalized = (text: string): string => text.trim().toLowerCase();

/**
 * Type-ahead over name, acronym and code. Units already picked are left out. Sorted by label, capped.
 * An empty query offers nothing: the Browse tree is the way to look at everything.
 */
export function suggestUnits(options: readonly KpiUnitOption[], query: string, taken: ReadonlySet<number>): KpiUnitSuggestion[] {
  const text = normalized(query);
  if (text === '') return [];
  const byId = new Map(options.map(option => [option.id, option]));
  return options
    .filter(option => !taken.has(option.id))
    .filter(option => [option.name, option.acronym ?? '', option.code].some(field => normalized(field).includes(text)))
    .map(option => ({
      id: option.id,
      label: unitOptionLabel(option),
      detail: [option.level, option.code].filter(Boolean).join(' · '),
      ...unitView(option, byId)
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
    .slice(0, MAX_UNIT_SUGGESTIONS);
}

/**
 * The structure without the excluded units (T-19: the report's own unit cannot be picked). A unit under an excluded one moves up
 * to the nearest unit that stays, so the tree keeps its shape and no unit is lost.
 */
export function withoutUnits(options: readonly KpiUnitOption[], excluded: ReadonlySet<number>): KpiUnitOption[] {
  if (excluded.size === 0) return [...options];
  const byId = new Map(options.map(option => [option.id, option]));
  const surviving = (parentId: number | null): number | null => {
    const seen = new Set<number>();
    let current = parentId;
    while (current !== null && excluded.has(current) && !seen.has(current)) {
      seen.add(current);
      current = byId.get(current)?.parentId ?? null;
    }
    return current;
  };
  return options.filter(option => !excluded.has(option.id)).map(option => ({ ...option, parentId: surviving(option.parentId) }));
}

export interface KpiUnitTree {
  roots: TreeNode<KpiUnitOption>[];
  byKey: Map<string, TreeNode<KpiUnitOption>>;
  /** Every unit id the tree holds. */
  ids: Set<number>;
}

/**
 * The year's structure as a tree. A unit whose parent is not in the list is a root, so no unit is lost.
 * Roots start expanded, and so does every ancestor of a selected unit, so a picked unit is never hidden.
 */
export function buildUnitTree(options: readonly KpiUnitOption[], selectedIds: readonly number[]): KpiUnitTree {
  const byKey = new Map<string, TreeNode<KpiUnitOption>>();
  const ids = new Set(options.map(option => option.id));
  for (const option of options) {
    byKey.set(String(option.id), { key: String(option.id), label: unitOptionLabel(option), data: option, children: [], expanded: false });
  }
  const roots: TreeNode<KpiUnitOption>[] = [];
  for (const option of options) {
    const node = byKey.get(String(option.id))!;
    const parent = option.parentId !== null && option.parentId !== option.id ? byKey.get(String(option.parentId)) : undefined;
    if (parent) {
      node.parent = parent;
      parent.children!.push(node);
    } else {
      roots.push(node);
    }
  }
  roots.forEach(root => (root.expanded = true));
  for (const id of selectedIds) {
    let ancestor = byKey.get(String(id))?.parent;
    while (ancestor) {
      ancestor.expanded = true;
      ancestor = ancestor.parent;
    }
  }
  return { roots, byKey, ids };
}

/** Sets `expanded` on every node of the tree. */
export function setExpanded(nodes: TreeNode[], expanded: boolean): void {
  for (const node of nodes) {
    if (node.children && node.children.length > 0) node.expanded = expanded;
    if (node.children) setExpanded(node.children, expanded);
  }
}

/**
 * The picked ids after the tree reports its selection. Units the tree does not hold (stored, but missing from the year)
 * stay as they are; a tree unit stays only while it is selected; new picks go last. Each node is independent: a parent
 * never brings its children.
 */
export function applyTreeSelection(current: readonly number[], treeIds: ReadonlySet<number>, picked: readonly number[]): number[] {
  const pickedSet = new Set(picked);
  const kept = current.filter(id => !treeIds.has(id) || pickedSet.has(id));
  const added = picked.filter(id => !current.includes(id));
  return [...kept, ...added];
}

export interface KpiUnitStat {
  /** Descendants that can be picked (divisions are grouping rows in the mock, but here every node is pickable). */
  total: number;
  selected: number;
  /** Some descendant is any kind of 'sub-unit': an office, department or region. */
  hasSubUnits: boolean;
}

/** Per node key: how many units sit under it and how many of those are picked. */
export function descendantStats(roots: readonly TreeNode<KpiUnitOption>[], selected: ReadonlySet<number>): Map<string, KpiUnitStat> {
  const stats = new Map<string, KpiUnitStat>();
  const walk = (node: TreeNode<KpiUnitOption>): { ids: number[]; subUnits: boolean } => {
    const ids: number[] = [];
    let subUnits = false;
    for (const child of node.children ?? []) {
      ids.push(Number(child.key));
      const type = unitTypeOf(child.data?.level);
      if (type === 'office' || type === 'department' || type === 'region') subUnits = true;
      const below = walk(child);
      ids.push(...below.ids);
      subUnits = subUnits || below.subUnits;
    }
    stats.set(String(node.key), { total: ids.length, selected: ids.filter(id => selected.has(id)).length, hasSubUnits: subUnits });
    return { ids, subUnits };
  };
  roots.forEach(walk);
  return stats;
}

/** Right-hand count of a tree row: `x of y selected`, else `y sub-units` / `y units` / `1 unit`. Empty for a leaf. */
export function descendantCountText(stat: KpiUnitStat | undefined): string {
  if (!stat || stat.total === 0) return '';
  if (stat.selected > 0) return `${stat.selected} of ${stat.total} selected`;
  return `${stat.total} ${stat.hasSubUnits ? 'sub-units' : stat.total === 1 ? 'unit' : 'units'}`;
}
