import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { KpiSegmentedComponent, KpiSegmentedOption } from './kpi-segmented.component';

// @akili-spec institutional-performance/institutional-indicators T-16 — visual rework A1/A2.
// KZ-017: jsdom cannot judge the joined look (44px, divider, navy). It proves aria-pressed, disabled, the amber class and the emitted value.

@Component({
  standalone: true,
  imports: [KpiSegmentedComponent],
  template: `<app-kpi-segmented
    [options]="options"
    [value]="value()"
    [empty]="empty()"
    labelledBy="lbl"
    describedBy="hint"
    (picked)="picked.push($event)"
    data-testid="seg" />`
})
class HostComponent {
  options: KpiSegmentedOption[] = [
    { value: 1, label: 'Increase', icon: 'pi pi-arrow-up-right', testId: 'opt' },
    { value: 2, label: 'Decrease', testId: 'opt' },
    { value: 3, label: 'Locked', disabled: true, testId: 'opt' }
  ];
  value = signal<number | null>(1);
  empty = signal(false);
  picked: unknown[] = [];
}

describe('KpiSegmentedComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const buttons = () => Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('is a group named by its label, with one button per option and the pressed one marked', () => {
    const group = fixture.nativeElement.querySelector('app-kpi-segmented') as HTMLElement;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-labelledby')).toBe('lbl');
    expect(group.getAttribute('aria-describedby')).toBe('hint');
    expect(buttons().map(button => button.textContent?.trim())).toEqual(['Increase', 'Decrease', 'Locked']);
    expect(buttons().map(button => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect(buttons()[0].getAttribute('data-testid')).toBe('opt');
  });

  it('shows the icon of an option that has one, and none on the others', () => {
    expect(buttons()[0].querySelector('i.pi-arrow-up-right')).not.toBeNull();
    expect(buttons()[1].querySelector('i')).toBeNull();
  });

  it('emits the value of a clicked button and moves the pressed state when the host feeds it back', () => {
    buttons()[1].click();
    expect(fixture.componentInstance.picked).toEqual([2]);
    fixture.componentInstance.value.set(2);
    fixture.detectChanges();
    expect(buttons().map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  });

  it('a disabled option is disabled and emits nothing', () => {
    expect(buttons()[2].disabled).toBe(true);
    buttons()[2].click();
    expect(fixture.componentInstance.picked).toEqual([]);
  });

  it('is amber on its own border while required and empty, and plain otherwise', () => {
    const group = fixture.nativeElement.querySelector('app-kpi-segmented') as HTMLElement;
    expect(group.classList.contains('kpi-segmented--empty')).toBe(false);
    fixture.componentInstance.empty.set(true);
    fixture.detectChanges();
    expect(group.classList.contains('kpi-segmented--empty')).toBe(true);
  });
});
