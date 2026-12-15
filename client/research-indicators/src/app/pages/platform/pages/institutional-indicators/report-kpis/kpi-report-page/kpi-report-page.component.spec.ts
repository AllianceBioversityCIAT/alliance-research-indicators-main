import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Select } from 'primeng/select';
import { KpiReport, KpiReportPage, KpiStructureUnit, PageReport, ReportContext } from '@shared/interfaces/kpi-reporting.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ActionsService } from '@shared/services/actions.service';
import { ApiService } from '@shared/services/api.service';
import { KpiUnitPickerComponent } from '../../../administration/ods-admin/kpi-setup/components/kpi-unit-picker/kpi-unit-picker.component';
import KpiReportPageComponent from './kpi-report-page.component';

// @akili-spec institutional-performance/kpi-reporting T-15 — R-RPT-013, 014, 015; R-RPT-008 admin-edit UI; R-RPT-005 AC.2, R-RPT-006 AC.1,
// R-RPT-007 client halves. Every test feeds an R0 context and an R2 response and asserts the rendered DOM (KZ-001); the transitions
// (Save -> R3 -> last-saved line, Submit -> 400 -> single message, Save -> 409 -> Reload) are arranged, not preset (KZ-015).

const ok = <T>(data: T): MainResponse<T> =>
  ({ data, status: 200, description: 'ok', timestamp: '', path: '', successfulRequest: true }) as MainResponse<T>;
const failure = (status: number, errorDetail: unknown) => ({ status, successfulRequest: false, errorDetail }) as unknown as MainResponse<KpiReport>;

const COUNT = { id: 5, code: 'COUNT', label: 'Number', metadata: { value_type: 'integer', min: 0 } };
const PERCENT = { id: 6, code: 'PCT', label: 'Percentage', metadata: { value_type: 'percent', min: 0, max: 100, decimals: 2 } };
const YES_NO = { id: 7, code: 'YN', label: 'Yes/No', metadata: { value_type: 'boolean' } };

const context = (over: Partial<ReportContext> = {}): ReportContext => ({
  reportingYear: 2026,
  open: true,
  portfolioId: 2,
  deadline: null,
  years: [{ year: 2026, state: 'OPEN' }],
  myUnits: [{ id: 1, acronym: 'BOF', name: 'Business Office' }],
  isEditor: false,
  ...over
});

const report = (over: Partial<PageReport> = {}): PageReport => ({
  id: 1,
  acronym: 'BOF',
  name: 'Business Office',
  status: 'NOT_STARTED',
  value: null,
  description: null,
  rowVersion: null,
  lastSavedAt: null,
  lastSavedBy: null,
  lastSavedCapacity: null,
  submittedAt: null,
  unitTarget: null,
  progress: null,
  canEdit: true,
  isMine: true,
  sharedContributions: [],
  evidence: [],
  ...over
});

const OTHER = (over: Partial<PageReport> = {}) => report({ id: 2, acronym: 'POD', name: 'Policy Division', isMine: false, canEdit: false, ...over });

const pageOf = (over: Partial<KpiReportPage> = {}): KpiReportPage => ({
  kpiYearId: 7,
  kpiId: 3,
  code: 'KPI-003',
  year: 2026,
  portfolioId: 2,
  statement: 'Number of policies published',
  calculationMethod: 'Count of published policies',
  area: { id: 1, code: 'A1', name: 'Impact area' },
  dimension: { id: 2, code: 'D1', name: 'Policy dimension' },
  indicator: { id: 3, code: 'I1', name: 'Policies indicator' },
  unitOfMeasure: COUNT,
  direction: { code: 'INC', label: 'Increase', lowerIsBetter: false },
  owners: [{ carnet: '1', name: 'Ana Owner' }],
  custodians: [{ carnet: '2', name: 'Carl Custodian' }],
  contributingUnits: 2,
  targetMode: 'ORGANIZATION',
  cards: {
    target: { value: 10, byUnit: null },
    progress: {
      value: 6,
      methodLine: 'Sum of submitted',
      percentOfTarget: 60,
      targetSet: true,
      reachingTarget: false,
      submitted: 1,
      total: 2,
      partial: true,
      completenessChip: 'Partial · 1 of 2 submitted',
      draft: 1,
      notStarted: 0
    }
  },
  reports: [report(), OTHER()],
  selectedUnit: { id: 1, acronym: 'BOF', name: 'Business Office', contributes: true },
  sharedWithMe: [],
  jointReporting: false,
  structure: [],
  ...over
});

// `structure` as R2 sends it, joint KPI-years only. The own unit (BOF, id 1) is in it, never in an entry; three others stay pickable
// (T-19 disqualifier: a fixture holding only the own unit could not show that excluding it leaves the rest).
const STRUCTURE: KpiStructureUnit[] = [
  { id: 1, name: 'Business Office', acronym: 'BOF', parentId: null },
  { id: 2, name: 'Policy Division', acronym: 'POD', parentId: null },
  { id: 20, name: 'Africa', acronym: null, parentId: null },
  { id: 21, name: 'Americas', acronym: null, parentId: null }
];

const saved = (over: Partial<PageReport> = {}) =>
  report({
    status: 'DRAFT',
    value: 4,
    description: 'Four policies',
    rowVersion: 3,
    lastSavedAt: '2026-10-20T12:00:00Z',
    lastSavedBy: 'Bea Member',
    lastSavedCapacity: 'UNIT',
    ...over
  });

describe('KpiReportPageComponent (T-15)', () => {
  let fixture: ComponentFixture<KpiReportPageComponent>;
  let api: Record<string, jest.Mock>;
  let actions: { showToast: jest.Mock; showGlobalAlert: jest.Mock };

  const el = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const all = (id: string) => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
  const text = (id: string) => el(id)?.textContent?.replace(/\s+/g, ' ').trim();
  const flush = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
  };
  const press = async (node: HTMLElement | null) => {
    (node instanceof HTMLButtonElement ? node : (node?.querySelector('button') as HTMLButtonElement)).click();
    await flush();
  };
  const type = async (id: string, value: string) => {
    const input = el(id) as HTMLInputElement | HTMLTextAreaElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
  };
  const pick = async (id: string, value: unknown) => {
    (fixture.debugElement.query(By.css(`[data-testid="${id}"]`)).componentInstance as Select).onChange.emit({
      originalEvent: new Event('change'),
      value
    });
    await flush();
  };

  interface Mount {
    page?: KpiReportPage;
    context?: ReportContext;
    /** Further R2 answers, one per reload. */
    next?: KpiReportPage[];
    query?: Record<string, string>;
    /** The first R2 read is refused (404), as for an unknown or Draft KPI-year. */
    failFirst?: boolean;
  }
  const mount = async (options: Mount = {}) => {
    const pages = [options.page ?? pageOf(), ...(options.next ?? [])];
    let call = 0;
    api = {
      GET_KpiReportingContext: jest.fn().mockResolvedValue(ok(options.context ?? context())),
      GET_KpiReportPage: jest.fn().mockImplementation(() => {
        if (options.failFirst && call === 0) {
          call++;
          return Promise.resolve({ status: 404, successfulRequest: false, errorDetail: { description: 'KPI year not found' } });
        }
        return Promise.resolve(ok(pages[Math.min(call++, pages.length - 1)]));
      }),
      GET_InstitutionalKpiUnits: jest.fn(),
      PUT_KpiReport: jest.fn().mockResolvedValue(ok({} as KpiReport)),
      POST_KpiReportSubmit: jest.fn().mockResolvedValue(ok({} as KpiReport)),
      POST_KpiReportReopen: jest.fn().mockResolvedValue(ok({} as KpiReport))
    };
    actions = { showToast: jest.fn(), showGlobalAlert: jest.fn() };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [KpiReportPageComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ApiService, useValue: api },
        { provide: ActionsService, useValue: actions },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ year: '2026', kpiYearId: '7' }), queryParamMap: convertToParamMap(options.query ?? {}) }
          }
        }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(KpiReportPageComponent);
    fixture.detectChanges();
    await flush();
  };

  afterEach(() => {
    fixture?.destroy();
    document.querySelectorAll('.p-select-overlay').forEach(node => node.remove());
    jest.clearAllMocks();
  });

  describe('header and cards (R-RPT-013)', () => {
    it('shows the breadcrumb, the place, the statement, the calculation, the chips and the people', async () => {
      await mount();
      expect(Array.from(el('breadcrumb')!.querySelectorAll('li')).map(li => li.textContent?.trim())).toEqual(['Report KPIs', '2026', 'KPI-003']);
      expect(el('breadcrumb')?.querySelector('a')?.getAttribute('href')).toBe('/institutional-indicators/report-kpis');
      expect(text('kpi-place')).toBe('Impact area › Policy dimension › Policies indicator');
      expect(text('kpi-title')).toBe('Number of policies published');
      expect(text('calc-text')).toBe('Count of published policies');
      expect(el('calc-fallback')).toBeNull();
      expect(text('chip-id')).toBe('KPI-003');
      expect(text('chip-unit')).toBe('Unit: Number');
      expect(text('chip-units')).toBe('2 contributing units');
      expect(text('owner')).toBe('Ana Owner');
      expect(text('custodian')).toBe('Carl Custodian');
    });

    it('shows each fallback text, in orange, when its field is empty', async () => {
      await mount({
        page: pageOf({
          calculationMethod: null,
          owners: [],
          custodians: [],
          cards: { ...pageOf().cards, target: { value: null, byUnit: null } }
        })
      });
      expect(text('calc-fallback')).toBe('Calculation not defined yet in KPI setup.');
      expect(text('owner')).toBe('Not assigned');
      expect(el('owner')?.classList).toContain('kpi-page__orange');
      expect(text('custodian')).toBe('Not assigned');
      expect(text('target-value')).toBe('Not set');
    });

    it('shows the organization target with its note, and the unit breakdown in By unit mode', async () => {
      await mount();
      expect(text('target-value')).toBe('10');
      expect(text('target-note')).toBe('Organization-wide commitment, not a department quota');
      await mount({
        page: pageOf({
          targetMode: 'BY_UNIT',
          cards: {
            ...pageOf().cards,
            target: {
              value: 7,
              byUnit: [
                { id: 1, acronym: 'AFR', name: 'Africa', unitTarget: 4 },
                { id: 2, acronym: 'AME', name: 'Americas', unitTarget: 3 }
              ]
            }
          }
        })
      });
      expect(text('target-note')).toBe('Sum of the targets of 2 units: AFR 4 · AME 3');
    });

    it('shows the server numbers on the progress card, counting no draft', async () => {
      await mount();
      expect(text('progress-value')).toBe('6');
      expect(text('progress-line')).toBe('of 10 · 60% of target');
      expect(text('progress-method')).toBe('Sum of submitted');
      expect(text('progress-counts')).toBe('1 of 2 departments submitted · 1 in draft. Drafts are not counted.');
      expect(el('progress-bar')?.getAttribute('aria-valuenow')).toBe('60');
    });

    it('reads a percentage unit as "average vs T% target"', async () => {
      await mount({
        page: pageOf({
          unitOfMeasure: PERCENT,
          cards: { ...pageOf().cards, target: { value: 80, byUnit: null }, progress: { ...pageOf().cards.progress, value: 70, percentOfTarget: 88 } }
        })
      });
      expect(text('progress-line')).toBe('average vs 80% target');
      expect(text('progress-value')).toBe('70%');
    });

    // Falsifier 1: computing Partial on the client from the reports would read "Partial" here (a local Draft). The server says Complete.
    it('shows the server completeness chip as is: Complete over a report whose local status is Draft', async () => {
      const complete = pageOf({
        reports: [saved(), OTHER({ status: 'SUBMITTED', value: 2 })],
        cards: {
          ...pageOf().cards,
          progress: { ...pageOf().cards.progress, partial: false, submitted: 2, total: 2, draft: 0, completenessChip: 'Complete · 2 of 2' }
        }
      });
      await mount({ page: complete });
      expect(text('form-status')).toBe('Draft');
      expect(text('completeness-chip')).toBe('Complete · 2 of 2');
    });

    it('shows the Partial chip text the server sends', async () => {
      await mount();
      expect(text('completeness-chip')).toBe('Partial · 1 of 2 submitted');
    });
  });

  describe("my department's report: one branch per state (R-RPT-014)", () => {
    it('Not started, unit member: empty form, hint, Save draft and Submit, no last-saved line, no unit-target line', async () => {
      await mount();
      expect(text('form-title')).toBe('My department’s report');
      expect(text('form-status')).toBe('Not started');
      expect((el('value-input') as HTMLInputElement).value).toBe('');
      expect(text('value-unit')).toBe('Number');
      expect(el('report-form')?.textContent).toContain('What was achieved, why it differs from the expected value, and any corrective actions.');
      expect(el('save')).not.toBeNull();
      expect(text('save')).toBe('Save draft');
      expect(el('submit')).not.toBeNull();
      expect(el('last-saved')).toBeNull();
      expect(el('unit-target-line')).toBeNull();
      expect(el('reopen')).toBeNull();
    });

    it('Draft, unit member: the saved values and the last-saved line', async () => {
      await mount({ page: pageOf({ reports: [saved(), OTHER()] }) });
      expect((el('value-input') as HTMLInputElement).value).toBe('4');
      expect((el('description-input') as HTMLTextAreaElement).value).toBe('Four policies');
      expect(text('last-saved')).toBe('Last saved Oct 20, 2026 by Bea Member · BOF');
    });

    it('By unit mode adds "Your <year> target: T · reported V · P%" and the organization target', async () => {
      await mount({
        page: pageOf({
          targetMode: 'BY_UNIT',
          reports: [saved({ unitTarget: 5, progress: { value: 4, percent: 80 } }), OTHER()]
        })
      });
      expect(text('unit-target-line')).toBe('Your 2026 target: 5 · reported 4 · 80%. Organization target: 10');
    });

    it('Submitted, unit member: the locked summary with Reopen and Back to home, and no input', async () => {
      await mount({
        page: pageOf({ reports: [saved({ status: 'SUBMITTED', submittedAt: '2026-10-20T12:00:00Z' }), OTHER()] })
      });
      expect(text('locked-summary')).toBe('Submitted on Oct 20, 2026 by Bea Member. The entry is locked; reopen it to make changes.');
      expect(text('summary-value')).toBe('4');
      expect(text('reopen')).toBe('Reopen report');
      expect(text('back-home')).toBe('Back to home');
      expect(el('value-input')).toBeNull();
      expect(el('save')).toBeNull();
      expect(el('submit')).toBeNull();
    });

    it('ODS editor on a submitted report: admin-edit title, the note, Save changes and Reopen, and the status stays Submitted', async () => {
      await mount({
        context: context({ isEditor: true, myUnits: [] }),
        page: pageOf({
          selectedUnit: { id: 1, acronym: 'BOF', name: 'Business Office', contributes: true },
          reports: [saved({ status: 'SUBMITTED', submittedAt: '2026-10-20T12:00:00Z', isMine: false }), OTHER({ canEdit: true })]
        })
      });
      expect(text('form-title')).toBe('Department report · admin edit');
      expect(text('admin-submitted-note')).toContain('saved with your name');
      expect(text('save')).toBe('Save changes');
      expect(el('reopen')).not.toBeNull();
      expect(el('submit')).toBeNull();
      expect(text('form-status')).toBe('Submitted');
    });

    it('ODS editor on a draft: Save draft and Submit, and the unit selector picks whose report to edit', async () => {
      await mount({
        context: context({ isEditor: true, myUnits: [] }),
        page: pageOf({
          selectedUnit: null,
          reports: [report({ isMine: false }), OTHER({ canEdit: true, status: 'DRAFT', value: 3, description: 'Pod draft' })]
        })
      });
      expect(el('report-form')).toBeNull();
      expect(text('no-unit-selected')).toBe('Choose a department to view or edit its report.');
      await pick('unit-selector', 2);
      expect(text('form-title')).toBe('Department report · admin edit');
      expect(text('form-subtitle')).toBe('Annual report 2026 for POD – Policy Division');
      expect((el('description-input') as HTMLTextAreaElement).value).toBe('Pod draft');
      expect(text('save')).toBe('Save draft');
      expect(el('submit')).not.toBeNull();
    });

    it('Unit not contributing, opened with ?unitId= (the only way R2 returns contributes:false): the sentence, and no form', async () => {
      await mount({
        query: { unitId: '9' },
        page: pageOf({ selectedUnit: { id: 9, acronym: 'DT', name: 'Digital Tech', contributes: false } })
      });
      expect(api['GET_KpiReportPage']).toHaveBeenCalledWith(7, 9);
      expect(text('not-contributing')).toBe("DT does not contribute to this KPI. You can view every department's report but cannot edit it.");
      expect(el('no-unit-selected')).toBeNull();
      expect(el('report-form')).toBeNull();
      expect(text('other-departments')).toContain('Contributions from other departments');
    });

    it('Member of a non-contributing unit, no ?unitId=: R2 sends selectedUnit null, so R0 myUnits names the unit for the sentence', async () => {
      await mount({
        context: context({ myUnits: [{ id: 9, acronym: 'DT', name: 'Digital Tech' }] }),
        page: pageOf({ selectedUnit: null, reports: [report({ isMine: false, canEdit: false }), OTHER()] })
      });
      expect(api['GET_KpiReportPage']).toHaveBeenCalledWith(7, null);
      expect(text('not-contributing')).toBe("DT does not contribute to this KPI. You can view every department's report but cannot edit it.");
      expect(el('no-unit-selected')).toBeNull();
      expect(el('report-form')).toBeNull();
    });

    it('Reporting closed (switch off), unit member: the banner and a read-only report with no buttons', async () => {
      await mount({ context: context({ open: false }), page: pageOf({ reports: [saved(), OTHER()] }) });
      expect(text('closed-banner')).toBe('Reporting is closed. Department forms are read-only.');
      expect(el('report-form')?.getAttribute('data-state')).toBe('CLOSED');
      expect(el('value-input')).toBeNull();
      expect(text('summary-value')).toBe('4');
      expect(el('save')).toBeNull();
      expect(el('submit')).toBeNull();
      expect(el('reopen')).toBeNull();
    });

    it('Reporting closed for the year: the banner names the year', async () => {
      await mount({ context: context({ reportingYear: 2027 }), page: pageOf({ reports: [report({ canEdit: false }), OTHER()] }) });
      expect(text('closed-banner')).toBe('2026 is closed for reporting. Every report is read-only.');
      expect(el('save')).toBeNull();
    });

    it('Read-only unit picked from the home: read-only, with no buttons and no banner', async () => {
      await mount({
        query: { unitId: '2' },
        page: pageOf({
          reports: [report(), OTHER({ status: 'SUBMITTED', value: 2, description: 'Pod text' })],
          selectedUnit: { id: 2, acronym: 'POD', name: 'Policy Division', contributes: true }
        })
      });
      expect(api['GET_KpiReportPage']).toHaveBeenCalledWith(7, 2);
      expect(el('report-form')?.getAttribute('data-state')).toBe('READ_ONLY');
      expect(text('summary-description')).toBe('Pod text');
      expect(el('closed-banner')).toBeNull();
      expect(el('save')).toBeNull();
      expect(el('back-home')).toBeNull();
    });
  });

  describe('save, submit, reopen (R-RPT-005, 007, 008)', () => {
    it('Save draft sends the version and the typed values to R3, then shows the new last-saved line from R2', async () => {
      await mount({ next: [pageOf({ reports: [saved({ value: 9, description: 'Nine', rowVersion: 1 }), OTHER()] })] });
      expect(el('last-saved')).toBeNull();
      await type('value-input', '9');
      await type('description-input', 'Nine');
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledWith(7, 1, { rowVersion: null, value: 9, description: 'Nine' });
      expect(actions.showToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Saved' }));
      expect(api['GET_KpiReportPage']).toHaveBeenCalledTimes(2);
      expect(text('form-status')).toBe('Draft');
      expect(text('last-saved')).toBe('Last saved Oct 20, 2026 by Bea Member · BOF');
    });

    it('an empty draft is saved with a null value and a null description', async () => {
      await mount();
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledWith(7, 1, { rowVersion: null, value: null, description: null });
    });

    it('Submit sends to R4, then shows the locked summary', async () => {
      await mount({
        page: pageOf({ reports: [saved(), OTHER()] }),
        next: [pageOf({ reports: [saved({ status: 'SUBMITTED', submittedAt: '2026-10-21T12:00:00Z', rowVersion: 4 }), OTHER()] })]
      });
      await press(el('submit'));
      expect(api['POST_KpiReportSubmit']).toHaveBeenCalledWith(7, 1, { rowVersion: 3, value: 4, description: 'Four policies' });
      expect(text('locked-summary')).toContain('Submitted on Oct 21, 2026');
      expect(text('form-status')).toBe('Submitted');
    });

    it('a 400 with missing items shows ONE message above the buttons, lists each item, and changes nothing', async () => {
      await mount();
      api['POST_KpiReportSubmit'].mockResolvedValue(
        failure(400, {
          description: 'BadRequestException',
          errors: { description: 'To submit, add a numeric value, an overall description.', missing: ['value', 'description'] }
        })
      );
      await press(el('submit'));
      expect(all('form-error')).toHaveLength(1);
      expect(text('form-error')).toBe('To submit, add a numeric value, an overall description.');
      expect(text('form-status')).toBe('Not started');
      expect(api['GET_KpiReportPage']).toHaveBeenCalledTimes(1);
      const buttons = el('save')?.closest('.report-form__buttons');
      expect(buttons?.previousElementSibling?.getAttribute('data-testid')).toBe('form-error');
    });

    it('builds the single message from the missing list when the description does not carry it', async () => {
      await mount();
      api['POST_KpiReportSubmit'].mockResolvedValue(failure(400, { description: 'Bad request', missing: ['description', 'evidence'] }));
      await press(el('submit'));
      expect(text('form-error')).toBe('To submit, add an overall description, at least one link.');
    });

    it('a stale version (409) raises an alert with Reload, shows no inline error, and Reload reads R2 again', async () => {
      await mount({ page: pageOf({ reports: [saved(), OTHER()] }) });
      api['PUT_KpiReport'].mockResolvedValue(
        failure(409, {
          description: 'ConflictException',
          errors: { field: 'rowVersion', description: 'This report was changed by Cy Other at 10:15. Reload to see it.', changedBy: 'Cy Other' }
        })
      );
      await press(el('save'));
      expect(actions.showToast).not.toHaveBeenCalled();
      expect(el('form-error')).toBeNull();
      const alert = actions.showGlobalAlert.mock.calls[0][0];
      expect(alert.detail).toBe('This report was changed by Cy Other at 10:15. Reload to see it.');
      expect(alert.confirmCallback.label).toBe('Reload');
      expect(api['GET_KpiReportPage']).toHaveBeenCalledTimes(1);
      alert.confirmCallback.event();
      await flush();
      expect(api['GET_KpiReportPage']).toHaveBeenCalledTimes(2);
    });

    it('another 409 (submitted) reads above the buttons', async () => {
      await mount();
      api['PUT_KpiReport'].mockResolvedValue(failure(409, { description: 'This report is submitted. Reopen it to make changes.' }));
      await press(el('save'));
      expect(text('form-error')).toBe('This report is submitted. Reopen it to make changes.');
      expect(actions.showGlobalAlert).not.toHaveBeenCalled();
    });

    it('Reopen sends the version to R5, then shows the draft form', async () => {
      const submitted = saved({ status: 'SUBMITTED', submittedAt: '2026-10-20T12:00:00Z', rowVersion: 4 });
      await mount({ page: pageOf({ reports: [submitted, OTHER()] }), next: [pageOf({ reports: [saved({ rowVersion: 5 }), OTHER()] })] });
      await press(el('reopen'));
      expect(api['POST_KpiReportReopen']).toHaveBeenCalledWith(7, 1, { rowVersion: 4 });
      expect(el('locked-summary')).toBeNull();
      expect(text('form-status')).toBe('Draft');
      expect(el('submit')).not.toBeNull();
    });

    it('Submit then Reopen: the report is a draft again, so Back to home carries no just-submitted state', async () => {
      const submitted = saved({ status: 'SUBMITTED', submittedAt: '2026-10-21T12:00:00Z', rowVersion: 4 });
      await mount({
        page: pageOf({ reports: [saved(), OTHER()] }),
        next: [pageOf({ reports: [submitted, OTHER()] }), pageOf({ reports: [saved({ rowVersion: 5 }), OTHER()] })]
      });
      const navigateByUrl = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      await press(el('submit'));
      await press(el('reopen'));
      expect(text('form-status')).toBe('Draft');
      (el('breadcrumb')?.querySelector('a') as HTMLAnchorElement).click();
      expect(navigateByUrl).toHaveBeenCalledTimes(1);
      expect(navigateByUrl.mock.calls[0][1]?.state).toBeUndefined();
    });

    it("an ODS editor's Save changes on a submitted report goes to R3 and keeps the submitted state", async () => {
      const submitted = saved({ status: 'SUBMITTED', submittedAt: '2026-10-20T12:00:00Z', rowVersion: 4, isMine: false });
      await mount({
        context: context({ isEditor: true, myUnits: [] }),
        page: pageOf({ reports: [submitted, OTHER({ canEdit: true })] }),
        next: [
          pageOf({
            reports: [{ ...submitted, value: 8, rowVersion: 5, lastSavedBy: 'Ada Admin', lastSavedCapacity: 'ADMIN' }, OTHER({ canEdit: true })]
          })
        ]
      });
      await type('value-input', '8');
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledWith(7, 1, { rowVersion: 4, value: 8, description: 'Four policies' });
      expect(actions.showToast).toHaveBeenCalledWith(expect.objectContaining({ detail: 'Changes saved' }));
      expect(text('form-status')).toBe('Submitted');
      expect(text('last-saved')).toBe('Last saved Oct 20, 2026 by Ada Admin · Admin');
    });
  });

  describe('value input by unit of measure (R-RPT-006 AC.1)', () => {
    it('Percentage: 100 is accepted and 101 is refused with its rule, linked to the field, and nothing is sent', async () => {
      await mount({ page: pageOf({ unitOfMeasure: PERCENT }) });
      await type('value-input', '101');
      await press(el('save'));
      expect(text('value-error')).toBe('Must be at most 100');
      expect(el('value-input')?.getAttribute('aria-invalid')).toBe('true');
      expect(el('value-input')?.getAttribute('aria-describedby')).toBe('reportValueError');
      expect(api['PUT_KpiReport']).not.toHaveBeenCalled();
      await type('value-input', '100');
      expect(el('value-error')).toBeNull();
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledWith(7, 1, { rowVersion: null, value: 100, description: null });
    });

    it('Count rejects decimals', async () => {
      await mount();
      await type('value-input', '2.5');
      await press(el('submit'));
      expect(text('value-error')).toBe('Must be a whole number');
      expect(api['POST_KpiReportSubmit']).not.toHaveBeenCalled();
    });

    it('a non-number is refused', async () => {
      await mount();
      await type('value-input', 'abc');
      await press(el('save'));
      expect(text('value-error')).toBe('Enter a number');
    });

    it('Yes/No is a Yes/No choice that sends 1 or 0, with no free text', async () => {
      await mount({ page: pageOf({ unitOfMeasure: YES_NO }) });
      expect(el('value-input')).toBeNull();
      await pick('value-select', '1');
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledWith(7, 1, { rowVersion: null, value: 1, description: null });
    });

    it('Yes/No shows a stored 0 as the choice No in the read-only summary', async () => {
      await mount({
        context: context({ open: false }),
        page: pageOf({ unitOfMeasure: YES_NO, reports: [saved({ value: 0 }), OTHER()] })
      });
      expect(text('summary-value')).toBe('No');
    });
  });

  describe('other departments (R-RPT-015)', () => {
    const others = () =>
      pageOf({
        contributingUnits: 4,
        reports: [
          report(),
          OTHER({ status: 'SUBMITTED', value: 2, description: 'Pod text', lastSavedAt: '2026-10-19T12:00:00Z', lastSavedBy: 'Pat Pod' }),
          report({ id: 3, acronym: 'DT', name: 'Digital Tech', isMine: false, canEdit: false }),
          report({ id: 4, acronym: 'RES', name: 'Research', isMine: false, canEdit: false, status: 'DRAFT', value: 1 })
        ]
      });

    it('shows one card per OTHER unit, with each fallback text, and none for my own', async () => {
      await mount({ page: others() });
      const cards = all('other-card');
      expect(cards).toHaveLength(3);
      expect(all('card-name').map(n => n.textContent?.trim())).toEqual(['POD', 'DT', 'RES']);
      expect(all('card-status').map(n => n.textContent?.trim())).toEqual(['Submitted', 'Not started', 'Draft']);
      expect(cards[0].textContent).toContain('Pod text');
      expect(cards[0].textContent).toContain('Oct 19, 2026');
      expect(cards[0].textContent).toContain('Last updated by Pat Pod');
      expect(all('card-description')[1].textContent?.trim()).toBe('This department has not started its report.');
      expect(all('card-description')[2].textContent?.trim()).toBe('No description yet.');
    });

    it('By unit mode adds "of X (unit target) · P%" to each card', async () => {
      const base = others();
      await mount({
        page: {
          ...base,
          targetMode: 'BY_UNIT',
          reports: base.reports.map(r => (r.id === 2 ? { ...r, unitTarget: 5, progress: { value: 2, percent: 40 } } : r))
        }
      });
      expect(text('card-unit-progress')).toBe('of 5 (unit target) · 40%');
    });

    // Falsifier 2: drawing Edit this report for unit members would show it here.
    it('shows no Edit this report to a unit member', async () => {
      await mount({ page: others() });
      expect(all('card-edit')).toHaveLength(0);
    });

    it('shows Edit this report on each editable card for an ODS editor, and it opens that unit in admin edit', async () => {
      const base = others();
      await mount({
        context: context({ isEditor: true, myUnits: [] }),
        page: { ...base, reports: base.reports.map(r => ({ ...r, canEdit: true, isMine: false })), selectedUnit: null }
      });
      expect(all('card-edit')).toHaveLength(4);
      await press(all('card-edit')[1]);
      expect(text('form-title')).toBe('Department report · admin edit');
      expect(text('form-subtitle')).toBe('Annual report 2026 for POD – Policy Division');
      expect(all('card-name').map(n => n.textContent?.trim())).not.toContain('POD');
    });

    it('hides Edit this report when the report cannot be edited, for an ODS editor too (closed year)', async () => {
      await mount({ context: context({ isEditor: true, reportingYear: 2027 }), page: others() });
      expect(all('card-edit')).toHaveLength(0);
    });
  });

  describe('loading and navigation', () => {
    it('shows the load failure with Retry, and Retry reads again and shows the page', async () => {
      await mount({ failFirst: true });
      expect(text('page-error')).toContain('KPI year not found');
      expect(el('kpi-title')).toBeNull();
      await press(el('page-retry'));
      expect(el('page-error')).toBeNull();
      expect(text('kpi-title')).toBe('Number of policies published');
    });

    it('Back to home navigates to the home', async () => {
      await mount({ page: pageOf({ reports: [saved({ status: 'SUBMITTED', submittedAt: '2026-10-20T12:00:00Z' }), OTHER()] }) });
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await press(el('back-home'));
      expect(navigate).toHaveBeenCalledWith(['/institutional-indicators/report-kpis']);
    });

    it('Submit succeeds, then Back to home carries the just-submitted state so S1 shows its banner (R-RPT-007 AC.2)', async () => {
      await mount({
        page: pageOf({ reports: [saved(), OTHER()] }),
        next: [pageOf({ reports: [saved({ status: 'SUBMITTED', submittedAt: '2026-10-21T12:00:00Z', rowVersion: 4 }), OTHER()] })]
      });
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await press(el('submit'));
      expect(text('locked-summary')).toContain('Submitted on Oct 21, 2026');
      expect(navigate).not.toHaveBeenCalled();
      await press(el('back-home'));
      expect(navigate).toHaveBeenCalledWith(['/institutional-indicators/report-kpis'], {
        state: { justSubmitted: { kpiYearId: 7, kpiCode: 'KPI-003' } }
      });
    });

    it('a failed Submit does not arm the banner: the breadcrumb link to the home carries no state', async () => {
      await mount();
      api['POST_KpiReportSubmit'].mockResolvedValue(failure(400, { description: 'To submit, add a value.', missing: ['value'] }));
      const navigateByUrl = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      await press(el('submit'));
      (el('breadcrumb')?.querySelector('a') as HTMLAnchorElement).click();
      expect(navigateByUrl).toHaveBeenCalledTimes(1);
      expect(navigateByUrl.mock.calls[0][1]?.state).toBeUndefined();
    });

    it('after a successful Submit the breadcrumb link to the home carries the just-submitted state too', async () => {
      await mount({
        page: pageOf({ reports: [saved(), OTHER()] }),
        next: [pageOf({ reports: [saved({ status: 'SUBMITTED', submittedAt: '2026-10-21T12:00:00Z', rowVersion: 4 }), OTHER()] })]
      });
      const navigateByUrl = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      await press(el('submit'));
      (el('breadcrumb')?.querySelector('a') as HTMLAnchorElement).click();
      expect(navigateByUrl.mock.calls[0][1]?.state).toEqual({ justSubmitted: { kpiYearId: 7, kpiCode: 'KPI-003' } });
    });

    it('shows the role badge from R0', async () => {
      await mount();
      expect(text('role-badge')).toBe('Editor · BOF');
    });
  });
  // @akili-spec institutional-performance/kpi-reporting T-19 — R-RPT-020, 021, 022, R-RPT-015 (client halves). Every test asserts the rendered DOM (KZ-001);
  // fixtures are combinations the server can produce: entries only on a joint KPI-year, the own unit never inside an entry (KZ-001).
  describe('shared contributions, Shared with, warnings (T-19)', () => {
    // A joint KPI-year as R2 sends it: the flag and the structure (own unit in it, never in an entry).
    const joint = (over: Partial<KpiReportPage> = {}) => pageOf({ jointReporting: true, structure: STRUCTURE, ...over });
    const TWO = [
      { value: 1, description: 'Guidance for the regions', orgUnitIds: [20, 21] },
      { value: 1, description: 'Policy brief', orgUnitIds: [2] }
    ];
    const withEntries = (over: Partial<PageReport> = {}) => saved({ value: 2, sharedContributions: TWO, ...over });
    const entryInput = (testId: string, index: number) => all(testId)[index] as HTMLInputElement;
    const typeAt = async (testId: string, index: number, value: string) => {
      const input = entryInput(testId, index);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
    };
    const pickers = () =>
      fixture.debugElement.queryAll(By.directive(KpiUnitPickerComponent)).map(node => node.componentInstance as KpiUnitPickerComponent);

    it('a joint KPI-year with entries shows each entry with its unit chips, value and description', async () => {
      await mount({ page: joint({ reports: [withEntries(), OTHER()] }) });
      expect(all('shared-entry')).toHaveLength(2);
      expect(all('shared-entry-title').map(node => node.textContent?.trim())).toEqual(['Shared contribution 1', 'Shared contribution 2']);
      expect(all('unit-chip-label').map(node => node.textContent?.trim())).toEqual(['Africa', 'Americas', 'POD']);
      expect(entryInput('shared-entry-value-input', 0).value).toBe('1');
      expect(entryInput('shared-entry-description-input', 1).value).toBe('Policy brief');
      expect(text('shared-add')).toBe('Add another shared contribution');
    });

    it('with entries the value is read-only and reads "Sum of your 2 shared contributions"; there is no typed value input', async () => {
      await mount({ page: joint({ reports: [withEntries(), OTHER()] }) });
      const sum = el('value-sum') as HTMLInputElement;
      expect(sum.value).toBe('2');
      expect(sum.readOnly).toBe(true);
      expect(text('value-sum-note')).toBe('Sum of your 2 shared contributions');
      expect(el('value-input')).toBeNull();
    });

    it('the sum follows what is typed in the entries', async () => {
      await mount({ page: joint({ reports: [withEntries(), OTHER()] }) });
      await typeAt('shared-entry-value-input', 1, '3');
      expect((el('value-sum') as HTMLInputElement).value).toBe('4');
    });

    it('Save sends the entries in the order R2 gave them and NO value (a typed value with entries is a 400)', async () => {
      await mount({ page: joint({ reports: [withEntries(), OTHER()] }) });
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledTimes(1);
      const body = api['PUT_KpiReport'].mock.calls[0][2];
      expect(body).toEqual({ rowVersion: 3, description: 'Four policies', sharedContributions: TWO });
      expect(body).not.toHaveProperty('value');
    });

    it('removing every entry makes the value typeable again, and Save sends the value with an empty list', async () => {
      await mount({ page: joint({ reports: [withEntries(), OTHER()] }) });
      await press(all('shared-entry-remove')[1]);
      await press(all('shared-entry-remove')[0]);
      expect(all('shared-entry')).toHaveLength(0);
      expect(el('value-sum')).toBeNull();
      expect(text('shared-add')).toBe('Add a shared contribution');
      await type('value-input', '5');
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledWith(7, 1, { rowVersion: 3, value: 5, description: 'Four policies', sharedContributions: [] });
    });

    it('adds an entry, refuses an incomplete one with a message per missing part, and sends nothing', async () => {
      await mount({ page: joint() });
      expect(el('value-input')).not.toBeNull();
      await press(el('shared-add'));
      expect(all('shared-entry')).toHaveLength(1);
      expect(text('value-sum-note')).toBe('Sum of your 1 shared contribution');
      await press(el('save'));
      expect(text('shared-entry-units-error')).toBe('Pick at least one unit');
      expect(text('shared-entry-value-error')).toBe('Enter the value shared');
      expect(text('shared-entry-description-error')).toBe('Describe what was shared');
      expect(api['PUT_KpiReport']).not.toHaveBeenCalled();
    });

    it('a complete new entry is saved with its units, value and description', async () => {
      await mount({ page: joint() });
      await press(el('shared-add'));
      pickers()[0].valueChange.emit([20]);
      await flush();
      await typeAt('shared-entry-value-input', 0, '4');
      await typeAt('shared-entry-description-input', 0, '  Joint workshop ');
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledWith(7, 1, {
        rowVersion: null,
        description: null,
        sharedContributions: [{ value: 4, description: 'Joint workshop', orgUnitIds: [20] }]
      });
    });

    it('the own unit is not offered by the entry picker, while the other units are', async () => {
      await mount({ page: joint() });
      await press(el('shared-add'));
      const picker = pickers()[0];
      picker.search('i');
      // Own unit BOF (Business Office) matches "i" too; it is the only one of the four structure units missing.
      expect(picker.suggestions().map(suggestion => suggestion.id)).toEqual([20, 21, 2]);
      picker.search('office');
      expect(picker.suggestions()).toEqual([]);
    });

    it('a KPI-year that is not joint shows the non-joint sentence and no entry controls, and Save sends no list', async () => {
      await mount({ page: pageOf({ jointReporting: false }) });
      expect(text('shared-not-joint')).toBe(
        'This KPI is reported by each department on its own: joint reporting between units is not enabled in its definition.'
      );
      expect(el('shared-add')).toBeNull();
      expect(el('value-input')).not.toBeNull();
      await type('value-input', '2');
      await press(el('save'));
      expect(api['PUT_KpiReport']).toHaveBeenCalledWith(7, 1, { rowVersion: null, value: 2, description: null });
    });

    it('a non-joint KPI-year shows the non-joint sentence in the read-only states too: Submitted member, and a read-only viewer', async () => {
      const sentence = 'This KPI is reported by each department on its own: joint reporting between units is not enabled in its definition.';
      await mount({
        page: pageOf({ jointReporting: false, reports: [saved({ status: 'SUBMITTED', submittedAt: '2026-10-21T12:00:00Z' }), OTHER()] })
      });
      expect(el('report-form')?.getAttribute('data-state')).toBe('SUBMITTED_MEMBER');
      expect(text('shared-not-joint')).toBe(sentence);
      await mount({ context: context({ open: false }), page: pageOf({ jointReporting: false, reports: [saved(), OTHER()] }) });
      expect(el('report-form')?.getAttribute('data-state')).toBe('CLOSED');
      expect(text('shared-not-joint')).toBe(sentence);
    });

    it('a submitted report locks its entries: listed as text, no add, no remove, no picker', async () => {
      await mount({ page: joint({ reports: [withEntries({ status: 'SUBMITTED', submittedAt: '2026-10-21T12:00:00Z' }), OTHER()] }) });
      expect(all('shared-entry-readonly')).toHaveLength(2);
      expect(all('shared-entry-units').map(node => node.textContent?.trim())).toEqual(['Shared with Africa, Americas', 'Shared with POD']);
      expect(el('shared-add')).toBeNull();
      expect(el('shared-entry-remove')).toBeNull();
      expect(pickers()).toHaveLength(0);
      expect(text('summary-value')).toBe('2');
    });

    it('makes no request to institutional-kpis/units: the picker is fed from R2 `structure`', async () => {
      await mount({ page: joint({ reports: [withEntries(), OTHER()] }) });
      expect(api['GET_InstitutionalKpiUnits']).not.toHaveBeenCalled();
      expect(pickers()).toHaveLength(2);
      expect(all('unit-chip-label').map(node => node.textContent?.trim())).toEqual(['Africa', 'Americas', 'POD']);
    });

    it('a non-joint KPI-year (structure []) shows no picker and no Browse', async () => {
      await mount({ page: pageOf({ jointReporting: false, structure: [] }) });
      expect(pickers()).toHaveLength(0);
      expect(el('unit-browse')).toBeNull();
    });

    describe('warnings above the buttons (R-RPT-022)', () => {
      const warn = [{ unitId: 20, unitName: 'Africa', value: 4 }];

      it('Save shows the reciprocal warning right above the buttons, naming the other unit, my unit and the value, and the save still succeeded', async () => {
        await mount({ page: joint({ reports: [withEntries(), OTHER()] }) });
        api['PUT_KpiReport'].mockResolvedValue(ok({ warnings: warn } as KpiReport));
        await press(el('save'));
        expect(text('form-warning')).toBe(
          'Africa already reported a shared contribution with BOF (4). If it is the same result, do not add it again.'
        );
        expect(el('save')?.closest('.report-form__buttons')?.previousElementSibling?.getAttribute('data-testid')).toBe('form-warning');
        expect(actions.showToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Saved' }));
      });

      it('shows one line per warning, and none when the response carries none', async () => {
        await mount({ page: joint({ reports: [withEntries(), OTHER()] }) });
        api['PUT_KpiReport'].mockResolvedValue(ok({ warnings: [...warn, { unitId: 21, unitName: 'Americas', value: 1 }] } as KpiReport));
        await press(el('save'));
        expect(all('form-warning')).toHaveLength(2);
        api['PUT_KpiReport'].mockResolvedValue(ok({ warnings: [] } as unknown as KpiReport));
        await press(el('save'));
        expect(all('form-warning')).toHaveLength(0);
      });

      it('Submit shows the warning above the locked summary buttons', async () => {
        await mount({
          page: joint({ reports: [withEntries(), OTHER()] }),
          next: [joint({ reports: [withEntries({ status: 'SUBMITTED', submittedAt: '2026-10-21T12:00:00Z', rowVersion: 4 }), OTHER()] })]
        });
        api['POST_KpiReportSubmit'].mockResolvedValue(ok({ warnings: warn } as KpiReport));
        await press(el('submit'));
        expect(text('locked-summary')).toContain('Submitted on Oct 21, 2026');
        expect(text('form-warning')).toContain('Africa already reported a shared contribution with BOF (4).');
        expect(el('reopen')?.closest('.report-form__buttons')?.previousElementSibling?.getAttribute('data-testid')).toBe('form-warning');
      });

      it('a percentage unit writes the warning value as a percentage', async () => {
        await mount({ page: joint({ unitOfMeasure: PERCENT, reports: [withEntries(), OTHER()] }) });
        api['PUT_KpiReport'].mockResolvedValue(ok({ warnings: [{ unitId: 20, unitName: 'Africa', value: 40 }] } as KpiReport));
        await press(el('save'));
        expect(text('form-warning')).toContain('with BOF (40%).');
      });
    });

    describe('Shared with <unit> by other units (R-RPT-021)', () => {
      const entry = (status: 'DRAFT' | 'SUBMITTED', over = {}) => ({
        fromUnit: { id: 20, acronym: null, name: 'Africa' },
        status,
        value: 4,
        description: 'Joint results',
        date: '2026-10-20T12:00:00Z',
        ...over
      });

      it('lists each entry with who shared it, its status chip, value, description and date, under the title and the note', async () => {
        await mount({
          page: joint({
            sharedWithMe: [
              entry('DRAFT'),
              entry('SUBMITTED', { fromUnit: { id: 2, acronym: 'POD', name: 'Policy Division' }, value: 1, description: 'Brief' })
            ]
          })
        });
        expect(text('shared-with-title')).toBe('Shared with BOF by other units');
        expect(text('shared-with-note')).toBe('They are already counted in their reports: add only what is missing, so nothing is counted twice.');
        expect(all('shared-with-row')).toHaveLength(2);
        expect(all('shared-with-from').map(node => node.textContent?.trim())).toEqual(['Africa', 'POD']);
        expect(all('shared-with-status').map(node => node.textContent?.trim())).toEqual(['Draft', 'Submitted']);
        expect(all('shared-with-value').map(node => node.textContent?.trim())).toEqual(['4', '1']);
        expect(all('shared-with-description').map(node => node.textContent?.trim())).toEqual(['Joint results', 'Brief']);
        expect(text('shared-with-date')).toBe('Oct 20, 2026');
      });

      it('after the other unit submits, the same entry reads Submitted instead of Draft', async () => {
        await mount({ page: joint({ sharedWithMe: [entry('DRAFT')] }), next: [joint({ sharedWithMe: [entry('SUBMITTED')] })] });
        expect(text('shared-with-status')).toBe('Draft');
        await press(el('save'));
        expect(text('shared-with-status')).toBe('Submitted');
      });

      it('never changes the value: it stays the typed one and the entries do not appear in the form', async () => {
        await mount({ page: joint({ sharedWithMe: [entry('SUBMITTED')], reports: [saved({ value: 4 }), OTHER()] }) });
        expect((el('value-input') as HTMLInputElement).value).toBe('4');
        expect(all('shared-entry')).toHaveLength(0);
      });

      it('an editor who picks a department sees what other units shared with it: R2 is read again for that unit', async () => {
        const editor = context({ isEditor: true, myUnits: [] });
        const pod = { id: 2, acronym: 'POD', name: 'Policy Division', contributes: true };
        await mount({
          context: editor,
          page: joint({ selectedUnit: null, sharedWithMe: [], reports: [report({ isMine: false }), OTHER({ canEdit: true })] }),
          next: [
            joint({
              selectedUnit: pod,
              sharedWithMe: [entry('SUBMITTED', { description: 'Shared by Africa with POD' })],
              reports: [report({ isMine: false }), OTHER({ canEdit: true })]
            })
          ]
        });
        expect(el('shared-with-me')).toBeNull();
        expect(fixture.nativeElement.textContent).not.toContain('Shared by Africa with POD');
        await pick('unit-selector', 2);
        expect(api['GET_KpiReportPage']).toHaveBeenLastCalledWith(7, 2);
        expect(all('shared-with-row')).toHaveLength(1);
        expect(text('shared-with-title')).toBe('Shared with POD by other units');
        expect(text('shared-with-description')).toBe('Shared by Africa with POD');
      });

      it('picking the unit that is already picked does not read R2 again', async () => {
        await mount({
          context: context({ isEditor: true, myUnits: [] }),
          page: joint({ selectedUnit: null, reports: [report({ isMine: false }), OTHER({ canEdit: true })] })
        });
        await pick('unit-selector', 2);
        const reads = api['GET_KpiReportPage'].mock.calls.length;
        await pick('unit-selector', 2);
        expect(api['GET_KpiReportPage']).toHaveBeenCalledTimes(reads);
      });

      it('shows no section when nothing was shared with the unit', async () => {
        await mount({ page: joint() });
        expect(el('shared-with-me')).toBeNull();
      });
    });

    describe('Shared with … on the other departments cards (R-RPT-015)', () => {
      it('names the units each other report shares with', async () => {
        await mount({ page: joint({ reports: [report(), OTHER({ status: 'DRAFT', sharedContributions: TWO })] }) });
        expect(text('card-shared')).toBe('Shared with Africa, Americas, POD');
      });

      it('counts a unit missing from the structure instead of naming it, and shows nothing for a report without entries', async () => {
        const gap = [{ value: 1, description: 'x', orgUnitIds: [2, 999, 998] }];
        await mount({ page: joint({ reports: [report(), OTHER({ status: 'DRAFT', sharedContributions: gap })] }) });
        expect(text('card-shared')).toBe('Shared with POD, 2 other units');
        await mount({ page: joint({ reports: [report(), OTHER({ status: 'DRAFT' })] }) });
        expect(el('card-shared')).toBeNull();
      });
    });
  });

  // @akili-spec institutional-performance/kpi-reporting T-23 — R-RPT-023 client half, R-RPT-015, R-RPT-014 (evidence links). Every test asserts the rendered DOM (KZ-001).
  describe('evidence links (T-23)', () => {
    const STORED = [
      { id: 11, url: 'https://example.org/a', label: 'Annual report' },
      { id: 12, url: 'https://example.org/b', label: null }
    ];
    const withLinks = (over: Partial<PageReport> = {}) => saved({ evidence: STORED, ...over });
    const typeAt = async (testId: string, index: number, value: string) => {
      const input = all(testId)[index] as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
    };

    it('shows the stored links in R2 order and an untouched save omits `links` (unchanged)', async () => {
      await mount({ page: pageOf({ reports: [withLinks(), OTHER()] }) });
      expect(all('evidence-link').map(node => node.textContent?.trim())).toEqual(['Annual report', 'https://example.org/b']);
      expect(all('evidence-title')).toHaveLength(0);
      await press(el('save'));
      expect(api['PUT_KpiReport'].mock.calls[0][2]).toEqual({ rowVersion: 3, value: 4, description: 'Four policies' });
    });

    it('Add link draws a row, trims the URL, and sends the whole list with the new link last (null label)', async () => {
      await mount({ page: pageOf({ reports: [withLinks(), OTHER()] }) });
      await press(el('evidence-add'));
      await typeAt('evidence-url-input', 0, '  https://example.org/new  ');
      await press(el('save'));
      const body = api['PUT_KpiReport'].mock.calls[0][2];
      expect(body.links).toEqual([
        { url: 'https://example.org/a', label: 'Annual report' },
        { url: 'https://example.org/b', label: null },
        { url: 'https://example.org/new', label: null }
      ]);
      expect(body).not.toHaveProperty('keepEvidenceIds');
    });

    it('removing a stored link sends a list without it, and removing all sends []', async () => {
      await mount({ page: pageOf({ reports: [withLinks(), OTHER()] }) });
      await press(all('evidence-remove')[0]);
      await press(el('save'));
      const body = api['PUT_KpiReport'].mock.calls[0][2];
      expect(body.links).toEqual([{ url: 'https://example.org/b', label: null }]);
      expect(JSON.stringify(body)).not.toContain('example.org/a');
      expect(body).not.toHaveProperty('keepEvidenceIds');
      await press(all('evidence-remove')[0]);
      expect(all('evidence-item')).toHaveLength(0);
      await press(el('save'));
      expect(api['PUT_KpiReport'].mock.calls[1][2].links).toEqual([]);
    });

    it('the editor shows the reviewer-access note verbatim, icon hidden from assistive tech', async () => {
      await mount({ page: pageOf({ reports: [withLinks(), OTHER()] }) });
      expect(text('evidence-note')).toBe(
        'Make sure each link can be opened by the ODS team and the stakeholders across the organization who will review this information.'
      );
      expect(el('evidence-note')?.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('a submitted report shows no evidence note', async () => {
      await mount({ page: pageOf({ reports: [withLinks({ status: 'SUBMITTED', submittedAt: '2026-10-20T12:00:00Z', rowVersion: 4 }), OTHER()] }) });
      expect(el('evidence-note')).toBeNull();
    });

    it('an ftp:// link is refused in place with the problem and what to do, and nothing is sent', async () => {
      await mount();
      await press(el('evidence-add'));
      await typeAt('evidence-url-input', 0, 'ftp://example.org/file');
      await press(el('save'));
      expect(text('evidence-url-error')).toBe('This is not a web link. Start it with http:// or https:// and do not use spaces.');
      expect(el('evidence-url-input')?.getAttribute('aria-invalid')).toBe('true');
      expect(api['PUT_KpiReport']).not.toHaveBeenCalled();
    });

    it('a blank new link and a too-long label are refused at their own field', async () => {
      await mount();
      await press(el('evidence-add'));
      await typeAt('evidence-label-input', 0, 'x'.repeat(256));
      await press(el('submit'));
      expect(text('evidence-url-error')).toBe('Enter the link address, for example https://example.org/report, or remove this link.');
      expect(text('evidence-label-error')).toBe('The label is longer than 255 characters. Shorten it.');
      expect(api['POST_KpiReportSubmit']).not.toHaveBeenCalled();
    });

    it('stops at 10 links: Add is disabled and says why', async () => {
      const ten = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, url: `https://example.org/${i}`, label: null }));
      await mount({ page: pageOf({ reports: [saved({ evidence: ten }), OTHER()] }) });
      expect((el('evidence-add')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
      expect(text('evidence-full')).toContain('at most 10');
    });

    it('every evidence link opens in a new tab with rel="noopener noreferrer"', async () => {
      await mount({
        page: pageOf({
          reports: [withLinks(), OTHER({ status: 'DRAFT', evidence: [{ id: 30, url: 'https://example.org/c', label: 'Their file' }] })]
        })
      });
      const links = [...all('evidence-link'), ...all('card-evidence-link')];
      expect(links).toHaveLength(3);
      for (const link of links) {
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      }
    });

    it('a submitted report shows its links as text-links with no controls (locked)', async () => {
      await mount({ page: pageOf({ reports: [withLinks({ status: 'SUBMITTED', submittedAt: '2026-10-20T12:00:00Z', rowVersion: 4 }), OTHER()] }) });
      expect(all('evidence-link').map(node => node.textContent?.trim())).toEqual(['Annual report', 'https://example.org/b']);
      expect(el('evidence-add')).toBeNull();
      expect(el('evidence-remove')).toBeNull();
      expect(el('evidence-url-input')).toBeNull();
    });

    it('another unit card lists its links; a card without evidence has no list', async () => {
      await mount({
        page: pageOf({ reports: [report(), OTHER({ status: 'DRAFT', evidence: [{ id: 30, url: 'https://example.org/c', label: null }] })] })
      });
      expect(all('card-evidence-link').map(node => node.textContent?.trim())).toEqual(['https://example.org/c']);
      await mount({ page: pageOf({ reports: [report(), OTHER({ status: 'DRAFT' })] }) });
      expect(el('card-evidence')).toBeNull();
    });
  });
});
