import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { PfmSummary } from '../../pfm.interfaces';
import { PfmStoreService } from '../../services/pfm-store.service';
import { PfmPrmsStatusCardComponent } from '../pfm-prms-status-card/pfm-prms-status-card.component';
import { PfmSentResultsComponent } from '../pfm-sent-results/pfm-sent-results.component';
import { PfmSpCoverageCardComponent } from '../pfm-sp-coverage-card/pfm-sp-coverage-card.component';
import { PfmSyncedByTypeCardComponent } from '../pfm-synced-by-type-card/pfm-synced-by-type-card.component';

/**
 * Stats tab: three charts side by side (one column on a narrow screen) and, below them, the
 * "Results sent to CGIAR" list. A click on a Science Program, a PRMS status or a result type picks
 * it as the list's filter (the same row again clears it) and opens the list. Loading / error / Retry
 * of the charts live in the page panel.
 */
@Component({
  selector: 'app-pfm-stats-tab',
  imports: [PfmSpCoverageCardComponent, PfmPrmsStatusCardComponent, PfmSyncedByTypeCardComponent, PfmSentResultsComponent],
  templateUrl: './pfm-stats-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PfmStatsTabComponent {
  readonly store = inject(PfmStoreService);
  summary = input.required<PfmSummary>();
}
