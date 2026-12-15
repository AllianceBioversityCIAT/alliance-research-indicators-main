import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { CustomProgressBarComponent } from '@shared/components/custom-progress-bar/custom-progress-bar.component';
import { KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';
import { KpiReport, KpiReportPage, PageReport, ReciprocalWarning, ReportContext } from '@shared/interfaces/kpi-reporting.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ActionsService } from '@shared/services/actions.service';
import { ApiService } from '@shared/services/api.service';
import { OtherDepartmentCardComponent } from '../components/other-department-card/other-department-card.component';
import { ReportFormComponent, ReportFormValues } from '../components/report-form/report-form.component';
import { RoleBadgeComponent } from '../components/role-badge/role-badge.component';
import { SharedWithMeComponent } from '../components/shared-with-me/shared-with-me.component';
import { StatusChipComponent } from '../components/status-chip/status-chip.component';
import { byUnitNote, escapeHtml, formatValue, isPercentUnit, reportErrorOf, reportErrorText, reportFormState, unitName } from './report-page.util';

// @akili-spec institutional-performance/kpi-reporting T-15, T-19 — R-RPT-013, 014, 015, 020, 021, 022; R-RPT-008 (admin edit UI); R-RPT-005, 007 client halves; design §8.1.
// S2, the KPI page. R0 (context) and R2 (page) feed every branch; Save -> R3, Submit -> R4, Reopen -> R5, then R2 is read again so the cards show
// the server's numbers (R-RPT-010: this page computes none). Visibility comes from R2 `canEdit`, the status and R0 `open` / `isEditor`.
// jsdom cannot judge layout or colour (KZ-017); the orange fallbacks are asserted as text plus a class.
@Component({
  selector: 'app-kpi-report-page',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    ButtonModule,
    SelectModule,
    CustomProgressBarComponent,
    StatusChipComponent,
    RoleBadgeComponent,
    ReportFormComponent,
    OtherDepartmentCardComponent,
    SharedWithMeComponent
  ],
  templateUrl: './kpi-report-page.component.html',
  styleUrl: './kpi-report-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export default class KpiReportPageComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly actions = inject(ActionsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly context = signal<ReportContext | null>(null);
  readonly page = signal<KpiReportPage | null>(null);
  /** The unit the form shows once picked; before that, R2's own default (`selectedUnit`). */
  readonly pickedUnitId = signal<number | null>(null);
  readonly busy = signal(false);
  readonly formError = signal<string | null>(null);
  /** R3 / R4 reciprocal warnings of the last write (R-RPT-022); cleared by the next write, a reopen or another unit. */
  readonly warnings = signal<ReciprocalWarning[]>([]);
  private kpiYearId = 0;
  /** R-RPT-007 AC.2: set once R4 succeeds in this visit; going home then carries it so S1 shows its confirmation banner. */
  private readonly justSubmitted = signal<{ kpiYearId: number; kpiCode?: string } | null>(null);
  /** Router state for the links back to the home; undefined (no state) until a submit succeeded. */
  readonly homeState = computed(() => {
    const submitted = this.justSubmitted();
    return submitted ? { justSubmitted: submitted } : undefined;
  });

  ngOnInit(): void {
    this.kpiYearId = Number(this.route.snapshot.paramMap.get('kpiYearId'));
    // The home may open a unit's report with `?unitId=` (R-RPT-014: a read-only unit picked there).
    const unit = Number(this.route.snapshot.queryParamMap?.get('unitId'));
    if (unit > 0) this.pickedUnitId.set(unit);
    void this.load();
  }

  readonly unitMeta = computed(() => this.page()?.unitOfMeasure?.metadata ?? null);
  readonly isEditor = computed(() => this.context()?.isEditor === true);
  readonly byUnit = computed(() => this.page()?.targetMode === 'BY_UNIT');
  readonly joint = computed(() => this.page()?.jointReporting === true);
  /** `page.structure` in the shape the picker and the dialog take. Their search also reads `code`; the structure has none. */
  readonly unitOptions = computed<KpiUnitOption[]>(() =>
    (this.page()?.structure ?? []).map(unit => ({ ...unit, code: '', level: null, levelCode: null }))
  );
  /** The unit *Shared with …* speaks of: the one R2 selected, else the form's. */
  readonly sharedWithUnit = computed(() => {
    const unit = this.page()?.selectedUnit ?? this.myReport() ?? this.notContributing();
    return unit ? unitName(unit) : 'your unit';
  });
  readonly selectedUnitId = computed(() => this.pickedUnitId() ?? this.page()?.selectedUnit?.id ?? null);
  /** The picked unit's report; null when the unit does not contribute or nothing is selected. */
  readonly myReport = computed<PageReport | null>(() => {
    const id = this.selectedUnitId();
    return this.page()?.reports.find(report => report.id === id) ?? null;
  });
  /**
   * R-RPT-014 *Unit not contributing*. Two combinations the server really produces (report-read.service.ts `page`):
   * 1. `?unitId=` names a unit outside the KPI: R2 echoes it as `selectedUnit {contributes:false}` and it matches the selection.
   * 2. No `?unitId=` and the caller belongs only to non-contributing units: R2 sends `selectedUnit: null` (and no `isMine` report), so the
   *    caller's own unit comes from R0 `myUnits`. Editors are excluded: they pick a department from the selector.
   */
  readonly notContributing = computed<{ acronym: string | null; name: string } | null>(() => {
    const page = this.page();
    if (page === null || this.myReport() !== null) return null;
    const unit = page.selectedUnit;
    if (unit?.contributes === false && unit.id === this.selectedUnitId()) return unit;
    if (unit === null && this.pickedUnitId() === null && !this.isEditor() && !page.reports.some(report => report.isMine)) {
      return this.context()?.myUnits[0] ?? null;
    }
    return null;
  });
  readonly formState = computed(() => {
    const page = this.page();
    const context = this.context();
    const report = this.myReport();
    return page && context && report ? reportFormState(report, page.year, context) : null;
  });
  readonly otherReports = computed(() => (this.page()?.reports ?? []).filter(report => report.id !== this.selectedUnitId()));
  /** ODS editors pick any contributing unit; a member with several units picks among theirs (R-RPT-008). */
  readonly selectorOptions = computed(() => {
    const reports = this.page()?.reports ?? [];
    return (this.isEditor() ? reports : reports.filter(report => report.isMine)).map(report => ({ value: report.id, label: unitName(report) }));
  });
  readonly showSelector = computed(() => this.isEditor() || this.selectorOptions().length > 1);
  /** R-RPT-002 / R-RPT-003: reporting closed, as text for the banner. */
  readonly closedBanner = computed(() => {
    const page = this.page();
    const context = this.context();
    if (!page || !context) return null;
    if (page.year !== context.reportingYear) return `${page.year} is closed for reporting. Every report is read-only.`;
    return context.open ? null : 'Reporting is closed. Department forms are read-only.';
  });
  readonly breadcrumbPlace = computed(() => {
    const page = this.page();
    return [page?.area?.name, page?.dimension?.name, page?.indicator.name].filter((part): part is string => !!part);
  });
  readonly progressChip = computed(() => (this.page()?.cards.progress.partial ? 'PARTIAL' : 'COMPLETE') as 'PARTIAL' | 'COMPLETE');
  readonly owners = computed(() => (this.page()?.owners ?? []).map(person => person.name).join(', '));
  readonly custodians = computed(() => (this.page()?.custodians ?? []).map(person => person.name).join(', '));
  readonly targetShown = computed(() => {
    const value = this.page()?.cards.target.value;
    return value === null || value === undefined ? null : formatValue(value, this.unitMeta());
  });
  readonly targetNote = computed(() => {
    const byUnit = this.page()?.cards.target.byUnit;
    return byUnit ? byUnitNote(byUnit) : 'Organization-wide commitment, not a department quota';
  });
  readonly progressValue = computed(() => formatValue(this.page()?.cards.progress.value, this.unitMeta()));
  /** "of T · P% of target", or "average vs T% target" for percentage units (R-RPT-013). */
  readonly progressLine = computed(() => {
    const page = this.page();
    if (!page) return '';
    const { progress } = page.cards;
    const target = page.cards.target.value;
    if (!progress.targetSet || target === null) return 'Target not set';
    if (progress.percentOfTarget === null) return 'No submitted value yet';
    return isPercentUnit(this.unitMeta())
      ? `average vs ${target}% target`
      : `of ${formatValue(target, this.unitMeta())} · ${progress.percentOfTarget}% of target`;
  });

  /** The units a report's entries name, as text for its card (R-RPT-015); a unit the page's structure does not hold is counted, not named. */
  sharedWithOf(report: PageReport): string[] {
    const ids = [...new Set(report.sharedContributions.flatMap(entry => entry.orgUnitIds))];
    const byId = new Map(this.unitOptions().map(option => [option.id, option]));
    const names = ids.map(id => byId.get(id)).filter((option): option is KpiUnitOption => option !== undefined);
    const unknown = ids.length - names.length;
    return [...names.map(option => option.acronym || option.name), ...(unknown > 0 ? [`${unknown} other ${unknown === 1 ? 'unit' : 'units'}`] : [])];
  }

  /** R0 and R2 together; keeps the picked unit across a reload. */
  async load(): Promise<void> {
    // Only the first read shows the loader: a reload after a save keeps the page (and its alert) in place.
    if (this.page() === null) this.loading.set(true);
    this.loadError.set(null);
    try {
      const unitId = this.pickedUnitId();
      const [context, page] = await Promise.all([this.api.GET_KpiReportingContext(), this.api.GET_KpiReportPage(this.kpiYearId, unitId)]);
      if (!context?.successfulRequest || !context.data || !page?.successfulRequest || !page.data) {
        this.loadError.set(reportErrorText((!context?.successfulRequest ? context : page)?.errorDetail));
        return;
      }
      this.context.set(context.data);
      this.page.set(page.data);
    } catch {
      this.loadError.set('The KPI could not be loaded. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  pickUnit(unitId: number | null): void {
    if (unitId === null) return;
    const changed = unitId !== this.selectedUnitId();
    this.pickedUnitId.set(unitId);
    this.formError.set(null);
    this.warnings.set([]);
    // R2 answers sharedWithMe and selectedUnit only for the unit it was asked for (R-RPT-021): read it again for the new one.
    if (changed) void this.load();
  }

  editOther(unitId: number): void {
    this.pickUnit(unitId);
    queueMicrotask(() => document.getElementById('reportFormTitle')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
  }

  backHome(): void {
    const state = this.homeState();
    if (state) void this.router.navigate(['/institutional-indicators/report-kpis'], { state });
    else void this.router.navigate(['/institutional-indicators/report-kpis']);
  }

  /** R3: Save draft / Save changes. */
  saveDraft(values: ReportFormValues): Promise<void> {
    return this.write('save', values);
  }

  /** R4: Submit report. */
  submitReport(values: ReportFormValues): Promise<void> {
    return this.write('submit', values);
  }

  /** R5: Reopen. */
  async reopen(): Promise<void> {
    const report = this.myReport();
    if (!report || report.rowVersion === null) return;
    await this.run(
      () => this.api.POST_KpiReportReopen(this.kpiYearId, report.id, { rowVersion: report.rowVersion as number }),
      'Reopened',
      `${unitName(report)} report is a draft again`,
      () => this.justSubmitted.set(null)
    );
  }

  private async write(kind: 'save' | 'submit', values: ReportFormValues): Promise<void> {
    const report = this.myReport();
    if (!report) return;
    // With entries `value` is left out (the server derives it, a typed one is a 400); the list goes in the order R2 gave it (R-RPT-009).
    const body = {
      rowVersion: report.rowVersion,
      ...(values.value === undefined ? {} : { value: values.value }),
      description: values.description,
      ...(values.sharedContributions === undefined ? {} : { sharedContributions: values.sharedContributions }),
      // Evidence: the whole list in display order replaces the stored one (omitted = unchanged, [] = remove all, R-RPT-023).
      ...(values.links === undefined ? {} : { links: values.links })
    };
    const admin = this.isEditor() && report.status === 'SUBMITTED';
    await this.run(
      () =>
        kind === 'submit' ? this.api.POST_KpiReportSubmit(this.kpiYearId, report.id, body) : this.api.PUT_KpiReport(this.kpiYearId, report.id, body),
      kind === 'submit' ? 'Submitted' : 'Saved',
      kind === 'submit' ? `${unitName(report)} report submitted` : admin ? 'Changes saved' : 'Draft saved',
      kind === 'submit' ? () => this.justSubmitted.set({ kpiYearId: this.kpiYearId, kpiCode: this.page()?.code }) : undefined
    );
  }

  private async run(call: () => Promise<MainResponse<KpiReport>>, summary: string, detail: string, onSuccess?: () => void): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.formError.set(null);
    this.warnings.set([]);
    try {
      const response = await call();
      if (!response?.successfulRequest) {
        if (response?.status !== 401) this.onFailure(response);
        return;
      }
      this.actions.showToast({ severity: 'success', summary, detail });
      this.warnings.set(response.data?.warnings ?? []);
      onSuccess?.();
      await this.load();
    } catch {
      this.formError.set('The report could not be saved. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }

  /** R-RPT-005 AC.2: a stale version asks to reload; every other refusal reads above the buttons (R-RPT-007). */
  private onFailure(response: MainResponse<unknown> | undefined): void {
    const error = response?.status === 409 ? reportErrorOf(response.errorDetail) : null;
    if (error?.field === 'rowVersion') {
      this.actions.showGlobalAlert({
        severity: 'warning',
        summary: 'This report changed',
        detail: escapeHtml(error.description),
        hideCloseButton: true,
        confirmCallback: { label: 'Reload', event: () => void this.load() },
        cancelCallback: { label: 'Keep my edits', event: () => undefined }
      });
      return;
    }
    this.formError.set(reportErrorText(response?.errorDetail));
  }
}
