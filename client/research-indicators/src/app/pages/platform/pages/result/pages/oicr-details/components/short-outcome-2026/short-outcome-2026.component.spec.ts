import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, WritableSignal } from '@angular/core';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ShortOutcome2026Component } from './short-outcome-2026.component';
import { CacheService } from '@shared/services/cache/cache.service';
import { PatchOicr } from '@shared/interfaces/oicr-creation.interface';
import { QuantificationItemData } from '@components/quantification-item/quantification-item.component';

const baseBody = (extra: Partial<PatchOicr> = {}): PatchOicr =>
  ({
    oicr_internal_code: '',
    tagging: { tag_id: 0 },
    outcome_impact_statement: '',
    short_outcome_impact_statement: '',
    sharepoint_link: '',
    maturity_level_id: 0,
    link_result: { external_oicr_id: 0 },
    for_external_use: false,
    for_external_use_description: '',
    ...extra
  }) as PatchOicr;

describe('ShortOutcome2026Component', () => {
  let fixture: ComponentFixture<ShortOutcome2026Component>;
  let component: ShortOutcome2026Component;
  let body: WritableSignal<PatchOicr>;

  const text = (sel: string) => (fixture.nativeElement as HTMLElement).querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const q4 = () => (fixture.nativeElement as HTMLElement).querySelector('#outcome-achieved') as HTMLTextAreaElement;
  const flush = () => {
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();
  };

  const setup = (initial: Partial<PatchOicr> = {}, quants: QuantificationItemData[] = [], disabled = false) => {
    TestBed.configureTestingModule({
      imports: [ShortOutcome2026Component, HttpClientTestingModule]
    });
    TestBed.inject(CacheService).currentResultIsLoading.set(false);
    body = signal(baseBody(initial));
    fixture = TestBed.createComponent(ShortOutcome2026Component);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('body', body);
    fixture.componentRef.setInput('quantifications', quants);
    fixture.componentRef.setInput('disabled', disabled);
    flush();
  };

  afterEach(() => TestBed.resetTestingModule());

  it('renders the helper paragraph, the four questions and the 25-word counters on Q1-Q3', () => {
    setup();
    const html = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text('[data-testid="short-outcome-helper"]')).toContain('This summary appears on the first page of the OICR published on CGSpace');
    expect(html).toContain('What was the problem?');
    expect(html).toContain("What was the Alliance's solution?");
    expect(html).toContain('Who benefited from the reported change?');
    expect(html).toContain('What outcome or impact was achieved?');
    const counters = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('app-word-counter')).map(c => c.textContent?.replace(/\s+/g, ' ').trim());
    expect(counters.filter(c => c === 'Words used: 0/25')).toHaveLength(3);
    expect(counters).toContain('Words used: 0');
  });

  it('Q1 counter counts words, and turns red over 25', () => {
    setup({ problem_statement: 'one two three' });
    const counters = (fixture.nativeElement as HTMLElement).querySelectorAll('app-word-counter');
    expect(counters[0].textContent?.replace(/\s+/g, ' ').trim()).toBe('Words used: 3/25');

    body.update(b => ({ ...b, problem_statement: Array.from({ length: 26 }, (_, i) => 'w' + i).join(' ') }));
    flush();
    const over = (fixture.nativeElement as HTMLElement).querySelectorAll('app-word-counter')[0];
    expect(over.textContent?.replace(/\s+/g, ' ').trim()).toBe('Words used: 26/25');
    expect((over.querySelector('span span:last-child') as HTMLElement).style.color).toMatch(/rgb\(207, 8, 8\)|#cf0808/i);
  });

  it('marks the questions required while empty', () => {
    setup();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('This field is required');
    expect(text('[data-testid="q4-required"]')).toContain('This field is required');
  });

  it('Q4 required state uses the same warning colour as the other questions', () => {
    setup();
    const message = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="q4-required"]') as HTMLElement;
    expect(message.className).toContain('text-[var(--ac-warning-1)]');
    expect(message.className).not.toContain('orange');
    expect((fixture.nativeElement as HTMLElement).querySelector('#outcome-achieved')!.getAttribute('style')).not.toContain('orange');
  });

  describe('Q4 is the Actual count narratives only', () => {
    const quants: QuantificationItemData[] = [
      { number: 20, unit: 'Community Members', unit_macro_category: 'Individuals', comments: '20 community members trained in seed saving' },
      { number: null, unit: '', comments: '   ' },
      { number: 1500, unit: 'Cooperatives', unit_macro_category: 'Organizations', comments: '' },
      { number: 45, unit: 'Adoption Rate', unit_macro_category: 'Performance Metrics & Indicators', comments: '45% of farmers adopted the new variety' }
    ];
    const expected = ['20 community members trained in seed saving', '45% of farmers adopted the new variety'].join('\n');

    it('writes only the narrative of each row, one per line, without number, unit or category; rows without one are skipped', () => {
      setup({}, quants);
      expect(body().outcome_achieved).toBe(expected);
      expect(body().outcome_achieved_edited).toBe(false);
      expect(q4().value).toBe(expected);
      expect(q4().value).not.toContain('Individuals');
      expect(q4().value).not.toContain('Cooperatives');
      expect(text('[data-testid="q4-sources"]')).toContain('Taken from:');
      expect(text('[data-testid="q4-sources"]')).toContain('ACTUAL COUNT # 1 · Community Members');
      expect(text('[data-testid="q4-sources"]')).toContain('ACTUAL COUNT # 4 · Adoption Rate');
      expect(text('[data-testid="q4-sources"]')).not.toContain('ACTUAL COUNT # 3');
      expect(text('[data-testid="q4-note"]')).toContain('Taken from the narrative of each measure');
    });

    it('the field is disabled, so the user cannot type in it, and there is no Restore', () => {
      setup({}, quants);
      expect(q4().disabled).toBe(true);
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="q4-restore"]')).toBeNull();
    });

    it('keeps following the narratives (transition: starts empty, then narratives arrive and change)', () => {
      setup({}, []);
      expect(body().outcome_achieved ?? '').toBe('');
      expect(text('[data-testid="q4-note"]')).toContain('This answer fills in by itself');
      fixture.componentRef.setInput('quantifications', quants);
      flush();
      expect(body().outcome_achieved).toBe(expected);
      fixture.componentRef.setInput('quantifications', [{ number: 3, unit: 'Farmers', comments: 'Only this narrative' }]);
      flush();
      expect(body().outcome_achieved).toBe('Only this narrative');
    });

    it('a number and unit without a narrative leave Q4 empty and required', () => {
      setup({}, [{ number: 10, unit: 'Farmers', comments: '' }]);
      expect(body().outcome_achieved ?? '').toBe('');
      expect(text('[data-testid="q4-required"]')).toContain('This field is required');
    });

    it('a saved hand-edited answer is replaced by the narratives and the edited flag cleared', () => {
      setup({ outcome_achieved: 'My own words', outcome_achieved_edited: true }, quants);
      expect(body().outcome_achieved).toBe(expected);
      expect(body().outcome_achieved_edited).toBe(false);
    });

    it('does not touch the body when disabled (external result / non-editable status)', () => {
      setup({ outcome_achieved: 'saved' }, quants, true);
      expect(body().outcome_achieved).toBe('saved');
      expect(q4().value).toBe('saved');
    });
  });
});
