import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StatusChipKind } from '@shared/interfaces/kpi-reporting.interface';
import { StatusChipComponent } from './status-chip.component';

// @akili-spec institutional-performance/kpi-reporting T-13 — R-RPT-011 chip texts, asserted in the rendered DOM.
describe('StatusChipComponent', () => {
  let fixture: ComponentFixture<StatusChipComponent>;

  const render = (status: StatusChipKind, submitted: number | null = null, total: number | null = null): HTMLElement => {
    fixture = TestBed.createComponent(StatusChipComponent);
    fixture.componentRef.setInput('status', status);
    fixture.componentRef.setInput('submitted', submitted);
    fixture.componentRef.setInput('total', total);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.status-chip');
  };

  beforeEach(() => TestBed.configureTestingModule({ imports: [StatusChipComponent] }));

  it.each([
    ['NOT_STARTED', 'Not started'],
    ['DRAFT', 'Draft'],
    ['SUBMITTED', 'Submitted']
  ] as [StatusChipKind, string][])('reads %s as "%s"', (status, text) => {
    expect(render(status).textContent?.trim()).toBe(text);
  });

  it('reads Partial with its counts (KPI-003: 1 of 3)', () => {
    expect(render('PARTIAL', 1, 3).textContent?.trim()).toBe('Partial · 1 of 3 submitted');
  });

  it('reads Complete with its counts', () => {
    expect(render('COMPLETE', 4, 4).textContent?.trim()).toBe('Complete · 4 of 4');
  });

  it('reads Partial and Complete without counts when none are given', () => {
    expect(render('PARTIAL').textContent?.trim()).toBe('Partial');
    expect(render('COMPLETE').textContent?.trim()).toBe('Complete');
  });

  it('carries one modifier class per status, so the token pair is the status one', () => {
    expect(render('NOT_STARTED').classList).toContain('status-chip--not-started');
    expect(render('DRAFT').classList).toContain('status-chip--draft');
    expect(render('PARTIAL', 1, 3).classList).toContain('status-chip--partial');
    expect(render('SUBMITTED').classList).toContain('status-chip--submitted');
    expect(render('COMPLETE', 2, 2).classList).toContain('status-chip--complete');
  });

  it('shows the server text as is when given (T-15, R-RPT-010)', () => {
    fixture = TestBed.createComponent(StatusChipComponent);
    fixture.componentRef.setInput('status', 'COMPLETE');
    fixture.componentRef.setInput('serverText', 'Complete · 2 of 2');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.status-chip').textContent.trim()).toBe('Complete · 2 of 2');
  });
});
