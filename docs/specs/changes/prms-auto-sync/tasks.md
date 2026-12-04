# Tasks — Results / PRMS Auto-Sync on Approval and Save

- **Module:** results (PRMS sync)
- **Spec id:** 2026-12-prms-auto-sync
- **Status:** in-progress
- **Owner:** David Casañas (ARI)
- **Linked requirements:** ./requirements.md
- **Linked design:** ./design.md (Judgment Day APPROVED, ./judgment.md)
- **Approval Mode:** gated
- **Last updated:** 2026-12-03

> **Red runs.** The falsifier reds below have **not been executed yet**. Each task's **first step** is to run its falsifier against the baseline (`5ff5547e4`) and quote the observed red verbatim in `execution.md` before writing code (K-004 / KZ-014). A red that differs from the prediction is recorded as observed. Greenfield targets (T-04) carry the `predicted — greenfield artifact` form.

---

## 1. Dependency graph

```mermaid
graph TD
  T01[T-01 Gate must_be_version] --> T04
  T03[T-03 sync actingUserId] --> T04[T-04 PrmsAutoSyncTrigger]
  T04 --> T05[T-05 Approval hook]
  T04 --> T06[T-06 Save hook in controller]
  T02[T-02 Admin-only POST prms-sync]
  T05 --> T07[T-07 Client copy + land on version]
  T06 --> T07
  T02 --> T08[T-08 Client Sync button + status refresh]
  T07 --> T08
  T08 --> T09[T-09 HITL on Dev]
```

Server tasks (T-01…T-06) and client tasks (T-07, T-08) run in sequence within each package. One server task and one client task may be **edited** concurrently. Full suites are re-measured by the Leader after each worker reports (root `CLAUDE.md` §4.3).

---

## 2. Tasks

### T-01 — Gate entry `must_be_version` + `is_snapshot` fact

- **Requirements covered:** R-PAS-001 (scenarios "Manual sync on the live row is refused", "TIP sync is not affected")
- **Design refs:** §5.4, DD-3, P-4, P-9
- **Files touched (intended):** `server/researchindicators/src/domain/entities/result-prms-sync/eligibility/sync-gate.ts` (+ `sync-gate.spec.ts`); `repositories/result-prms-sync-log.repository.ts` (`loadGateSnapshot` selects `r.is_snapshot`) (+ spec); `result-prms-sync.controller.spec.ts` (409 case)
- **Scope:**
  - Add optional `is_snapshot?: boolean` to `SyncGateSnapshot` (absent passes).
  - Add the entry right after `result_exists`: `409`, `persistsRow: false`, description per design §5.4, fails when `is_snapshot === false && !isTipSyncPush(snapshot)`.
  - `loadGateSnapshot` always sets `is_snapshot`.
- **Tests:** gate spec cases: live STAR → refused `must_be_version`; version → passes; absent → passes; TIP sync live → passes; HTTP live TIP → refused. Controller case: live row → `409`, `data.attempt_number: null`, Normalizer not called, no `insertRefusedByStar`.
- **Falsifier:** delete the new entry from `SYNC_GATE_ENTRIES` → "live STAR → refused" goes red (expected `must_be_version`, got `null`/`allowed: true`). Replace the condition with `platform_code !== 'TIP'` → "HTTP live TIP → refused" goes red.
- **Red run:** to observe at baseline as step 1 (expected: the new "live STAR refused" case fails because the entry id `must_be_version` does not exist).
- **Disqualifier:** a fixture in which `is_snapshot` is absent cannot discriminate (absent passes by design). Every refused case must set `is_snapshot: false` explicitly, or the evidence is void.
- **Consumers:** `sync-gate.spec.ts`, `result-prms-sync.service.spec.ts`, `result-prms-sync-log.repository.spec.ts`, `tip-integration.service.spec.ts` (TIP origin path), `test/prms-platform-identity.integration-spec.ts`. Grep `SyncGateSnapshot\|SYNC_GATE_ENTRIES` over `server/researchindicators/src` + `test/` at step 1 and list every hit.
- **Done criteria:** all cases green; falsifiers executed and observed red; `npx eslint` on touched files clean; `npm test -- --silent` green; `npm run build` green.
- **Review:** `full` — shared gate read by manual, TIP and auto paths.
- **Skills:** `nestjs-expert`, `tdd`
- **Size:** S · **Status:** [x] done (PASS attempt 2, 2026-12-03)

### T-02 — Admin-only manual `POST prms-sync`

- **Requirements covered:** R-PAS-005 (scenarios "Admin retries", "Non-admin calls the endpoint"); NFR-PAS-004
- **Design refs:** §5.5, DD-4 (reversion challenge), P-10, P-11
- **Files touched (intended):** `result-prms-sync.controller.ts` (`sync()` `@Roles(CENTER_ADMIN, SYSTEM_ADMIN)`; Swagger 403); `result-prms-sync.controller.spec.ts` (split `mutationRoles` into POST and GET sets); `server/researchindicators/test/prms-sync.e2e-spec.ts` (`:270` inverted to denied + an admin-allowed case)
- **Scope:** POST only. `GET` status/history keep `CONTRIBUTOR`. `ResultOwnerGuard` unchanged.
- **Tests:** metadata assertion (POST roles = admin set; GET roles still include CONTRIBUTOR); denied request as CONTRIBUTOR → 403 with no log row; allowed as CENTER_ADMIN (not owner) → passes guards.
- **Falsifier:** put `CONTRIBUTOR` back on POST → the denied-request test goes red (got 200/4xx-from-gate, expected 403). Drop `CONTRIBUTOR` from GET → the GET metadata test goes red.
- **Red run:** to observe at baseline as step 1 (expected: the new denied-CONTRIBUTOR case passes the guard today, so the assertion `403` fails).
- **Disqualifier:** a test that only reads `@Roles` metadata proves presence, not enforcement (KZ-017). The denied **request** case is mandatory, and the e2e must actually run (`npm run test:e2e -- prms-sync`). If the e2e cannot run (env), report it as a gap, not a pass.
- **Consumers:** `result-prms-sync.controller.spec.ts`, `test/prms-sync.e2e-spec.ts`, client `result-sidebar.component.ts` `onPrmsSync` (hidden in T-08), `http-error.interceptor.ts` (path unchanged).
- **Done criteria:** above green; e2e run output quoted; `npm run build` green.
- **Review:** `checklist` — narrow, well-specified role change.
- **Skills:** `nestjs-expert`
- **Size:** S · **Status:** [x] done (PASS attempt 1, 2026-12-03)

### T-03 — `sync()` accepts an explicit acting user

- **Requirements covered:** R-PAS-004 (no request-scoped read in background); NFR-PAS-003
- **Design refs:** §3.1 (`actingUserId` row), §5.1, P-15
- **Files touched (intended):** `result-prms-sync.service.ts` (`SyncOptions.actingUserId?: number`; `const userId = options.actingUserId ?? this.currentUser.user_id`) (+ `result-prms-sync.service.spec.ts`)
- **Scope:** additive option. HTTP and TIP behaviour unchanged when the option is absent.
- **Tests:** with `actingUserId: 77` and a `currentUser.user_id` of 5 → `claimAttempt` receives 77, and so do `applyActingSubmitter` and `settleAttempt`. Without the option → 5 (unchanged).
- **Falsifier:** revert to `this.currentUser.user_id` → the "77 reaches claimAttempt" case goes red (expected 77, got 5).
- **Red run:** to observe at baseline as step 1.
- **Disqualifier:** a fixture where `actingUserId` equals `currentUser.user_id` cannot discriminate. The two ids must differ.
- **Consumers:** `result-prms-sync.service.spec.ts`, `tip-integration.service.spec.ts` (calls `sync` with options).
- **Done criteria:** green; falsifier observed; build green.
- **Review:** `checklist`
- **Skills:** `nestjs-expert`, `tdd`
- **Size:** S · **Status:** [x] done (PASS attempt 1, 2026-12-03)

### T-04 — `PrmsAutoSyncTrigger` service

- **Requirements covered:** R-PAS-001 (scenario "Auto-push resolves the version itself"; AND IT MUST NOT use the request row; BUT no version → no push); R-PAS-002/003 (no log row on skip); R-PAS-004 (BUT no unhandled rejection); NFR-PAS-001, 002, 003
- **Design refs:** §5.1 (steps 1–7), DD-1, DD-2, DD-5, P-5, P-6, P-12
- **Files touched (intended):** new `server/researchindicators/src/domain/entities/result-prms-sync/prms-auto-sync.trigger.ts` (+ `prms-auto-sync.trigger.spec.ts`); `result-prms-sync.module.ts` (provide + export)
- **Scope:** `triggerAfterCommit({ resultOfficialCode, year, actingUserId, savedRowIsVersion? }) → Promise<boolean>`, which never throws. Version lookup with `(platform_code = 'STAR' OR platform_code IS NULL)`. Silent pre-flight `loadGateSnapshot` + `evaluateSyncGate`, then the `has_contribution` check. Un-awaited `sync(versionId, { actingUserId })` with `.catch` → `LoggerUtil`. Info logs for started/skipped(entry).
- **Tests:** one case per skip (live save; no version; gate refusal for `approved`, `alignment_green`, `prms_resubmittable`, `reporting_year`, `feature_enabled`; `has_contribution` false). Plus: NULL platform resolves; started case passes the **version id** (≠ the id the caller used) and `actingUserId`; `sync` rejecting → resolves `true`, logs, no unhandled rejection; `sync` never resolving → trigger still resolves (NFR-PAS-002); `insertRefusedByStar` never called on any skip.
- **Falsifier:** (a) call `sync(callerRowId)` instead of the resolved version id → "passes the version id" goes red. (b) await `sync` → "never-resolving sync" times out red. (c) call `sync` without pre-flight → "no insertRefusedByStar on skip" goes red.
- **Red run:** `predicted — greenfield artifact (observed in T-04)`. Apply falsifiers (a)–(c) to the finished code and quote each red in `execution.md`.
- **Disqualifier:** the version id and the caller's id must differ in the fixture, or (a) is inert. The "never resolves" test must use a promise that truly never settles, not a resolved mock.
- **Consumers:** none yet (new symbol). The module export is consumed by T-05 and T-06.
- **Done criteria:** all green; the three falsifiers observed red; `entities.module.spec.ts`/module wiring unaffected (`npm test` full suite green); build green.
- **Review:** `full` — core logic, concurrency/background behaviour.
- **Skills:** `nestjs-expert`, `tdd`, `error-handling-patterns`
- **Size:** M · **Status:** [x] done (PASS attempt 1, 2026-12-03)

### T-05 — Approval hook in workflow `changeStatus`

- **Requirements covered:** R-PAS-002 (all four scenarios; AND IT MUST start only after commit); R-PAS-004 (response unaffected)
- **Design refs:** §5.2, §6, P-1, P-2, P-8
- **Files touched (intended):** `server/researchindicators/src/domain/entities/result-status-workflow/result-status-workflow.service.ts` (+ spec); `result-status-workflow.module.ts` (import `ResultPrmsSyncModule`); `result-status-workflow.controller.ts` (Swagger `@ApiResponse` for `{ prms_sync_triggered }`)
- **Scope:** after `dataSource.transaction(...)` resolves, when `toStatusId === APPROVED`: read `currentUserUtil.user_id` and await `triggerAfterCommit`. Return `{ prms_sync_triggered }` for every transition (`false` when not Approved).
- **Tests:** trigger called only after the transaction promise resolves (a deferred transaction stub, asserting on the real call order). Not called for a non-Approved target, which returns `{prms_sync_triggered:false}`. Called with the result's official code + `report_year_id` + user id. A trigger resolving `false` gives `false`. A thrown transaction gives no trigger call.
- **Falsifier:** move the trigger call inside the transaction callback → the order test goes red. Remove the `toStatusId === APPROVED` condition → "not called for non-Approved" goes red.
- **Red run:** to observe at baseline as step 1 (the new order/data tests fail because `data` is `undefined` today).
- **Disqualifier:** a synchronous transaction mock resolves before the order can be observed. The transaction stub must be deferred and resolved manually (K-012 timing class).
- **Consumers:** `result-status-workflow.service.spec.ts`, `result-status-workflow.controller.spec.ts`, client `api.service.ts` `PATCH_SubmitResult` (typed in T-07), `submit-result-content.component.ts`, `result-sidebar.component.ts`.
- **Done criteria:** green; falsifiers observed; full server suite green; build green.
- **Review:** `full` — transaction ordering.
- **Skills:** `nestjs-expert`, `tdd`
- **Size:** S · **Status:** [x] done (PASS attempt 1, 2026-12-03)

### T-06 — Save hook in `BilateralController.updateAlignment`

- **Requirements covered:** R-PAS-003 (scenarios "Complete save on the version", "Incomplete save", "Save on a live row", "Save on a result that is not Approved"); R-PAS-004
- **Design refs:** §5.3, DD-7, P-18, P-19
- **Files touched (intended):** `server/researchindicators/src/domain/entities/bilateral/bilateral.controller.ts` (+ `bilateral.controller.spec.ts`); `bilateral.module.ts` (import `ResultPrmsSyncModule`); Swagger optional `prms_sync_triggered` on the PATCH response. **`bilateral.service.ts` is NOT touched.**
- **Scope:** after `bilateralService.updateAlignment` resolves, call `triggerAfterCommit({ code, year: report_year_id, savedRowIsVersion: is_snapshot, actingUserId: request.user.sec_user_id })` from the `ResultsUtil` row. Set `prms_sync_triggered` on the PATCH `data` only.
- **Tests:** `?reportYear` request (version row) → `savedRowIsVersion: true` (closes P-19). Live row → `false`. Field present on PATCH; GET response unchanged (deep-equal against the pre-change shape). Trigger resolving `false` gives the field `false` with the rest identical. Service rejecting gives no trigger call. A DI/scope test on the real module: no **new** request-scoped direct dependency enters `BilateralService` (amended 2026-12-03, owner-approved: it is already transitively request-scoped through 4 indicator handlers, so "resolves as a singleton" cannot hold; P-18).
- **Falsifier:** inject the trigger into `BilateralService` instead → the scope test goes red. Set the field inside `buildAlignment` → "GET unchanged" goes red.
- **Red run:** to observe at baseline as step 1 (new field/trigger tests fail; the scope test is green at baseline. Prove it can fail by temporarily injecting `CurrentUserUtil` into the service, then revert).
- **Disqualifier:** a mocked module where everything is a plain object cannot show scope changes. The scope test must build the real Nest testing module for `BilateralModule`'s providers or assert on the provider scope metadata.
- **Consumers:** `bilateral.controller.spec.ts`, client `pool-funding-alignment.component.ts` (PATCH consumer), `bilateral.service.ts` non-request consumers listed in P-18 (must be unaffected).
- **Done criteria:** green; falsifiers observed; full server suite green; build green.
- **Review:** `full` — DI scope hazard (JD F-1).
- **Skills:** `nestjs-expert`, `tdd`
- **Size:** M · **Status:** [x] done (PASS attempt 2, 2026-12-03)

### T-07 — Client: trigger flag, confirmation copy, land on the version

- **Requirements covered:** R-PAS-006 (all three scenarios); R-PAS-003 ("Sidebar Approve lands on the version"; AND IT MUST resolve the version on a later save); NFR-PAS-005
- **Design refs:** §7 rows 1–3, §3.1 "Land on the version", DD-8, P-13, P-14
- **Files touched (intended):** `client/research-indicators/src/app/shared/services/api.service.ts` + response interfaces (`prms_sync_triggered?: boolean`); `submit-result-content.component.ts` (`showReviewConfirmation` takes the flag; uses the shared helper); `result-sidebar.component.ts` (`approveResult` copy + shared helper); a new shared helper for the post-approval sequence (cache resets `:369-379` + versions fetch + navigate `:383-390`) under `shared/services/` or `shared/utils/`; `pool-funding-alignment.component.ts` (save toast); `bilateral.service.ts` (client) signal `prmsAutoSyncTriggered`, set by all three surfaces when the flag is true (before navigating)
- **Tests:** each surface × flag `true` / `false` / absent, asserting the exact title + detail. Sidebar approve calls the helper and navigates with `queryParams.version`. The modal's existing navigation behaviour is unchanged through the helper. The signal is set before `router.navigate`.
- **Falsifier:** invert the flag check in `showReviewConfirmation` → the true/false cases swap red. Drop the navigate from the sidebar → "navigates with version" goes red.
- **Red run:** to observe at baseline as step 1.
- **Disqualifier:** a test that sets the flag on the component instead of returning it from the mocked `PATCH_SubmitResult` response does not test the wiring. The flag must come through the API mock. Run single-file jest with `--coverage=false` (client guide K-020).
- **Consumers:** grep `showReviewConfirmation\|approveResult\|PATCH_SubmitResult\|Data saved successfully\|'Saved'` over `client/research-indicators/src` at step 1. Known: `submit-result-content.component.spec.ts`, `result-sidebar.component.spec.ts`, `pool-funding-alignment.component.spec.ts`, `api.service.spec.ts`.
- **Done criteria:** green; falsifiers observed; `npm run build` green; `npx tsc -p tsconfig.spec.json --noEmit` normalized error set unchanged for touched specs; `npm run lint -- --quiet` clean.
- **Review:** `checklist`
- **Skills:** `angular-developer`, `ui-ux-pro-max`
- **Size:** M · **Status:** [x] done (PASS attempt 1, 2026-12-03; commit held for visual approval)

### T-08 — Client: admin-only Sync button with version rule + bounded status refresh

- **Requirements covered:** R-PAS-005 (scenarios "Button visibility", "Admin on the live row"; BUT must NOT stay enabled then 409); R-PAS-007 (all clauses incl. the 40 s window and BUT no indefinite polling)
- **Design refs:** §7 rows 4–5, DD-6, P-17
- **Files touched (intended):** `client/research-indicators/src/app/shared/components/result-sidebar/result-sidebar.component.{ts,html,spec.ts}`
- **Scope:**
  - Wrap the Sync button in `@if (rolesService.isAdmin())`.
  - `canSyncPrms` also requires the `version` query param. Add the off-version tooltip.
  - Add an effect on `bilateralService.prmsAutoSyncTriggered`: refetch status (`GET prms-sync`), history and alignment every 5 s, up to 8 tries.
  - Stop the refresh early when the status shows a settled last attempt newer than the trigger time. *(Superseded by T-08b, 2026-12-03: stop on server facts. Either push status is `pending_review`/`approved` with a history event, or a non-ACCEPTED settled attempt within a 120 s clock tolerance.)*
  - Clean up on destroy.
- **Tests:**
  - Non-admin: the button is absent from the DOM.
  - Admin, live row: the button is disabled with the exact tooltip.
  - Admin, on a version: today's rules apply.
  - Refresh (fake timers): it stops at 8, stops early on a settled newer attempt, and does not start when the flag is false. Build the component in its initial state, then flip the signal (KZ-015).
- **Falsifier:** remove the `isAdmin` wrap → "non-admin absent" goes red. Remove the stop condition → "stops at 8" goes red (a 9th call is observed).
- **Red run:** to observe at baseline as step 1.
- **Disqualifier:** setting the signal before the first `detectChanges()` does not test the transition (KZ-015). A stubbed child with `template: ''` cannot prove button rendering (KZ-001).
- **Consumers:** `result-sidebar.component.spec.ts`. Grep `sidebar-prms-sync-button\|canSyncPrms\|prmsSyncTooltip` over `client/research-indicators/src` (+ any e2e) at step 1.
- **Done criteria:** green; falsifiers observed; build + spec type-check set unchanged; lint clean; full client suite green (shared component, KZ-003).
- **Review:** `full` — shared sidebar on every result route.
- **Skills:** `angular-developer`, `ui-ux-pro-max`
- **Size:** M · **Status:** [x] done (PASS attempt 2, 2026-12-03; commit held for visual approval)

### T-08b — HITL fix: the status refresh does not show the push; Sync is offered while the push is in flight

- **Origin:** owner HITL on local, 2026-12-03, after T-08 PASS. *"si se hizo el auto push el unico problema es que [the PRMS card] no salio me toco refrescar la pagina y el boton de sincronizar antes de refrescar estaba disponible como si pudiera mandar de nuevo el push"*. Flow: approval from the review modal; the "sent to CGIAR" alert showed; the owner refreshed before 40 s.
- **Requirements covered:** R-PAS-007 ("within the refresh window the sidebar PRMS card shows **Pending review**"); R-PAS-005 scenario "Push in progress" (amended 2026-12-03, owner-approved)
- **Files touched (intended):** `result-sidebar.component.{ts,html,spec.ts}`; the PRMS card component only if the in-progress state must render inside it
- **Scope:**
  - (1) Find why the refresh does not update the card after a modal approval, reproducing the modal sequence: mark the signal → `PostApprovalNavigationService.run(true)` (cache reset, navigate without query, 100 ms, navigate `?version`). Fix the root cause.
  - (2) Disable Sync and show the in-progress state while the refresh is active or `last_attempt.outcome === 'IN_FLIGHT'`.
- **Tests:**
  - A test reproducing the modal sequence end to end in the sidebar, using the real helper and the real router. It must be red before the fix and green after.
  - In-progress button and tooltip, and the in-progress state.
  - The button re-enables only once the attempt has settled.
- **Falsifier:** revert the root-cause fix → the modal-sequence test goes red. Remove the in-progress disable → the button test goes red.
- **Disqualifier:** a test that sets the signal without running the real navigation sequence cannot reproduce the defect (KZ-015). If the defect cannot be reproduced in a test, report that, and the owner's DevTools capture decides.
- **Review:** `full`
- **Skills:** `angular-developer`, `systematic-debugging`, `tdd`
- **Size:** S · **Status:** [x] done (PASS attempt 3, 2026-12-03; commit held for visual approval; HITL part 1 open → T-09)

### T-08c — Client: failed-push notice (added 2026-12-04, owner-approved)

- **Origin:** owner, 2026-12-04, after the T-07/T-08/T-08b visual approval: a failed push must be visible; admins (who see Sync) are told to retry later and then contact support, everyone else to contact support. Copy written by the Leader, approved with the scope.
- **Requirements covered:** R-PAS-008 (all scenarios); R-PAS-007 clause "if PRMS rejects or the transport fails, the card shows the outcome"
- **Files touched (intended):** `result-sidebar.component.{ts,html,spec.ts}`; `shared/interfaces/prms-sync.interface.ts` only if the outcome type needs widening
- **Scope:**
  - A computed failure kind from the status `last_attempt` (`technical` | `data` | `null`), using the real `PrmsSyncOutcome` values (server enum `tools/prms-normalizer/enum/prms-sync-outcome.enum.ts`). An `IN_FLIGHT` attempt older than the live window counts as technical; reuse the T-08b live-window helper, do not duplicate the constant.
  - The notice renders in the PRMS area, hidden while `prmsSendingToPrms()` is true. Copy per R-PAS-008, chosen by whether the Sync button is rendered (the same condition as the template's `@if`, not `isAdmin()` alone; amended 2026-12-04 after Reviewer FAIL attempt 1) and the kind.
  - Existing error tokens only, `pi pi-exclamation-triangle` (or the icon the sidebar already uses for errors), text visible and announced (`role="status"` or the existing pattern).
- **Tests:**
  - One per scenario: admin technical, admin data, non-admin (both kinds), aged `IN_FLIGHT` → technical, no attempt / `ACCEPTED` → no notice, live `IN_FLIGHT` → no notice.
  - Transition (KZ-015): build with a trigger and an `IN_FLIGHT` status, advance the refresh to a failed status → the notice appears without re-creating the component.
- **Falsifiers:** drop the admin branch → the admin tests go red; drop the "hidden while sending" condition → the live `IN_FLIGHT` test goes red.
- **Disqualifier:** a test that asserts the computed without rendering the template does not prove the notice shows (KZ-001).
- **Review:** `full`
- **Skills:** `angular-developer`, `ui-ux-pro-max`, `tdd`
- **Size:** S · **Status:** [x] done (PASS attempt 2, 2026-12-04; commit held for visual approval)

### T-09 — HITL on Dev (owner)

- **Requirements covered:** R-PAS-001…007 end to end; NFR-PAS-005 (a11y of copy); the defect class *real background behaviour* (no automated gate, requirements §7)
- **Design refs:** §11 Rollout
- **Scope:** after the owner pushes and Dev deploys, using PRMS TEST:
  1. Approve a ready result from the review modal. Check the new copy, the URL lands on `?version`, a `result_prms_sync_log` row exists for the version id, and the card goes to Pending review within 40 s.
  2. Approve from the sidebar Approve. Check the same results, including the navigation.
  3. Approve a result with the section incomplete, then complete the section on the version and save. Check the save toast copy and the push.
  4. As a contributor, confirm the Sync button is hidden. As a Center Admin on the live row, it is disabled with the tooltip. On the version it works.
  5. On a pending-review result, a re-approval does not push.
- **Falsifier / Red run / Disqualifier:** n/a — human check. The owner's words are quoted per item in `execution.md` (KZ-002). An item the quote does not cover stays open.
- **Consumers:** none
- **Done criteria:** all 5 items quoted as observed.
- **Review:** `skip-eligible` — no code. Claim to prove: the task changes no file except `execution.md`.
- **Skills:** none
- **Size:** S · **Status:** todo

---

## 3. Coverage (scenario / clause → task)

| Requirement clause | Task |
|---|---|
| R-PAS-001 live manual → 409, no log, no Normalizer | T-01 |
| R-PAS-001 auto resolves version; MUST NOT use request row; no version → no push | T-04 |
| R-PAS-001 TIP unaffected | T-01 |
| R-PAS-002 approval complete (incl. PI direct); MUST start after commit | T-05 (+T-04) |
| R-PAS-002 incomplete / not eligible / approval still succeeds | T-04, T-05 |
| R-PAS-002 re-approval of rejected | T-04 (`prms_resubmittable` passes for `rejected`), T-09 |
| R-PAS-003 complete / incomplete / live / not Approved saves | T-06 (+T-04) |
| R-PAS-003 sidebar Approve lands on the version; MUST resolve the version later | T-07 |
| R-PAS-004 failure unaffected; logged; BUT no unhandled rejection; no wait | T-04, T-05, T-06 |
| R-PAS-005 admin retries / non-admin 403 | T-02 |
| R-PAS-005 visibility + admin on live row; BUT not enabled-then-409 | T-08 |
| R-PAS-006 approval true / false / absent; save copy | T-07 |
| R-PAS-007 pending review visible; 40 s window; BUT no indefinite polling | T-08 |
| R-PAS-008 failed-push notice (admin technical / admin data / non-admin; clears; no new colour) | T-08c |
| NFR-PAS-001/002/003 | T-04 |
| NFR-PAS-004 | T-02 |
| NFR-PAS-005 | T-07, T-09 |

## 4. Estimate & PR strategy

~800 LOC including tests (server ~500: T-01…T-06; client ~300: T-07, T-08). That is above ~400, so the recommendation is **two PRs**: PR 1 server (T-01…T-06), PR 2 client (T-07, T-08), linked to each other. Merge the server first: PR 2 reads the new flag, which an old server simply omits (absent → today's copy), so the order is safe either way.

## 5. Risks & blockers log

| # | Date | Risk / Blocker | Mitigation | Owner | Status |
|---|---|---|---|---|---|
| RB-1 | 2026-12-03 | `prms-sync.e2e-spec` may need env (TEST DB) to run | Report as a gap if it cannot run; never as a pass | Leader | open |
| RB-2 | 2026-12-03 | Branch now contains `dev` (merge `b2f541386`); PR diff to `main` will include dev's commits | Owner decides the PR target (`dev` recommended) | D. Casañas | open |
| RB-3 | 2026-12-03 | `BilateralService` is already transitively request-scoped (4 indicator handlers → `CurrentUserUtil`), contradicting its own "SINGLETON-SCOPED BY DESIGN" header (`bilateral.service.ts:147-157`); whether the v2/results breakage that header predicts is happening is unknown | Separate follow-up outside this spec (owner, 2026-12-03); T-06 pins "no new edge" meanwhile. Ticket **AC-1831** opened 2026-12-04 for the BI decision (investigate or park) | D. Casañas | open → AC-1831 |
