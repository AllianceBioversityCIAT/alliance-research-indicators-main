import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Select } from 'primeng/select';
import { ControlListValue } from '@shared/interfaces/control-lists.interface';
import { KpiYearDetail, KpiYearPhase } from '@shared/interfaces/institutional-kpis.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ActionsService } from '@shared/services/actions.service';
import { ApiService } from '@shared/services/api.service';
import {
  LISTS_BY_KEY,
  DIRECTION_VALUES,
  listValue,
  ORG_UNITS,
  OBJECTIVES,
  UNIT_PERCENT_VIEW,
  UNIT_RETIRED_VIEW,
  kpiDetail,
  person,
  renameValues,
  unitView,
  LEVEL_TACTICAL_VIEW,
  YES_NO_META
} from '../../../../../../../../testing/kpi-editor.fixtures';
import { FRAMEWORK_VIEW, yearView } from '../../../../../../../../testing/kpi-list.fixtures';
import { KpiSetupStateService } from '../../kpi-setup-state.service';
import { KpiUnitPickerComponent } from '../kpi-unit-picker/kpi-unit-picker.component';
import { KpiEditorComponent } from './kpi-editor.component';

// @akili-spec institutional-performance/institutional-indicators T-16 — R-KPI-005..011, 015, 019; NFR-KPI-004.
// Every transition test mounts, lets the editor render, and THEN changes a control (KZ-015): the end state is never preset.
// KZ-017: jsdom has no layout, colour or focus ring, so the amber state is asserted as a class, the pressed state as aria-pressed.

const ok = <T>(data: T): MainResponse<T> =>
  ({ data, status: 200, description: 'ok', timestamp: '', path: '', successfulRequest: true }) as MainResponse<T>;
const failure = (status: number, errorDetail: unknown) =>
  ({ status, successfulRequest: false, errorDetail }) as unknown as MainResponse<KpiYearDetail>;

interface MountOptions {
  /** `null` opens a blank editor. */
  detail?: KpiYearDetail | null;
  lists?: Record<string, ControlListValue[]>;
  indicatorFilter?: number | null;
  indicatorSmt?: { indicatorId: number; smtCount: number }[];
  /** The selected year's phase as the server sends it (T-05). Omitted: no phase, so not read-only. */
  phase?: KpiYearPhase;
  /** Runs after the component exists and before its first render, to observe what the first render does. */
  beforeRender?: (component: KpiEditorComponent) => void;
}

describe('KpiEditorComponent (T-16)', () => {
  let fixture: ComponentFixture<KpiEditorComponent>;
  let api: Record<string, jest.Mock>;
  let actions: { showToast: jest.Mock; showGlobalAlert: jest.Mock };
  let state: KpiSetupStateService;

  const el = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  const all = (testId: string) => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`)) as HTMLElement[];
  const text = (testId: string) => el(testId)?.textContent?.replace(/\s+/g, ' ').trim();
  const flush = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
  };
  const press = async (node: HTMLElement | null | undefined) => {
    const button = node instanceof HTMLButtonElement ? node : (node?.querySelector('button') as HTMLButtonElement);
    button.click();
    await flush();
  };
  // The segmented controls carry data-testid on the native button itself (visual rework A1).
  const buttonOf = (node: HTMLElement | null | undefined) => (node instanceof HTMLButtonElement ? node : node?.querySelector('button'));
  const pressed = (node: HTMLElement | null | undefined) => buttonOf(node)?.getAttribute('aria-pressed');
  const disabled = (node: HTMLElement | null | undefined) => (buttonOf(node) as HTMLButtonElement).disabled;
  const select = (testId: string) => fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).componentInstance as Select;
  const choose = async (testId: string, value: unknown) => {
    select(testId).onChange.emit({ originalEvent: new Event('change'), value });
    await flush();
  };
  const chooseUnits = async (ids: number[]) => {
    fixture.debugElement.query(By.directive(KpiUnitPickerComponent)).componentInstance.valueChange.emit(ids);
    await flush();
  };
  const type = async (testId: string, value: string) => {
    const input = el(testId) as HTMLInputElement | HTMLTextAreaElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
  };
  const inputValue = (testId: string) => (el(testId) as HTMLInputElement).value;
  const labels = (options: { label: string }[]) => options.map(option => option.label);

  const mount = async (options: MountOptions = {}) => {
    const detail = options.detail === undefined ? kpiDetail() : options.detail;
    const lists = options.lists ?? LISTS_BY_KEY;
    api = {
      GET_InstitutionalKpiDetail: jest.fn().mockImplementation(() => Promise.resolve(ok(detail))),
      GET_InstitutionalKpiNextCode: jest.fn().mockResolvedValue(ok({ code: 'KPI-136' })),
      GET_ControlListValuesByKey: jest.fn().mockImplementation((key: string) => Promise.resolve(ok(lists[key] ?? []))),
      GET_InstitutionalKpiUnits: jest.fn().mockResolvedValue(ok(ORG_UNITS)),
      GET_StrategyFrameworkObjectives: jest.fn().mockResolvedValue(ok(OBJECTIVES)),
      GET_InstitutionalKpiYear: jest.fn().mockResolvedValue(ok(yearView(2026, null, []))),
      GET_StrategyFrameworkStaff: jest.fn().mockResolvedValue(ok([])),
      POST_InstitutionalKpi: jest.fn().mockResolvedValue(ok(kpiDetail({ id: 99, code: 'KPI-136' }))),
      PATCH_InstitutionalKpi: jest.fn().mockImplementation(() => Promise.resolve(ok(detail ?? kpiDetail()))),
      DELETE_InstitutionalKpi: jest.fn().mockResolvedValue(ok({ id: 7 })),
      POST_KpiPublish: jest.fn().mockResolvedValue(ok(kpiDetail({ status: 'PUBLISHED', rowVersion: 4 }))),
      POST_KpiUnpublish: jest.fn().mockResolvedValue(ok(kpiDetail({ status: 'DRAFT', rowVersion: 5 }))),
      GET_InstitutionalKpiHistory: jest.fn().mockResolvedValue(ok([]))
    };
    actions = { showToast: jest.fn(), showGlobalAlert: jest.fn() };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [KpiEditorComponent],
      providers: [provideNoopAnimations(), { provide: ApiService, useValue: api }, { provide: ActionsService, useValue: actions }]
    }).compileComponents();
    state = TestBed.inject(KpiSetupStateService);
    state.portfolioId.set(2);
    state.year.set(2026);
    state.framework.set(FRAMEWORK_VIEW);
    state.indicatorSmt.set(options.indicatorSmt ?? []);
    if (options.phase) state.years.set([{ year: 2026, count: 1, phase: options.phase }]);
    state.filters.set({ ...state.filters(), indicatorId: options.indicatorFilter ?? null });
    state.openEditor(detail === null ? null : detail.id);
    fixture = TestBed.createComponent(KpiEditorComponent);
    options.beforeRender?.(fixture.componentInstance);
    fixture.detectChanges();
    await flush();
  };

  afterEach(() => {
    fixture?.destroy();
    document.querySelectorAll('.p-select-overlay, .p-multiselect-overlay, .p-dialog-mask, .p-autocomplete-overlay').forEach(node => node.remove());
    jest.clearAllMocks();
  });

  describe('header, banner and Save (R-KPI-005, 006, 019 AC.1)', () => {
    it('shows the next Id as a preview with the lock text on a new KPI', async () => {
      await mount({ detail: null });
      expect(text('editor-code')).toBe('KPI-136');
      expect(text('editor-lock')).toBe('KPI Id is fixed · do not change or reuse');
      expect(api['GET_InstitutionalKpiNextCode']).toHaveBeenCalledWith(2);
      expect(api['GET_InstitutionalKpiDetail']).not.toHaveBeenCalled();
    });

    it('says only "Write the KPI statement first" and disables Save with its reason until a statement exists', async () => {
      await mount({ detail: null });
      expect(text('completeness-banner')).toBe('Write the KPI statement first. Required fields are checked once a statement exists.');
      expect(disabledSave()).toBe(true);
      expect(text('save-reason')).toBe('Write the KPI statement before saving');
      expect(el('editor-save-wrap')?.getAttribute('title')).toBe('Write the KPI statement before saving');
      expect(el('field-baseline')?.classList.contains('ods-field--empty')).toBe(false);

      await type('field-statement', 'Reduce the cycle time');
      expect(disabledSave()).toBe(false);
      expect(el('save-reason')).toBeNull();
      expect(text('completeness-banner')).toBe(
        '11 required fields still empty: objective, unit of measure, baseline, 2026 target, direction, frequency, KPI owner, KPI custodian, KPI level, To present to SMT, contributing unit.'
      );
      expect(el('field-baseline')?.classList.contains('ods-field--empty')).toBe(true);
    });

    it('shows the green all-complete text when nothing is missing', async () => {
      await mount();
      expect(text('completeness-banner')).toBe('All required fields are complete');
      expect(el('completeness-banner')?.classList.contains('kpi-editor__banner--ok')).toBe(true);
    });

    it('updates the missing list live as a control changes', async () => {
      await mount();
      await type('field-baseline', 'TBD');
      expect(text('completeness-banner')).toBe('1 required field still empty: baseline.');
      await type('field-baseline', '12');
      expect(text('completeness-banner')).toBe('All required fields are complete');
    });
  });

  describe('options (R-KPI-008 AC.2, R-KPI-019)', () => {
    it('does not offer a deactivated value or a value lacking required metadata', async () => {
      await mount();
      const c = fixture.componentInstance;
      expect(labels(c.unitOptions())).toEqual(['Percentage (%)', 'Count', 'Yes/No']);
      expect(labels(c.levelOptions())).toEqual(['Strategic', 'Tactical']);
      expect(api['GET_ControlListValuesByKey']).toHaveBeenCalledWith('kpi.unit_of_measure', true, 2);
    });

    it('keeps the stored deactivated value, marked inactive', async () => {
      await mount({ detail: kpiDetail({ unit: UNIT_RETIRED_VIEW }) });
      expect(labels(fixture.componentInstance.unitOptions())).toEqual(['Percentage (%)', 'Count', 'Yes/No', 'Retired unit (inactive)']);
      expect(text('completeness-banner')).toBe('All required fields are complete');
    });
  });

  describe('visual rework batch 1 (editor)', () => {
    const withRange = { ...LISTS_BY_KEY, 'kpi.direction': [...DIRECTION_VALUES, listValue(33, 'Maintain within range', { is_range: true })] };

    it('A1: Direction is one joined control with an icon per option, and "Within range" for the range value', async () => {
      await mount({ lists: withRange });
      const options = all('direction-option');
      expect(options.map(option => option.textContent?.trim())).toEqual(['Increase', 'Decrease', 'Within range']);
      expect(
        options.map(option =>
          ['pi-arrow-up-right', 'pi-arrow-down-right', 'pi-arrows-h'].map(icon => option.querySelector('i')?.classList.contains(icon))
        )
      ).toEqual([
        [true, false, false],
        [false, true, false],
        [false, false, true]
      ]);
      expect(el('field-direction')?.tagName.toLowerCase()).toBe('app-kpi-segmented');
      // Display only: choosing it stores the same value id.
      await press(options[2]);
      expect(fixture.componentInstance.form.controls.directionValueId.value).toBe(33);
      expect(pressed(all('direction-option')[2])).toBe('true');
    });

    it('A1: KPI level, SMT, Joint and the target mode use the same joined control', async () => {
      await mount();
      for (const id of ['field-level', 'field-smt', 'field-joint']) expect(el(id)?.tagName.toLowerCase()).toBe('app-kpi-segmented');
    });

    it('A1: the target-mode toggle is the same joined control, labelled "Organization target" and "Targets by unit"', async () => {
      await mount();
      await chooseUnits([1, 2]);
      expect(el('target-modes')?.tagName.toLowerCase()).toBe('app-kpi-segmented');
      expect(el('mode-organization')?.textContent?.trim()).toBe('Organization target');
      expect(el('mode-by-unit')?.textContent?.trim()).toBe('Targets by unit');
      expect(pressed(el('mode-organization'))).toBe('true');
    });

    it('A1: a disabled SMT Yes keeps a disabled button', async () => {
      await mount({ detail: kpiDetail({ level: LEVEL_TACTICAL_VIEW, presentToSmt: false }) });
      expect(disabled(el('smt-yes'))).toBe(true);
    });

    it('A2: a required control turns amber on the control only once a statement exists, and clears when filled (transition)', async () => {
      await mount({ detail: null });
      // No statement yet: nothing is amber.
      expect(el('field-smt')?.classList.contains('kpi-segmented--empty')).toBe(false);
      expect(el('owners')?.querySelector('.staff-picker__box--empty')).toBeNull();
      await type('field-statement', 'A statement');
      expect(el('field-smt')?.classList.contains('kpi-segmented--empty')).toBe(true);
      expect(el('field-direction')?.classList.contains('kpi-segmented--empty')).toBe(true);
      expect(el('owners')?.querySelector('.staff-picker__box--empty')).not.toBeNull();
      expect(el('custodians')?.querySelector('.staff-picker__box--empty')).not.toBeNull();
      // Only the control: no wrapping box, and the segmented control's parent is not amber.
      expect(fixture.nativeElement.querySelector('.kpi-editor__empty')).toBeNull();
      expect(el('field-smt')?.parentElement?.classList.contains('kpi-segmented--empty')).toBe(false);
      await press(el('joint-yes'));
      await press(el('direction-option'));
      expect(el('field-direction')?.classList.contains('kpi-segmented--empty')).toBe(false);
      await press(el('level-option'));
      await press(el('smt-no'));
      expect(el('field-smt')?.classList.contains('kpi-segmented--empty')).toBe(false);
    });

    it('A10: the SMT hint ends with a period with no indicator chosen, too', async () => {
      await mount({ detail: null });
      expect(fixture.componentInstance.smtHint()).toBe('Up to 2 per indicator.');
    });

    it('placeholders: objective "Select an objective…", baseline "Current value", target "End of <year>"', async () => {
      await mount({ detail: null, indicatorFilter: 101 });
      expect(el('field-objective')?.querySelector('.p-select-label')?.textContent?.trim()).toBe('Select an objective…');
      expect(el('field-baseline')?.getAttribute('placeholder')).toBe('Current value');
      expect(el('field-target')?.getAttribute('placeholder')).toBe('End of 2026');
    });

    it('the target-set region has one accessible name, not two nested', async () => {
      await mount();
      expect(fixture.nativeElement.querySelectorAll('[aria-label="How is the target set?"], [aria-labelledby="kpiTargetHeading"]')).toHaveLength(1);
    });

    it('the SMT hint is amber when Yes is off, and not when slots remain', async () => {
      await mount({ detail: kpiDetail({ level: LEVEL_TACTICAL_VIEW, presentToSmt: false }) });
      expect(el('smt-disabled-text')?.classList.contains('kpi-editor__hint--warn')).toBe(true);
      await mount();
      expect(el('smt-remaining')?.classList.contains('kpi-editor__hint--warn')).toBe(false);
    });

    it('Direction spans two columns of the measurement grid, with Data source and Evidence beside it', async () => {
      await mount();
      const grid = el('field-direction')?.closest('.kpi-editor__grid--4') as HTMLElement;
      expect(grid).not.toBeNull();
      expect(el('field-direction')?.closest('.kpi-editor__span-2')).not.toBeNull();
      expect(grid.contains(el('field-data-source'))).toBe(true);
      expect(grid.contains(el('field-evidence'))).toBe(true);
    });

    it('the legacy owner line carries a history icon before its text', async () => {
      await mount({ detail: kpiDetail({ legacyOwnerText: 'Old owner' }) });
      expect(el('legacy-owner')?.querySelector('i.pi-history')).not.toBeNull();
    });

    it('A3: owner and custodian labels, hints, search icon and placeholder', async () => {
      await mount({ detail: kpiDetail({ owners: [], custodians: [] }) });
      const label = (id: string) =>
        (fixture.nativeElement.querySelector(`label[for="${id}"]`) as HTMLElement).textContent?.replace(/\s+/g, ' ').trim();
      expect(label('kpiOwnerPicker')).toBe('KPI owner * · accountable for the result');
      expect(label('kpiCustodianPicker')).toBe('KPI custodian * · responsible for reporting progress');
      expect(text('owner-hint')).toBe('Usually the director of the lead unit.');
      expect(text('custodian-hint')).toBe('Reports progress each year in Report KPIs.');
      expect(el('owners')?.querySelector('[data-testid="staff-search-icon"]')).not.toBeNull();
      expect((fixture.nativeElement.querySelector('#kpiOwnerPicker') as HTMLInputElement).getAttribute('placeholder')).toBe(
        'Search Alliance staff by name or email'
      );
    });

    it('A7: a space between the red * and the aside in every label that has both', async () => {
      await mount({ detail: null });
      const spaced = Array.from(fixture.nativeElement.querySelectorAll('label, span.label')) as HTMLElement[];
      const withBoth = spaced.filter(node => node.querySelector('.text-red-500') && node.querySelector('.kpi-editor__aside'));
      expect(withBoth.length).toBeGreaterThanOrEqual(4);
      withBoth.forEach(node => expect(node.textContent).toMatch(/\* +·/));
    });

    it('A8: Unit of measure and Frequency show a placeholder; A9: Indicator and Objective overlays use the field-width panel', async () => {
      await mount({ detail: null });
      expect(el('field-unit')?.querySelector('.p-select-label')?.textContent?.trim()).toBe('Select a unit…');
      expect(el('field-frequency')?.querySelector('.p-select-label')?.textContent?.trim()).toBe('Select…');
      expect(select('field-indicator').panelStyleClass).toBe('kpi-select-panel');
      expect(select('field-objective').panelStyleClass).toBe('kpi-select-panel');
    });

    it('N1: the Joint hint follows the choice', async () => {
      await mount();
      await press(el('joint-no'));
      expect(text('joint-hint')).toBe('Each department reports only its own result.');
      await press(el('joint-yes'));
      expect(text('joint-hint')).toBe('Units can add collaborating units and the value shared, so results are not counted twice.');
    });

    it('A3: the legacy owner line replaces the usual-owner hint when the KPI has one', async () => {
      await mount({ detail: kpiDetail({ legacyOwnerText: 'Old owner' }) });
      expect(el('owner-hint')).toBeNull();
      expect(text('legacy-owner')).toBe('In the tracking tool: Old owner');
    });
  });

  describe('indicator and objective (R-KPI-007)', () => {
    const labelsOf = () => labels(fixture.componentInstance.objectiveOptions());
    const placeholderOf = () => el('field-objective')?.querySelector('.p-select-label')?.textContent?.trim();

    it('lists only the objectives linked to the indicator', async () => {
      await mount({ detail: null, indicatorFilter: 101 });
      expect(
        fixture.componentInstance
          .objectiveOptions()
          .map(o => o.id)
          .sort()
      ).toEqual([501, 503]);
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('· linked to 1.1');
      expect(fixture.nativeElement.textContent).not.toContain('listed first');
    });

    it('no indicator: no options, the select is disabled with "Select an indicator first"', async () => {
      await mount({ detail: null, indicatorFilter: null });
      expect(fixture.componentInstance.objectiveOptions()).toEqual([]);
      expect(select('field-objective').disabled).toBe(true);
      expect(placeholderOf()).toBe('Select an indicator first');
      expect(fixture.nativeElement.textContent).toContain('· linked to the indicator');
    });

    it('an indicator with no linked objectives: no options and "No objectives linked to <code>"', async () => {
      await mount({ detail: null, indicatorFilter: null });
      await choose('field-indicator', 110);
      expect(fixture.componentInstance.objectiveOptions()).toEqual([]);
      expect(placeholderOf()).toBe('No objectives linked to 1.10');
    });

    it('enables the select once an indicator is chosen', async () => {
      await mount({ detail: null, indicatorFilter: null });
      expect(select('field-objective').disabled).toBe(true);
      await choose('field-indicator', 101);
      expect(select('field-objective').disabled).toBe(false);
      expect(placeholderOf()).toBe('Select an objective…');
    });

    it('keeps a stored objective that is not linked, with a suffix, until another is chosen', async () => {
      await mount({ detail: kpiDetail({ objective: { id: 504, code: 'IOB4', statement: 'Unlinked objective' } }) });
      expect(labelsOf()).toEqual(['IOB1 First for 1.1', 'IOB3 Second for 1.1', 'IOB4 Unlinked objective (not linked to 1.1)']);
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBe(504);
      fixture.componentInstance.form.controls.objectiveId.setValue(501);
      await flush();
      expect(labelsOf()).toEqual(['IOB1 First for 1.1', 'IOB3 Second for 1.1']);
    });

    it('changing the indicator clears a chosen objective the new indicator does not link', async () => {
      await mount({ detail: kpiDetail() });
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBe(501);
      await choose('field-indicator', 110);
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBeNull();
    });

    it('changing the indicator keeps a chosen objective the new indicator also links', async () => {
      await mount({ detail: null, indicatorFilter: 101 });
      fixture.componentInstance.form.controls.objectiveId.setValue(503);
      await flush();
      await choose('field-indicator', 101);
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBe(503);
    });

    it('changing to an indicator with a single linked objective clears the old choice and preselects that one', async () => {
      await mount({ detail: kpiDetail() });
      await choose('field-indicator', 102);
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBe(502);
    });

    it('does not clear a stored non-linked objective on load', async () => {
      await mount({ detail: kpiDetail({ objective: { id: 504, code: 'IOB4', statement: 'Unlinked objective' } }) });
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBe(504);
    });

    it('preselects the only linked objective of the indicator, also when the indicator is picked later', async () => {
      await mount({ detail: null, indicatorFilter: 102 });
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBe(502);

      await mount({ detail: null, indicatorFilter: null });
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBeNull();
      await choose('field-indicator', 102);
      expect(fixture.componentInstance.form.controls.objectiveId.value).toBe(502);
    });

    it('shows the move message once the indicator of a stored KPI changes, and not before', async () => {
      await mount();
      expect(el('move-message')).toBeNull();
      await choose('field-indicator', 102);
      expect(text('move-message')).toBe('Saving moves this KPI from 1.1 to 1.2');
      await choose('field-indicator', 101);
      expect(el('move-message')).toBeNull();
    });
  });

  describe.each([
    ['original labels', LISTS_BY_KEY],
    ['renamed labels and changed codes', renameValues(LISTS_BY_KEY)]
  ])('level and SMT (R-KPI-010 AC.1, %s)', (_name, lists) => {
    it('resets SMT to No when the level changes Strategic -> Tactical, and disables Yes with the reason', async () => {
      await mount({ detail: kpiDetail({ presentToSmt: true }), lists });
      expect(pressed(el('smt-yes'))).toBe('true');
      expect(disabled(el('smt-yes'))).toBe(false);
      expect(el('smt-disabled-text')).toBeNull();

      await press(all('level-option')[1]);

      expect(pressed(all('level-option')[1])).toBe('true');
      expect(pressed(el('smt-no'))).toBe('true');
      expect(pressed(el('smt-yes'))).toBe('false');
      expect(disabled(el('smt-yes'))).toBe(true);
      expect(text('smt-disabled-text')).toBe('Only Strategic KPIs can be presented to the SMT. Set the KPI level first.');

      await press(el('editor-save'));
      expect(api['PATCH_InstitutionalKpi']).toHaveBeenCalledTimes(1);
      expect(api['PATCH_InstitutionalKpi'].mock.calls[0][1]).toMatchObject({ levelValueId: 12, presentToSmt: false });
    });

    it('leaves an unset SMT unset when the level changes', async () => {
      await mount({ detail: kpiDetail({ presentToSmt: null }), lists });
      await press(all('level-option')[1]);
      expect(pressed(el('smt-yes'))).toBe('false');
      expect(pressed(el('smt-no'))).toBe('false');
    });
  });

  it('shows the level hint and the remaining SMT slots, and the warning when none is selected', async () => {
    await mount({ indicatorSmt: [{ indicatorId: 101, smtCount: 1 }] });
    expect(text('level-hint')).toBe('Institutional direction, followed by the SMT.');
    expect(text('smt-remaining')).toBe('Up to 2 per indicator · 1 available for 1.1.');
    expect(el('smt-warning')).toBeNull();

    await mount({ indicatorSmt: [{ indicatorId: 101, smtCount: 0 }] });
    expect(text('smt-warning')).toBe('No KPI selected for the SMT yet. At least one Strategic KPI per indicator should be selected.');
    await press(el('smt-yes'));
    expect(el('smt-warning')).toBeNull();
  });

  describe('target mode and unit rows (R-KPI-009)', () => {
    const fourUnits = () =>
      kpiDetail({
        targetMode: 'BY_UNIT',
        targetValue: 12,
        units: [unitView(1, 'Africa', 4), unitView(2, 'Americas', 3), unitView(3, 'Asia', 3), unitView(4, 'Europe', 2)]
      });

    it('offers Targets by unit only when the unit allows it and more than one unit is chosen', async () => {
      await mount();
      expect(el('mode-by-unit')).toBeNull();
      expect(el('target-unavailable')).not.toBeNull();

      await chooseUnits([1, 2]);
      expect(el('mode-by-unit')).not.toBeNull();

      await choose('field-unit', 21);
      expect(el('mode-by-unit')).toBeNull();
    });

    it('computes a read-only sum from the unit targets as they are typed (KPI-017: 4/3/3/2 -> 12)', async () => {
      await mount({ detail: kpiDetail({ units: fourUnits().units, targetValue: 1 }) });
      await chooseUnits([1, 2, 3, 4]);
      await press(el('mode-by-unit'));
      expect(pressed(el('mode-by-unit'))).toBe('true');
      expect(all('target-row')).toHaveLength(4);
      expect(text('target-sum-value')).toBe('—');

      const inputs = all('unit-target-input') as HTMLInputElement[];
      for (const [index, value] of ['4', '3', '3', '2'].entries()) {
        inputs[index].value = value;
        inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
        await flush();
      }
      expect(text('target-sum-value')).toBe('12');
      expect(inputValue('field-target-sum')).toBe('12');
      expect((el('field-target-sum') as HTMLInputElement).readOnly).toBe(true);
      expect(text('target-sum-hint')).toBe('Sum of the unit targets below');

      await press(el('editor-save'));
      const body = api['PATCH_InstitutionalKpi'].mock.calls[0][1];
      expect(body).toMatchObject({
        targetMode: 'BY_UNIT',
        units: [
          { orgUnitId: 1, unitTarget: 4 },
          { orgUnitId: 2, unitTarget: 3 },
          { orgUnitId: 3, unitTarget: 3 },
          { orgUnitId: 4, unitTarget: 2 }
        ]
      });
      expect(body).not.toHaveProperty('targetValue');
    });

    it('shows no sum while any unit target is invalid, and sums valid or blank ones', async () => {
      await mount({ detail: kpiDetail({ units: fourUnits().units, targetValue: 1 }) });
      await chooseUnits([1, 2]);
      await press(el('mode-by-unit'));
      const type = async (index: number, value: string) => {
        const inputs = all('unit-target-input') as HTMLInputElement[];
        inputs[index].value = value;
        inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
        await flush();
      };

      await type(0, '4');
      expect(text('target-sum-value')).toBe('4'); // one blank + 4
      await type(1, '-3');
      expect(text('unit-target-error')).toBeTruthy();
      expect(text('target-sum-value')).toBe('—');
      expect(inputValue('field-target-sum')).toBe('');
      await type(1, '3');
      expect(text('target-sum-value')).toBe('7');
      expect(inputValue('field-target-sum')).toBe('7');
    });

    it('does not carry a sum built from invalid unit targets into Organization', async () => {
      await mount({ detail: kpiDetail({ units: fourUnits().units, targetValue: null }) });
      await chooseUnits([1, 2]);
      await press(el('mode-by-unit'));
      const inputs = all('unit-target-input') as HTMLInputElement[];
      for (const [index, value] of ['4', '-3'].entries()) {
        inputs[index].value = value;
        inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
        await flush();
      }
      await press(el('mode-organization'));
      expect(text('target-confirm')).not.toContain('(');
      await press(el('target-confirm-yes'));
      expect(inputValue('field-target')).toBe('');
    });

    describe('a unit target below the unit minimum', () => {
      const typeUnit = async (index: number, value: string, event?: Event) => {
        const inputs = all('unit-target-input') as HTMLInputElement[];
        inputs[index].value = value;
        inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
        await flush();
        if (event) {
          inputs[index].dispatchEvent(event);
          await flush();
        }
      };
      const mountTwoUnits = async (lists?: Record<string, ControlListValue[]>, unit?: typeof UNIT_PERCENT_VIEW) => {
        await mount({ detail: kpiDetail({ ...(unit ? { unit } : {}), units: fourUnits().units, targetValue: null }), ...(lists ? { lists } : {}) });
        await chooseUnits([1, 2]);
        await press(el('mode-by-unit'));
      };

      it('clamps to the minimum on blur: 4 and -3 -> 4 and 0, sum 4', async () => {
        await mountTwoUnits();
        await typeUnit(0, '4');
        await typeUnit(1, '-3');
        expect(text('unit-target-error')).toBe('Must be at least 0');
        await typeUnit(1, '-3', new Event('blur'));
        expect((all('unit-target-input')[1] as HTMLInputElement).value).toBe('0');
        expect(el('unit-target-error')).toBeNull();
        expect(text('target-sum-value')).toBe('4');
      });

      it('also clamps on Enter', async () => {
        await mountTwoUnits();
        await typeUnit(1, '-3', new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect((all('unit-target-input')[1] as HTMLInputElement).value).toBe('0');
      });

      it('does not clamp while typing: -3 without blur keeps the error and shows no sum', async () => {
        await mountTwoUnits();
        await typeUnit(0, '4');
        await typeUnit(1, '-3');
        expect((all('unit-target-input')[1] as HTMLInputElement).value).toBe('-3');
        expect(text('unit-target-error')).toBe('Must be at least 0');
        expect(text('target-sum-value')).toBe('—');
      });

      it('leaves a non-number alone on blur', async () => {
        await mountTwoUnits();
        await typeUnit(0, 'abc', new Event('blur'));
        expect((all('unit-target-input')[0] as HTMLInputElement).value).toBe('abc');
        expect(el('unit-target-error')).not.toBeNull();
      });

      it('does nothing when the unit has no minimum', async () => {
        const noMin = { ...UNIT_PERCENT_VIEW, id: 24, metadata: { value_type: 'decimal', decimals: 2, allows_unit_targets: true } };
        await mountTwoUnits({ ...LISTS_BY_KEY, 'kpi.unit_of_measure': [listValue(24, 'Score', noMin.metadata)] }, noMin);
        await typeUnit(1, '-3', new Event('blur'));
        expect((all('unit-target-input')[1] as HTMLInputElement).value).toBe('-3');
      });
    });

    it('adds and removes a unit row with its target and recalculates the sum', async () => {
      await mount({ detail: fourUnits() });
      expect(all('target-row')).toHaveLength(4);
      expect(text('target-sum-value')).toBe('12');
      await chooseUnits([1, 2, 3]);
      expect(all('target-row')).toHaveLength(3);
      expect(text('target-sum-value')).toBe('10');
    });

    it('asks before By unit -> Organization, keeps the sum on Confirm and keeps the unit targets on Keep', async () => {
      await mount({ detail: fourUnits() });
      await press(el('mode-organization'));
      expect(el('target-confirm')).not.toBeNull();
      expect(pressed(el('mode-by-unit'))).toBe('true');

      await press(el('target-confirm-no'));
      expect(el('target-confirm')).toBeNull();
      expect(all('target-row')).toHaveLength(4);

      await press(el('mode-organization'));
      await press(el('target-confirm-yes'));
      expect(el('target-rows')).toBeNull();
      expect(pressed(el('mode-organization'))).toBe('true');
      expect(inputValue('field-target')).toBe('12');
    });

    it('starts Organization -> By unit with empty unit targets', async () => {
      await mount({ detail: kpiDetail({ units: fourUnits().units, targetValue: 12 }) });
      await press(el('mode-by-unit'));
      expect((all('unit-target-input') as HTMLInputElement[]).map(input => input.value)).toEqual(['', '', '', '']);
    });

    it('switches By unit -> Organization, sum kept, when the unit changes Count -> Percentage', async () => {
      await mount({ detail: fourUnits() });
      expect(pressed(el('mode-by-unit'))).toBe('true');

      await choose('field-unit', 21);

      expect(el('mode-by-unit')).toBeNull();
      expect(el('target-rows')).toBeNull();
      expect(inputValue('field-target')).toBe('12');
      await press(el('editor-save'));
      expect(api['PATCH_InstitutionalKpi'].mock.calls[0][1]).toMatchObject({
        unitValueId: 21,
        targetMode: 'ORGANIZATION',
        targetValue: 12,
        units: [{ orgUnitId: 1 }, { orgUnitId: 2 }, { orgUnitId: 3 }, { orgUnitId: 4 }]
      });
    });

    it('switches By unit -> Organization with the sum of the remaining unit when units go 4 -> 1', async () => {
      await mount({ detail: fourUnits() });
      await chooseUnits([2]);
      expect(el('mode-by-unit')).toBeNull();
      expect(inputValue('field-target')).toBe('3');
      expect(text('target-unavailable')).toContain('more than one contributing unit');
    });

    it('validates a unit target and the sum against the unit metadata and blocks Save (R-KPI-008)', async () => {
      await mount({ detail: fourUnits() });
      const inputs = all('unit-target-input') as HTMLInputElement[];
      inputs[0].value = '4.5';
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      expect(text('unit-target-error')).toBe('Must be a whole number');
      expect(disabledSave()).toBe(true);
    });
  });

  describe('target value (R-KPI-008, D-KPI-5)', () => {
    it('blocks Save and names the bound when a percentage target is above 100', async () => {
      await mount({ detail: kpiDetail({ unit: UNIT_PERCENT_VIEW, targetValue: 50 }) });
      await type('field-target', '105');
      expect(text('target-error')).toBe('Must be at most 100');
      expect(disabledSave()).toBe(true);
      await type('field-target', '100');
      expect(el('target-error')).toBeNull();
      expect(disabledSave()).toBe(false);
    });

    it('shows a stored Yes/No target as Yes/No and writes it back as 1/0', async () => {
      await mount({
        detail: kpiDetail({ unit: { ...UNIT_PERCENT_VIEW, id: 23, metadata: { value_type: 'boolean', allows_unit_targets: false } }, targetValue: 1 })
      });
      expect(el('field-target-select')).not.toBeNull();
      expect(el('field-target-select')?.textContent).toContain('Yes');
      await press(el('editor-save'));
      expect(api['PATCH_InstitutionalKpi'].mock.calls[0][1]).toMatchObject({ targetValue: 1 });
    });

    it('shows the previous target of a carried KPI as a read-only reference', async () => {
      await mount({ detail: kpiDetail({ previousTarget: 8, targetValue: null }) });
      expect(text('previous-target')).toBe('2025 target: 8');
    });
  });

  describe('accountability (R-KPI-011)', () => {
    it('uses two pickers with their own ids and labels, and shows the legacy owner text', async () => {
      await mount({ detail: kpiDetail({ legacyOwnerText: 'All process owners should contribute TBC' }) });
      expect(fixture.nativeElement.querySelector('label[for="kpiOwnerPicker"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'KPI owner * · accountable for the result'
      );
      expect(fixture.nativeElement.querySelector('label[for="kpiCustodianPicker"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'KPI custodian * · responsible for reporting progress'
      );
      expect(fixture.nativeElement.querySelector('#kpiOwnerPicker')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('#kpiCustodianPicker')).not.toBeNull();
      expect(text('legacy-owner')).toBe('In the tracking tool: All process owners should contribute TBC');
      const owners = el('owners')?.querySelectorAll('[data-testid="staff-chip"]');
      expect(owners).toHaveLength(1);
    });

    it('keeps an inactive stored person, shown as inactive', async () => {
      await mount({ detail: kpiDetail({ owners: [person('C9', 'Old Owner', false)] }) });
      expect(el('owners')?.querySelector('[data-testid="staff-inactive"]')).not.toBeNull();
    });
  });

  describe('leaving (R-KPI-019 AC.1)', () => {
    it('closes at once when nothing changed', async () => {
      await mount();
      await press(el('editor-cancel'));
      expect(actions.showGlobalAlert).not.toHaveBeenCalled();
      expect(state.view()).toBe('list');
    });

    it('asks before leaving with unsaved changes, and Discard leaves while Keep editing stays', async () => {
      await mount();
      await type('field-statement', 'A different statement');
      await press(el('editor-back'));
      expect(state.view()).toBe('editor');
      expect(actions.showGlobalAlert).toHaveBeenCalledTimes(1);
      const alert = actions.showGlobalAlert.mock.calls[0][0];
      expect(alert).toMatchObject({ summary: 'Discard changes?', confirmCallback: { label: 'Discard' }, cancelCallback: { label: 'Keep editing' } });

      alert.cancelCallback.event();
      expect(state.view()).toBe('editor');
      alert.confirmCallback.event();
      expect(state.view()).toBe('list');
    });

    it('does not count a saved form as unsaved', async () => {
      await mount();
      await type('field-statement', 'Saved statement');
      api['PATCH_InstitutionalKpi'].mockResolvedValueOnce(ok(kpiDetail({ statement: 'Saved statement' })));
      await press(el('editor-save'));
      await press(el('editor-cancel'));
      expect(actions.showGlobalAlert).not.toHaveBeenCalled();
      expect(state.view()).toBe('list');
    });
  });

  describe('saving (R-KPI-006, 015, 019)', () => {
    it('creates, shows the Id toast, stays in the editor and saves again as an update', async () => {
      await mount({ detail: null, indicatorFilter: 102 });
      await type('field-statement', 'Reduce the cycle time');
      await press(el('editor-save'));

      expect(api['POST_InstitutionalKpi']).toHaveBeenCalledTimes(1);
      expect(api['POST_InstitutionalKpi'].mock.calls[0][0]).toMatchObject({
        portfolioId: 2,
        year: 2026,
        indicatorElementId: 102,
        objectiveId: 502,
        statement: 'Reduce the cycle time',
        targetMode: 'ORGANIZATION',
        owners: [],
        custodians: []
      });
      expect(actions.showToast).toHaveBeenCalledWith({ severity: 'success', summary: 'Saved', detail: 'KPI-136 saved' });
      expect(el('kpi-editor')).not.toBeNull();
      expect(state.view()).toBe('editor');
      expect(text('editor-code')).toBe('KPI-136');
      expect(api['GET_InstitutionalKpiYear']).toHaveBeenCalled();

      await type('field-statement', 'Reduce the cycle time further');
      await press(el('editor-save'));
      expect(api['PATCH_InstitutionalKpi']).toHaveBeenCalledWith(
        99,
        expect.objectContaining({ rowVersion: 3, statement: 'Reduce the cycle time further' })
      );
      expect(api['POST_InstitutionalKpi']).toHaveBeenCalledTimes(1);
    });

    it('shows a version 409 as an alert with who and when, and Reload reads the KPI again', async () => {
      await mount();
      api['PATCH_InstitutionalKpi'].mockResolvedValueOnce(
        failure(409, {
          description: 'ConflictException',
          errors: {
            description: 'This KPI was changed by Ana Perez at 14:30. Reload to see their changes.',
            field: 'rowVersion',
            changedBy: 'Ana Perez',
            changedAt: '2026-12-01T14:30:00.000Z',
            rowVersion: 4
          }
        })
      );
      await type('field-statement', 'Mine');
      await press(el('editor-save'));

      expect(actions.showGlobalAlert).toHaveBeenCalledTimes(1);
      const alert = actions.showGlobalAlert.mock.calls[0][0];
      expect(alert.detail).toMatch(/^This KPI was changed by Ana Perez at \d{1,2}:\d{2}/);
      expect(alert.confirmCallback.label).toBe('Reload');
      expect(actions.showToast).not.toHaveBeenCalled();
      expect(el('editor-form-error')).toBeNull();

      alert.confirmCallback.event();
      await flush();
      expect(api['GET_InstitutionalKpiDetail']).toHaveBeenCalledTimes(2);
      expect(inputValue('field-statement')).toBe('Reduce the cycle time');
    });

    it('shows a lock-conflict 409 as "try again" without a Reload alert', async () => {
      await mount();
      api['PATCH_InstitutionalKpi'].mockResolvedValueOnce(
        failure(409, { description: 'ConflictException', errors: { description: 'Another change is in progress, try again', retryable: true } })
      );
      await type('field-statement', 'Mine');
      await press(el('editor-save'));
      expect(actions.showGlobalAlert).not.toHaveBeenCalled();
      expect(text('editor-form-error')).toContain('try again');
    });

    it('shows the SMT cap 409 under the SMT control', async () => {
      await mount();
      api['PATCH_InstitutionalKpi'].mockResolvedValueOnce(
        failure(409, {
          description: 'ConflictException',
          errors: { description: 'This indicator already has 2 KPIs for the SMT', field: 'presentToSmt' }
        })
      );
      await press(el('smt-yes'));
      await press(el('editor-save'));
      expect(text('smt-error')).toBe('This indicator already has 2 KPIs for the SMT');
    });

    it('lists every field error of a 400', async () => {
      await mount();
      api['PATCH_InstitutionalKpi'].mockResolvedValueOnce(
        failure(400, {
          description: 'BadRequestException',
          errors: {
            description: '2 field(s) are not valid',
            errors: [
              { field: 'target', rule: 'above_max', message: 'target is too high' },
              { field: 'baseline', rule: 'x', message: 'baseline is odd' }
            ]
          }
        })
      );
      await type('field-statement', 'Mine');
      await press(el('editor-save'));
      expect(text('editor-form-error')).toBe('target is too high baseline is odd');
    });
  });

  describe('contributing units picker (T-17, R-KPI-012)', () => {
    it('shows the stored units as chips, and a stored unit missing from the year struck with its reason', async () => {
      await mount({ detail: kpiDetail({ units: [unitView(1, 'Africa'), unitView(9, 'Old unit', null, false)] }) });
      const chips = all('unit-chip');
      expect(chips.map(chip => chip.querySelector('[data-testid="unit-chip-label"]')?.textContent?.trim())).toEqual(['Africa', 'Old unit']);
      expect(chips[0].classList.contains('unit-picker__chip--missing')).toBe(false);
      expect(chips[1].classList.contains('unit-picker__chip--missing')).toBe(true);
      expect(chips[1].querySelector('[data-testid="unit-chip-reason"]')?.textContent?.trim()).toBe('Not in the 2026 structure');
    });

    it('removing the missing unit makes the KPI complete again, and the picker is offered only the year structure', async () => {
      await mount({ detail: kpiDetail({ units: [unitView(1, 'Africa'), unitView(9, 'Old unit', null, false)] }) });
      expect(text('completeness-banner')).toBe('1 required field still empty: Old unit (not in the 2026 structure).');
      (all('unit-chip-remove')[1] as HTMLButtonElement).click();
      await flush();
      expect(text('completeness-banner')).toBe('All required fields are complete');
      expect(fixture.componentInstance.orgUnits().map(unit => unit.id)).toEqual([1, 2, 3, 4]);
    });

    it('shows the joint-reporting 409 (shared contributions) at the control, in the server words', async () => {
      await mount({ detail: kpiDetail({ jointReporting: true }) });
      api['PATCH_InstitutionalKpi'].mockResolvedValueOnce(
        failure(409, {
          description: 'ConflictException',
          errors: {
            description: 'This KPI has 3 shared contributions in 2026. Remove them in Report KPIs first.',
            field: 'jointReporting',
            sharedContributions: 3
          }
        })
      );
      await press(el('joint-no'));
      await press(el('editor-save'));
      expect(text('joint-error')).toBe('This KPI has 3 shared contributions in 2026. Remove them in Report KPIs first.');
      expect(el('editor-form-error')).toBeNull();
      await press(el('joint-yes'));
      expect(el('joint-error')).toBeNull();
    });
  });

  // @akili-spec institutional-performance/kpi-reporting T-12 — R-RPT-001 (Publish only when complete, 409 messages), NFR-RPT-005.
  // Each case opens the editor, lets it render, and THEN acts (KZ-015): the click, the 409 and the new status are the transitions.
  describe('publish and back to draft (T-12, R-RPT-001)', () => {
    const conflict409 = (errors: Record<string, unknown>) => failure(409, { description: 'ConflictException', errors });
    const alertOf = () => actions.showGlobalAlert.mock.calls[0][0] as { severity: string; summary: string; detail: string };

    it('offers Publish on a complete Draft KPI year, and not Back to draft', async () => {
      await mount({ detail: kpiDetail({ status: 'DRAFT' }) });
      expect(text('completeness-banner')).toBe('All required fields are complete');
      expect(text('editor-publish')).toBe('Publish');
      expect(el('editor-unpublish')).toBeNull();
      expect(el('kpi-status-chip')?.dataset['status']).toBe('DRAFT');
    });

    it('does not offer Publish on an incomplete Draft KPI year', async () => {
      await mount({ detail: kpiDetail({ status: 'DRAFT', baseline: null, completeness: ['baseline'] }) });
      expect(text('completeness-banner')).toBe('1 required field still empty: baseline.');
      expect(el('editor-publish')).toBeNull();
      expect(el('editor-unpublish')).toBeNull();
    });

    it('offers Back to draft, not Publish, on a Published KPI year', async () => {
      await mount({ detail: kpiDetail({ status: 'PUBLISHED' }) });
      expect(text('editor-unpublish')).toBe('Back to draft');
      expect(el('editor-publish')).toBeNull();
      expect(el('kpi-status-chip')?.dataset['status']).toBe('PUBLISHED');
    });

    it('offers neither in a read-only year', async () => {
      await mount({ detail: kpiDetail({ status: 'DRAFT' }), phase: 'past' });
      expect(el('editor-publish')).toBeNull();
      expect(el('editor-unpublish')).toBeNull();
    });

    it('withdraws Publish when a required field is emptied after the editor opened, and again once it has an unsaved edit', async () => {
      await mount({ detail: kpiDetail({ status: 'DRAFT' }) });
      expect(el('editor-publish')).not.toBeNull();
      await type('field-baseline', '');
      expect(el('editor-publish')).toBeNull();
      await type('field-baseline', '13');
      // Complete again, but the form differs from what was saved: the server would publish the stored state.
      expect(el('editor-publish')).toBeNull();
      await type('field-baseline', '12');
      expect(el('editor-publish')).not.toBeNull();
    });

    it('publishes with the version read, then shows the Published chip and Back to draft', async () => {
      await mount({ detail: kpiDetail({ status: 'DRAFT' }) });
      await press(el('editor-publish'));
      expect(api['POST_KpiPublish']).toHaveBeenCalledWith(7, 3);
      expect(el('kpi-status-chip')?.dataset['status']).toBe('PUBLISHED');
      expect(text('kpi-status-chip')).toBe('Published');
      expect(el('editor-publish')).toBeNull();
      expect(text('editor-unpublish')).toBe('Back to draft');
      expect(actions.showToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Published' }));
      expect(api['GET_InstitutionalKpiYear']).toHaveBeenCalledTimes(1);
    });

    it('goes back to draft with the version read, then shows the Draft chip and Publish', async () => {
      await mount({ detail: kpiDetail({ status: 'PUBLISHED' }) });
      await press(el('editor-unpublish'));
      expect(api['POST_KpiUnpublish']).toHaveBeenCalledWith(7, 3);
      expect(el('kpi-status-chip')?.dataset['status']).toBe('DRAFT');
      expect(el('editor-unpublish')).toBeNull();
      expect(text('editor-publish')).toBe('Publish');
    });

    it('lists the missing items of a Publish 409 in the alert and stays Draft', async () => {
      await mount({ detail: kpiDetail({ status: 'DRAFT' }) });
      api['POST_KpiPublish'].mockResolvedValueOnce(
        conflict409({
          description: 'KPI-007 cannot be published for 2026: it is missing baseline, KPI owner.',
          rule: 'incomplete',
          missing: ['baseline', 'KPI owner']
        })
      );
      await press(el('editor-publish'));
      expect(actions.showGlobalAlert).toHaveBeenCalledTimes(1);
      expect(alertOf().summary).toBe('Cannot publish');
      expect(alertOf().detail).toContain('baseline, KPI owner');
      expect(el('kpi-status-chip')?.dataset['status']).toBe('DRAFT');
      expect(el('editor-publish')).not.toBeNull();
      expect(actions.showToast).not.toHaveBeenCalled();
    });

    it('names the report count of a Back to draft 409 in the alert and stays Published', async () => {
      await mount({ detail: kpiDetail({ status: 'PUBLISHED' }) });
      api['POST_KpiUnpublish'].mockResolvedValueOnce(
        conflict409({
          description: '1 report exists for this KPI in 2026. Back to draft is only possible when no unit has a Draft or Submitted report.',
          rule: 'reports_exist',
          reports: 1
        })
      );
      await press(el('editor-unpublish'));
      expect(alertOf().summary).toBe('Cannot move back to draft');
      expect(alertOf().detail).toContain('1 report exists for this KPI in 2026.');
      expect(el('kpi-status-chip')?.dataset['status']).toBe('PUBLISHED');
      expect(el('editor-unpublish')).not.toBeNull();
    });

    it('appends the missing items when the 409 description does not carry them', async () => {
      await mount({ detail: kpiDetail({ status: 'DRAFT' }) });
      api['POST_KpiPublish'].mockResolvedValueOnce(conflict409({ description: 'KPI-007 cannot be published for 2026.', missing: ['baseline'] }));
      await press(el('editor-publish'));
      expect(alertOf().detail).toBe('KPI-007 cannot be published for 2026. Missing: baseline.');
    });

    it('sends a stale version to the Reload alert, as a save does', async () => {
      await mount({ detail: kpiDetail({ status: 'DRAFT' }) });
      api['POST_KpiPublish'].mockResolvedValueOnce(
        conflict409({ description: 'This KPI was changed.', field: 'rowVersion', changedBy: 'Ana Perez', changedAt: '2026-11-30T10:00:00.000Z' })
      );
      await press(el('editor-publish'));
      expect(alertOf().summary).toBe('This KPI changed');
    });
  });

  describe('delete and History (T-17, R-KPI-013, 014)', () => {
    const alertOf = () => actions.showGlobalAlert.mock.calls[0][0];

    it('offers neither Delete nor History on a KPI that is not saved yet', async () => {
      await mount({ detail: null });
      expect(el('editor-delete')).toBeNull();
      expect(el('editor-history')).toBeNull();
    });

    it('asks first, naming the Id and the statement, and deletes nothing until Delete is confirmed', async () => {
      await mount({ detail: kpiDetail({ statement: 'Cut <b>cycle</b> time' }) });
      await press(el('editor-delete'));
      expect(api['DELETE_InstitutionalKpi']).not.toHaveBeenCalled();
      expect(actions.showGlobalAlert).toHaveBeenCalledTimes(1);
      expect(alertOf().detail).toBe('Delete KPI-007 · Cut &lt;b&gt;cycle&lt;/b&gt; time from 2026? The other years are not changed.');
      expect(alertOf().confirmCallback.label).toBe('Delete');
      expect(alertOf().cancelCallback.label).toBe('Cancel');
    });

    it('Cancel deletes nothing', async () => {
      await mount();
      await press(el('editor-delete'));
      alertOf().cancelCallback.event();
      await flush();
      expect(api['DELETE_InstitutionalKpi']).not.toHaveBeenCalled();
      expect(state.view()).toBe('editor');
    });

    it('Delete sends the row version, tells the user, leaves the editor and reads the year again', async () => {
      await mount();
      const load = jest.spyOn(state, 'load').mockResolvedValue();
      await press(el('editor-delete'));
      alertOf().confirmCallback.event();
      await flush();
      expect(api['DELETE_InstitutionalKpi']).toHaveBeenCalledWith(7, 3);
      expect(actions.showToast).toHaveBeenCalledWith({ severity: 'success', summary: 'Deleted', detail: 'KPI-007 deleted from 2026' });
      expect(state.view()).toBe('list');
      expect(load).toHaveBeenCalledTimes(1);
    });

    it('is disabled, with its reason, when the report-count seam reports reports for the year (count > 0)', async () => {
      await mount({ detail: kpiDetail({ reports: 2 }) });
      expect((el('editor-delete') as HTMLButtonElement).disabled).toBe(true);
      expect(el('editor-delete-wrap')?.getAttribute('title')).toBe('Reports exist. Delete is not possible for this year.');
      expect(text('delete-reason')).toBe('Reports exist. Delete is not possible for this year.');
      (el('editor-delete') as HTMLButtonElement).click();
      await flush();
      expect(actions.showGlobalAlert).not.toHaveBeenCalled();
      expect(api['DELETE_InstitutionalKpi']).not.toHaveBeenCalled();
    });

    it('is enabled when the seam reports no reports (count 0)', async () => {
      await mount({ detail: kpiDetail({ reports: 0 }) });
      expect((el('editor-delete') as HTMLButtonElement).disabled).toBe(false);
      expect(el('editor-delete-wrap')?.getAttribute('title')).toBeNull();
    });

    it('shows the server\'s "Reports exist" 409 and stays in the editor', async () => {
      await mount();
      api['DELETE_InstitutionalKpi'].mockResolvedValueOnce(
        failure(409, {
          description: 'ConflictException',
          errors: { description: 'Reports exist. Delete is not possible for this year.', reports: 1 }
        })
      );
      await press(el('editor-delete'));
      alertOf().confirmCallback.event();
      await flush();
      expect(text('editor-form-error')).toBe('Reports exist. Delete is not possible for this year.');
      expect(state.view()).toBe('editor');
      expect(actions.showToast).not.toHaveBeenCalled();
    });

    it('shows a version 409 on delete as the Reload alert, and a lock conflict as "try again"', async () => {
      await mount();
      api['DELETE_InstitutionalKpi'].mockResolvedValueOnce(
        failure(409, {
          description: 'ConflictException',
          errors: {
            description: 'This KPI was changed by Ana Perez at 14:30. Reload to see their changes.',
            field: 'rowVersion',
            changedBy: 'Ana Perez',
            changedAt: '2026-12-01T14:30:00.000Z',
            rowVersion: 4
          }
        })
      );
      await press(el('editor-delete'));
      alertOf().confirmCallback.event();
      await flush();
      // Call 0 was the confirmation; call 1 is the version-conflict alert.
      const reload = actions.showGlobalAlert.mock.calls[1][0];
      expect(reload.detail).toMatch(/^This KPI was changed by Ana Perez at \d{1,2}:\d{2}/);
      expect(reload.confirmCallback.label).toBe('Reload');

      api['DELETE_InstitutionalKpi'].mockResolvedValueOnce(
        failure(409, { description: 'ConflictException', errors: { description: 'Another change is in progress, try again', retryable: true } })
      );
      await press(el('editor-delete'));
      actions.showGlobalAlert.mock.calls[2][0].confirmCallback.event();
      await flush();
      expect(text('editor-form-error')).toContain('try again');
    });

    it('the History link opens the dialog for this KPI in the selected year', async () => {
      await mount();
      await press(el('editor-history'));
      expect(api['GET_InstitutionalKpiHistory']).toHaveBeenCalledWith(2, 2026, 7);
      expect(document.body.querySelector('.p-dialog-title')?.textContent?.trim()).toBe('History · KPI-007 · 2026');
    });
  });

  it('shows a stored unit that is not in the year structure with its reason, and counts it as missing', async () => {
    await mount({
      detail: kpiDetail({ targetMode: 'BY_UNIT', targetValue: 7, units: [unitView(1, 'Africa', 4), unitView(9, 'Old unit', 3, false)] })
    });
    expect(text('unit-not-in-structure')).toBe('Not in the 2026 structure');
    expect(text('completeness-banner')).toBe('1 required field still empty: Old unit (not in the 2026 structure).');
  });

  it('keeps a Tactical stored level when the stored SMT is already No', async () => {
    await mount({ detail: kpiDetail({ level: LEVEL_TACTICAL_VIEW, presentToSmt: false }) });
    expect(pressed(all('level-option')[1])).toBe('true');
    expect(pressed(el('smt-no'))).toBe('true');
    expect(disabled(el('smt-yes'))).toBe(true);
  });

  // @akili-spec changes/kpi-reporting-year T-05 — R-KRY-006 (editor in a past year, RY moves while the editor is open), design §7.3, P-8, P-11, P-12.
  // The real editor, real p-select and p-autoComplete: a property that lives in the DOM is asserted on the DOM (KZ-001).
  // KZ-017: jsdom has no layout, so the fieldset reset (grid does not shift) and the look of a disabled control go to the owner's native run.
  describe('read-only year (T-05)', () => {
    // p-select's overlay reads window.matchMedia, which jsdom lacks: without it no select can ever open, and "stays shut" would be inert.
    beforeAll(() => {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: (query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false
        })
      });
    });
    const YES_NO_BY_UNIT = { ...YES_NO_META, allows_unit_targets: true };
    const lists = (): Record<string, ControlListValue[]> => ({
      ...LISTS_BY_KEY,
      'kpi.unit_of_measure': [listValue(23, 'Yes/No', YES_NO_BY_UNIT)]
    });
    const yesNoUnit = { ...UNIT_PERCENT_VIEW, id: 23, metadata: YES_NO_BY_UNIT };
    // Yes/No, one organization target: the editor's own target select (ngModel) is rendered next to the 4 formControlName selects.
    const organizationDetail = () => kpiDetail({ unit: yesNoUnit, targetValue: 1 });
    // Yes/No by unit: the target section's select (ngModel) is rendered, one per contributing unit.
    const byUnitDetail = () =>
      kpiDetail({ unit: yesNoUnit, targetMode: 'BY_UNIT', targetValue: 1, units: [unitView(1, 'Africa', 1), unitView(2, 'Americas', 0)] });
    const SELECTS = ['field-indicator', 'field-objective', 'field-unit', 'field-target-select', 'field-frequency'];
    const form = () => fixture.componentInstance.form;
    const formValue = () => JSON.stringify(form().getRawValue());
    const overlayOpen = () => document.body.querySelectorAll('.p-select-overlay').length > 0;
    /** Clicks the select's own box, as a person does, and reports whether its panel opened. */
    const clickSelect = async (node: HTMLElement | null | undefined): Promise<boolean> => {
      const box = node?.matches('.p-select') ? node : (node?.querySelector('.p-select') as HTMLElement);
      box.click();
      await flush();
      const opened = overlayOpen();
      document.querySelectorAll('.p-select-overlay').forEach(overlay => overlay.remove());
      return opened;
    };
    const targetSectionSelects = () => all('unit-target-input');
    // KZ-017: jsdom also stops a click inside a disabled fieldset, which a browser does not do for a div role=combobox (P-8). So the click
    // alone cannot tell the fieldset from the select's own bind; the select's own flag is what a browser acts on, and is read here too.
    const flags = (testIds: string[]) => Object.fromEntries(testIds.map(id => [id, select(id).disabled]));
    const targetSectionFlags = () =>
      fixture.debugElement.queryAll(By.css('[data-testid="unit-target-input"]')).map(node => (node.componentInstance as Select).disabled);
    const nativeFields = () =>
      ['field-statement', 'field-calculation', 'field-baseline', 'field-data-source', 'field-evidence', 'field-comments'].map(
        id => el(id) as HTMLInputElement
      );
    const searchInputs = () =>
      ['kpiOwnerPicker', 'kpiCustodianPicker', 'kpiUnits'].map(id => fixture.nativeElement.querySelector(`#${id}`) as HTMLInputElement);
    const sectionButtons = () => Array.from(fixture.nativeElement.querySelectorAll('fieldset button')) as HTMLButtonElement[];
    const pastYears = (): { year: number; count: number; phase: KpiYearPhase }[] => [{ year: 2026, count: 1, phase: 'past' }];
    const reportingYears = (): { year: number; count: number; phase: KpiYearPhase }[] => [{ year: 2026, count: 1, phase: 'reporting' }];
    const conflict409 = () =>
      failure(409, {
        description: 'ConflictException',
        errors: {
          description: '2026 is read-only: years before the reporting year (2027) cannot be changed.',
          rule: 'year_read_only',
          year: 2026,
          reportingYear: 2027
        }
      });

    describe('the enabled case (proves the helper can open what it claims stays shut)', () => {
      it('opens every select with a click when the year is the reporting year', async () => {
        await mount({ detail: organizationDetail(), lists: lists(), phase: 'reporting' });
        expect(state.readOnly()).toBe(false);
        for (const id of SELECTS) expect([id, await clickSelect(el(id))]).toEqual([id, true]);
        expect(Object.values(flags(SELECTS))).toEqual([false, false, false, false, false]);
      });

      it('opens the target section select of a Yes/No by-unit KPI', async () => {
        await mount({ detail: byUnitDetail(), lists: lists(), phase: 'reporting' });
        const selects = targetSectionSelects();
        expect(selects).toHaveLength(2);
        for (const select of selects) expect(await clickSelect(select)).toBe(true);
        expect(targetSectionFlags()).toEqual([false, false]);
      });

      it('keeps every control enabled, shows Save and Delete and the Cancel label', async () => {
        await mount({ phase: 'reporting' });
        expect(form().disabled).toBe(false);
        expect(nativeFields().every(field => !field.matches(':disabled'))).toBe(true);
        expect(searchInputs().every(field => !field.matches(':disabled'))).toBe(true);
        expect((fixture.nativeElement.querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(false);
        // Some buttons are off by their own rule (a segment that a Tactical level rules out); the fieldset adds nothing.
        expect(sectionButtons().some(button => !button.matches(':disabled'))).toBe(true);
        expect(disabled(all('direction-option')[0])).toBe(false);
        expect(el('editor-save')).not.toBeNull();
        expect(el('editor-delete')).not.toBeNull();
        expect(text('editor-cancel')).toBe('Cancel');
      });

      it('opens the Browse dialog of the unit picker', async () => {
        await mount({ phase: 'reporting' });
        await press(el('unit-browse'));
        expect(document.body.querySelector('.p-dialog')).not.toBeNull();
      });
    });

    describe('a past year (R-KRY-006 editor)', () => {
      it('opens none of the 5 editor selects, and no form value changes', async () => {
        await mount({ detail: organizationDetail(), lists: lists(), phase: 'past' });
        expect(state.readOnly()).toBe(true);
        const before = formValue();
        const opened: Record<string, boolean> = {};
        for (const id of SELECTS) opened[id] = await clickSelect(el(id));
        expect(opened).toEqual({
          'field-indicator': false,
          'field-objective': false,
          'field-unit': false,
          'field-target-select': false,
          'field-frequency': false
        });
        expect(flags(SELECTS)).toEqual({
          'field-indicator': true,
          'field-objective': true,
          'field-unit': true,
          'field-target-select': true,
          'field-frequency': true
        });
        expect(formValue()).toBe(before);
      });

      it('opens none of the target section selects of a Yes/No by-unit KPI', async () => {
        await mount({ detail: byUnitDetail(), lists: lists(), phase: 'past' });
        const selects = targetSectionSelects();
        expect(selects).toHaveLength(2);
        const before = formValue();
        for (const select of selects) expect(await clickSelect(select)).toBe(false);
        expect(targetSectionFlags()).toEqual([true, true]);
        expect(formValue()).toBe(before);
      });

      it('disables the text fields, the search boxes, the segmented controls and every button inside the sections', async () => {
        await mount({ phase: 'past' });
        expect(nativeFields().map(field => field.matches(':disabled'))).toEqual([true, true, true, true, true, true]);
        expect(searchInputs().map(field => field.matches(':disabled'))).toEqual([true, true, true]);
        const buttons = sectionButtons();
        expect(buttons.length).toBeGreaterThan(0);
        expect(buttons.filter(button => !button.matches(':disabled')).map(button => button.getAttribute('data-testid'))).toEqual([]);
      });

      it('does not open the Browse dialog', async () => {
        await mount({ phase: 'past' });
        await press(el('unit-browse'));
        expect(document.body.querySelector('.p-dialog')).toBeNull();
      });

      it('hides Save and Delete and reads Close; back, History and Close stay enabled', async () => {
        await mount({ phase: 'past' });
        expect(el('editor-save')).toBeNull();
        expect(el('editor-delete')).toBeNull();
        expect(text('editor-cancel')).toBe('Close');
        expect((el('editor-cancel') as HTMLButtonElement).disabled).toBe(false);
        expect((el('editor-history') as HTMLButtonElement).disabled).toBe(false);
        expect(el('editor-back')?.querySelector('button')?.disabled).toBe(false);
      });

      it('History opens the dialog', async () => {
        await mount({ phase: 'past' });
        await press(el('editor-history'));
        expect(document.body.querySelector('.p-dialog-title')?.textContent?.trim()).toBe('History · KPI-007 · 2026');
      });

      it('Close and back leave the editor at once, with no prompt', async () => {
        await mount({ phase: 'past' });
        await press(el('editor-cancel'));
        expect(state.view()).toBe('list');
        expect(actions.showGlobalAlert).not.toHaveBeenCalled();

        await mount({ phase: 'past' });
        await press(el('editor-back'));
        expect(state.view()).toBe('list');
        expect(actions.showGlobalAlert).not.toHaveBeenCalled();
      });

      it('Enter in a field does not call the save API', async () => {
        await mount({ phase: 'past' });
        el('editor-form')?.dispatchEvent(new Event('submit'));
        await flush();
        expect(api['PATCH_InstitutionalKpi']).not.toHaveBeenCalled();
        expect(api['POST_InstitutionalKpi']).not.toHaveBeenCalled();
      });

      it('a normal editor still saves on Enter (the guard is not inert)', async () => {
        await mount({ phase: 'reporting' });
        el('editor-form')?.dispatchEvent(new Event('submit'));
        await flush();
        expect(api['PATCH_InstitutionalKpi']).toHaveBeenCalledTimes(1);
      });
    });

    describe('the year turns read-only while the editor is open (KZ-015: the transition, not the end state)', () => {
      it('disables the form without a prompt on Close, and keeps what was typed on screen', async () => {
        await mount({ phase: 'reporting' });
        await type('field-statement', 'Typed before the flip');
        expect(el('editor-save')).not.toBeNull();

        state.years.set(pastYears());
        await flush();

        expect(state.readOnly()).toBe(true);
        expect(form().disabled).toBe(true);
        expect(inputValue('field-statement')).toBe('Typed before the flip');
        expect(el('editor-save')).toBeNull();
        expect(text('editor-cancel')).toBe('Close');

        await press(el('editor-cancel'));
        expect(actions.showGlobalAlert).not.toHaveBeenCalled();
        expect(state.view()).toBe('list');
      });

      it('enables the form again, only on the change back from read-only', async () => {
        let enable: jest.SpyInstance | undefined;
        await mount({
          phase: 'reporting',
          beforeRender: component => {
            enable = jest.spyOn(component.form, 'enable');
          }
        });
        expect(enable).not.toHaveBeenCalled();

        state.years.set(pastYears());
        await flush();
        expect(form().disabled).toBe(true);
        expect(enable).not.toHaveBeenCalled();

        state.years.set(reportingYears());
        await flush();
        expect(enable).toHaveBeenCalledTimes(1);
        expect(form().disabled).toBe(false);
        expect(el('editor-save')).not.toBeNull();
        expect(el('field-statement')?.matches(':disabled')).toBe(false);
      });

      it('shows the server message of a 409 year_read_only on save, stays open, keeps the input and reads the context again', async () => {
        await mount({ phase: 'reporting' });
        const refresh = jest.spyOn(state, 'refreshContext').mockResolvedValue();
        api['PATCH_InstitutionalKpi'].mockResolvedValueOnce(conflict409());
        await type('field-statement', 'Typed in a year that just closed');
        await press(el('editor-save'));

        expect(text('editor-form-error')).toBe('2026 is read-only: years before the reporting year (2027) cannot be changed.');
        expect(state.view()).toBe('editor');
        expect(inputValue('field-statement')).toBe('Typed in a year that just closed');
        expect(refresh).toHaveBeenCalledTimes(1);
      });

      it('does the same on a 409 year_read_only on delete', async () => {
        await mount({ phase: 'reporting' });
        const refresh = jest.spyOn(state, 'refreshContext').mockResolvedValue();
        api['DELETE_InstitutionalKpi'].mockResolvedValueOnce(conflict409());
        await press(el('editor-delete'));
        await actions.showGlobalAlert.mock.calls[0][0].confirmCallback.event();
        await flush();

        expect(text('editor-form-error')).toBe('2026 is read-only: years before the reporting year (2027) cannot be changed.');
        expect(state.view()).toBe('editor');
        expect(refresh).toHaveBeenCalledTimes(1);
      });

      it('does not read the context again on a 409 that is not year_read_only', async () => {
        await mount({ phase: 'reporting' });
        const refresh = jest.spyOn(state, 'refreshContext').mockResolvedValue();
        api['PATCH_InstitutionalKpi'].mockResolvedValueOnce(
          failure(409, { description: 'ConflictException', errors: { description: 'Another change is in progress, try again', retryable: true } })
        );
        await type('field-statement', 'Mine');
        await press(el('editor-save'));
        expect(refresh).not.toHaveBeenCalled();
      });
    });
  });

  function disabledSave(): boolean {
    return (el('editor-save') as HTMLButtonElement).disabled;
  }
});
