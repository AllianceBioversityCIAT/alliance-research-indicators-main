import { Component, computed, DestroyRef, effect, inject, signal, untracked, ViewChild, WritableSignal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CacheService } from '../../services/cache/cache.service';
import { GreenChecks } from '../../interfaces/get-green-checks.interface';
import { CommonModule } from '@angular/common';
import { ActionsService } from '@shared/services/actions.service';
import { TooltipModule } from 'primeng/tooltip';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { ApiService } from '../../services/api.service';
import { GetMetadataService } from '../../services/get-metadata.service';
import { SubmissionService } from '../../services/submission.service';
import { CustomTagComponent } from '../custom-tag/custom-tag.component';
import { PrmsSyncCardComponent } from '../prms-sync-card/prms-sync-card.component';
import { PrmsSyncHistoryModalComponent } from '../prms-sync-history-modal/prms-sync-history-modal.component';
import { PrmsSyncHistoryResponse } from '@shared/interfaces/prms-sync-history.interface';
import { PrmsPushStatus, PrmsSyncLastAttempt } from '@shared/interfaces/prms-push-status.interface';
import { StatusDropdownComponent } from '../status-dropdown/status-dropdown.component';
import { S3ImageUrlPipe } from '@shared/pipes/s3-image-url.pipe';
import { RolesService } from '@shared/services/cache/roles.service';
import { GlobalAlert } from '@shared/interfaces/global-alert.interface';
import { CurrentResultService } from '@shared/services/cache/current-result.service';
import { BilateralService } from '@shared/services/bilateral.service';
import { PostApprovalNavigationService } from '@shared/services/post-approval-navigation.service';
import { PatchSubmitResult } from '@shared/interfaces/patch_submit-result.interface';
import { PoolFundingFlagsService } from '@shared/services/pool-funding-flags.service';
import { VersionWatcherService } from '@shared/services/version-watcher.service';
import { AlignmentResponse } from '@interfaces/bilateral/pool-funding-alignment.interface';
import {
  isHomeEntryFromUrl,
  isResultsCenterEntryFromUrl,
  RESULT_ENTRY_SOURCE_QUERY,
  isKnownResultEntrySource
} from '@shared/constants/result-entry-source';

interface SubmissionAlertData {
  severity: 'success' | 'warning';
  summary: string;
  detail: string;
  placeholder: string;
}
interface SidebarOption {
  label: string;
  path: string;
  indicator_id?: number;
  disabled?: boolean;
  underConstruction?: boolean;
  hide?: boolean;
  greenCheckKey: string;
  greenCheck?: boolean;
  /** Optional sections render under a divider and don't count toward completion or gate submission (AR.3). */
  optional?: boolean;
}

@Component({
  selector: 'app-result-sidebar',
  imports: [
    CustomTagComponent,
    StatusDropdownComponent,
    RouterLink,
    RouterLinkActive,
    ButtonModule,
    CommonModule,
    TooltipModule,
    S3ImageUrlPipe,
    PrmsSyncCardComponent,
    PrmsSyncHistoryModalComponent
  ],
  templateUrl: './result-sidebar.component.html',
  styleUrl: './result-sidebar.component.scss'
})
export class ResultSidebarComponent {
  cache = inject(CacheService);
  actions = inject(ActionsService);
  allModalsService = inject(AllModalsService);
  api = inject(ApiService);
  metadata = inject(GetMetadataService);
  router = inject(Router);
  route = inject(ActivatedRoute);
  submissionService = inject(SubmissionService);
  roles = inject(RolesService);
  currentResultService = inject(CurrentResultService);
  bilateralService = inject(BilateralService);
  private readonly postApprovalNavigation = inject(PostApprovalNavigationService);
  poolFundingFlags = inject(PoolFundingFlagsService);
  private readonly versionWatcher = inject(VersionWatcherService);
  private readonly publishedOicrStatusId = 14;

  allOptionsWithGreenChecks = computed(() => {
    const alignment = this.bilateralService.currentAlignment();
    return this.allOptions()
      .filter(
        option =>
          (option?.indicator_id === this.cache.currentMetadata()?.indicator_id || !option?.indicator_id) &&
          !this.shouldHidePoolFundingTab(option, alignment)
      )
      .map(option => ({
        ...option,
        // `?? {}` as well as the guard in updateGreenChecks: this computed feeds
        // the section list, the counter and the submit gate, so a single bad
        // write must not be able to blank the sidebar.
        greenCheck: Boolean((this.cache.greenChecks() ?? {})[option.greenCheckKey as keyof GreenChecks])
      }));
  });

  // Gates, applied at ONE point so the `OPTIONAL` divider, the Pool
  // funding alignment item and the PRMS SYNC button cannot disagree with each
  // other (the button reads `hasPoolFundingOption()`, which derives from this
  // same filter). The section flag can only subtract: `true` leaves the
  // existing rules in charge. The PRMS SYNC button is omitted on its own when
  // `version_locked === true`; this filter does not hide the card with it.
  //
  //  1. CONTRACT — `alignment.eligible` is the server's
  //     `toBoolean(context.is_pool_funding_contributor)`: the result's primary
  //     contract does not contribute to pool funding. Pre-existing behaviour,
  //     EXCEPT `display_only === true` (R-PRY-007): a non-eligible result with a
  //     saved record (snapshot, PRMS sync or PRMS code) stays visible, read-only.
  //  2. YEAR — hide only when `version_locked === true` AND
  //     `has_pool_funding_data !== true`. A past-year result that already has
  //     an answer or a PRMS sync stays in the sidebar. Both flags are compared
  //     with `=== true`: a server that omits `has_pool_funding_data` still hides a
  //     locked result, and a server that omits `version_locked` leaves the
  //     section visible.
  //  3. SECTION FLAG — hidden when the flag resolves to disabled. OR-ed with
  //     the rules above; never a replacement of them.
  private shouldHidePoolFundingTab(option: SidebarOption, alignment: AlignmentResponse | null): boolean {
    if (option.path !== 'pool-funding-alignment') return false;
    const meta = this.cache.currentMetadata();
    const hiddenByYearWithoutData = alignment?.version_locked === true && alignment.has_pool_funding_data !== true;
    const hiddenByExistingRules =
      meta?.indicator_id === 5 || !alignment || (alignment.eligible === false && alignment.display_only !== true) || hiddenByYearWithoutData;
    return hiddenByExistingRules || !this.poolFundingFlags.sectionEnabled();
  }

  /** Optional sections (AR.3) — excluded from the progress counter and from submit gating. */
  private countsTowardSectionCompletion(option: SidebarOption): boolean {
    return !option.optional;
  }

  /** Caption + tooltip for the optional-sections group divider in the sidebar. */
  readonly OPTIONAL_GROUP_LABEL = 'Optional';
  readonly OPTIONAL_GROUP_TOOLTIP = 'This section does not count toward completed sections and is not required to submit the result.';

  /** A non-empty `?version=` means the approved snapshot row; none, or an empty value, is the live row. */
  readonly isViewingVersion = computed(() => !!this.versionWatcher.version());

  /** Today's enable rules, before the version rule (R-PAS-005). */
  private readonly prmsSyncPrerequisitesMet = computed(() => {
    const meta = this.cache.currentMetadata();
    const isApproved = meta?.status_id === 6;
    const isPoolFundingComplete = Boolean(this.cache.greenChecks()?.pool_funding_alignment);
    // Completeness is NOT the same as "there is something to sync". Answering
    // "No" to the Science Program question is a COMPLETE answer -- the
    // validation function returns true for it ("Answered No: nothing else
    // applies", pool_funding_alignment_validation) -- so the green check goes
    // green with nothing to send to PRMS. An unanswered question (null) is
    // likewise nothing to sync.
    const contributesToPoolFunding = this.bilateralService.currentAlignment()?.has_contribution === true;
    return isApproved && isPoolFundingComplete && contributesToPoolFunding;
  });

  // The server refuses a live-row push with 409 `must_be_version` (T-05), so the
  // button must be disabled there rather than enabled and then failing.
  canSyncPrms = computed(() => this.prmsSyncPrerequisitesMet() && this.isViewingVersion());

  prmsAlreadySynced = computed(() => !!this.bilateralService.currentAlignment()?.is_synced_to_prms);

  /** Why PRMS SYNC is unavailable, so a disabled button never explains itself wrongly. */
  prmsSyncTooltip = computed(() => {
    // A push the server is still working on outranks every other explanation:
    // the button is disabled for that reason, whatever else is true of the year.
    if (this.prmsSendingToPrms()) {
      return 'This result is being sent to PRMS.';
    }
    // Checked first: an already-synced result leaves canSyncPrms() true, and
    // the button is disabled by prmsAlreadySynced() in the template.
    if (this.prmsAlreadySynced()) {
      return 'This result has already been synced to PRMS.';
    }
    // Held copy stays inside this branch (S-23). A year that is not approved,
    // or that does not contribute, keeps the tooltip it already had.
    if (this.canSyncPrms()) {
      if (this.prmsHeldByPrms()) {
        return this.prmsPushStatus()?.status === 'approved'
          ? 'PRMS already approved this version.'
          : 'PRMS is reviewing this version and it can be sent again only if PRMS rejects it.';
      }
      return '';
    }
    if (this.prmsSyncPrerequisitesMet()) {
      return 'Open the approved version of this result to sync it to PRMS.';
    }
    if (this.bilateralService.currentAlignment()?.has_contribution === false) {
      return 'This result does not contribute to a Science Program or Accelerator, so there is nothing to sync to PRMS.';
    }
    return 'This button will become available once the result is approved and Pool Funding Alignment is completed.';
  });

  // Shown under the PRMS SYNC button once PRMS has assigned a code. Mirrors the
  // `Result code #…` line at the top of the sidebar so the two read as one family.
  // Null/absent -- the normal state before a sync -- renders nothing at all rather
  // than an empty label.
  prmsResultCode = computed(() => this.bilateralService.currentAlignment()?.prms_result_code ?? null);

  readonly prmsHistory = signal<PrmsSyncHistoryResponse | null>(null);
  readonly prmsHistoryPhase = signal<'loading' | 'loaded' | 'failed'>('loading');
  readonly prmsHistoryOpen = signal(false);
  private prmsHistoryFetchGen = 0;

  readonly prmsPushStatus = signal<PrmsPushStatus | null>(null);
  readonly prmsPushStatusLoading = signal(false);
  private prmsPushStatusFetchGen = 0;
  /** Last sync-log attempt from the same `GET prms-sync` read; drives the early stop of the post-auto-push refresh. */
  private readonly prmsLastAttempt = signal<PrmsSyncLastAttempt | null>(null);
  /** True from an auto-push trigger until its refresh window closes (settled, 8 ticks, left the result, destroyed). */
  private readonly prmsRefreshActive = signal(false);

  /**
   * The server is still pushing this version (T-08b): the refresh window after
   * an auto-push is open, or the latest attempt is IN_FLIGHT. Until it settles
   * the card is not there yet and the button must not offer a second push.
   */
  readonly prmsSendingToPrms = computed(() => {
    // Read so the computed re-runs when the expiry timer fires: time passing is not a signal.
    this.prmsLiveClock();
    return this.prmsRefreshActive() || this.prmsAttemptIsLive(this.prmsLastAttempt());
  });

  /**
   * Why the last PRMS push did not go through (R-PAS-008): `technical` (a retry
   * may work; includes an IN_FLIGHT attempt past the live window, i.e. the server
   * stopped mid-push), `data` (a retry fails the same way), or null (no attempt,
   * ACCEPTED, or a push still live). Depends on `prmsLiveClock` through
   * `prmsSendingToPrms`, so an open page flips from "Sending" to the notice when
   * the attempt ages out.
   */
  readonly prmsFailureKind = computed<'technical' | 'data' | null>(() => {
    if (this.prmsSendingToPrms()) return null;
    switch (this.prmsLastAttempt()?.outcome) {
      case 'TRANSPORT_FAILED':
      case 'RETRYABLE':
      case 'UNKNOWN':
      case 'AUTH_FAILED':
      case 'IN_FLIGHT':
        return 'technical';
      case 'REJECTED_BY_PRMS':
      case 'REFUSED_BY_STAR':
        return 'data';
      default:
        return null;
    }
  });

  /** Whether the PRMS SYNC button is rendered at all; the failure notice's "try again with Sync" wording depends on it. */
  readonly prmsSyncButtonVisible = computed(
    () =>
      this.roles.isAdmin() &&
      this.poolFundingFlags.prmsSyncButtonEnabled() &&
      this.bilateralService.currentAlignment()?.version_locked !== true &&
      this.bilateralService.currentAlignment()?.display_only !== true
  );

  readonly prmsFailureNotice = computed(() => {
    const kind = this.prmsFailureKind();
    if (!kind) return null;
    if (!this.prmsSyncButtonVisible()) return "This result couldn't be sent to PRMS. Please contact support.";
    return kind === 'technical'
      ? "This result couldn't be sent to PRMS. Please try again later with Sync. If the problem continues, contact support."
      : "PRMS didn't accept this result, so trying again won't help. Please contact support.";
  });

  /** Bumped by the single expiry timer when the attempt in `prmsLastAttempt` passes its live bound. */
  private readonly prmsLiveClock = signal(0);
  private prmsLiveExpiryTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * An IN_FLIGHT attempt locks Sync only while it can still settle. The server
   * never moves an orphaned one (restart mid-push) off IN_FLIGHT by itself: the
   * admin's next claim ages it, so a lock without a bound would remove the only
   * recovery path. Missing or unreadable `created_at` is NOT live (fail open).
   * Evaluated when the status is read, not on a clock.
   */
  private prmsAttemptIsLive(attempt: PrmsSyncLastAttempt | null): boolean {
    if (attempt?.outcome !== 'IN_FLIGHT') return false;
    const startedAt = Date.parse(String(attempt.created_at));
    if (Number.isNaN(startedAt)) return false;
    return Date.now() - startedAt <= ResultSidebarComponent.PRMS_IN_FLIGHT_LIVE_WINDOW_MS + ResultSidebarComponent.PRMS_CLOCK_TOLERANCE_MS;
  }

  private clearPrmsLiveExpiryTimer(): void {
    if (this.prmsLiveExpiryTimer !== null) {
      clearTimeout(this.prmsLiveExpiryTimer);
      this.prmsLiveExpiryTimer = null;
    }
  }

  /**
   * One timer, re-armed whenever the last attempt changes: it releases the lock
   * when a still-IN_FLIGHT attempt passes its live bound with no further read
   * (an orphan seen on an open page). Cleared when the attempt settles, the
   * result changes (the status read nulls the attempt) and on destroy.
   */
  private readonly prmsLiveExpiryEffect = effect(() => {
    const attempt = this.prmsLastAttempt();
    untracked(() => {
      this.clearPrmsLiveExpiryTimer();
      if (!this.prmsAttemptIsLive(attempt)) return;
      const remaining =
        ResultSidebarComponent.PRMS_IN_FLIGHT_LIVE_WINDOW_MS +
        ResultSidebarComponent.PRMS_CLOCK_TOLERANCE_MS -
        (Date.now() - Date.parse(String(attempt?.created_at)));
      this.prmsLiveExpiryTimer = setTimeout(
        () => {
          this.prmsLiveExpiryTimer = null;
          this.prmsLiveClock.update(v => v + 1);
        },
        Math.max(remaining, 0) + 1
      );
    });
  });

  /** The status read succeeded and the server says this year cannot be pushed again. */
  readonly prmsHeldByPrms = computed(() => {
    const status = this.prmsPushStatus();
    return status !== null && !status.resubmittable;
  });

  /**
   * `prms_result_code` here is the history payload's copy of `results.prms_result_code`
   * (Q1), not a code stored on a history row. Null means the metadata write failed:
   * hide the card rather than render it without a code.
   */
  readonly showPrmsSyncCard = computed(() => {
    const history = this.prmsHistory();
    return this.prmsHistoryPhase() === 'loaded' && (history?.events.length ?? 0) > 0 && history?.prms_result_code != null;
  });

  readonly showLegacyPrmsCode = computed(() => {
    if (this.prmsHistoryPhase() === 'loading' || this.showPrmsSyncCard() || this.prmsResultCode() == null) return false;
    const history = this.prmsHistory();
    const loadedWithEventsButNoResultsCode =
      this.prmsHistoryPhase() === 'loaded' && (history?.events.length ?? 0) > 0 && history?.prms_result_code == null;
    return !loadedWithEventsButNoResultsCode;
  });

  @ViewChild(PrmsSyncCardComponent) prmsSyncCard?: PrmsSyncCardComponent;

  private readonly prmsHistoryEffect = effect(() => {
    const resultCode = this.cache.getCurrentNumericResultId();
    // The version selector changes only the `version` query param; the result
    // id stays put. ResultComponent reloads metadata and alignment from this
    // same signal. The interceptor reads the param off the URL when the
    // request is made, and `prmsHistoryFetchGen` drops a slower response from
    // the selection just left.
    this.versionWatcher.version();
    untracked(() => {
      void this.fetchPrmsSyncHistory(resultCode);
      void this.fetchPrmsPushStatus(resultCode);
    });
  });

  prmsSyncInFlight = signal(false);

  hasPoolFundingOption = computed(() => {
    return this.allOptionsWithGreenChecks().some(o => o.path === 'pool-funding-alignment' && !o.hide);
  });

  /**
   * Pool Funding block hidden, but the result is already linked to a PRMS
   * result: show only `PRMS code #<code>`. The sync button, the sync card and
   * the sidebar item stay hidden with the block. OICR (indicator_id === 5)
   * never has the block, and a disabled section flag hides the line too.
   */
  readonly showPrmsCodeOnly = computed(
    () =>
      !this.hasPoolFundingOption() &&
      this.prmsResultCode() != null &&
      this.poolFundingFlags.sectionEnabled() &&
      this.cache.currentMetadata()?.indicator_id !== 5
  );

  onPrmsHistoryVisible(open: boolean): void {
    this.prmsHistoryOpen.set(open);
    if (!open) {
      setTimeout(() => this.prmsSyncCard?.focusHistoryLink(), 0);
    }
  }

  /**
   * `quiet` is the post-auto-push refresh: it does not blank the card behind a
   * loading state every 5 s, keeps the last good data when a read fails, and is
   * dropped if a normal fetch started meanwhile.
   */
  async fetchPrmsSyncHistory(resultCode: number, quiet = false): Promise<void> {
    const generation = quiet ? this.prmsHistoryFetchGen : ++this.prmsHistoryFetchGen;
    if (!quiet) this.prmsHistoryPhase.set('loading');
    try {
      const response = await this.api.GET_PrmsSyncHistory(resultCode);
      if (generation !== this.prmsHistoryFetchGen) return;
      if (!response?.successfulRequest || !response.data) {
        if (quiet) return;
        this.prmsHistory.set(null);
        this.prmsHistoryPhase.set('failed');
        console.error('PRMS sync history request failed', { resultCode });
        return;
      }
      this.prmsHistory.set(response.data);
      this.prmsHistoryPhase.set('loaded');
    } catch {
      if (generation !== this.prmsHistoryFetchGen || quiet) return;
      this.prmsHistory.set(null);
      this.prmsHistoryPhase.set('failed');
      console.error('PRMS sync history request failed', { resultCode });
    }
  }

  /**
   * Push status for the viewed version. No `pushYear`: the result interceptor
   * already sends the version on the URL, and the server uses that year's row.
   * A new read clears the previous year before it waits, and a stale response
   * is dropped with `prmsPushStatusFetchGen`.
   */
  async fetchPrmsPushStatus(resultCode: number, quiet = false): Promise<void> {
    const generation = quiet ? this.prmsPushStatusFetchGen : ++this.prmsPushStatusFetchGen;
    if (!quiet) {
      this.prmsPushStatus.set(null);
      this.prmsLastAttempt.set(null);
      this.prmsPushStatusLoading.set(true);
    }
    try {
      const response = await this.api.GET_PrmsPushStatus(resultCode);
      if (generation !== this.prmsPushStatusFetchGen) return;
      const pushStatus = response?.successfulRequest ? response.data?.push_status : null;
      if (!pushStatus) {
        if (quiet) return;
        this.prmsPushStatus.set(null);
        console.error('PRMS push status request failed', { resultCode });
        return;
      }
      this.prmsPushStatus.set(pushStatus);
      const lastAttempt = response.data?.last_attempt ?? null;
      this.prmsLastAttempt.set(lastAttempt);
      // A live push seen without a trigger (reload, second admin) is polled the
      // same bounded way. Quiet reads and an already-open window never restart it.
      if (!quiet && !this.prmsRefreshActive() && this.prmsAttemptIsLive(lastAttempt)) {
        this.restartPrmsRefresh(Date.now());
      }
    } catch {
      if (generation !== this.prmsPushStatusFetchGen || quiet) return;
      this.prmsPushStatus.set(null);
      console.error('PRMS push status request failed', { resultCode });
    } finally {
      if (!quiet && generation === this.prmsPushStatusFetchGen) {
        this.prmsPushStatusLoading.set(false);
      }
    }
  }

  // R-PAS-007: after an auto-push the server works in the background, so the
  // card is refreshed on a timer. 8 tries x 5 s covers the 30 s Normalizer
  // transport ceiling plus margin (P-17). A history row is written only on
  // ACCEPTED, so a failed or refused push shows up only in the status' last
  // attempt (JD N-3): that is what ends the refresh early.
  private static readonly PRMS_REFRESH_INTERVAL_MS = 5000;
  private static readonly PRMS_REFRESH_MAX_TRIES = 8;
  /**
   * Mirror of the server's `PRMS_IN_FLIGHT_LIVE_WINDOW_MS` (30 s transport ceiling + 60 s claim
   * margin) in `server/researchindicators/src/domain/entities/result-prms-sync/result-prms-sync.constants.ts`.
   * Keep the two in step.
   */
  private static readonly PRMS_IN_FLIGHT_LIVE_WINDOW_MS = 90_000;
  /** Allowed gap between the DB host's clock (`created_at`) and the browser's (trigger time). */
  private static readonly PRMS_CLOCK_TOLERANCE_MS = 120_000;
  private prmsRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private prmsRefreshRun = 0;

  private readonly prmsAutoSyncRefreshEffect = effect(() => {
    const triggeredAt = this.bilateralService.prmsAutoSyncTriggered();
    untracked(() => this.restartPrmsRefresh(triggeredAt));
  });

  private readonly prmsRefreshCleanup = inject(DestroyRef).onDestroy(() => {
    this.stopPrmsRefresh();
    this.clearPrmsLiveExpiryTimer();
  });

  private clearPrmsRefreshTimer(): void {
    if (this.prmsRefreshTimer !== null) {
      clearInterval(this.prmsRefreshTimer);
      this.prmsRefreshTimer = null;
    }
  }

  private stopPrmsRefresh(): void {
    this.prmsRefreshRun++;
    this.clearPrmsRefreshTimer();
    this.prmsRefreshActive.set(false);
  }

  private restartPrmsRefresh(triggeredAt: number | null): void {
    this.stopPrmsRefresh();
    if (triggeredAt === null) return;
    this.prmsRefreshActive.set(true);
    const run = this.prmsRefreshRun;
    // The poll refreshes the sidebar's shared signals, which belong to the
    // result on screen. If the user moves to another result the refresh ends:
    // continuing on the old id would write that result's data over the new one.
    const resultId = this.cache.getCurrentNumericResultId();
    let tries = 0;
    this.prmsRefreshTimer = setInterval(() => {
      if (this.cache.getCurrentNumericResultId() !== resultId) {
        this.stopPrmsRefresh();
        return;
      }
      // The cap belongs to the clock, not to the responses: a slow or hung
      // request must not keep the window open. The 8th tick is the last one
      // started; its in-flight reads still land (the run token is untouched).
      tries++;
      const lastTick = tries >= ResultSidebarComponent.PRMS_REFRESH_MAX_TRIES;
      if (lastTick) this.clearPrmsRefreshTimer();
      const closeWindow = () => {
        if (run === this.prmsRefreshRun) this.stopPrmsRefresh();
      };
      // A hung last read must not keep the button disabled for good: the window
      // closes one interval after the last tick even if that read never lands.
      if (lastTick) setTimeout(closeWindow, ResultSidebarComponent.PRMS_REFRESH_INTERVAL_MS);
      void this.refreshPrmsAfterAutoSync(triggeredAt, run, resultId).then(settled => {
        if (settled || lastTick) closeWindow();
      });
    }, ResultSidebarComponent.PRMS_REFRESH_INTERVAL_MS);
  }

  /** One refresh tick; resolves true when the push has settled (see prmsPushHasSettled). */
  private async refreshPrmsAfterAutoSync(triggeredAt: number, run: number, numericId: number): Promise<boolean> {
    const resultCode = this.route.snapshot.paramMap.get('id') ?? String(numericId);
    await Promise.all([
      this.fetchPrmsPushStatus(numericId, true),
      this.fetchPrmsSyncHistory(numericId, true),
      this.bilateralService.getAlignment(resultCode)
    ]).catch(() => undefined);
    if (run !== this.prmsRefreshRun) return false;
    return this.prmsPushHasSettled(triggeredAt);
  }

  /**
   * The refresh can end early for two reasons, both read from the server:
   *  - PRMS accepted the push: `push_status` is `pending_review` or `approved`
   *    AND the history already has an event. Waiting for the event closes the
   *    server's settle-before-history gap, where the attempt is ACCEPTED but
   *    the history row is not written yet and the card would not render.
   *  - The attempt failed or was refused: it is settled with an outcome other
   *    than ACCEPTED and is not older than the trigger by more than the clock
   *    tolerance. `created_at` is stamped by the DB host and the trigger by the
   *    browser, so the comparison is only a loose guard against an old attempt.
   */
  private prmsPushHasSettled(triggeredAt: number): boolean {
    const status = this.prmsPushStatus()?.status;
    const heldByPrms = status === 'pending_review' || status === 'approved';
    if (heldByPrms && (this.prmsHistory()?.events.length ?? 0) > 0) return true;
    const attempt = this.prmsLastAttempt();
    if (attempt === null || attempt.outcome === 'IN_FLIGHT' || attempt.outcome === 'ACCEPTED') return false;
    return Date.parse(String(attempt.created_at)) >= triggeredAt - ResultSidebarComponent.PRMS_CLOCK_TOLERANCE_MS;
  }

  async onPrmsSync(): Promise<void> {
    if (
      !this.canSyncPrms() ||
      this.prmsSyncInFlight() ||
      this.prmsAlreadySynced() ||
      this.prmsPushStatusLoading() ||
      this.prmsHeldByPrms() ||
      this.prmsSendingToPrms()
    ) {
      return;
    }
    this.prmsSyncInFlight.set(true);
    try {
      const response = await this.api.POST_PrmsSync(this.cache.getCurrentNumericResultId());
      if (response.successfulRequest) {
        await this.metadata.update(this.cache.getCurrentNumericResultId());
        const resultCode = this.route.snapshot.paramMap.get('id') ?? String(this.cache.getCurrentNumericResultId());
        await this.bilateralService.getAlignment(resultCode);
        await this.fetchPrmsSyncHistory(this.cache.getCurrentNumericResultId());
        await this.fetchPrmsPushStatus(this.cache.getCurrentNumericResultId());
        // A successful push is a terminal, irreversible event -- the result becomes
        // read-only in STAR -- so it gets a blocking modal rather than a toast that
        // scrolls away unseen. Reuses the SAME `showGlobalAlert` the reporting-year
        // change uses in General Information; no new modal component.
        //   severity 'success'   -> green `pi pi-check-circle` + green title (#509C55)
        //   generalButton        -> the full-width blue Continue button
        //   hasNoCancelButton    -> single button, per the approved design
        // `.summary` is uppercased by CSS, so the copy is written in sentence case.
        // `detail` renders through [innerHTML], which is why the line break is a <br>.
        this.actions.showGlobalAlert({
          severity: 'success',
          summary: 'Successfully synchronized with PRMS',
          detail: 'This result was successfully synchronized.<br>You can now access it in PRMS.',
          hasNoCancelButton: true,
          generalButton: true,
          confirmCallback: { label: 'Continue' }
        });
      } else {
        // Same modal shape as the success path, so a failure is as impossible to
        // miss as a success. `severity: 'error'` gives the red `pi pi-times-circle`.
        //
        // The TECHNICAL reason is deliberately NOT shown: the strings that reach
        // here are developer-facing -- "Missing mandatory field 'actors'", or a raw
        // PRMS JSON-Schema path like
        // "/innovation_use/current_innovation_use_numbers must have required
        // property 'innov_use_to_be_determined'". Nothing is lost by hiding it: the
        // server persists it verbatim in `result_prms_sync_log.failure_reason`, and
        // it is logged to the console below for whoever is debugging.
        //
        // "was not synchronized" is a claim about STAR, which is safe to make: any
        // non-ACCEPTED outcome leaves `is_synced_to_prms` false. It deliberately
        // does NOT say PRMS received nothing -- on a timeout that is unknowable.
        console.error('PRMS sync failed:', this.prmsSyncFailureMessage(response));

        // PRMS's own validation messages, when it sent any, are shown verbatim --
        // they name the field and say what to do about it. Everything else keeps
        // the generic copy, because those failures are developer-facing.
        // A held-year 409 is the exception: the server's description is the
        // reason, and only `gate_entry_id` selects it (DD-7).
        const gateRefusal = this.isPrmsResubmittableGate(response);
        const rejections = gateRefusal ? [] : this.prmsRejectionMessages(response);
        // A real <ul>, not bullet characters joined by <br>. `.alert` is
        // text-align: center, so hand-made bullets centre line by line and never
        // line up. The alignment lives in a CSS class rather than an inline
        // style because Angular's [innerHTML] sanitizer strips `style` but keeps
        // `class`.
        const detail = gateRefusal
          ? this.escapeHtml(this.prmsGateDescription(response))
          : rejections.length
            ? 'This result was not synchronized. PRMS reported:' +
              `<ul class="alert-detail-list">${rejections.map(message => `<li>${this.escapeHtml(message)}</li>`).join('')}</ul>`
            : 'This result was not synchronized.<br>Please try again. If the problem continues, contact support.';

        this.actions.showGlobalAlert({
          severity: 'error',
          summary: 'Could not synchronize with PRMS',
          detail,
          hasNoCancelButton: true,
          generalButton: true,
          confirmCallback: { label: 'Continue' }
        });
        if (gateRefusal) {
          await this.fetchPrmsPushStatus(this.cache.getCurrentNumericResultId());
        }
      }
    } finally {
      this.prmsSyncInFlight.set(false);
    }
  }

  /**
   * ToPromise stores the HTTP error body on `errorDetail` (the same object
   * `failure_reason` is read from). The wire field is still `data.gate_entry_id`.
   * The description is never consulted here.
   */
  private isPrmsResubmittableGate(response: unknown): boolean {
    const body = response as {
      data?: { gate_entry_id?: unknown } | null;
      errorDetail?: { data?: { gate_entry_id?: unknown } | null } | null;
    };
    const entryId = body?.errorDetail?.data?.gate_entry_id ?? body?.data?.gate_entry_id;
    return entryId === 'prms_resubmittable';
  }

  private prmsGateDescription(response: unknown): string {
    const description = (response as { errorDetail?: { description?: unknown } | null })?.errorDetail?.description;
    return typeof description === 'string' ? description : '';
  }

  private prmsSyncFailureMessage(response: { description?: string; errorDetail?: { errors?: string; description?: string } | null }): string {
    return (
      response.errorDetail?.errors ||
      response.errorDetail?.description ||
      response.description ||
      'Unable to send the result to PRMS, please try again.'
    );
  }

  /**
   * The validation messages PRMS itself returned, if any.
   *
   * These are written FOR the reporter -- "Links to file storage platforms
   * (Google Drive, Dropbox...) are not accepted as evidence. Provide a publicly
   * accessible link (CGSpace, DOI or a public site) instead." -- so unlike STAR's
   * internal build errors they belong on screen.
   *
   * They arrive buried in `failure_reason`, which the server stores as
   * `HTTP <code>: <text> - <json>`; the JSON carries `response.message`, a string
   * OR an array of strings. Parsing never throws: anything unexpected returns []
   * and the modal falls back to the generic copy.
   */
  private prmsRejectionMessages(response: unknown): string[] {
    // Read structurally rather than by type: the server's envelope carries `data`
    // on an error body, but the shared `ErrorResponse` interface does not declare
    // it. Widening that shared type for one consumer would reach every caller in
    // the app, so the narrowing stays here.
    const raw = (
      response as {
        errorDetail?: { data?: { failure_reason?: unknown } | null } | null;
      }
    )?.errorDetail?.data?.failure_reason;
    if (typeof raw !== 'string' || raw.trim() === '') return [];

    const start = raw.indexOf('{');
    if (start === -1) return [];

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.slice(start));
    } catch {
      return [];
    }

    return this.collectPrmsMessages(parsed);
  }

  /**
   * PRMS does not normalise its error bodies, so two shapes have been seen in
   * production and both are handled:
   *
   *   1. Bad Request -- `{ response: { message: string | string[] } }`
   *   2. validation_failed -- `{ rejected: [ { detailedErrors: [ { message } ] } ] }`
   *      (the rejected entry may arrive on its own, because the server stores
   *      `JSON.stringify(chosen)` when it cannot find a plain string reason)
   *
   * Both are searched; whichever yields messages wins, and duplicates are
   * dropped so a body carrying the same text twice does not repeat it on screen.
   */
  private collectPrmsMessages(parsed: unknown): string[] {
    const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : value == null ? [] : [value]);

    const root = parsed as {
      response?: { message?: unknown };
      detailedErrors?: unknown;
      rejected?: unknown;
    };

    const fromDetailed = (entry: unknown): unknown[] =>
      asList((entry as { detailedErrors?: unknown })?.detailedErrors).map(detail => (detail as { message?: unknown })?.message);

    const candidates = [...asList(root?.response?.message), ...fromDetailed(root), ...asList(root?.rejected).flatMap(fromDetailed)];

    const seen = new Set<string>();
    return candidates
      .map(entry => (entry == null ? '' : String(entry).trim()))
      .filter(entry => {
        if (entry.length === 0 || seen.has(entry)) return false;
        seen.add(entry);
        return true;
      });
  }

  /** Escapes before the modal renders it: `detail` goes through [innerHTML], and
   * these strings come from an external system. */
  private escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  showOicrStatusDropdown = computed(() => {
    const meta = this.cache.currentMetadata();
    return this.roles.isAdmin() && meta.indicator_id === 5 && meta.status_id !== this.publishedOicrStatusId && !this.cache.isExternalResult();
  });

  getResultChildQueryParams(): Record<string, string> {
    const m = this.route.snapshot.queryParamMap;
    const o: Record<string, string> = {};
    const v = m.get('version');
    const f = m.get('from');
    if (v) o['version'] = v;
    if (isKnownResultEntrySource(f)) {
      o[RESULT_ENTRY_SOURCE_QUERY] = f;
    }
    return o;
  }

  allOptions: WritableSignal<SidebarOption[]> = signal([
    {
      label: 'General information',
      path: 'general-information',
      greenCheckKey: 'general_information'
    },
    {
      label: 'Alliance alignment',
      path: 'alliance-alignment',
      greenCheckKey: 'alignment'
    },
    // @akili-spec docs/specs/innovation-use/details-page (T-10 — reachability wiring)
    {
      label: 'Innovation use details',
      path: 'innovation-use-details',
      indicator_id: 6,
      greenCheckKey: 'innovation_use'
    },
    {
      label: 'OICR Details',
      path: 'oicr-details',
      indicator_id: 5,
      greenCheckKey: 'oicr'
    },
    {
      label: 'Innovation details',
      path: 'innovation-details',
      indicator_id: 2,
      greenCheckKey: 'innovation_dev'
    },
    {
      label: 'CapSharing details',
      path: 'capacity-sharing',
      indicator_id: 1,
      greenCheckKey: 'cap_sharing'
    },
    {
      label: 'Policy Change details',
      path: 'policy-change',
      indicator_id: 4,
      greenCheckKey: 'policy_change'
    },
    {
      label: 'Results partners',
      path: 'partners',
      greenCheckKey: 'partners'
    },
    {
      label: 'Geographic scope',
      path: 'geographic-scope',
      underConstruction: false,
      hide: false,
      greenCheckKey: 'geo_location'
    },
    {
      label: 'Links to result',
      path: 'links-to-result',
      indicator_id: 5,
      greenCheckKey: 'link_result'
    },
    {
      label: 'Evidence',
      path: 'evidence',
      greenCheckKey: 'evidences'
    },
    {
      label: 'IP rights',
      path: 'ip-rights',
      indicator_id: 1,
      greenCheckKey: 'ip_rights'
    },
    {
      label: 'IP rights',
      path: 'ip-rights',
      indicator_id: 2,
      greenCheckKey: 'ip_rights'
    },
    // @akili-spec docs/specs/innovation-use/details-page (T-10 — reachability wiring)
    {
      label: 'IP rights',
      path: 'ip-rights',
      indicator_id: 6,
      greenCheckKey: 'ip_rights'
    },
    {
      label: 'CGIAR Portfolio Contribution',
      path: 'pool-funding-alignment',
      greenCheckKey: 'pool_funding_alignment',
      optional: true
    }
  ]);

  submissionAlertData = computed(
    (): SubmissionAlertData => ({
      severity: 'success',
      placeholder: 'Add any additional comments here',
      summary: 'CONFIRM SUBMISSION',
      detail: `The result <span class="font-medium">"${this.cache.currentMetadata().result_title}"</span> is about to be <span class="font-medium">submitted</span>. Once confirmed, no further changes can be made. If you have any comments, feel free to add them below.`
    })
  );

  unsavedChangesAlertData = computed(
    (): SubmissionAlertData => ({
      severity: 'warning',
      placeholder: 'Please share your feedback about the unsubmission',
      summary: 'CONFIRM UNSUBMISSION',
      detail: `You are about to <span class="font-medium">unsubmit</span> the result <span class="font-medium">"${this.cache.currentMetadata().result_title}"</span>. To continue, please provide a brief reason for the unsubmission.`
    })
  );

  getCompletedCount(): number {
    return this.allOptionsWithGreenChecks().filter(option => !option.hide && this.countsTowardSectionCompletion(option) && option.greenCheck).length;
  }

  getTotalCount(): number {
    return this.allOptionsWithGreenChecks().filter(option => !option.hide && this.countsTowardSectionCompletion(option)).length;
  }

  submmitConfirm() {
    if (this.cache.isExternalResult()) return;
    const { severity, placeholder, summary, detail } = this.submissionService.currentResultIsSubmitted()
      ? this.unsavedChangesAlertData()
      : this.submissionAlertData();

    this.actions.showGlobalAlert({
      severity,
      summary,
      detail,
      placeholder,
      commentLabel: this.submissionService.currentResultIsSubmitted() ? 'Feedback about the unsubmission' : 'Comment',
      commentRequired: this.submissionService.currentResultIsSubmitted(),
      confirmCallback: {
        label: 'Confirm',
        event: (data?: { comment?: string; selected?: string }) => {
          (async () => {
            const wasSubmitted = this.submissionService.currentResultIsSubmitted();
            const response = await this.api.PATCH_SubmitResult({
              resultCode: this.cache.getCurrentNumericResultId(),
              comment: data?.comment ?? '',
              status: wasSubmitted ? 4 : 2
            });
            this.metadata.update(this.cache.getCurrentNumericResultId());
            this.submissionService.refreshSubmissionHistory.update(v => v + 1);
            if (!response.successfulRequest) {
              this.actions.showToast({ severity: 'error', summary: 'Error', detail: response.errorDetail.errors });
            } else {
              // H50 — unsubmitting confirms itself with the same alert Submit uses.
              this.actions.showGlobalAlert({
                severity: 'success',
                hasNoButton: true,
                summary: wasSubmitted ? 'RESULT UNSUBMITTED' : 'RESULT SUBMITTED',
                detail: wasSubmitted ? 'The result was unsubmitted successfully.' : 'The result was submitted successfully.'
              });
            }
          })();
        }
      }
    });
  }

  async approveResult() {
    if (this.cache.isExternalResult()) return;
    const response = await this.api.PATCH_SubmitResult({
      resultCode: this.cache.getCurrentNumericResultId(),
      status: 6
    });
    if (response.successfulRequest) {
      await this.metadata.update(this.cache.getCurrentNumericResultId());
      this.submissionService.refreshSubmissionHistory.update(v => v + 1);
      const prmsSyncTriggered = (response.data as PatchSubmitResult | undefined)?.prms_sync_triggered === true;
      // Set before navigating: the signal lives on the root service and survives a sidebar re-render.
      if (prmsSyncTriggered) this.bilateralService.markPrmsAutoSyncTriggered();
      this.actions.showToast({
        severity: 'success',
        summary: prmsSyncTriggered ? 'RESULT APPROVED' : 'Result approved',
        detail: prmsSyncTriggered
          ? 'The result was approved successfully and its information was sent to CGIAR.'
          : 'The result has been approved successfully.'
      });
      await this.postApprovalNavigation.run(true);
    } else {
      this.actions.showToast({
        severity: 'error',
        summary: 'Error',
        detail: response.errorDetail?.errors || 'Unable to approve result, please try again.'
      });
    }
  }

  navigateTo(option: SidebarOption, event: Event) {
    if (option.disabled) {
      event.preventDefault();
      return;
    }

    const id = this.route.snapshot.paramMap.get('id');
    const m = this.route.snapshot.queryParamMap;
    const version = m.get('version');
    const from = m.get('from');
    const commands = ['/result', id, option.path];

    const queryParams: Record<string, string> = {};
    if (version) {
      queryParams['version'] = version;
    }
    if (isKnownResultEntrySource(from)) {
      queryParams[RESULT_ENTRY_SOURCE_QUERY] = from;
    }

    this.router.navigate(commands, {
      queryParams,
      replaceUrl: false
    });
  }

  getRouterLink(option: SidebarOption): string[] | null {
    if (option.disabled) return null;

    const id = this.route.snapshot.paramMap.get('id');
    return ['/result', id!, option.path];
  }

  async onStatusChange(newStatusId: number): Promise<void> {
    if (this.cache.isExternalResult()) return;
    const specialAlert = this.getSpecialStatusAlert(newStatusId);
    if (specialAlert) {
      this.actions.showGlobalAlert({
        severity: specialAlert.severity,
        summary: specialAlert.summary,
        detail: specialAlert.detail,
        placeholder: specialAlert.placeholder,
        icon: specialAlert.icon,
        iconClass: specialAlert.iconClass,
        color: specialAlert.color,
        commentLabel: 'Justification',
        commentAsTextArea: true,
        commentRequired: true,
        confirmCallback: {
          label: 'Confirm',
          event: (data?: { comment?: string }) => {
            void this.updateResultStatus(newStatusId, data?.comment ?? '');
          }
        },
        cancelCallback: {
          label: 'Cancel'
        }
      });
      return;
    }

    await this.updateResultStatus(newStatusId, '');
  }

  private getSpecialStatusAlert(statusId: number): GlobalAlert | null {
    const resultTitle = this.cache.currentMetadata().result_title ?? '';

    if (statusId === 11) {
      return {
        severity: 'warning',
        summary: 'POSTPONE THIS OICR?',
        detail: `You are about to <span class="font-medium">postpone</span> the result "<span class="font-medium">${resultTitle}</span>". To continue, please provide a brief reason.`,
        placeholder: 'TProvide the justification to reject this OICR.',
        icon: 'pi pi-minus-circle',
        iconClass: 'text-[#E69F00]',
        color: '#E69F00',
        commentAsTextArea: true
      };
    }

    if (statusId === 15) {
      return {
        severity: 'error',
        summary: 'DO NOT ACCEPT this OICR?',
        detail: `You are about to <span class="font-medium">not accept</span> the result "<span class="font-medium">${resultTitle}</span>". To continue, please provide a brief reason.`,
        placeholder: 'Provide the justification to reject this OICR',
        icon: 'pi pi-times-circle',
        iconClass: 'text-[#CF0808]',
        color: '#CF0808',
        commentAsTextArea: true
      };
    }

    return null;
  }

  private async updateResultStatus(status: number, comment: string): Promise<void> {
    try {
      const response = await this.api.PATCH_SubmitResult({
        resultCode: this.cache.getCurrentNumericResultId(),
        comment,
        status
      });

      if (response.successfulRequest) {
        await this.handleSuccessfulStatusUpdate(status);
      } else {
        this.actions.showToast({
          severity: 'error',
          summary: 'Error',
          detail: response.errorDetail?.errors || 'Unable to update status, please try again'
        });
      }
    } catch (error) {
      console.error('Error updating status:', error);
      this.actions.showToast({
        severity: 'error',
        summary: 'Error',
        detail: 'Unable to update status, please try again'
      });
    }
  }

  private async handleSuccessfulStatusUpdate(status: number): Promise<void> {
    await this.metadata.update(this.cache.getCurrentNumericResultId());

    const { indicator_id, status_id, result_contract_id, result_title, result_official_code } = this.cache.currentMetadata() || {};

    if (this.currentResultService.validateOpenResult(indicator_id ?? 0, status_id ?? 0)) {
      const isDraft = (status_id ?? 0) === 10 || (status_id ?? 0) === 12 || (status_id ?? 0) === 13;
      if (!isDraft || (isDraft && !this.roles.isAdmin())) {
        if (result_contract_id) {
          await this.openOicrEditModalAfterProjectOrResultsCenterNavigation(
            String(result_contract_id),
            result_title,
            indicator_id ?? 0,
            status_id ?? 0,
            result_official_code ?? 0
          );
          return;
        }
      }
    }

    this.actions.showToast({
      severity: 'success',
      summary: 'Status updated',
      detail: 'The status has been updated successfully'
    });

    if (status === 11 || status === 15 || status === 7) {
      await this.handlePostponeOrRejectRedirect();
    }
  }

  private async handlePostponeOrRejectRedirect(): Promise<void> {
    const { indicator_id, status_id, result_contract_id, result_title, result_official_code } = this.cache.currentMetadata() || {};

    if (!this.currentResultService.validateOpenResult(indicator_id ?? 0, status_id ?? 0)) {
      return;
    }

    const isDraft = (status_id ?? 0) === 4 || (status_id ?? 0) === 14 || (status_id ?? 0) === 12 || (status_id ?? 0) === 13;

    if (isDraft || !result_contract_id) {
      return;
    }

    await this.openOicrEditModalAfterProjectOrResultsCenterNavigation(
      String(result_contract_id),
      result_title,
      indicator_id ?? 0,
      status_id ?? 0,
      result_official_code ?? 0
    );
  }

  private async openOicrEditModalAfterProjectOrResultsCenterNavigation(
    resultContractId: string,
    resultTitle: string | undefined | null,
    indicatorId: number,
    statusId: number,
    resultOfficialCode: number
  ): Promise<void> {
    const fromResultsCenter = isResultsCenterEntryFromUrl(this.router.url);
    const fromHome = isHomeEntryFromUrl(this.router.url);
    if (fromResultsCenter) {
      await this.router.navigate(['/results-center']);
    } else if (fromHome) {
      await this.router.navigate(['/home']);
    } else {
      await this.router.navigate(['/project-detail', resultContractId]);
      if (!this.router.url.includes('/project-detail/')) {
        this.cache.projectResultsSearchValue.set(resultTitle ?? '');
      }
    }
    let creationContext: 'results-center' | 'project' | undefined;
    if (fromResultsCenter) {
      creationContext = 'results-center';
    } else if (!fromHome) {
      creationContext = 'project';
    }
    await this.currentResultService.openEditRequestdOicrsModal(indicatorId, statusId, resultOfficialCode, creationContext);
  }
}
