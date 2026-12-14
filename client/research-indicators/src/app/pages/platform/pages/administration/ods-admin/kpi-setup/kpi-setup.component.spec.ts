import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Select } from 'primeng/select';
import { By } from '@angular/platform-browser';
import { FrameworkContext } from '@shared/interfaces/strategy-framework.interface';
import { KpiContext } from '@shared/interfaces/institutional-kpis.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ApiService } from '@shared/services/api.service';
import { FRAMEWORK_VIEW, yearView } from '../../../../../../testing/kpi-list.fixtures';
import KpiSetupComponent from './kpi-setup.component';
import { KpiSetupStateService } from './kpi-setup-state.service';

// @akili-spec institutional-performance/institutional-indicators T-14 — R-KPI-017, R-KPI-018, R-KPI-024.
// The page is driven by DOM events (input, blur, Enter), not by calling the service.
// KZ-017: jsdom cannot judge layout, colour or the header's wrapping at narrow widths.

const ok = <T>(data: T): MainResponse<T> =>
  ({ data, status: 200, description: 'ok', timestamp: '', path: '', successfulRequest: true }) as MainResponse<T>;

const FRAMEWORK: FrameworkContext = {
  currentYear: 2026,
  defaultPortfolioId: 2,
  portfolios: [
    { id: 1, name: 'Portfolio 1', startYear: 2020, endYear: 2021, configured: false },
    { id: 2, name: 'Portfolio 2', startYear: 2026, endYear: 2030, configured: true }
  ]
};

const KPI_CONTEXT: KpiContext = {
  currentYear: 2026,
  startYear: 2026,
  endYear: 2030,
  defaultYear: 2026,
  reportingYear: 2026,
  years: [
    { year: 2026, count: 67, phase: 'reporting' },
    { year: 2027, count: 0, phase: 'planning' }
  ]
};

describe('KpiSetupComponent', () => {
  let fixture: ComponentFixture<KpiSetupComponent>;
  let api: {
    GET_StrategyFrameworkContext: jest.Mock;
    GET_InstitutionalKpiContext: jest.Mock;
    GET_StrategyFramework: jest.Mock;
    GET_InstitutionalKpiYear: jest.Mock;
    PUT_InstitutionalKpiDeadline: jest.Mock;
  };

  const el = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  const deadlineInput = () => el('deadline-input') as HTMLInputElement;
  // Several awaited API calls chain behind ngOnInit; a macrotask turn drains every pending microtask.
  const flush = async (target: ComponentFixture<KpiSetupComponent> = fixture) => {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      target.detectChanges();
    }
  };

  beforeEach(async () => {
    api = {
      GET_StrategyFrameworkContext: jest.fn().mockResolvedValue(ok(FRAMEWORK)),
      GET_InstitutionalKpiContext: jest.fn().mockResolvedValue(ok(KPI_CONTEXT)),
      GET_StrategyFramework: jest.fn().mockResolvedValue(ok(FRAMEWORK_VIEW)),
      GET_InstitutionalKpiYear: jest.fn().mockResolvedValue(ok(yearView(2026, 'end of February 2027 (to be confirmed)'))),
      PUT_InstitutionalKpiDeadline: jest.fn().mockResolvedValue(ok({ text: 'March 2027' }))
    };
    await TestBed.configureTestingModule({
      imports: [KpiSetupComponent],
      providers: [provideNoopAnimations(), { provide: ApiService, useValue: api }]
    }).compileComponents();
    fixture = TestBed.createComponent(KpiSetupComponent);
    fixture.detectChanges();
    await flush();
  });

  afterEach(() => {
    fixture.destroy();
    document.querySelectorAll('.p-select-overlay').forEach(node => node.remove());
  });

  it('renders the eyebrow, the title with the selected year and the subtitle', () => {
    expect(el('eyebrow')?.textContent?.trim()).toBe('ADMIN · ODS');
    expect(el('page-title')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Alliance KPI setup · Institutional Objectives 2026');
    expect(el('page-subtitle')?.textContent).toContain('Strategic KPIs');
  });

  it('places the History button in the header actions', () => {
    const button = el('header-actions')?.querySelector('[data-testid="history-button"]');
    expect(button).not.toBeNull();
    expect(button?.textContent).toContain('History');
  });

  it('shows the portfolio and year selectors on their defaults, the year labelled "<Y> · <n> KPIs"', () => {
    const selects = fixture.debugElement.queryAll(By.directive(Select)).map(debug => debug.componentInstance as Select);
    // Portfolio and Year are projected first onto the find row; the eight filter selects follow (T-15, T-12 adds Status).
    expect(selects).toHaveLength(10);
    const labels = Array.from(fixture.nativeElement.querySelectorAll('.p-select-label'))
      .slice(0, 2)
      .map(node => (node as HTMLElement).textContent?.trim());
    expect(labels).toEqual(['Portfolio 2 · 2026–2030', '2026 · 67 KPIs']);
    expect(selects[1].options?.map((option: { label: string }) => option.label)).toEqual(['2026 · 67 KPIs', '2027 · 0 KPIs']);
  });

  it('shows the deadline row with its label, helper and the saved text', () => {
    expect(el('deadline-row')?.querySelector('label')?.textContent?.trim()).toBe('Reporting deadline 2026');
    expect(el('deadline-hint')?.textContent?.trim()).toBe('Shown to departments in Report KPIs');
    expect(deadlineInput().value).toBe('end of February 2027 (to be confirmed)');
    expect(deadlineInput().getAttribute('aria-describedby')).toBe('kpiDeadlineHint');
    expect(deadlineInput().maxLength).toBe(200);
  });

  it('saves the deadline on blur', async () => {
    const field = deadlineInput();
    field.value = 'March 2027';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
    await flush();
    expect(api.PUT_InstitutionalKpiDeadline).toHaveBeenCalledWith({ portfolioId: 2, year: 2026, text: 'March 2027' });
    expect(deadlineInput().value).toBe('March 2027');
  });

  it('saves the deadline on Enter, and the blur that follows does not send a second request', async () => {
    const field = deadlineInput();
    field.value = 'March 2027';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    field.dispatchEvent(new Event('blur'));
    await flush();
    expect(api.PUT_InstitutionalKpiDeadline).toHaveBeenCalledTimes(1);
  });

  it('does not save an unchanged deadline on blur', async () => {
    deadlineInput().dispatchEvent(new Event('blur'));
    await flush();
    expect(api.PUT_InstitutionalKpiDeadline).not.toHaveBeenCalled();
  });

  it('shows a save failure under the field and keeps what was typed', async () => {
    api.PUT_InstitutionalKpiDeadline.mockResolvedValue({
      data: undefined,
      status: 409,
      successfulRequest: false,
      errorDetail: { description: 'Another change is in progress, try again' }
    });
    const field = deadlineInput();
    field.value = 'March 2027';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
    await flush();
    expect(el('deadline-error')?.textContent?.trim()).toBe('Another change is in progress, try again');
    expect(deadlineInput().value).toBe('March 2027');
  });

  it('changing the year through the select reloads that year and shows its title and deadline', async () => {
    api.GET_InstitutionalKpiYear.mockResolvedValue(ok(yearView(2027, null)));
    const state = TestBed.inject(KpiSetupStateService);
    const yearSelect = fixture.debugElement.queryAll(By.directive(Select))[1].componentInstance as Select;
    yearSelect.onChange.emit({ originalEvent: new Event('change'), value: 2027 });
    await flush();
    expect(state.year()).toBe(2027);
    expect(el('page-title')?.textContent).toContain('2027');
    expect(el('deadline-row')?.querySelector('label')?.textContent?.trim()).toBe('Reporting deadline 2027');
    expect(deadlineInput().value).toBe('');
  });
});

describe('KpiSetupComponent load failure', () => {
  it('shows the error and a Retry that reloads', async () => {
    const api = {
      GET_StrategyFrameworkContext: jest
        .fn()
        .mockResolvedValueOnce({ data: undefined, status: 500, successfulRequest: false, errorDetail: 'Server down' })
        .mockResolvedValue(ok(FRAMEWORK)),
      GET_InstitutionalKpiContext: jest.fn().mockResolvedValue(ok(KPI_CONTEXT)),
      GET_StrategyFramework: jest.fn().mockResolvedValue(ok(FRAMEWORK_VIEW)),
      GET_InstitutionalKpiYear: jest.fn().mockResolvedValue(ok(yearView(2026, null))),
      PUT_InstitutionalKpiDeadline: jest.fn()
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [KpiSetupComponent],
      providers: [provideNoopAnimations(), { provide: ApiService, useValue: api }]
    }).compileComponents();
    const fixture = TestBed.createComponent(KpiSetupComponent);
    fixture.detectChanges();
    const settle = async () => {
      for (let turn = 0; turn < 3; turn++) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        fixture.detectChanges();
      }
    };
    await settle();
    expect(fixture.nativeElement.querySelector('[data-testid="error-state"]')?.textContent).toContain('Server down');
    (fixture.nativeElement.querySelector('[data-testid="retry-button"] button') as HTMLButtonElement).click();
    await settle();
    expect(fixture.nativeElement.querySelector('[data-testid="error-state"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="page-title"]')?.textContent).toContain('2026');
    fixture.destroy();
  });
});
