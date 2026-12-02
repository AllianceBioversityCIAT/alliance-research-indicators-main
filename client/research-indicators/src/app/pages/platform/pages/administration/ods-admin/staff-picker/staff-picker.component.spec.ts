import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AutoComplete } from 'primeng/autocomplete';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ApiService } from '@shared/services/api.service';
import { StaffPickerComponent, StaffPickerPerson } from './staff-picker.component';

// @akili-spec institutional-performance/strategy-framework T-15 — R-STF-004 AC.1–AC.2, NFR-STF-004.
// KZ-015: type into the combobox, advance the debounce, then select and click reorder.
// KZ-017: jsdom cannot prove the focus ring, contrast, or a real Tab into the listbox.

const ok = <T>(data: T): MainResponse<T> =>
  ({ data, status: 200, description: 'ok', timestamp: '', path: '', successfulRequest: true }) as MainResponse<T>;

const IDRIS: StaffPickerPerson = { carnet: 'IJ', name: 'Idris Jones', email: 'ij@alliance.org', isActiveStaff: true };
const PHILIPPE: StaffPickerPerson = { carnet: 'PA', name: 'Philippe Attey', email: 'pa@alliance.org', isActiveStaff: false };

describe('StaffPickerComponent', () => {
  let fixture: ComponentFixture<StaffPickerComponent>;
  let api: { GET_StrategyFrameworkStaff: jest.Mock };
  let originalMatchMedia: PropertyDescriptor | undefined;

  const chips = () => Array.from(fixture.nativeElement.querySelectorAll('[data-testid="staff-chip"]')) as HTMLElement[];
  const input = () => fixture.nativeElement.querySelector('#staffPickerInput') as HTMLInputElement;

  beforeAll(() => {
    // jsdom has no matchMedia; PrimeNG's overlay probes it when the suggestion list opens.
    originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn()
      }))
    });
  });

  afterAll(() => {
    if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    else delete (window as Partial<Window>).matchMedia;
  });

  beforeEach(async () => {
    api = { GET_StrategyFrameworkStaff: jest.fn().mockResolvedValue(ok([IDRIS])) };
    await TestBed.configureTestingModule({
      imports: [StaffPickerComponent],
      providers: [provideNoopAnimations(), { provide: ApiService, useValue: api }]
    }).compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
    document.querySelectorAll('.p-autocomplete-overlay').forEach(node => node.remove());
  });

  const mount = (people: StaffPickerPerson[] = []) => {
    fixture = TestBed.createComponent(StaffPickerComponent);
    fixture.componentRef.setInput('people', people);
    fixture.detectChanges();
  };

  // Framework (element-panel) uses the picker with the defaults: its look must not move (blast-radius rule, owner-approved).
  describe('default inputs (Framework): unchanged', () => {
    it('renders the plain label, the generic hint and the original placeholder, with none of the KPI opt-ins', () => {
      mount();
      const label = fixture.nativeElement.querySelector('label') as HTMLElement;
      expect(label.textContent?.trim()).toBe('Responsibles'); // a trailing collapsible space after the text renders nothing
      expect(label.querySelector('span')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="staff-hint"]')?.textContent?.trim()).toBe(
        'Search by name or email. At least 2 characters. Active staff only, up to 20.'
      );
      expect(input().getAttribute('placeholder')).toBe('Search staff by name or email');
      expect(fixture.nativeElement.querySelector('[data-testid="staff-search-icon"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('.staff-picker--kpi')).toBeNull();
      expect(fixture.nativeElement.querySelector('.staff-picker__box--empty')).toBeNull();
    });

    it('still renders the autocomplete and its input, whatever wraps them', () => {
      mount();
      expect(fixture.nativeElement.querySelector('p-autocomplete')).not.toBeNull();
      expect(input()).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.pi-history')).toBeNull();
    });
  });

  describe('KPI editor opt-ins (visual rework A3)', () => {
    const mountKpi = (inputs: Record<string, unknown>) => {
      fixture = TestBed.createComponent(StaffPickerComponent);
      Object.entries({ inputId: 'kpiOwnerPicker', label: 'KPI owner', ...inputs }).forEach(([key, value]) =>
        fixture.componentRef.setInput(key, value)
      );
      fixture.detectChanges();
    };
    const labelText = () => (fixture.nativeElement.querySelector('label') as HTMLElement).textContent?.replace(/\s+/g, ' ').trim();

    it('adds the red * and the aside, with a space after the *', () => {
      mountKpi({ required: true, labelAside: '· accountable for the result' });
      expect(labelText()).toBe('KPI owner * · accountable for the result');
      expect(fixture.nativeElement.querySelector('label .text-red-500')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('takes its own hint (and test id), or hides the hint with an empty string', () => {
      mountKpi({ hint: 'Reports progress each year in Report KPIs.', hintTestId: 'custodian-hint' });
      expect(fixture.nativeElement.querySelector('[data-testid="custodian-hint"]')?.textContent?.trim()).toBe(
        'Reports progress each year in Report KPIs.'
      );
      expect(fixture.nativeElement.querySelector('[data-testid="staff-hint"]')).toBeNull();
      fixture.componentRef.setInput('hint', '');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.ods-field__hint')).toBeNull();
    });

    it('puts a history icon before the hint when asked', () => {
      mountKpi({ hint: 'In the tracking tool: x', hintIcon: 'pi pi-history' });
      expect(fixture.nativeElement.querySelector('.ods-field__hint i.pi-history')).not.toBeNull();
    });

    it('shows the search icon inside the box and the given placeholder', () => {
      mountKpi({ searchIcon: true, placeholder: 'Search Alliance staff by name or email' });
      expect(fixture.nativeElement.querySelector('.staff-picker__box [data-testid="staff-search-icon"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.staff-picker--kpi')).not.toBeNull();
      expect((fixture.nativeElement.querySelector('#kpiOwnerPicker') as HTMLInputElement).getAttribute('placeholder')).toBe(
        'Search Alliance staff by name or email'
      );
    });

    it('marks only the box amber when empty, not the label or the hint', () => {
      mountKpi({ empty: true, required: true });
      expect(fixture.nativeElement.querySelector('.staff-picker__box--empty')).not.toBeNull();
      expect((fixture.nativeElement.querySelector('label') as HTMLElement).className).toBe('label');
      expect((fixture.nativeElement.querySelector('.ods-field__hint') as HTMLElement).closest('.staff-picker__box--empty')).toBeNull();
    });
  });

  it('takes its label from the `label` input and names the chip list after it (T-16, R-KPI-011)', () => {
    fixture = TestBed.createComponent(StaffPickerComponent);
    fixture.componentRef.setInput('inputId', 'kpiOwnerPicker');
    fixture.componentRef.setInput('label', 'Owner(s)');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('label[for="kpiOwnerPicker"]')?.textContent?.trim()).toBe('Owner(s)');
    expect(fixture.nativeElement.querySelector('ul.staff-picker__chips')?.getAttribute('aria-label')).toBe('Selected owner(s)');
  });

  it('labels the combobox, waits 300ms, and does not search under 2 characters', fakeAsync(() => {
    mount();
    const field = input();
    expect(field.getAttribute('role')).toBe('combobox');
    expect(fixture.nativeElement.querySelector('label[for="staffPickerInput"]')?.classList.contains('label')).toBe(true);
    expect(fixture.nativeElement.querySelector('label[for="staffPickerInput"]')?.textContent?.trim()).toBe('Responsibles');
    expect(fixture.nativeElement.querySelector('[data-testid="staff-hint"]')?.classList.contains('ods-field__hint')).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="staff-hint"]')?.textContent).toContain('At least 2 characters');

    field.value = 'I';
    field.dispatchEvent(new Event('input'));
    tick(300);
    expect(api.GET_StrategyFrameworkStaff).not.toHaveBeenCalled();

    field.value = 'Id';
    field.dispatchEvent(new Event('input'));
    tick(299);
    expect(api.GET_StrategyFrameworkStaff).not.toHaveBeenCalled();
    tick(1);
    expect(api.GET_StrategyFrameworkStaff).toHaveBeenCalledTimes(1);
    expect(api.GET_StrategyFrameworkStaff).toHaveBeenCalledWith('Id');
  }));

  // @akili-spec institutional-performance/institutional-indicators T-14 — D-KPI-12, P-12, P-31.
  it('defaults the input, label and hint ids so the element panel keeps its ids', () => {
    mount();
    expect(input().getAttribute('aria-describedby')).toBe('staffPickerInputHint');
    expect(fixture.nativeElement.querySelector('label')?.id).toBe('staffPickerInputLabel');
    expect(fixture.nativeElement.querySelector('[data-testid="staff-hint"]')?.id).toBe('staffPickerInputHint');
  });

  it('two instances on one page get distinct input, label and hint ids, each wired to its own hint', () => {
    const owner = TestBed.createComponent(StaffPickerComponent);
    owner.componentRef.setInput('inputId', 'kpiOwnerPicker');
    owner.detectChanges();
    const custodian = TestBed.createComponent(StaffPickerComponent);
    custodian.componentRef.setInput('inputId', 'kpiCustodianPicker');
    custodian.detectChanges();
    document.body.append(owner.nativeElement, custodian.nativeElement);
    try {
      const ids = Array.from(document.querySelectorAll('[id]')).map(node => node.id);
      const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
      expect(duplicates).toEqual([]);
      for (const [fixtureOf, base] of [
        [owner, 'kpiOwnerPicker'],
        [custodian, 'kpiCustodianPicker']
      ] as const) {
        const root = fixtureOf.nativeElement as HTMLElement;
        const field = root.querySelector(`#${base}`) as HTMLInputElement;
        expect(field).not.toBeNull();
        expect(field.getAttribute('aria-describedby')).toBe(`${base}Hint`);
        expect(root.querySelector(`#${base}Hint`)).not.toBeNull();
        expect(root.querySelector(`label[for="${base}"]`)?.id).toBe(`${base}Label`);
      }
    } finally {
      owner.destroy();
      custodian.destroy();
    }
  });

  it('adds only a server hit, with name and email, and never a typed string', fakeAsync(() => {
    api.GET_StrategyFrameworkStaff.mockResolvedValue(
      ok([IDRIS, { carnet: 'OLD', name: 'Old Staff', email: 'old@alliance.org', isActiveStaff: false }])
    );
    mount();
    const field = input();
    field.value = 'Id';
    field.dispatchEvent(new Event('input'));
    tick(300);
    fixture.detectChanges();

    const auto = fixture.debugElement.query(By.directive(AutoComplete)).componentInstance as AutoComplete;
    const offered = (auto.suggestions ?? []) as StaffPickerPerson[];
    expect(offered.map(person => person.name)).toEqual(['Idris Jones']);

    auto.onOptionSelect(new Event('click'), IDRIS);
    fixture.detectChanges();
    expect(chips().map(chip => chip.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Idris Jones ij@alliance.org']);

    auto.onOptionSelect(new Event('click'), { carnet: 'ZZ', name: 'Not On The Server', email: 'no@alliance.org' });
    fixture.detectChanges();
    expect(chips().map(chip => chip.textContent)).not.toEqual(expect.arrayContaining([expect.stringContaining('Not On The Server')]));

    field.value = 'Nope';
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(chips()).toHaveLength(1);
    expect(chips()[0].textContent).not.toContain('Nope');
  }));

  it('tags an inactive responsible and reorders with labelled buttons', () => {
    mount([IDRIS, PHILIPPE]);

    const inactive = fixture.nativeElement.querySelector('[data-testid="staff-inactive"]');
    expect(inactive?.textContent?.trim()).toBe('inactive');
    expect(chips()[0].querySelector('.staff-picker__identity')?.getAttribute('title')).toBe('Idris Jones ij@alliance.org');
    expect(chips()[1].querySelector('.staff-picker__identity')?.getAttribute('title')).toBe('Philippe Attey pa@alliance.org');
    expect(chips()[1].textContent).toContain('Philippe Attey');
    expect(fixture.nativeElement.querySelector('[aria-label="Move Idris Jones up"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Move Philippe Attey down"]')).not.toBeNull();

    (fixture.nativeElement.querySelector('[aria-label="Move Idris Jones down"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(chips()[0].textContent).toContain('Philippe Attey');
    expect(chips()[1].textContent).toContain('Idris Jones');
    expect(chips()[0].querySelector('[data-testid="staff-inactive"]')).not.toBeNull();
  });
});
