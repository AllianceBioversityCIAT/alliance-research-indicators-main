# Design — Results / PRMS Auto-Sync on Approval and Save

- **Spec path:** `changes/prms-auto-sync` · **Depth:** Standard · **Approval Mode:** gated
- **Implements:** `requirements.md` R-PAS-001…007, NFR-PAS-001…005
- **Verified at:** `32ea89236` (ledger re-run by both judges, round-1 re-judgment)
- **Last updated:** 2026-12-03

---

## 1. Executive Summary

One new server service, **`PrmsAutoSyncTrigger`**, decides whether to push and starts the push. It resolves the version itself, runs the **same gate** the manual sync uses as a silent pre-flight (so a skip writes no log row), checks `has_contribution`, then calls the existing `ResultPrmsSyncService.sync(versionId, { actingUserId })` **without awaiting it**. Two call sites use it: the workflow `changeStatus` (after its transaction commits, when the target is Approved) and **`BilateralController.updateAlignment`** (after `BilateralService` returns, when the saved row is a version; JD F-1). A new gate entry, **`must_be_version`**, refuses a STAR live row on every path except the TIP sync. The manual endpoint narrows to admins, and its button is disabled off the version. Both responses gain `prms_sync_triggered`. The client uses that flag for copy and a bounded status refresh. After a sidebar Approve, the client lands the user on the version.

*Revised after Judgment Day round 1 (`judgment.md` F-1…F-17).*

## 2. Goals & Non-goals

| Goals | Non-goals |
|---|---|
| Push only from the version, enforced server-side (R-PAS-001) | No change to builders, homologations, Normalizer, webhook |
| Auto-push at approval and at section save (R-PAS-002, 003) | No retry cron or queue |
| Push never affects the triggering action (R-PAS-004) | No change to `SP_versioning` / `SP_delete_result_version` |
| Admin-only manual Sync (R-PAS-005) | No unlock of a synced version (rejected = Update + re-approve) |
| Copy + status refresh (R-PAS-006, 007) | No change to the TIP push |
| | **Server-only approval paths are NOT auto-pushed** (P-16): legacy `PATCH results/green-checks/change/status` and bulk `ResultsService.customStatus`. No STAR client screen uses them; an admin retries with Sync |

Cross-check against every `AND IT MUST` / `BUT it must NOT` clause: done in §5 (each rule names its clause).

## 3. Architecture

```mermaid
sequenceDiagram
  participant C as STAR client
  participant W as ResultStatusWorkflowService.changeStatus
  participant B as BilateralService.updateAlignment
  participant T as PrmsAutoSyncTrigger
  participant S as ResultPrmsSyncService.sync
  C->>W: POST change-status/:code/to-status/6
  W->>W: transaction (history, status, createSnapshot)
  W->>T: triggerAfterCommit(code, year)   [after commit]
  T->>T: resolve version, gate pre-flight, has_contribution
  T-->>S: sync(versionId)  (not awaited, .catch → LoggerUtil)
  T->>W: triggered: boolean
  W->>C: data { prms_sync_triggered }
  C->>B: PATCH pool-funding-alignment (?reportYear → version)
  Note over B: BilateralController (request-scoped) → BilateralService.updateAlignment (unchanged, commits; no new request-scoped edge — P-18 amended)
  B->>T: triggerAfterCommit(code, year, savedRowIsVersion, actingUserId)
  B->>C: alignment + prms_sync_triggered (PATCH only)
```

### 3.1 Composition

| Piece | Where | New/Changed |
|---|---|---|
| `PrmsAutoSyncTrigger` | `server/.../entities/result-prms-sync/prms-auto-sync.trigger.ts` (+ spec) | New, provided + exported by `ResultPrmsSyncModule` |
| `must_be_version` gate entry + `is_snapshot` fact | `eligibility/sync-gate.ts`, `repositories/result-prms-sync-log.repository.ts` → `loadGateSnapshot` | Changed |
| Admin-only `sync()` roles | `result-prms-sync.controller.ts` | Changed |
| `actingUserId` sync option | `result-prms-sync.service.ts` → `sync(resultId, options)`: `options.actingUserId ?? this.currentUser.user_id` | Changed (additive) |
| Approval hook + response data | `result-status-workflow/result-status-workflow.service.ts` → `changeStatus` (already request-scoped via `CurrentUserUtil`); module imports `ResultPrmsSyncModule` | Changed |
| Save hook + response field | **`bilateral/bilateral.controller.ts` → `updateAlignment`** (request-scoped); `BilateralService` gains no new request-scoped dependency and stays untouched (JD F-1, P-18); `bilateral.module.ts` imports `ResultPrmsSyncModule`; Swagger: optional `prms_sync_triggered` on the PATCH response only | Changed |
| Client flag types | `client/.../shared/services/api.service.ts` (`PATCH_SubmitResult`, alignment PATCH) + interfaces | Changed |
| Approval copy | `submit-result-content.component.ts` → `showReviewConfirmation`; `result-sidebar.component.ts` → `approveResult` | Changed |
| Land on the version after sidebar Approve | `result-sidebar.component.ts` → `approveResult`: the modal's whole post-approval sequence. First the cache resets (`lastResultId`, `lastVersionParam`, `liveVersionData`, `versionsList`; `submit-result-content.component.ts:369-379`), then the versions fetch and navigate (`:383-390`). Extract it into one shared helper, so the two surfaces cannot drift (JD N-2) | Changed |
| Save copy | `pool-funding-alignment.component.ts` save success toast | Changed |
| Button visibility + version rule | `result-sidebar.component.html` Sync button wrapped by `RolesService.isAdmin()`; `canSyncPrms` also requires a `?version` in the URL | Changed |
| Status refresh | a signal `prmsAutoSyncTriggered` on `BilateralService` (client), read by `result-sidebar` | New signal |

### 3.2 Reuse

- The whole engine (`sync()`, claim/settle, history, pending-review lock) is reused untouched apart from the new gate entry.
- `loadGateSnapshot` + `evaluateSyncGate` are reused as the trigger's pre-flight, so the auto path and the manual path can never disagree on eligibility.
- `RolesService.isAdmin()` (System Admin or Center Admin) on the client; `ResultOwnerGuard` already lets both admin roles through.

## 4. Data Model

No migration. `loadGateSnapshot` additionally selects `r.is_snapshot`. The trigger reads `result_pool_funding_alignment.has_contribution` (active row) for the version.

## 5. Workflows & Business Rules

### 5.1 `PrmsAutoSyncTrigger.triggerAfterCommit({ resultOfficialCode, year, actingUserId, savedRowIsVersion? })` → `Promise<boolean>`

Resolves to `true` only when a push was started. It never throws (wrapped: any error → log + `false`). `actingUserId` is captured by the caller from the request **before** the response ends, and is passed into `sync()` so the background call never reads a request-scoped provider (JD F-4, P-15).

| Step | Rule | Clause it owns |
|---|---|---|
| 1 | If `savedRowIsVersion === false` → skip, `false` | R-PAS-003 "Save on a live row" |
| 2 | Resolve the version: `results` where official code + `report_year_id = year` + `is_snapshot = TRUE` + `is_active = TRUE` + `(platform_code = 'STAR' OR platform_code IS NULL)` (NULL is STAR, JD F-12). None → skip, `false` | R-PAS-001 AND IT MUST NOT use request row; BUT no version → no push |
| 3 | `loadGateSnapshot(versionId)` → `evaluateSyncGate`. Not allowed → skip with the entry id, `false`. **No log row** (the pre-flight never calls `insertRefusedByStar`) | R-PAS-002/003 incomplete + not eligible scenarios ("no sync log row is written") |
| 4 | `has_contribution` of the version's active alignment must be TRUE, else skip, `false` | Glossary *Section complete* |
| 5 | Start `sync(versionId, { actingUserId })` **without await**, attach `.catch` → `LoggerUtil` error with official code + year | R-PAS-004 BUT no unhandled rejection; NFR-PAS-002 |
| 6 | Log the start / each skip reason at info with official code + year | NFR-PAS-003 |
| 7 | Return `true` | trigger flag |

The engine re-runs the full gate inside `sync()`. A race between pre-flight and push (e.g. approve then an immediate save) ends in the existing claim collision (409 inside the background call, logged). **Accepted (JD F-16):** the second action's flag reads `true` ("sent") although only the first call sent. The result *was* sent, so the copy stays truthful, and the card shows the real outcome.

### 5.2 Approval hook

`changeStatus` keeps its transaction as is. **After** `dataSource.transaction(...)` resolves and only when `toStatusId === APPROVED`, it awaits `triggerAfterCommit({ code: result.result_official_code, year: result.report_year_id, actingUserId: this.currentUserUtil.user_id })`. The user id is read before the await, while the request is live. The await covers only the pre-flight (a few reads). The PRMS call is never awaited. `data` becomes `{ prms_sync_triggered }` for **every** transition, `false` for any target other than Approved (JD F-15). It was `undefined` before. Both client approval transitions (PI/delegate review approval and PI direct approval 4→6) go through this method (P-1), so one hook covers R-PAS-002 "AND IT MUST start only after commit" for both.

### 5.3 Save hook (controller, not service — JD F-1)

`BilateralService.updateAlignment` is **not modified** (no new request-scoped edge, P-18 as amended 2026-12-03). `BilateralController.updateAlignment` awaits the service as today. It then awaits `triggerAfterCommit({ code, year, savedRowIsVersion, actingUserId: request.user.sec_user_id })`, taking `code`, `year` (`report_year_id`) and `savedRowIsVersion` (`is_snapshot`) from the row `ResultsUtil` resolved for this request (both columns are in its `resultSelect`, `results.util.ts:11-19`; P-19) and sets `prms_sync_triggered` on the response `data` **in the controller only**. `buildAlignment` (shared with GET) is untouched, so GET's response is unchanged (JD F-14, R-BIL-096). The service has already committed when it returns (judge A, "updateAlignment write is committed before buildAlignment"). Status Approved, feature flag, reporting year, eligibility and green are all enforced by step 3's gate. A non-Approved row → gate `approved` → skip.

### 5.4 Gate entry `must_be_version`

- Placed right after `result_exists`, `httpStatus 409`, `persistsRow: false`.
- Description: *"Only the result version can be sent to PRMS. Open the approved version of this result and try again."*
- New optional snapshot fact `is_snapshot?: boolean`. **Absent passes** (JD-12 convention, so existing literals still compile and pass; JD F-9). `loadGateSnapshot` always sets it.
- Fails when `is_snapshot === false` **and not** `isTipSyncPush(snapshot)`. Only the TIP sync push is exempt; the HTTP route on a live TIP row is refused like any other (JD F-11; P-9).

### 5.5 Manual Sync roles

`@Roles(CENTER_ADMIN, SYSTEM_ADMIN)` on `POST prms-sync`. `GET` status/history keep `CONTRIBUTOR` (read-only, needed by the card). `ResultOwnerGuard` stays; it already bypasses both admin roles. The controller spec's shared `mutationRoles` constant splits into a POST set and a GET set (JD F-13).

## 6. API Surface

| Endpoint | Change |
|---|---|
| `POST /api/results/status/workflow/change-status/:code/to-status/:id` | `data` becomes `{ prms_sync_triggered: boolean }` for every transition (was empty), `false` unless the target is Approved and a push started. Swagger `@ApiResponse` added |
| `PATCH /api/v1/results/:code/pool-funding-alignment` | Response `data` gains optional `prms_sync_triggered: boolean`, **PATCH only** (GET unchanged) |
| `POST /api/results/:code/prms-sync` | Roles narrowed to admins (403 otherwise); new 409 `must_be_version` |

## 7. Frontend

| Surface | Behaviour |
|---|---|
| `submit-result-content` → `showReviewConfirmation(6, triggered)` (global alert) | Flag true → summary **RESULT APPROVED**, detail *"The result was approved successfully and its information was sent to CGIAR."*; else current |
| `result-sidebar` → `approveResult` (toast) | Flag true → toast summary **RESULT APPROVED**, detail as above; false/absent → today's `Result approved` / *"The result has been approved successfully."* (JD F-8). Then it runs the shared post-approval helper (cache reset, versions fetch, navigate to `?version=<latest>`), as the modal does (JD F-5, N-2, P-14). It sets `prmsAutoSyncTriggered` **before** navigating, because the signal lives on the root `BilateralService` and survives a sidebar re-render |
| `pool-funding-alignment` save toast | Flag true → *"Your changes were saved and the information was sent to CGIAR."*; else current `Saved` |
| Sidebar Sync button | `@if (rolesService.isAdmin())` around the existing button. `canSyncPrms` additionally requires the `version` query param (version being viewed). Off the version, the tooltip reads *"Open the approved version of this result to sync it to PRMS."* (JD F-3) |
| Status refresh (R-PAS-007) | Any of the three surfaces sets `bilateralService.prmsAutoSyncTriggered` when the flag is true. The sidebar effect refetches **sync status (`GET prms-sync`, last attempt from the sync log)**, history and alignment **every 5 s for up to 40 s (8 tries)**. That covers the 30 s Normalizer ceiling plus margin (P-17, JD F-7). It stops early when the status shows a settled last attempt newer than the trigger time. The history gets a row only on ACCEPTED, so a failed or refused push is visible only through the status (JD N-3) |

Tokens and existing components only. Copy is text-only (no new colours). A11y (NFR-PAS-005): both confirmations reuse the existing global alert and PrimeNG toast, whose live-region announcement is unchanged. No new announcement mechanism; checked at HITL.

## 8. Security & Authorization

Narrowing only. Non-admin `POST prms-sync` → 403 (allowed + denied tests, KZ-017: guard metadata **and** a denied request). The auto path runs server-side under the approving or saving user, and needs no extra role because it is not an HTTP entry.

## 9. Observability

`LoggerUtil` lines: `PRMS auto-sync started|skipped(<entry>)|failed(<reason>)` with official code + year. Engine attempts stay in `result_prms_sync_log`.

## 10. Testing Strategy

- Trigger unit: each skip step (live save, no version, each gate refusal, has_contribution false), NULL platform resolves, start case, `sync` rejecting → no throw + log, `sync` never resolving → trigger still returns (NFR-PAS-002), `actingUserId` reaches `sync` options. Assert `insertRefusedByStar` never called on skip.
- Sync service: `options.actingUserId` wins over `currentUser.user_id` for the claim's `created_by` (JD F-4).
- Workflow: trigger called only after the transaction promise resolves (deferred transaction stub; assert order), not called for other statuses, data `{prms_sync_triggered:false}` for them.
- Bilateral controller: trigger called with `savedRowIsVersion` + user id; PATCH field set; GET response unchanged; trigger failure leaves PATCH response otherwise identical. A real-module DI test confirms no **new** request-scoped dependency enters `BilateralService` (P-18, amended 2026-12-03).
- Gate: live STAR → refused, version → passes, absent → passes, TIP sync live → passes, HTTP live TIP → refused.
- Controller: roles metadata (split POST/GET sets) + denied CONTRIBUTOR request; e2e `prms-sync.e2e-spec.ts` :270 inverted.
- Client: three copy surfaces × flag true/false/absent; sidebar Approve navigates to the version; button hidden for non-admin, disabled off-version for admin; refresh stops at 8 tries or on a new entry (fake timers).
- `npm run build` both packages; `tsc -p tsconfig.spec.json` set comparison on touched client specs.

## 11. Rollout

No migration, no env var. The feature flag `POOL_FUNDING_PRMS_SYNC_BUTTON_ENABLED` (gate `feature_enabled`) also pauses the auto path, because the pre-flight uses the same gate. Rollback = revert. HITL on Dev with PRMS TEST.

## 12. Design Decisions

| ID | Decision | Rejected alternative | Req |
|---|---|---|---|
| DD-1 | Server-side trigger, post-commit, fire-and-forget | Client chains `POST prms-sync` (browser-dependent, blocked by DD-4); RabbitMQ queue (new contract for a human-retry feature) | R-PAS-002/003/004 |
| DD-2 | Pre-flight = same `evaluateSyncGate` on a fresh snapshot, without persisting refusals | Call `sync()` blindly (writes `REFUSED_BY_STAR` rows on every incomplete save) | R-PAS-002/003 "no log row" |
| DD-3 | `must_be_version` as a gate entry, TIP-exempt | Only the trigger resolves the version (manual path would still accept live) | R-PAS-001 |
| DD-4 | Narrow `POST prms-sync` to admins (**reversion** — removes contributor push) | Hide button only (endpoint still open to contributors) | R-PAS-005 |
| DD-5 | `has_contribution` checked in the trigger, not added to the gate | New gate entry (changes manual semantics outside AC-1829) | Glossary |
| DD-6 | Status refresh by bounded polling via a client signal (40 s window) | Socket event (new event contract, CLAUDE.md requires a socket spec) | R-PAS-007 |
| DD-7 | Save hook in `BilateralController`, user id passed explicitly | Hook in `BilateralService` (forces REQUEST scope, breaks v2/results — JD F-1) | R-PAS-003, R-PAS-004 |
| DD-8 | Sidebar Approve lands on the version, like the modal | Leave the user on the live row (a later save silently skips — JD F-5) | R-PAS-003 |

**DD-4 reversion challenge** ("what does removing this break?"):
- `test/prms-sync.e2e-spec.ts:270` *"allowed: a CONTRIBUTOR who is on the result passes the owner guard"* will fail. It must be inverted to a denied case plus an admin allowed case (T-01).
- `result-prms-sync.controller.spec.ts:57` `mutationRoles` lists CONTRIBUTOR. Update it (T-01).
- The client `onPrmsSync` is used only by the sidebar button, which becomes admin-only. The `http-error.interceptor` URL scoping is unaffected (path unchanged).
- No other caller of `POST prms-sync`: the consumer sweep (P-11) found only the sidebar, `api.service` and the interceptor. The TIP sync calls the service, not the endpoint.

## 13. Budget (tripwire)

| Expected tasks | Expected LOC | Expected review rounds |
|---|---|---|
| 9 (8 code + 1 HITL) | ~800 incl. tests (server ~500, client ~300) | 11 |

Revised from 8 / ~700 / 10 after Judgment Day round 1 (sidebar navigation, `actingUserId` option, controller hook).

The estimate matches Standard depth.

## 14. Open Questions

None blocking. OQ-1 is resolved as every 5 s for up to 40 s (JD F-7). The owner can override it at the design gate.

## 15. Premise Ledger

Verified 19 · UNVERIFIED 0 (High 0, Low 0)
Blast-radius triggers: `live-path` (approval and save user actions), `shared-state` (gate list read by manual + TIP + auto; `BilateralService` shared by request and non-request consumers), `consumer` (`POST prms-sync` contract, two response shapes).

*Revised after Judgment Day round 1: P-1 reworded, P-11 re-cited, P-13 closed, P-14…P-19 added.*

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
|---|---|---|---|---|---|---|
| P-1 | Every **client** approval (PI/delegate review approval and PI direct approval) goes through workflow `changeStatus` | live-path | client `api.service.ts:1333` `PATCH_SubmitResult` → `results/status/workflow/change-status/…/to-status/${status}`; approval callers `submit-result-content.component.ts:362,410` (modal, `statusSelected`) and `result-sidebar.component.ts:691` (`approveResult`, status 6); `:665` (submit/unsubmit 2/4) and `:810` (OICR) are not approvals; server `result-status-workflow.controller.ts:102` → `changeStatus` | 32ea89236 | DD-1 hook point moves; T-04 changes (High) | — |
| P-2 | The version is created inside `changeStatus`'s transaction via the `createSnapshot` workflow function, for both approval transitions | live-path | `result-status-workflow.service.ts:286` `dataSource.transaction`; `function-handler.service.ts:155` `createSnapshot(generalData, manager)`; migrations `1768337872380` (`function_name: createSnapshot`) and `1768594523277` (4→6, `createSnapshot` + `isPiValidation`) | 32ea89236 | Post-commit hook would miss the version (High) | — |
| P-3 | The client calls `green-checks/change/status` only with GET (no status change through it) | live-path | `grep -n "change/status" client/research-indicators/src/app/shared/services/api.service.ts` → `:1325` (GET), `:1403` (date patch) | 32ea89236 | Legacy path would need a hook (Low) | — |
| P-4 | The gate does not check `is_snapshot` today | existence | `grep -n is_snapshot server/…/result-prms-sync/eligibility/sync-gate.ts` → 0 hits; `loadGateSnapshot` select list has no `is_snapshot` (`result-prms-sync-log.repository.ts:170-192`) | 32ea89236 | DD-3 unnecessary (Low) | — |
| P-5 | Gate refusals at `approved` and later persist a `REFUSED_BY_STAR` row when going through `sync()` | shared-state | `sync-gate.ts` entries `approved`, `alignment_green`, … `persistsRow: true`; `result-prms-sync.service.ts` `insertRefusedByStar` when `gate.persistsRow` | 32ea89236 | DD-2 unnecessary (Low) | — |
| P-6 | The gate does not check `has_contribution`; the green check is green for an answered "No" | existence | `grep -n has_contribution …/eligibility/sync-gate.ts …/repositories/result-prms-sync-log.repository.ts` → 0 hits; client checks it in `result-sidebar.component.ts` `canSyncPrms`; `1792300000000-scopePoolFundingValidationToReportingYear.ts:77` (`if temp_has_contribution = false` → `return true`) | 32ea89236 | DD-5 unnecessary (Low) | — |
| P-7 | A PRMS-accepted version keeps `is_synced_to_prms = TRUE` (only writer sets TRUE) and its section save returns 409 | data-env | `git grep "is_synced_to_prms" dev -- 'server/researchindicators/src/**/*.ts'` writers: only `result-prms-sync-log.repository.ts:549 SET is_synced_to_prms = TRUE`; `bilateral.service.ts:831` 409 | 32ea89236 | Rejected flow would differ (owner decision covers it) (Low) | — |
| P-8 | Re-approval re-creates the version with `is_synced_to_prms = 0` | data-env | Latest `SP_versioning` = `1791468452856-UpdateSPVersionDeletePRMSPhase.ts:7` (`CREATE PROCEDURE`); its `INSERT INTO results (…)` column list `:46-66` has no `is_synced_to_prms` (`awk 'NR<1130' … \| grep -c is_synced_to_prms` → 0) → column default 0 (`1779190000002` `DEFAULT 0`) | 32ea89236 | Re-approval would not re-push; rejected flow breaks (High) | — |
| P-9 | TIP sync may push a live row id | shared-state | `tip-integration.service.ts:690` `resultId: versionId`, `:724` `resultId: liveId`, `:780` push candidate `saved.resultId`, `:927` `resultPrmsSyncService.sync(candidate.resultId …)` | 32ea89236 | TIP exemption in DD-3 unnecessary (Low) | — |
| P-10 | `ResultOwnerGuard` lets SYSTEM_ADMIN and CENTER_ADMIN through | other | `result-owner.guard.ts:27-30` | 32ea89236 | Admins would also need ownership (Low) | — |
| P-11 | Consumers of `POST prms-sync` | consumer | ``grep -rln "POST_PrmsSync\|/prms-sync`\|/prms-sync'" client/research-indicators/src server/researchindicators/src server/researchindicators/test`` → 8 files: `http-error.interceptor.ts` (+spec), `result-sidebar.component.ts` (+spec), `api.service.ts` (+spec), `main.routes.ts`, `test/prms-sync.e2e-spec.ts`. (The unanchored pattern `/prms-sync` matches 109 files, mostly GET history/status and PFM readers — JD F-2.) Only POST caller: `result-sidebar.onPrmsSync` → `api.POST_PrmsSync`; only server caller of the service: `tip-integration.service.ts:927` | 32ea89236 | Missed caller breaks with 403 (Low) | — |
| P-12 | `ResultPrmsSyncModule` imports none of the bilateral/workflow modules (no DI cycle) | other | `result-prms-sync.module.ts:23` `imports: [PrmsNormalizerModule, AppConfigModule, ResultUsersModule]` | 32ea89236 | forwardRef needed (Low) | — |
| P-13 | Approval confirmation surfaces are exactly the review modal and the sidebar Approve toast; PI direct approval uses the modal's `showReviewConfirmation` | consumer | `grep -rn "approved successfully" client/research-indicators/src/app` → `submit-result-content.component.ts:454`, `result-sidebar.component.ts:701`; both judges found no third surface | 32ea89236 | A third surface keeps old copy (Low) | — |
| P-14 | After a modal approval the client navigates to the newest version; the sidebar `approveResult` does not | live-path | `submit-result-content.component.ts:383-390` (`GET_Versions` → `navigate … queryParams: { version: versions[0].report_year_id }`); `result-sidebar.component.ts:689-706` (no navigate) | 32ea89236 | DD-8 unnecessary / save trigger silently skips (High) | — |
| P-15 | `ResultPrmsSyncService` reads the user via request-scoped `CurrentUserUtil` (`user_id` at `sync()` entry); the TIP path sets the user explicitly | shared-state | `current-user.util.ts:7` `@Injectable({ scope: Scope.REQUEST })`; `result-prms-sync.service.ts:246` `const userId = this.currentUser.user_id`; `tip-integration.service.ts:926` `setSystemUser` before `sync` at `:927` | 32ea89236 | `actingUserId` option unnecessary (Low) | — |
| P-16 | Two server-only approval paths create versions with no client caller: legacy `PATCH green-checks/change/status` and bulk `customStatus` | live-path | `green-checks.controller.ts:55` → `statusManagement` → `green-checks.service.ts:262` `createSnapshot`; `results.service.ts:1126` → `customStatus` `:1188` → `:1218` `createSnapshot`; client never PATCHes `change/status` (P-3) | 32ea89236 | Non-goal would need hooks (Low) | — |
| P-17 | Normalizer transport ceiling is 30 s; `PENDING_REVIEW` history is written only after an ACCEPTED response | data-env | `result-prms-sync.constants.ts:6` `PRMS_TRANSPORT_CEILING_MS = 30_000`; `result-prms-sync.service.ts` `recordOutboundHistory` only in `if (interpreted.outcome === ACCEPTED)` | 32ea89236 | Refresh window sized wrong (Low) | — |
| P-18 | `BilateralService` must not gain a **new** request-scoped dependency; it has non-request consumers. **Amended 2026-12-03 (T-06, owner-approved):** it is already transitively request-scoped today through 4 indicator handlers (`CapacitySharing…`, `InnovationDevelopment…`, `KnowledgeProduct…`, `PolicyChangeBilateralIndicatorTypeHandler`) whose services inject `CurrentUserUtil`, so the original "must stay singleton" was false at `32ea89236`. The `bilateral.service.ts:147-157` header is stale; follow-up RB-3 | shared-state | `bilateral.service.ts:147-155` ("SINGLETON-SCOPED BY DESIGN… DO NOT inject CurrentUserUtil, ResultsUtil, or any other REQUEST-scoped provider"); `grep -rln BilateralService server/researchindicators/src` (non-spec, outside bilateral/) → `pool-funding-mapping-apply.service.ts`, `prms.opensearch.service.ts`, `tip-integration.service.ts`, `bilateral-project-mapping.service.ts`, `clarisa-science-programs.service.ts`, `prms-toc.service.ts` | 32ea89236 | DD-7 unnecessary (High if ignored) | — |
| P-19 | `ResultsUtil` resolves the version row when the client sends `?version` (interceptor adds `reportYear`), and its select includes `is_snapshot` and `report_year_id` | live-path | `results.util.ts:11-19` (`resultSelect` has `report_year_id`, `is_snapshot`), `:41-50` (`reportYear` → `is_snapshot = true`); client `result.interceptor.ts` `getYearFromUrl` → `reportYear` | 32ea89236 | Save hook cannot tell version from live (High) | — |
