# Tasks — PI Delegates / PI digest data aggregation

- **Module:** pi-digest (new) · **Spec id:** 2026-11-pi-digest-aggregation
- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-aggregation/`
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 1)
- **Type:** Change · **Deliverable:** software · **Depth:** Standard · **Approval Mode:** gated
- **Status:** done · **Owner:** David Casañas / ARI · **Last updated:** 2026-11-27
- **Linked:** [`requirements.md`](requirements.md) · [`design.md`](design.md) · [`judgment.md`](judgment.md) (APPROVED)
- **Branch:** `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications`
- **Budget (design §15):** 5 tasks · ≈ 1,500 LOC · ≈ 8 review rounds — **re-estimated 2026-11-25 after the T-02 tripwire (owner-approved): ≈ 3,100 LOC · ≈ 13 rounds**; **re-estimated again after the T-03 tripwire (owner-approved): ≈ 4,900 LOC · ≈ 15 rounds**. `/akili-execute` stops and escalates when actuals exceed it.

All paths below are relative to `server/researchindicators/`. Module root `M` = `src/domain/entities/pi-digest/`.

---

## 1. Dependency graph

```mermaid
graph TD
  T01["T-01 Settle premises + contracts<br/>(period, DTOs, enum)"] --> T02["T-02 Repository Q1–Q7<br/>+ real-MySQL integration"]
  T01 --> T03["T-03 Assembler (pure)<br/>+ unit tests"]
  T02 --> T04["T-04 Service + endpoint<br/>+ registration + e2e"]
  T03 --> T04
  T04 --> T05["T-05 Dev HITL + timing<br/>+ full gates"]
```

T-02 and T-03 are independent in logic, but both are in the server package, so they **run sequentially** (root `CLAUDE.md` §4.3). Order: T-01 → T-02 → T-03 → T-04 → T-05.

---

## 2. Tasks

### T-01 — Settle open premises and create the module's contracts

- **Status:** [x] done 2026-11-25 (after an owner-approved pivot, see execution.md Pivot Record: T-01) · **Size:** M · **Dependencies:** none
- **Requirements covered:** R-PDG-009 (both scenarios); R-PDG-010 (contract shape only); the payload shape of R-PDG-001…007 (types, no logic)
- **Design refs:** §2.1 (`period/`, `dto/`, `enum/`), §4, §14 P-11, P-15, P-16, P-17, P-18, P-19
- **Scope:**
  1. **First, before any code:** settle the six `UNVERIFIED` premises **read-only**. Use source reads, plus `SELECT` statements on the Dev DB through `ARI_MYSQL_*`. Writes to that DB are forbidden: it is shared.
     - P-11: duplicate staff carnets (count).
     - P-15: TIP results have a primary active `result_contracts` row. Read the TIP persistence path, plus a Dev count of TIP live results with and without one.
     - P-16: the `to_status_id` used for OICR approval (workflow config, plus a Dev `GROUP BY to_status_id`).
     - P-17: where TIP `results.created_at` comes from.
     - P-18: active contracts whose `projectLeadId` matches no staff carnet (count).
     - P-19: distribution of `agresso_contracts.created_at` by day.
     - *Done 2026-11-25 (attempt 1 + pivot follow-up); evidence in `execution.md` → Pivot Record: T-01. On resume, start at step 2.*
     - Record each as a citation as run in `execution.md`, and update the design §14 row (citation, verified-at). A refuted **High** premise (P-15, P-17) **stops the task and goes to the Pivot Protocol**; it is never a quiet design edit.
  2. `M/period/pi-digest-period.ts`: `defaultPeriod('weekly'|'biweekly', now)` → `{ start, end }` with half-open semantics, and `validatePeriod(start?, end?)`, which rejects only one bound given, an invalid date, or `start ≥ end`.
  3. `M/dto/pi-digest-payload.dto.ts`: the Swagger-annotated payload classes (design §4 = proposal §4 shape, event names `approved · synced_to_prms · completed_in_tip · oicr_approved`).
  4. `M/dto/pi-digest-preview.query.dto.ts`: `carnet` (required, non-empty string), `start?`, `end?` (ISO 8601), class-validator + `@ApiProperty`.
  5. `M/enum/pi-digest-event.enum.ts`.
- **Tests:** `M/period/pi-digest-period.spec.ts`
  - weekly: `now = 2026-11-25T10:00:00Z` → `[2026-11-18T10:00:00Z, 2026-11-25T10:00:00Z)`
  - biweekly: → start `2026-11-11T10:00:00Z`
  - `validatePeriod` rejects: start only, end only, `'not-a-date'`, `start == end`, `start > end`
- **Falsifier:** change the weekly offset to 6 days → the weekly assertion fails with expected `2026-11-18T10:00:00.000Z`. Make `validatePeriod` accept `start == end` → the equality case passes when it should throw.
- **Red run:** `predicted — greenfield artifact (observed in T-01)`. The task quotes both reds verbatim in `execution.md` before closing.
- **Disqualifier:** a premise "settled" by reading a document, a comment, or another spec instead of the code or data that writes it (citation rule d). A Dev count reported without the exact SQL run. A test that builds `now` with `new Date()` (not reproducible).
- **Consumers:** none (new symbols).
- **Review:** `checklist`. Mostly contracts and premise evidence; the logic is a 10-line pure helper.
- **Done when:**
  - [x] Six premise rows in design §14 carry a citation as run or a refutation. Any refuted High premise has been escalated, not edited around.
  - [x] Both falsifier reds are observed and quoted in `execution.md`.
  - [x] `npx jest src/domain/entities/pi-digest --silent` is green.
  - [x] `npm run build` is green. Its falsifier: assign a string to a `number` payload field → build red.
  - [x] `npx eslint src/domain/entities/pi-digest` is clean. This is a bare eslint run, not `npm run lint` (K-001).
- **Skills:** `nestjs-expert`, `tdd`, `systematic-debugging` (premise settlement)

---

### T-02 — Repository: queries Q1–Q7, proven on real MySQL

- **Status:** [x] done 2026-11-25 (attempt 3 PASS; see execution.md) · **Size:** L · **Dependencies:** T-01
- **Requirements covered:**
  - R-PDG-001: both scenarios. 3 of 4 projects are active; name, email and nullable `sec_user_id`; inactive excluded (BUT); unknown carnet → empty Q1.
  - R-PDG-002: scenario and its AND IT MUST (bounds).
  - R-PDG-003: scenario (new contract in period, old one not).
  - R-PDG-004: scenario, its AND IT MUST (once per event type despite versions) and its BUT (other projects' results excluded).
  - R-PDG-005: "counts ignore version rows" scenario, plus the counter inputs.
  - R-PDG-006: scenario and its AND IT MUST (SUBMITTED before start is still listed).
  - R-PDG-008: the SQL half (scope parameter, no per-PI query).
  - NFR-PDG-002: read-only.
- **Design refs:** §5 C-1…C-6, Q1–Q7; DD-1, 3, 5, 6, 7, 8, 10, 12, 13; §2.2 reuse rows; §10 integration row
- **Scope:**
  - `M/repositories/pi-digest.repository.ts`: one method per query (`findPortfolio`, `findDelegateHistory`, `findStatusEvents`, `findTipCompletions`, `findPrmsAccepted`, `findResultCounters`, `findPending`). Each takes `(scope, period)`; `findPending` takes `scope` only.
  - Parameterized SQL only. Reuse `effectivePoolFundingContributorSql` and `prmsExternalReferenceSql`. Copy the monitor's PRMS-status shape (`pooled-funding-monitor.repository.ts:340-344,385-395`). Period through `UNIX_TIMESTAMP(...)` with epoch parameters.
  - `test/pi-digest.integration-spec.ts`, following `test/pi-delegates-auth-sql.integration-spec.ts`: TEMPORARY tables, `connectionLimit: 1`, `PID_MYSQL_PASSWORD` required. It drives the **shipped** repository methods.
- **Tests (integration), one fixture per defect class, each varying a discriminating field per unit (KZ-004):**
  1. Approval history row **copied onto a version row** → Q3 returns 1 event (J-1).
  2. Back-dated `custom_date` outside the period while `created_at` is inside → no event (J-2).
  3. STAR result with `platform_code = NULL` resolved as live (A-4).
  4. Two staff rows for one carnet → one PI, project not duplicated (W-5).
  5. Result with two `is_primary` contracts → counted once (A-13).
  6. Sync flag only on a version row → not "Not sent" (W-3).
  7. Two ACCEPTED log rows for one result → `synced` once (W-8).
  8. Event at exactly `end` → excluded; at exactly `start` → included; session `time_zone = '-05:00'` (W-1).
  9. Inactive contract → absent everywhere.
  10. `SUBMITTED` created before `start` → still pending.
  11. `pi_delegate_history` ↔ `agresso_contracts` join, and `result_prms_sync_log` ↔ `prmsExternalReferenceSql` join, under the real column collations (A-18, N-1).
  12. Two PIs in one fixture with different data → scope `pi` returns only one; scope `all` returns both.
  13. TIP result whose live `result_knowledge_products.created_at` is inside the period while `results.created_at` is two years earlier → one `completed_in_tip` event dated by the KP stamp, and it counts in `new_in_period`. A second TIP result with the reverse (KP stamp outside, `results.created_at` inside) → no event, not counted (DD-12, pivot T-01).
  14. TIP result with no primary contract → absent from Q4, Q6 and Q7 (DD-13).
  15. *(added in T-02 rework)* Two in-period history rows of the same live result and status → one Q3 row dated by the latest stamp (C-4 grouping).
  16. *(validation remediation, 2026-11-27)* Bilateral synced result whose latest CORRELATED verdict is `REJECTED` → listed in `bilateral_not_synced`; one whose latest verdict is `APPROVED` after an older `REJECTED` → not listed.
  17. *(validation remediation)* Live result with an in-period status-10 history row → one `oicr_approved` event.
  18. *(validation remediation)* `revoke` row in the period → `action`, delegate name/email and `actor_name` asserted.
  19. *(validation remediation)* PI staff row with no matching `sec_users` → portfolio row with `sec_user_id = null`.
- **Falsifier:** each fixture names its mutation:
  - (1) drop the `sh.result_id = live id` predicate → 2 events.
  - (2) use `created_at` instead of the COALESCE → 1 event.
  - (3) use plain `=` on platform → result missing.
  - (4) replace the correlated staff subquery with an INNER JOIN → project twice.
  - (5) remove the C-3 pick → count 2.
  - (6) check the flag on the live row only → "Not sent".
  - (7) count without DISTINCT → 2.
  - (8) use `<=` for `end` → included.
  - (10) filter pending by period → absent.
  - (12) drop the scope predicate → 2 PIs.
  - (13) date Q4 / TIP Q6 by `results.created_at` → the inside-KP result is missing and the reverse one appears.

  The executor applies at least mutations (1), (2), (4), (8), (12) and (13) to the shipped SQL and quotes each red.
- **Red run:** `predicted — greenfield artifact (observed in T-02)`. The reds for mutations 1, 2, 4, 8, 12 and 13 are quoted verbatim in `execution.md`.
- **Disqualifier:**
  - A fixture where the mutation leaves the reading unchanged (inert fixture).
  - A unit test over a mocked `dataSource.query` offered as SQL evidence (KZ-001).
  - The suite skipped because `PID_MYSQL_PASSWORD` is unset, then reported green. A skipped suite is **not** a pass; report it as blocked.
  - Any write (`INSERT`/`UPDATE`/`DELETE`) against a non-TEMPORARY table.
- **Consumers:** none (new symbols). Reused helpers are read-only imports; nothing they export changes.
- **Review:** `full`. The highest-risk task: all SQL semantics live here.
- **Done when:**
  - [x] All 14 integration cases are green (15 after the T-02 rework added F15; 19 after validation remediation F16–F19, 2026-11-27) under `PID_MYSQL_PASSWORD=… npm run test:integration -- pi-digest`.
  - [x] Six mutation reds are quoted.
  - [x] `grep -nE "INSERT|UPDATE|DELETE" src/domain/entities/pi-digest/repositories/*.ts` → 0 hits (NFR-PDG-002). Its falsifier: add a dummy `UPDATE` in a comment → 1 hit.
  - [x] Build and bare eslint on `M` are green.
- **Skills:** `nestjs-expert`, `tdd`, `systematic-debugging`, `error-handling-patterns`

---

### T-03 — Assembler: rows → payloads (pure)

- **Status:** [x] done 2026-11-25 (PASS first attempt; see execution.md) · **Size:** M · **Dependencies:** T-01 (types). Runs after T-02 (same package).
- **Requirements covered:**
  - R-PDG-001: carnet grouping; an empty portfolio gives no payload.
  - R-PDG-002: `delegate_changes_in_period`.
  - R-PDG-004: dedup backstop.
  - R-PDG-005: both scenarios and all listed counters. Inactive-in-period projects are in `projects_covered` and `delegates_per_project` but NOT in updates/pending (BUT).
  - R-PDG-006: `projects_without_delegate` and its AND IT MUST (zero-delegate project = activity → not `no_activity`).
  - R-PDG-007: scenario.
- **Design refs:** §5 assembler rules; DD-11; §10 unit-assembler row
- **Scope:** `M/assembler/pi-digest.assembler.ts`, `assemblePiDigests(rows, period, reportingYear)` → `PiDigestPayload[]`. No I/O, no Nest DI.
- **Tests:** `M/assembler/pi-digest.assembler.spec.ts`. Fixtures with **two PIs and at least three projects each, every unit differing in a discriminating field**:
  - project with activity vs without
  - PI whose only signal is a zero-delegate project → `no_activity = false`
  - PI with nothing → `no_activity = true` with full statistics
  - duplicate event rows → one entry, the latest date
  - `projects_without_results` lists exactly the projects with `new_in_period = 0`
  - `projects_with_activity` count
- **Falsifier:**
  - Remove the zero-delegate clause from the activity rule → expected `no_activity: false`, got `true`.
  - Include inactive projects in pending → the BUT assertion fails.
  - Drop the dedup → expected 1 event, got 2.
- **Red run:** `predicted — greenfield artifact (observed in T-03)`. All three are quoted verbatim in `execution.md`.
- **Disqualifier:** fixtures where every project is identical (cannot tell a per-project rule from a global one). Assertions only on array length where the content is the claim.
- **Consumers:** none.
- **Review:** `full`. Business rules that decide what a PI is told.
- **Done when:**
  - [x] `npx jest src/domain/entities/pi-digest/assembler --silent` is green.
  - [x] Three reds are quoted.
  - [x] Build and bare eslint are green.
- **Skills:** `tdd`, `nestjs-expert`

---

### T-04 — Service, endpoint and module registration

- **Status:** [x] done 2026-11-25 (PASS first attempt; see execution.md) · **Size:** M · **Dependencies:** T-02, T-03
- **Requirements covered:**
  - R-PDG-008: scenario. Same query count for 1 vs N PIs; no current-user access (BUT); one payload per PI.
  - R-PDG-010: all scenarios — admin 200 with envelope and description; non-admin 403; 400 for bad dates; 404 for a carnet that is not a PI; the AND IT MUST on Swagger decorators; the BUT on no email and no writes.
  - NFR-PDG-001: query-count half.
  - NFR-PDG-003: reporting year read per call.
  - R-PDG-001: second scenario, single-PI → 404.
- **Design refs:** §2, §2.1 (module, controller, service), §4, §8, §9; DD-2, DD-9; P-14 (live-path)
- **Scope:**
  - `M/pi-digest.service.ts`: `aggregateForPi(carnet, period)` and `aggregateAll(period)`. Read the reporting year once per call, run the 7 queries, then call the assembler. One `LoggerUtil` debug line per batch (PI count, ms), with no PII.
  - `M/pi-digest.controller.ts`: `GET preview`, with `@Roles(SecRolesEnum.SYSTEM_ADMIN)`, `@UseGuards(RolesGuard)`, Swagger (`@ApiTags('PI Digest')`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiQuery` ×3), a `ValidationPipe` and `ResponseUtils.format`.
  - `M/pi-digest.module.ts`.
  - Registration in `src/domain/entities/entities.module.ts` **and** `src/domain/routes/main.routes.ts` (`path: 'pi-digest'`).
- **Tests:**
  - `M/pi-digest.service.spec.ts`:
    - Count `dataSource.query` calls for 1 PI vs 50 PIs → equal (7).
    - Called with a `CurrentUserUtil` that throws on access → no throw.
    - Resolver returning 2026, then 2027 → `reporting_year` follows.
    - Empty Q1 for a carnet → `NotFoundException`.
  - `M/pi-digest.controller.spec.ts`:
    - Delegation and envelope.
    - 400 cases: start only, invalid date, `start ≥ end`.
  - `test/pi-digest.e2e-spec.ts`:
    - The app boots and the route is mounted (P-14).
    - SYSTEM_ADMIN → 200 with a `ServerResponseDto` and description `PI digest payload`.
    - Non-admin → 403.
- **Falsifier:**
  - Remove the module from `entities.module.ts` → e2e 404 (KZ-017).
  - Remove `@Roles` → the non-admin case returns 200.
  - Loop the per-PI queries → the query-count assertion gives 7 vs 7×50.
  - Read `CurrentUserUtil` in the service → the no-request test throws.
- **Red run:** `predicted — greenfield artifact (observed in T-04)`. The registration red and the roles red are quoted verbatim in `execution.md`.
- **Disqualifier:**
  - An e2e that mocks the router or the module (it cannot see registration).
  - A query-count test whose N-PI fixture holds identical PIs.
  - A Swagger check by "page renders" (KZ-002: that covers rendering, not the decorators). The decorators are asserted by reading the controller source.
- **Consumers:** `entities.module.ts` and `main.routes.ts` gain one import each.
  - `grep -rn "EntitiesModule\|mainRoutes" test src --include='*.spec.ts' --include='*.e2e-spec.ts'` must be run, and every hit listed here before work starts.
  - `entities.module.spec.ts` exists (seen at design time) and may pin the module list.
- **Review:** `full`. Auth surface and registration.
- **Done when:**
  - [x] Unit and e2e suites are green: `npx jest src/domain/entities/pi-digest --silent`, then `npm run test:e2e -- pi-digest`.
  - [x] The registration and roles reds are quoted.
  - [x] Build and bare eslint are green.
  - [x] The consumer grep result is quoted.
- **Skills:** `nestjs-expert`, `api-design-principles`, `error-handling-patterns`, `tdd`

---

### T-05 — Dev verification (HITL), batch timing and full gates

- **Status:** done · **Size:** S · **Dependencies:** T-04
- **Requirements covered:**
  - Real-data correctness for R-PDG-001…007, via the HITL. Requirements §9 lists no automated gate for it.
  - NFR-PDG-001: timing half.
- **Design refs:** §10 HITL row; §15
- **Scope:** Run the server natively against Dev (the owner runs it in their own console).
  - **HITL:** the owner picks one PI they know. Call `GET /api/pi-digest/preview?carnet=…` as SYSTEM_ADMIN, then compare it with My PI Delegates (delegates, history) and Results Center (pending approval, approvals in the period).
  - **Timing:** run `aggregateAll` 3 times on Dev, through a one-off script or a temporary admin call that is **not committed**. Record the ms per run and the PI count.
  - **Full gates, measured with no worker active (root `CLAUDE.md` §4.3):**
    - server `npm test -- --silent`
    - `npm run test:e2e`
    - `npm run test:integration` (when `PID_MYSQL_PASSWORD` is available)
    - `npm run build`
    - `npx eslint src/domain/entities/pi-digest`
- **Tests:** none new.
- **Falsifier:** n/a for the HITL. It is a human comparison, and its evidence is the quoted observation. For the timing: if the 3 runs differ by more than 50% of their mean, the number is not evidence; report the spread.
- **Red run:** n/a (no new gate).
- **Disqualifier:**
  - A HITL quote that covers only "the endpoint returned 200" when the claim is correctness of the content (KZ-002).
  - Full-suite runs measured while a delegated agent is active.
  - Timing from a single run.
- **Consumers:** none.
- **Review:** `checklist`. Evidence collection, no code.
- **Done when:**
  - [x] The owner's observation is quoted in `execution.md`, naming which fields were compared.
  - [x] Three timings and the spread are recorded.
  - [x] All gates are green, or any failure is reported verbatim.
  - [x] Family manifest row 1 status updated.
- **Skills:** `systematic-debugging` (if a mismatch appears)

---

## 3. Coverage closure (scenario and clause level)

| Requirement | Scenario / clause | Owner task |
|---|---|---|
| R-PDG-001 | PI with/without STAR account; inactive project excluded (BUT) | T-02 (SQL; fixture 19 for no STAR account), T-03 (grouping) |
| R-PDG-001 | Unknown carnet → no payload / 404 | T-02 (empty Q1), T-03 (no payload), T-04 (404) |
| R-PDG-002 | Assign + revoke with actor; `delegate_changes_in_period` | T-02 (fixtures 8, 18), T-03 |
| R-PDG-002 | AND IT MUST: exclude events outside `[start,end)` | T-02 fixture 8 |
| R-PDG-003 | New contract listed, old one not; PI change not detected (BUT, accepted limit) | T-02 |
| R-PDG-004 | Approved / synced / OICR-approved events per project | T-02 fixtures 1, 7, 15, 17 |
| R-PDG-004 | AND IT MUST: once per event type despite versions | T-02 fixture 1, T-03 dedup |
| R-PDG-004 | BUT: other projects' results excluded | T-02 fixture 12 |
| R-PDG-004 | Scenario: TIP completion dated by arrival in STAR (+ BUT: TIP arrival outside period not listed) | T-02 fixture 13 |
| R-PDG-005 | `new_results_in_period` TIP half dated by arrival in STAR | T-02 fixture 13 |
| R-PDG-005 | Counts ignore version rows | T-02 fixtures 1, 5, 7 |
| R-PDG-005 | Inactive-in-period project in counts only (BUT) | T-03 |
| R-PDG-005 | Status set for `results_submitted_reporting_year` | T-02 (Q6) |
| R-PDG-006 | SUBMITTED + no-delegate pending; bilateral Not sent / Rejected | T-02 (fixtures 6, 10, 14, 16), T-03 |
| R-PDG-006 | AND IT MUST: SUBMITTED before start still listed | T-02 fixture 10 |
| R-PDG-006 | AND IT MUST: zero-delegate project = activity | T-03 |
| R-PDG-007 | `no_activity` with full statistics | T-03 |
| R-PDG-008 | Same query count 1 vs N; no current user (BUT) | T-04 |
| R-PDG-009 | Weekly and biweekly defaults | T-01 |
| R-PDG-010 | 200 / 403 / 400 / 404; Swagger (AND IT MUST); no email or writes (BUT) | T-04; writes also T-02 grep |
| NFR-PDG-001 | Fixed query count / timing | T-04 / T-05 |
| NFR-PDG-002 | Read-only | T-02 grep |
| NFR-PDG-003 | Reporting year read per call | T-04 |
| Real-data correctness (requirements §9, no automated gate) | HITL | T-05 |

No gap is discharged by citing a different requirement.

## 4. Review intensity

No task is `skip-eligible`. T-01 and T-05 are `checklist`; T-02, T-03 and T-04 are `full`.

## 5. Risks & blockers log

| Date | Item | Status |
|---|---|---|
| 2026-11-25 | `PID_MYSQL_PASSWORD` needed for T-02's integration suite (the scratch MySQL credentials). Without it, T-02 is blocked, not passed | **closed 2026-11-25:** it is the scratch container's root password, committed in `docker-compose.test.yml`; no owner secret is needed. Start the container with `npm run compose:test:up` |
| 2026-11-25 | P-15 / P-17 (High) may refute the TIP parts of Q4/Q7 → Pivot at T-01 | **closed 2026-11-25:** both refuted; owner decisions DD-12 (TIP time = live KP `created_at`, P-21) and DD-13 (TIP without contract = accepted limit). Q4 and Q6 amended; T-02 fixtures 13–14 added |
