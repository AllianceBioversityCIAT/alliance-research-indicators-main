import { TestBed } from '@angular/core/testing';
import { ReportContext } from '@shared/interfaces/kpi-reporting.interface';
import { RoleBadgeComponent } from './role-badge.component';

// @akili-spec institutional-performance/kpi-reporting T-13 — R-RPT-019: editable units, or Viewer.
describe('RoleBadgeComponent', () => {
  const render = (context: Pick<ReportContext, 'myUnits'> | null): string => {
    const fixture = TestBed.createComponent(RoleBadgeComponent);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.role-badge').textContent.trim();
  };

  beforeEach(() => TestBed.configureTestingModule({ imports: [RoleBadgeComponent] }));

  it('reads Viewer when R0 lists no units, or has not loaded', () => {
    expect(render({ myUnits: [] })).toBe('Viewer');
    expect(render(null)).toBe('Viewer');
  });

  it('lists the editable units by acronym, falling back to the name', () => {
    expect(
      render({
        myUnits: [
          { id: 1, acronym: 'ABC', name: 'Alpha' },
          { id: 2, acronym: null, name: 'Beta unit' }
        ]
      })
    ).toBe('Editor · ABC, Beta unit');
  });
});
