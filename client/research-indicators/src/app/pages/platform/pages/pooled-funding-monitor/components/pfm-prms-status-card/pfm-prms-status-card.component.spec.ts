import { TestBed } from '@angular/core/testing';
import { PfmPrmsStatusCardComponent } from './pfm-prms-status-card.component';
import { PfmPipeline, PfmSentFilter } from '../../pfm.interfaces';

const pipe = (approved: number, pending: number, rejected: number, noSp: number): PfmPipeline => ({
  total: 200,
  in_scope: 200 - noSp,
  not_synced: 0,
  in_prms: approved + pending + rejected,
  out_of_scope: noSp,
  stages: [
    { key: 'mapping_not_started', group: 'in_star', value: 99 },
    { key: 'ready_to_sync', group: 'in_star', value: 40 },
    { key: 'pending_review', group: 'in_prms', value: pending },
    { key: 'approved', group: 'in_prms', value: approved },
    { key: 'rejected', group: 'in_prms', value: rejected },
    { key: 'no_sp_contribution', group: 'out_of_scope', value: noSp }
  ]
});

function render(p: PfmPipeline) {
  TestBed.configureTestingModule({ imports: [PfmPrmsStatusCardComponent] });
  const fixture = TestBed.createComponent(PfmPrmsStatusCardComponent);
  fixture.componentRef.setInput('pipeline', p);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const q = (id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const picked: PfmSentFilter[] = [];
  fixture.componentInstance.pick.subscribe(f => picked.push(f));
  return { fixture, el, q, picked };
}

describe('PfmPrmsStatusCardComponent', () => {
  it('the middle is the total in PRMS (STAR stages and no SP contribution left out)', () => {
    const { q } = render(pipe(13, 8, 7, 33));
    expect(q('pfm-prms-total')?.textContent?.trim()).toBe('28');
  });

  it('has no No SP contribution slice or legend row', () => {
    const { q, el } = render(pipe(13, 8, 7, 33));
    expect(q('pfm-prms-slice-no_sp')).toBeNull();
    expect(q('pfm-prms-legend-no_sp')).toBeNull();
    expect(el.textContent).not.toContain('No SP contribution');
  });

  it('the legend has one row per status: dot, label, count and percentage', () => {
    const { el, q } = render(pipe(13, 8, 7, 33));
    const rows = Array.from(el.querySelectorAll('[data-testid="pfm-prms-legend"] button'));
    expect(rows.map(r => r.querySelector('span:nth-child(2)')?.textContent?.trim())).toEqual(['Approved', 'Pending QA review', 'Rejected in QA']);
    expect(Array.from(el.querySelectorAll('[data-testid="pfm-prms-legend-count"]')).map(e => e.textContent?.trim())).toEqual(['13', '8', '7']);
    expect(Array.from(el.querySelectorAll('[data-testid="pfm-prms-legend-share"]')).map(e => e.textContent?.trim())).toEqual(['46%', '29%', '25%']);
    expect(q('pfm-prms-legend-approved')?.getAttribute('aria-label')).toBe('Approved: 13 results (46%)');
    expect(el.querySelectorAll('[data-testid="pfm-prms-legend-dot"]')).toHaveLength(3);
  });

  it('slices are sized by share and use the shared palette', () => {
    const { fixture } = render(pipe(13, 8, 7, 33));
    const items = fixture.componentInstance.slices().items;
    expect(items.map(i => i.fill)).toEqual(['var(--ac-status-prms-approved)', 'var(--ac-status-prms-pending)', 'var(--ac-status-prms-rejected)']);
    const C = fixture.componentInstance.circumference;
    const len = (i: number) => Number(items[i].dash.split(' ')[0]);
    expect(len(0) + len(1) + len(2)).toBeCloseTo(C, 6);
    expect(len(2)).toBeCloseTo((7 / 28) * C, 6);
  });

  it('a legend row picks its status with label and count', () => {
    const { q, picked } = render(pipe(13, 8, 7, 33));
    q('pfm-prms-legend-approved')!.click();
    q('pfm-prms-legend-pending_review')!.click();
    q('pfm-prms-legend-rejected')!.click();
    expect(picked).toEqual([
      { kind: 'status', value: 'approved', label: 'Approved', count: 13 },
      { kind: 'status', value: 'pending_review', label: 'Pending QA review', count: 8 },
      { kind: 'status', value: 'rejected', label: 'Rejected in QA', count: 7 }
    ]);
  });

  it('the selected status is highlighted and aria-pressed; nothing is pressed once cleared', () => {
    const { fixture, q } = render(pipe(13, 8, 7, 33));
    const pressed = () => ['approved', 'pending_review', 'rejected'].map(k => q('pfm-prms-legend-' + k)!.getAttribute('aria-pressed'));
    expect(pressed()).toEqual(['false', 'false', 'false']);
    fixture.componentRef.setInput('selected', { kind: 'status', value: 'rejected', label: 'Rejected in QA', count: 7 });
    fixture.detectChanges();
    expect(pressed()).toEqual(['false', 'false', 'true']);
    expect(q('pfm-prms-legend-rejected')!.className).toContain('bg-[var(--ac-pfm-info-bg)]');
    fixture.componentRef.setInput('selected', null);
    fixture.detectChanges();
    expect(pressed()).toEqual(['false', 'false', 'false']);
  });

  it('a zero status is not drawn and its legend row is disabled', () => {
    const { q } = render(pipe(13, 8, 0, 33));
    expect(q('pfm-prms-slice-rejected')).toBeNull();
    expect((q('pfm-prms-legend-rejected') as HTMLButtonElement).disabled).toBe(true);
  });

  it('nothing in PRMS yet: the shared "Nothing yet" state, no donut', () => {
    const { q } = render(pipe(0, 0, 0, 0));
    expect(q('pfm-empty-state')?.textContent?.trim()).toBe('Nothing yet');
    expect(q('pfm-prms-donut')).toBeNull();
  });
});
