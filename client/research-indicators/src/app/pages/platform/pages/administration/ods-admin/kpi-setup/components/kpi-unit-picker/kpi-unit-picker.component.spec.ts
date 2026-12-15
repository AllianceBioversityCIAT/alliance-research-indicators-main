import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AutoComplete } from 'primeng/autocomplete';
import { KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';
import { UNIT_TREE } from '../../../../../../../../testing/kpi-units.fixtures';
import { KpiUnitChip, KpiUnitPickerComponent } from './kpi-unit-picker.component';

// @akili-spec institutional-performance/institutional-indicators T-17 — R-KPI-012, NFR-KPI-004.
// The host owns the picked ids (as the editor does) and feeds each reported list back.
// KZ-017: jsdom cannot judge colour, the strike-through or the focus ring; the struck state is asserted as a class and as text.

const chipOf = (id: number, label: string, notInStructure = false): KpiUnitChip => ({ orgUnitId: id, label, notInStructure });

@Component({
  standalone: true,
  imports: [KpiUnitPickerComponent],
  template: `<app-kpi-unit-picker
    [options]="options"
    [chips]="chips()"
    [year]="2026"
    [empty]="empty()"
    label="Contributing units"
    aside="· at least one"
    [required]="true"
    [excludeIds]="excluded()"
    (valueChange)="onChange($event)" />`
})
class HostComponent {
  options: KpiUnitOption[] = UNIT_TREE;
  chips = signal<KpiUnitChip[]>([]);
  empty = signal(false);
  excluded = signal<number[]>([]);
  emitted: number[][] = [];
  onChange(ids: number[]): void {
    this.emitted.push(ids);
    this.chips.set(ids.map(id => chipOf(id, UNIT_TREE.find(unit => unit.id === id)?.name ?? `Unit ${id}`, !UNIT_TREE.some(unit => unit.id === id))));
  }
}

describe('KpiUnitPickerComponent (T-17)', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const el = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  const all = (testId: string) => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`)) as HTMLElement[];
  const flush = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
  };
  const picker = () => fixture.debugElement.query(By.directive(KpiUnitPickerComponent)).componentInstance as KpiUnitPickerComponent;
  const autocomplete = () => fixture.debugElement.query(By.directive(AutoComplete)).componentInstance as AutoComplete;
  const chipLabels = () => all('unit-chip-label').map(node => node.textContent?.trim());

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideNoopAnimations()] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await flush();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.querySelectorAll('.p-dialog-mask, .p-autocomplete-overlay').forEach(node => node.remove());
  });

  it('shows one chip per picked unit and the count', async () => {
    host.chips.set([chipOf(20, 'Africa'), chipOf(21, 'Americas')]);
    await flush();
    expect(chipLabels()).toEqual(['Africa', 'Americas']);
    expect(el('unit-hint')?.textContent?.trim()).toBe('2 selected');
  });

  it('type-ahead offers units of the year structure by name, acronym or code, never one already picked', async () => {
    host.chips.set([chipOf(30, 'Kenya office')]);
    await flush();
    picker().search('office');
    await flush();
    expect(
      picker()
        .suggestions()
        .map(s => s.id)
    ).toEqual([31, 11]);
    picker().search('AME');
    expect(
      picker()
        .suggestions()
        .map(s => s.id)
    ).toEqual([21]);
  });

  it('picking a suggestion adds that unit last', async () => {
    host.chips.set([chipOf(20, 'Africa')]);
    await flush();
    autocomplete().onSelect.emit({ originalEvent: new Event('click'), value: { id: 21, label: 'Americas', detail: '' } });
    await flush();
    expect(host.emitted).toEqual([[20, 21]]);
    expect(chipLabels()).toEqual(['Africa', 'Americas']);
  });

  // T-19: the own unit of a report is never pickable. The fixture holds six units, so the rest staying pickable is shown too.
  it('excludeIds keeps a unit out of the type-ahead and refuses it as a pick, while every other unit stays available', async () => {
    host.excluded.set([31]);
    await flush();
    picker().search('office');
    expect(
      picker()
        .suggestions()
        .map(s => s.id)
    ).toEqual([30, 11]);
    picker().pick({ id: 31, label: 'Ethiopia office', detail: '' });
    expect(host.emitted).toEqual([]);
    picker().pick({ id: 30, label: 'Kenya office', detail: '' });
    expect(host.emitted).toEqual([[30]]);
  });

  it('excludeIds also leaves the unit out of the Browse tree it opens', async () => {
    host.excluded.set([20]);
    await flush();
    picker().browse();
    await flush();
    const rows = Array.from(document.body.querySelectorAll('.p-tree-node .unit-row__name')).map(node => node.textContent?.trim());
    // Africa is gone; the offices that were under it moved up under the Alliance.
    expect(rows).toEqual(['ALL', 'Americas', 'Kenya office', 'Ethiopia office', 'Legal Office']);
  });

  it('refuses a unit that is not in the year structure, and a unit already picked', async () => {
    host.chips.set([chipOf(20, 'Africa')]);
    await flush();
    picker().pick({ id: 999, label: 'Ghost', detail: '' });
    picker().pick({ id: 20, label: 'Africa', detail: '' });
    picker().pick('Americas');
    expect(host.emitted).toEqual([]);
  });

  it('typed text followed by Enter does not become a chip and is cleared', async () => {
    const input = fixture.nativeElement.querySelector('input[type="text"]') as HTMLInputElement;
    input.value = 'Ameri';
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    await flush();
    expect(host.emitted).toEqual([]);
    expect(input.value).toBe('');
  });

  it('removes a chip from its own button, naming the unit', async () => {
    host.chips.set([chipOf(20, 'Africa'), chipOf(21, 'Americas')]);
    await flush();
    const remove = all('unit-chip-remove')[0];
    expect(remove.getAttribute('aria-label')).toBe('Remove Africa');
    remove.click();
    await flush();
    expect(host.emitted).toEqual([[21]]);
    expect(chipLabels()).toEqual(['Americas']);
  });

  it('shows a stored unit missing from the year structure struck, with its reason as text, and it stays removable', async () => {
    host.chips.set([chipOf(20, 'Africa'), chipOf(999, 'Old unit', true)]);
    await flush();
    const [normal, missing] = all('unit-chip');
    expect(normal.classList.contains('unit-picker__chip--missing')).toBe(false);
    expect(missing.classList.contains('unit-picker__chip--missing')).toBe(true);
    expect(missing.querySelector('[data-testid="unit-chip-reason"]')?.textContent?.trim()).toBe('Not in the 2026 structure');
    expect(normal.querySelector('[data-testid="unit-chip-reason"]')).toBeNull();
    (missing.querySelector('[data-testid="unit-chip-remove"]') as HTMLButtonElement).click();
    await flush();
    expect(host.emitted).toEqual([[20]]);
  });

  it('marks the box amber while the required field is empty', async () => {
    expect(el('unit-picker')?.querySelector('.unit-picker__search--empty')).toBeNull();
    host.empty.set(true);
    await flush();
    expect(el('unit-picker')?.querySelector('.unit-picker__search--empty')).not.toBeNull();
  });

  it('Browse opens the structure tree; a pick there reports the list and Done closes it', async () => {
    (el('unit-browse')?.querySelector('button') as HTMLButtonElement).click();
    await flush();
    expect(document.body.querySelector('.p-tree')).not.toBeNull();
    const africa = Array.from(document.body.querySelectorAll('.p-tree-node-content')).find(node =>
      node.textContent?.includes('Africa')
    ) as HTMLElement;
    africa.click();
    await flush();
    expect(host.emitted).toEqual([[20]]);
    expect(chipLabels()).toEqual(['Africa']);
    (document.body.querySelector('[data-testid="browse-done"] button') as HTMLButtonElement).click();
    await flush();
    expect(document.body.querySelector('.p-tree')).toBeNull();
  });

  describe('visual rework A4', () => {
    it('keeps the chips INSIDE the search box, before the input, and Browse inside the box too', async () => {
      host.chips.set([chipOf(20, 'Africa')]);
      await flush();
      const box = el('unit-box') as HTMLElement;
      expect(box.querySelector('[data-testid="unit-chip"]')).not.toBeNull();
      expect(box.querySelector('[data-testid="unit-browse"]')).not.toBeNull();
      const kids = Array.from(box.children).map(node => node.tagName.toLowerCase());
      expect(kids.indexOf('ul')).toBeLessThan(kids.indexOf('p-autocomplete'));
    });

    it('draws each chip on two lines: bold acronym/name, then Type · parent', async () => {
      host.chips.set([chipOf(30, 'Kenya office'), chipOf(10, 'ALL · Alliance')]);
      await flush();
      const [kenya, all10] = all('unit-chip');
      expect(kenya.querySelector('[data-testid="unit-chip-label"]')?.textContent?.trim()).toBe('Kenya office');
      expect(kenya.querySelector('[data-testid="unit-chip-sub"]')?.textContent?.trim()).toBe('Unit · Africa');
      expect(all10.querySelector('[data-testid="unit-chip-label"]')?.textContent?.trim()).toBe('ALL');
      expect(all10.querySelector('[data-testid="unit-chip-sub"]')?.textContent?.trim()).toBe('Alliance · Alliance');
    });

    it('colours the chip by the unit type', async () => {
      const typed = [
        { ...UNIT_TREE[1], level: 'Department' },
        { ...UNIT_TREE[2], level: 'Region' },
        { ...UNIT_TREE[3], level: 'Office' }
      ];
      host.options = typed;
      host.chips.set(typed.map(unit => chipOf(unit.id, unit.name)));
      fixture.componentRef.changeDetectorRef.detectChanges();
      await flush();
      expect(all('unit-chip').map(chip => Array.from(chip.classList).find(name => name.startsWith('kpi-type--')))).toEqual([
        'kpi-type--department',
        'kpi-type--region',
        'kpi-type--office'
      ]);
    });

    it('shows the label row with the red * and the aside, and the count at its right ("None selected" at 0)', async () => {
      expect(el('unit-label')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Contributing units * · at least one');
      expect(el('unit-hint')?.textContent?.trim()).toBe('None selected');
      expect(el('unit-hint')?.parentElement?.classList.contains('unit-picker__label-row')).toBe(true);
    });

    it('a search option shows the acronym bold and Type · name under it', async () => {
      picker().search('alliance');
      await flush();
      const option = picker().suggestions()[0];
      expect(option.title).toBe('ALL');
      expect(option.sub).toBe('Alliance · Alliance');
    });

    it('a stored unit outside the structure keeps its label and the reason, with no type line', async () => {
      host.chips.set([chipOf(999, 'Old unit', true)]);
      await flush();
      expect(el('unit-chip-sub')).toBeNull();
      expect(el('unit-chip-reason')?.textContent?.trim()).toBe('Not in the 2026 structure');
    });
  });

  // T-20a (NFR-RPT-004): axe aria-input-field-name + nested-interactive. jsdom has no axe (KZ-017): the DOM facts axe reads are asserted instead.
  describe('accessible structure (T-20a)', () => {
    it('keeps the search input named and labelled, and leaves no nameless listbox or option wrapping it', () => {
      const input = fixture.nativeElement.querySelector('[id="kpiUnits"]') as HTMLInputElement;
      expect(input.getAttribute('aria-label')).toBe('Search a contributing unit');
      expect(input.getAttribute('role')).toBe('combobox');
      expect(fixture.nativeElement.querySelector('label[for="kpiUnits"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.p-autocomplete-input-multiple')?.getAttribute('role')).toBe('none');
      expect(fixture.nativeElement.querySelector('.p-autocomplete-input-chip')?.getAttribute('role')).toBe('none');
      expect(fixture.nativeElement.querySelector('p-autocomplete [role="listbox"], p-autocomplete [role="option"]')).toBeNull();
    });
  });
});
