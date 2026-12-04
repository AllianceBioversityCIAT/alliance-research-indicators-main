import { TestBed } from '@angular/core/testing';
import { PfmSpCoverageCardComponent } from './pfm-sp-coverage-card.component';
import { PfmSentFilter, PfmSpCoverage } from '../../pfm.interfaces';

const ROWS: PfmSpCoverage[] = [
  { code: 'SP01', name: 'Breeding for Tomorrow', synced: 5, total: 40 },
  { code: 'SP02', name: 'Sustainable Farming', synced: 10, total: 20 },
  { code: 'SP03', name: 'Nothing sent', synced: 0, total: 6 },
  { code: 'SP04', name: 'Tiny', synced: 1, total: 3 }
];

function render(rows: PfmSpCoverage[] = ROWS) {
  TestBed.configureTestingModule({ imports: [PfmSpCoverageCardComponent] });
  const fixture = TestBed.createComponent(PfmSpCoverageCardComponent);
  fixture.componentRef.setInput('rows', rows);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const q = (sel: string) => el.querySelector(sel);
  const picked: PfmSentFilter[] = [];
  fixture.componentInstance.pick.subscribe(f => picked.push(f));
  return { fixture, el, q, picked };
}

describe('PfmSpCoverageCardComponent', () => {
  it('lists only programs with results in PRMS, most first, as "{code} — {name}" with the count', () => {
    const { el } = render();
    const labels = Array.from(el.querySelectorAll('[data-testid="pfm-sp-label"]')).map(e => e.textContent?.trim());
    expect(labels).toEqual(['SP02 — Sustainable Farming', 'SP01 — Breeding for Tomorrow', 'SP04 — Tiny']);
    expect(Array.from(el.querySelectorAll('[data-testid="pfm-sp-count"]')).map(e => e.textContent?.trim())).toEqual(['10', '5', '1']);
  });

  it('uses the mockup copy', () => {
    const { q } = render();
    expect(q('[data-testid="pfm-sp-sub"]')?.textContent?.trim()).toBe('Results already in PRMS. Click a program to filter the list.');
  });

  it('bar width is count / max count, never below 3%', () => {
    const { el } = render([...ROWS, { code: 'SP05', name: 'Sliver', synced: 1, total: 900 }, { code: 'SP06', name: 'Big', synced: 100, total: 900 }]);
    const w = (code: string) => (el.querySelector(`[data-testid="pfm-sp-row-${code}"] [data-testid="pfm-sp-synced-bar"]`) as HTMLElement).style.width;
    expect(w('SP06')).toBe('100%');
    expect(w('SP01')).toBe('5%');
    expect(w('SP05')).toBe('3%');
  });

  it('a row is a button that picks that program with its label and count', () => {
    const { el, picked } = render();
    const btn = el.querySelector('[data-testid="pfm-sp-open-SP02"]') as HTMLButtonElement;
    expect(btn.tagName).toBe('BUTTON');
    btn.click();
    expect(picked).toEqual([{ kind: 'sp', value: 'SP02', label: 'SP02 — Sustainable Farming', count: 10 }]);
  });

  it('the selected program is highlighted and aria-pressed, then not once the input is cleared', () => {
    const { fixture, el } = render();
    const btn = (code: string) => el.querySelector(`[data-testid="pfm-sp-open-${code}"]`) as HTMLElement;
    expect(btn('SP02').getAttribute('aria-pressed')).toBe('false');
    fixture.componentRef.setInput('selected', { kind: 'sp', value: 'SP02', label: 'x', count: 10 });
    fixture.detectChanges();
    expect(btn('SP02').getAttribute('aria-pressed')).toBe('true');
    expect(btn('SP02').className).toContain('bg-[var(--ac-pfm-info-bg)]');
    expect(btn('SP01').getAttribute('aria-pressed')).toBe('false');
    fixture.componentRef.setInput('selected', null);
    fixture.detectChanges();
    expect(btn('SP02').getAttribute('aria-pressed')).toBe('false');
  });

  it('a type filter with the same value does not highlight a program', () => {
    const { fixture, el } = render();
    fixture.componentRef.setInput('selected', { kind: 'type', value: 'SP02', label: 'x', count: 1 } as unknown as PfmSentFilter);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pfm-sp-open-SP02"]')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('with nothing in PRMS shows the shared "Nothing yet" state', () => {
    const { q } = render([ROWS[2]]);
    expect(q('[data-testid="pfm-empty-state"]')?.textContent?.trim()).toBe('Nothing yet');
  });
});
