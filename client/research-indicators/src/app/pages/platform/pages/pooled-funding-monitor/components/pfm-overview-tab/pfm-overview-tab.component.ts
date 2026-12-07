// Overview tab (owner 2026-12-07): the old Portfolio coverage and Results queue tabs in one page, as the
// mockup draws it. Three summary donuts, then "What requires your attention" in three folders: projects
// with no results yet, results not yet sent to CGIAR (the queue, grouped by project) and results rejected
// in PRMS QA. Numbers that live in the Stats tab (sent, approved, pending) open its "Results sent to CGIAR"
// list on that filter. Read-only except Create result, which opens the usual create-result modal.
import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { PLATFORM_COLOR_MAP } from '@shared/constants/platform-colors';
import { PFM_STATE, statusColor } from '@shared/constants/pfm-status-colors';
import { RESULT_ENTRY_SOURCE_QUERY, RESULT_ENTRY_SOURCE_VALUE_PFM_MONITOR } from '@shared/constants/result-entry-source';
import { buildResultLink } from '@shared/utils/result-link.util';
import { CustomTagComponent } from '@shared/components/custom-tag/custom-tag.component';
import { ProjectUtilsService } from '@shared/services/project-utils.service';
import { FindContracts } from '@shared/interfaces/find-contracts.interface';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { CreateResultManagementService } from '@shared/components/all-modals/modals-content/create-result-modal/services/create-result-management.service';
import { PfmAttentionTab, PfmGroup, PfmPortfolioProject, PfmSentStatus, PfmSummary } from '../../pfm.interfaces';
import { PFM_ATTENTION_PAGE_SIZES, PfmStoreService } from '../../services/pfm-store.service';

/** One legend row of a summary card. `go` is where a click leads; none = not clickable. */
export interface PfmOverviewItem {
  key: string;
  label: string;
  value: number;
  color: string;
  go?: { attention: PfmAttentionTab } | { sent: PfmSentStatus | 'all' };
}

export interface PfmOverviewCard {
  key: string;
  title: string;
  total: number;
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

function codeBadge(isExternal: boolean | undefined, officialCode: number) {
  const platform = isExternal ? 'TIP' : 'STAR';
  return { platform, colors: PLATFORM_COLOR_MAP[platform], number: String(officialCode ?? '').padStart(3, '0') };
}

const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code);

@Component({
  selector: 'app-pfm-overview-tab',
  imports: [DecimalPipe, RouterLink, ButtonModule, TooltipModule, CustomTagComponent],
  templateUrl: './pfm-overview-tab.component.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PfmOverviewTabComponent implements OnDestroy {
  readonly store = inject(PfmStoreService);
  private readonly allModalsService = inject(AllModalsService);
  private readonly createResultManagementService = inject(CreateResultManagementService);
  private readonly projectUtils = inject(ProjectUtilsService);

  summary = input.required<PfmSummary>();

  readonly r = PFM_DONUT_R;
  readonly pageSizes = PFM_ATTENTION_PAGE_SIZES;

  /** Colours: a PRMS status by its status (statusColor), the rest from the shared palette. Never a hex. */
  private readonly colors = {
    withResults: 'var(--ac-pfm-info-fg)',
    noResults: PFM_STATE.alert.fill,
    sent: 'var(--ac-pfm-info-fg)',
    notSent: PFM_STATE.progress.fill
  };

  private stage(key: string): number {
    return this.summary().pipeline.stages.find(s => s.key === key)?.value ?? 0;
  }

  /** Contributing projects without a result, the "No results yet" figure and its folder. */
  private readonly projectsWithout = computed(() => (this.summary().portfolio_projects ?? []).filter(p => p.results === 0));

  readonly cards = computed<PfmOverviewCard[]>(() => {
    const s = this.summary();
    const projects = s.journey?.projects ?? {
      total: s.portfolio_projects?.length ?? 0,
      with_results: (s.portfolio_projects ?? []).filter(p => p.results > 0).length,
      without_results: this.projectsWithout().length
    };
    const sent = s.pipeline.in_prms;
    const notSent = s.pipeline.not_synced;
    const qa: PfmOverviewItem[] = [
      { key: 'approved', label: 'Approved', value: this.stage('approved'), color: statusColor({ prms: 'Approved' }), go: { sent: 'approved' } },
      { key: 'pending_review', label: 'Pending QA review', value: this.stage('pending_review'), color: statusColor({ prms: 'Pending Review' }), go: { sent: 'pending_review' } },
      { key: 'rejected', label: 'Rejected in QA', value: this.stage('rejected'), color: statusColor({ prms: 'Rejected' }), go: { attention: 'rej' } }
    ];
    return [
      {
        key: 'projects',
        title: 'Projects mapped to the CGIAR Portfolio',
        total: projects.total,
        items: [
          { key: 'with', label: 'With results', value: projects.with_results, color: this.colors.withResults },
          { key: 'without', label: 'No results yet', value: projects.without_results, color: this.colors.noResults, go: { attention: 'nores' } }
        ]
      },
      {
        key: 'results',
        title: 'Results created in STAR',
        total: sent + notSent,
        items: [
          { key: 'sent', label: 'Sent to CGIAR (PRMS)', value: sent, color: this.colors.sent, go: { sent: 'all' } },
          { key: 'not_sent', label: 'Not yet sent', value: notSent, color: this.colors.notSent, go: { attention: 'notsent' } }
        ]
      },
      { key: 'qa', title: 'Results in PRMS by QA status', total: qa.reduce((a, i) => a + i.value, 0), items: qa }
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
    const status = item.go.sent;
    this.store.openSentList(status === 'all' ? null : { kind: 'status', value: status, label: item.label, count: item.value });
  }

  // ─── Folders ───

  readonly folders = computed(() => {
    const s = this.summary();
    return [
      { key: 'nores' as const, label: 'Projects with no results yet', count: this.projectsWithout().length, color: this.colors.noResults },
      { key: 'notsent' as const, label: 'Results not yet sent to CGIAR', count: s.pipeline.not_synced, color: this.colors.notSent },
      { key: 'rej' as const, label: 'Rejected in PRMS QA', count: this.stage('rejected'), color: statusColor({ prms: 'Rejected' }) }
    ];
  });

  readonly copy: Record<PfmAttentionTab, { title: string; intro: string; search: string; empty: string; emptySearch: string }> = {
    nores: {
      title: 'Projects with no results yet',
      intro: 'Create at least one result for each project.',
      search: 'Find a project by code, name or Principal Investigator',
      empty: '✓ Every project has at least one result.',
      emptySearch: 'No project matches this search.'
    },
    notsent: {
      title: 'Results not yet sent to CGIAR',
      intro:
        'These results are not in PRMS yet. Open a project, finish each result, complete its CGIAR Portfolio mapping and approve it: it is then sent to PRMS automatically.',
      search: 'Find a project or a result',
      empty: '✓ All results are finished and sent.',
      emptySearch: 'No project or result matches this search.'
    },
    rej: {
      title: 'Rejected in PRMS QA',
      intro: 'The Science Program quality assessors returned these results. Open the result to read why, fix it and save it: it is sent to PRMS again.',
      search: 'Find a result by code, title or project',
      empty: '✓ No result has been rejected in PRMS QA.',
      emptySearch: 'No result matches this search.'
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

  private projectRow(p: PfmPortfolioProject) {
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

  /** "Showing a–b of n" and up to five page numbers around the current one. */
  private pager(page: number, pages: number, total: number) {
    const size = this.store.attentionSize();
    let from = Math.max(1, page - 2);
    const to = Math.min(pages, from + 4);
    from = Math.max(1, to - 4);
    const numbers: number[] = [];
    for (let i = from; i <= to; i++) numbers.push(i);
    return {
      page,
      pages,
      total,
      show: total > size,
      numbers,
      info: `Showing ${total ? (page - 1) * size + 1 : 0}–${Math.min(page * size, total)} of ${total}`
    };
  }

  readonly noResults = computed(() => this.paged('nores', this.noResultsAll()));
  readonly notSent = computed(() => this.paged('notsent', this.notSentAll()));

  /** Folder 3, server side: one page of the synced results with status=rejected. */
  readonly rejected = computed(() => {
    const page = this.store.rejected();
    const total = page?.total ?? 0;
    const pages = Math.max(1, Math.ceil(total / this.store.attentionSize()));
    return {
      rows: (page?.items ?? []).map(r => ({
        row: r,
        badge: codeBadge(r.is_external, r.official_code),
        title: r.title || r.result_code,
        link: resultLink(r),
        sp: r.primary_sp ? `${r.primary_sp.code} — ${r.primary_sp.name}` : null
      })),
      pager: this.pager(Math.min(this.store.attentionPage().rej, pages), pages, total)
    };
  });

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

  /** Expand every project on this page (rows are fetched as each opens); collapse closes them all. */
  expandAll(): void {
    for (const g of this.notSent().rows) if (!this.isOpen(g.code)) this.store.toggleGroup(g.code);
  }

  collapseAll(): void {
    this.store.openGroups.set(new Set());
  }

  trackGroup = (_: number, g: PfmGroup) => g.code;

  onSearch(event: Event): void {
    this.store.setAttentionSearch(this.store.attentionTab(), (event.target as HTMLInputElement).value);
  }

  clearSearch(): void {
    this.store.setAttentionSearch(this.store.attentionTab(), '');
  }

  goToPage(page: number): void {
    const { pages } = this.currentPager();
    if (page < 1 || page > pages) return;
    this.store.setAttentionPage(this.store.attentionTab(), page);
  }

  onSize(event: Event): void {
    this.store.setAttentionSize(Number((event.target as HTMLSelectElement).value));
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
