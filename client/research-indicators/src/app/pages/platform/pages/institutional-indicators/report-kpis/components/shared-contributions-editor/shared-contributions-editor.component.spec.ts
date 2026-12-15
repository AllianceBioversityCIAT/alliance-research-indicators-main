import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { UNIT_TREE } from '../../../../../../../testing/kpi-units.fixtures';
import { SharedContributionsEditorComponent } from './shared-contributions-editor.component';
import { emptyDraft } from './shared-contributions.util';

// @akili-spec institutional-performance/kpi-reporting T-20a — NFR-RPT-004. jsdom cannot judge colour (KZ-017): the contrast fix is asserted as the
// hook it hangs on (the class the token colour is bound to); the ratio itself is gated by e2e/a11y-shared.spec.ts under axe.
describe('SharedContributionsEditorComponent (T-20a)', () => {
  let fixture: ComponentFixture<SharedContributionsEditorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SharedContributionsEditorComponent], providers: [provideNoopAnimations()] }).compileComponents();
    fixture = TestBed.createComponent(SharedContributionsEditorComponent);
    fixture.componentRef.setInput('year', 2026);
    fixture.componentRef.setInput('options', UNIT_TREE);
    fixture.componentRef.setInput('drafts', [emptyDraft(), emptyDraft()]);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('draws one danger Remove button per entry with a numbered accessible name and the token-colour hook', () => {
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button.shared-editor__remove.p-button-danger')) as HTMLElement[];
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['Remove shared contribution 1', 'Remove shared contribution 2']);
  });

  it('gives each picker its own input id, tied to its visible label', () => {
    const input = fixture.nativeElement.querySelector('[id="sharedUnits1"]') as HTMLElement;
    expect(input).not.toBeNull();
    expect(fixture.nativeElement.querySelector('label[for="sharedUnits1"]')?.textContent).toContain('Units involved');
  });
});
