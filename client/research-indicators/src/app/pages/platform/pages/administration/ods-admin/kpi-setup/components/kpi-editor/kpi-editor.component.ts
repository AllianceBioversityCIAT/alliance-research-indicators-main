import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { map } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { CustomProgressBarComponent } from '@shared/components/custom-progress-bar/custom-progress-bar.component';
import { ControlListValue } from '@shared/interfaces/control-lists.interface';
import {
  CreateKpiPayload,
  KpiFieldsPayload,
  KpiTargetMode,
  KpiUnitOption,
  KpiYearDetail,
  UpdateKpiPayload
} from '@shared/interfaces/institutional-kpis.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { FrameworkObjective } from '@shared/interfaces/strategy-framework.interface';
import { ActionsService } from '@shared/services/actions.service';
import { ApiService } from '@shared/services/api.service';
import { frameworkErrorOf } from '../../../framework/utils/framework-error.util';
import { StaffPickerComponent, StaffPickerPerson } from '../../../staff-picker/staff-picker.component';
import { guardDiscard } from '../../../unsaved-changes.util';
import {
  KpiIndicatorOption,
  KpiObjectiveOption,
  KpiOption,
  buildIndicatorOptions,
  buildKpiOptions,
  buildObjectiveOptions,
  isObjectiveLinked,
  completenessLabel,
  conflictOf,
  escapeHtml,
  numberText,
  parseTarget,
  preselectObjective,
  ruleMessage,
  saveErrorOf,
  statusConflictText,
  targetDisplay,
  toValueRefs,
  versionConflictText
} from '../../kpi-editor.util';
import { isByUnitAvailable, kpiCompleteness, resolveKpiRules, sumUnitTargets } from '../../kpi-rules';
import { KpiRulesState, KpiValueRef } from '../../kpi-rules.types';
import { KpiSetupStateService, isYearReadOnlyConflict } from '../../kpi-setup-state.service';
import { KpiHistoryDialogComponent, KpiHistoryRequest } from '../kpi-history-dialog/kpi-history-dialog.component';
import { KpiYearStatusChipComponent } from '../kpi-year-status-chip/kpi-year-status-chip.component';
import { KpiSegmentedComponent, KpiSegmentedOption } from '../kpi-segmented/kpi-segmented.component';
import { KpiTargetRow, KpiTargetSectionComponent } from '../kpi-target-section/kpi-target-section.component';
import { KpiUnitPickerComponent } from '../kpi-unit-picker/kpi-unit-picker.component';

const LISTS = {
  unit: 'kpi.unit_of_measure',
  direction: 'kpi.direction',
  frequency: 'kpi.measurement_frequency',
  level: 'kpi.level'
} as const;
const SMT_CAP = 2;

interface UnitInfo {
  label: string;
  notInStructure: boolean;
}

// @akili-spec institutional-performance/institutional-indicators T-16, T-17 — design §6.4, §6.5, §2.2; R-KPI-005..014, 015, 019; NFR-KPI-004.
// The KPI editor: one reactive form for a KPI year, live rules from the client mirror (kpi-rules.ts), save that stays in place.
// T-17: contributing units use the chips picker (type-ahead + Browse); the footer has History and Delete KPI (R-KPI-012, 013, 014).
// jsdom cannot judge layout, colour or focus rings (KZ-017); the unsaved prompt and the 409 alert are the shared global alert.
@Component({
  selector: 'app-kpi-editor',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FormsModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    TextareaModule,
    CustomProgressBarComponent,
    KpiSegmentedComponent,
    StaffPickerComponent,
    KpiTargetSectionComponent,
    KpiUnitPickerComponent,
    KpiHistoryDialogComponent,
    KpiYearStatusChipComponent
  ],
  templateUrl: './kpi-editor.component.html',
  styleUrl: './kpi-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KpiEditorComponent implements OnInit {
  readonly state = inject(KpiSetupStateService);
  private readonly api = inject(ApiService);
  private readonly actions = inject(ActionsService);
  private readonly fb = inject(FormBuilder);

  readonly form = this.fb.group({
    indicatorId: this.fb.control<number | null>(null),
    objectiveId: this.fb.control<number | null>(null),
    statement: this.fb.nonNullable.control(''),
    calculationMethod: this.fb.nonNullable.control(''),
    unitValueId: this.fb.control<number | null>(null),
    baseline: this.fb.nonNullable.control(''),
    target: this.fb.nonNullable.control(''),
    frequencyValueId: this.fb.control<number | null>(null),
    directionValueId: this.fb.control<number | null>(null),
    dataSource: this.fb.nonNullable.control(''),
    evidence: this.fb.nonNullable.control(''),
    levelValueId: this.fb.control<number | null>(null),
    presentToSmt: this.fb.control<boolean | null>(null),
    jointReporting: this.fb.nonNullable.control(false),
    unitIds: this.fb.nonNullable.control<number[]>([]),
    comments: this.fb.nonNullable.control('')
  });
  readonly values = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);
  readonly smtError = signal<string | null>(null);
  /** R-KPI-012: the joint-reporting 409 (shared contributions), shown at the control. */
  readonly jointError = signal<string | null>(null);
  readonly deleting = signal(false);
  /** R-RPT-001: Publish or Back to draft is in flight. */
  readonly changingStatus = signal(false);
  /** The History dialog's request while it is open (R-KPI-014). */
  readonly historyRequest = signal<KpiHistoryRequest | null>(null);

  readonly detail = signal<KpiYearDetail | null>(null);
  readonly yearId = signal<number | null>(null);
  readonly nextCode = signal<string | null>(null);

  readonly unitOptions = signal<KpiOption[]>([]);
  readonly directionOptions = signal<KpiOption[]>([]);
  readonly frequencyOptions = signal<KpiOption[]>([]);
  readonly levelOptions = signal<KpiOption[]>([]);
  private readonly objectives = signal<FrameworkObjective[]>([]);
  /** The units of the KPI year's structure (K10): what the picker offers. */
  readonly orgUnits = signal<KpiUnitOption[]>([]);

  readonly owners = signal<StaffPickerPerson[]>([]);
  readonly custodians = signal<StaffPickerPerson[]>([]);
  readonly mode = signal<KpiTargetMode>('ORGANIZATION');
  private readonly unitTargets = signal<Record<number, string>>({});
  private readonly opened = signal<string | null>(null);
  private loadToken = 0;
  private saveInFlight = false;
  private wasReadOnly = false;

  constructor() {
    // @akili-spec changes/kpi-reporting-year T-05 — R-KRY-006, design §7.3, P-11, J-1.
    // Only the control's own state disables a formControlName control: a `[disabled]` input is overwritten by Forms (setUpControl).
    // `enable()` runs only on a true -> false change, so a normal editor is never touched and a mid-edit flip keeps the typed values.
    effect(() => {
      const readOnly = this.state.readOnly();
      untracked(() => {
        if (readOnly) this.form.disable();
        else if (this.wasReadOnly) this.form.enable();
        this.wasReadOnly = readOnly;
      });
    });
    // R-KPI-007: with no indicator there is nothing to pick, so the objective control is disabled. Declared after the read-only effect so
    // a read-only -> editable `form.enable()` is corrected here (its valueChanges re-runs this effect).
    effect(() => {
      const locked = this.state.readOnly() || this.values().indicatorId === null;
      untracked(() => {
        const control = this.form.controls.objectiveId;
        if (locked && control.enabled) control.disable({ emitEvent: false });
        else if (!locked && control.disabled) control.enable({ emitEvent: false });
      });
    });
  }

  readonly year = computed(() => this.state.year() ?? 0);
  readonly portfolioId = computed(() => this.state.portfolioId());
  readonly code = computed(() => this.detail()?.code ?? this.nextCode() ?? '');
  readonly yesNo = [
    { value: '1', label: 'Yes' },
    { value: '0', label: 'No' }
  ];

  readonly indicatorOptions = computed<KpiIndicatorOption[]>(() => buildIndicatorOptions(this.state.framework(), this.detail()?.indicator ?? null));
  readonly selectedIndicator = computed(() => this.indicatorOptions().find(option => option.id === this.values().indicatorId) ?? null);
  readonly objectiveOptions = computed<KpiObjectiveOption[]>(() =>
    buildObjectiveOptions(this.objectives(), this.values().indicatorId, this.selectedIndicator()?.code ?? null, this.values().objectiveId)
  );
  /** Why the objective list is empty, as the select's placeholder (R-KPI-007). */
  readonly objectivePlaceholder = computed(() => {
    const indicator = this.values().indicatorId;
    if (indicator === null) return 'Select an indicator first';
    if (this.objectiveOptions().length === 0) return `No objectives linked to ${this.selectedIndicator()?.code ?? 'the indicator'}`;
    return 'Select an objective…';
  });
  readonly storedIndicator = computed(() => this.detail()?.indicator ?? null);
  /** R-KPI-007: shown before saving a changed indicator of an existing KPI. */
  readonly moveText = computed(() => {
    const stored = this.storedIndicator();
    const chosen = this.selectedIndicator();
    if (!stored || !chosen || chosen.id === stored.id) return null;
    return `Saving moves this KPI from ${stored.code} to ${chosen.code}`;
  });

  private readonly levelOption = computed(() => this.levelOptions().find(option => option.id === this.values().levelValueId) ?? null);
  private readonly unitOption = computed(() => this.unitOptions().find(option => option.id === this.values().unitValueId) ?? null);
  readonly unitMeta = computed(() => this.unitOption()?.metadata ?? null);
  readonly unitMin = computed(() => {
    const min = this.unitMeta()?.['min'];
    return typeof min === 'number' ? min : null;
  });
  readonly isBoolean = computed(() => this.unitMeta()?.['value_type'] === 'boolean');
  readonly levelAllowsSmt = computed(() => this.levelOption()?.metadata['allows_smt'] === true);
  readonly levelHint = computed(() => {
    const hint = this.levelOption()?.metadata['hint'];
    return typeof hint === 'string' && hint.trim() !== '' ? hint : null;
  });
  /** Direction buttons: an icon each, and `Within range` for `Maintain within range` (display only; the value is the same id). */
  readonly directionSegments = computed<KpiSegmentedOption[]>(() =>
    this.directionOptions().map(option => ({
      value: option.id,
      label: option.label === 'Maintain within range' ? 'Within range' : option.label,
      icon: directionIcon(option),
      testId: 'direction-option'
    }))
  );
  readonly levelSegments = computed<KpiSegmentedOption[]>(() =>
    this.levelOptions().map(option => ({ value: option.id, label: option.label, testId: 'level-option' }))
  );
  readonly smtSegments = computed<KpiSegmentedOption[]>(() => [
    { value: true, label: 'Yes', disabled: !this.levelAllowsSmt(), testId: 'smt-yes' },
    { value: false, label: 'No', testId: 'smt-no' }
  ]);
  readonly jointSegments: KpiSegmentedOption[] = [
    { value: true, label: 'Yes', testId: 'joint-yes' },
    { value: false, label: 'No', testId: 'joint-no' }
  ];
  /** N1: the joint hint follows the choice. */
  readonly jointHint = computed(() =>
    this.values().jointReporting
      ? 'Units can add collaborating units and the value shared, so results are not counted twice.'
      : 'Each department reports only its own result.'
  );
  /** The owner hint: the legacy free-text owner when the KPI has one and no staff yet, else the usual owner. */
  readonly ownerHint = computed(() => {
    const legacy = this.legacyOwner();
    return legacy ? `In the tracking tool: ${legacy}` : 'Usually the director of the lead unit.';
  });
  readonly directionHint = computed(() => {
    const hint = this.directionOptions().find(option => option.id === this.values().directionValueId)?.metadata['hint'];
    return typeof hint === 'string' ? hint : null;
  });

  private readonly unitInfo = computed(() => {
    const info = new Map<number, UnitInfo>();
    this.orgUnits().forEach(unit => info.set(unit.id, { label: unit.acronym ? `${unit.acronym} · ${unit.name}` : unit.name, notInStructure: false }));
    (this.detail()?.units ?? []).forEach(unit => {
      if (!info.has(unit.orgUnitId)) {
        info.set(unit.orgUnitId, { label: unit.acronym ? `${unit.acronym} · ${unit.name}` : unit.name, notInStructure: !unit.inYearStructure });
      }
    });
    return info;
  });

  readonly selectedUnits = computed(() =>
    this.values().unitIds.map(orgUnitId => ({
      orgUnitId,
      label: this.unitInfo().get(orgUnitId)?.label ?? `Unit ${orgUnitId}`,
      notInStructure: this.unitInfo().get(orgUnitId)?.notInStructure ?? false,
      target: this.unitTargets()[orgUnitId] ?? ''
    }))
  );

  readonly byUnitAvailable = computed(() => isByUnitAvailable(this.unitMeta(), this.selectedUnits().length));

  /** The fields the rules reason about, as the form leaves them. */
  private readonly rulesState = computed<KpiRulesState>(() => {
    const raw = this.values();
    const byUnit = this.mode() === 'BY_UNIT';
    return {
      unitValueId: raw.unitValueId,
      directionValueId: raw.directionValueId,
      frequencyValueId: raw.frequencyValueId,
      levelValueId: raw.levelValueId,
      targetValue: byUnit ? null : raw.target,
      targetMode: this.mode(),
      presentToSmt: raw.presentToSmt,
      units: this.selectedUnits().map(unit => ({ orgUnitId: unit.orgUnitId, unitTarget: byUnit && unit.target.trim() !== '' ? unit.target : null }))
    };
  });
  private readonly storedState = computed<KpiRulesState | null>(() => {
    const detail = this.detail();
    if (!detail) return null;
    return {
      unitValueId: detail.unit?.id ?? null,
      directionValueId: detail.direction?.id ?? null,
      frequencyValueId: detail.frequency?.id ?? null,
      levelValueId: detail.level?.id ?? null,
      targetValue: detail.targetValue,
      targetMode: detail.targetMode,
      presentToSmt: detail.presentToSmt,
      units: detail.units.map(unit => ({ orgUnitId: unit.orgUnitId, unitTarget: unit.unitTarget }))
    };
  });
  private readonly valueRefs = computed<Record<number, KpiValueRef>>(() => ({
    ...toValueRefs(LISTS.unit, this.unitOptions()),
    ...toValueRefs(LISTS.direction, this.directionOptions()),
    ...toValueRefs(LISTS.frequency, this.frequencyOptions()),
    ...toValueRefs(LISTS.level, this.levelOptions())
  }));
  private readonly resolution = computed(() => resolveKpiRules({ stored: this.storedState(), values: this.valueRefs() }, this.rulesState()));

  /** Any unit target breaking a rule of its unit of measure means "no sum" until corrected (owner decision). */
  readonly sum = computed(() =>
    this.resolution().errors.some(item => item.field.startsWith('units.'))
      ? null
      : sumUnitTargets(this.rulesState().units.map(unit => unit.unitTarget))
  );
  readonly sumText = computed(() => targetDisplay(this.sum(), this.unitMeta()));
  readonly targetShown = computed(() => (this.mode() === 'BY_UNIT' ? this.sumText() : this.values().target));
  readonly targetError = computed(() => {
    const error = this.resolution().errors.find(item => item.field === 'target');
    return error ? ruleMessage(error.rule, this.unitMeta()) : null;
  });
  readonly targetRows = computed<KpiTargetRow[]>(() =>
    this.selectedUnits().map(unit => {
      const error = this.resolution().errors.find(item => item.field === `units.${unit.orgUnitId}.unitTarget`);
      return { ...unit, error: error ? ruleMessage(error.rule, this.unitMeta()) : null };
    })
  );
  readonly blocked = computed(() => this.resolution().errors.length > 0);

  readonly hasStatement = computed(() => this.values().statement.trim() !== '');
  readonly missing = computed(() => {
    const raw = this.values();
    return kpiCompleteness({
      ...this.rulesState(),
      objectiveId: raw.objectiveId,
      baseline: raw.baseline,
      ownerCount: this.owners().length,
      custodianCount: this.custodians().length,
      unitsOutsideStructure: this.selectedUnits()
        .filter(unit => unit.notInStructure)
        .map(unit => unit.orgUnitId)
    });
  });
  readonly missingLabels = computed(() =>
    this.missing().map(item => completenessLabel(item, this.year(), id => (id === undefined ? '' : (this.unitInfo().get(id)?.label ?? `Unit ${id}`))))
  );
  readonly missingKeys = computed(() => new Set(this.missing().map(item => item.key)));
  /** A required field left empty is amber once a statement exists (R-KPI-019). */
  empty(key: string): boolean {
    return this.hasStatement() && this.missingKeys().has(key as never);
  }
  readonly bannerText = computed(() => {
    const labels = this.missingLabels();
    if (labels.length === 0) return 'All required fields are complete';
    return `${labels.length} required field${labels.length === 1 ? '' : 's'} still empty: ${labels.join(', ')}.`;
  });

  readonly smtHint = computed(() => {
    const indicator = this.selectedIndicator();
    if (!indicator) return `Up to ${SMT_CAP} per indicator.`;
    const available = this.smtAvailable();
    return `Up to ${SMT_CAP} per indicator · ${available} available for ${indicator.code}.`;
  });
  /** Slots left for the selected indicator, or null before one is chosen. */
  private readonly smtAvailable = computed<number | null>(() => {
    const indicator = this.selectedIndicator();
    if (!indicator) return null;
    const total = this.state.smtCountByIndicator().get(indicator.id) ?? 0;
    const detail = this.detail();
    const own = detail?.presentToSmt === true && detail.indicator.id === indicator.id ? 1 : 0;
    return Math.max(0, SMT_CAP - Math.max(0, total - own));
  });
  /** The SMT hint is amber when it explains why Yes is off: not a Strategic KPI, or the indicator has no slot left. */
  readonly smtHintWarn = computed(() => !this.levelAllowsSmt() || (this.smtAvailable() === 0 && this.values().presentToSmt !== true));
  readonly smtWarning = computed(() => {
    const indicator = this.selectedIndicator();
    return indicator !== null && this.state.indicatorsWithoutSmt().has(indicator.id) && this.values().presentToSmt !== true;
  });

  /** Everything the user can change, as one string; dirty is its difference from what was opened or saved (R-KPI-019). */
  private readonly snapshot = computed(() =>
    JSON.stringify({
      form: this.values(),
      owners: this.owners().map(person => person.carnet),
      custodians: this.custodians().map(person => person.carnet),
      mode: this.mode(),
      targets: this.selectedUnits().map(unit => [unit.orgUnitId, unit.target])
    })
  );
  readonly dirty = computed(() => this.opened() !== null && this.opened() !== this.snapshot());

  readonly lastUpdated = computed(() => {
    const updated = this.detail()?.lastUpdated;
    if (!updated?.by) return null;
    const at = updated.at ? new Date(updated.at) : null;
    return at && !Number.isNaN(at.getTime()) ? `Last updated by ${updated.by} · ${at.toLocaleString()}` : `Last updated by ${updated.by}`;
  });
  readonly legacyOwner = computed(() => this.detail()?.legacyOwnerText ?? null);
  readonly previousTarget = computed(() => {
    const previous = this.detail()?.previousTarget ?? null;
    return previous === null ? null : `${this.year() - 1} target: ${targetDisplay(previous, this.unitMeta())}`;
  });
  readonly saveDisabledText = 'Write the KPI statement before saving';
  /** R-KPI-013: the seam reports reports for this KPI year, so Delete is disabled (the server refuses it too). */
  readonly deleteBlocked = computed(() => (this.detail()?.reports ?? 0) > 0);
  readonly deleteBlockedText = 'Reports exist. Delete is not possible for this year.';

  /**
   * R-RPT-001: Publish is offered only when the client's completeness check finds nothing missing, on a saved Draft KPI year with
   * no unsaved edit (the server publishes the STORED state, and it decides: a 409 lists what it finds).
   */
  readonly canPublish = computed(
    () =>
      this.detail()?.status === 'DRAFT' &&
      this.yearId() !== null &&
      !this.state.readOnly() &&
      this.hasStatement() &&
      this.missing().length === 0 &&
      !this.dirty()
  );
  /** R-RPT-001: Back to draft is offered on a saved Published KPI year (the server refuses it when reports exist). */
  readonly canUnpublish = computed(() => this.detail()?.status === 'PUBLISHED' && this.yearId() !== null && !this.state.readOnly());

  ngOnInit(): void {
    this.yearId.set(this.state.editorTarget()?.kpiYearId ?? null);
    void this.load();
  }

  async load(): Promise<void> {
    const portfolioId = this.portfolioId();
    const year = this.state.year();
    if (portfolioId === null || year === null) return;
    const token = ++this.loadToken;
    this.loading.set(true);
    this.loadError.set(null);
    this.formError.set(null);
    const id = this.yearId();
    try {
      const [detailRes, nextRes, unit, direction, frequency, level, units, objectives] = await Promise.all([
        id === null ? Promise.resolve(null) : this.api.GET_InstitutionalKpiDetail(id),
        id === null ? this.api.GET_InstitutionalKpiNextCode(portfolioId) : Promise.resolve(null),
        this.api.GET_ControlListValuesByKey(LISTS.unit, true, portfolioId),
        this.api.GET_ControlListValuesByKey(LISTS.direction, true, portfolioId),
        this.api.GET_ControlListValuesByKey(LISTS.frequency, true, portfolioId),
        this.api.GET_ControlListValuesByKey(LISTS.level, true, portfolioId),
        this.api.GET_InstitutionalKpiUnits(year),
        this.api.GET_StrategyFrameworkObjectives(portfolioId, year)
      ]);
      if (token !== this.loadToken) return;
      const failed = [detailRes, nextRes, unit, direction, frequency, level].find(response => response !== null && !response.successfulRequest);
      if (failed) {
        this.loadError.set(frameworkErrorOf(failed.errorDetail));
        this.loading.set(false);
        return;
      }
      const detail = detailRes?.data ?? null;
      const listOf = (response: MainResponse<ControlListValue[]>) => response.data ?? [];
      this.detail.set(detail);
      this.nextCode.set(nextRes?.data?.code ?? null);
      this.unitOptions.set(buildKpiOptions(LISTS.unit, listOf(unit), detail?.unit ?? null));
      this.directionOptions.set(buildKpiOptions(LISTS.direction, listOf(direction), detail?.direction ?? null));
      this.frequencyOptions.set(buildKpiOptions(LISTS.frequency, listOf(frequency), detail?.frequency ?? null));
      this.levelOptions.set(buildKpiOptions(LISTS.level, listOf(level), detail?.level ?? null));
      this.orgUnits.set(units?.successfulRequest ? (units.data ?? []) : []);
      this.objectives.set(objectives?.successfulRequest ? (objectives.data ?? []) : []);
      this.fill(detail);
      this.loading.set(false);
    } catch (error) {
      if (token !== this.loadToken) return;
      this.loadError.set(frameworkErrorOf(error));
      this.loading.set(false);
    }
  }

  retry(): void {
    void this.load();
  }

  /** Puts a read KPI year (or a blank one) into the controls and takes the new "opened" snapshot. */
  private fill(detail: KpiYearDetail | null): void {
    const target = this.state.editorTarget();
    const booleanUnit = detail?.unit?.metadata['value_type'] === 'boolean';
    const text = (value: number | null) => (value === null ? '' : booleanUnit ? String(value) : numberText(value));
    const indicatorId = detail?.indicator.id ?? target?.indicatorId ?? null;
    this.form.reset(
      {
        indicatorId,
        objectiveId: detail?.objective?.id ?? null,
        statement: detail?.statement ?? '',
        calculationMethod: detail?.calculationMethod ?? '',
        unitValueId: detail?.unit?.id ?? null,
        baseline: detail?.baseline ?? '',
        target: detail && detail.targetMode === 'ORGANIZATION' ? text(detail.targetValue) : '',
        frequencyValueId: detail?.frequency?.id ?? null,
        directionValueId: detail?.direction?.id ?? null,
        dataSource: detail?.dataSource ?? '',
        evidence: detail?.evidence ?? '',
        levelValueId: detail?.level?.id ?? null,
        presentToSmt: detail?.presentToSmt ?? null,
        jointReporting: detail?.jointReporting ?? false,
        unitIds: detail?.units.map(unit => unit.orgUnitId) ?? [],
        comments: detail?.comments ?? ''
      },
      { emitEvent: true }
    );
    this.mode.set(detail?.targetMode ?? 'ORGANIZATION');
    this.unitTargets.set(
      Object.fromEntries((detail?.units ?? []).map(unit => [unit.orgUnitId, detail?.targetMode === 'BY_UNIT' ? text(unit.unitTarget) : '']))
    );
    this.owners.set((detail?.owners ?? []).map(person => this.toPerson(person)));
    this.custodians.set((detail?.custodians ?? []).map(person => this.toPerson(person)));
    if (!detail && indicatorId !== null) {
      const preselect = preselectObjective(buildObjectiveOptions(this.objectives(), indicatorId, this.codeOfIndicator(indicatorId)));
      if (preselect !== null) this.form.controls.objectiveId.setValue(preselect);
    }
    this.opened.set(this.snapshot());
  }

  private toPerson(person: { carnet: string; name: string; email: string | null; isActive: boolean }): StaffPickerPerson {
    return { carnet: person.carnet, name: person.name, email: person.email, isActiveStaff: person.isActive };
  }

  // ---- control handlers: each sets the control itself so a real change and a test event land the same way ----

  private codeOfIndicator(id: number | null): string | null {
    return this.indicatorOptions().find(option => option.id === id)?.code ?? null;
  }

  onIndicator(id: number | null): void {
    this.form.controls.indicatorId.setValue(id);
    this.smtError.set(null);
    // A chosen objective that the new indicator does not link is cleared; a single linked one is then preselected (R-KPI-007).
    const chosen = this.form.controls.objectiveId.value;
    if (chosen !== null && !this.objectives().some(objective => objective.id === chosen && isObjectiveLinked(objective, id))) {
      this.form.controls.objectiveId.setValue(null);
    }
    if (id !== null && this.form.controls.objectiveId.value === null) {
      const preselect = preselectObjective(buildObjectiveOptions(this.objectives(), id, this.codeOfIndicator(id)));
      if (preselect !== null) this.form.controls.objectiveId.setValue(preselect);
    }
  }

  onUnit(id: number | null): void {
    this.form.controls.unitValueId.setValue(id);
    this.reconcile();
  }

  setLevel(id: number): void {
    this.form.controls.levelValueId.setValue(id);
    this.smtError.set(null);
    this.reconcile();
  }

  setSmt(value: boolean): void {
    if (value && !this.levelAllowsSmt()) return;
    this.form.controls.presentToSmt.setValue(value);
    this.smtError.set(null);
  }

  onDirection(value: string | number | boolean): void {
    if (typeof value === 'number') this.setDirection(value);
  }

  onLevel(value: string | number | boolean): void {
    if (typeof value === 'number') this.setLevel(value);
  }

  setDirection(id: number): void {
    this.form.controls.directionValueId.setValue(id);
  }

  setJoint(value: boolean): void {
    this.jointError.set(null);
    this.form.controls.jointReporting.setValue(value);
  }

  onTargetSelect(value: string | null): void {
    this.form.controls.target.setValue(value ?? '');
  }

  onUnits(ids: number[] | null): void {
    const next = ids ?? [];
    this.form.controls.unitIds.setValue(next);
    this.unitTargets.update(targets => Object.fromEntries(Object.entries(targets).filter(([id]) => next.includes(Number(id)))));
    this.reconcile();
  }

  onUnitTarget(change: { orgUnitId: number; value: string }): void {
    this.unitTargets.update(targets => ({ ...targets, [change.orgUnitId]: change.value }));
  }

  onMode(mode: KpiTargetMode): void {
    if (mode === 'ORGANIZATION') this.toOrganization();
    else {
      // Organization -> By unit starts with empty unit targets (R-KPI-009).
      this.unitTargets.set({});
      this.mode.set('BY_UNIT');
    }
  }

  onOwners(people: StaffPickerPerson[]): void {
    this.owners.set(people);
  }

  onCustodians(people: StaffPickerPerson[]): void {
    this.custodians.set(people);
  }

  /**
   * The client mirror of the server's coercions (JD-23), so the editor never sends what the server rejects: a level without
   * `allows_smt` resets SMT to No (unset stays unset); a unit or unit list that no longer allows By unit switches to
   * Organization keeping the sum of the targets still selected.
   */
  private reconcile(): void {
    if (!this.levelAllowsSmt() && this.form.controls.presentToSmt.value === true) this.form.controls.presentToSmt.setValue(false);
    if (this.mode() === 'BY_UNIT' && !this.byUnitAvailable()) this.toOrganization();
  }

  private toOrganization(): void {
    const sum = this.sum();
    if (sum !== null) this.form.controls.target.setValue(String(sum));
    this.unitTargets.set({});
    this.mode.set('ORGANIZATION');
  }

  // ---- leaving ----

  leave(): void {
    // Read-only: nothing can be edited, so there is nothing to discard (an early return would leave back and Close dead).
    if (this.state.readOnly()) {
      this.state.closeEditor();
      return;
    }
    guardDiscard(this.actions, this.dirty(), this.code() === '' ? 'the new KPI' : this.code(), () => this.state.closeEditor());
  }

  // ---- saving ----

  private fieldsPayload(): KpiFieldsPayload {
    const raw = this.form.getRawValue();
    const byUnit = this.mode() === 'BY_UNIT';
    const orNull = (text: string) => (text.trim() === '' ? null : text.trim());
    return {
      objectiveId: raw.objectiveId,
      unitValueId: raw.unitValueId,
      directionValueId: raw.directionValueId,
      frequencyValueId: raw.frequencyValueId,
      levelValueId: raw.levelValueId,
      baseline: orNull(raw.baseline),
      ...(byUnit ? {} : { targetValue: parseTarget(raw.target) }),
      targetMode: this.mode(),
      presentToSmt: raw.presentToSmt,
      jointReporting: raw.jointReporting,
      dataSource: orNull(raw.dataSource),
      evidence: orNull(raw.evidence),
      calculationMethod: orNull(raw.calculationMethod),
      comments: orNull(raw.comments),
      owners: this.owners().map(person => person.carnet),
      custodians: this.custodians().map(person => person.carnet),
      units: this.selectedUnits().map(unit =>
        byUnit ? { orgUnitId: unit.orgUnitId, unitTarget: parseTarget(unit.target) } : { orgUnitId: unit.orgUnitId }
      )
    };
  }

  async save(): Promise<void> {
    // Enter still fires (ngSubmit) on a disabled form.
    if (this.state.readOnly()) return;
    const portfolioId = this.portfolioId();
    const year = this.state.year();
    const indicatorId = this.form.controls.indicatorId.value;
    const statement = this.form.controls.statement.value.trim();
    if (this.saveInFlight || portfolioId === null || year === null || statement === '' || indicatorId === null || this.blocked()) return;
    this.saveInFlight = true;
    this.saving.set(true);
    this.formError.set(null);
    this.smtError.set(null);
    this.jointError.set(null);
    const detail = this.detail();
    try {
      const response =
        detail && this.yearId() !== null
          ? await this.api.PATCH_InstitutionalKpi(this.yearId() as number, {
              ...this.fieldsPayload(),
              rowVersion: detail.rowVersion,
              indicatorElementId: indicatorId,
              statement
            } satisfies UpdateKpiPayload)
          : await this.api.POST_InstitutionalKpi({
              ...this.fieldsPayload(),
              portfolioId,
              year,
              indicatorElementId: indicatorId,
              statement
            } satisfies CreateKpiPayload);
      if (!response?.successfulRequest || !response.data) {
        if (response?.status !== 401) this.onSaveFailure(response);
        return;
      }
      const saved = response.data;
      this.yearId.set(saved.id);
      this.detail.set(saved);
      this.fill(saved);
      this.actions.showToast({ severity: 'success', summary: 'Saved', detail: `${saved.code} saved` });
      void this.state.reloadYear();
    } catch (error) {
      this.formError.set(frameworkErrorOf(error));
    } finally {
      this.saveInFlight = false;
      this.saving.set(false);
    }
  }

  private onSaveFailure(response: MainResponse<unknown> | undefined): void {
    // The reporting year moved under the open editor: the message shows below as for any 409, the editor and the input stay, the phase catches up.
    if (isYearReadOnlyConflict(response)) void this.state.refreshContext();
    const conflict = response?.status === 409 ? conflictOf(response.errorDetail) : null;
    if (conflict?.field === 'rowVersion') {
      this.actions.showGlobalAlert({
        severity: 'warning',
        summary: 'This KPI changed',
        detail: versionConflictText(conflict),
        hideCloseButton: true,
        confirmCallback: { label: 'Reload', event: () => void this.load() },
        cancelCallback: { label: 'Keep my edits', event: () => undefined }
      });
      return;
    }
    if (conflict?.retryable) {
      this.formError.set('Another change is in progress, try again.');
      return;
    }
    if (conflict?.field === 'jointReporting') {
      this.jointError.set(conflict.description);
      return;
    }
    if (conflict?.field === 'presentToSmt') {
      this.smtError.set(conflict.description);
      return;
    }
    this.formError.set(saveErrorOf(response?.errorDetail));
  }

  // ---- publish and back to draft (R-RPT-001) ----

  publish(): Promise<void> {
    return this.changeStatus('publish');
  }

  unpublish(): Promise<void> {
    return this.changeStatus('unpublish');
  }

  private async changeStatus(action: 'publish' | 'unpublish'): Promise<void> {
    const detail = this.detail();
    const allowed = action === 'publish' ? this.canPublish() : this.canUnpublish();
    if (!detail || !allowed || this.changingStatus() || this.saving()) return;
    this.changingStatus.set(true);
    this.formError.set(null);
    try {
      const response =
        action === 'publish'
          ? await this.api.POST_KpiPublish(detail.id, detail.rowVersion)
          : await this.api.POST_KpiUnpublish(detail.id, detail.rowVersion);
      if (!response?.successfulRequest || !response.data) {
        if (response?.status !== 401) this.onStatusFailure(response, action === 'publish' ? 'Cannot publish' : 'Cannot move back to draft');
        return;
      }
      const saved = response.data;
      this.detail.set(saved);
      this.fill(saved);
      this.actions.showToast({
        severity: 'success',
        summary: action === 'publish' ? 'Published' : 'Back to draft',
        detail: action === 'publish' ? `${saved.code} is published for ${this.year()}` : `${saved.code} is a draft again for ${this.year()}`
      });
      void this.state.reloadYear();
    } catch (error) {
      this.formError.set(frameworkErrorOf(error));
    } finally {
      this.changingStatus.set(false);
    }
  }

  /** A rule 409 (items missing, reports exist) opens the shared alert; a stale version, a lock or a closed year go the save way. */
  private onStatusFailure(response: MainResponse<unknown> | undefined, summary: string): void {
    const conflict = response?.status === 409 ? conflictOf(response.errorDetail) : null;
    if (conflict && conflict.field !== 'rowVersion' && !conflict.retryable && !isYearReadOnlyConflict(response)) {
      this.actions.showGlobalAlert({ severity: 'warning', summary, detail: escapeHtml(statusConflictText(conflict)), hideCloseButton: false });
      return;
    }
    this.onSaveFailure(response);
  }

  // ---- history and delete (R-KPI-013, 014) ----

  openHistory(): void {
    const detail = this.detail();
    const portfolioId = this.portfolioId();
    if (!detail || portfolioId === null) return;
    this.historyRequest.set({ portfolioId, year: this.year(), kpiId: detail.kpiId, code: detail.code });
  }

  /** Asks inside the page (the global alert), naming the Id and the statement; only this year's row goes. */
  deleteKpi(): void {
    const detail = this.detail();
    if (!detail || this.yearId() === null || this.deleteBlocked() || this.deleting()) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const restore = (): void => {
      setTimeout(() => {
        if (opener?.isConnected) opener.focus();
      }, 0);
    };
    this.actions.showGlobalAlert({
      severity: 'delete',
      summary: 'Delete KPI',
      detail: `Delete ${escapeHtml(detail.code)} · ${escapeHtml(detail.statement)} from ${this.year()}? The other years are not changed.`,
      hideCloseButton: true,
      confirmCallback: { label: 'Delete', event: () => void this.performDelete(detail, restore) },
      cancelCallback: { label: 'Cancel', event: restore }
    });
  }

  private async performDelete(detail: KpiYearDetail, restore: () => void): Promise<void> {
    this.deleting.set(true);
    this.formError.set(null);
    try {
      const response = await this.api.DELETE_InstitutionalKpi(detail.id, detail.rowVersion);
      if (!response?.successfulRequest) {
        if (response?.status !== 401) this.onSaveFailure(response);
        restore();
        return;
      }
      this.actions.showToast({ severity: 'success', summary: 'Deleted', detail: `${detail.code} deleted from ${this.year()}` });
      this.state.closeEditor();
      // The year counts in the selector and the list are the new ones.
      void this.state.load();
    } catch (error) {
      this.formError.set(frameworkErrorOf(error));
      restore();
    } finally {
      this.deleting.set(false);
    }
  }
}

/** PrimeIcons for the direction buttons: trending up / down / a range. */
function directionIcon(option: KpiOption): string | undefined {
  if (option.metadata['is_range'] === true) return 'pi pi-arrows-h';
  const label = option.label.toLowerCase();
  if (label.includes('increase')) return 'pi pi-arrow-up-right';
  if (label.includes('decrease')) return 'pi pi-arrow-down-right';
  return undefined;
}
