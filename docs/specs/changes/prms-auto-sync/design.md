# Design — Results / PRMS Auto-Sync on Approval and Save

- **Spec path:** `changes/prms-auto-sync` · **Depth:** Standard · **Approval Mode:** gated
- **Implements:** `requirements.md` R-PAS-001…007, NFR-PAS-001…005
- **Verified at:** `b2f541386` (AC-1829 branch after the `dev` merge)
- **Last updated:** 2026-12-03

---

## 1. Executive Summary

One new server service, **`PrmsAutoSyncTrigger`**, decides whether to push and starts the push. It resolves the version itself, runs the **same gate** the manual sync uses as a silent pre-flight (so a skip writes no log row), checks `has_contribution`, then calls the existing `ResultPrmsSyncService.sync(versionId)` **without awaiting it**. Two call sites use it: the workflow `changeStatus` (after its transaction commits, when the target is Approved) and `BilateralService.updateAlignment` (after its write commits, when the saved row is a version). A new gate entry, **`must_be_version`**, refuses a STAR live row on every path. The manual endpoint narrows to admins. Both responses gain `prms_sync_triggered`. The client uses that flag for copy and a short status refresh.

## 2. Goals & Non-goals

| Goals | Non-goals |
|---|---|
| Push only from the version, enforced server-side (R-PAS-001) | No change to builders, homologations, Normalizer, webhook |
| Auto-push at approval and at section save (R-PAS-002, 003) | No retry cron or queue |
| Push never affects the triggering action (R-PAS-004) | No change to `SP_versioning` / `SP_delete_result_version` |
| Admin-only manual Sync (R-PAS-005) | No unlock of a synced version (rejected = Update + re-approve) |
| Copy + status refresh (R-PAS-006, 007) | No change to the TIP push or legacy `green-checks/change/status` |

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
  B->>B: write (commit)
  B->>T: triggerAfterCommit(code, year) only if saved row is_snapshot
  B->>C: alignment + prms_sync_triggered
```

### 3.1 Composition

| Piece | Where | New/Changed |
|---|---|---|
| `PrmsAutoSyncTrigger` | `server/.../entities/result-prms-sync/prms-auto-sync.trigger.ts` (+ spec) | New, provided + exported by `ResultPrmsSyncModule` |
| `must_be_version` gate entry + `is_snapshot` fact | `eligibility/sync-gate.ts`, `repositories/result-prms-sync-log.repository.ts` → `loadGateSnapshot` | Changed |
| Admin-only `sync()` roles | `result-prms-sync.controller.ts` | Changed |
| Approval hook + response data | `result-status-workflow/result-status-workflow.service.ts` → `changeStatus`; module imports `ResultPrmsSyncModule` | Changed |
| Save hook + response field | `bilateral/bilateral.service.ts` → `updateAlignment`; `bilateral.module.ts` imports `ResultPrmsSyncModule`; response DTO gains the field | Changed |
| Client flag types | `client/.../shared/services/api.service.ts` (`PATCH_SubmitResult`, alignment PATCH) + interfaces | Changed |
| Approval copy | `submit-result-content.component.ts` → `showReviewConfirmation`; `result-sidebar.component.ts` → `approveResult` | Changed |
| Save copy | `pool-funding-alignment.component.ts` save success toast | Changed |
| Button visibility | `result-sidebar.component.html` Sync button wrapped by `RolesService.isAdmin()` | Changed |
| Status refresh | a signal `prmsAutoSyncTriggered` on `BilateralService` (client), read by `result-sidebar` | New signal |

### 3.2 Reuse

- The whole engine (`sync()`, claim/settle, history, pending-review lock) is reused untouched apart from the new gate entry.
- `loadGateSnapshot` + `evaluateSyncGate` are reused as the trigger's pre-flight, so the auto path and the manual path can never disagree on eligibility.
- `RolesService.isAdmin()` (System Admin or Center Admin) on the client; `ResultOwnerGuard` already lets both admin roles through.

## 4. Data Model

No migration. `loadGateSnapshot` additionally selects `r.is_snapshot`. The trigger reads `result_pool_funding_alignment.has_contribution` (active row) for the version.

## 5. Workflows & Business Rules

### 5.1 `PrmsAutoSyncTrigger.triggerAfterCommit({ resultOfficialCode, year, savedRowIsVersion? })` → `Promise<boolean>`

Resolves to `true` only when a push was started. It never throws (wrapped: any error → log + `false`).

| Step | Rule | Clause it owns |
|---|---|---|
| 1 | If `savedRowIsVersion === false` → skip, `false` | R-PAS-003 "Save on a live row" |
| 2 | Resolve the version: `results` where official code + `report_year_id = year` + `is_snapshot = TRUE` + `is_active = TRUE` + `platform_code = 'STAR'`. None → skip, `false` | R-PAS-001 AND IT MUST NOT use request row; BUT no version → no push |
| 3 | `loadGateSnapshot(versionId)` → `evaluateSyncGate`. Not allowed → skip with the entry id, `false`. **No log row** (the pre-flight never calls `insertRefusedByStar`) | R-PAS-002/003 incomplete + not eligible scenarios ("no sync log row is written") |
| 4 | `has_contribution` of the version's active alignment must be TRUE, else skip, `false` | Glossary *Section complete* |
| 5 | Start `sync(versionId)` **without await**, attach `.catch` → `LoggerUtil` error with official code + year | R-PAS-004 BUT no unhandled rejection; NFR-PAS-002 |
| 6 | Log the start / each skip reason at info with official code + year | NFR-PAS-003 |
| 7 | Return `true` | trigger flag |

The engine re-runs the full gate inside `sync()`. A race between pre-flight and push (e.g. a double trigger) ends in the existing claim collision (409 inside the background call, logged). It never reaches the user.

### 5.2 Approval hook

`changeStatus` keeps its transaction as is. **After** `dataSource.transaction(...)` resolves and only when `toStatusId === APPROVED` and the result's platform is STAR, it awaits `triggerAfterCommit({ code: result.result_official_code, year: result.report_year_id })`. The await covers only the pre-flight (a few reads). The PRMS call is never awaited. It returns `{ prms_sync_triggered }` as `data`, which was `undefined` before. Both the PI/delegate approval and the PI direct-approval transition use this method, so one hook covers R-PAS-002 "AND IT MUST start only after commit" for both.

### 5.3 Save hook

`updateAlignment` keeps its write path. After the write commits, it awaits `triggerAfterCommit({ code, year: context.report_year_id, savedRowIsVersion: toBoolean(context.is_snapshot) })` and adds `prms_sync_triggered` to the returned alignment. Status Approved, feature flag, reporting year, eligibility and green are all enforced by step 3's gate. A non-Approved row → gate `approved` → skip.

### 5.4 Gate entry `must_be_version`

- Placed right after `result_exists`, `httpStatus 409`, `persistsRow: false`.
- Description: *"Only the result version can be sent to PRMS. Open the approved version of this result and try again."*
- Fails when `is_snapshot` is not TRUE **and** `platform_code` is not TIP **and** not `isTipSyncPush`. TIP is exempt (TIP pushes may use a live id, P-9).

### 5.5 Manual Sync roles

`@Roles(CENTER_ADMIN, SYSTEM_ADMIN)` on `POST prms-sync`. `GET` status/history keep `CONTRIBUTOR` (read-only, needed by the card). `ResultOwnerGuard` stays; it already bypasses both admin roles.

## 6. API Surface

| Endpoint | Change |
|---|---|
| `POST /api/results/status/workflow/change-status/:code/to-status/:id` | `data` becomes `{ prms_sync_triggered: boolean }` (was empty). Swagger `@ApiResponse` added |
| `PATCH /api/v1/results/:code/pool-funding-alignment` | Response `data` gains `prms_sync_triggered: boolean` (Swagger on `AlignmentResponse`) |
| `POST /api/results/:code/prms-sync` | Roles narrowed to admins (403 otherwise); new 409 `must_be_version` |

## 7. Frontend

| Surface | Behaviour |
|---|---|
| `submit-result-content` → `showReviewConfirmation(6, triggered)` | Flag true → *"The result was approved successfully and its information was sent to CGIAR."*; else current |
| `result-sidebar` → `approveResult` toast | Same rule, current sidebar text when false |
| `pool-funding-alignment` save toast | Flag true → *"Your changes were saved and the information was sent to CGIAR."*; else current `Saved` |
| Sidebar Sync button | `@if (rolesService.isAdmin())` around the existing button; enable logic untouched |
| Status refresh (R-PAS-007) | Any of the three surfaces sets `bilateralService.prmsAutoSyncTriggered` when the flag is true. The sidebar effect refetches history + alignment up to **3 times, 5 s apart**, stopping early when the history has a newer entry (OQ-1 default) |

Tokens and existing components only. Copy is text-only (no new colours).

## 8. Security & Authorization

Narrowing only. Non-admin `POST prms-sync` → 403 (allowed + denied tests, KZ-017: guard metadata **and** a denied request). The auto path runs server-side under the approving or saving user, and needs no extra role because it is not an HTTP entry.

## 9. Observability

`LoggerUtil` lines: `PRMS auto-sync started|skipped(<entry>)|failed(<reason>)` with official code + year. Engine attempts stay in `result_prms_sync_log`.

## 10. Testing Strategy

- Trigger unit: each skip step (live save, no version, each gate refusal, has_contribution false), start case, `sync` rejecting → no throw + log, `sync` never resolving → trigger still returns (NFR-PAS-002). Assert `insertRefusedByStar` never called on skip.
- Workflow: trigger called only after the transaction promise resolves (deferred transaction stub; assert order), not called for other statuses, data shape.
- Bilateral: trigger called with `savedRowIsVersion`, response field, trigger failure leaves the response identical.
- Gate: live STAR → refused, version → passes, TIP live → passes.
- Controller: roles metadata + denied CONTRIBUTOR request; e2e `prms-sync.e2e-spec.ts` updated.
- Client: three copy surfaces × flag true/false/absent; button hidden for non-admin and shown for admin; refresh stops after 3 or on a new entry (fake timers).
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
| DD-6 | Status refresh by bounded polling via a client signal | Socket event (new event contract, CLAUDE.md requires a socket spec) | R-PAS-007 |

**DD-4 reversion challenge** ("what does removing this break?"):
- `test/prms-sync.e2e-spec.ts:270` *"allowed: a CONTRIBUTOR who is on the result passes the owner guard"* will fail. It must be inverted to a denied case plus an admin allowed case (T-01).
- `result-prms-sync.controller.spec.ts:57` `mutationRoles` lists CONTRIBUTOR. Update it (T-01).
- The client `onPrmsSync` is used only by the sidebar button, which becomes admin-only (T-06). The `http-error.interceptor` URL scoping is unaffected (path unchanged).
- No other caller of `POST prms-sync`: the consumer sweep (P-11) found only the sidebar, `api.service` and the interceptor. The TIP sync calls the service, not the endpoint.

## 13. Budget (tripwire)

| Expected tasks | Expected LOC | Expected review rounds |
|---|---|---|
| 8 (7 code + 1 HITL) | ~700 incl. tests (server ~450, client ~250) | 10 |

The estimate matches Standard depth.

## 14. Open Questions

None blocking. OQ-1 is resolved with the 3 × 5 s default, which the owner can override at this gate.

## 15. Premise Ledger

Verified 12 · UNVERIFIED 1 (High 0, Low 1)
Blast-radius triggers: `live-path` (approval and save user actions), `shared-state` (gate list read by manual + TIP + auto), `consumer` (`POST prms-sync` contract, two response shapes).

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
|---|---|---|---|---|---|---|
| P-1 | All STAR approvals (review approval and PI direct approval) go through workflow `changeStatus` | live-path | client `api.service.ts:1333` `PATCH_SubmitResult` → `results/status/workflow/change-status/…/to-status/${status}`; used by `submit-result-content.component.ts:362,410`, `result-sidebar.component.ts:665,691`; server `result-status-workflow.controller.ts:102` → `changeStatus` | b2f541386 | DD-1 hook point moves; T-03 changes (High) | — |
| P-2 | The version is created inside `changeStatus`'s transaction via the `createSnapshot` workflow function, for both approval transitions | live-path | `result-status-workflow.service.ts:286` `dataSource.transaction`; `function-handler.service.ts:155` `createSnapshot(generalData, manager)`; migrations `1768337872380` (`function_name: createSnapshot`) and `1768594523277` (4→6, `createSnapshot` + `isPiValidation`) | b2f541386 | Post-commit hook would miss the version (High) | — |
| P-3 | The client calls `green-checks/change/status` only with GET (no status change through it) | live-path | `grep -n "change/status" client/.../api.service.ts` → `:1325` (GET), `:1403` (date patch) | b2f541386 | Legacy path would need a hook (Low) | — |
| P-4 | The gate does not check `is_snapshot` today | existence | `grep -n is_snapshot …/eligibility/sync-gate.ts` → 0 hits; `loadGateSnapshot` select list has no `is_snapshot` (`result-prms-sync-log.repository.ts:170-192`) | b2f541386 | DD-3 unnecessary (Low) | — |
| P-5 | Gate refusals at `approved` and later persist a `REFUSED_BY_STAR` row when going through `sync()` | shared-state | `sync-gate.ts` entries `approved`, `alignment_green`, … `persistsRow: true`; `result-prms-sync.service.ts` `insertRefusedByStar` when `gate.persistsRow` | b2f541386 | DD-2 unnecessary (Low) | — |
| P-6 | The gate does not check `has_contribution` | existence | `grep -n has_contribution …/eligibility/sync-gate.ts …/result-prms-sync-log.repository.ts` → 0 hits; client checks it in `result-sidebar.component.ts` `canSyncPrms` | b2f541386 | DD-5 unnecessary (Low) | — |
| P-7 | A PRMS-accepted version keeps `is_synced_to_prms = TRUE` (only writer sets TRUE) and its section save returns 409 | data-env | `git grep "is_synced_to_prms" dev -- server/**/*.ts` writers: only `result-prms-sync-log.repository.ts:549 SET is_synced_to_prms = TRUE`; `bilateral.service.ts:831` 409 | b2f541386 | Rejected flow would differ (owner decision covers it) (Low) | — |
| P-8 | Re-approval re-creates the version with `is_synced_to_prms = 0` | data-env | Latest `SP_versioning` = `1791468452856-UpdateSPVersionDeletePRMSPhase.ts:7` (`CREATE PROCEDURE`); its `INSERT INTO results (…)` column list `:46-66` has no `is_synced_to_prms` (`awk 'NR<1130' … \| grep -c is_synced_to_prms` → 0), so the column takes its default 0 (`1779190000002` `DEFAULT 0`) | b2f541386 | Re-approval would not re-push; rejected flow breaks (High) | — |
| P-9 | TIP sync may push a live row id | shared-state | `tip-integration.service.ts:690` `resultId: versionId`, `:724` `resultId: liveId`, `:780` push candidate `saved.resultId`, `:927` `resultPrmsSyncService.sync(candidate.resultId …)` | b2f541386 | TIP exemption in DD-3 unnecessary (Low) | — |
| P-10 | `ResultOwnerGuard` lets SYSTEM_ADMIN and CENTER_ADMIN through | other | `result-owner.guard.ts:27-30` | b2f541386 | Admins would also need ownership (Low) | — |
| P-11 | Consumers of `POST prms-sync` | consumer | `grep -rln "POST_PrmsSync\|/prms-sync" client/research-indicators/src server/researchindicators/src server/researchindicators/test` → `http-error.interceptor.ts` (+spec), `result-sidebar.component.ts` (+spec), `api.service.ts` (+spec), `main.routes.ts`, `test/prms-sync.e2e-spec.ts` | b2f541386 | Missed caller breaks with 403 (Low) | — |
| P-12 | `ResultPrmsSyncModule` imports none of the bilateral/workflow modules (no DI cycle) | other | `result-prms-sync.module.ts:23` `imports: [PrmsNormalizerModule, AppConfigModule, ResultUsersModule]` | b2f541386 | forwardRef needed (Low) | — |
| P-13 | Approval confirmation surfaces are the review modal and the sidebar Approve toast | consumer | `grep -rn "approved successfully" client/.../src/app` → `submit-result-content.component.ts:454`, `result-sidebar.component.ts:701`. The PI direct-approval submit path's confirmation text has not been read | — | A third surface keeps old copy (Low) | `UNVERIFIED — confirm at source before relying on it`; T-06 first step greps the PI submit path's confirmation |
