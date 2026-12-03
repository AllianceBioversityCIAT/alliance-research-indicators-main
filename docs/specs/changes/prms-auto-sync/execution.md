# Execution Log — Results / PRMS Auto-Sync on Approval and Save

## 1. Document Control

- **Spec path:** `changes/prms-auto-sync` (Jira AC-1829)
- **Branch:** `AC-1829-Synchronize-results-to-PRMS-automatically-on-save-and-approval-and-limit-the-manual-Sync-button-to-Center-Admins-and-System-Admins`
- **Baseline commit:** `26987b414` (tasks); falsifier baseline per `tasks.md` is `5ff5547e4` (code-identical — only docs since)
- **Approval Mode:** `gated` in the spec; run as **pre-approved for routine progress** per the owner's standing direction (2026-10-06: continue task to task, stop only on `FATAL_FAIL` / HALT / Pivot / budget tripwire). Every gate is still recorded below.
- **Routing:** Leader = Claude Opus 5.5 (T1). Implementer = Grok via Orca `worker-start --agent cursor` (owner standing split 2026-09-23: Grok implements, Claude reviews). Reviewer = Claude `akili-reviewer` wrapper (opus, read-only) — author ≠ auditor on weights and context.
- **Worker lifecycle:** fresh worker per task; kept through FAIL/rework; released after Reviewer PASS.
- **Budget (design §13):** 9 tasks · ~800 LOC incl. tests · 11 review rounds.

## 2. Task Execution History

### T-01 — Gate entry `must_be_version` + `is_snapshot` fact

- **Date:** 2026-12-03 · **Status:** PASS (attempt 2)
- **Requirements:** R-PAS-001 ("Manual sync on the live row is refused", "TIP sync is not affected")
- **Skills:** `nestjs-expert`, `tdd` (task defaults) · **Effort:** high (attempt 1) → xhigh (attempt 2)

#### Attempt 1

- **Implementer:** Claude `akili-implementer` (sonnet). **Routing deviation:** the Grok worker (Orca `worker-start --agent cursor --model grok-4.7-high`, dispatch `ctx_f2218c188cc7`) never started — Cursor replied *"You're out of usage. Switch to Auto, or ask your admin to increase your limit to continue."* The owner chose Claude `akili-implementer` for this run (2026-12-03). Reviewer stays `akili-reviewer` (opus), so author ≠ auditor still holds on the model axis.
- **runtime events:** spawn failure ×1 (Cursor usage limit, before any work) → owner reroute; transport death ×1 (`API Error: Can't reach the API server … ENOTFOUND`) after the specs were written → tree probed (3 spec files edited, no production edits) → rung 3 resume-by-message, recovered.
- **Files changed:** `eligibility/sync-gate.ts`, `eligibility/sync-gate.spec.ts`, `repositories/result-prms-sync-log.repository.ts`, `repositories/result-prms-sync-log.repository.spec.ts`, `result-prms-sync.controller.spec.ts` (all under `server/researchindicators/src/domain/entities/result-prms-sync/`).
- **Red at baseline (Implementer):** controller case `Expected: 409 / Received: 200`. The gate and repo specs first failed to compile ("Test suite failed to run"), which is recorded as not-a-red. With only the type and the id union added: 5 failed. These were live STAR `Expected: false / Received: true`, live TIP HTTP the same, ordering `Expected: 2 / Received: -1`, repo `Expected substring: "r.is_snapshot"`, and controller 409/200.
- **Falsifiers (Implementer):** (1) With the entry deleted, 4 failed: live STAR, ordering, controller, live-TIP HTTP. (2) With the condition replaced by `platform_code !== 'TIP'`, 1 failed: "refuses a live TIP row on the HTTP route (origin absent)". Both were restored, and a diff against the backup is clean.
- **Implementer verification:** `npm test -- --silent` gave 554 suites and 7159 tests, all passed. `npx eslint` (5 files) was clean. `npm run build` exited 0.
- **Consumer grep:** `SyncGateSnapshot|SYNC_GATE_ENTRIES` gave 4 hits, all in `src` (`knowledge-product.builder.spec.ts`, `sync-gate.ts`, `result-prms-sync-log.repository.ts`, `sync-gate.spec.ts`). A wider `loadGateSnapshot|PrmsSyncGateFacts` grep adds 7 more, two of them DB-backed integration specs that were not run.
- **Not Done / Assumptions (verbatim summary):** The integration specs `test/result-prms-sync-claim-concurrency.integration-spec.ts` and `test/tip-prms-push.integration-spec.ts` were not run (DB-backed; a different jest config). An existing repo test was narrowed from "SQL never mentions `is_snapshot`" to "no `is_snapshot` after WHERE". The Reviewer judged the narrowing acceptable.
- **Evidence re-run (Leader, inline):** VERIFIED. `npx jest src/domain/entities/result-prms-sync --silent` gave 11 suites and 237 tests, all passed. `npx eslint` (5 files) exited 0. `npx tsc --noEmit -p tsconfig.json`, which includes `test/` because the tsconfig has no `include`, gave 0 errors, so the integration specs compile.
- **Reviewer (akili-reviewer, opus):** **FAIL** (verbatim):
  > 1. **Discovered Issue:** `server/researchindicators/test/prms-sync.e2e-spec.ts` will fail on at least two existing cases. Every result it seeds goes through `insertResult`, which hardcodes `is_snapshot` to `0` (`:724-726`). Every POST uses `syncPath(code)` = `/api/results/${code}/prms-sync` with no `reportYear`, so `ResultsUtil` resolves the live row. `must_be_version` now runs before every other entry, so: `'indicator_id 3, 5, 6 and PRMS policy type 1 are each refused with their own reason'` (anchor: `expect(kp.status).toBe(422)`) gets 409 `must_be_version` instead of 422; `'DC-3: a live 207 failed row ...'` gets 409 with no log row, so it throws "DC-3 UNCOVERED". The design names only the `:270` role inversion, so nothing in the plan owns these two cases. The Leader's re-run did not cover `test/` jest configs (KZ-017).
  > * **Violated Rule:** reviewer.md §2 "Stability & Integrity"; tasks.md T-01 "Consumers" says to grep `src` + `test/` and list every hit; the behavioral consumer here does not reference `SyncGateSnapshot`, so that grep is narrower than the claim it supports (CLAUDE.md §4.3 KZ-017).
  > * **Remediation Suggestion:** (a) In `prms-sync.e2e-spec.ts`, seed those result rows as versions (`is_snapshot = 1` plus `report_year_id`), POST with the `reportYear` the interceptor expects, and add one live-row case asserting 409 `must_be_version` with no log row — the real end-to-end proof of R-PAS-001 "Manual sync on the live row is refused". (b) The Leader records a decision moving this fix into T-02. Either way, record the gap in `execution.md`.
- **ADVISORY (recorded, non-gating):** **Readability:** the full description string is pinned in the gate spec, which is good. **Reliability:** if the query loses the literal `WHERE`, `sql.indexOf('WHERE')` returns `-1` and the narrowed repo test turns vacuous. A guard `expect(sql.indexOf('WHERE')).toBeGreaterThan(-1)` would close that. **Risk:** the early `missing` return in `loadGateSnapshot` (`:203`) is untested but harmless, because `result_exists` refuses first. **Resilience:** no new failure paths.
- **Leader adjudication:** in scope for T-01. T-01's own `Consumers` field covers `test/`, and the defect is a regression this task's gate entry causes. Remediation (a) was chosen. Remediation (b) would leave T-01 closed over a known-red committed suite. The e2e uses the disposable scratch TEST datasource (`ARI_TEST_MYSQL_*`, with an abort guard against any other password) and the PRMS TEST Normalizer, so the attempt-2 brief requires it to run.

#### Attempt 2

- **Implementer:** the same Claude `akili-implementer` context, resumed by message (worker kept through the FAIL). Effort xhigh. Skills `nestjs-expert`, `systematic-debugging` (added for the e2e diagnosis).
- **Files changed:** `server/researchindicators/test/prms-sync.e2e-spec.ts` (137 ins, 43 del). The src files are unchanged since attempt 1.
- **Red before the edit (Implementer):** `npm run test:e2e -- prms-sync` gave `Tests: 2 failed, 3 passed, 5 total`. The indicator case gave `Expected: 422 / Received: 409` (`gate_entry_id "must_be_version"`). DC-3 gave `QueryFailedError: Unknown column 'result_id' in 'where clause'`. **Causal correction (Implementer, accepted by Reviewer):** with the entry neutralized, the same 2 cases fail with `gate_entry_id "reporting_year"`, because `insertResult` never set `report_year_id`. DC-3 also queried `result_prms_sync_log.result_id`, a column dropped by migration `1790023167000`. Both cases were red before T-01; the entry only changed which refusal wins.
- **Change:**
  - The refusal cases and DC-3 seed **versions** (with `report_year_id`) and POST with `?reportYear=` (`REPORT_YEAR_PARAM`, `results.util.ts:41-50`). The reporting year is resolved at runtime via `ReportingYearResolver`.
  - The stale `result_id` log query is replaced by `external_reference + result_year`.
  - The Innovation Use expectation is dropped; the entry was lifted on 2026-09-18 per `sync-gate.ts`.
  - Alignment green is seeded so each refusal case reaches its own entry.
  - `cleanupBand` deletes log rows by band code. Before this, `ER_BAD_FIELD_ERROR` was swallowed and rows leaked.
  - New case *"R-PAS-001: a manual push without reportYear resolves the live row and is refused 409 must_be_version, with no log row"*. It asserts the version exists, 409, the exact description, `gate_entry_id`, `attempt_number` null, 0 log rows and Normalizer not called.
  - The `:270` CONTRIBUTOR case was left for T-02.
- **Falsifier (new case):** entry neutralized (`fails: () => false`) → exactly 1 failed, the R-PAS-001 case, `Expected: 409 / Received: 422`. Restored (diffed).
- **Implementer verification:**
  - e2e 6/6 passed.
  - `npm test -- --silent` 554 suites / 7159 tests passed.
  - eslint exit 0.
  - `npm run build` exit 0.
- **Evidence re-run (Leader, inline):** VERIFIED.
  - `npm run test:e2e -- prms-sync`: 1 suite, 6/6 passed.
  - `npx jest src/domain/entities/result-prms-sync --silent`: 11 suites / 237 tests passed.
  - `npx eslint test/prms-sync.e2e-spec.ts`: exit 0.
  - `npm run test:integration -- tip-prms-push`: passed.
  - `npm run test:integration -- result-prms-sync-claim-concurrency`: **3 failed, all `Unknown column 'result_id' in 'where clause'`**. That spec is untouched by this diff (`git diff --quiet` clean), and it mocks `loadGateSnapshot` without `is_snapshot`, so the new entry cannot reach it. **Known pre-existing red, no owner in this spec** (it is the same dropped column as above). Recorded as red, not green.
- **Reviewer (akili-reviewer, opus, same context as attempt 1):** **PASS.** *"The rework closes my attempt-1 issue … each extra change the Implementer made in the e2e file is needed to make the suite pass under T-01 or to fix a stale test. None of it hides a product behaviour change. The new R-PAS-001 live-row case reliably tells a correct implementation from a broken one."* On the disqualifier: the live row is written to the DB as `is_snapshot = 0`, and `loadGateSnapshot` always sets the fact from the column, so the "absent passes" path cannot be reached end to end.
- **ADVISORY (recorded, non-gating):**
  - **Readability:** pass `isSnapshot: false` explicitly at the `liveRow` call site.
  - **Risk:** `cleanupBand` has no `platform_code` filter (the band is reserved, so low risk). The Reviewer also said the e2e boots `AppModule` against the `ARI_MYSQL_*` shared DB. **Leader note: this does not hold.** The spec copies `ARI_TEST_MYSQL_*` into `ARI_MYSQL_*` before boot (`test/prms-sync.e2e-spec.ts:86-89`) and aborts if the password is not the TEST datasource's (`:117`), so it writes only to the scratch TEST schema.
  - **Reliability:** the Innovation Use case was removed rather than inverted, so nothing proves end to end that an Innovation Use version is not refused.
  - **Resilience:** none.
- **Final status:** **PASS** on attempt 2 (1 FAIL consumed).
- **Requirements covered:** R-PAS-001 "Manual sync on the live row is refused" (unit, controller and e2e) and "TIP sync is not affected" (gate unit: TIP sync live passes; HTTP live TIP refused).
- **Decisions made:**
  - Remediation (a) kept inside T-01 rather than moved to T-02.
  - Skill `systematic-debugging` added on attempt 2.
  - Implementer rerouted from Grok to Claude by the owner because Cursor was out of usage.
- **Issues encountered:**
  - T-01's `Consumers` grep (by symbol) could not see the e2e, a behavioural consumer reached only through HTTP (KZ-017 instance; Reviewer-caught).
  - Pre-existing stale `result_id` references in `test/` (`result-prms-sync-claim-concurrency.integration-spec.ts` is still red).
- **spawns:**
  - Implementer `not reported by host` (attempt 1: 7 tool calls after resume, 127k tokens; attempt 2: 18 calls, 193k tokens), ended complete.
  - Reviewer `not reported by host` (attempt 1: 18 calls, 86k tokens, ended fail; attempt 2: 3 calls, 101k tokens, ended complete).
- **Running totals (budget tripwire):** tasks 1/9; LOC ≈ 330 (≈ 290 ins / 45 del, excluding the pre-existing `.codegraph/.gitignore` edit) against ~800; review rounds 2/11. **Within budget.** T-01 ran well over its `S` size because of the stale e2e repair. That is recorded here, and the tripwire is not crossed.
- **Gate:** auto-approved (owner's standing pre-approval for routine progress, 2026-10-06).

### T-02 — Admin-only manual `POST prms-sync`

- **Date:** 2026-12-03 · **Status:** PASS (attempt 1)
- **Requirements:** R-PAS-005 ("Admin retries", "Non-admin calls the endpoint"); NFR-PAS-004
- **Implementer:** fresh Claude `akili-implementer` (sonnet). Effort: medium. Skills: `nestjs-expert` (task default) + `api-design-principles` (added: endpoint contract change).
- **Files changed:** `result-prms-sync.controller.ts` (`sync()` `@Roles(CENTER_ADMIN, SYSTEM_ADMIN)` + Swagger 403); `result-prms-sync.controller.spec.ts` (`mutationRoles` → `postRoles`/`getRoles` + POST/GET metadata test); `test/prms-sync.e2e-spec.ts`.
- **e2e changes:**
  - The old "allowed CONTRIBUTOR on the result" case is inverted to denied: 403 on a version request, no log row, Normalizer not called.
  - New allowed case: CENTER_ADMIN not on the result → 422 `indicator_mappable`, which means guards passed and the gate refused.
  - `ids.guardVersion` seeded.
  - `centerAdmin` and `ownerAdmin` identities added.
  - The 3 existing POST cases move to `ownerAdmin`, with assertions unchanged (they would otherwise 403 under R-PAS-005).
- **Red at baseline:** new tests run before the controller change: 3 failed. Two are product reds:
  - Denied: `Expected: 403 / Received: 422`.
  - Second denied: `Expected length: 0 / Received length: 1 [{"id":164}]` (the first case's leaked row).
  - The third was a draft `gate_entry_id` assertion the Implementer replaced. Not a product red.
- **Falsifiers:**
  1. CONTRIBUTOR back on POST: e2e 2 failed (`403/422`, `length 0`), unit 2 failed.
  2. CONTRIBUTOR dropped from `getStatus`: unit 3 failed.
  Both restored.
- **Implementer verification:** e2e 7/7; unit 11 suites / 238 tests; eslint clean; build green.
- **Not Done / Assumptions (verbatim summary):**
  - Claim-concurrency integration spec not run (known pre-existing red).
  - The allowed case leaves a 422 log row (removed by `afterAll cleanupBand`). The denied cases run earlier and assert zero rows, so a reordering would break them.
  - Denied 403 is attributed to RolesGuard via falsifier 1.
  - Unit RolesGuard 403 test unchanged.
- **Evidence re-run (Leader, inline):** VERIFIED. `npm run test:e2e -- prms-sync` 7/7 passed; `npx jest src/domain/entities/result-prms-sync --silent` 11 suites / 238 tests passed; `npx eslint` (3 files) exit 0; `npm run build` exit 0.
- **Reviewer (akili-reviewer, opus, fresh context):** **PASS** — *"The T-02 diff conforms to R-PAS-005 … NFR-PAS-004, design §5.5, §8 and the DD-4 reversion challenge … the e2e harness only stubs `JwtMiddleware.use` to set `req.user`, so the real `RolesGuard` and `ResultOwnerGuard` run."*
  - The 403 is attributable to RolesGuard: the same request was 422 at baseline and is 422 again under falsifier 1.
  - Moving cases to `ownerAdmin` loses nothing they proved; their assertions are about the gate.
  - The order dependency can only produce a false red, never a false green.
- **ADVISORY (recorded, non-gating):**
  - **Reliability:** zero-row assertions count every row for `CODE.guard`. A per-request delta or a `beforeEach` clear would make them order-independent.
  - **Readability:** move the 403 description into `PRMS_SYNC_HTTP_DESCRIPTIONS`.
  - **Readability:** a comment that `ResultOwnerGuard` now admits everyone RolesGuard admits on POST.
  - **Risk:** no request-level SYSTEM_ADMIN case on POST. Declared gap; metadata pins the role set.
- **Decisions made:** `api-design-principles` added to the skill set. The plan's "admin not owner passes guards" is asserted as 422-from-the-gate (status ≠ 403 plus explicit gate text).
- **spawns:** Implementer `not reported by host` (19 calls, 130k tokens), ended complete; Reviewer `not reported by host`, ended complete.
- **Running totals (budget tripwire):** tasks 2/9; LOC ≈ 440 (T-02: 94 ins / 17 del) of ~800; review rounds 3/11. Within budget.
- **Gate:** auto-approved (pre-approved for routine progress).

### T-03 — `sync()` accepts an explicit acting user

- **Date:** 2026-12-03 · **Status:** PASS (attempt 1)
- **Requirements:** R-PAS-004 (no request-scoped read in background); NFR-PAS-003
- **Implementer:** fresh Claude `akili-implementer` (sonnet). Effort medium. Skills `nestjs-expert`, `tdd` (task defaults).
- **Brief addition (same requirement, not new scope):** every `this.currentUser` read on the sync path must use the resolved id, proven by a throwing-getter test.
- **Files changed:** `result-prms-sync.service.ts` (`SyncOptions.actingUserId?: number`; `const userId = options.actingUserId ?? this.currentUser.user_id` at `:252`) + `result-prms-sync.service.spec.ts` (3 tests).
- **Consumer grep:** 86 hits in total. Production callers: 2, both unchanged (`tip-integration.service.ts:927`, `result-prms-sync.controller.ts:190`). Integration callers: `result-prms-sync-claim-concurrency.integration-spec.ts:241-242` and `tip-prms-push.integration-spec.ts:320,359,386`.
- **Red at baseline:** interface field added, read unchanged → `Expected: 77 / Received: 5`. The throwing-getter test failed with `request-scoped user read in background`. The first try without the field was a TS2353 compile error, recorded as not-a-red.
- **Falsifier:** read reverted → both discriminating tests red again; restored.
- **Implementer verification:**
  - `npm test -- --silent`: 554 suites / 7163 tests passed.
  - eslint clean.
  - build green.
- **Evidence re-run (Leader, inline): VERIFIED.**
  - `npx jest src/domain/entities/result-prms-sync src/domain/tools/tip-integration --silent`: 17 suites / 385 tests passed.
  - `npm run test:integration -- tip-prms-push`: 6/6 passed.
  - eslint exit 0; build exit 0.
  - `grep this.currentUser`: one read at `:252`.
- **Reviewer (akili-reviewer, opus, fresh): PASS.** *"The T-03 change matches design.md §3.1 word for word."* The Reviewer independently confirmed:
  - `currentUser` appears only at `:243` (constructor) and `:252`.
  - No injected collaborator uses `CurrentUserUtil` or `REQUEST`.
- **ADVISORY (recorded, non-gating):**
  - **Reliability:** `??` treats `null` as absent.
  - **Readability:** the throwing-getter test could also assert settle/staff lookup.
  - **Risk:** `ResultPrmsSyncService` injects REQUEST-scoped `CurrentUserUtil`, so Nest makes it request-scoped. The background call runs on the finished request's instance.
- **Forward pointers → T-04** (carry in the brief, `[advisory-grade]`; both sit inside T-04's own R-PAS-004 clause):
  - (1) The trigger must not call `sync()` with a null/undefined `actingUserId`.
  - (2) Confirm that nothing else on the request-scoped `ResultPrmsSyncService` instance depends on the request being alive when `sync()` runs un-awaited.
- **spawns:** Implementer `not reported by host` (14 calls, 126k tokens), ended complete; Reviewer `not reported by host`, ended complete.
- **Running totals:** tasks 3/9; LOC ≈ 510 (T-03: 70 ins / 1 del) of ~800; review rounds 4/11. Within budget.
- **Gate:** auto-approved (pre-approved for routine progress).

