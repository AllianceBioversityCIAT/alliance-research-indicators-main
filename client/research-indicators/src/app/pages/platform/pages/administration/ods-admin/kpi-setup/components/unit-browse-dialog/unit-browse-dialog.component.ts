import { ChangeDetectionStrategy, Component, computed, effect, input, model, output, signal, untracked } from '@angular/core';
import { TreeNode } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TreeModule } from 'primeng/tree';
import { KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';
import {
  KpiUnitStat,
  KpiUnitTree,
  KpiUnitView,
  applyTreeSelection,
  buildUnitTree,
  descendantCountText,
  descendantStats,
  setExpanded,
  unitView,
  withoutUnits
} from '../../kpi-unit.util';

// @akili-spec institutional-performance/institutional-indicators T-17 — design §6.5; R-KPI-012, NFR-KPI-004.
// Browse dialog: the year's structure as a tree. `selectionMode="multiple"` toggles each node on its own: a parent does not
// select its children (checkbox mode would, because PrimeNG propagates there). Picks apply as they are made; Done only closes.
// Focus trap and Esc come from p-dialog; focus goes back to the control that opened the dialog.
// jsdom cannot judge the trap's geometry or the tree's layout (KZ-017).
@Component({
  selector: 'app-unit-browse-dialog',
  standalone: true,
  imports: [DialogModule, TreeModule, ButtonModule],
  templateUrl: './unit-browse-dialog.component.html',
  styleUrl: './unit-browse-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UnitBrowseDialogComponent {
  readonly visible = model(false);
  readonly options = input<KpiUnitOption[]>([]);
  /** Every picked unit id, in order, including stored ones the year's structure no longer holds. */
  readonly selectedIds = input<number[]>([]);
  readonly year = input.required<number>();
  /** Units left out of the tree altogether (T-19: a report's own unit). KPI setup leaves it empty. */
  readonly excludeIds = input<number[]>([]);
  readonly selectionChange = output<number[]>();

  /** The tree as it was opened. Rebuilt on each open so the ancestors of the picks are expanded. */
  private readonly tree = signal<KpiUnitTree>({ roots: [], byKey: new Map(), ids: new Set() });
  readonly nodes = computed(() => this.tree().roots);
  readonly selectedNodes = computed<TreeNode[]>(() =>
    this.selectedIds()
      .map(id => this.tree().byKey.get(String(id)))
      .filter((node): node is TreeNode => node !== undefined)
  );
  readonly selectedCount = computed(() => this.selectedIds().length);
  private readonly selectedSet = computed(() => new Set(this.selectedIds()));
  /** The options the tree is built from: without the excluded units, their children moved up. */
  private readonly pickable = computed(() => withoutUnits(this.options(), new Set(this.excludeIds())));
  private readonly byId = computed(() => new Map(this.pickable().map(option => [option.id, option])));
  /** Per node: units below it and how many of them are picked (the row's check state and count). */
  private readonly stats = computed<Map<string, KpiUnitStat>>(() => descendantStats(this.nodes(), this.selectedSet()));

  private opener: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const open = this.visible();
      untracked(() => {
        if (open) {
          this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          this.tree.set(buildUnitTree(this.pickable(), this.selectedIds()));
        } else {
          this.returnFocus();
        }
      });
    });
  }

  /** Bold name, type and parent of a row, as the chips read. */
  rowView(node: TreeNode<KpiUnitOption>): KpiUnitView {
    return node.data ? unitView(node.data, this.byId()) : { title: node.label ?? '', sub: '', type: 'unit' };
  }

  /** The node's own pick wins; else some unit below it picked is indeterminate. */
  checkState(node: TreeNode<KpiUnitOption>): 'checked' | 'indeterminate' | 'empty' {
    if (this.selectedSet().has(Number(node.key))) return 'checked';
    return (this.stats().get(String(node.key))?.selected ?? 0) > 0 ? 'indeterminate' : 'empty';
  }

  countText(node: TreeNode<KpiUnitOption>): string {
    return descendantCountText(this.stats().get(String(node.key)));
  }

  /** The full name under the bold acronym, when the row has one. */
  fullName(node: TreeNode<KpiUnitOption>): string {
    return node.data?.acronym ? node.data.name : '';
  }

  onSelection(selection: TreeNode | TreeNode[] | null): void {
    const picked = (Array.isArray(selection) ? selection : selection ? [selection] : []).map(node => Number(node.key));
    this.selectionChange.emit(applyTreeSelection(this.selectedIds(), this.tree().ids, picked));
  }

  expandAll(): void {
    this.setAll(true);
  }

  collapseAll(): void {
    this.setAll(false);
  }

  clear(): void {
    this.selectionChange.emit([]);
  }

  done(): void {
    this.visible.set(false);
  }

  private setAll(expanded: boolean): void {
    const current = this.tree();
    setExpanded(current.roots, expanded);
    // A new roots array: p-tree is OnPush and only repaints on a new `value`.
    this.tree.set({ ...current, roots: [...current.roots] });
  }

  private returnFocus(): void {
    const opener = this.opener;
    this.opener = null;
    if (!opener) return;
    setTimeout(() => {
      if (opener.isConnected) opener.focus();
    }, 0);
  }
}
