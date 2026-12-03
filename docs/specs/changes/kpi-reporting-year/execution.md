# Execution Log — changes/kpi-reporting-year

## 1. Document Control

| Field | Value |
| --- | --- |
| Spec | `docs/specs/changes/kpi-reporting-year` |
| Branch / base | `institutional-kpis` @ `f49cde801` |
| Approval Mode | `gated` (requirements Document Control). The owner's standing direction is to continue task to task, stopping only on FATAL_FAIL, HALT, a Pivot, or the budget tripwire. Each gate is still recorded here. |
| Leader | Claude Opus 5.5 (T1) |
| Implementer | Planned: Grok `grok-4.7-high` via Orca/Cursor (standing routing). **Runtime event at T-01:** Cursor answered "You're out of usage". The owner chose the Claude `akili-implementer` wrapper (`sonnet`, T2) on 2026-12-03. |
| Reviewer | Claude `akili-reviewer` wrapper (`opus`, T3, read-only). It runs on a different model from the Implementer. |
| Budget (design §10) | 5 tasks · ~550 LOC (server ~250, client ~300) · 7 review rounds. Tripwire after T-03: server LOC > ~375. |
| Started | 2026-12-03 |

## 2. Task Execution History

### T-01 — Config key, seed migration, KPI resolver, phase util — **PASS** (2026-12-03)

- **Attempts:** 1 · **Package:** server
- **Skills:** `nestjs-expert`, `tdd` (as in the task) · **Effort:** medium-high
- **Runtime events:** spawn failure ×1, recovered at the user-decision rung. Dispatch `ctx_2307b1581a94` went to Grok `grok-4.7-high` via Orca/Cursor. Cursor reported "You're out of usage" and the brief was never submitted. The worker was stopped and its terminal closed. The owner chose the Claude `akili-implementer` (sonnet). This consumed no attempt.
- **Spawns:**
  - cursor/grok: not reported by host; ended died (quota)
  - implementer (sonnet): 16 calls, 136,829 tokens; ended partial (`Not Done / Assumptions` field held assumptions only, no owed items)
  - reviewer (opus): 7 calls, 54,212 tokens; ended complete
- **Files changed (server/researchindicators):**
  - modified: `src/domain/entities/app-config/enum/app-config-key.enum.ts`, `src/domain/entities/institutional-kpis/institutional-kpis.module.ts` (+ `.spec.ts`)
  - new: `src/db/migrations/1795100000004-seedKpiReportingYear.ts`, `src/db/migration-specs/1795100000004-seedKpiReportingYear.spec.ts`, `src/domain/entities/institutional-kpis/kpi-reporting-year.resolver.ts` (+ `.spec.ts`), `src/domain/entities/institutional-kpis/kpi-year-phase.util.ts` (+ `.spec.ts`)
- **Implementer verification:**
  - `npx jest` on the 4 touched suites (default config, rootDir `src`): 39/39 passed
  - `npx eslint` on 9 files: exit 0
  - `npm run build`: exit 0
  - Red-first was **not** followed. The tests were written together with the code, and discrimination was proven afterwards by falsifiers (a)–(e).
- **Falsifiers (observed red, then reverted):**
  - (a) `return 2026` → "a missing row resolves to null with a warning naming the key — Received: 2026". The inactive and "abc" rows also went red.
  - (b) try/catch→null → "a failed query rejects (fail closed, D-KRY-8) — Received promise resolved instead of rejected"
  - (c) cache → "reads on every call: a changed row is seen by the next call — Expected: 2030 Received: 2026"
  - (d) `<=` → "RY 2027: year 2027 is reporting — Expected: \"reporting\" Received: \"past\""
  - (e) plain INSERT → "up is a single INSERT IGNORE… Expected substring: \"INSERT IGNORE INTO app_config\""
- **Enum baseline red:** `grep -c KPI_REPORTING_YEAR app-config-key.enum.ts` gave `0` before the change and `1` after.
- **Scratch DB** (`orm.test.config`, 127.0.0.1:3307 `ari_scratch_test`):
  - `migration:show`: only this migration was pending
  - execute: row `2026`/ODS/KPI
  - revert: row gone
  - execute: row `2026`
  - Set to `2030` by hand, then ran the migration's **equivalent SQL** (the exact `INSERT IGNORE`, not `up()` itself): read back `2030`. The admin edit is kept.
  - Row reset to `2026`. The scratch DB is left with the migration applied.
  - Nothing touched `ARI_MYSQL_*`.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - Same 4 suites: 39/39
  - eslint: exit 0
  - `npm run build`: exit 0
  - Full `npm test -- --silent` (jest default config; does **not** reach `test:integration`, KZ-017): 534 suites / 6599 tests passed
  - Consumer grep `grep -rln AppConfigKey src`: 33 files. None enumerates `Object.values/keys/entries(AppConfigKey)`. This completes the implementer's grep, which stopped at 40 matches.
- **Reviewer:** PASS (opus). Description text matches design §4 exactly. Inactive rows are excluded in the query. Fail-closed (no catch). No cache. `yearPhase` is correct and returns null on null RY. Expected values are literals. `down` deletes only the key. Providers and exports are asserted. Falsifiers match their predicted mechanisms.
- **ADVISORY (recorded, no rework):**
  1. A missing row and an inactive row both log `raw=null`, so they cannot be told apart. Cosmetic.
  2. The migration spec has a test that asserts comment text. It is brittle; behaviour is already covered by the `up` test.
  3. `\d` matches ASCII digits only, so full-width digits are rejected. Intended.
  4. The diff was 411 lines, above the parallel-lens threshold. A single reviewer ran all 4 lenses; risk judged low.
- **Not Done / Assumptions (verbatim, implementer):**
  - The migration's `up` and `down` are verified by the scratch run above and by the recording-runner spec only. No other path is covered.
  - I assumed the warning text for an unusable value is `Unusable app_config value for key "KPI.REPORTING_YEAR" raw=<JSON> ... KPI reporting year is unset.` It names the key and the raw value as required.
  - This field held assumptions only and owed no work, so no continuation was spawned.
- **Requirements covered:** R-KRY-001 (seed, MUST NOT overwrite, no cache at the resolver level, unset → null + warning); R-KRY-002 pure rule (RY 2027, 2031, 2025, null); NFR-KRY-002; D-KRY-8 (resolver throws).
- **Decisions:**
  - Implementer switched from Grok to Claude Sonnet (owner decision, quota).
  - The task's done criterion "second execute keeps 2030" is satisfied by equivalent SQL. Once a migration is recorded, the CLI will not run it again, and the spec pins `up()` to that one statement.
- **Running totals vs budget:**
  - tasks 1/5
  - LOC 323 (server; 14 modified + 309 new) against ~250 server / ~550 total. The server tripwire (> ~375, checked after T-03) is already at 86 % after T-01. **Flag:** T-02 and T-03 will push server LOC past the tripwire. The overrun is mostly tests.
  - review rounds 1/7
- **Gate:** continue (owner's standing direction; recorded, not auto-approved by mode).

### T-02 — Context read: `reportingYear`, per-year `phase`, default year — **PASS** (2026-12-03)

- **Attempts:** 1 · **Package:** server (+ 2 child-4 doc amendments)
- **Skills:** `nestjs-expert`, `api-design-principles`, `tdd` (as in the task) · **Effort:** high (contract change and reversion)
- **Runtime events:** none
- **Spawns:**
  - implementer (sonnet): 25 calls, 134,278 tokens; ended partial (`Not Done / Assumptions` held recorded gaps only, no owed items)
  - reviewer (opus): 10 calls, 74,500 tokens; ended complete
- **Files changed:**
  - `server/researchindicators/src/domain/entities/institutional-kpis/`: `kpi-read.service.ts`, `kpi-read.types.ts`, `dto/kpi-swagger.dto.ts`, `kpi-read.service.spec.ts`
  - `server/researchindicators/test/institutional-kpis-read.integration-spec.ts`
  - `docs/specs/institutional-performance/institutional-indicators/requirements.md` (R-KPI-018 pointer to R-KRY-003)
  - `docs/specs/institutional-performance/institutional-indicators/proposal.md` (§8 drift note)
- **Red before the service change** (types, DTO and constructor only; `getContext` still returned null phase and RY): 4 failed / 24 passed.
  - `Expected: 2027 Received: null` (reportingYear)
  - `Expected: 2031 Received: null`
  - phases: `Expected "planning" x5, Received null x5`
  - `rejects.toThrow()`: "Received promise resolved instead of rejected"
- **Falsifiers (observed red, then reverted):**
  - (a) Old `defaultYear` expression: "RY 2027: phases are relative…" `Expected: 2027 Received: 2026`.
  - (b) Calendar-year phase when RY is null: the unset-RY row and the whole-context pin went red (2 failed).
  - (c) Memoized resolver (integration): "K0: the reporting year is read from app_config on every request, no cache" `Expected: 2027 Received: 2026`. This settles T-01's no-cache claim against the real DB.
- **Implementer verification:**
  - `npm test -- --silent` (jest default, rootDir `src`): 534 suites / 6604 tests passed
  - `npm run test:integration -- institutional-kpis-read` (`test/jest-integration.json`), scratch DB 127.0.0.1:3307 `ari_scratch_test`: 2 suites / 16 tests passed (read + read-timing)
  - eslint: clean
  - build: exit 0
  - Scratch row restore read-back: `{"key":"KPI.REPORTING_YEAR","simple_value":"2026","is_active":1}`
- **Evidence re-run (Leader inline): VERIFIED**
  - `npx jest src/domain/entities/institutional-kpis`: 16 suites / 587 passed
  - `npm run test:integration -- institutional-kpis-read`: 2 suites / 16 passed
  - `npx eslint` on the 5 touched .ts files: exit 0
  - `npm run build`: exit 0
  - KZ-017: the integration run does not reach the HTTP stack or `GlobalExceptions`.
- **Consumers:** the grep `KpiContext\b|defaultYear|new KpiReadService(` over `src` and `test` returned 9 files.
  - 5 are KPI consumers, plus the integration spec.
  - `strategy-framework/*` (3 files) is excluded: it is a different `defaultYear` contract (P-7).
  - The controller and module specs pass unchanged. The module already provided the resolver.
- **Reviewer:** PASS (opus).
  - The default year rule holds at the range edges, with the old expression kept as the fallback.
  - RY is resolved once per call; no memo, no catch.
  - Phase comes from the T-01 util (server only). Null RY gives null phases.
  - Swagger fields are `nullable`, with an enum on `phase`.
  - Old pins were updated, not deleted (D-KRY-7).
  - The fixture spans RY−1…RY+2 with a pinned clock, and the integration restore is real.
  - Both doc amendments are present.
- **ADVISORY (recorded, no rework):**
  1. RY = portfolio end (2030) is not pinned. `<=`→`<` on the end bound would stay green. Suggested row: RY 2030 → default 2030, phases `[past×4, reporting]`.
  2. The integration comment says "re-inserted if absent", but `afterAll` only acts when the row existed. The delete case would throw if the row were missing; this is unreachable after T-01's seed.
  3. The K0 `asOf 2040 → 2026` assertion now runs through the RY branch, not the first-year fallback. The fallback is still pinned in the unit spec at `:673-683`.
  4. The restore does not reset audit columns (scratch only). D-KRY-8's 500 is proven only as a service rejection.
- **Not Done / Assumptions (verbatim, implementer):**
  - The integration restore uses `UPDATE` of `simple_value` and `is_active` only, not the audit columns. The audit columns can drift on the scratch row. Value and `is_active` read back as 2026 / 1.
  - KZ-017 limit: the integration run does not reach the HTTP stack or `GlobalExceptions`, so D-KRY-8's "500" is proven only as a rejection from `getContext`.
- **Requirements covered:**
  - R-KRY-001: *Change takes effect on the next request* (end to end against the DB), *Unset RY* (read side)
  - R-KRY-002, all scenarios
  - R-KRY-003 (server)
  - NFR-KRY-001, NFR-KRY-002
  - D-KRY-8 (read rejects)
- **Decisions:** none beyond the task.
- **Running totals vs budget:**
  - tasks: 2/5
  - LOC: **server 575** (T-01 323 + T-02 252) plus docs 3, against a server budget of ~250 and a total of ~550
  - review rounds: 2/7
  - **BUDGET TRIPWIRE FIRED:** server LOC (575) exceeds the tripwire (~375 = ~250 + 50 %), and the server total alone already exceeds the whole-spec ~550. The cause is test volume: about 70 % of the added lines are specs and integration tests. Production code is roughly 110 lines across T-01 and T-02. T-03 (the write guard on 5 paths, with unit and integration tests) has not started.
- **Gate:** **STOP — budget tripwire, escalated to the owner.** Not auto-approved.

#### Budget tripwire decision (2026-12-03)

- **Owner answer:** "Continue as specified".
- **New working budget:** ~1,100 LOC total (server ~800 after T-03; client ~300). Review rounds stay at 7.
- **Cause:** test volume, which is accepted.
- **Next:** T-03 (server) and T-04 (client) are dispatched in parallel. This is cross-package editing only, as tasks.md §1 says is parallel-safe. Each worker runs only its scoped suites, and the Leader re-runs the full suites after both report.

