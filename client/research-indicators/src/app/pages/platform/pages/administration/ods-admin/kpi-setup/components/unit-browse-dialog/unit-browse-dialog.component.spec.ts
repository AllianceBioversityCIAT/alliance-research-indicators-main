import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';
import { UNIT_TREE } from '../../../../../../../../testing/kpi-units.fixtures';
import { UnitBrowseDialogComponent } from './unit-browse-dialog.component';

// @akili-spec institutional-performance/institutional-indicators T-17 — R-KPI-012, NFR-KPI-004.
// The host keeps the picked ids the way the picker does: the dialog reports a new list, the host feeds it back.
// KZ-017: jsdom cannot prove the focus trap's geometry or the tree's layout. It can prove Esc, the focus return and the picks.

@Component({
  standalone: true,
  imports: [UnitBrowseDialogComponent],
  template: `
    <button type="button" id="opener" data-testid="opener" (click)="open.set(true)">Browse</button>
    <app-unit-browse-dialog
      [(visible)]="open"
      [options]="options"
      [selectedIds]="ids()"
      [excludeIds]="excluded()"
      [year]="2026"
      (selectionChange)="ids.set($event)" />
  `
})
class HostComponent {
  options: KpiUnitOption[] = UNIT_TREE;
  open = signal(false);
  ids = signal<number[]>([]);
  excluded = signal<number[]>([]);
}

describe('UnitBrowseDialogComponent (T-17)', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const flush = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
  };
  const body = (testId: string) => document.body.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  const nodes = () => Array.from(document.body.querySelectorAll('.p-tree-node')) as HTMLElement[];
  // The row is the bold name plus the full name when the unit has an acronym, so the label is `ACR · Name` as before the rework.
  const labelOf = (node: Element) =>
    [node.querySelector('.unit-row__name')?.textContent?.trim(), node.querySelector('.unit-row__full')?.textContent?.trim()]
      .filter(Boolean)
      .join(' · ');
  const nodeLabels = () => nodes().map(node => labelOf(node));
  const content = (label: string) =>
    Array.from(document.body.querySelectorAll('.p-tree-node-content')).find(node => labelOf(node) === label) as HTMLElement;
  const selectedLabels = () =>
    nodes()
      .filter(node => node.getAttribute('aria-selected') === 'true')
      .map(node => labelOf(node));
  const click = async (label: string) => {
    content(label).click();
    await flush();
  };
  const button = (testId: string) => body(testId)?.querySelector('button') as HTMLButtonElement;
  const open = async (ids: number[] = []) => {
    host.ids.set(ids);
    (fixture.nativeElement.querySelector('#opener') as HTMLButtonElement).focus();
    host.open.set(true);
    fixture.detectChanges();
    await flush();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideNoopAnimations()] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.querySelectorAll('.p-dialog-mask').forEach(node => node.remove());
  });

  it('shows nothing until it is opened, then the year and an empty selection', async () => {
    expect(document.body.querySelector('.p-dialog')).toBeNull();
    await open();
    expect(document.body.querySelector('.p-dialog-title')?.textContent?.trim()).toBe('Alliance structure');
    expect(body('browse-sub')?.textContent?.trim()).toBe('2026 structure · 0 selected');
    // Roots are open, deeper levels closed.
    expect(nodeLabels()).toEqual(['ALL · Alliance', 'Africa', 'Americas', 'Legal Office']);
  });

  // T-19: a report's own unit is not in the tree at all; the rest of the structure keeps its shape (its children move up).
  it('excludeIds leaves the unit out of the tree and keeps the units under it, moved up to the next unit that stays', async () => {
    host.excluded.set([20]);
    await open();
    button('browse-expand')?.click();
    await flush();
    expect(nodeLabels()).toEqual(['ALL · Alliance', 'Americas', 'Kenya office', 'Ethiopia office', 'Legal Office']);
    expect(nodeLabels()).not.toContain('Africa');
  });

  it('excludeIds on a leaf leaves every other unit in the tree', async () => {
    host.excluded.set([21]);
    await open();
    expect(nodeLabels()).toEqual(['ALL · Alliance', 'Africa', 'Legal Office']);
    button('browse-expand')?.click();
    await flush();
    expect(nodeLabels()).toEqual(['ALL · Alliance', 'Africa', 'Kenya office', 'Ethiopia office', 'Legal Office']);
  });

  it('selecting a parent leaves its children and grandchildren unselected (three levels)', async () => {
    await open();
    await click('Africa');
    expect(host.ids()).toEqual([20]);
    expect(selectedLabels()).toEqual(['Africa']);
    // Open the branch: the units under Africa are there, and none of them is selected.
    button('browse-expand')?.click();
    await flush();
    expect(nodeLabels()).toEqual(['ALL · Alliance', 'Africa', 'Kenya office', 'Ethiopia office', 'Americas', 'Legal Office']);
    expect(selectedLabels()).toEqual(['Africa']);
    expect(host.ids()).toEqual([20]);
  });

  it('selecting the top of the structure does not select anything below it', async () => {
    await open();
    await click('ALL · Alliance');
    expect(host.ids()).toEqual([10]);
    expect(selectedLabels()).toEqual(['ALL · Alliance']);
  });

  it('picks each unit on its own and unpicks it on a second click', async () => {
    await open();
    await click('Africa');
    await click('Americas');
    expect(host.ids()).toEqual([20, 21]);
    await click('Africa');
    expect(host.ids()).toEqual([21]);
  });

  it('opens the branch of a picked unit, so a pick is never hidden', async () => {
    await open([30]);
    expect(nodeLabels()).toContain('Kenya office');
    expect(selectedLabels()).toEqual(['Kenya office']);
  });

  it('Clear selection empties the picks, Expand all and Collapse all open and close every branch', async () => {
    await open([20, 21]);
    expect(body('browse-sub')?.textContent?.trim()).toBe('2026 structure · 2 selected');
    button('browse-expand')?.click();
    await flush();
    expect(nodeLabels()).toHaveLength(6);
    button('browse-collapse')?.click();
    await flush();
    expect(nodeLabels()).toEqual(['ALL · Alliance', 'Legal Office']);
    button('browse-clear')?.click();
    await flush();
    expect(host.ids()).toEqual([]);
    expect(body('browse-sub')?.textContent?.trim()).toBe('2026 structure · 0 selected');
  });

  it('leaves a stored unit that is not in the structure alone when the tree changes, and Clear removes it', async () => {
    await open([999]);
    await click('Africa');
    expect(host.ids()).toEqual([999, 20]);
    button('browse-clear')?.click();
    await flush();
    expect(host.ids()).toEqual([]);
  });

  it('Done closes the dialog and gives focus back to the control that opened it', async () => {
    await open();
    button('browse-done')?.click();
    await flush();
    expect(host.open()).toBe(false);
    expect(document.activeElement?.id).toBe('opener');
  });

  it('Esc closes the dialog and gives focus back to the control that opened it (NFR-KPI-004)', async () => {
    await open();
    expect(document.body.querySelector('.p-dialog')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flush();
    expect(host.open()).toBe(false);
    expect(document.activeElement?.id).toBe('opener');
  });

  it('keeps the focus trap on (the trap geometry is for the manual keyboard pass)', async () => {
    await open();
    const dialog = fixture.debugElement.query(sel => sel.name === 'p-dialog');
    expect(dialog.componentInstance.focusTrap).toBe(true);
    expect(dialog.componentInstance.modal).toBe(true);
  });

  describe('visual rework A11: the row shows its state', () => {
    const rows = () => Array.from(document.body.querySelectorAll('[data-testid="browse-row"]')) as HTMLElement[];
    const rowOf = (name: string) => rows().find(row => row.querySelector('.unit-row__name')?.textContent?.trim() === name) as HTMLElement;
    const state = (name: string) => rowOf(name).querySelector('[data-testid="browse-check"]')?.getAttribute('data-state');

    it('a picked row is checked, an ancestor of a pick is indeterminate, the rest are empty', async () => {
      await open([30]);
      expect(state('Kenya office')).toBe('checked');
      expect(state('Africa')).toBe('indeterminate');
      expect(state('ALL')).toBe('indeterminate');
      expect(state('Ethiopia office')).toBe('empty');
      expect(state('Legal Office')).toBe('empty');
    });

    it('a picked row takes the selected class and the count reads "x of y selected"', async () => {
      await open([20]);
      expect(rowOf('Africa').classList.contains('unit-row--selected')).toBe(true);
      expect(rowOf('Americas').classList.contains('unit-row--selected')).toBe(false);
      expect(rowOf('Africa').querySelector('[data-testid="browse-count"]')?.textContent?.trim()).toBe('2 units');
      expect(rowOf('ALL').querySelector('[data-testid="browse-count"]')?.textContent?.trim()).toBe('1 of 4 selected');
    });

    it('shows a type badge and no count on a leaf', async () => {
      await open([]);
      expect(rowOf('Africa').querySelector('[data-testid="browse-type"]')?.textContent?.trim()).toBe('Unit');
      expect(rowOf('Americas').querySelector('[data-testid="browse-count"]')?.textContent?.trim()).toBe('');
    });

    it('the treeitem reports aria-selected after a click, and not before', async () => {
      await open([]);
      expect(selectedLabels()).toEqual([]);
      await click('Africa');
      expect(selectedLabels()).toEqual(['Africa']);
      await click('Africa');
      expect(selectedLabels()).toEqual([]);
    });

    it('clicking a row still picks only that unit (a parent does not bring its children)', async () => {
      await open([]);
      await click('Africa');
      expect(host.ids()).toEqual([20]);
      expect(state('Africa')).toBe('checked');
      expect(state('Americas')).toBe('empty');
    });
  });
});
