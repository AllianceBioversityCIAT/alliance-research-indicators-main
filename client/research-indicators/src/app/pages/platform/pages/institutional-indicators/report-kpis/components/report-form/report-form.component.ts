import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';
import { EvidenceLinkInput, PageReport, ReciprocalWarning, SharedContribution } from '@shared/interfaces/kpi-reporting.interface';
import {
  ReportFormState,
  formatDate,
  formatValue,
  isBooleanUnit,
  lastSavedLine,
  parseReportValue,
  unitName,
  valueRuleError
} from '../../kpi-report-page/report-page.util';
import { EvidenceEditorComponent } from '../evidence-editor/evidence-editor.component';
import { EvidenceDraft, EvidenceErrors, evidenceDraftsOf, evidenceErrors, evidenceFields, hasEvidenceErrors } from '../evidence-editor/evidence.util';
import { SharedContributionsEditorComponent } from '../shared-contributions-editor/shared-contributions-editor.component';
import {
  SharedEntryDraft,
  SharedEntryErrors,
  draftErrors,
  draftsOf,
  hasErrors,
  payloadOf,
  previewSum,
  sumLine,
  warningText
} from '../shared-contributions-editor/shared-contributions.util';
import { StatusChipComponent } from '../status-chip/status-chip.component';

export interface ReportFormValues {
  /** Undefined while shared contributions exist: the value is then their sum, derived by the server (R-RPT-020). */
  value?: number | null;
  description: string | null;
  /** The whole list of entries, in the order shown; undefined when the KPI-year is not joint-reporting. */
  sharedContributions?: SharedContribution[];
  /** The whole evidence list [I3], in display order (R-RPT-023): it replaces the stored one, `[]` removes all; undefined when untouched. */
  links?: EvidenceLinkInput[];
}

// @akili-spec institutional-performance/kpi-reporting T-15, T-19 — R-RPT-014, R-RPT-006 AC.1, R-RPT-007, R-RPT-008 (admin edit UI), design §2.2, §8.1.
// "My department's report". One template branch per state; the page decides the state from R2/R0 flags (reportFormState) and
// this component only draws it. It sends nothing itself: the page owns R3/R4/R5 and the error text (shown above the buttons).
@Component({
  selector: 'app-report-form',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    FormsModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    TextareaModule,
    StatusChipComponent,
    SharedContributionsEditorComponent,
    EvidenceEditorComponent
  ],
  templateUrl: './report-form.component.html',
  styleUrl: './report-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReportFormComponent {
  report = input.required<PageReport>();
  state = input.required<ReportFormState>();
  year = input.required<number>();
  /** The KPI-year's unit of measure (R2); its metadata drives the value input. */
  unit = input<{ label: string; metadata: Record<string, boolean | number | string | null> } | null>(null);
  /** The organization target, for the *By unit* line "plus the organization target" (R-RPT-014). */
  organizationTarget = input<number | null>(null);
  byUnit = input(false);
  busy = input(false);
  /** The failed write's message, shown above the buttons (R-RPT-007). */
  error = input<string | null>(null);
  /** R3 / R4 reciprocal warnings (R-RPT-022), shown above the buttons; the save already succeeded. */
  warnings = input<ReciprocalWarning[]>([]);
  /** The KPI-year allows shared contributions (R-RPT-020); false shows the non-joint text. */
  joint = input(true);
  /** The reporting year's structure, for the units of the entries (K10). */
  unitOptions = input<KpiUnitOption[]>([]);

  saveDraft = output<ReportFormValues>();
  submitReport = output<ReportFormValues>();
  reopen = output<void>();
  backHome = output<void>();

  readonly yesNo = [
    { value: '1', label: 'Yes' },
    { value: '0', label: 'No' }
  ];

  // Re-seeded whenever the page hands a new report (reload, another unit, after a save), never otherwise.
  readonly valueText = linkedSignal(() => {
    const value = this.report().value;
    return value === null ? '' : String(value);
  });
  readonly descriptionText = linkedSignal(() => this.report().description ?? '');
  readonly valueError = signal<string | null>(null);
  // The entries as typed, re-seeded with the report like the value; the server's order is kept (R-RPT-009).
  readonly drafts = linkedSignal<SharedEntryDraft[]>(() => draftsOf(this.report().sharedContributions ?? []));
  readonly entryErrors = signal<SharedEntryErrors[]>([]);
  // The evidence links as typed, re-seeded with the report like the entries (R-RPT-023).
  readonly evidence = linkedSignal<EvidenceDraft[]>(() => evidenceDraftsOf(this.report().evidence ?? []));
  readonly evidenceErrorList = signal<EvidenceErrors[]>([]);

  readonly metadata = computed(() => this.unit()?.metadata ?? null);
  readonly isBoolean = computed(() => isBooleanUnit(this.metadata()));
  readonly unitLabel = computed(() => this.unit()?.label ?? '');
  readonly readOnly = computed(() => this.state() === 'CLOSED' || this.state() === 'READ_ONLY');
  readonly locked = computed(() => this.state() === 'SUBMITTED_MEMBER');
  readonly isAdmin = computed(() => this.state() === 'ADMIN_EDIT');
  readonly submitted = computed(() => this.report().status === 'SUBMITTED');
  readonly title = computed(() => (this.isAdmin() ? 'Department report · admin edit' : 'My department’s report'));
  readonly subtitle = computed(() => {
    const report = this.report();
    return `Annual report ${this.year()} for ${unitName(report)}${report.acronym ? ` – ${report.name}` : ''}`;
  });
  readonly shownValue = computed(() => formatValue(this.report().value, this.metadata()));
  readonly lastSaved = computed(() => lastSavedLine(this.report()));
  readonly submittedOn = computed(() => formatDate(this.report().submittedAt));
  /** The submitter. R2 carries the last saver's name only; after an admin edit of a submitted report that is the admin. */
  readonly submittedBy = computed(() => this.report().lastSavedBy ?? '');
  /** "Your <year> target: T · reported V · P%", only in *By unit* mode (R-RPT-014 AC.1). */
  readonly unitTargetLine = computed(() => {
    if (!this.byUnit()) return null;
    const report = this.report();
    const percent = report.progress?.percent;
    const parts = [
      `Your ${this.year()} target: ${formatValue(report.unitTarget, this.metadata())}`,
      `reported ${formatValue(report.progress?.value ?? null, this.metadata())}`,
      percent === null || percent === undefined ? null : `${percent}%`
    ].filter((part): part is string => part !== null);
    const organization = this.organizationTarget();
    const org = organization === null ? '' : `. Organization target: ${formatValue(organization, this.metadata())}`;
    return `${parts.join(' · ')}${org}`;
  });
  /** Entries make the value their sum, read-only (R-RPT-020 AC.2); removing all of them makes it typeable again. */
  readonly hasEntries = computed(() => this.joint() && this.drafts().length > 0);
  readonly sumText = computed(() => formatValue(previewSum(this.drafts()), this.metadata()));
  readonly sumNote = computed(() => sumLine(this.drafts().length));
  readonly warningLines = computed(() => this.warnings().map(warning => warningText(warning, unitName(this.report()), this.metadata())));
  readonly saveLabel = computed(() => (this.isAdmin() && this.submitted() ? 'Save changes' : 'Save draft'));
  /** Submit exists while the report is not Submitted; a submitted report is changed with Save changes (R-RPT-008). */
  readonly canSubmit = computed(() => !this.submitted());
  readonly canReopen = computed(() => this.submitted() && (this.isAdmin() || this.locked()));

  private values(): ReportFormValues | null {
    const entries = this.hasEntries();
    const message = entries ? null : valueRuleError(this.valueText(), this.metadata());
    this.valueError.set(message);
    const errors = entries ? draftErrors(this.drafts(), this.metadata()) : [];
    this.entryErrors.set(hasErrors(errors) ? errors : []);
    const linkErrors = evidenceErrors(this.evidence());
    this.evidenceErrorList.set(hasEvidenceErrors(linkErrors) ? linkErrors : []);
    if (message !== null || hasErrors(errors) || hasEvidenceErrors(linkErrors)) return null;
    const description = this.descriptionText().trim();
    const text = description === '' ? null : this.descriptionText();
    const links = evidenceFields(this.evidence(), this.report().evidence ?? []);
    if (!this.joint()) return { value: parseReportValue(this.valueText()), description: text, ...links };
    if (entries) return { description: text, sharedContributions: payloadOf(this.drafts()), ...links };
    // No entries: the list is sent (as []) only when the stored report had some, which is how removing them all reaches the server.
    const removed = (this.report().sharedContributions ?? []).length > 0;
    return { value: parseReportValue(this.valueText()), description: text, ...(removed ? { sharedContributions: [] } : {}), ...links };
  }

  onEvidence(drafts: EvidenceDraft[]): void {
    this.evidence.set(drafts);
    this.evidenceErrorList.set([]);
  }

  onDrafts(drafts: SharedEntryDraft[]): void {
    this.drafts.set(drafts);
    this.entryErrors.set([]);
  }

  onSave(): void {
    const values = this.values();
    if (values) this.saveDraft.emit(values);
  }

  onSubmit(): void {
    const values = this.values();
    if (values) this.submitReport.emit(values);
  }

  onValueInput(text: string): void {
    this.valueText.set(text);
    this.valueError.set(null);
  }
}
