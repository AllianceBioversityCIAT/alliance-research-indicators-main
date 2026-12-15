import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EvidenceEditorComponent } from './evidence-editor.component';
import { EvidenceDraft, emptyEvidence } from './evidence.util';

// @akili-spec institutional-performance/kpi-reporting T-23 — R-RPT-023, design §9. jsdom cannot judge colour (KZ-017): the token colour is gated by axe in e2e.
describe('EvidenceEditorComponent (T-23)', () => {
  let fixture: ComponentFixture<EvidenceEditorComponent>;
  const drafts: EvidenceDraft[] = [{ id: 5, url: 'https://example.org/a', label: 'Report' }, emptyEvidence()];

  const mount = (locked = false) => {
    fixture = TestBed.createComponent(EvidenceEditorComponent);
    fixture.componentRef.setInput('drafts', drafts);
    fixture.componentRef.setInput('locked', locked);
    fixture.detectChanges();
  };
  const all = (id: string) => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [EvidenceEditorComponent], providers: [provideNoopAnimations()] }).compileComponents();
  });
  afterEach(() => fixture.destroy());

  it('draws one compact row per link: heading, note, no helper line, no per-link title', () => {
    mount();
    expect(fixture.nativeElement.querySelector('h3')?.textContent?.trim()).toBe('Evidence');
    expect(all('evidence-note')).toHaveLength(1);
    expect(all('evidence-intro')).toHaveLength(0);
    expect(all('evidence-title')).toHaveLength(0);
    expect(all('evidence-item')).toHaveLength(2);
    expect(fixture.nativeElement.querySelectorAll('.evidence-editor__row i.pi-link[aria-hidden="true"]')).toHaveLength(2);
  });

  it('numbers the Remove buttons and the new row inputs with unique accessible names, and removes on click', () => {
    mount();
    const buttons = all('evidence-remove');
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['Remove evidence link 1', 'Remove evidence link 2']);
    expect(all('evidence-url-input')[0].getAttribute('aria-label')).toBe('Link address 2');
    expect(all('evidence-label-input')[0].getAttribute('aria-label')).toBe('Link label 2');
    expect(all('evidence-url-input')[0].getAttribute('placeholder')).toBe('https://');
    expect(all('evidence-label-input')[0].getAttribute('placeholder')).toBe('Label (optional)');
    buttons[1].click();
    fixture.detectChanges();
    expect(all('evidence-item')).toHaveLength(1);
  });

  it('wires the invalid-URL error to its input with aria-invalid and aria-describedby', () => {
    fixture = TestBed.createComponent(EvidenceEditorComponent);
    fixture.componentRef.setInput('drafts', [emptyEvidence()]);
    fixture.componentRef.setInput('errors', [{ url: 'Enter the link address.' }]);
    fixture.detectChanges();
    const input = all('evidence-url-input')[0];
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('evidenceUrlError0');
    expect(fixture.nativeElement.querySelector('#evidenceUrlError0')?.textContent).toContain('Enter the link address.');
  });

  it('draws Add link as a plain "Add link" button', () => {
    mount();
    expect(all('evidence-add')[0].textContent?.trim()).toBe('Add link');
  });

  it('opens a stored link in a new tab with rel="noopener noreferrer"', () => {
    mount();
    const link = all('evidence-link')[0];
    expect(link.getAttribute('href')).toBe('https://example.org/a');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('locked draws the links with the same rel and no controls', () => {
    mount(true);
    expect(all('evidence-link')[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(all('evidence-add')).toHaveLength(0);
    expect(all('evidence-remove')).toHaveLength(0);
  });
});
