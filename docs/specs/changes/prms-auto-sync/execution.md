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

### T-04 — `PrmsAutoSyncTrigger` service

- **Date:** 2026-12-03 · **Status:** PASS (attempt 1)
- **Requirements:** R-PAS-001 ("Auto-push resolves the version itself"); R-PAS-002/003 (no log row on skip); R-PAS-004 (no unhandled rejection); NFR-PAS-001, 002, 003
- **Implementer:** fresh Claude `akili-implementer` (sonnet). Effort **xhigh**. Skills: `nestjs-expert`, `tdd`, `error-handling-patterns` (the task defaults).
- **Files changed:**
  - `prms-auto-sync.trigger.ts` (new)
  - `prms-auto-sync.trigger.spec.ts` (new, 15 tests)
  - `result-prms-sync.module.ts` (provide + export)
  - `result-prms-sync.module.spec.ts`
- **Behaviour:**
  - Skip order: null `actingUserId` (`no_acting_user`, `[advisory-grade]` item 1) → `savedRowIsVersion === false` (`live_row`) → version lookup (`no_version`) → `loadGateSnapshot` + `evaluateSyncGate` (skip with the entry id) → `has_contribution` (`no_contribution`).
  - When nothing skips, it calls `void sync(versionId, { actingUserId }).catch(→ LoggerUtil._error)` and returns `true`.
  - The whole body is wrapped. Any error is logged as `failed(pre-flight)` and the trigger returns `false`.
- **Implementer decision:** `ORDER BY result_id DESC LIMIT 1` on the version lookup. It is not in the spec. If two active versions ever coexist, the newest one wins. Both reviewers judged it harmless.
- **Red run:** `predicted — greenfield artifact`. The falsifiers were applied to the finished code:
  - **(a)** `sync(11, …)`: `Expected: 987, + Received: 11` — 1 failed. The first attempt used `sed`, which failed on a bad flag; it was a no-op, was discarded, and was redone with a Python edit.
  - **(b)** await on `sync`: `thrown: "Exceeded timeout of 5000 ms for a test."` on the never-settles case. The mock is `new Promise(() => {})`.
  - **(c)** pre-flight removed: 7 failed (five gate refusals, `has_contribution` false, no alignment row), each `Expected: false / Received: true`.
    - **Deviation from the task text:** (c) goes red because `sync` gets started. It does not go red on `insertRefusedByStar`, because the `sync` mock cannot write a row.
    - **Reviewer ruling:** the property is proven, since in production the only skip-path writer is `sync()`. The `insertRefusedByStar` not-called asserts are non-discriminating guards.
- **Advisory item 2 finding:** nothing on the background `sync()` path needs the request alive.
  - `CurrentUserUtil` is read only at `service.ts:252`, which short-circuits on `actingUserId`.
  - Reviewer B closed the remaining gaps:
    - `AppConfigService` (request-scoped) is used only through `getEnv`, which is a repository read.
    - `HttpService` is default-scope.
    - Request-scoped instances stay alive through the promise closure.
- **Implementer verification:**
  - `npm test -- --silent`: 555 suites / 7178 tests passed.
  - `npx eslint` (4 files): exit 0.
  - `npm run build`: green.
- **Evidence re-run (Leader, inline): VERIFIED.**
  - `npx jest src/domain/entities/result-prms-sync --silent`: 12 suites / 256 tests passed.
  - `npx eslint` (4 files): exit 0.
  - `npm run build`: exit 0.
- **Reviewers:** parallel lens mode (effort xhigh). Both `akili-reviewer` (opus), fresh contexts.
  - **A — conformance + reliability/resilience: PASS.** *"The code follows design.md §5.1 steps 1–7 in order, and each step does the job its clause assigns … The tests do discriminate."*
  - **B — conformance + risk (SQL/data/DI): PASS.**
    - *"Both queries are bound with parameters, every table and column they name exists, the year column is correct, and there is no DI cycle."*
    - P-12 holds.
    - T-05 and T-06 consumers are already request-scoped.
- **ADVISORY (recorded, non-gating; not absorbed into the task — see "Advisory Never Becomes A Task"):**
  - **A-1 (reliability):** the `.catch` handler can itself throw if `String(error)` throws (e.g. a null-prototype rejection value). That would be an unhandled rejection. Not reachable from the real engine; every rejection traced is an `Error` subclass.
  - **A-2 (test honesty):** the `insertRefusedByStar` not-called asserts cannot fail. The `expect(CALLER_ROW_ID).not.toBe(VERSION_ID)` line compares two constants.
  - **A-3 (reliability):** the `unhandledRejection` listener in the rejection test is not what makes it discriminate; the `errorSpy` assertion is.
  - **B-1 (risk, KZ-001 class):** the NULL-platform SQL assertion does not pin the parentheses. A future edit that removes them would keep the suite green and could push the wrong result. The fix is to assert `/\(r\.platform_code = 'STAR' OR r\.platform_code IS NULL\)/`.
  - **B-2 (risk):** the order of the code/year predicates relative to their parameters is not asserted.
  - **B-3:** ORDER BY recorded above as an implementer decision.
- **Forward pointers:**
  - **→ T-05, T-06:** the trigger is implicitly request-scoped (it depends on `ResultPrmsSyncService` → `CurrentUserUtil`). Inject it **only** into consumers that are already request-scoped: `ResultStatusWorkflowService` and `BilateralController`. Never inject it into `BilateralService` or any other singleton.
  - **→ T-06:** the DI test must prove `BilateralService` stays singleton.
- **spawns:**
  - Implementer `not reported by host` (26 calls, 141k tokens), ended complete.
  - Reviewer A `not reported by host` (11 calls, 76k tokens), ended complete.
  - Reviewer B `not reported by host`, ended complete.
- **Running totals (budget):** tasks 4/9; LOC ≈ 865 (T-04: 353 ins / 1 del) against ~800; review rounds 6/11 (T-04 counted 2 for the parallel lenses). **BUDGET TRIPWIRE CROSSED on LOC** — see the block below.
- **Gate:** auto-approved (pre-approved for routine progress).

## Budget tripwire: after T-04 (2026-12-03)

| Measure | Budget (design §13) | Actual after T-04 | Remaining tasks |
|---|---|---|---|
| Tasks | 9 | 4 done | T-05, T-06 (server), T-07, T-08 (client), T-09 (HITL) |
| LOC incl. tests | ~800 (server ~500, client ~300) | **≈ 865, all server** (T-01 ≈ 330, T-02 ≈ 110, T-03 ≈ 71, T-04 ≈ 354) | estimate for T-05 + T-06 ≈ 200–300 more server; client ~300 |
| Review rounds | 11 | 6 | — |

- **Delta:** server LOC is about 865 against ~500 budgeted, which is +73% with two server tasks still to go.
- **Projected total:** roughly 1,350–1,450 LOC.
- **Cause:**
  - T-01 repaired a stale `prms-sync.e2e-spec.ts`, about 180 LOC of the e2e diff. The file was broken before this spec (a dropped `result_id` column, no `report_year_id` seeding, a lifted Innovation Use rule).
  - T-04's spec runs to 15 tests, about 250 LOC, because the plan required one case per skip reason.
  - Production code is small: under 150 LOC across the four tasks.
- **Execution stopped here for the owner**, per `/akili-execute` Step 2.4: *"No mandate widens pre-approval: an owner brief that says 'never stop' or 'treat every gate as approved' pre-approves routine gates only."* The tripwire is never logged auto-approved.

- **Owner decision (2026-12-03, at the tripwire gate):** *"Continue, raise budget"*. The new budget is **~1,450 LOC incl. tests** and **~15 review rounds**. Keep the two-PR split (server, client). Execution resumes at T-05.

### T-05 — Approval hook in workflow `changeStatus`

- **Date:** 2026-12-03 · **Status:** PASS (attempt 1)
- **Requirements:** R-PAS-002 (all four scenarios; "AND IT MUST start only after commit"); R-PAS-004
- **Implementer:** fresh Claude `akili-implementer` (sonnet), effort high, skills `nestjs-expert` and `tdd` (task defaults).
- **Files changed** (all under `src/domain/entities/result-status-workflow/`):
  - `result-status-workflow.service.ts`: injects `PrmsAutoSyncTrigger`. After the transaction resolves, if `toStatusId === ResultStatusEnum.APPROVED`, it reads `currentUserUtil.user_id`, then awaits `triggerAfterCommit`. It returns `{ prms_sync_triggered }` for every transition.
  - `result-status-workflow.module.ts`: imports `ResultPrmsSyncModule`.
  - `result-status-workflow.controller.ts`: adds a Swagger `@ApiResponse`.
  - `result-status-workflow.service.spec.ts`: 5 new tests, using a deferred transaction stub.
- **Red at baseline** (4 failed; the throws case is a guard and passed):
  - order: `Expected: {"prms_sync_triggered": true}  Received: undefined`
  - args: `Number of calls: 0`
  - non-Approved: `Received: undefined`
  - trigger-false: `Received: undefined`
- **Falsifiers:**
  - **(1) Trigger moved inside the callback:** `Expected number of calls: 0  Received number of calls: 1` at the pre-release `not.toHaveBeenCalled()`.
  - **(2) `if (true)`:** the non-Approved test failed (✕ observed). **The verbatim expected/received was not captured.** Reviewer ruling: the evidence is adequate, because every way that test can fail traces back to the removed condition. This is a gap in the record, not in the evidence. A first `sed` attempt was a no-op and was discarded.
  - Both falsifiers were restored.
- **DI:**
  - No cycle and no `forwardRef`.
  - The trigger is injected only into the request-scoped `ResultStatusWorkflowService`, which follows T-04's forward pointer.
  - `ResultOicrModule` now pulls in `ResultPrmsSyncModule` transitively. Its scope is unchanged.
- **Implementer verification:**
  - `npm test -- --silent`: 555 suites / 7183 tests passed.
  - `npx eslint`: clean after `prettier --write`.
  - `npm run build`: exit 0.
- **Evidence re-run (Leader, inline): VERIFIED.**
  - `npx jest src/domain/entities/result-status-workflow src/domain/entities/result-prms-sync --silent`: 18 suites / 360 tests passed.
  - `npm run test:e2e -- prms-sync`: 7/7 passed. This boots the real `AppModule`, which closes the Implementer's "boot not exercised" gap (the KZ-017 class).
  - eslint: exit 0.
  - build: exit 0.
- **Reviewer (akili-reviewer, opus, fresh): PASS.**
  - *"The approval hook in `changeStatus` … matches design.md §5.2."*
  - Every early exit throws, so "every transition" returns `{ prms_sync_triggered }`.
  - The user id is read before the await.
  - `result` is the loaded row, not mutated in the workflow folder.
  - The response waits only on the trigger's pre-flight.
- **ADVISORY (recorded, non-gating):**
  - **Reliability:** there is no call-site guard. A future trigger that throws would turn a committed approval into a 500. A local `.catch(() => false)` or a rejecting-stub test would pin the contract.
  - **Resilience:** approval latency now includes up to 3 pre-flight reads. Accepted by §5.2.
  - **Risk:** the transitive module import has no scope change.
  - **Scope note:** OICR approval (status 10) does not push, which is consistent with P-1.
- **spawns:**
  - Implementer `not reported by host` (18 calls, 123k tokens), ended complete.
  - Reviewer `not reported by host`, ended complete.
- **Running totals (budget, raised by owner to ~1,450 LOC and ~15 rounds):** tasks 5/9; LOC ≈ 1,020 (T-05: 154 ins / 2 del); review rounds 7. Within the raised budget.
- **Gate:** auto-approved (pre-approved for routine progress).

### T-06 — Save hook in `BilateralController.updateAlignment`

- **Date:** 2026-12-03 · **Status:** PASS (attempt 2)
- **Requirements:** R-PAS-003 (four save scenarios); R-PAS-004
- **Skills:** `nestjs-expert`, `tdd` (task defaults) · **Effort:** xhigh (attempt 1); held xhigh for attempt 2 (**effort ceiling: held xhigh**). The owner's standing rule keeps the same worker through FAIL, so there is no tier escalation.

#### Attempt 1

- **Implementer:** fresh Claude `akili-implementer` (sonnet).
- **Files changed** (all under `src/domain/entities/bilateral/`):
  - `bilateral.controller.ts`: injects the trigger; hook after the service resolves; local `.catch(() => false)`; PATCH Swagger type `UpdateAlignmentResponse`.
  - `bilateral.module.ts`: imports `ResultPrmsSyncModule`.
  - `dto/update-pool-funding-alignment.dto.ts`: `UpdateAlignmentResponse extends AlignmentResponse` with optional `prms_sync_triggered`.
  - `bilateral.controller.spec.ts`: 8 new tests; the existing PATCH Swagger test adapted to `prototype instanceof AlignmentResponse`.
  - `bilateral.service.scope.spec.ts`: new.
  - `bilateral.service.ts`: untouched.
- **Findings:**
  - The controller was already request-scoped (it injects `ResultsUtil` → `@Inject(REQUEST)`), so the trigger adds no scope change.
  - The user id `request.user?.sec_user_id` on `RequestWithUser` matches the design.
  - The code comes from `row.result_official_code` (a number), not `resultsUtil.resultCode` (a string).
- **Red at baseline:** 6 failed. The version case was 0 calls against 1; the live case `Number of calls: 0`; order received only `"service"`; the false and rejecting cases were missing the field; Swagger was missing `:prms_sync_triggered`. The singleton test was green at baseline.
- **Falsifiers:**
  - (1) `currentUserUtil: CurrentUserUtil` added to the `BilateralService` constructor → scope spec identity failure. Restored, git-clean.
  - (2) Field spread inside `buildAlignment` (a first TS2353 compile error was not counted) → `bilateral.service.spec.ts` › getAlignment deep-equal `+ "prms_sync_triggered": false`. Restored.
- **Implementer verification:** `npm test -- --silent` 556 suites / 7193 tests; eslint clean; build exit 0.
- **Evidence re-run (Leader, inline): VERIFIED.**
  - `npx jest src/domain/entities/bilateral src/domain/entities/result-prms-sync --silent`: 35 suites / 747 tests passed.
  - `npm run test:e2e -- prms-sync`: 7/7 (real `AppModule` boot; DC-3 PATCHes the alignment).
  - eslint exit 0; build exit 0.
  - `npm run test:e2e -- pooled-funding-monitor.app-boot`: 3 failed, all on its own precondition guard `refusing: <db>.results holds N rows` (it requires an empty scratch DB). This is an environment precondition, not T-06; the Reviewer agrees.
- **Reviewer (akili-reviewer, opus, fresh): FAIL** (verbatim):
  > 1. **Discovered Issue:** `bilateral.service.scope.spec.ts` gives every constructor parameter except a fixed list (`[CurrentUserUtil, ResultsUtil]`) a stub of `{ provide: t, useValue: {} }`. In Nest a value provider is always static. So any new parameter not on that list resolves as a singleton, whatever the real class depends on.
  >    - **Failure scenario:** someone adds `private readonly trigger: PrmsAutoSyncTrigger` to the `BilateralService` constructor. The trigger is request-scoped through `ResultPrmsSyncService`. Test 1 stubs the trigger with `{}`, so `get`, `resolve` and `resolve` still return the same instance: green. Test 2 checks only the two listed classes: green. In production `BilateralService` becomes REQUEST-scoped and breaks the non-request consumers listed in P-18.
  >    - The implementer's falsifier worked only because it used `CurrentUserUtil`, one of the two hard-coded classes … I reasoned this from Nest's value-provider semantics; I cannot run code, so I have not seen this red myself (KZ-014).
  >    - **Violated Rule:** tasks.md T-06 **Falsifier** "inject the trigger into `BilateralService` instead → the singleton test goes red"; **Disqualifier** "a mocked module where everything is a plain object cannot show scope changes… must build the real Nest testing module for `BilateralModule`'s providers"; **Done criteria** "falsifiers observed".
  >    - **Remediation Suggestion:** make the test judge the scope of the real dependency tree. (a) Compile `Test.createTestingModule({ imports: [BilateralModule] })`, override only the infrastructure leaves (`DataSource`, TypeORM repositories, transport clients) with `overrideProvider`, then assert `moduleRef.get(BilateralService)` does not throw and returns the same instance across two `resolve` calls. Or (b) add to the existing `prms-sync` e2e, which boots the real `AppModule`, an assertion that `app.get(BilateralService)` resolves statically. Then observe falsifier 1 exactly as worded (inject `PrmsAutoSyncTrigger`) going red, and record the output.
- **ADVISORY:**
  - **Risk:** the PATCH `@ApiResponse` description still says "Response ≡ GET for the same state (R-BIL-096)", which is now false for PATCH.
  - **Reliability:** `bigint` `result_official_code` may arrive as a string; it is safe here because it is a bound param.
  - **Readability:** the redundant `.catch` stays.
  - **Audit focus 2–4 all pass:** GET is unchanged at runtime; no committed save path returns 500; `savedRowIsVersion` comes from the row the save was written to.
- **Leader adjudication:** in scope. The task's own falsifier, worded "inject the trigger", was never observed, and the test cannot observe it. This is the FAIL that `Review: full` exists for. Remediation is left to the Implementer: option (a), option (b), or both.

#### Attempt 2

- **Implementer:** the same Claude context, resumed by message (the worker was kept through the FAIL). Effort xhigh (held at the ceiling). Skills: `nestjs-expert`, `tdd`, plus `systematic-debugging` (added).
- **Files changed:**
  - `bilateral.service.scope.spec.ts`: rewritten.
  - `bilateral.controller.ts`: PATCH `@ApiResponse` description phrase only (`[advisory-grade]`).
  - The other T-06 files are unchanged since attempt 1. `bilateral.service.ts` is untouched. The temporary probe specs were deleted.
- **Scope-spec design (option a, hybrid):**
  - Builds `Test.createTestingModule({ imports: [InertDatabaseModule, GlobalUtilsModule, SocketModule, BilateralModule] })`.
  - Everything is real except `DataSource` and `EntityManager`, which are inert deep Proxies.
  - Reads `BilateralService`'s direct dependency wrappers (`INSTANCE_METADATA_SYMBOL`) and checks each with Nest's own `isDependencyTreeStatic()`.
  - Fails on any non-static direct dependency outside an allow-list of 4 pre-existing handlers.
  - A vacuity guard asserts that the dependency list was actually read.
  - Option (b), an assertion in the AppModule e2e, was rejected: the unit test already exercises the real tree and runs under `npm test`.
- **Finding (Implementer, verified at source by the Reviewer): the P-18 premise is false today.** `BilateralService` is already transitively request-scoped at baseline.
  - Its four direct handler dependencies (`CapacitySharing…`, `InnovationDevelopment…`, `KnowledgeProduct…`, `PolicyChangeBilateralIndicatorTypeHandler`) inject services that inject REQUEST-scoped `CurrentUserUtil`: `result-capacity-sharing.service.ts:62`, `result-innovation-dev.service.ts:52`, `result-knowledge-product.service.ts:16`, `result-policy-change.service.ts:41`.
  - A plain "is singleton" assertion therefore cannot pass against today's tree. The test pins the defensible invariant instead: **no NEW request-scoped edge into `BilateralService`**.
- **Falsifiers:**
  - (1) **Exactly as worded:** `private readonly prmsAutoSyncTrigger: PrmsAutoSyncTrigger` was added. Grep confirmed it at `:54` and `:183`. There was no DI cycle and no boot error. Result:
    `✕ no direct dependency is request-scoped except the pre-existing handlers … - Array [] + Array [ "PrmsAutoSyncTrigger", ]`
    Restored; the service is git-clean and `grep -c` returns 0.
  - (1b) The `CurrentUserUtil` variant gave `+ Array [ "CurrentUserUtil", ]`. Restored.
  - (2) The `buildAlignment` falsifier from attempt 1 still stands.
- **Implementer verification:** `npm test -- --silent` gave 556 suites / 7193 tests; eslint clean; build exit 0.
- **Evidence re-run (Leader, inline): VERIFIED.**
  - `npx jest src/domain/entities/bilateral src/domain/entities/result-prms-sync --silent`: 35 suites / 747 tests passed.
  - Scope spec alone: 2/2 passed.
  - eslint exit 0; build exit 0; no leftover probe files.
- **Reviewer (akili-reviewer, opus, same context as attempt 1): PASS.**
  - *"The rework closes my attempt-1 issue. Nest now compiles the real `BilateralModule` … and Nest itself judges scope with `isDependencyTreeStatic()`."*
  - The P-18 finding was confirmed at source.
  - The allow-list is a legitimate narrowing: scope is binary, so a new edge inside an already non-static handler cannot change `BilateralService`'s scope.
  - DD-7 still holds.
  - The inert Proxy cannot mask scope, because scope comes from metadata.
  - *"This is a spec tension for the owner, not a T-06 defect."*
- **ADVISORY:**
  - **Risk:** amend P-18 and the T-06 test wording. Ask the owner whether the `bilateral.service.ts:147-157` header and the v2/results breakage it predicts need their own ticket.
  - **Readability:** the controller comment "singleton by design, P-18" repeats the false premise. Reword it after the owner rules.
  - **Reliability:** this depends on Nest internals. The vacuity guard fails loudly on a Nest upgrade.
- **Final status:** **PASS** on attempt 2 (1 FAIL consumed).
- **Requirements covered:** R-PAS-003 (save on version → trigger with `savedRowIsVersion: true`; live → `false`; not Approved/incomplete → skipped by the trigger's gate); R-PAS-004 (a rejecting trigger leaves the response with `false`, never a 500).
- **Decisions made:**
  - `systematic-debugging` was added on attempt 2.
  - Remediation option (a) was chosen.
  - **Spec tension raised to the owner at this gate** (P-18 / T-06 wording; see below).
- **spawns:**
  - Implementer: `not reported by host` (attempt 1: 26 calls / 141k tokens; attempt 2: 24 calls / 181k tokens), ended complete.
  - Reviewer: `not reported by host` (attempt 1: 11 calls / 80k tokens, ended fail; attempt 2: ended complete).
- **Running totals (raised budget ~1,450 LOC / ~15 rounds):** tasks 6/9; LOC ≈ 1,365 (T-06: 330 ins / 17 del); review rounds 9. Within the raised budget, but close to the LOC ceiling with the two client tasks still to go.
- **Gate:** spec tension stop (see below), not auto-approved.

## Spec tension + budget gate: after T-06 (2026-12-03)

- **Owner decision on P-18:** *"Amend + open ticket"*.
- **Execute-time spec edits (each states what is actually true and does not change any approved requirement):**
  - `design.md` §15 **P-18** now reads: "must not gain a **new** request-scoped dependency". It is already transitively request-scoped through 4 indicator handlers.
  - The correction-closure sweep removed every stale "singleton" claim in `design.md`: §1, the §3 sequence note, §3.1 save-hook row, §5.3, §10 Bilateral bullet and §15 blast-radius line.
  - `tasks.md` T-06 Tests, Falsifier, Red run and Disqualifier now say "scope test" / "no new request-scoped direct dependency".
  - **RB-3** was added to the `tasks.md` risks log. It tracks the stale `bilateral.service.ts:147-157` header and whether the v2/results breakage that header predicts is really happening, as a follow-up outside this spec.
  - These sections will be carried to the next Reviewer as named conformance checks.
- **Owner decision on budget:** *"Continue, ~1,800 LOC"*. The budget is raised to **~1,800 LOC / ~19 review rounds**. Running: ≈ 1,365 LOC, 9 rounds. Execution continues with T-07.
- **Not yet done (owner-approved, needs the owner):** opening the RB-3 ticket in Jira. Nothing was created automatically.

### T-07 — Client: trigger flag, confirmation copy, land on the version

- **Date:** 2026-12-03 · **Status:** PASS (attempt 1) · **Not committed yet.** The owner's standing rule is no commit of a UI change before they approve it visually.
- **Requirements:** R-PAS-006 (all three scenarios); R-PAS-003 "Sidebar Approve lands on the version"; NFR-PAS-005 (copy reuses the existing alert and toast; a11y check at HITL)
- **Implementer:** fresh Claude `akili-implementer` (sonnet). Effort medium. Skills `angular-developer` and `ui-ux-pro-max` (task defaults).
- **Files changed** (`client/research-indicators/src/app/`):
  - new `shared/services/post-approval-navigation.service.ts` (+ spec)
  - `shared/interfaces/patch_submit-result.interface.ts` and `shared/interfaces/bilateral/pool-funding-alignment.interface.ts` (`prms_sync_triggered?`)
  - `shared/services/bilateral.service.ts` (+ spec): `prmsAutoSyncTriggered = signal<number|null>(null)` and `markPrmsAutoSyncTriggered()`
  - `submit-result-content.component.ts` (+ spec)
  - `result-sidebar.component.ts` (+ spec)
  - `pool-funding-alignment.component.ts` (+ spec)
- **Consumer grep:** 129 hits. No third approval surface exists, consistent with P-13. The other sections' `Saved` / `Data saved successfully` toasts were left untouched.
- **Decisions / deviations:**
  - **Signal type:** the signal holds an epoch-ms timestamp, not a boolean. T-08 needs to stop on "a settled last attempt newer than the trigger time" (§7), and a boolean would not re-fire on a second trigger. The Reviewer ruled this a legitimate narrowing of §3.1, which only says "a signal".
  - **Helper:** the modal calls `run(status === 6)` and the sidebar calls `run(true)`. The Reviewer compared the helper line by line and found the behaviour identical for every status. The one difference is that `statusId === 6` is now read before the first navigate. No sequence makes that differ.
- **Red at baseline: process deviation.** The red was observed **after** the code was written. The 6 tracked source files were reverted with `git checkout`, the 4 touched specs were run, and the code was restored from a backup (restore verified). Six new T-07 tests failed:
  - bilateral `markPrmsAutoSyncTriggered`
  - pool-funding flag-true toast
  - sidebar flag-true toast
  - sidebar lands on newest version
  - sidebar signal before navigate
  - modal flag-true alert
  
  The Reviewer counts this as a red under K-004/KZ-014: the tests were seen failing against HEAD's source. Only the order deviates from "step 1".
- **Falsifiers:**
  - (1) `!prmsSyncTriggered` in `showReviewConfirmation`: 4 failed (the true case, and the false, absent and no-data cases). Restored.
  - (2) Sidebar `await this.postApprovalNavigation.run(true);` removed (grep count 1 → 0): 2 failed ("lands on the newest version…", "sets the trigger signal before router.navigate"). Restored (grep count back to 1).
- **Implementer verification:**
  - full client `npm test -- --silent`: 436 suites / 10279 tests passed
  - `tsc -p tsconfig.spec.json`: the normalized error set is identical before and after
  - `npm run lint -- --quiet`: clean
  - `npm run build`: complete (warnings pre-existing)
- **Evidence re-run (Leader, inline): VERIFIED.**
  - `npx jest --coverage=false` on the 5 touched specs: 5 suites / 651 tests passed
  - `npm run lint -- --quiet`: "All files pass linting."
  - `npm run build`: "Application bundle generation complete."
- **Reviewer (akili-reviewer, opus, fresh): PASS.**
  - *"The copy … is exact on all three surfaces in all three flag states."*
  - Modal parity was confirmed line by line.
  - The signal is set before navigation (`invocationCallOrder`).
  - The disqualifier is met: the flags come through the mocked API responses.
  - Execute-time spec edits (P-18 amendment, singleton removals): this diff relies on none of them.
- **ADVISORY (recorded, non-gating):**
  - **Reliability:** `currentPath` is captured before the 100 ms wait. A tab switch inside that window lands the user back on the old tab with `?version`. This is pre-existing in the modal and now inherited by the sidebar.
  - **Reliability:** a `GET_Versions` throw after a successful approval rejects `approveResult` without handling it. This is pre-existing in the modal.
  - **Readability:** the sidebar flag-true copy test does not also check the signal (another test covers it).
- **spawns:** Implementer `not reported by host` (36 calls, 162k tokens), ended complete. Reviewer `not reported by host`, ended complete.
- **Running totals (budget ~1,800 LOC / ~19 rounds):** tasks 7/9; LOC ≈ 1,705 (T-07: 309 ins / 30 del); review rounds 10. Within budget.
- **Gate:** auto-approved for progress. **The commit is held for the owner's visual check.**

### T-08: Client admin-only Sync button with version rule + bounded status refresh

- **Date:** 2026-12-03 · **Status:** PASS (attempt 2). Not committed; the visual-approval hold applies.
- **Requirements:** R-PAS-005 ("Button visibility", "Admin on the live row"); R-PAS-007
- **Skills:** `angular-developer`, `ui-ux-pro-max` (task defaults), plus `tdd` (added because of the timer logic). **Effort:** high (attempt 1), then xhigh (attempt 2).

#### Attempt 1

- **Implementer:** a fresh Claude `akili-implementer` (sonnet).
- **Files changed:** `result-sidebar.component.{ts,html,spec.ts}`, `shared/interfaces/prms-push-status.interface.ts` (`PrmsSyncLastAttempt`, optional `last_attempt`).
- **Diff isolation:** T-08's diff was taken against a snapshot tree of T-07's state (`git write-tree` on a temporary index, tree `0e720547`), because T-07 is uncommitted.
- **Status-field finding:** the server's `GET prms-sync` already returns `last_attempt { outcome, created_at, … }` (`result-prms-sync-status.reader.ts` `mapLastAttempt`). The client interface was extended to match.
- **Red at baseline:** observed **before** any production code. 8 tests were red:
  - non-admin: button present
  - live-row disabled: `Expected: true Received: false`
  - version enable: `Expected false Received true`
  - refresh tests: `Received number of calls: 0`
  - destroy: `Expected 1 Received 0`
- **Falsifiers:**
  - (1) `roles.isAdmin() &&` removed → the non-admin test goes red.
  - (2) 8-cap removed → `Expected 8, Received 25`, `Expected 8, Received 24`, `Expected 14, Received 30`.
  - (3) early stop removed → `Expected 2, Received 8`.
  - All three restored and diff-checked.
- **Implementer verification:**
  - full client: 436 suites / 10291 tests
  - tsc spec set unchanged
  - lint clean
  - build OK
- **Evidence re-run (Leader, inline): VERIFIED.**
  - sidebar spec: 206/206 passed
  - `npm run lint -- --quiet`: "All files pass linting."
  - `npm run build`: complete
- **Reviewer (akili-reviewer, opus, fresh): FAIL** (verbatim):
  > 1. **Discovered Issue:** In `restartPrmsRefresh` (`result-sidebar.component.ts`), the `setInterval` callback does `tries++` and fires the requests every time. `stopPrmsRefresh()` runs only inside `.then(...)` after `refreshPrmsAfterAutoSync` resolves. So the cap depends on how fast the requests answer, not on the clock.
  >    - **Failure scenario (reachable):** after an approval, the Normalizer push keeps the server busy. Each status, history and alignment read takes about 12 s. The interval keeps firing every 5 s, so ticks 9, 10, 11 and so on start before tick 8 resolves. The result is 10 or more rounds of 3 requests each, running past 40 s. If one request hangs (ApiService `GET_PrmsPushStatus` / `TP.get` sets no client timeout), the refresh only ends when the browser itself drops the request. Until then it polls with no limit.
  >    - **Test gap (KZ-017):** every refresh spec uses mocks that resolve at once. That setup cannot reach this case, so "stops at 8" is green only when requests are fast.
  >    - **Violated Rule:** `requirements.md` R-PAS-007: "every 5 s, up to 40 s" and "BUT it must NOT poll indefinitely: refresh stops after the window". Also `design.md` §7 row 5: "every 5 s for up to 40 s (8 tries)".
  >    - **Remediation Suggestion:** Enforce the cap inside the interval callback: `if (++tries >= MAX) clearInterval(...)` before firing the 8th tick's requests, and never fire a 9th. Keep the early stop in `.then`, guarded by `run`. Optionally skip a tick while the previous one is still running. Add a fake-timer spec where `GET_PrmsPushStatus` returns a promise that never resolves, and assert exactly 8 calls after 120 s.
- **ADVISORY (recorded):**
  - **Risk / spec gap:** after an auto-push ends REJECTED_BY_PRMS, TRANSPORT_FAILED or REFUSED_BY_STAR, nothing on screen changes. The card renders only the history, history only gets ACCEPTED rows, and `prmsLastAttempt` is private. So the "visible only through the status" path (JD N-3) has no UI. This is **raised to the owner** as a product question; it is not absorbed into this task.
  - **Reliability:**
    - Quiet calls share a generation number, so out-of-order quiet responses can overwrite newer data.
    - Each tick re-reads the result id, so navigating to another result within 40 s polls the wrong result.
  - **Risk:** `?version=` with an empty value gives `''`, so `isViewingVersion` is true. The button is then enabled and the server answers 409 `must_be_version`.
  - **Version rule:** the version comes from the same `version` param the server reads.
  - **Spec changes:** the outer `beforeEach` now emits a version. No test the Reviewer read lost its falsifier; not every count-based test was checked.
- **Leader adjudication:**
  - The cap defect is in scope; this attempt fails.
  - Two advisories are carried into attempt 2 as `[advisory-grade]` items, because each is a reachable breach of an approved clause in T-08's own new code:
    - empty `?version=` enables the button and then returns 409, which is exactly R-PAS-005 *"BUT it must NOT stay enabled and then fail with the `must_be_version` 409"*;
    - per-tick result-id re-read polls the wrong result, which breaks R-PAS-007's window semantics.
  - The quiet-generation race and the failure-visibility gap are **not** carried; they are recorded only.

#### Attempt 2


## Branch restored without `dev` (2026-12-03)

- **Problem:** the branch carried `b2f541386` *"Merge branch 'refs/heads/dev' into AC-1829…"* (reflog: `merge refs/heads/dev`, 2026-12-03 10:38). That merge brought in 382 dev-only commits. It predates this execution run and was wrongly recorded in `requirements.md` and in memory as an owner decision. **Owner ruling:** `dev` is a terminal branch, nothing flows out of it, and the merge was a catastrophic error. The merge had not been pushed; `origin/AC-1829…` was at `94736f1ca`.
- **Dependency:** the owner landed `fix/prevent-prms-resubmission-during-active-review` (`prms-pending-review-lock`, which carries `prms_resubmittable`) into `staging`. Verified: `origin/staging` now holds 5 `prms_resubmittable` files and contains that branch, and `origin/staging` has no dev merges.
- **Restore:**
  - The old branch was kept as `backup/AC-1829-with-dev-merge` (`2001511d9`).
  - The branch was reset to `origin/staging` (`999b769b6`).
  - The 13 spec commits were cherry-picked (`git rev-list --reverse --no-merges HEAD ^origin/staging ^origin/dev`): the proposal, requirements/design, the JD round, tasks, T-01…T-06 and the docs commits. New tip: `2044abad6`.
  - The uncommitted T-07/T-08 work was re-applied from a saved patch. The tagged stash failed on intent-to-add entries, and the patch, saved before the reset, was the recovery path.
- **Verification:**
  - 13 commits on top of `origin/staging`, **0 merges**, **0 commits reachable from `origin/dev`**, and `b2f541386` is not an ancestor.
  - Server:
    - `npm test -- --silent`: 468 suites / 5100 tests passed. The counts are lower than with `dev` because staging lacks the dev-only code.
    - `npm run build`: exit 0.
    - `tsc --noEmit -p tsconfig.json`: 0 errors.
    - `npm run test:e2e -- prms-sync`: 7/7 passed.
  - Client:
    - `npm test -- --silent`: 384 suites / 9158 tests passed except 1 suite, `dynamic-title.component.spec.ts`, which reported "Test suite failed to run" with 0 failed tests. It is not touched by this spec and passed when run alone (1/1). This is the known runner flake.
    - `npm run build`: complete.
    - `npm run lint -- --quiet`: clean.
- **Remote:** `94736f1ca` is an ancestor of `origin/staging`, so pushing the restored branch is a fast-forward. No force is needed. Not pushed; the owner pushes.


### T-08: Attempt 2 (continued from the entry above)

- **Implementer:** the same Claude context, resumed by message after the FAIL; the worker was kept. Effort xhigh. Skills: + `systematic-debugging`.
- **Files changed:**
  - `result-sidebar.component.ts`
    - **Cap on the clock:** `tries++` runs in the interval callback. At 8 the timer is cleared *before* that tick's requests go out, so there is never a 9th tick.
    - **Split stop paths:** `clearPrmsRefreshTimer()` is split from `stopPrmsRefresh()`. The 8th tick's reads still land and can still stop the refresh early.
    - **Version check:** `isViewingVersion = !!version()`.
    - **Navigation:** the result id is captured when the refresh starts. If the user navigates away, the refresh stops. Polling the old id would overwrite the new result's card, because the quiet fetches write shared signals.
  - `result-sidebar.component.spec.ts`: 4 new tests.
    - never-resolving status: exactly 8 calls after 120 s
    - 45 s latency: 8 calls
    - empty `?version=`: button disabled, with the off-version tooltip
    - navigation inside the window: no further calls
- **Reds against the attempt-1 code:**
  - never-resolving: `Expected 8 / Received 24`
  - navigation: `Expected 0 / Received 7`
  - empty version: `Expected false / Received true`
  - A 12 s latency fixture passed against the attempt-1 code. It was inert, so it was replaced by a 45 s fixture, which fails with `Expected 8 / Received 10`.
- **Falsifiers** (each grep-confirmed and restored):
  - A, cap moved back into `.then` → `8/24`, `8/10`
  - B, cap removed → 5 tests red
  - C, navigation check made `if (false)` → `0/7`
  - D, `!= null` → `false/true`
- **Not done:** skipping a tick while the previous request is still in flight. The Reviewer called it optional, and overlap is bounded by the 8-tick cap.
- **Implementer verification:**
  - full client: 436 suites / 10295 tests
  - tsc spec set unchanged
  - lint clean
  - build OK
- **Evidence re-run (Leader, inline): VERIFIED.**
  - sidebar spec: 210/210
  - `npm run lint -- --quiet`: "All files pass linting."
  - `npm run build`: complete
  - **Re-verified on the staging-based branch:** client full suite 9158 tests passed. One flaky suite, `dynamic-title`, failed to run in the full suite and passes alone. Build and lint are clean.
- **Reviewer (akili-reviewer, opus, same context as attempt 1): PASS.** *"Attempt 2 fixes the cap issue and both `[advisory-grade]` items, and I found no new spec violation."*
  - The count is exactly 8: the 8th tick still fires its reads.
  - The run token makes stale `.then` callbacks inert.
  - A re-trigger clears the old timer.
  - The effect reads only the trigger signal, inside `untracked`.
  - The Reviewer could not construct a false navigation-stop: `extractNumericId` normalises `"STAR-123"` and `123`.
- **ADVISORY (recorded, non-gating):**
  - **Reliability:** `prmsAutoSyncTriggered` is never reset. A sidebar mounted later on another result re-runs a 40 s window from the stale timestamp: 8 useless polls.
  - **Reliability:** slow responses make ticks overlap, which makes the recorded quiet-generation race more reachable. It stays bounded.
  - **Readability:** a redundant stop after the cap. A comment would help.
- **Final status:** **PASS** on attempt 2 (1 FAIL consumed). **Not committed.** It waits for the owner's visual check, together with T-07.
- **Requirements covered:**
  - R-PAS-005 "Button visibility" and "Admin on the live row" (including the BUT clause, now also for an empty `?version=`).
  - R-PAS-007 (5 s × 8, hard-capped; stops early on a settled newer attempt; no indefinite polling). The failure outcome is visible only through the status, which has no UI (open product question, below).
- **spawns:** Implementer `not reported by host` (attempt 1: 33 calls / 164k tokens; attempt 2: 6 calls / 180k tokens), ended complete. Reviewer `not reported by host` (attempt 1: 14 calls / 89k tokens, ended fail; attempt 2: 7 calls / 120k tokens, ended complete).
- **Running totals:** tasks 8/9. LOC ≈ 2,085 (T-08: 364 ins / 16 del), **over the raised ~1,800 budget by ≈ 285**. Review rounds: 12 of ~19.
  - **Tripwire noted:** the only task left is T-09 (HITL, no code), so no further LOC is expected. It is reported to the owner at this gate. It is not auto-approved.
- **Open for the owner:**
  - (1) Visual check of T-07 and T-08 before the commit.
  - (2) Product question: a failed or refused auto-push is not visible anywhere in the UI.
  - (3) The RB-3 ticket.
  - (4) Delete `backup/AC-1829-with-dev-merge`.

## HITL finding on local + scope amendment (2026-12-03)

- **Owner report (verbatim):** *"si se hizo el auto push el unico problema es que [PRMS sync card] esta informacion no salio me toco refrescar la pagina y el boton de sincronizar antes de refrescar estaba disponible como si pudiera mandar de nuevo el push refresque y ya estaba todo bien"*.
  - Facts gathered: the approval was made from the review modal; the "sent to CGIAR" alert showed; the owner refreshed before 40 s.
- **Leader reading:**
  - (1) The T-08 status refresh did not update the card after a modal approval. It should have, because the push was already accepted by refresh time. Candidate causes are in the modal's navigation sequence; not yet determined.
  - (2) A design gap: during the push (up to 30 s) the status still reads `never_pushed`, so Sync stays enabled.
- **Owner decision:** *"sí, mete el punto 2 en el mismo arreglo"*.
  - Execute-time spec edit: `requirements.md` R-PAS-005 gains the scenario "Push in progress" (owner-approved; a change of meaning, approved by the owner here).
  - New task **T-08b** added to `tasks.md`.
  - The tooltip and in-progress copy are proposed by the Leader and subject to the owner's visual check.

### T-08b: HITL fix (refresh does not show the push; Sync offered while in flight)

- **Date:** 2026-12-03 · **Status:** in progress (checkpoint 1)
- **Skills:** `angular-developer`, `systematic-debugging`, `tdd` · **Effort:** xhigh

#### Attempt 1, spawn 1: `STATUS: CHECKPOINT` (checkpoint 1 of 2; bound: cannot reproduce part 1)

- **Implementer:** fresh Claude `akili-implementer` (sonnet).
- **Part 1 (root cause): not reproduced.**
  - Harness: a real `ResultComponent` template (minus SectionSidebar and SubmissionHistory), a real Router (`result/:id` + child), and real Cache, VersionWatcher, Bilateral, GetMetadata and PostApprovalNavigation services. Only `ApiService` was mocked. The modal sequence ran on fake timers.
  - Result: the URL reaches `?version=2026` and the id stays `STAR-123`. Polls run at 5/10/15 s. With PRMS accepting at 12 s, the card and the hold appear on the first tick after acceptance.
  - All five hypotheses (a–e) were checked at source and disproved in the harness.
  - **Latent server race found:** `settleAttempt(ACCEPTED)` runs before `recordOutboundHistory` (`result-prms-sync.service.ts` ~L388-401). A tick in that gap would see a settled, newer attempt with no history row and stop early without a card.
- **Part 2 (in progress): implemented.**
  - `prmsRefreshActive` plus `prmsSendingToPrms = refreshActive || last_attempt IN_FLIGHT`.
  - The button is disabled and gets `aria-busy` and a spinning icon. `onPrmsSync` has a guard.
  - Tooltip: *"This result is being sent to PRMS."*
  - Status row: `role="status" aria-live="polite"`, spinner icon, `atc-grey-600` text *"Sending to PRMS…"*.
  - A one-interval `setTimeout` after the 8th tick closes the window even if the last read hangs.
  - **Reds seen:** disabled `Expected true / Received false`; tooltip `Expected "This result is being sent to PRMS." / Received ""`; guard `Expected 0 / Received 1`.
  - **Falsifiers, each producing a red:** remove `|| prmsSendingToPrms()` from `[disabled]` → 4 red; remove `prmsRefreshActive.set(true)` → 4 red; flip the per-tick navigation guard → real-router test red.
- **Gates:**
  - Sidebar spec 219/219.
  - Full client suite: 9137 tests passed. Two suites showed 0-failed-test flakes; both pass alone.
  - Lint clean; build OK.
  - tsc: no errors in the appended region. The full normalized-set diff was **not** run.
- **Leader adjudication of the checkpoint:**
  - Part 1 is not reproducible in a high-fidelity harness. The Implementer's most likely explanation: the owner refreshed inside the gap before the first tick after acceptance.
  - **New defect, introduced by part 2 and identified by the Leader:** the early-stop rule `Date.parse(created_at) > triggeredAt` compares the **DB host's clock** (`created_at` is set by MySQL, `timestamp(6) DEFAULT CURRENT_TIMESTAMP(6)`, `1789479131116-createResultPrmsSyncLogTable.ts`) with the **browser's clock** (`Date.now()`). These are different machines; locally the DB is remote. The server also claims the attempt within milliseconds of the response.
    - The ordering is therefore not reliable. When the attempt looks older than the trigger, early stop never fires, and with part 2 "Sending to PRMS…" and the disabled button would persist the full 40 s after the card already shows Pending review. When it looks newer, the settle-before-history race can stop the refresh with no card.
    - **Correction (same entry, before it was acted on):** a first Leader draft said `created_at` had second precision. That is false; the column is `timestamp(6)`. Verified at source before the respawn (KZ-014).
  - Together with the server settle-before-history race, this makes the early-stop rule the weak point.
  - The respawn hardens it inside R-PAS-007 and the amended R-PAS-005 scenario; this is not new scope.

#### Attempt 1, spawn 2

- **Implementer (spawn 2):** fresh Claude `akili-implementer` (sonnet), effort xhigh.
  - **Part A:** new stop rule `prmsPushHasSettled(triggeredAt)`. Stop when (a) `prmsPushStatus().status ∈ {pending_review, approved}` AND `prmsHistory().events.length > 0`, or (b) `last_attempt` is settled with a non-ACCEPTED outcome AND `Date.parse(created_at) >= triggeredAt − PRMS_CLOCK_TOLERANCE_MS` (120 000).
  - **Reds against the old rule:** skew 3 s older → "Sending…" stays; race with 0 events → stops too early; approved + skew → `Expected 1 / Received 8`; REJECTED_BY_PRMS, TRANSPORT_FAILED and REFUSED_BY_STAR at 3 s older → red. The 200 s-old REJECTED case is a guard (green before and after).
  - **Falsifiers:** old rule restored → 6 red. History condition dropped → the race test is red. A first `sed` attempt was a no-op and was discarded.
  - **Gates:** sidebar 226/226; full client 384 suites / 9175 tests; lint clean; build OK; tsc normalized set for the sidebar spec identical before, after and at HEAD (20 pre-existing `TS18048`).
- **Evidence re-run (Leader, inline): VERIFIED.** Sidebar 226/226; `npm run lint -- --quiet` reports "All files pass linting."; build complete. The diff was isolated against a reconstructed T-08 tree (`git apply --cached` of the saved T-07/T-08 patch on HEAD).
- **Reviewer (akili-reviewer, opus, fresh): FAIL** (verbatim):
  > 1. **Discovered Issue:** `prmsSendingToPrms = prmsRefreshActive() || prmsLastAttempt()?.outcome === 'IN_FLIGHT'` has no age bound. On the server, an IN_FLIGHT row that never settles is only moved to UNKNOWN when a **new claim** comes in (`result-prms-sync-log.repository.ts`, the `ageMs > PRMS_IN_FLIGHT_LIVE_WINDOW_MS` branch, 90 s). For an admin, that new claim is the manual Sync click, which shows the AC.5 "verify before re-sending" message (`prmsSyncExpiryMessage`). T-08b now disables that button whenever the last attempt is IN_FLIGHT. The result is a permanent lock: the spinner and "Sending to PRMS…" stay forever, and the recovery path has no UI.
  > - **Violated Rule:** R-PAS-005 "Admin retries" ("the push runs as today", and today an expired claim is resolved by the click). R-PAS-005 "Push in progress" ("…until the attempt settles or the refresh window ends"): an orphaned attempt never settles, so the state has no end.
  > - **Failure scenario (reachable):** the auto-push is a fire-and-forget `void this.syncService.sync(...)`. If the server restarts or deploys within about 30 s of an approval, the claimed row stays IN_FLIGHT. The settle transaction rolling back has also happened before … Every later visit shows a disabled Sync labelled "This result is being sent to PRMS.", and no admin can retry.
  > - **Remediation Suggestion:** treat IN_FLIGHT as in progress only while the attempt is live. For example, `Date.now() - Date.parse(created_at) <= PRMS_IN_FLIGHT_LIVE_WINDOW_MS (90 s) + PRMS_CLOCK_TOLERANCE_MS` … Add a test where an IN_FLIGHT attempt 10 min old leaves Sync enabled, and observe it red first. Record a spec amendment that bounds the "Push in progress" GIVEN to a *live* IN_FLIGHT attempt.
  >
  > RULING — Part 1: reporting "not reproducible" is the correct way to meet the Disqualifier … the R-PAS-007 HITL symptom must be recorded as open and waiting on the owner's capture at T-09. It must not be counted as fixed.
- **ADVISORY:**
  - **Failed path (120 s tolerance):** not reachable while the button is locked.
  - **Hygiene:** the stale T-08 test title, and the T-08 scope line, no longer describe the stop rule.
  - **Non-admins see "Sending to PRMS…":** consistent with R-PAS-007; decision recorded here.
  - **Backstop `setTimeout`:** not cleared on destroy; harmless because of the run token.
- **Leader adjudication:**
  - FAIL accepted. The defect comes from the Leader's own scenario wording.
  - **Execute-time spec edits:**
    - `requirements.md` R-PAS-005 "Push in progress": the GIVEN is narrowed to a **live** `IN_FLIGHT` attempt (younger than `PRMS_IN_FLIGHT_LIVE_WINDOW_MS`), plus a BUT clause saying an older `IN_FLIGHT` never locks Sync. This is a narrowing consistent with the owner-approved intent; it will be shown to the owner at the visual check.
    - `tasks.md` T-08 scope line annotated as superseded by T-08b.
  - **Part 1 is recorded OPEN:** the R-PAS-007 HITL symptom waits on the owner's DevTools capture at T-09. It is not counted as fixed.
  - Rework attempt 2 goes to the same worker (kept through the FAIL). Effort ceiling held at xhigh.

#### Attempt 2 (T-08b)

- **Implementer:** same context as spawn 2, resumed by message (kept through the FAIL). Effort xhigh (ceiling).
- **Change:** `prmsSendingToPrms = prmsRefreshActive() || prmsAttemptIsLive(last_attempt)`. An attempt counts as live when it is `IN_FLIGHT`, has a valid `created_at`, and `now − created_at ≤ 90 000 + 120 000` ms. The client constant `PRMS_IN_FLIGHT_LIVE_WINDOW_MS = 90_000` mirrors the server value. A stale T-08 test title was renamed.
- **Reds:** 10-min orphan `false/true`; invalid `created_at` ×3 `false/true`. The 10 s lock test is a guard.
- **Falsifiers:** removing the age bound turns the orphan test red; removing `prmsRefreshActive() ||` gives 5 reds.
- **Gates (Implementer):**
  - Sidebar: 231/231.
  - Full client: 383/384 suites. The failing suite, `word-count`, had 0 failed tests and passes 32/32 alone.
  - tsc set: identical to HEAD.
  - Lint: clean. Build: OK.
- **Evidence re-run (Leader, inline): VERIFIED.** Sidebar 231/231; lint "All files pass linting."; build complete.
- **Reviewer (same context): FAIL** (verbatim):
  > 1. **Discovered Issue:** A live IN_FLIGHT seen without a trigger is never polled. `restartPrmsRefresh` is only reached from `prmsAutoSyncRefreshEffect` (the `prmsAutoSyncTriggered` signal). When a status read returns a live IN_FLIGHT, the page shows "Sending to PRMS…" and disables Sync, then never reads the status again. When the push settles a few seconds later, the row stays, the card never appears, and the button stays disabled until the next reload.
  >    - **Violated Rule:** R-PAS-005 "Push in progress", "…**until the attempt settles** or the refresh window ends". Also R-PAS-007.
  >    - **Failure scenario (reachable):** the owner approves and reloads after about 3 s, which is exactly what the T-08b Origin records … The result is "Sending to PRMS…" indefinitely, the same symptom T-08b exists to fix. A second admin who opens the result during someone else's push hits the same thing.
  >    - **Remediation Suggestion:** when a non-quiet status read yields a live IN_FLIGHT and no refresh is active, start the bounded refresh with `triggeredAt = Date.now()`, reusing the 8×5 s loop. Test with KZ-015 ordering … observe it red first.
  > 2. **Discovered Issue (audit focus 2):** this is reachable and breaks the clause. An orphan IN_FLIGHT read while the page is open stays locked after the 8-tick window, because `computed` does not re-run when time passes …
  >    - **Violated Rule:** R-PAS-005, "BUT it must NOT lock Sync for an `IN_FLIGHT` attempt older than the live window".
  >    - **Remediation Suggestion:** when the refresh window closes and the attempt is still live, schedule one timer at the attempt's expiry (`startedAt + bound`). The timer should bump a signal that `prmsSendingToPrms` reads, or re-read the status. Clear it on destroy and on a result change. Test with fake timers: orphan, then a 211 s wait, and Sync must be enabled.
- **ADVISORY:**
  - **Spec drift:** the scenario should say "+ clock tolerance".
  - **Contract risk:** the hand-mirrored constant is acceptable for now. A server-computed `is_live` would be the durable fix (follow-up).
  - Issue 1 is a credible mechanism for the owner's "had to refresh" report and should be checked in the T-09 capture.
- **Leader adjudication:** FAIL accepted (2 of 3 attempts consumed).
  - **Execute-time spec edits (narrowing / precision; the owner-approved intent is unchanged):**
    - R-PAS-005 "Push in progress": the GIVEN now includes the clock tolerance.
    - A new AND clause: a live `IN_FLIGHT` read without a trigger starts the same bounded refresh.
  - **Effort ceiling:** held at xhigh. The Reviewer stays opus. A distinct, stronger in-host auditor is not available.
  - **Attempt 3 is the last.** A further FAIL is a HALT.
- **Follow-up (outside this spec, recorded):** the server could expose `last_attempt.is_live`, which removes the client mirror and the clock tolerance.

#### Attempt 3 (T-08b)

- **Implementer:** the same context, resumed by message. Effort xhigh, at the ceiling.
- **Issue 1 fix:** a non-quiet `fetchPrmsPushStatus` read that is current, finds no active refresh, and sees a live `IN_FLIGHT` attempt calls `restartPrmsRefresh(Date.now())`. It reuses the 8×5 s loop and the server-facts stop. Quiet reads never enter this path.
- **Issue 2 fix:** a `prmsLiveClock` signal is read by `prmsSendingToPrms`.
  - `prmsLiveExpiryEffect` arms a single `setTimeout` at bound − age + 1 ms, which bumps the clock.
  - The timer is cleared when the attempt settles or becomes null, and on destroy.
- **Reds on the attempt-2 code:** 4 failed.
  - Reload: the "Sending…" row persists.
  - No loop: `Expected 8, Received 0`.
  - Orphan on an open page: the row persists.
  - Single timer.
- **Falsifiers:**
  - Hook removed → 2 red.
  - Expiry timer disabled → 2 red.
  - Age bound removed → 2 red.
- **Implementer gates:**
  - Sidebar 235/235.
  - Full client: 9180 tests. `get-countries` reported 0 failed tests in the full run and passes alone.
  - tsc set identical to HEAD.
  - Lint clean. Build exit 0.
- **Evidence re-run (Leader, inline): VERIFIED.** Sidebar 235/235. `npm run lint -- --quiet` printed "All files pass linting.". Build complete.
- **Reviewer (same context): PASS.** *"Both of my attempt-2 issues are closed, and the code matches the two amended R-PAS-005 'Push in progress' clauses … I found no loop, timer leak, double window or T-08 regression."*
- **ADVISORY (recorded, non-gating):**
  - **Reliability:** an auto-started window uses `triggeredAt = now`. An attempt claimed more than 120 s before a reload that then settles non-ACCEPTED does not stop early; the window still closes after 8 ticks. A fix would pass `created_at` as `triggeredAt`.
  - **Readability:** the `prmsAttemptIsLive` doc comment ("not on a clock") is stale.
  - **Contract:** a server `last_attempt.is_live` is the durable fix (follow-up).
  - **Test:** the single-timer test asserts on a private field.
- **Final status:** **PASS** on attempt 3 (2 FAILs consumed, 1 checkpoint). **Not committed**: awaiting the owner's visual check, together with T-07 and T-08.
- **Requirements covered:**
  - R-PAS-005 "Push in progress" (as amended 2026-12-03).
  - R-PAS-007, hardened stop rule and in-progress state.
  - **Part 1 of the HITL symptom (the card did not appear without a reload) stays OPEN.** It was not reproduced. Two credible mechanisms are now fixed: the settle-before-history race through the old clock rule, and a reload mid-push that never re-polled. Confirmation needs the owner's re-test, plus a DevTools capture if it recurs (T-09).
- **spawns:**
  - Implementer `not reported by host`: spawn 1 (51 calls, 222k, ended checkpoint); spawn 2 attempt 1 (16 calls, 143k, ended complete); attempt 2 (7 calls, 153k); attempt 3 (15 calls, 172k).
  - Reviewer `not reported by host`: attempt 1 (16 calls, 106k, ended fail); attempt 2 (3 calls, 114k, ended fail); attempt 3 (ended complete).
- **Running totals:** tasks 8/9 plus T-08b. LOC ≈ 2,735 (T-08b: 636 ins / 14 del, mostly tests). Review rounds 15 of ~19. Over the ~1,800 LOC budget, already reported to the owner. No code task remains after this.
- **Gate:** stop for the owner's visual check (UI). Not auto-approved.

### Owner visual approval: T-07, T-08, T-08b (2026-12-04)

The owner re-ran the HITL flow on local (fill the live row, approve from the review modal) and asked for the commit. T-07, T-08 and T-08b are committed together, with no push. HITL part 1 (the card not showing without a reload) stays tracked under T-09 on Dev.

### Scope amendment: T-08c failed-push notice (2026-12-04)

The owner asked that a failed push be visible: admins (who see Sync) are told to retry later and contact support if it persists; everyone else to contact support. The Leader added the split by failure kind (technical vs data, from `last_attempt.outcome`) because a retry cannot fix a data rejection, and wrote the English copy. Added R-PAS-008 to `requirements.md` and T-08c to `tasks.md`. RB-3 moved to Jira AC-1831 (linked to AC-1829) for a BI decision.

### T-08c — attempt 1: FAIL (Reviewer, 2026-12-04)

Implementer report: 22 new rendered-DOM tests (16 red / 3 green pre-change), falsifiers 9 / 6 / 3 red, sidebar 254/254 (Leader re-run 254/254), full client 9203 green, tsc set unchanged, lint and build clean.

Reviewer FAIL, issue 1 (verbatim summary): the notice picks its wording by `roles.isAdmin()` only, while the Sync button's template `@if` also requires `poolFundingFlags.prmsSyncButtonEnabled()`, `version_locked !== true` and `display_only !== true`. An admin on a prior-year version, with the kill switch off, or on a `display_only` result is told to "try again later with Sync" while no button is rendered. Violates R-PAS-008 ("depends on whether the user can retry with Sync"; "a user who cannot see the Sync button"). Root cause: the T-08c task text (written by the Leader) narrowed the requirement to `isAdmin()`; the requirement wins. Task text amended. Remediation: one computed for the button's visibility used by both the template and the notice, plus three KZ-015 tests and a falsifier.

Advisories (not blocking, to HITL T-09): live-row notice says "try again with Sync" while Sync is disabled with its off-version tooltip; live region inserted with its text may not be announced (same pattern as T-08b).
Verified by Reviewer: a previously ACCEPTED result cannot show the notice while PRMS holds it (gates `not_already_synced` / `prms_resubmittable` write no row).

### T-08c — attempt 2 (2026-12-04)

Implementer: `prmsSyncButtonVisible` computed (same condition as the template `@if`) drives both the button and the notice wording. 4 new tests (3 red pre-fix: `Expected: "This result couldn't be sent to PRMS. Please contact support." / Received: "…Please try again later with Sync…"`), falsifier `isAdmin()` alone → 3 red, restored. Sidebar 258/258 (Leader re-run 258/258), full client 9207 green, tsc set unchanged, lint and build clean.

Owner decision (2026-12-04): a refused push (`REJECTED_BY_PRMS`) does NOT show the raw reason ("puede ser muy técnico… hay un histórico para saber qué pasó en la db"). Copy stays as in R-PAS-008; requirement gained a BUT clause recording the narrowing of AC-1829 criterion 5.

### T-08c — attempt 2: PASS (Reviewer, 2026-12-04)

Issue 1 resolved: `prmsFailureNotice` gives admin wording only when `prmsSyncButtonVisible()` is true; the button's condition is unchanged (same four checks, now one computed shared by template and notice); no existing test edited. `has_pool_funding_data: true` in the version_locked test is required because the whole Pool Funding block is hidden otherwise. Amended spec text matches the code; `failure_reason` is never shown.
Advisories to T-09 HITL: live-row retry copy vs disabled Sync; live region inserted with text may not be announced; past-year version with no pool-funding data shows no PRMS area and so no notice (coherent).
Commit held for the owner's visual approval.

### Owner visual approval: T-08c (2026-12-04)

The owner tested the failed-push notice on local and asked for the commit. Committed with no push.
