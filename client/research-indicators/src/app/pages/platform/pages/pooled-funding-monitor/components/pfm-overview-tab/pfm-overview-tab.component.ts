// Overview tab (owner 2026-12-07): the old Portfolio coverage and Results queue tabs in one page, as the
// mockup draws it. Three summary donuts, one per attention folder (W3/BLTR projects, W3/BLTR results, CGIAR
// (PRMS) QA rejection rate), then the three folders: projects with no results yet, results not yet sent to CGIAR (the queue, grouped by
// project) and results rejected in PRMS QA (grouped by project). "Sent to CGIAR" opens the Stats tab's
// "Results sent to CGIAR" list. Read-only except Create result, which opens the usual create-result modal, and
// the first folder's "no results this year" mark: the PI, a delegate or an admin inactivates the project's
// current-year bilateral mapping with a justification, exactly as Bilateral Mapping does (same service and
// endpoints). A marked project stays in the folder, with View comment and Reactivate instead of Create result.
// Colours are the mockup's, as --ac-pfm-ov-* tokens (styles/colors.scss): never a hex here.
import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { DialogModule } from 'primeng/dialog';
import { BilateralMappingService } from '@shared/services/bilateral-mapping.service';
import { RolesService } from '@shared/services/cache/roles.service';
import { ActionsService } from '@services/actions.service';
import { RouterLink } from '@angular/router';
import { TooltipModule } from 'primeng/tooltip';
import { TableModule } from 'primeng/table';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { SearchExportControlsComponent } from '@shared/components/search-export-controls/search-export-controls.component';
import { RESULT_ENTRY_SOURCE_QUERY, RESULT_ENTRY_SOURCE_VALUE_PFM_MONITOR } from '@shared/constants/result-entry-source';
import { buildResultLink } from '@shared/utils/result-link.util';
import { ProjectUtilsService } from '@shared/services/project-utils.service';
import { FindContracts } from '@shared/interfaces/find-contracts.interface';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { CreateResultManagementService } from '@shared/components/all-modals/modals-content/create-result-modal/services/create-result-management.service';
import { PfmAttentionTab, PfmGroup, PfmPortfolioProject, PfmSummary, PfmSyncedResultRow, isNoResultsDeclared } from '../../pfm.interfaces';
import { PFM_HELP } from '../../pfm-help';
import { statusColor } from '@shared/constants/pfm-status-colors';
import { PFM_ATTENTION_PAGE_SIZES, PfmStoreService } from '../../services/pfm-store.service';

/** One legend row of a summary card. `go` is where a click leads; none = not clickable. */
export interface PfmOverviewItem {
  key: string;
  label: string;
  value: number;
  color: string;
  go?: { attention: PfmAttentionTab } | { sent: 'all' };
}

export interface PfmOverviewCard {
  key: string;
  title: string;
  total: number;
  /** What the donut centre shows instead of the total, e.g. the rejection ratio "9/195". */
  centre?: string;
  /** One line under the legend, e.g. the rejection rate as a percentage. */
  note?: string;
  items: PfmOverviewItem[];
}

/** Donut geometry: a circle whose circumference is 100, so a dash length is a percentage. */
export const PFM_DONUT_R = 15.915;

interface Link {
  commands: unknown[];
  queryParams: Record<string, string | number>;
}

/** Link to a result as every monitor row opens it (`from` brings the breadcrumb back to the monitor). */
function resultLink(r: { platform_code: string; official_code: number; star_status_id: number; snapshot_years: number[] }): Link {
  const base = buildResultLink({
    platform_code: r.platform_code,
    result_official_code: r.official_code,
    result_status_id: r.star_status_id,
    snapshot_years: r.snapshot_years
  });
  return { commands: base.commands, queryParams: { ...base.queryParams, [RESULT_ENTRY_SOURCE_QUERY]: RESULT_ENTRY_SOURCE_VALUE_PFM_MONITOR } };
}

/** The mockup's colours, all tokens (light + dark in styles/colors.scss). */
export const PFM_OV_COLOR = {
  sent: 'var(--ac-pfm-ov-sent)',
  withResults: 'var(--ac-pfm-ov-sent)',
  noResults: 'var(--ac-pfm-ov-nores)',
  notSent: 'var(--ac-pfm-ov-notsent)',
  /** Not contributing to an SP/Accelerator: the No SP contribution status colour, the same as its table tag. */
  noSp: statusColor({ mapping: 'No SP contribution' }),
  rejectedTab: 'var(--ac-pfm-ov-rejected)',
  rejectedCard: 'var(--ac-pfm-ov-rejected-deep)',
  /** The part of the PRMS results that was not rejected: the same navy as the other 'all good' slices, never grey. */
  notRejected: 'var(--ac-pfm-ov-sent)'
} as const;

const SOURCE_COLORS = {
  STAR: { text: 'var(--ac-pfm-ov-src-star-fg)', background: 'var(--ac-pfm-ov-src-star-bg)' },
  TIP: { text: 'var(--ac-pfm-ov-src-tip-fg)', background: 'var(--ac-pfm-ov-src-tip-bg)' }
} as const;

function codeBadge(isExternal: boolean | undefined, officialCode: number) {
  const platform = isExternal ? 'TIP' : 'STAR';
  return { platform, colors: SOURCE_COLORS[platform], number: String(officialCode ?? '').padStart(3, '0') };
}

const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code);

/** Same cap as Bilateral Mapping's inactivation justification (server: 1–500 characters, trimmed). */
export const PFM_NO_RESULTS_JUSTIFICATION_MAX = 500;

/** A row of the no-results folder: the project plus its resolved status badge. */
export type PfmNoResultsRow = PfmPortfolioProject & { statusId: number | null | undefined; statusName: string | null | undefined };

@Component({
  selector: 'app-pfm-overview-tab',
  imports: [DatePipe, DecimalPipe, NgTemplateOutlet, RouterLink, TooltipModule, TableModule, PaginatorModule, DialogModule, SearchExportControlsComponent],
  templateUrl: './pfm-overview-tab.component.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PfmOverviewTabComponent implements OnDestroy {
  readonly store = inject(PfmStoreService);
  private readonly allModalsService = inject(AllModalsService);
  private readonly createResultManagementService = inject(CreateResultManagementService);
  private readonly projectUtils = inject(ProjectUtilsService);
  private readonly bilateralMapping = inject(BilateralMappingService);
  private readonly roles = inject(RolesService);
  private readonly actions = inject(ActionsService);

  summary = input.required<PfmSummary>();

  readonly r = PFM_DONUT_R;
  readonly pageSizes = [...PFM_ATTENTION_PAGE_SIZES];
  readonly noResultsHeaders = ['Code', 'Project Name', 'Status', 'Principal Investigator', 'PI Delegates', 'Action'];
  readonly resultHeaders = ['Code', 'Title', 'Indicator', 'Action'];

  private stage(key: string): number {
    return this.summary().pipeline.stages.find(s => s.key === key)?.value ?? 0;
  }

  /** Contributing projects without a result, the "No results yet" figure and its folder. */
  private readonly projectsWithout = computed(() => (this.summary().portfolio_projects ?? []).filter(p => p.results === 0));

  readonly cards = computed<PfmOverviewCard[]>(() => {
    const s = this.summary();
    const projects = s.journey?.projects ?? {
      total: (s.portfolio_projects ?? []).filter(p => !isNoResultsDeclared(p)).length,
      with_results: (s.portfolio_projects ?? []).filter(p => p.results > 0).length,
      without_results: this.projectsWithout().filter(p => !isNoResultsDeclared(p)).length
    };
    const sent = s.pipeline.in_prms;
    // Owner 2026-12-17: every result of a mapped project, in three parts that add up to it.
    // Finalized - not contributing = approved (or Completed in TIP) and answered "No" to the CGIAR
    // contribution, so never sent to PRMS. Not yet finalized = the rest: draft, submitted but not
    // approved, or approved with the contribution module still to fill in.
    const noSp = s.journey?.answer.no_sp ?? 0;
    const notFinalized = Math.max(0, s.pipeline.total - sent - noSp);
    // QA rejection rate: rejected over everything that reached CGIAR (PRMS), whatever its review status.
    const rejected = this.stage('rejected');
    const rate = sent ? (rejected / sent) * 100 : 0;
    return [
      {
        key: 'projects',
        title: 'Alliance W3/BLTR projects mapped to the CGIAR Portfolio',
        total: projects.total,
        items: [
          { key: 'with', label: 'With results', value: projects.with_results, color: PFM_OV_COLOR.withResults },
          { key: 'without', label: 'No results yet', value: projects.without_results, color: PFM_OV_COLOR.noResults, go: { attention: 'nores' } }
        ]
      },
      {
        key: 'results',
        title: 'W3/BLTR projects mapped results reported in STAR',
        total: sent + noSp + notFinalized,
        items: [
          { key: 'sent', label: 'Finalized and synced with PRMS', value: sent, color: PFM_OV_COLOR.sent, go: { sent: 'all' } },
          { key: 'no_sp', label: 'Finalized - Not contributing to SP/A', value: noSp, color: PFM_OV_COLOR.noSp },
          { key: 'not_sent', label: 'Not yet finalized', value: notFinalized, color: PFM_OV_COLOR.notSent, go: { attention: 'notsent' } }
        ]
      },
      {
        key: 'rejection',
        title: 'CGIAR (PRMS) QA rejection rate',
        total: sent,
        centre: `${rejected}/${sent}`,
        note: `${rate.toFixed(1)}% of the results in CGIAR (PRMS) were rejected in QA.`,
        items: [
          { key: 'rejected', label: 'Rejected in QA', value: rejected, color: PFM_OV_COLOR.rejectedCard, go: { attention: 'rej' } },
          { key: 'not_rejected', label: 'Approved or pending QA', value: sent - rejected, color: PFM_OV_COLOR.notRejected }
        ]
      }
    ];
  });

  /** The slices of a card's donut: dash = share of 100, offset = where it starts (12 o'clock). */
  slices(card: PfmOverviewCard) {
    const total = card.items.reduce((a, i) => a + i.value, 0);
    let before = 0;
    return card.items.map(i => {
      const pct = total ? (i.value / total) * 100 : 0;
      const slice = { key: i.key, color: i.color, dash: `${pct} ${100 - pct}`, offset: 25 - before };
      before += pct;
      return slice;
    });
  }

  pickItem(item: PfmOverviewItem): void {
    if (!item.go) return;
    if ('attention' in item.go) {
      this.store.setAttentionTab(item.go.attention);
      return;
    }
    this.store.openSentList(null);
  }

  // ─── Folders ───

  readonly folders = computed(() => {
    const s = this.summary();
    return [
      { key: 'nores' as const, label: 'W3/BLTR mapped projects with no results reported yet', help: PFM_HELP.folderNoResults, count: this.projectsWithout().length, color: PFM_OV_COLOR.noResults },
      { key: 'notsent' as const, label: 'W3/BLTR projects mapped results not yet finalized', help: PFM_HELP.folderNotSent, count: s.pipeline.not_synced, color: PFM_OV_COLOR.notSent },
      { key: 'rej' as const, label: 'Synced W3/BLTR mapped projects results rejected in CGIAR (PRMS) QA', help: PFM_HELP.folderRejected, count: this.stage('rejected'), color: PFM_OV_COLOR.rejectedTab }
    ];
  });

  readonly copy: Record<PfmAttentionTab, { intro: string; search: string; empty: string; emptySearch: string }> = {
    nores: {
      intro: 'Create at least one result for each project.',
      search: 'Find a project by code, name or Principal Investigator',
      empty: '✓ Every project has at least one result.',
      emptySearch: 'No project matches this search.'
    },
    notsent: {
      intro:
        'These results are not in PRMS yet. Open a project, finish each result, complete its CGIAR Portfolio mapping and approve it: it is then sent to PRMS automatically.',
      search: 'Find a project or a result',
      empty: '✓ All results are finished and sent.',
      emptySearch: 'No project or result matches this search.'
    },
    rej: {
      intro: 'The Science Program quality assessors returned these results. Open a project, open each result to read why it was rejected, fix it and save it: it is sent to PRMS again.',
      search: 'Find a project or a result',
      empty: '✓ No result has been rejected in PRMS QA.',
      emptySearch: 'No project or result matches this search.'
    }
  };

  private query(tab: PfmAttentionTab): string {
    return this.store.attentionSearch()[tab].trim().toLowerCase();
  }

  /** Folder 1, client side: the scope's contributing projects without a result. */
  private readonly noResultsAll = computed(() => {
    const q = this.query('nores');
    return this.projectsWithout()
      .filter(p => !q || `${p.code} ${p.name ?? ''} ${p.lead_pi ?? ''}`.toLowerCase().includes(q))
      .sort(byCode)
      .map(p => this.projectRow(p));
  });

  private projectRow(p: PfmPortfolioProject): PfmNoResultsRow {
    const status = this.projectUtils.getStatusDisplay({ contract_status: p.status } as FindContracts);
    return { ...p, statusId: status.statusId, statusName: status.statusName };
  }

  /** Folder 2: the queue on the not-sent quick view, one group per project. A loaded row can match the search too. */
  private readonly notSentAll = computed(() => {
    const q = this.query('notsent');
    const rows = this.store.groupRows();
    return [...(this.store.queue()?.groups ?? [])]
      .filter(g => g.result_count > 0)
      .filter(
        g =>
          !q ||
          `${g.code} ${g.name ?? ''} ${g.lead_pi ?? ''}`.toLowerCase().includes(q) ||
          (rows[g.code] ?? []).some(r => `${r.result_code} ${r.title ?? ''} ${r.type ?? ''}`.toLowerCase().includes(q))
      )
      .sort(byCode);
  });

  /** One page of a client-side list, plus the pager figures. */
  private paged<T>(tab: PfmAttentionTab, list: T[]) {
    const size = this.store.attentionSize();
    const pages = Math.max(1, Math.ceil(list.length / size));
    const page = Math.min(this.store.attentionPage()[tab], pages);
    return { rows: list.slice((page - 1) * size, page * size), pager: this.pager(page, pages, list.length) };
  }

  /** What the Results Center paginator needs: the first row of the page and the total. Every folder lists projects. */
  private pager(page: number, pages: number, total: number) {
    return { page, pages, total, first: (page - 1) * this.store.attentionSize(), unit: 'projects' };
  }

  readonly noResults = computed(() => this.paged('nores', this.noResultsAll()));
  readonly notSent = computed(() => this.paged('notsent', this.notSentAll()));

  /** Project name and PI by code, for the rejected groups (a synced row carries no PI). */
  private readonly projectInfo = computed(() => {
    const m = new Map<string, { name: string | null; lead_pi: string | null }>();
    for (const g of this.store.queue()?.groups ?? []) m.set(g.code, { name: g.name, lead_pi: g.lead_pi });
    for (const p of this.summary().portfolio_projects ?? []) m.set(p.code, { name: p.name ?? m.get(p.code)?.name ?? null, lead_pi: p.lead_pi ?? m.get(p.code)?.lead_pi ?? null });
    return m;
  });

  /** Folder 3: every rejected result, one group per project, searched by project or by result. */
  private readonly rejectedAll = computed(() => {
    const q = this.query('rej');
    const info = this.projectInfo();
    const byProject = new Map<string, PfmSyncedResultRow[]>();
    for (const r of this.store.rejected() ?? []) byProject.set(r.project_code, [...(byProject.get(r.project_code) ?? []), r]);
    return [...byProject.entries()]
      .map(([code, rows]) => ({
        code,
        name: info.get(code)?.name ?? rows[0].project_name ?? code,
        lead_pi: info.get(code)?.lead_pi ?? null,
        rows
      }))
      .filter(
        g =>
          !q ||
          `${g.code} ${g.name ?? ''} ${g.lead_pi ?? ''}`.toLowerCase().includes(q) ||
          g.rows.some(r => `${r.result_code} ${r.title ?? ''} ${r.type ?? ''}`.toLowerCase().includes(q))
      )
      .sort(byCode);
  });

  readonly rejected = computed(() => {
    const out = this.paged('rej', this.rejectedAll());
    return {
      pager: out.pager,
      rows: out.rows.map(g => ({
        ...g,
        results: g.rows.map(r => ({
          row: r,
          badge: codeBadge(r.is_external, r.official_code),
          title: r.title || r.result_code,
          link: resultLink(r),
          sp: r.primary_sp ? `${r.primary_sp.code} — ${r.primary_sp.name}` : null
        }))
      }))
    };
  });

  isRejectedOpen(code: string): boolean {
    return this.store.rejectedOpen().has(code);
  }

  /** The pager of the folder on screen. */
  readonly currentPager = computed(() => {
    switch (this.store.attentionTab()) {
      case 'nores':
        return this.noResults().pager;
      case 'notsent':
        return this.notSent().pager;
      default:
        return this.rejected().pager;
    }
  });

  /** The not-sent rows of a group, ready for the template; null until they are loaded. */
  groupRows(code: string) {
    const rows = this.store.groupRows()[code];
    if (!rows) return null;
    return rows.map(r => ({ row: r, badge: codeBadge(r.is_external, r.official_code), title: r.title || r.result_code, link: resultLink(r) }));
  }

  isOpen(code: string): boolean {
    return this.store.openGroups().has(code);
  }

  /** Expand every project on this page of the folder on screen (not-sent rows are fetched as each opens); collapse closes them all. */
  expandAll(): void {
    if (this.store.attentionTab() === 'rej') {
      this.store.rejectedOpen.set(new Set([...this.store.rejectedOpen(), ...this.rejected().rows.map(g => g.code)]));
      return;
    }
    for (const g of this.notSent().rows) if (!this.isOpen(g.code)) this.store.toggleGroup(g.code);
  }

  collapseAll(): void {
    if (this.store.attentionTab() === 'rej') this.store.rejectedOpen.set(new Set());
    else this.store.openGroups.set(new Set());
  }

  trackGroup = (_: number, g: PfmGroup) => g.code;

  clearSearch(): void {
    this.store.setAttentionSearch(this.store.attentionTab(), '');
  }

  /** The paginator: a new rows-per-page goes back to page 1 (in the store); otherwise the page it asks for. */
  onPage(e: PaginatorState): void {
    const size = e.rows ?? this.store.attentionSize();
    if (size !== this.store.attentionSize()) {
      this.store.setAttentionSize(size);
      return;
    }
    this.store.setAttentionPage(this.store.attentionTab(), Math.floor((e.first ?? 0) / size) + 1);
  }

  /** WAI-ARIA tabs for the folders: arrows move and activate, Home / End jump. */
  onFolderKeydown(event: KeyboardEvent, index: number): void {
    const folders = this.folders();
    const next = this.folderIndex(event.key, index, folders.length - 1);
    if (next < 0) return;
    event.preventDefault();
    const key = folders[next].key;
    this.store.setAttentionTab(key);
    const strip = (event.currentTarget as HTMLElement | null)?.parentElement;
    strip?.querySelector<HTMLElement>(`[data-testid="pfm-folder-${key}"]`)?.focus();
  }

  /** Where a key moves the folder selection; -1 = not a navigation key. */
  private folderIndex(key: string, index: number, last: number): number {
    switch (key) {
      case 'ArrowRight':
        return index === last ? 0 : index + 1;
      case 'ArrowLeft':
        return index === 0 ? last : index - 1;
      case 'Home':
        return 0;
      case 'End':
        return last;
      default:
        return -1;
    }
  }

  // ── "No results this year" (first folder) ────────────────────────────────────────────────

  /** Report year of the page, for the button and dialog copy. */
  readonly noResultsYear = computed(() => this.summary().report_year ?? new Date().getFullYear());
  /**
   * Own projects (Only my results) or an admin anywhere. The server decides per project too: the
   * PI or an active delegate of it, or an admin (PATCH bilateral-project-mappings/:id/deactivate).
   */
  readonly canDeclareNoResults = computed(() => this.store.scope() === 'mine' || this.roles.isAdmin());

  readonly justificationMax = PFM_NO_RESULTS_JUSTIFICATION_MAX;
  /** Open dialog: mark a project (justification) or read the comment of a marked one. */
  readonly noResultsDialog = signal<{ mode: 'mark' | 'view'; project: PfmNoResultsRow } | null>(null);
  readonly justification = signal('');
  readonly noResultsSaving = signal(false);
  readonly noResultsError = signal<string | null>(null);
  readonly canSaveNoResults = computed(() => !this.noResultsSaving() && this.justification().trim().length > 0);

  isMarked(p: PfmPortfolioProject): boolean {
    return isNoResultsDeclared(p);
  }

  /** Only an active mapping of a project without results can be marked. */
  canMark(p: PfmPortfolioProject): boolean {
    return this.canDeclareNoResults() && p.mapping?.is_active === true && p.results === 0;
  }

  openMarkNoResults(p: PfmNoResultsRow): void {
    this.justification.set('');
    this.noResultsError.set(null);
    this.noResultsDialog.set({ mode: 'mark', project: p });
  }

  openNoResultsComment(p: PfmNoResultsRow): void {
    this.noResultsError.set(null);
    this.noResultsDialog.set({ mode: 'view', project: p });
  }

  closeNoResultsDialog(): void {
    if (this.noResultsSaving()) return;
    this.noResultsDialog.set(null);
  }

  onJustificationInput(value: string): void {
    this.justification.set(value.slice(0, PFM_NO_RESULTS_JUSTIFICATION_MAX));
  }

  /** Inactivates the project's current-year mapping with the justification, as Bilateral Mapping does. */
  async confirmMarkNoResults(): Promise<void> {
    const dialog = this.noResultsDialog();
    const id = dialog?.project.mapping?.id;
    const justification = this.justification().trim();
    if (!dialog || id == null || !justification || this.noResultsSaving()) return;
    this.noResultsSaving.set(true);
    this.noResultsError.set(null);
    const result = await this.bilateralMapping.deactivate(id, justification);
    this.noResultsSaving.set(false);
    if (!result.ok) {
      this.noResultsError.set(result.message || 'The project could not be marked. Please try again.');
      return;
    }
    this.noResultsDialog.set(null);
    this.actions.showToast({
      severity: 'success',
      summary: 'Not contributing',
      detail: `${dialog.project.code} is marked as not contributing in ${this.noResultsYear()}.`
    });
    void this.store.loadSummary();
  }

  /** Asks first, then activates the mapping again, as Bilateral Mapping does. */
  reactivate(p: PfmNoResultsRow): void {
    const id = p.mapping?.id;
    if (id == null) return;
    this.noResultsDialog.set(null);
    this.actions.showGlobalAlert({
      severity: 'confirm',
      summary: 'Reactivate project',
      detail: `${p.code} will be expected to report results for ${this.noResultsYear()} again. Continue?`,
      hideCloseButton: true,
      confirmCallback: {
        label: 'Reactivate',
        event: () => {
          void this.applyReactivate(p.code, id);
        }
      },
      cancelCallback: { label: 'Cancel', event: () => undefined }
    });
  }

  private async applyReactivate(code: string, id: number): Promise<void> {
    const result = await this.bilateralMapping.activate(id);
    if (!result.ok) {
      this.actions.showToast({
        severity: 'error',
        summary: 'No results this year',
        detail: result.message || 'The project could not be reactivated. Please try again.'
      });
      return;
    }
    this.actions.showToast({ severity: 'success', summary: 'No results this year', detail: `${code} is active again.` });
    void this.store.loadSummary();
  }

  createResult(code: string): void {
    this.createResultManagementService.setContractId(code);
    this.createResultManagementService.setPresetFromProjectResultsTable(true);
    this.createResultManagementService.setResultCreationEntryContext('project');
    this.allModalsService.openModal('createResult');
  }

  ngOnDestroy(): void {
    this.createResultManagementService.setContractId(null);
    this.createResultManagementService.setPresetFromProjectResultsTable(false);
    this.createResultManagementService.setResultCreationEntryContext(null);
  }
}
