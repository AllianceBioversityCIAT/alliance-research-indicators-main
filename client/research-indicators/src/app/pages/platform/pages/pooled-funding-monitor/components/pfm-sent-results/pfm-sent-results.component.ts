// Stats tab, "Results sent to CGIAR": every result already in PRMS with its QA status. Collapsed by default;
// a pick in a Stats chart opens it on exactly that filter. State lives in the page store (it loads only while open).
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { TruncatedTextTooltipDirective } from '@shared/directives/truncated-text-tooltip.directive';
import { SearchExportControlsComponent } from '@shared/components/search-export-controls/search-export-controls.component';
import { PLATFORM_COLOR_MAP } from '@shared/constants/platform-colors';
import { PRMS_STATUS_BORDER, statusColor } from '@shared/constants/pfm-status-colors';
import { RESULT_ENTRY_SOURCE_QUERY, RESULT_ENTRY_SOURCE_VALUE_PFM_MONITOR } from '@shared/constants/result-entry-source';
import { buildResultLink } from '@shared/utils/result-link.util';
import { CustomTagComponent } from '@shared/components/custom-tag/custom-tag.component';
import { PFM_SENT_PAGE_SIZES, PfmStoreService } from '../../services/pfm-store.service';

@Component({
  selector: 'app-pfm-sent-results',
  imports: [RouterLink, TableModule, TooltipModule, TruncatedTextTooltipDirective, CustomTagComponent, SearchExportControlsComponent],
  templateUrl: './pfm-sent-results.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PfmSentResultsComponent {
  readonly store = inject(PfmStoreService);

  readonly headers = ['Code', 'Result', 'Indicator', 'Project', 'Science Program', 'QA status in PRMS'];
  readonly pageSizes = PFM_SENT_PAGE_SIZES;
  readonly total = computed(() => this.store.sent()?.total ?? 0);
  /** Index of the page's first row, which is what the paginator is driven by. */
  readonly first = computed(() => (this.store.sentPage() - 1) * this.store.sentSize());
  /** First load of the list: nothing to show yet, so a skeleton instead of an empty-state line. */
  readonly firstLoad = computed(() => !this.store.sent() && !this.store.sentState().error);

  /** One display row per result, with everything the template reads already resolved. */
  readonly rows = computed(() =>
    (this.store.sent()?.items ?? []).map(r => {
      const platform = r.is_external ? 'TIP' : 'STAR';
      const base = buildResultLink({
        platform_code: r.platform_code,
        result_official_code: r.official_code,
        result_status_id: r.star_status_id,
        snapshot_years: r.snapshot_years
      });
      const fg = statusColor({ prms: r.prms_status });
      return {
        row: r,
        platform,
        colors: PLATFORM_COLOR_MAP[platform],
        code: String(r.official_code ?? '').padStart(3, '0'),
        title: r.title || r.result_code,
        link: { commands: base.commands, queryParams: { ...base.queryParams, [RESULT_ENTRY_SOURCE_QUERY]: RESULT_ENTRY_SOURCE_VALUE_PFM_MONITOR } },
        sp: r.primary_sp ? `${r.primary_sp.code} — ${r.primary_sp.name}` : null,
        tone: { fg, border: r.prms_status === 'Approved' ? PRMS_STATUS_BORDER.approved : fg }
      };
    })
  );

  onPage(e: TablePageEvent): void {
    this.store.setSentPaging(Math.floor(e.first / e.rows) + 1, e.rows);
  }

  /** Clear Filters: the search and the chart pick both go. */
  clear(): void {
    if (this.store.sentSearch()) this.store.setSentSearch('');
    this.store.clearSentFilter();
  }
}
