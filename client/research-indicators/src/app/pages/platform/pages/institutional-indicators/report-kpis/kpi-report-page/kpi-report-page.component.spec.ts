import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Select } from 'primeng/select';
import { KpiReport, KpiReportPage, PageReport, ReportContext } from '@shared/interfaces/kpi-reporting.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ActionsService } from '@shared/services/actions.service';
import { ApiService } from '@shared/services/api.service';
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
  ...over
});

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
      expect(text('form-error')).toBe('To submit, add an overall description, at least one file or link.');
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
});
