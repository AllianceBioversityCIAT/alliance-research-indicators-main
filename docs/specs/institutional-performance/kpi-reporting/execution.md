# Execution Log — Institutional Performance / KPI reporting

## Document Control

| Field | Value |
| --- | --- |
| Spec | `docs/specs/institutional-performance/kpi-reporting` (2026-12-kpi-reporting) |
| Branch | `institutional-kpis` |
| Started | 2026-12-10 |
| Approval mode | `gated` in the proposal. The owner's standing rule is to keep executing task after task and stop only on FATAL_FAIL, HALT, Pivot or budget tripwire (memory `execute-autonomously-until-fatal-fail`). Visual-approval stops (T-12…T-15, T-19, T-23) still wait for the owner |
| Leader | Claude Opus 5.5 (T1) |
| Implementer | `akili-implementer` wrapper (sonnet, T2). Grok/Cursor is paused since 2026-12-10, owner: "no tenemos grok aun hazlo tu" |
| Reviewer | `akili-reviewer` wrapper (opus, T3, read-only) |
| Budget (design §14) | 26 tasks · ≈ 24,000 LOC · ≈ 39 review rounds; checks after T-06, T-16, T-20, T-24 |
| Environment | Local scratch DB `ARI_TEST_MYSQL_*` (127.0.0.1:3307, `ari_scratch_test`), up, holding the child 4 seed (72 KPI-years). It carries `CreatePiDigestDelivery1796400219042` from another branch, and its schema has drifted from the entities (9 non-KPI integration suites fail on `Unknown column 'result_id'` and fixture setup) |

## Task Execution History

### T-01 — KPI-year status column and change-log actions — PASS

- **Date:** 2026-12-10
- **Attempts:** 1
- **Files changed:**
  - New:
    - `server/researchindicators/src/db/migrations/1797000000000-addKpiYearStatus.ts`
    - `server/researchindicators/src/db/migrations/1797000000001-extendKpiChangeLogActions.ts`
    - `server/researchindicators/src/db/migration-specs/1797000000000-addKpiYearStatus.spec.ts`
  - Modified (server, under `src/domain/entities/institutional-kpis/`):
    - `institutional-kpis.types.ts`
    - `entities/institutional-kpi-year.entity.ts`
    - `entities/institutional-kpi-change-log.entity.ts`
    - `entities/institutional-kpi.entities.spec.ts`
    - `dto/kpi-swagger.dto.ts`
  - Modified (client):
    - `shared/interfaces/institutional-kpis.interface.ts`
    - `kpi-setup/kpi-history.util.ts`
    - `kpi-setup/kpi-history.util.spec.ts`
- **P-8 settling check:** after `git fetch`, `origin/dev`, `origin/staging` and `origin/main` all end at `1796915981034-addOrcidIdToAllianceUserStaff.ts`. `17970…` is newer, so nothing was renumbered.
- **Red run (observed):**
  - The swagger spec failed to compile once `KpiChangeAction` gained `publish`: `TS2322: Type 'true' is not assignable to type 'false'`. Fixing the DTO enum turned it green.
  - The baseline greps from `tasks.md` read `0`.
- **Implementer verification:**
  - Migrations on scratch:
    - `migration:test:execute` ran both, printing `... DEFAULT 'DRAFT'`, `CREATE INDEX idx_ikpiy_portfolio_year_status`, `MODIFY action enum (..., 'publish','unpublish')`.
    - Two `migration:test:revert` runs reverted both.
    - The `down` refusal with one `publish` row: `Error: Cannot revert 1797000000001: 1 institutional_kpi_change_log row(s) use action 'publish' or 'unpublish'. Delete them first.`
  - Draft/total after `up`: `[{"draft":72,"total":72}]`.
  - Falsifiers, both executed and both red:
    1. Default `'PUBLISHED'` gave `[{"draft":0,"total":72}]`.
    2. Dropping `'publish'` made `INSERT ... 'publish'` fail with `WARN_DATA_TRUNCATED Data truncated for column 'action' at row 1`.

    Both files were restored and checked with `diff`.
  - No-diff `migration:generate` on `orm.test.config.ts`: 152 statements, 0 mention `institutional_kpi` or `ikpi`. They are unrelated scratch drift, and the file was discarded.
  - Server results:
    - `npm test`: 543/543 suites, 6865 tests. The first run had a transient 400≠403 in `institutional-kpis.controller.spec.ts` that passed on re-run with no code change.
    - `npm run build`: exit 0.
    - `npx eslint`: exit 0.
  - `npm run test:integration`: every KPI integration spec passes. 9 non-KPI suites fail (see Issues).
  - Client lint passes. The client suite had 1 runner SIGSEGV with 0 failed tests, which passed on re-run.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - `npx jest src/domain/entities/institutional-kpis src/db/migration-specs/1797000000000 --silent`: 17 suites / 630 tests pass.
  - `npx eslint` on the touched server paths: exit 0.
  - Scratch DB:
    - `[{"draft":"72","total":72}]`.
    - The top migrations are `ExtendKpiChangeLogActions1797000000001`, `AddKpiYearStatus1797000000000`.
    - The `action` column reads `enum('seed','create','update','move','delete','carry_forward','deadline','publish','unpublish')`.
  - The 9 failing integration suites, re-run: 76 failed / 32 passed. Their errors are `Unknown column 'result_id'` and fixture setup errors, with zero mentions of `institutional_kpi`, `kpi_year`, `publish` or the status enum. This was not confirmed on a pre-change tree; they touch no table this task changed.
  - Client:
    - `npm test`, first run: 429/430 suites, 10167 tests, 0 failed tests. Runner flake (memory `client-jest-flaky-suites`).
    - Re-run: **430/430 suites, 10219 tests**.
    - `npm run lint -- --quiet`: All files pass linting.
- **Reviewer verdict:** **PASS**, opus, lens checklist. The diff matches T-01 scope, design §3.1, §3.5 and JD-N5:
  - The enum order is preserved against `1795100000001:148`.
  - The out-of-brief DTO change is required by the Swagger contract.
  - The index name follows `idx_ikpiy_*`.
- **ADVISORY (advisory, no rework):**
  - *Risk:* the `down` of `1797000000000` drops `status` without refusing when PUBLISHED rows exist, unlike `1797000000001`. The spec says "`down` drops both", so this is not a violation. Candidate for a design §3.5 note before T-07 ships publish.
  - *Reliability:* the count-then-MODIFY in the `down` of `1797000000001` is not atomic. Strict mode would still fail the MODIFY on a stray row, and reverts are offline owner operations.
  - *Readability:* the migration-spec test of `down` asserts only that `publish` is absent, not the full original seven values.
  - *Resilience/perf:* the new index makes `idx_ikpiy_portfolio_year` redundant by prefix; it may back an FK. Record for later cleanup.
- **Not Done / Assumptions (verbatim from the Implementer, resolved by the Leader):** "I did not re-run the full client suite after the re-run of the SIGSEGV suite, and did not run a client `npm run build` (the brief asked for the server build only)."
  - Resolution: the Leader re-ran the full client suite (430/430).
  - A client build is not in T-01's done criteria. No owed item remains.
- **Decisions:**
  - Index name `idx_ikpiy_portfolio_year_status`.
  - `kpi-swagger.dto.ts` was brought into scope because the Swagger contract must match the stored enum.
- **Issues:**
  - The scratch DB has schema drift unrelated to this spec. It makes 9 non-KPI integration suites fail, and `migration:generate` emits 152 unrelated statements.
  - Interleaved backgrounded migration commands once tried to revert the foreign `CreatePiDigestDelivery1796400219042`. When reverting on scratch, never revert more times than the number of applied `1797…` migrations.
- **Scratch DB state at close:** both migrations applied, 72/72 Draft, no `publish` rows.
- **Requirements covered:**
  - R-RPT-001 Details (every KPI-year Draft/Published; seeded rows become Draft).
  - R-RPT-001 AC.1 third clause.
  - R-RPT-001 AC.4 first clause (column default).
  - DC-7.
- **checkpoints / continuations:** none.
- **spawns:**
  - implementer: 47 calls, 146,176 tokens, ended partial (Not Done field, resolved by the Leader).
  - reviewer: not reported by host, ended complete.
- **Running totals vs budget:** tasks 1/26 · LOC ≈ 330 (diff) / 24,000 · review rounds 1/39. Within budget.
- **Approval gate:** auto-approved (owner standing rule, see Document Control).

### T-02 — Reports and history tables, entities, module shell, route registration — PASS

- **Date:** 2026-12-10
- **Attempts:** 1
- **Files changed:**
  - New:
    - `server/researchindicators/src/db/migrations/1797000000002-createKpiReports.ts`
    - `server/researchindicators/src/db/migration-specs/1797000000002-createKpiReports.spec.ts`
    - `server/researchindicators/src/domain/entities/kpi-reporting/`:
      - `kpi-reporting.module.ts`
      - `kpi-reporting.errors.ts`
      - `kpi-reporting.types.ts`
      - `entities/kpi-report.entity.ts`
      - `entities/kpi-report-history.entity.ts`
      - `entities/kpi-reporting.entities.spec.ts`
    - `server/researchindicators/test/kpi-reporting-schema.integration-spec.ts`
  - Modified:
    - `src/domain/routes/main.routes.ts`
    - `src/domain/entities/entities.module.ts`
- **Red run (observed, greenfield):**
  - Falsifier A: `last_saved_by` as `int`, with `@@foreign_key_checks`=1. Result: `ER_FK_INCOMPATIBLE_COLUMNS` on `FK_ikpir_last_saved_by`.
  - Falsifier B: a plain INDEX instead of UNIQUE. Result: `✕ refuses a second report for the same KPI-year and unit with ER_DUP_ENTRY — Received promise resolved instead of rejected`, `Tests: 2 failed, 6 passed`.

  Both files were restored and checked with `diff` against the backup.
- **Implementer verification:**
  - Up on scratch: `Migration CreateKpiReports1797000000002 has been executed successfully.`
  - Down refusal with 1 report: `Error: Cannot revert 1797000000002: 1 institutional_kpi_reports row(s) exist. Dropping the table would lose report data; delete them deliberately first.`
  - Revert with 0 rows: tables gone. Then re-applied.
  - No-diff `migration:generate` on the test datasource: 8 lines mention the new tables. All 8 drop and re-add FKs on `sec_users(sec_user_id)`, which comes from existing drift: `sec_user_id` is AUTO_INCREMENT in the DB but not in the entity, and `pi_delegates` is affected the same way. There are no CREATE, column, index or unique changes.
  - `npm run test:e2e -- app.e2e-spec`: 1/1.
  - The partial table left by falsifier A was dropped by hand on scratch.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - `npx jest src/domain/entities/kpi-reporting src/db/migration-specs src/domain/entities/entities.module src/domain/routes --silent`: 38 suites / 319 tests.
  - `npm run test:integration -- kpi-reporting-schema`: 8/8.
  - Full server `npm test`: **545/545 suites, 6875 tests**.
  - `npm run build`: exit 0.
  - `npx eslint` on all touched paths: exit 0.
- **Reviewer verdict:** **PASS** (opus, lens checklist).
  - The columns and types match design §3.2, and all user columns are `bigint`.
  - The unique key and the 5 RESTRICT FKs are present.
  - `recorded_at` is used rather than `created_at` (A-9), and `carnet` is nullable (B-5).
  - The module is registered in both `main.routes.ts` and `EntitiesModule` (KZ-017).
  - The `down` refusal follows §11.
  - All of the Implementer's assumptions agree with §3.2.
- **ADVISORY (advisory, no rework):**
  - *Reliability:* the "unknown user FK" integration test uses an invalid unit and an invalid user at once, so either FK can satisfy the regex. The user FK is still proven by the 5-RESTRICT-FK count and by falsifier A.
  - *Risk:* `afterAll` in `kpi-reporting-schema.integration-spec.ts` deletes every report and history row for the first two KPI-year ids, not only the rows it created. Later report-writing integration specs (T-05, T-06, T-09) could lose rows if suites run concurrently. **Forward pointer:** carry this into the T-06 and T-09 briefs. Those specs must scope their fixtures and cleanup to their own ids, and the conflict must be watched when the full integration suite runs.
  - *Readability:* the `idx_ikpir_*` and `idx_ikpirh_*` names abbreviate the table name. They are consistent with the FK names.
  - *Readability:* the history test selects `created_at` but never asserts on it.
  - *Resilience:* in `down`, the count and the DROP are not atomic. Reverts are offline.
- **Not Done / Assumptions (verbatim summary from the Implementer):**
  - Scope notes only: the full integration set was not re-run (the 9 non-KPI drift suites), and route reachability is not proven because there is no controller until T-10.
  - Assumptions:
    - `submitted_by` is bigint NULL with no FK.
    - `carnet` is varchar(10) NULL.
    - `last_saved_at` is NOT NULL.
    - `recorded_at` defaults to CURRENT_TIMESTAMP(3).
    - Each FK column has an explicit index.

  No owed item, and the Reviewer confirmed all of these against §3.2.
- **Decisions:**
  - HTTP reachability is deferred to T-10, where an e2e request must prove it.
- **Issues:**
  - The scratch `sec_users.sec_user_id` drift makes `migration:generate` drop and re-add every FK to it.
- **Scratch DB state at close:** `1797000000002` applied; 0 report rows, 0 history rows.
- **Requirements covered:**
  - R-RPT-005 Details, and the storage half of AC.1 (the unique key).
  - R-RPT-009 Details (the entry fields and the append-only table).
  - NFR-RPT-003.
- **spawns:**
  - implementer: 31 calls, 154,666 tokens, ended complete.
  - reviewer: not reported by host, ended complete.
- **Running totals vs budget:** tasks 2/26 · LOC ≈ 1,160 / 24,000 · review rounds 2/39. Within budget.
- **Approval gate:** auto-approved (owner standing rule).

### T-03 — Control-list attributes seed, reporting-switch seed and resolver — PASS

- **Date:** 2026-12-10
- **Attempts:** 1
- **Files changed:**
  - New:
    - `src/db/migrations/1797000000003-seedKpiReportingAttributes.ts`
    - `src/db/migrations/1797000000004-seedKpiReportingOpen.ts`
    - `src/db/migration-specs/1797000000003-seedKpiReportingAttributes.spec.ts`
    - `src/db/migration-specs/1797000000004-seedKpiReportingOpen.spec.ts`
    - `src/domain/entities/kpi-reporting/reporting-switch.resolver.ts` and its `.spec.ts`
    - `test/kpi-reporting-attributes-switch.integration-spec.ts`
  - Modified:
    - `src/db/seeds/kpi-list-attributes.seed.ts` and its `.spec.ts`
    - `src/domain/entities/app-config/enum/app-config-key.enum.ts`
    - `src/domain/entities/kpi-reporting/kpi-reporting.module.ts`
    - `test/kpi-list-attributes-seed.integration-spec.ts`
  - All paths are under `server/researchindicators/`.
- **Red run (observed):**
  - Baseline: `grep -c REPORTING_OPEN` returned `0`; after the change it returns `1`.
  - Falsifiers, each executed against the post-change code and then restored:
    - **(a) Resolve by code.** The renamed-code fixture fails: `✕ still gives Days its aggregation when its code was renamed`, with `QueryFailedError: Column 'value_id' cannot be null`.
    - **(b) 5-minute cache.** The unit test fails with `Expected: true / Received: false`. The integration flip test expects `[false, true, false, false]` and receives `[false, false, …]`.
    - **(c) Unparseable value treated as true.** 8 unit cases fail with `Expected: false / Received: true`, and the flip test goes red.
  - The Implementer wrote the code before the specs, so this was not strict TDD.
- **Implementer verification:**
  - Seed runs: `first run {"attributes":2,"valueRows":10}, second run {"attributes":0,"valueRows":0}`. These counts come from the seed function in a rolled-back transaction, because the migration classes do not log counts.
  - `down` ×2: afterwards 9 system attributes and 48 rows remain, so child 4 is intact.
  - Re-execute: 11 attributes and 58 rows, with the switch `false` and active.
  - B-11 check: `[{"value_id":"676","attr_key":"aggregation","value":"SUM"},{"value_id":"677","attr_key":"lower_is_better","value":"false"}]`, run through `ControlListsService.createValue` and cleaned up afterwards.
  - `tsc --noEmit`: clean.
  - Full integration run: the 9 pre-existing drift suites fail. In one run `org-structure-consumers` also failed; it passed in isolation and on the next full run.
- **Consumer K-018:** `test/kpi-list-attributes-seed.integration-spec.ts` failed 4/4 after the change, because it counted every system attribute (9/48 became 11/58). It is now scoped to child 4's 9 keys (`CHILD4_KEYS`), as the task's clause provides.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - Full server `npm test`: **548/548 suites, 6906 tests**.
  - Integration `kpi-reporting-attributes-switch kpi-list-attributes-seed kpi-reporting-schema tip-prms-push institutional-kpis`: 10 suites / 94 tests pass.
  - `npx eslint` on all 12 changed paths: exit 0.
  - Scratch: `KPI.REPORTING_OPEN` is `false` and active, and the top migrations are `SeedKpiReportingOpen1797000000004` and `SeedKpiReportingAttributes1797000000003`.
  - My own query of the attribute rows used a wrong column name. The integration spec asserts those rows by id.
- **Reviewer verdict:** **PASS** (opus, full review, lens checklist).
  - The values match design §3.3 cell by cell. Only id 9 (Decrease) has `lower_is_better = true`.
  - Values resolve by fixed id after the membership assertion, and inserts use `WHERE NOT EXISTS`.
  - `down` removes only the two keys, and only where `is_system = 1`.
  - The resolver matches §3.4.
  - The child 4 refactor really leaves behaviour unchanged: same SQL, same assertions, and the revert scope is intact.
  - The display orders do not collide with child 4's.
- **ADVISORY (advisory, no rework):**
  - *Readability:* the `1797000000004` migration spec asserts that a comment string exists in the source.
  - *Reliability:* the B-11 and switch fixtures are written outside the transaction. They are cleaned up in `afterAll`/`finally` and carry a `__T03_` prefix.
  - *Risk:* `AppConfigService` or the client may cache the switch under K-016. **Forward pointer for the T-06, T-08, T-09 and T-10 briefs:** every read of the switch must go through `ReportingSwitchResolver`, never `AppConfigService`.
  - *Resilience:* if an admin hand-added an `aggregation` attribute before the migration, the seeded values would attach to that non-system attribute. This has the same shape as child 4.
- **Decisions:**
  - `lower_is_better` values follow design §3.3: only Decrease is `true`.
  - Child 4's seed loops were extracted into shared helpers.
- **Scratch DB state at close:** `1797000000003` and `1797000000004` applied; switch `'false'`.
- **Requirements covered:**
  - R-RPT-010 AC.4, data half.
  - R-RPT-002 Details, AC.2 and AC.3.
  - DC-8.
- **spawns:**
  - implementer: 35 calls, 166,358 tokens, ended complete.
  - reviewer: not reported by host, ended complete.
- **Running totals vs budget:** tasks 3/26 · LOC ≈ 2,200 / 24,000 · review rounds 3/39. Within budget.
- **Approval gate:** auto-approved (owner standing rule).

### T-04 — Calculator and report rules (pure) — PASS

- **Date:** 2026-12-10
- **Attempts:** 1
- **Files changed:** all new, in `server/researchindicators/src/domain/entities/kpi-reporting/`:
  - `kpi-report.calculator.ts` and its `.spec.ts` (79 tests)
  - `report-rules.ts` and its `.spec.ts` (66 tests)
- **Red run (observed, test-first against an inert stub):**
  - Calculator: `Tests: 71 failed, 8 passed, 79 total`. For example, `SUM adds submitted values` expected `"value": 14` and received `null`.
  - Rules: `38 failed, 28 passed, 66 total`. For example, `percent 101 refused` expected `above_max` and received `[]`.
- **Falsifiers (each executed against the post-change code, then restored and checked with `diff`):**
  - **(a) No SUBMITTED filter.** *Drafts never count* fails with `- "value": 10 / + "value": 15`. The chip reads `2 of 3` where `1 of 3` is expected. `Tests: 10 failed`.
  - **(b) No `min(100, …)`.** The capped row fails with `- 100 / + 120`.
  - **(c) value ÷ target for Decrease.** The row with value 20 fails with `- 50 / + 100`.
  - **(d) Aggregation read from the label.** `6 failed`, all in the renamed run or the AC.4 test. The original-label run stays green.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - `npx jest src/domain/entities/kpi-reporting --coverage`: 4 suites / 168 tests.
  - Coverage:
    - Calculator: 100 / 100 / 100 / 100.
    - `report-rules.ts`: 100 statements, 94.73 branches, 100 lines (floor: 90% lines).
  - `npx eslint`: exit 0.
  - Full server `npm test`: **550/550 suites, 7051 tests**. The Implementer's single failure in `control-lists.validation.spec.ts` did not reproduce; it was transient.
- **Reviewer verdict:** **PASS** (opus, full review, lens checklist). No spec tension.
  - §5.5 steps 1–6 hold in order, and all six method lines are covered.
  - The calculator honours Q-20 (target 0 → 100), B-8, A-6, the cap, K-005 and the AC.4 flip.
  - The fixture disqualifiers hold.
  - The rules use child 4's metadata keys and rule codes.
  - `missingForSubmit` returns `value, description, evidence`, and evidence is skipped before I3.
- **ADVISORY (advisory, no rework):**
  - *Risk:* `percent()` has no lower bound. Increase with target 10 and value −5 gives −50%. A seeded unit cannot reach this, because every seeded unit has min 0 or is boolean. It becomes reachable if an Admin adds a unit with `min` null. **Owner question** (see below).
  - *Reliability:* lower-is-better with target 0 gives 0% for value > 0 and 100% for value 0. This follows the approved formula target ÷ value, and Q-20 covers only higher-is-better. **Owner question** (see below).
  - *Reliability:* `decimalsOf` uses `toFixed(10)`, while child 4 reads the text. A value below 1e-10 is accepted and stored as 0, which is harmless.
  - *Reliability:* the `submitted` and `draft` counts include every report row, not only contributing units. Unreachable today under §5.3 and the unique key.
  - *Readability:* the files sit at the module root, while §2.1 draws a `services/` folder.
- **Decisions:**
  - **Placement convention:** new kpi-reporting providers go at the module root (T-03 and T-04 precedent), not under `services/`. Later tasks follow the same convention.
  - The calculator input is nested: `unitOfMeasure: { label, code, aggregation }` and `direction: { label, code, lowerIsBetter }`. Only the metadata is read. T-09 and T-18 must pass this shape.
  - `compute` takes no entries, because the stored value already includes the entries sum (§5.1 step 6).
  - `validate` returns `{ field: 'value', rule }[]` using child 4's codes. T-06 maps them to 400.
- **Open owner questions (recorded, no code change):**
  - **OQ-T04-1:** should % of target be clamped at 0 for negative values?
  - **OQ-T04-2:** is 0% the intended result for lower-is-better with target 0 and value > 0?
- **Requirements covered:**
  - R-RPT-010: Details, *Drafts never count*, AC.1, AC.2, and the calculation half of AC.4.
  - R-RPT-011: Details and AC.1.
  - R-RPT-006: Details and AC.1.
  - R-RPT-007: Details.
  - R-RPT-022 AC.2: calculation half.
  - DC-1.
- **spawns:**
  - implementer: 24 calls, 137,113 tokens, ended complete.
  - reviewer: not reported by host, ended complete.
- **Running totals vs budget:** tasks 4/26 · LOC ≈ 3,150 / 24,000 · review rounds 4/39. Within budget.
- **Approval gate:** auto-approved (owner standing rule).

### T-05 — Access: units a carnet manages, and the access service — PASS

- **Date:** 2026-12-10
- **Attempts:** 1. A reliability-lens FAIL, caused by the Leader's brief, was adjudicated without consuming an attempt; see the Reviewer verdicts below.
- **P-19 settling check (Dev `ARI_MYSQL_*`, read-only through `SET SESSION TRANSACTION READ ONLY` + `START TRANSACTION READ ONLY` + `ROLLBACK`):**
  - Coverage predicate for the 2026 versions: `valid_from_year <= 2026 AND (valid_to_year IS NULL OR valid_to_year > 2026)`.
  - Implementer run:
    - 117 versions.
    - Directors 51 matched of 67.
    - Delegates 0 matched of 1.
  - **Leader re-run, independent: identical.**
    - `versions [{"n":117}]`
    - `directors [{"total":67,"matched":51}]`
    - `delegates [{"total":1,"matched":0}]`
    - `trimFixable [{"n":0}]`: none of the 16 unmatched directors would match after `TRIM`.
  - **matched ≠ 0, so no escalation.** Directors can write. The 2026 Dev data has effectively no delegates (1, unmatched). The 16 unmatched directors have no STAR user with that carnet, and they cannot write until they have one. → owner note.
- **Files changed:**
  - Modified, under `src/domain/entities/organizational-structure/`:
    - `organizational-structure.types.ts` (`OrgManagedUnit`)
    - `repositories/org-unit.repository.ts` (`findManagedByCarnet`)
    - `org-structure-read.service.ts` (`unitsManagedBy`) and its `.spec.ts`
  - New, under `src/domain/entities/kpi-reporting/`:
    - `reporting-access.service.ts` and its `.spec.ts`
  - Modified: `kpi-reporting.module.ts` (provides and exports the service).
  - New: `test/kpi-reporting-access.integration-spec.ts`.
- **Generated SQL (quoted from the test run):**
  `SELECT DISTINCT u.id, u.code, v.acronym FROM org_unit_versions v JOIN org_units u ON u.id = v.org_unit_id WHERE (v.valid_from_year <= ? AND (v.valid_to_year IS NULL OR v.valid_to_year > ?)) AND (v.director_carnet = ? OR EXISTS (SELECT 1 FROM org_unit_delegates dl WHERE dl.org_unit_version_id = v.id AND dl.staff_carnet = ?)) ORDER BY u.id`
- **Fixtures:**
  - Each persona has its own carnet (`__KR5_D/X/G/P/S/Y/R/Z/Q`).
  - Each has its own unit (1126–1131, auto-increment).
  - Users are 9105000001..9.
  - UA has two versions: [2024,2026) with delegate Z, and [2026,open) with director D.
  - UP has director P. CHILD (parent UP) has delegate S.
  - UY has the version [2024,2026).
  - UR has delegate R, whose row is deleted mid-test.
  - User 7 has carnet NULL.
  - Cleanup removes only these ids, and the run leaves 0 behind.
- **Red run (observed):**
  - A first integration run failed with a SQL syntax error: the params were one short. That was a setup failure, not a behavioural red, and it was fixed.
  - Falsifiers, each executed against the post-change code and then restored and checked with `diff`:
    - **(a) Sub-units included.** `✕ exact membership: the director of a parent does not gain the sub-unit`: the child came back. The SQL-text lock `not.toMatch(/parent_id/i)` also went red.
    - **(b) Year ignored.** `✕ a user in another year's version only` and `✕ a delegate of an old version only…`: expected `[]`, received the unit.
    - **(c) Memoized.** `✕ a delegate removed between two calls loses access on the next call (AC.3)`: the second call still returned `[ur]`.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - Integration `kpi-reporting-access org-structure-module-wiring org-structure-consumers`: 3 suites / 43 tests.
  - Full server `npm test`: **551/551 suites, 7068 tests**.
  - `npx eslint` on all 8 touched paths: exit 0.
  - P-19 re-run as above.
  - The Implementer saw a one-off failure in `bilateral-project-mapping.controller.spec.ts:548`. It did not reproduce in 2 clean full runs.
- **Reviewer verdicts (parallel lens reviewers, opus — security-critical task):**
  - **Risk/security lens: PASS.**
    - `writableUnits` being membership-only matches §6. Editors are a separate row in the caller table, and R0 returns `myUnits` and `isEditor` separately.
    - Roles come only from `JwtMiddleware`, never from the request body or query.
    - The carnet is looked up on the server, per call, by `sec_user_id`.
    - The SQL is fully parameterized.
    - The delegate is tied to the covering version.
    - The "unit contributes to the KPI" check belongs to the caller, per §5.1.
  - **Reliability/resilience lens: FAIL → adjudicated → PASS (re-verdict by the same Reviewer after the P-19 record: `STATUS: PASS — The one issue is closed`).**
    - The single issue was "P-19 settling check has no recorded result": the Leader's brief to this lens omitted the P-19 numbers, which were in the Implementer report.
    - The Leader ruled it out of scope for the code (no rework owed). The Leader re-ran P-19 independently and recorded it above, which is the Reviewer's own remediation ("No code change is needed … quote matched/total in `execution.md`").
    - No attempt was consumed. The lens confirmed the code is sound:
      - The half-open `[from, to)` coverage is tested at both boundaries on the real DB.
      - The AC.3 test discriminates.
      - Every AC.1 persona is covered, at the right layer.
      - The fixtures are isolated.
- **ADVISORY (advisory, no rework):**
  - **Forward pointers for T-06 and T-10:**
    - **Contribution gate.** `capacityFor` returns `allowed:true` for a member whether or not the unit contributes. The §5.1 "does not contribute → 403" gate must run in T-06's write pipeline. T-10's AC.1 "member of a non-contributing unit → 403" must be an HTTP integration test, not a mocked one.
    - **Machine credentials.** A machine credential that carries `SYSTEM_ADMIN` or `ODS_ADMIN` would get `Admin` capacity. T-10 must put `HumanCredentialGuard` on every write handler and test that a machine token gets 403.
    - **Year validation.** `capacityFor` with an out-of-range or non-integer year throws a 400 (`assertYearInRange`) instead of returning not-allowed. T-06 and T-10 must validate and coerce the KPI-year before calling it.
    - **Impersonation.** An impersonating admin writes with the target's carnet and capacity. T-06's history snapshot must record which identity actually wrote.
  - *Risk (low):* the carnet match uses the `utf8mb4_0900_ai_ci` collation (NO PAD). Whitespace fails closed. Leader check: `TRIM` fixes 0 of the 16 unmatched.
  - *Resilience:* the fixtures do no pre-clean in `beforeAll`. A killed run leaves rows behind, which makes the next run fail loudly (a false red, never a false green).
  - *Reliability:* the "quotes the generated SQL" test depends on earlier tests having run.
  - *Readability:* the integration spec uses `console.log` as its evidence channel.
  - *Resilience:* no filter on `org_units.status`. Version coverage already excludes deleted units; no leaking row could be constructed.
- **Decisions:**
  - Capacity falls back to the unit `code` when the covering version has no acronym.
  - A denied result is `{ allowed: false, capacity: null }`.
  - Editors return `Admin` before any carnet lookup.
- **Requirements covered:**
  - R-RPT-004: Details and AC.1, at the service layer. The HTTP 403 and "reads stay open" are deferred to T-10.
  - R-RPT-004 AC.3.
  - NFR-RPT-002: service half.
  - DC-2, DC-3.
- **spawns:**
  - implementer: 26 calls, 147,959 tokens, ended complete.
  - reviewer (security): 12 calls, 80,990 tokens, ended complete.
  - reviewer (reliability): 17 calls, 88,599 tokens, ended FAIL (adjudicated).
- **Running totals vs budget:** tasks 5/26 · LOC ≈ 3,850 / 24,000 · review rounds 6/39. Within budget.
- **Approval gate:** auto-approved (owner standing rule).

### T-06 — Write pipeline: save draft, submit, reopen, admin edit, history — PASS

- **Date:** 2026-12-10
- **Attempts:** 1
- **Effort:** xhigh, because the task covers authorization, concurrency and integrity.
- **JD-W3 premise readings (quoted by the Implementer; consistent with §5.1 and §6, so no Pivot):**
  - **Child 4's KPI-year lock order** is portfolio first, then KPI-year:
    - In `kpi-write.service.ts`, K5 does `lockPortfolio` at :280 and then `SELECT * FROM institutional_kpi_years WHERE id = ? FOR UPDATE` at :285.
    - K6 does the same at :399 and :404.
    - `lockPortfolio` is at :1081.
  - **The new pipeline** locks only the KPI-year, as the first statement (`report-write.service.ts:190-193`, `lockKpiYear` at :391). That is a subsequence of child 4's order, so the two cannot form a cycle.
  - **The `request.user` shape** is `RequestUser { sec_user_id: number; roles: number[] }` (`request-with-user.dto.ts:21-25`). It is the *effective* identity: while an admin simulates, the real admin is in `req.actor` (`jwr.middleware.ts:260-261`).
  - **Request scope:** child 4's write service is request-scoped through `CurrentUserUtil`. The new `ReportWriteService` is a singleton that takes `user: RequestUser`, the same way T-05's access service does. The design does not mandate request scope.
  - **The reporting year** is read by `KpiReportingYearResolver.resolve()` with no cache (`kpi-reporting-year.resolver.ts:21-24`).
- **Files changed:**
  - New, under `src/domain/entities/kpi-reporting/`:
    - `report-write.service.ts` and its `.spec.ts` (49 tests)
    - `dto/save-report.dto.ts`
    - `dto/reopen-report.dto.ts`
    - `dto/report-write.dto.spec.ts` (30 tests)
  - New: `test/kpi-reporting-write.integration-spec.ts` (17 tests).
  - Modified:
    - `kpi-reporting.module.ts`
    - `kpi-reporting.errors.ts` (adds `forbidden` and `notFound`)
    - `kpi-reporting.types.ts` (adds `KpiReportView`)
- **Red run (observed):**
  - Before the service existed, the run failed with `TS2307 Cannot find module './report-write.service'`. That is greenfield, not a behavioural red.
  - The behavioural reds are the falsifiers. Each was executed against the post-change code and then restored, and the md5 of the restored file matched the good copy:
    - **(a) Switch checked for ODS too.** `✕ R-RPT-002 scenario "Closed reporting"`: the ODS edit got a `ConflictException`. Integration: 1 failed, 16 passed.
    - **(b) Lock taken after loading the report.** `✕ leave exactly one report row, one winner and one version 409`. It expected a `ConflictException` and received `QueryFailedError: Deadlock found when trying to get lock`. Timing: `save-2: started +0ms, failed at +7ms`.
    - **(c) History always written.** `✕ R-RPT-009 AC.1: a save that changes nothing writes nothing`: an extra `SAVE_DRAFT` row appeared with `changes: {}`.
    - **(d) Year gate skipped for ODS.** `✕ R-RPT-003 AC.2: a past year is closed … ODS Admin and a System Admin alike`: `expected the write to be refused, but it succeeded`.
    - **Extra mutations, all red:** contribution gate removed, submitted lock removed, version gate removed.
- **Concurrency (disqualifier met):**
  - The test fires both first saves with `Promise.all` on two connections.
  - A barrier makes the lock holder poll `performance_schema.data_lock_waits` until it sees a waiter. If none appears within 2.5 s the test fails, so it can produce a false red but never a false green.
  - Run on the correct code: `save-1: started +0ms, ok at +10ms, rowVersion=1 | save-2: started +0ms, failed at +13ms, ConflictException | barrier: arrivals=1, maxWaiters=1`.
  - The assertions are SELECT counts: 1 report, 1 history row.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - The Implementer had not seen the totals of the full integration run. The Leader read them from its output file: `Test Suites: 9 failed, 1 skipped, 36 passed`. The only failures are the 9 pre-existing drift suites.
  - `npm run test:integration -- kpi-reporting institutional-kpis`: 10 suites / 112 tests.
  - Full server `npm test`:
    - The first run had 1 failure, in `institutional-kpis.controller.spec.ts` ("K0 as ODS Admin -> allowed: true"). Run alone it passed 129/129.
    - The re-run was **553/553 suites, 7147 tests**.
    - This is the **second transient failure of this suite** (T-01 was the first). It is a flaky test in child 4, not caused by this spec.
  - `npm run build`: exit 0. The Implementer had not run it.
  - `npx eslint src/domain/entities/kpi-reporting test/kpi-reporting-write.integration-spec.ts`: exit 0. The Implementer also proved this gate can go red with a probe file.
- **Reviewer verdicts (parallel lens reviewers, opus):**
  - **Spec conformance + risk/security lens: PASS.**
    - Gate order and texts match the §5.1 table exactly, and the order is pinned pair by pair in the unit spec.
    - R3/R4/R5 match §4 and §5.4.
    - The contribution gate applies to everyone.
    - The switch applies to units only, read through `ReportingSwitchResolver`.
    - The year gate applies to everyone and runs before `capacityFor`.
    - History is insert-only.
    - Judgment calls 1–8 are consistent with the spec or fall in gaps the spec leaves.
  - **Reliability/concurrency lens: PASS.**
    - The KPI-year lock is the first statement, and every report read comes after it.
    - The version check happens inside the lock.
    - A no-op returns before any write.
    - All of it is one transaction; a fault in the history insert rolls back.
    - The concurrency test really races.
    - No deadlock with child 4 K5 or K6.
- **ADVISORY (advisory, no rework):**
  1. **Reliability, high — constructed, NOT observed. Owner decision needed: design §5.1 step 2.**
     - *Mechanism:* under REPEATABLE READ, `loadReport`'s `SELECT … FOR UPDATE` on a missing key takes a gap lock on `uq_kpi_report_year_unit`. Two first saves on *different* KPI-years whose keys fall in the same gap each take the gap lock, then each INSERT is blocked by the other's lock, which ends in 1213.
     - *When:* the empty table on opening day is the worst case.
     - *Evidence so far:* falsifier (b) showed the same gap-lock deadlock is live on this DB, but for a single key.
     - *Remediation:* either run the pipeline at `READ COMMITTED`, or drop `FOR UPDATE` on the report read, since the KPI-year lock already serializes writers. Then add a two-KPI-year concurrent first-save test and observe it red first (KZ-014).
  2. **Spec gap — owner decision needed.** An ODS editor's R3 on a Submitted report can set `value: null`. The report stays Submitted but incomplete, and the chip can read "Complete · N of N". The §4 R3 table only says "stays Submitted". One option is to run `missingForSubmit` on `ADMIN_EDIT` of a Submitted report.
  3. *Resilience, constructed, not observed:* the transaction borrows extra pooled connections while it holds the lock: the resolvers, `capacityFor` and the metadata read. With mysql2's default pool of 10 and 10 or more concurrent writers on one KPI-year, the pool could starve until `innodb_lock_wait_timeout` (50 s). Fix: pass `manager` to those reads, or read the config before step 0.
  4. *Readability:* a reopen with no stored row gives a malformed message, `"…changed by another user at . Reload…"`.
  5. *Readability:* the REOPEN `changes` records `status` only, not the cleared `submitted_by` and `submitted_at`.
  6. *Readability:* `cleanText` trims non-blank descriptions, following child 4's convention.
  7. *Reliability:* field rules re-check the stored value on every save, so tightening the metadata later can make a description-only save return 400. A unit test pins this behaviour.
  8. *KZ-017:* the DB isolation level is not pinned in config. Advisory 1 depends on it.
- **Forward pointers:**
  - **T-08:** the report-count and lookup providers must not take locking reads on `institutional_kpi_reports` without first holding the KPI-year lock, so the KPI-year → report order is kept.
  - **T-10:**
    - Map raw MySQL 1213 and 1205 to a 409, which falsifier (b) shows would otherwise surface as 500.
    - Put `HumanCredentialGuard` on every write handler, and test that a machine token gets 403.
    - Test AC.1's "non-contributing unit → 403" over HTTP.
- **Decisions:**
  - **Identity in history:** the snapshot records the *effective* identity, `request.user`, which is the target user while an admin simulates. This follows profile-simulation R-IMP-003/R-IMP-004: domain audit rows must not carry the admin's id, and the real admin is recorded in `impersonation_actions`. This closes the T-05 forward pointer.
  - An omitted field means unchanged, and `null` clears it.
  - R4 by an ODS editor on a Submitted report re-runs the submit rules.
  - An unset reporting year is treated as closed (409).
  - `REPORT_DESCRIPTION_MAX` is 16000.
  - Only the KPI-year is locked, per §5.1 step 0.
  - The singleton service takes `RequestUser`.
- **Requirements covered (service layer; HTTP is proven in T-10):**
  - R-RPT-002: Details, *Closed reporting* including the BUT clause, AC.1.
  - R-RPT-003: Details, write half of AC.1, write half of AC.2.
  - R-RPT-004 AC.1, through the pipeline.
  - R-RPT-005: Details, *Save an empty draft*, AC.1 including the concurrent first saves, AC.2.
  - R-RPT-006 AC.1, server side.
  - R-RPT-007: *Missing items*, AC.1, server half of AC.2.
  - R-RPT-008: Details, *Admin edits a submitted report*, AC.1, server half of AC.2, AC.3.
  - R-RPT-009: Details and AC.1.
  - NFR-RPT-003.
- **spawns:**
  - implementer: 86 calls, 372,264 tokens, ended partial. Its Not Done items (the full integration totals and the build) were resolved by the Leader's re-run.
  - reviewer (spec/security): 24 calls, 114,324 tokens, ended complete.
  - reviewer (concurrency): not reported by host, ended complete.
- **Budget check (design §14, the planned check after T-06):**
  - Measured with `git diff --stat 94aedd940 -- server client`: **6,130 insertions, 18 deletions, 50 files**. Test files account for 4,418 lines (72%).
  - Proportional allowance for 6 of 26 tasks: ≈ 5,540 LOC, out of ≈ 24,000. The overrun is about +11%, which is inside normal variance. I1's server tasks carry the integration suites.
  - Review rounds: 9 Reviewer verdicts (6 tasks + 2 parallel-lens pairs + 1 adjudicated lens) against ≈ 9.0 proportional (1.5 × 6) and 39 for the whole spec.
  - Tasks: 6/26.
  - **Within budget. No tripwire.** This was reported to the owner at this gate, together with the two design decisions recorded under ADVISORY 1 and 2 above.
- **Approval gate:** **STOPPED for the owner.** The planned budget check is reported, and advisories 1 and 2 need design decisions before T-07 and T-09 build on the pipeline.

### Owner decisions on T-06 ADVISORY 1 and 2 (2026-12-11)

- **ADVISORY 1 → drop `FOR UPDATE` on the report read** (option recommended by the Leader). Recorded as design D-RPT-13 and §5.1 step 2.
- **ADVISORY 2 → validate on admin edit:** an ODS editor's R3 on a Submitted report re-runs `missingForSubmit`, and an incomplete result → `400 { missing }`. Recorded as design D-RPT-14, the §4 R3 table and requirements R-RPT-008 Details + AC.4.
- Both are delivered by the new task **T-06a**, added to `tasks.md` by this decision. It must land before T-08 and T-09. The owner answered through the Leader's question at the start of the 2026-12-11 session.
- **Approval mode for this run:** the owner's standing rule applies (memory `execute-autonomously-until-fatal-fail`).

### T-06a — Pipeline fixes: report read without `FOR UPDATE`, admin edit keeps a submitted report complete — PASS

- **Date:** 2026-12-11
- **Attempts:** 1
- **Effort:** high (concurrency + integrity, size S)
- **Files changed** (`server/researchindicators`): `src/domain/entities/kpi-reporting/report-write.service.ts`, `report-write.service.spec.ts`, `test/kpi-reporting-write.integration-spec.ts` (+211 / −7).
- **Change:**
  - `loadReport` (§5.1 step 2) is a plain read.
  - The KPI-year `FOR UPDATE` is still the transaction's first statement: the transaction opens at :191, `lockKpiYear` runs at :194 with its SQL at :396-397, and the first plain read is at :198.
  - `missingForSubmit` now runs when `kind === 'SUBMIT' || stored?.status === SUBMITTED`, inside `kind !== 'REOPEN'`. It checks the post-edit state, before the diff and before any write.
- **Isolation (KZ-017):** the scratch DB (MySQL 8.0.46) runs at `REPEATABLE-READ`, and the test asserts it. Dev and Prod isolation are not reachable from these tests.
- **Falsifiers (observed red by the Implementer):**
  - **(a)** Before the fix: `save-A: failed at +35ms, QueryFailedError: Deadlock found when trying to get lock … | save-B ok | barrier: arrivals=2, bothArrived=true`, which fails `toEqual(['ok','ok'])` at integration-spec :1182.
  - **(b)** With the admin-edit check removed: the clear-value integration test is red at :974 ("expected the write to be refused, but it succeeded"), and 3 service-spec cases are red.
  - **(c)** With `FOR UPDATE` put back: the deadlock comes back, and the SQL service test is red (`Expected pattern: not /FOR UPDATE/`).
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - Unit: 7 suites, 263 tests.
  - `npm run test:integration -- kpi-reporting`: 4 suites, 44 tests. Timing line: `save-B ok +8ms, save-A ok +35ms, arrivals=2, bothArrived=true`.
  - `npx eslint`: clean. `npm run build`: ok.
  - Full server `npm test`: **553/553 suites, 7152 tests**.
- **Reviewer (opus, lens checklist): PASS.** It confirmed:
  - The check fires only for SUBMIT, or for an ODS R3 on a stored Submitted report.
  - REOPEN and Draft saves are exempt.
  - Same-KPI-year serialisation holds, because the read view opens after the lock.
  - The two-KPI-year test meets the Disqualifier: one gap, `Promise.all`, a barrier after the report read, `bothArrived` asserted.
  - Scope stayed within the three files.
- **ADVISORY (advisory, no rework):**
  1. The refusal text "A submitted report must keep <items>." was chosen by the Implementer; the spec fixes only `{ missing }`. If UX copy should own this string, add it there.
  2. The check also blocks an ODS edit of a Submitted report that is *already* incomplete in the DB. No path to that state exists today. **Re-check when I3 lands** (`evidenceRequired: true` makes old Submitted reports lack evidence) → forward pointer to **T-22**.
  3. A barrier timeout makes the test go red, never falsely green. This is correct.
  4. `console.log` timing line in the test, same as the T-06 race test.
- **Forward pointers:** **T-22**, from ADVISORY 2. When `evidenceRequired` becomes `true`, decide whether ODS admin edits of Submitted reports created before I3 (no evidence) are refused.
- **Requirements covered:** R-RPT-005 AC.1 (still green), R-RPT-008 Details bullet + AC.4 (server), NFR-RPT-003, design D-RPT-13 and D-RPT-14.
- **spawns:**
  - implementer: 27 calls, 160,033 tokens, ended complete.
  - reviewer: 8 calls, 75,310 tokens, ended complete.
- **Budget running totals:**
  - Tasks: 7 of 27 (T-06a added by the owner).
  - LOC: ≈ 6,350 (+211).
  - Review rounds: 10.
  - Within the proportional allowance.
- **Approval gate:** auto-approved (owner's standing rule, memory `execute-autonomously-until-fatal-fail`).

### T-07 — Child 4: publish, back to draft, published-stays-complete, unit-removal port, status in reads — PASS

- **Date:** 2026-12-11
- **Attempts:** 1
- **Effort:** high (L, reverts delivered child-4 behaviour)
- **Files changed:**
  - Server, under `src/domain/entities/institutional-kpis/`:
    - Source: `institutional-kpis.controller.ts`, `institutional-kpis.module.ts`, `kpi-write.service.ts`, `kpi-read.service.ts`, `kpi-read.types.ts`, `dto/kpi-query.dto.ts`, `dto/kpi-swagger.dto.ts`.
    - New: `kpi-report-lookup.ts`, `kpi-completeness.labels.ts`.
    - Specs: `institutional-kpis.controller.spec.ts`, `.module.spec.ts`, `.swagger.spec.ts`, `kpi-read.service.spec.ts`, `kpi-write.service.spec.ts`, and new `kpi-report-lookup.spec.ts`.
  - Server tests: `test/institutional-kpis-write|read|delete-carry-forward.integration-spec.ts`, `test/institutional-kpis.app-boot.e2e-spec.ts`.
  - Client: `shared/interfaces/institutional-kpis.interface.ts`, `testing/kpi-list.fixtures.ts`, `testing/kpi-editor.fixtures.ts`.
  - Size: 22 files, about +1,330 / −63.
- **Change:**
  - **K12/K13** `POST /api/institutional-kpis/:kpiYearId/publish|unpublish` take `{ rowVersion }`. They carry `@Roles(ODS_ADMIN, SYSTEM_ADMIN)`, `HumanCredentialGuard` and Swagger, and are unversioned.
  - **Shared `changeStatus`.** Checks run in this order:
    1. the year is writable;
    2. the version matches;
    3. the KPI-year is not already in the target status (409 `already_published` / `not_published`);
    4. publish requires completeness on the stored state (409 `{ missing }`), and unpublish requires 0 reports through `KpiReportCountRegistry` (409 with the count).
  - Each status change bumps `row_version` and writes a change-log row `publish` / `unpublish` `{ status: { old, new } }`. Both actions are logged with `LoggerUtil`.
  - **K5:**
    - `assertNoReportOnRemovedUnits` returns 409 `unit_has_report`, naming the unit and Draft/Submitted, for KPI-years in any status. It runs before the no-change return.
    - On a Published KPI-year, any real change must leave the *new* state complete, else 409 `published_incomplete`.
  - **`KpiReportLookup` port:** empty with no provider. T-08 provides it.
  - **Reads:**
    - `status` on K1/K2/K4/K5/K11.
    - K1 `?status=` narrows `rows` only, because the cards are the whole year (R-KPI-018).
    - K11 still refuses a `status` query.
  - **Lock order:** portfolio first, then KPI-year — `kpi-write.service.ts:770` / `:775`, the same as K5 (:286/:291) and K6 (:419/:424).
- **Baseline reds (observed):** `grep -c status kpi-read.types.ts` → 0; `KpiReportLookup` files → 0.
- **Falsifiers (observed red, unit + integration):**
  - (a) Skipping completeness: `Expected constructor: ConflictException  Received value: null`.
  - (b) Counting `> 1`: unpublish with one report → `Received: null`.
  - (c) Completeness checked on the old state: the Published edit clearing `baseline` saves. `statement` is required, not a completeness item, so `baseline` stood in for the task's example.
  - (d) Disqualifier, wrong id counted: 4 unit tests red. The stub is keyed on the KPI-year id.
  - (e) Reversed lock order: the publish-vs-PATCH race deadlocked 5/5. The correct order passes 5/5.
  - (f) Carry forward copies the status: `- "DRAFT" + "PUBLISHED"`.
- **Swagger (dumped):**
  - K12 "Publish a KPI year (R-RPT-001)" and K13 "Move a published KPI year back to draft (R-RPT-001)": tag `Institutional KPIs`, bearer, body `KpiStatusChangeDto {rowVersion}`, responses 200/400/403/404/409.
  - K1 query `portfolioId*, year*, status?`.
  - `KpiYearStatus` enum `[DRAFT, PUBLISHED]` on `KpiYearDetailDto` and `KpiListRowDto`.
- **Client gate:** `tsc -p tsconfig.spec.json` has no errors in the KPI files; 1,331 pre-existing errors elsewhere. Proven to fail: removing `status` from a fixture gives TS2322.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - Server unit (institutional-kpis + kpi-reporting + entities.module): 25 suites / 956 tests.
  - Integration `institutional-kpis|kpi-reporting`: 10 / 122.
  - e2e app-boot: 9/9.
  - eslint clean, build ok.
  - Client kpi-setup: 14 suites / 549 tests.
  - Full server `npm test` (Leader). The first run failed only in `institutional-kpis.controller.spec.ts` (the "roles over HTTP, per handler" K0/K3 cases). Run alone, that suite passed 153/153. A clean re-run gave **554/554 suites, 7213 tests**. This is the **third transient failure** of this child-4 suite under the full run (after T-01 and T-06). It is a pre-existing flake, not caused by this spec. Note that I first read that run through `head -10`, which hid the totals (K-014); the re-run saved the whole log.
- **Reviewer (opus, lens checklist): PASS.**
  - R-RPT-001 server half, R-RPT-016 AC.1 and R-RPT-003 status-in-reads are met.
  - Publish cannot be forced by the client: `UpdateKpiDto` has no `status`, with `forbidNonWhitelisted`.
  - A refused unpublish persists nothing.
  - The Disqualifier is met.
  - Reversion items 1–3 hold.
  - Scope is clean: no T-08 provider, client changes limited to interface and fixtures, pipeline untouched.
  - Judgment calls (409 for the same-status case, K1 filtering rows only, the Published check only on a real change, the unit-removal check for Draft KPI-years, `getYearView`) are each consistent with the spec or fill a gap it leaves.
- **ADVISORY (advisory, no rework):**
  1. **RISK — owner decision.** Reached by reasoning; nobody has run it. A Published KPI-year can get stuck, with no edit, unit removal or Back to draft possible:
     - A unit has a Draft report on the KPI-year.
     - Org-structure admin then ends that unit, so it is no longer in `getYearView(year)`.
     - Every K5 edit then gets 409 `published_incomplete` ("X (not in the <Y> structure)").
     - Removing the unit gets 409 `unit_has_report`.
     - Unpublish gets 409 because reports exist.

     This follows design §5.3 as written. Options: judge only the items the edit touched, or allow removing a unit that has left the structure. Raised to the owner at this gate.
  2. `RawYearRow.status?` is optional, but the column is NOT NULL.
  3. `@ApiConflictResponse` on K12/K13 describes only the version conflict.
  4. The count seam and the lookup read on the provider's own connection, outside the transaction. This is safe only while every report writer takes the KPI-year lock → forward pointer to **T-08**.
- **Forward pointers:** **T-08**, from ADVISORY 4 and the T-06 forward pointer. The providers must not take locking reads on `institutional_kpi_reports` without the KPI-year lock, and every report writer must keep the KPI-year lock as its first statement.
- **Judgment calls recorded:**
  - 409 `already_published` / `not_published` (the spec has no such case).
  - Message texts for R-RPT-016 and unpublish (the spec elides them).
  - Falsifier (c) used `baseline`.
- **Requirements covered:** R-RPT-001 Details + both scenarios + AC.1–AC.3 + AC.4 server half; R-RPT-016 Details + AC.1; R-RPT-003 Details (status in reads).
- **spawns:**
  - implementer: 86 calls, 323,576 tokens, ended complete.
  - reviewer: 21 calls, 132,781 tokens, ended complete.
- **Budget running totals:**
  - Tasks: 8 of 27.
  - LOC: ≈ 7,680.
  - Review rounds: 11.
  - Proportional allowance at 8/27 ≈ 7,100 LOC — about +8%, within variance; the next planned check is after T-16.
- **Approval gate:** auto-approved (owner's standing rule). ADVISORY 1 was raised to the owner as information and does not stop the run.

### T-08 — Report-count provider and report-lookup provider — PASS

- **Date:** 2026-12-11
- **Attempts:** 1
- **Effort:** medium
- **Files changed** (`server/researchindicators`):
  - New `src/domain/entities/kpi-reporting/kpi-report-count.provider.ts` (`KpiReportCountsProvider`).
  - New `src/domain/entities/kpi-reporting/kpi-report-lookup.provider.ts` (`KpiReportLookupProviderImpl`).
  - Modified `kpi-reporting.module.ts`.
  - New `test/kpi-reporting-providers.integration-spec.ts` (9 tests).
  - About +500 lines.
- **Change:**
  - **Count provider.** Registers in `onModuleInit` behind the `getConsumerNames()` guard. Runs one grouped `SELECT kpi_year_id, COUNT(*) … GROUP BY`. `reports` counts every row (Draft and Submitted); `sharedContributions` is 0 until I2.
  - **Lookup provider.** Runs `SELECT org_unit_id, status … WHERE kpi_year_id = ? AND org_unit_id IN (…)`. No row means Not started.
  - **How both read (forward pointers from T-06 and T-07 honoured):** `DataSource.query` with plain non-locking reads on their own pooled connection. No `FOR UPDATE`, no `LOCK IN SHARE MODE`, no transaction. This is safe because every report writer takes the KPI-year lock first (§5.1 step 0, D-RPT-13).
- **Tests (real module graph, scratch DB — Disqualifier met):**
  - Delete with one Draft report → `409 {reports:1}`, and the row stays.
  - Back to draft with a Draft report → `409`, and with a Submitted report → `409`; the year stays PUBLISHED.
  - Unit removal names *Draft* and *Submitted* (`rule: unit_has_report`).
  - A Not-started unit is removable.
  - With no reports, delete and Back to draft both succeed (controls).
  - Registry counts are 0, 1 and 2 by `SELECT`.
- **Falsifiers (observed red):**
  - **F1 — count Submitted only:** 3 of 9 tests red.
    - The count test fails on a diff.
    - Back to draft with a Draft report fails.
    - Delete with a Draft report fails with `QueryFailedError` where an `HttpException` was expected: the FK RESTRICT backstop caught the delete, not a `200` as the task predicted. The observed red is recorded as seen (KZ-014). The Reviewer judged it stronger evidence, since the test asserts `HttpException` + `409 {reports:1}`, which the FK alone cannot satisfy.
  - **F2 — no registration:** 7 of 9 tests red ("expected the write to be refused, but it succeeded"; registry `Received array: []`). Only the two no-report controls stayed green.
- **A-16 note (task scope):** child 4's *joint off* block fires for the first time at I2 (**T-17**), when entry rows exist. Before then `sharedContributions` is always 0, so joint off cannot be blocked by reports and is not tested here.
- **Evidence re-run (Leader inline, non-author): VERIFIED**
  - Unit (institutional-kpis + kpi-reporting): 24 suites / 949 tests.
  - Integration `institutional-kpis|kpi-reporting`: 11 / 131.
  - eslint clean; build ok.
  - Full server `npm test`: 553/554 suites, 7212/7213 tests. The single failure is `institutional-kpis.controller.spec.ts` › "K10 as Contributor -> allowed: false" (`Expected: 403, Received: 404`). Run alone, that suite passed 153/153.
  - This is the **fourth** transient failure of this child-4 suite under the full run (T-01, T-06, T-07, T-08), each time on a different role case. It is pre-existing and not caused by T-08, which does not touch the controller. Recorded as a known flake. Fixing it is outside this spec.
- **Reviewer (opus, checklist with 4 lenses): PASS.** It confirmed:
  - The Disqualifier: real `InstitutionalKpisModule` singletons, ports not stubbed.
  - The three blocks end to end, each with a control.
  - Both forward pointers.
  - F1's foreign-key red is valid.
  - Clean scope.
- **ADVISORY (advisory, no rework):**
  1. **Design names drifted.** Design §5.8 and §2.1 said `ReportCountProvider` / `report-count.provider.ts` / `'kpi-reporting'`; the code uses `KpiReportCountsProvider` / `kpi-report-count.provider.ts` / `'KPI reporting'`, matching the sibling registries. **Execute-time spec edit (Leader, 2026-12-11):** design §2.1 tree, §1 diagram and §5.8 now use the built names. This changes no meaning; it is carried to the next Reviewer as a named check.
  2. The A-16 note was missing; it is added above.
  3. The cast `row.status as KpiReportLookupStatus` trusts the DB enum. If I2 ever adds a third status, any status that is not `SUBMITTED` would read "Draft". Re-check at I2.
  4. Each port call takes a second pooled connection while child 4 holds one. This is not reachable at the default pool size.
- **Requirements covered:**
  - R-RPT-017 Details + AC.1 first clause.
  - R-RPT-001 AC.2 second clause, end to end.
  - R-RPT-016 AC.1, end to end.
  - Reversion challenge 3 (consumers re-run with real counts).
- **spawns:**
  - implementer: 13 calls, 121,649 tokens, ended complete.
  - reviewer: 10 calls, 74,396 tokens, ended complete.
- **Budget running totals:**
  - Tasks: 9 of 27.
  - LOC: ≈ 8,180.
  - Review rounds: 12.
  - Proportional allowance at 9/27 is about 8,000 LOC, so about +2%. Within budget.
- **Approval gate:** auto-approved (owner's standing rule).

### T-09 — Read service: context, home, KPI page, dashboard read — PASS

- **Date:** 2026-12-11
- **Attempts:** 2. Attempt 1 failed review; attempt 2 passed.
- **Effort:** high on attempt 1, raised to xhigh for the rework.
- **Files changed** (`server/researchindicators`), about +2,510:
  - New:
    - `src/domain/entities/kpi-reporting/report-read.service.ts` and `report-read.service.spec.ts`
    - `dto/dashboard-kpi.dto.ts` and `dto/dashboard-kpi.dto.spec.ts`
    - `test/kpi-reporting-read.integration-spec.ts` (27 tests)
  - Modified: `kpi-reporting.types.ts` (read types, `DashboardKpi`) and `kpi-reporting.module.ts` (provider and export).
- **JD-W3 readings (quoted):**
  - **Deadline:** `institutional-kpi-year-setting.entity.ts:14` reads "Reporting deadline per portfolio and year (R-KPI-017), free text.", and `:31-38` declares `reporting_deadline` as nullable `varchar(200)`. It is read through child 4's `kpi-read.service.ts:561-571` `getReportingDeadline(portfolioId, year)`, which T-09 reuses. This matches the design.
  - **Portfolio:** child 4 has **no** by-year selection. `requirePortfolio` (`kpi-read.service.ts:575`) takes an id. The design's rule ("the portfolio whose range contains the reporting year") is therefore new in this task. It matches the repo's three existing by-year selections:
    - `portfolio.util.ts:33,39` (`is_active` and the range)
    - `framework-read.service.ts:204-213`
    - `get_portfolio_id_by_result`

    A-11 replaces their tie-break with a `409`. This is not a Pivot: the design states the rule, and only the code source differs.
- **Home query (KZ-017).** Captured from `DataSource.query`:
  ```
  SELECT r.kpi_year_id, r.org_unit_id, r.status, r.value, r.description, r.row_version, r.last_saved_at, r.last_saved_capacity, r.submitted_at, CONCAT_WS(' ', u.first_name, u.last_name) AS saved_by_name FROM institutional_kpi_reports r LEFT JOIN sec_users u ON u.sec_user_id = r.last_saved_by WHERE r.kpi_year_id IN (?, ?, ?, ?, ?, ?) ORDER BY r.kpi_year_id, r.org_unit_id
  ```
  It runs once, with 6 ids; the Draft KPI-year is absent from them.
- **Attempt 1.**
  - Falsifiers, each observed red:
    - **(a)** Calculator counts drafts: 5 tests red. Tiles expected 3/1, got 5/3. KPI-001 expected 4 / 40% / "Partial · 1 of 3", got 13 / 100% / "2 of 3".
    - **(b)** No Published filter: 9 tests red. KPI-003 appears, the dashboard returns 7 rows instead of 6, and the SQL `IN` clause has 7 params instead of 6.
    - **(c)** Dashboard computes its own sum: the AVERAGE KPI-002 is 120 instead of 60.
    - The DTO mutual-assignability check is proven able to fail (TS2322).
  - Greenfield: all 27 integration tests passed on the first run, so there was no behavioural red before the falsifiers.
  - **Evidence re-run (Leader inline): VERIFIED.**
    - Unit: 9 suites, 270 tests.
    - Integration (kpi-reporting): 6 suites, 80 tests.
    - eslint and build: OK.
  - **Reviewer (opus): FAIL** (verbatim):
    > 1. **Discovered Issue:** `dashboardRead` returns each unit's stored value regardless of status: `value: stored.get(unit.orgUnitId)?.value ?? null` (report-read.service.ts, `dashboardRead` → `units:` mapping). The integration test pins this for K5 unit C: `status: 'DRAFT', value: 2` — a Draft value reaches the dashboard read child 6 consumes.
    >    * **Violated Rule:** requirements.md R-RPT-010, scenario "Drafts never count": "BUT it must NOT include POD's 5 anywhere: not in the value, a tile or the dashboard read"; and R-RPT-010 Details: "Only submitted values count — in every value, tile, flag and dashboard read".
    >    * **Remediation Suggestion:** in R6 `units[]`, return `value` only for SUBMITTED reports (null otherwise), or source it from the calculator's submitted set; update the `DashboardKpiDto`/`DashboardKpiUnit` description and flip the K5 test to expect `value: null` for the Draft unit. Leave R2 page cards (R-RPT-015) showing stored Draft values — reads are open (D-9) and the scenario's list does not name the page.
  - Leader adjudication: the issue is in scope and the spec text is explicit. The rework went to the **same** worker (it held the context), with the report copied verbatim and effort raised to xhigh.
- **Attempt 2.**
  - Change: `dashboardRead` now uses `submittedValue()` (`report-read.service.ts:401`, helper at `:666`), which returns the value only for SUBMITTED reports and `null` otherwise. The DTO and type descriptions were updated to match.
  - Tests: K5 unit C now expects `null`. A loop asserts `null` for every unit that is not SUBMITTED. K1 is pinned to `[4, null, null]`.
  - Falsifier: with the old mapping restored, the test reports `- "value": null  + "value": 2` at `:1172` (1 failed, 26 passed). The fix was then restored.
  - **Evidence re-run (Leader inline): VERIFIED.**
    - Unit: 9 suites, 270 tests.
    - Integration: 6 suites, 80 tests.
    - eslint and build: OK.
    - Full server `npm test`: **556/556 suites, 7220 tests**, with no flake this run.
  - **Reviewer (opus, same context): PASS.** The fix holds, nothing else changed, and checks A–F from attempt 1 still stand:
    - Every number comes from the calculator.
    - Drafts stay hidden, and R2 returns 404 for them.
    - The year strip follows R-RPT-003.
    - The Disqualifier is met: K1 has Submitted, Draft and Not started units.
    - Scope is clean: no endpoints.
- **Judgment calls (Reviewer: all consistent with the spec; none needs the owner):**
  1. The portfolio must be `is_active = 1`.
  2. `canEdit` is true when the year is the reporting year and the caller is an editor or a member. It leaves out the switch and the report status, which the client combines (§8.1).
  3. Units are marked and the default is chosen by reporting-year membership. Editors default to `null`. Selector order: my units first, then the org year-view order.
  4. R1 with no unit returns all departments and includes `defaultUnitId`, plus a per-row `unitStatus`.
  5. R2 with no unit picks the caller's first contributing unit. A non-contributing unit returns `contributes:false`; an unknown unit returns 404.
  6. A year outside the portfolio returns child 4's 400 `out_of_range`. R1 and R6 resolve the portfolio from the reporting year (B-20).
  7. In I1, `isStar` is always false.
  8. The service reuses child 4's `readYear` and `getDetail`.
- **What the tests cannot reach (declared in the spec header):**
  - HTTP, guards and the envelope (covered in T-10).
  - The real reporting year: it is stubbed, with fixture year 2034 in a fixture portfolio spanning 2031–2035.
  - The JWT and profile simulation.
  - Org-structure repository queries, which the SQL capture does not see.
- **ADVISORY (no rework):**
  1. **RISK:** R2 opens any published KPI-year by id without checking that it belongs to the resolved portfolio. Not reachable today: A-11 and `is_active` rule out a second active portfolio.
  2. R6 `units[].unitTarget` is returned in every mode, while R2 returns `null` outside BY_UNIT. Whether child 4 stores unit targets in ORGANIZATION mode was not checked. **Forward pointer to child 6** (the dashboard consumer) and to T-10's Swagger description.
  3. The `lastUpdate` tile compares ISO strings, which works only while `iso()` stays the only formatter.
  4. Each read runs one redundant grouped count query, through `readYear`.
- **Requirements covered (data/service layer; HTTP in T-10):**
  - R-RPT-003: Details, AC.1 read half, AC.2 read half.
  - R-RPT-004 AC.2.
  - R-RPT-010 AC.3 and the scenario *Drafts never count* (dashboard read).
  - R-RPT-012 data, AC.1 data, AC.2 data.
  - R-RPT-013 data and AC.1.
  - R-RPT-014 data.
  - R-RPT-015 data.
  - R-RPT-018: Details and AC.1.
  - R-RPT-019 badge data.
- **spawns:**
  - Implementer, attempt 1: 53 calls, 304,318 tokens, ended complete.
  - Reviewer, attempt 1: 25 calls, 127,250 tokens, ended FAIL.
  - Implementer, attempt 2 (same worker, resumed): 3 calls; the host reported 310,047 tokens cumulative. Ended complete.
  - Reviewer, attempt 2 (same reviewer, resumed): 8 calls; the host reported 135,198 tokens cumulative. Ended complete.
- **Budget running totals:**
  - Tasks: 10 of 27.
  - LOC: about 10,700.
  - Review rounds: 14.
  - The proportional allowance at 10/27 is about 8,900 LOC and 15.6 rounds. LOC is about +20% over. That is above the earlier variance but under the tripwire, so the next planned check stays after T-16. Cause: this task's integration suite alone is about 1,900 lines. Test code is about 72% of the spec's LOC.
- **Approval gate:** auto-approved under the owner's standing rule. A rework that ends in PASS is routine progress.

### T-10 — Controller, Swagger, guards, route order, e2e role matrix — PASS

- **Date:** 2026-12-11
- **Attempts:** 1
- **Effort:** high
- **Review mode:** two lens reviewers in parallel, because this task sits on the authorization edge.
- **Files changed** (`server/researchindicators`), about +2,380 lines:
  - New, under `src/domain/entities/kpi-reporting/`:
    - `kpi-reporting.controller.ts` and its `.spec.ts` (54 tests)
    - `kpi-reporting.swagger.spec.ts`
    - `dto/report-query.dto.ts`, `dto/report-swagger.dto.ts` and `dto/report-swagger.dto.spec.ts`
  - Modified: `kpi-reporting.module.ts`.
  - New: `test/kpi-reporting-http.e2e-spec.ts` (40 tests).
- **Change:**
  - **Routing.** `/api/kpi-reporting` is mounted unversioned. Routes are declared in this order: `GET context`, `GET read`, `GET /`, `GET :kpiYearId`, `PUT :kpiYearId/units/:orgUnitId`, `POST …/submit`, `POST …/reopen`.
  - **Guards.** `HumanCredentialGuard` is on R3, R4 and R5. Reads have no `@Roles`, per the design §4 legend and D-9; access is decided by `ReportingAccessService`.
  - **Validation.** A strict `ValidationPipe` runs on every handler, and ids are checked with `@IsInt @Min(1)` before the service is called.
  - **Swagger.** `@ApiTags('KPI reporting')`, `@ApiBearerAuth`, `@ApiOperation` and per-param docs on every route. The R6 description states that `unitTarget` is returned in every mode.
- **JD-W3 (quoted).** `institutional-kpis/kpi-exception.filter.ts:18-19` holds the errno constants and `:59` the class `KpiExceptionFilter`. `isLockConflict` matches 1213/1205 or `ER_LOCK_DEADLOCK`/`ER_LOCK_WAIT_TIMEOUT`, and maps them to `conflict(KPI_CHANGE_IN_PROGRESS, {retryable:true})`. Child 4 applies the filter at `institutional-kpis.controller.ts:108`; T-10 reuses it at `kpi-reporting.controller.ts:98` (B-15).
- **e2e.**
  - Boots the real AppModule on the scratch DB with `ARI_LOCAL_AUTH_BYPASS=false`.
  - Real components: the access service, org structure, carnet, `RolesGuard`, `HumanCredentialGuard`, the pipe and the filter.
  - The machine token is real: an `app_secrets` bcrypt entry whose responsible user holds ODS_ADMIN.
  - User personas come from a stubbed `RoarManagementService.validateToken`. The Reviewer confirmed this replaces only the signature and expiry checks.
  - **Not reached (KZ-017):** a real ROAR/Cognito JWT, profile simulation, and I2–I4.
- **Role matrix (HTTP):**
  - **Reads:** 200 for all 8 signed-in personas, including no-carnet and machine. 401 with no token or an unknown token.
  - **R3, 18 cases:**
    - Editors get 200 with capacity `ADMIN`; director and delegate get 200 with capacity `UNIT`.
    - Non-member, non-contributing unit C (also for ODS), no-carnet and machine token each get 403, with no row written.
    - With the switch off, the unit gets 409 and ODS gets 200.
  - **R4 and R5:** full matrix covered.
  - **Other cases:**
    - A removed delegate gets 403 on the next request (AC.3).
    - A stale version gets 409.
    - Bad ids get 400.
- **Falsifiers (observed red):**
  - Route order reversed: 6 unit tests and 10 e2e tests red.
  - `HumanCredentialGuard` dropped: 6 unit tests and 5 e2e tests red (`Expected: 403 / Received: 200`, a real machine token writing).
  - Greenfield red: R6 was missing `@UsePipes`, so `?year=abc` returned 200. Fixed in the same attempt.
  - Build observed red: `TS2322` at `kpi-reporting.controller.ts:350`. Then green (K-004).
- **Lock mapping (real, 1205):** `[T-10 lock] waited 50258 ms -> 409 {"description":"Another change is in progress, try again","retryable":true}`. The retry returns 200, which also proves the timed-out request left no row.
- **Swagger (booted app, tag `KPI reporting`):** `GET /api/kpi-reporting | GET …/context | GET …/read | GET …/{kpiYearId} | POST …/{kpiYearId}/units/{orgUnitId}/reopen | POST …/submit | PUT …/{kpiYearId}/units/{orgUnitId}`. Params are asserted per route.
- **Consumer `test/app.e2e-spec.ts`.**
  - The Implementer did not run it: it boots AppModule against `ARI_MYSQL_*`, the shared remote DB, and it hung.
  - **Leader decision:** run it retargeted to the scratch DB through env override (`ARI_MYSQL_HOST/NAME/USER_NAME/USER_PASS` ← `ARI_TEST_MYSQL_*`, `DB_PORT` ← 3307) → `✓ / (GET)`, 1/1 passed. This never touched the shared DB.
- **Evidence re-run (Leader inline, non-author): VERIFIED.**
  - Unit (kpi-reporting + institutional-kpis): 29 suites, 1017 tests.
  - e2e `kpi-reporting-http` + `institutional-kpis.app-boot`: 2 suites, 49 tests. The lock line was reproduced: 50332 ms → 409.
  - Integration `kpi-reporting`: 6 suites, 80 tests.
  - eslint clean, build ok.
  - **Full server `npm test`: 559/559 suites, 7281 tests.**
  - Residue on scratch after the run: 0 `sec_users` in the 9_110_000_xxx band, 0 `__K10_` portfolios, 0 reports. `KPI.REPORTING_OPEN` is `false`.
- **Reviewers (opus, parallel lenses):**
  - **Conformance + security: PASS.** No write path is reachable by a machine token or a non-member. Reads require sign-in. No `@Roles` on reads, which matches the design. The R1/R2 nested bodies are documented as `object`, which is acceptable under requirements §9. The stubbed `validateToken` does not weaken the authorization proof. Scope is clean.
  - **Reliability + resilience: PASS.** The envelope is kept on every error path. Domain errors pass through. A raw error becomes a fixed 500 with no leak. 1213/1205 map to 409 on R3, R4 and R5. No path reads through a TTL cache (K-016). The validation pipe is strict.
- **ADVISORY (no rework):**
  1. A non-member can tell which `kpiYearId`s exist from the 404 on writes. No new disclosure, since R1 already lists them.
  2. If the e2e is killed before `afterAll`, the switch value stays as the last test left it. Scratch only.
  3. R1/R2 are typed as `object` in OpenAPI → **forward pointer T-13**: the client interfaces are written by hand from the service types.
  4. Killed runs are not self-healing: there is no pre-clean by prefix, so a killed run makes later runs fail loudly until cleaned by hand.
  5. The real-lock test depends on `innodb_lock_wait_timeout` (50 s). It has about 70 s of headroom against jest's 120 s, and costs about 50 s per `test:e2e` run.
  6. The e2e and the integration suites both write `KPI.REPORTING_OPEN` on the same scratch schema. Never run `test:e2e` and `test:integration` concurrently (§4.3).
  7. The ids have no `@Max`, so `1e20` passes `IsInt` and reaches the service. Not executed; expected to end in 404/403.
  8. The mocked 409 cases reject all three services at once, so wrong wiring of a handler would not show there. The wiring tests cover it elsewhere.
  9. The fixture KPI-years sit in portfolio 2090–2090 with the reporting year. Writes accept them, so the pipeline does not check that the portfolio covers the year. Normal setup cannot create that state.
- **Requirements covered:** R-RPT-004 AC.1 (seven personas plus machine), AC.2 and AC.3; R-RPT-002 AC.1 end to end; NFR-RPT-002; requirements §9 (Swagger on R0–R6).
- **spawns:**
  - Implementer: 63 calls, 274,793 tokens, ended complete. `app.e2e-spec` was not run and was resolved by the Leader's scratch run.
  - Reviewer (security): 19 calls, 119,011 tokens, ended complete.
  - Reviewer (reliability): 14 calls, 114,393 tokens, ended complete.
- **Budget running totals:**
  - Tasks: 11 of 27.
  - LOC: about 13,100.
  - Review rounds: 16.
  - The proportional allowance at 11/27 is about 9,800 LOC and 15.9 rounds. LOC is about +34%, rounds about +1%.
  - **Rising trend:** +11% at T-06, +20% at T-09, +34% now. The cause is the same: the integration and e2e suites, with the T-10 e2e alone at about 1,300 lines. Not yet the tripwire, which is the planned check after T-16, but it is **reported to the owner at this gate**.
- **Approval gate:** auto-approved under the owner's standing rule, with the budget trend reported to the owner.

### T-13 — Client shell: routes, sidebar, interfaces, API methods, status chip — PASS (awaiting owner visual approval; not committed)

- **Date:** 2026-12-14
- **Order note:** T-13 ran before T-11 and T-12. T-11's first step (P-24) needs an owner SSO sign-in, which was still to be arranged. T-13 unblocks T-14/T-15. Both are client tasks, so they ran one after the other, never in parallel.
- **Attempts:** 1
- **Files changed** (client, under `src/app/`):
  - Modified:
    - `app.routes.ts`
    - `app.routes.spec.ts`
    - `shared/components/alliance-sidebar/alliance-sidebar.component.{ts,html,scss,spec.ts}`
    - `shared/services/api.service.ts`
    - `shared/services/api.service.spec.ts`
  - New:
    - `shared/interfaces/kpi-reporting.interface.ts`
    - `pages/platform/pages/institutional-indicators/report-kpis/report-kpis.component.ts` (placeholder)
    - `…/report-kpis/kpi-report-page/kpi-report-page.component.ts` (placeholder)
    - `…/report-kpis/components/status-chip/status-chip.component.{ts,html,scss,spec.ts}`
    - `…/report-kpis/components/role-badge/role-badge.component.{ts,spec.ts}`
  - Docs: `design.md` §8.2 (see decisions).
  - Diff: 17 files, +769 / −108.
- **Red runs (observed):**
  - **Falsifier 1: item gated behind `canAccessOdsAdmin()`.** The sidebar spec went red: `Tests: 3 failed, 67 passed, 70 total`. The failures included "shows Report KPIs, expanded, to a user with no admin role and no Administration block". After restoring, 70/70 pass.
  - **Falsifier 2: hex literal in the chip SCSS.** The grep returned `15:  color: #4c5158;`. After restoring, it returns no hit.
- **Implementer verification:**
  - Full client `npm test`: 431/432 suites and 10242/10242 tests. The failed suite had zero failed tests, and a different suite failed on each run, which is the known runner flake. Each suite passed when run alone.
  - Lint clean.
  - `tsc -p tsconfig.spec.json` reports no error in any touched line.
- **Evidence re-run (Leader inline, non-author): VERIFIED.**
  - `npm test -- --silent` → `Test Suites: 432 passed, 432 total` / `Tests: 10244 passed, 10244 total`.
  - `npm run lint -- --quiet` → "All files pass linting."
  - The chip hex grep exited 1, meaning no hit.
- **Contrast** (WCAG, values from `colors.scss`, script in the session scratchpad):
  - Not started: 7.44:1.
  - Draft and Partial: 6.41:1.
  - Submitted and Complete: 6.20:1.
  - Dark theme, Submitted/Complete pair: **2.27:1**. These are existing token values that were not changed. This is a design-token finding for `docs/ux-ui/design.md`, left for `/akili-archive`.
- **Reviewer (opus, checklist): PASS.**
  - The routes have no guard beyond the shell's `rolesGuard` and are lazy.
  - The Disqualifier is met: the `NONE` user sees the item in both the expanded and the collapsed sidebar, asserted in the DOM.
  - The Administration markup was moved into `ng-template`s verbatim.
  - API paths and verbs match the controller and are unversioned.
  - The interfaces match `kpi-reporting.types.ts` field by field.
  - There is no scope creep.
- **ADVISORY (no rework):**
  1. The chip text was inconsistent between design §8.2 and the requirements. This is resolved by the spec edit below.
  2. The chip builds the Partial/Complete text on the client instead of showing the server's `completenessChip`. Today the two give the same text, but they can drift. **Forward pointer T-14/T-15:** pass `completenessChip` through as the chip text (R-RPT-010: the client shows server values).
  3. Dark-theme contrast of the Submitted/Complete pair is 2.27:1 (finding recorded above).
  4. An ODS editor with no `myUnits` sees the badge read "Viewer", which is a literal reading of R-RPT-019. **Product question for the owner before T-14 mounts the badge.**
  5. The new sidebar heading copies the existing `text-[#8D9299]` hex from the Administration heading. `administration*` names now also serve a group every user sees.
  6. The new group's expanded state shares the map keyed by group id. The id is unique, so there is no collision.
- **Implementer's Not Done / Assumptions** (verbatim summary; nothing owed, so no continuation):
  - The chip text follows the requirements and the server ("·").
  - Three existing sidebar spec selectors are scoped to `.administration-block`.
  - The badge shows "Viewer" for an ODS editor with no units.
  - The badge takes R0 as an input and is not mounted yet (T-14).
  - The pages are placeholders.
  - The task was not committed.
- **Decisions made:**
  - **Execute-time spec edit:** `design.md` §8.2 lines 502–503 changed from "Complete: N of N submitted" / "Partial: X of N submitted" to "Complete · N of N" / "Partial · X of N submitted". This is a factual correction to match requirements line 325 (R-RPT-011), design §5.5 line 376 and the server's `completenessChip`; no requirement's meaning changes.
  - Correction Closure sweep: `grep -rn "Complete: N\|Partial: X"` over the spec folder returns 0 hits.
  - The Reviewer brief for the next task carries "conformance to design.md §8.2 as amended 2026-12-14".
- **Requirements covered:** R-RPT-019 Details + AC.1 (client), R-RPT-011 chip texts, NFR-RPT-005 (chip tokens, contrast quoted).
- **spawns:**
  - Implementer: 43 calls, 198,749 tokens, ended complete.
  - Reviewer: 13 calls, 98,651 tokens, ended complete.
- **Budget running totals:**
  - Tasks: 12 of 27.
  - LOC: about 13,870.
  - Review rounds: 17.
  - The proportional allowance at 12/27 is about 10,670 LOC and 17.3 rounds, so LOC is about +30% and rounds are on plan. The LOC trend dipped from +34%. The planned tripwire check is after T-16.
- **Still owed before the commit:** owner visual approval of the sidebar item on the native stack (done criteria, memory `no-commit-before-visual-approval`).
- **Approval gate:** routine progress is auto-approved under the owner's standing rule. The visual-approval stop waits for the owner.

### T-12 — KPI setup client: status column, filter, Publish and Back to draft — PASS (awaiting owner visual approval; not committed)

- **Date:** 2026-12-14
- **Attempts:** 1
- **Tree:** T-13's reviewed changes, uncommitted, were already in the tree. The T-12 diff was taken against a tree snapshot of that state (`git write-tree` on a temporary index), so it holds T-12 only: 17 files, +397 / −15.
- **Files changed** (KS = `client/.../administration/ods-admin/kpi-setup`):
  - Shared:
    - `shared/interfaces/institutional-kpis.interface.ts`: optional `missing?` and `reports?` added to `KpiConflictPayload`.
    - `shared/services/api.service.ts` and its spec: `POST_KpiPublish` and `POST_KpiUnpublish`. T-13's block is intact.
  - Utilities:
    - `KS/kpi-list.util.ts` and its spec
    - `KS/kpi-editor.util.ts`: `statusConflictText`
  - Page specs:
    - `KS/kpi-setup-list.component.spec.ts`
    - `KS/kpi-setup.component.spec.ts`: select count 9 → 10.
  - Components:
    - `KS/components/kpi-table/*.{ts,html}`
    - `KS/components/kpi-filters/*.{ts,html}`
    - `KS/components/kpi-editor/*.{ts,html,spec.ts}`
    - New: `KS/components/kpi-year-status-chip/*.{ts,scss}`
- **Baseline grep:** `grep -c publish …/institutional-kpis.interface.ts` read `1` before T-12, not the `0` in tasks.md. T-01 had added `'publish'` to `KpiChangeAction`. It still reads `1`. The behavioural reds are below.
- **Red runs (observed):**
  1. **Publish shown regardless of completeness.** I deleted `this.missing().length === 0` from `canPublish`.
     - `kpi-editor.component.spec.ts` › "does not offer Publish on an incomplete Draft KPI year" went red: 1 failed, 108 passed.
     - Restored → green.
  2. **Filter on the label instead of the value.** `kpi-list.util.spec.ts` › "filters on the status value, not on its label (R-RPT-001)" went red: 1 failed, 42 passed.
     - Restored → green.
     - **Substitution, recorded at the Reviewer's request:** the task's literal "renamed-label case" was not feasible, because `kpiStatusText` is not injectable. The discriminator used instead is a row with an unknown status `'ARCHIVED'`. A label-based filter folds it into "Draft"; a value-based filter does not.
     - The Reviewer confirmed that every label-based filter except one goes red. The exception uses a one-to-one label map, which gives the same results as comparing the value.
- **Implementer verification:**
  - Client `npm test`: 432/432 suites, 10261 tests.
  - Lint clean.
  - `tsc -p tsconfig.spec.json`: no error on touched lines (940 repo-wide, all pre-existing).
- **Evidence re-run (Leader inline, non-author): VERIFIED.**
  - Run 1: `Test Suites: 1 failed, 431 passed` / `Tests: 10245 passed`. One suite failed with zero failed tests, which is the known runner flake (memory `client-jest-flaky-suites`).
  - Run 2: `Test Suites: 432 passed, 432 total` / `Tests: 10261 passed, 10261 total`. This matches the Implementer.
  - `npm run lint -- --quiet` → "All files pass linting."
  - The chip hex grep returns no hit (exit 1).
- **Reviewer (opus, checklist): PASS, no issues.**
  - The publish and unpublish paths and the `{ rowVersion }` payload match the controller and `KpiStatusChangeDto`.
  - The client completeness mirror is child 4's existing `kpiCompleteness`. Its 13 keys match the server's `completenessLabel` keys one for one, and the server still decides.
  - 409 handling:
    - Rule conflicts open the alert host with escaped text.
    - The missing items are always shown.
    - The report count comes through the server description, and a spec asserts it.
    - Version, lock and closed-year conflicts take the existing `onSaveFailure` path.
  - The Disqualifier is met: every fixture mixes Draft and Published.
- **ADVISORY (no rework):**
  1. **Spec gap:** design §8.2 names no Published chip pair. The Implementer used `--ac-green-600` on `--ac-green-100` (the Submitted/Complete pair, 6.20:1) and flagged it in the SCSS. **Owner decision pending.** §8.2 gets amended after the owner answers; the Leader does not amend it alone.
  2. **Unrequested addition:** a sortable Status column and a `status` sort field. Small and tested. Accepted and recorded.
  3. **Addition that narrows behaviour:** Publish is hidden while the form has unsaved edits, because K12 publishes the stored state. There is no hint explaining why; a "Save to publish" note was suggested.
  4. **Possibly stale editor after a rule 409:** on `already_published` / `not_published`, the editor keeps the stale status until it is reopened. Not shown to be reachable; it depends on whether the server checks the status before `rowVersion`.
  5. `statusConflictText` uses a substring `includes`. A short label inside a longer one could hide an item; not reachable with today's labels.
- **Implementer's Not Done / Assumptions** (summary; nothing owed, so no continuation):
  - The Published chip pair (advisory 1).
  - Owner visual approval is owed.
  - The sort addition (advisory 2).
- **Requirements covered:** R-RPT-001 Details (client), AC.4 client half, scenarios client half (409 messages); NFR-RPT-005 (chip through tokens).
- **spawns:**
  - Implementer: 43 calls, 187,560 tokens, ended complete.
  - Reviewer: not reported by host, ended complete.
- **Budget running totals:**
  - Tasks: 13 of 27.
  - LOC: about 14,280.
  - Review rounds: 18.
  - The proportional allowance at 13/27 is about 11,560 LOC and 18.8 rounds, so LOC is about +24% and rounds are on plan.
- **Still owed before the commit:**
  - Owner visual approval: status column, filter, chip colours, and the placement of Publish / Back to draft.
  - Owner decision on the Published chip colour.
- **Approval gate:** routine progress is auto-approved under the owner's standing rule. The visual-approval stop waits for the owner.

### Owner visual approval — T-12 and T-13 (2026-12-14)

- **Owner (chat, 2026-12-14):** "ya vi T-12 y T-13, haz los commits". The owner reviewed both tasks on their native stack and asked for the commits.
- **Coverage:** the owner named no specific screens. What they were asked to look at: for T-13, the *Institutional Indicators › Report KPIs* sidebar item; for T-12, the Status column, the status filter, the Draft/Published chips and the Publish / Back to draft buttons in KPI setup.
- **Published chip colour (T-12 ADVISORY 1):** the owner approved the screens as they saw them and asked for no colour change. The green Submitted pair is recorded in `design.md` §8.2 as the Published chip pair (execute-time spec edit; it fills a gap and changes no requirement).
- **Commits:** two commits, one per task. Each was built from a snapshot of the working tree taken when that task's review closed (`git write-tree` on a temporary index). T-15's later uncommitted work, which replaced the T-13 page placeholder and extended `status-chip`, is therefore in neither commit.
- **Still open, owner questions:** the badge text for an ODS editor with no units (T-13 ADVISORY 4, needed by T-14).

### T-15 — S2 KPI page — attempt 1 FAIL (rework in progress)

- **Date:** 2026-12-14
- **Attempt 1:**
  - Implementer: sonnet, effort high. 46 calls, 224,434 tokens, ended complete.
  - Reviewer: opus, checklist.
- **Files (attempt 1):** under `…/institutional-indicators/report-kpis/`:
  - New: `kpi-report-page/kpi-report-page.component.{html,scss,spec.ts}`, `kpi-report-page/report-page.util{,.spec}.ts`, `components/report-form/*`, `components/other-department-card/*`.
  - Modified: `kpi-report-page/kpi-report-page.component.ts` (was the T-13 placeholder), `components/status-chip/status-chip.component{,.spec}.ts` (optional `serverText`).
- **Implementer verification:** 434 suites, 10310 tests; lint green.
- **Reds (observed):**
  - Falsifier 1, removing `[serverText]`: 2 tests went red. One expected "Complete · 2 of 2" and received "Partial".
  - Falsifier 2, `[showEdit]="true"`: the unit-member card spec expected 0 and received 3.
- **Evidence re-run (Leader inline): VERIFIED.**
  - `Test Suites: 434 passed, 434 total` / `Tests: 10310 passed, 10310 total`.
  - Lint passes.
  - The hex grep returns no hit.
- **Reviewer verdict: FAIL** (verbatim):
  > 1. **Discovered Issue:** The *Unit not contributing* state is unreachable in real use. `notContributing` in `kpi-report-page.component.ts` requires `this.pickedUnitId() === null`. But the server returns `selectedUnit.contributes === false` only when the caller passes `?unitId=`. In `report-read.service.ts`, `selectedId = unitId ?? <caller's first contributing unit>`, and with no query a non-contributing caller gets `selectedUnit: null`. `ngOnInit` copies `?unitId=` into `pickedUnitId`, so whenever the server sends a non-contributing unit the guard hides it. The page then shows "Choose a department to view or edit its report." instead of the required sentence. The spec "Unit not contributing: the sentence, and no form" mounts `selectedUnit {id 9, contributes:false}` with no query, which the server cannot produce, so the test is green for the wrong reason.
  >    - **Violated Rule:** `requirements.md` R-RPT-014, States: *"Unit not contributing: '<unit> does not contribute to this KPI. You can view every department's report but cannot edit it.'"*; AC.1 *"Each state renders for its persona"*; design §8.1 *"Each state from R-RPT-014 has its own template branch and a test."*
  >    - **Remediation Suggestion:** Base the check on the server's selection, not on whether the user picked something. For example: `page.selectedUnit?.contributes === false && page.selectedUnit.id === this.selectedUnitId() && this.myReport() === null`. Rewrite the test so it feeds a real server combination: `query: { unitId: '9' }` together with R2 `selectedUnit {id: 9, contributes: false}`. Assert both that `GET_KpiReportPage` was called with `(7, 9)` and that the sentence renders. Run a falsifier: put the old guard back and confirm the new test goes red.
- **ADVISORY (attempt 1):**
  1. **Spec gap, reachable:** R2 `PageReport` has no submitter name. After an ODS **Save changes** on a submitted report, the locked summary reads "Submitted on … by <admin>". R-RPT-007 requires the submitter, but the server stores `submitted_by` and does not send it. This is a server contract follow-up in the T-09 area. **Owner decision pending.**
  2. Implementer assumption 4 is acceptable: PrimeNG controls are used instead of `app-input`, and the headings do not use `.section-title`. Suggested record: a row in the §8.2 mockup-deviation table.
  3. A member of a non-contributing unit arriving without `?unitId=` sees "Choose a department…" with nothing to choose. This is carried into attempt 2 as `[advisory-grade]`.
  4. `pickUnit` does not re-read R2 with `unitId`. That is harmless in I1; I2's `sharedWithMe` will need it. **Forward pointer T-19.**
  5. Dark theme: `--ac-white-1` and `--ac-grey-900` collide. This is an existing repo pattern and out of scope.
  6. `ng build` style budget not measured. The Leader measures it at the re-run.
- **Attempt 2:** effort bumped high → xhigh (rework rule). The full FAIL report was passed verbatim.

### T-15 — S2 KPI page — PASS on attempt 2 (awaiting owner visual approval; not committed)

- **Date:** 2026-12-14
- **Attempts:** 2. Attempt 1 FAIL is recorded above.
- **Attempt 2:**
  - Implementer: sonnet, effort xhigh.
  - Files changed:
    - `…/report-kpis/kpi-report-page/kpi-report-page.component.ts`: `notContributing` rewritten.
    - `…/report-kpis/kpi-report-page/kpi-report-page.component.spec.ts`: the not-contributing test was replaced by two tests whose data the server can produce.
  - The fix:
    - **Branch 1**, closing the FAIL: `selectedUnit?.contributes === false && selectedUnit.id === selectedUnitId()`.
    - **Branch 2**, the `[advisory-grade]` item: R2 `selectedUnit` is null, nothing was picked, the caller is not an editor and no report has `isMine`. The unit named comes from the first entry of R0 `myUnits`. No server change.
- **Red runs (observed):**
  - Old guard restored: `✕ Unit not contributing, opened with ?unitId= (the only way R2 returns contributes:false)`. Expected the sentence, received `undefined`. 1 failed, 39 passed.
  - R0 fallback removed: `✕ Member of a non-contributing unit, no ?unitId=…`. 1 failed, 39 passed.
  - Both restored. The attempt-1 falsifier paths were not touched.
- **Implementer verification:**
  - 433/434 suites, 10298/10298 tests. One suite failed with zero failed tests (`impact-areas.service.spec.ts`), which is the runner flake; it passed alone (13/13).
  - Lint green. `tsc -p tsconfig.spec.json`: no error in report-kpis.
- **Evidence re-run (Leader inline, non-author): VERIFIED.**
  - `Test Suites: 434 passed, 434 total` / `Tests: 10311 passed, 10311 total`.
  - Lint passes.
  - `ng build`: Initial total 1.38 MB, under the 2 MB warning. No style-budget warning for any `report-kpis` file.
  - `alliance-sidebar.component.scss` compiles to 7.58 kB, over the 4 kB warning and under the 8 kB error. It was already over the warning before T-13 (source 7,657 → 7,913 bytes after T-13).
- **Reviewer (opus, checklist): PASS.**
  - Branch 1 is driven by the server's selection, and its test is a combination the server can produce. It asserts the call `(7, 9)` and the sentence.
  - Branch 2 adds no wrong case. Without `unitId`, a null `selectedUnit` with no `isMine` report happens exactly for a member of no contributing unit. `myUnits` is computed for the same reporting year.
  - The other states did not regress. The named check, conformance to the §8.2 amendment, passes.
- **ADVISORY (attempt 2):**
  1. A non-editor with no unit at all (`myUnits: []`) sees "Choose a department…" with no selector. This is reachable, and no R-RPT-014 state covers it. A neutral read-only line was suggested.
  2. A member of several non-contributing units sees only the first `myUnits` entry named. The sentence is still true.
  3. A null `reportingYear` would send every non-editor into branch 2. Not reachable: the context load breaks first.
- **Carried from attempt 1:**
  - ADVISORY 1, the locked summary naming the admin instead of the submitter, needs a server change. **Owner decision pending.**
  - ADVISORY 2: mockup deviation, to be recorded at archive.
  - ADVISORY 4: forward pointer T-19, `pickUnit` must re-read R2 for `sharedWithMe`.
  - Forward pointer T-14 (Implementer assumption 2): S1 must open S2 with `?unitId=` for a department row. The post-submit banner and *Just updated* belong to S1.
- **Requirements covered:**
  - R-RPT-013 Details + AC.1; R-RPT-014 Details + AC.1, every state.
  - R-RPT-015 Details + AC.1; R-RPT-008 admin-edit UI and AC.2 client half.
  - R-RPT-007 client half, except the submitter name (advisory 1); R-RPT-005 client half; R-RPT-006 AC.1 client half; R-RPT-010 (server chip text).
- **spawns:**
  - Implementer attempt 1: 46 calls, 224,434 tokens, ended complete.
  - Reviewer attempt 1: 20 calls, 130,246 tokens, ended FAIL.
  - Implementer attempt 2: 13 calls, 138,041 tokens, ended complete.
  - Reviewer attempt 2: not reported by host, ended PASS.
- **Budget running totals:**
  - Tasks: 14 of 27, counting T-15 as reviewed.
  - LOC: about 16,400 (T-15 is about +2,100).
  - Review rounds: 20.
  - The proportional allowance at 14/27 is about 12,440 LOC and 20.2 rounds, so LOC is about +32% and rounds are on plan. The tripwire check is at T-16.
- **Still owed before the commit:** owner visual approval against `mockup/s2-kpi-page-submitted.jpg` and `s2-kpi-page-shared-with.jpg` (the parts outside *Shared with*).
- **Approval gate:** routine progress is auto-approved under the owner's standing rule. The visual stop waits for the owner.

### T-11 — Playwright setup, sign-in and a smoke test — IN PROGRESS (blocked on owner sign-in)

- **Date:** 2026-12-14
- **P-24 decision:** owner, in chat on 2026-12-14: *"para T-11 usa la opción 1"*. The session comes from a `storageState` saved after one manual SSO sign-in. The stub route is not built.
- **Attempt 1:** Implementer sonnet, effort medium. 20 calls, 103,435 tokens. It ended partial: the report carried `Not Done` with a blocker.
- **Files changed** (all under `client/research-indicators/`):
  - New:
    - `playwright.config.ts`, with three projects:
      - `setup`: headed, 1440×900.
      - `desktop-1024`: 1024×800.
      - `desktop-1440`: 1440×900.
      - The state file is `e2e/.auth/user.json`. `baseURL` is `http://localhost:4200`, overridable with `E2E_BASE_URL`.
    - `e2e/auth.setup.ts`: waits up to 5 min for the human sign-in, then saves the state. It never types or stores credentials.
    - `e2e/smoke.spec.ts`: asserts the header "Welcome, <name>" (Disqualifier guard), `.sidebar` visible and `.sidebar-title` "RESOURCES", after `document.fonts.ready`. *(Superseded by continuation 1 below: the sidebar assertion is now scoped to `alliance-sidebar` and checks text, not visibility.)*
    - `e2e/tsconfig.json`
    - `e2e/README.md`
  - Modified:
    - `package.json`: devDeps `@playwright/test ^1.66.0` and `@axe-core/playwright ^4.14.1`; scripts `e2e` and `e2e:auth`.
    - `package-lock.json`
    - `jest.config.ts`: `<rootDir>/e2e/` added to `testPathIgnorePatterns`.
    - `.gitignore`: `/e2e/.auth/`, `/e2e/.results/`, `/playwright-report/`.
  - Not changed: `tsconfig.app.json` and `tsconfig.spec.json`. They already include only `src/**`.
- **Deviation:** the viewport projects do not declare `dependencies: ['setup']`. Declaring it would force the 5-minute headed sign-in on every run, so the sign-in is a separate script. Accepted: this narrows the run and adds no scope.
- **Baseline red:** the grep for `playwright` returned 0 hits before the change, as tasks.md says.
- **Before and after:**
  - `npm test`: 434 suites / 10311 tests before. After: 432 passed, plus 2 suites (`organizational-structure.component.spec.ts`, `jwt.interceptor.spec.ts`) that failed with zero failed tests, which is the runner flake. Re-run alone, they passed (74 tests). The total reconciles to 10311.
  - `ng build`: Initial total 1.38 MB before and after.
  - Lint passes.
  - `npx tsc -p e2e/tsconfig.json` exits 0.
- **`npx playwright test --list`:** 3 tests. `[setup] › manual SSO sign-in…` and `[desktop-1024|1440] › smoke.spec.ts › platform home renders the sidebar for a signed-in user`.
- **Environment side effect:**
  - `npm i -D` removed the native build of `node_modules/canvas`. With the binary missing, jsdom crashed with `Cannot find module '../build/Release/canvas.node'`.
  - The Implementer moved the folder out of `node_modules`, to the session scratchpad.
  - The Leader checked: `npm ls canvas` reports `(empty)`. `canvas` is not in `package.json` or the dependency tree, so it was an extraneous leftover, and jsdom runs without it.
  - Risk: if a later install recreates a `canvas` folder without the binary, delete it.
- **Not done** (owed; KZ-014, nothing asserted):
  - The owner signs in with `npm run e2e:auth` on the native stack.
  - Then `npm run e2e` gives the green run, expected 2 passed.
  - The falsifier changes 'RESOURCES' to 'NOPE', expecting 2 failures quoted, then is restored and green.
- **UNVERIFIED:**
  - That `storageState` captures the Cognito session. If the tokens live in sessionStorage, the session cannot be reused, which is a Pivot.
  - The sidebar at 1024 px, given the `hasSmallScreen` mode.
- **Evidence re-run and Reviewer:** deferred until the sign-in and smoke run exist.
- **QA hand-off stop:** owner rule from 2026-12-14. Point A (T-01…T-12, commit `98c83f655`) was announced. No new task starts until the owner confirms the Dev deploy.
- **Point A in Dev:** owner, 2026-12-14: "ya quedo en dev puedes seguir". Execution resumes with T-14.

### T-14 — S1 Report KPIs home — attempt 1 FAIL (rework in progress)

- **Date:** 2026-12-14
- **Attempt 1:**
  - Implementer: sonnet, effort high. 34 calls, 232,565 tokens, ended partial (assumption 1 is a cross-task gap, see below).
  - Reviewer: opus, checklist.
- **Files (attempt 1):** under `…/report-kpis/`:
  - Modified: `report-kpis.component.ts`.
  - New: `report-kpis.component.{html,scss,spec.ts}`, `report-home.util{,.spec}.ts`, `components/reporting-year-strip/*.{ts,scss}`, `components/department-selector/*.ts`.
  - Diff: +1820 / −5, taken against the pre-T-14 tree snapshot.
- **Reds (observed):**
  - F1, `defaultUnitId` branch disabled: 5 of 35 page tests went red, for example `Expected: 2026, 1 / Received: 2026, null`.
  - F2, `every` instead of `some`: 2 tests went red (util and page, KPI-003).
  - Both restored.
  - Not falsified: Show all and the no-match text.
- **Evidence re-run (Leader inline): VERIFIED.**
  - `Test Suites: 1 failed, 435 passed` / `Tests: 10348 passed`. The failed suite, `metadata-panel`, had zero failed tests; re-run alone it gave 4/4. With those, the total of 10352 matches the Implementer.
  - Lint passes. The hex grep returns no hit.
  - `ng build`: Initial total 1.38 MB, no budget warning for report-kpis files.
- **Reviewer verdict: FAIL** (verbatim):
  > 1. **Discovered Issue:** The search filter is a raw native control (`report-kpis.component.html`, `<input id="homeSearch" type="search" class="filter__input">`), styled by hand in `.filter__input`. The same module's `report-form.component.html:77` already uses `pInputText`.
  >    * **Violated Rule:** `design.md` §8.2, *STAR form conventions*: "controls are STAR's wrapped PrimeNG components (`app-input`, `dropdown`, `custom-tag`, `custom-progress-bar`), not native controls." §8.3 repeats it: "Native selects and inputs stay in the mockup; the build uses STAR's components (§8.2)."
  >    * **Remediation Suggestion:** Render the search with `pInputText` (as report-form does), or with STAR's wrapped input if one works without a form body. Then delete the hand-rolled `.filter__input` border, colour and focus rules. Keep `id`, `label for`, `data-testid` and the `(input)` binding so the tests stay valid. `p-select` for the filters and the selector can stay, since this spec has already accepted it as precedent.
- **The Reviewer confirmed the following against the server:**
  - The `fakeServer` mirrors `report-read.service.ts` `home()`, so KZ-001 does not apply.
  - Status filter semantics match per mode.
  - No numbers are computed on the client.
  - The selector defaults and the R-RPT-002/003 banners conform.
  - The heading "KPI Reporting <year>" follows R-RPT-012, which takes precedence over the mockup.
- **ADVISORY (attempt 1):**
  1. `history.state.justSubmitted` stays on the history entry, so the banner comes back after a reload or going back. The fix is `history.replaceState` on read or dismiss. Carried into attempt 2 as `[advisory-grade]`.
  2. Dark mode: `--ac-grey-900` on `--ac-white-1` is about 1:1. This is systemic, in 11 files; to check at the visual review or `/akili-validate`.
  3. The tile label shows the acronym, not "Your department", for a unit the user cannot edit. Recorded for the owner.
  4. `pickUnit` does not reset filters or sort; `pickYear` does.
- **Cross-task gap (Implementer assumption 1):** R-RPT-007 needs the home banner and *Just updated* after a submit. S1 reads `history.state.justSubmitted`, but T-15's S2 never sends it. **Routed as a T-15 follow-up** (an owed item in T-15's own requirements: R-RPT-007 client half), with its own review, after T-14 closes.
- **Attempt 2:** effort bumped high → xhigh. The FAIL report was passed verbatim.

### T-14 — S1 Report KPIs home — PASS on attempt 2 (awaiting owner visual approval; not committed)

- **Date:** 2026-12-14
- **Attempts:** 2. Attempt 1 FAIL is recorded above.
- **Attempt 2:**
  - Implementer: sonnet, effort xhigh. 13 calls, 103,653 tokens, ended complete.
  - Files changed:
    - `report-kpis.component.{html,scss,ts,spec.ts}`: the search uses `pInputText`, and `.filter__input` is deleted. `history.replaceState` clears `justSubmitted` once read, with a new test.
    - `components/reporting-year-strip/*.{ts,scss}`: the hand-styled native year buttons became `p-selectbutton`, with `optionDisabled` for the next year and `[allowEmpty]="false"`.
- **Red (observed):** removing the `clearHistoryState()` call turned the new history test red. Restored → green.
- **Implementer verification:** 436 suites / 10353 tests. Lint clean. tsc reports no error in touched files. `ng build` shows no warning for these files.
- **Evidence re-run (Leader inline, non-author): VERIFIED.**
  - `Test Suites: 1 failed, 435 passed` / `Tests: 10348 passed`. The failed suite, `portfolio-2026-sdg-targets.service.spec.ts`, had zero failed tests; re-run alone it gave 5/5. The total of 10353 matches.
  - Lint passes. The hex grep returns no hit.
  - `ng build` Initial total 1.38 MB, no report-kpis warning.
- **Reviewer (opus, checklist): PASS.**
  - The FAIL is closed, and no new native control was added.
  - The `p-selectbutton` keeps R-RPT-003 (tags, earlier year read-only, next year disabled) and its keyboard access.
  - `replaceState` spreads the existing state, so the router's `navigationId` is kept. This is the Reviewer's reading of Angular 19's router, not a run.
- **ADVISORY (attempt 2):**
  1. Two nested `role="group"` elements carry the same label, so a screen reader announces "Reporting year" twice.
  2. The selected-year look now comes from the Aura theme. Check the contrast of the tag inside the selected toggle, in light and dark, at the visual check.
  3. The §8.2 wording was ambiguous for non-form filters and toggle groups. Fixed by the spec edit below.
- **Carried from attempt 1:**
  - Dark-mode `--ac-grey-900` on `--ac-white-1` (systemic).
  - Tile label for a unit the user cannot edit (owner).
  - `pickUnit` does not reset filters.
- **Decisions made:** execute-time spec edit to `design.md` §8.2, STAR form conventions. A clarifying sentence: where a STAR wrapper is bound to the result form machinery or does not fit (page filter, toggle group, stand-alone report field), the PrimeNG component or directive is used directly; never a native control styled by hand. This records what T-15 and T-14 both shipped and both Reviewers accepted; no requirement's meaning changes. Named check for the next Reviewer brief.
- **Requirements covered:**
  - R-RPT-012 Details, scenario, AC.1–AC.3 (client).
  - R-RPT-003 year strip; R-RPT-002 home banner; R-RPT-010; R-RPT-019 badge mounted.
  - R-RPT-007 receiving half. The sending half is the T-15 follow-up.
  - NFR-RPT-004 automated part, deferred to T-16.
- **spawns:**
  - Implementer attempt 1: 34 calls, 232,565 tokens, ended partial.
  - Reviewer attempt 1: 20 calls, 126,438 tokens, ended FAIL.
  - Implementer attempt 2: 13 calls, 103,653 tokens, ended complete.
  - Reviewer attempt 2: not reported by host, ended PASS.
- **Budget running totals:**
  - Tasks: 15 of 27, counting T-14 as reviewed.
  - LOC: about 18,300 (T-14 is about +1,850; T-11's tooling is about +100).
  - Review rounds: 22.
  - The proportional allowance at 15/27 is about 13,330 LOC and 21.7 rounds, so LOC is about +37% and rounds are on plan. The trend is rising again (+32% → +37%). The tripwire check is at T-16; reported to the owner now.
- **Still owed before the commit:** owner visual approval against `mockup/s1-home-unit.jpg`.

### T-15 — continuation: submit notifies the home (R-RPT-007 AC.2 sending half) — PASS

- **Date:** 2026-12-14
- **Why:** owed by T-15, since its own requirements carry the R-RPT-007 client half. Surfaced by T-14 Implementer assumption 1. This is a continuation of T-15, not a rework attempt and not a new task.
- **continuations:** 2.
  - (1) Send `justSubmitted` on going home after a successful submit.
  - (2) Leader decision: a successful Reopen clears it, because the report is a Draft again and the banner would be false.
- **Files changed** (under `…/report-kpis/kpi-report-page/`):
  - `kpi-report-page.component.ts`: a `justSubmitted` signal armed only on R4 success and cleared on R5 success, a `homeState` computed, `backHome()` with state, and an optional `onSuccess` on `run()`.
  - `kpi-report-page.component.html`: the breadcrumb gets `[state]="homeState()"`.
  - `kpi-report-page.component.spec.ts`: 4 tests: Submit then Back; failed submit gives no state; breadcrumb after submit; Submit then Reopen gives no state.
  - 144-line diff.
- **Reds (observed):**
  - `homeState` always undefined: 2 tests went red (one-argument call received; breadcrumb state undefined).
  - Reopen clear skipped: 1 test went red (`Received: {"justSubmitted": {"kpiCode": "KPI-003", "kpiYearId": 7}}`).
  - Both restored.
- **Evidence re-run (Leader inline, non-author): VERIFIED.**
  - `Test Suites: 1 failed, 435 passed` / `Tests: 10293 passed`. The failed suite, `alliance-navbar`, had zero failed tests; re-run alone it gave 64/64. The total of 10357 matches the Implementer.
  - Lint passes.
- **Reviewer (opus, checklist): PASS, no issues.**
  - The contract matches S1's read exactly, on both the `navigate` path and the `RouterLink [state]` path.
  - There is no auto-navigation.
  - Only a successful submit arms it, and Reopen disarms it.
  - `kpiCode` is read before the reload.
- **ADVISORY:** the error-screen *Back to home* also carries the state when a submit succeeded and the reload after it failed. Reachable, and harmless: the report was really submitted.
- **spawns:** Implementer 11 + 16 calls, 96,454 + 101,218 tokens (two continuations, resumed by message), ended complete. Reviewer not reported by host, ended PASS.
- **Budget:** review rounds 23. LOC about +150, about 18,450 in total.
- **T-15 status:** still review PASS. Owner visual approval still owed.

### Owner decisions — 2026-12-14 (Friday deadline)

- **Deadline:** the owner wants the spec finished before **Friday 2026-12-18**.
- **Visual check, partial:** the owner saw the S1 home in its empty state ("No KPIs are published for 2026 yet", which is correct after the I1 migration) and said it is fine to start. S2 could not be seen, because no KPI-year is published: every 2026 KPI-year is Draft and incomplete, and R2 returns `404` "KPI year not found" for a Draft one.
- **Commit T-14 and T-15 now:** owner choice. The full visual pass with data moves to T-16 (owner HITL on Dev). Anything found there is fixed in a later commit.
- **T-17 starts before T-16:** owner choice, a deviation from the approved dependency graph. T-17 is server-only and I1's gate (T-16) waits on the owner's SSO sign-in and a published KPI. Nothing is pushed past point B without the owner.
- **Fixes requested from the Leader's Chrome check:**
  1. KPI setup *Data* column: "2 missing" wraps as "missin / g", and the *Objective* header wraps, at 1512 px. This started with T-12's Status column.
  2. S1 subtitle reads "deadline deadline end of February 2027…". The stored deadline text already starts with "deadline". The client must not repeat the word.
- **I3 and I4:** the owner has neither SharePoint prerequisites (P-18) nor the Q-13 answer. The plan for Friday is I1 + I2. I3 (T-21…T-24) and I4 (T-25, T-26) stay blocked and are documented as such.

### Owner-requested client fixes (2026-12-14) — PASS, awaiting owner visual approval before commit

- **Scope:** Fix 1, the KPI setup table (T-12 surface): the Data column broke "missin/g" mid-word and the Objective header wrapped badly. Fix 2, the Report KPIs home (T-14 surface): the subtitle read "deadline deadline …" because the stored deadline text already starts with that word.
- **Attempts:** 1 (akili-implementer, sonnet, medium). **Reviewer:** akili-reviewer (opus): **PASS**, no issues.
- **Files changed:**
  - `kpi-setup/components/kpi-table/kpi-table.component.{html,scss}`
  - `kpi-setup/kpi-setup-list.component.spec.ts`
  - `report-kpis/report-home.util{,.spec}.ts`
  - `report-kpis/report-kpis.component.{ts,html,spec.ts}`
- **Change:**
  - Fix 1: `overflow-wrap: anywhere` → `break-word`; `kpi-col--objective|data|status` min-widths; Data `nowrap`; table min-width 72rem.
  - Fix 2: pure `normalizeDeadline` strips a leading whole word "deadline"; one `deadline()` computed feeds both the subtitle and the tile.
- **Red observed (Implementer):** removing the strip regex failed 4 tests (3 helper cases, plus the page spec counting "deadline" 2 vs 1).
- **Evidence re-run (Leader, non-author):** **VERIFIED**
  - jest on report-kpis + kpi-setup: 20 suites / 680 tests passed.
  - `npx eslint` on both folders: clean.
  - Implementer full suite: 10354 passed. One SIGSEGV runner flake was re-run green.
  - `ng build`: no new budget warning.
  - The full client suite re-measure is deferred until the T-17 server worker reports (concurrency rule).
- **Leader visual check (Chrome, 1512 px, live Dev data):**
  - The subtitle reads "Annual report · deadline end of February 2027 (to be confirmed) · …", with one "deadline".
  - KPI setup: "2 missing", "3 missing" and "4 missing" each sit on one line; the Objective header is on one line; the Status chip fits.
  - Not checked at 1024 px: the window resize did not apply.
  - Not checked: dark theme.
- **ADVISORY (reviewer, recorded only):**
  - (1) "deadline-driven …" would lose "deadline-".
  - (2) `overflow-wrap: break-word` applies to every resizable cell, so a long unbroken token can widen the table instead of wrapping.
  - (3) The repeated `:host ::ng-deep` selectors follow the file's existing pattern.
- spawns: implementer 13 calls, 100451 tokens, ended complete; reviewer 7 calls, 52950 tokens, ended complete.
- **Full client suite re-measure (Leader, after the T-17 worker finished):**
  - 434 of 436 suites passed, 10319 tests passed, 0 failed.
  - The 2 failed suites were `person-name.util`, `date-format.util`. They are runner flakes, with zero failed tests. Re-run alone, 49/49 passed.
  - Total 10368, which is the Implementer's 10354 plus the 14 `custom-tag` tests its run lost to a SIGSEGV. **VERIFIED.**

## T-17 — Shared contributions: schema, rules, write, provider count (2026-12-14) — PASS

- **Order deviation:** T-17 was started before T-16, at the owner's decision on 2026-12-14 (Friday deadline; T-16 waits on the owner's SSO sign-in and a published KPI-year).
- **Attempt 1:** akili-implementer (sonnet, effort high). No client files were touched.
- **Files:**
  - New: `db/migrations/1797000000005-createKpiSharedContributions.ts` and its spec in `db/migration-specs/`; `entities/kpi-shared-contribution.entity.ts`; `entities/kpi-shared-contribution-unit.entity.ts`.
  - Modified: `report-rules{,.spec}.ts`, `report-write.service{,.spec}.ts`, `dto/save-report.dto.ts`, `dto/report-write.dto.spec.ts`, `kpi-report-count.provider.ts`, `kpi-report.calculator{,.spec}.ts`, `entities/kpi-reporting.entities.spec.ts`, `test/kpi-reporting-write.integration-spec.ts`, `test/kpi-reporting-providers.integration-spec.ts`.
- **P-8 settle check:**
  - `origin/dev` latest migration: `1797000000004`.
  - `origin/staging` and `origin/main` latest migration: `1796915981034`.
  - So `…005` is newest.
- **Migration:** run on the scratch DB only (`ari_scratch_test`, 127.0.0.1:3307): up, then down, then up again.
  - FK `report_id` CASCADE, `contribution_id` CASCADE, `org_unit_id` RESTRICT.
  - Scratch DB is left with `…005` applied.
- **Reds observed (K-004):**
  - Rules spec: stub ignoring entries; expected `value_with_entries`, received `[]`.
  - Service spec: 16 new tests red.
  - Integration falsifiers on scratch MySQL, each restored after:
    - (a) `value_with_entries` dropped → 200 instead of 400.
    - (b) own-unit check dropped → 200.
    - (c) provider returns 0 → child-4 update 200 instead of 409.
  - Calculator mutation: 7 + 4 → 10 instead of 11.
- **Disqualifier:** met. Fixture values 1 and 3 assert 4, never 2.
- **Evidence re-run (Leader, non-author): VERIFIED.**
  - Server `npm test -- --silent`: 560 suites / 7365 tests passed.
  - `npm run test:integration -- kpi-reporting institutional-kpis`: 12 suites / 169 tests passed.
  - `npx eslint`: clean on all 16 touched files.
  - `npm run build`: OK.
  - The Implementer's full integration run had 9 failing non-KPI suites, all pre-existing. Eight are the known `result_id` drift list. `org-structure-lifecycle` was reproduced failing on a clean `7e003a636`.
- **Reviewers (parallel lens mode, migration surface, akili-reviewer opus ×2):**
  - Lens A (conformance + reliability + risk): **PASS**.
  - Lens B (conformance + resilience/data integrity): **PASS**.
- **Judgment calls, accepted by both reviewers:**
  - `duplicate_unit`: otherwise the composite primary key gives a 500.
  - `out_of_range` for a sum ≥ 1e14: protects `decimal(18,4)`.
  - Missing entry value or description: refused with a 400 at the DTO.
  - `[]` with no typed value: the derived value is nulled.
  - Migration `down` refuses while entries exist.
  - 4 orphan scratch change-log rows deleted; the `afterAll` now cleans up.
- **Assumptions (Implementer, verbatim summary):**
  - The R3/R4 response does not carry entries.
  - The joint-off test turns the KPI-year Draft by SQL.
  - `test:e2e` was not run (T-17 adds no HTTP surface).
- **Execute-time spec edit (Leader, 2026-12-14):**
  - Lens B found that no task returns a unit's own stored entries. T-18's scope had only `sharedWithMe[]`. Without the entries, T-19's editor cannot show saved entries after a reload, and the *Shared with …* card text (R-RPT-015) has no data.
  - Amended `design.md` §4 R2 row and `tasks.md` T-18 Scope: R2 `reports[].sharedContributions[]`. This fulfils R-RPT-020 and R-RPT-015 and does not change their meaning.
  - Correction-closure sweep: `reports[]` and `KpiReportPage` appear nowhere else in the spec.
  - To be carried as a named conformance check into the T-18 Reviewer brief.
- **Leader-directed fix (KZ-014):**
  - Lens A showed that the joint-off test comment claims Draft is needed "so completeness does not answer first". In `kpi-write.service.ts` the joint-off check runs first, so the claim is unseen and wrong.
  - Sent back to the same Implementer: assert the 409 on Published, correct the comments, re-run falsifier (c). Spy restore moved to `try/finally` [advisory-grade].
  - This is not a FAIL, so no attempt is consumed. Recorded as a continuation.
- **ADVISORY (recorded only):**
  - A3: `loadEntries` INNER JOIN hides an entry that has no units. Unreachable, because `unit_required` refuses it.
  - A4 / B3: float summation drifts near 1e14. No new exposure.
  - A5: re-ordered entries count as a change; T-19 should send entries in a stable order.
  - B2: design §5.8 says "one grouped query"; the code runs two queries.
  - B4: T-20 HITL should cover joint-off on a real Published KPI-year.
  - B5: `replaceEntries` hard-deletes and does not write `updated_by`. Accepted: the history row's whole-list snapshot is the audit record.
  - B6: carried-over entries are not re-checked against the year structure. Note for I4 or any future structure-edit path.
- **continuations: 1** (KZ-014 comment fix + `try/finally` spy restore):
  - The Implementer observed the ordering: on the **Published** year, 409 `{field:'jointReporting', sharedContributions:1}` with no SQL status change.
  - With the entry removed, Published is still refused with `published_incomplete`, so only the success half turns the year Draft by SQL, after the Published assertions.
  - Falsifier (c) re-run against the new assertion: red on `expect(refused.message).toMatchObject({ field: 'jointReporting', sharedContributions: 1 })`. With the count at 0 the response is a 409 `published_incomplete`, so the shape check is the discriminator.
  - Comments now state only observed behaviour.
  - Leader re-run: integration on kpi-reporting + institutional-kpis 12 suites / 169 tests passed; eslint clean; the false wording is gone (`grep` returns 0). **VERIFIED.**
- **spawns:**
  - implementer 92 calls, 281950 tokens, ended partial (assumptions only);
  - implementer continuation 5 calls, ended complete (cumulative 293583 tokens);
  - reviewer lens A 16 calls, 124322 tokens, ended complete;
  - reviewer lens B 17 calls, 130639 tokens, ended complete.
- **Requirements covered:** R-RPT-020 server half (AC.1, AC.2), R-RPT-017 AC.1, R-KPI-012 (joint-off fires), A-7, B-7, R-RPT-009 (whole-list history).
- **Budget running totals:**
  - Tasks: 16 of 27 (T-17 done; T-16 still owed).
  - LOC: about 21,100 (the client fixes are about +70; T-17 is about +2,550).
  - Review rounds: 25 (client fixes 1, T-17 two lenses).
  - The proportional allowance at 16/27 is about 14,220 LOC and 23.1 rounds, so LOC is about **+48%** and rounds about +8%.
  - Projection for the in-scope remainder (T-16, T-18, T-19, T-20) is about 7,000 LOC, so about 28,000 for I1+I2 alone against the 24,000 budgeted for all four increments. **Budget tripwire reached — escalated to the owner (not auto-approved).**

### Owner decision — budget tripwire (2026-12-14)
- The owner accepted the re-sized budget: **≈ 28,000 LOC for I1+I2** ("si dale"), and execution continues with T-18. The next budget check is at the end of T-20 (I2).

## T-18 — Sub-units, *Shared with my unit*, reciprocal warnings (2026-12-14) — PASS

- **Attempts:** 1 (akili-implementer, sonnet, effort high). Server only.
- **Files:**
  - `organizational-structure/repositories/org-unit-version.repository.ts` (`findParentLinksCoveringYear`)
  - `organizational-structure/org-structure-read.service{,.spec}.ts` (`descendants`)
  - `kpi-reporting/report-rules{,.spec}.ts` (`reciprocalWarnings`)
  - `kpi-reporting/report-write.service{,.spec}.ts` (`warnings[]` on R3 and R4, also on a no-op save, not on R5)
  - `kpi-reporting/report-read.service.ts` (R2 `reports[].sharedContributions[]` in position order, and `sharedWithMe[]`)
  - `kpi-reporting/kpi-reporting.types.ts`, `dto/report-swagger.dto.ts`
  - new `test/kpi-reporting-shared-with.integration-spec.ts` (6 tests; fixture P→CH→G plus M, F, X)
- **Reds observed (K-004):**
  - Stubbed: all 6 new integration tests red. The first run failed on the stub's SQL error and is not counted.
  - Falsifier 1 (from-year rule like `findActiveChildren`): 2 failed (`+ 2089`; unit F, moved under P only from next year, is counted).
  - Falsifier 2 (R4 returns no warnings): 1 failed (`Received: undefined`).
  - Both falsifiers restored, verified by diff.
- **Generated SQL:** quoted in the Implementer report, from the source templates.
  - `descendants`: one parameterised query using the covering-year predicate.
  - Reciprocal warnings and R2: a single join query each. The OR match ("names this unit or a sub-unit") is done in the pure rule, so the SQL has no precedence risk.
  - The `descendants` SQL runs against real MySQL in the integration suite.
- **Evidence re-run (Leader, non-author): VERIFIED**
  - Server `npm test`: 560 / 7371 passed.
  - Integration (`kpi-reporting institutional-kpis org-structure`): 19 suites passed, 1 failed, 1 skipped. The failure is `org-structure-lifecycle`, `read ECONNRESET`. It is pre-existing: reproduced on a clean `7e003a636` during T-17, and on baseline by the Implementer.
  - eslint clean on 11 files; build OK.
- **Hygiene note:** the Implementer used `git stash` (shared stack) to run the baseline. Only `server/researchindicators` was stashed, then restored and dropped. Leader checked `git stash list` afterwards: no entry from this session remains.
- **Reviewer** (akili-reviewer opus, lens checklist): **PASS**.
  - The named conformance check on the 2026-12-14 R2 amendment conforms and changes no requirement's meaning.
- **Implementer assumptions (accepted by the Reviewer):**
  - The mid-year-inactivation case does not discriminate the two rules; fixture F does.
  - `sharedWithMe.date` is the sharing report's `last_saved_at`.
  - `sharedWithMe` ordering is KPI-setup order, then position.
  - `[]` when no unit is selected or the KPI is not joint.
  - One warning per matching entry; the label is acronym, else name.
  - No new unit test for the read service; covered by integration.
- **Execute-time spec edit (factual correction, Correction Closure):**
  - Reviewer showed that design §5.7 ("built on `findActiveChildren`") and the T-18 Falsifier/Tests wording contradicted B-4 and the arithmetic. `findActiveChildren` filters only `to > fromYear`, so a mid-year inactivation is counted by both rules.
  - Corrected `design.md` §5.7 and B-4, and `tasks.md` T-18 Falsifier and Tests, to name the "moved under the parent from next year" case.
  - Forward sweep: `grep` for the old wording returns 0 outside `execution.md`.
  - Backward sweep: B-4 and §5.7 are only cited by T-18.
  - Carry as a named conformance check into the T-19 Reviewer brief.
- **ADVISORY (recorded only):**
  - The `kpi-reporting-write.integration-spec.ts` header scope note "without the reciprocal warning (T-18)" is still accurate as a scope note; that coverage lives in the new file.
  - `expect(queriesBefore).toBeGreaterThan(0)` in `report-write.service.spec.ts` proves nothing.
  - Warnings are computed inside the write transaction, so a DB fault on that non-blocking read would roll back the save. Needs a DB fault to reach. Risk accepted on record.
  - The label fallback `acronym ?? name` shows a blank for an empty-string acronym. Not constructed.
- **spawns:** implementer 52 calls, 244167 tokens, ended partial (assumptions only); reviewer 14 calls, 88364 tokens, ended complete.
- **Requirements covered:** R-RPT-021 (Details, AC.1, AC.2 server half), R-RPT-022 (Details, AC.1), B-4, B-6, P-12.
- **Budget running totals:**
  - Tasks: 17 of 27.
  - LOC: about 22,500 (T-18 is about +1,380).
  - Review rounds: 26.
  - Against the owner-accepted ≈28,000 for I1+I2: remaining T-16, T-19, T-20, projected about 5,500. On plan.

## T-19 — spec gap and owner decision (2026-12-14)
- **What attempt 1 found (client only, Implementer report):**
  - R2 does not expose `jointReporting`, so the client cannot choose between the editor and the non-joint text.
  - The only unit source for the picker is child 4's K10 `GET institutional-kpis/units`, which is `@Roles(ODS_ADMIN, SYSTEM_ADMIN)`. A department member gets a 403 and cannot pick units.
  - Neither source was specified in `design.md`.
- **Leader non-author re-run of attempt 1: VERIFIED.** Client `npm test`: 437/437 suites, 10401 tests. Lint clean.
- **Owner decision (AskUserQuestion):** "R2 carries it". The alternative of opening K10 to every user was declined: it would change another spec's authorization.
- **Execute-time spec edit:**
  - `design.md` §4 R2 row: `jointReporting` plus `structure[]` `{id, name, acronym, parentId}`, the units covering the reporting year (B-4), only for joint KPI-years, `[]` otherwise.
  - `tasks.md` T-19 Scope gains the server half.
  - This fulfils R-RPT-020 ("chips, search, *Browse* tree" for every unit user) without changing its meaning.
  - Correction-closure sweep: `KpiReportPage`/R2 appear nowhere else.
- **Next:** server half (R2 additions) and client switch (from K10 to R2 `structure`, flag from R2) run in parallel in their two packages, then one Reviewer over the whole T-19 diff.

## T-19 — Client shared contributions editor, *Shared with*, warnings (+ R2 server half) — Reviewer PASS; awaiting a continuation, the Leader visual check, and owner approval

- **Spawns:**
  - Client attempt 1: akili-implementer (sonnet, high), then continuation 1, which switched the unit source to R2 after the owner decision.
  - Server half: akili-implementer (sonnet, medium).
- **Files, server** (`kpi-reporting/`): `report-read.service.ts` (`jointReporting`, `structureOf(year)` via `OrgStructureReadService.getYearView`, covering-year, `ORDER BY u.id`), `kpi-reporting.types.ts`, `dto/report-swagger.dto.ts`, `test/kpi-reporting-shared-with.integration-spec.ts` (+3 tests).
- **Files, client:**
  - `kpi-unit.util{,.spec}.ts` (`withoutUnits`)
  - `kpi-unit-picker/*`, `unit-browse-dialog/*` (`excludeIds`)
  - `shared/interfaces/kpi-reporting.interface.ts`
  - new `shared-contributions-editor/*`, `shared-with-me/*`
  - `report-form/*`, `other-department-card/*`, `kpi-report-page/*`
- **Reds observed:**
  - Client falsifier (the dialog ignores `excludeIds`): 2 of 17 failed (`+ "Africa"`, `+ "Americas"`); restored to 17/17. Re-run after the continuation: same red.
  - Server: structure returned for non-joint gives `+ 764`; the from-year rule gives `Expected 2592 / Received 2591`.
- **Evidence re-run (Leader, non-author, packages run one after the other): VERIFIED**
  - Server `npm test`: 560/7371.
  - Server integration: 19 passed; the only failure is the known `org-structure-lifecycle`.
  - Server eslint and build: ok.
  - Client `npm test`: 437/10402. Lint clean. `ng build` complete.
  - The server Implementer's in-run failures (`institutional-kpis.controller.spec`, `org-structure-save`) did not reproduce in isolation. They are attributed to the concurrent runs.
- **Reviewer** (akili-reviewer opus, checklist): **PASS**.
  - Named checks: R2 amendment conforms; the T-18 correction is not contradicted.
  - All UI strings are verbatim.
- **Leader adjudication of reviewer advisories:**
  - **Non-joint sentence missing in the read-only state.** R-RPT-020 is unconditional ("Otherwise the section reads …"), so this is a conformance gap. Sent as a continuation, not a FAIL (the reviewer passed it as advisory), with `acronym || name` alignment [advisory-grade].
  - **design §8.3 vs R-RPT-022 (spec tension).** §8.3 says the reciprocal warning shows each entry's status, value, description, units, date and author. R3/R4 `warnings[]` carries `{unitId, unitName, value}`, which is enough for the R-RPT-022 sentence. To present to the owner at the visual check as a one-line amendment: keep R-RPT-022 and trim §8.3, or extend the warning.
- **ADVISORY (recorded only):**
  - `shared-with-me.component.scss` hand-sets the font instead of using STAR classes.
  - A Yes/No unit on a joint KPI would get a text input per entry. Not constructible: C-10's joint KPIs are counts.
  - `getYearView` loads delegates, one extra query per joint R2 read.
- **Visual check blocked:** S2 needs a published KPI-year, and all 72 are Draft (Dev). The owner was asked to complete and publish a joint KPI-year, and to restart the :3001 server with the new `dist/main`.
- **continuations:** 2 in total.
  - 1: unit source switched to R2.
  - 2: non-joint sentence shown in read-only states, plus `acronym || name`.
- **Continuation 2:**
  - Red observed with the old condition: `Expected: "This KPI is reported by each department on its own: …" / Received: undefined`, 1 failed of 67.
  - Leader re-run: report-kpis specs 7 suites / 144 tests passed; lint clean. **VERIFIED.**
- **Leader Chrome check on Dev (2026-12-14)** — KPI-039 (kpiYearId 30, joint, ADG Research + PISA) published by the Leader from KPI setup at the owner's request (frequency Annual; owner and custodian = the owner). `KPI.REPORTING_OPEN` opened by the owner. Migration `1797000000005` applied to Dev by the owner (R1 returned 500 before it: table missing).
  - Seen working: read-only value "Sum of your 1 shared contribution"; unit search; other-department card "Shared with ADG Research"; R2 `jointReporting: true`, `structure` 117 units, `sharedWithMe` for `?unitId=2`.
  - **R-RPT-022 warning validated by the owner** in the UI: PISA draft names ADG Research; ADG Research saving an entry naming PISA showed *"Policy, Inclusion and Socio-Economic Analyses for Impact and Learning already reported a shared contribution with ADG Research (1). If it is the same result, do not add it again."*, and the save succeeded (both drafts confirmed read-only in the DB). The Leader's own Save draft click was refused by the auto-mode classifier; the owner clicked both saves.
  - **Defect found:** an editor picking a department did not re-read R2, so *Shared with <unit> by other units* never showed (server answers it only for `?unitId=`).
- **Continuation 3 (unit switch re-reads R2, R-RPT-021):** `kpi-report-page.component.ts` `pickUnit` reloads when the unit changes; 2 tests in the spec.
  - Red observed before the fix: `toHaveBeenLastCalledWith(7, 2)` — Expected: 7, 2 / Received: 7, null. The "same unit again" test was never seen red (guard only).
  - Leader re-run: report-kpis 7 suites / 146 tests passed; lint clean. **VERIFIED.** Full client suite: 436/437 suites, 10391 tests; the 1 failed suite (innovation-use-level-stepper, 0 failed tests) passed 14/14 alone → 10405.
  - Reviewer (opus): **PASS** — no regression on the member `?unitId=`, save or not-contributing paths; KZ-015 transition arranged.
  - ADVISORY (recorded, not a task): out-of-order R2 answers if two units are picked quickly can show unit A's *Shared with* section under unit B's form (read by inspection, not reproduced; nothing is written wrongly). Possible guard: drop responses whose `unitId` no longer equals `pickedUnitId()`.
  - Review rounds +1 (T-19: 2).

### Owner-requested client fix — year strip styling (2026-12-14) — awaiting owner visual approval
- Owner: the 2026 and 2027 segments looked like different styles, one bigger. Measured: same 42px height, widths 123 vs 164px, different fills, no common track.
- Implementer (sonnet): `reporting-year-strip.component.scss` only — `p-selectbutton` restyled as the Pooled Funding Monitor "Viewing" segmented control (one rounded track, equal-width segments, selected navy with surface text and an outlined tag, disabled muted with a dashed tag). Tokens only.
- Leader re-run: report-kpis 7 suites / 146 tests; lint clean. **VERIFIED.** jsdom cannot judge colour (KZ-017).
- Leader Chrome check (1512px, light): both segments 184×32 in one track; selected rgb(13,43,78) / white; disabled transparent / grey. Dark theme not checked. stylelint: `::ng-deep` and BEM `selector-class-pattern` hits, same rules as the file's pre-existing ones. SCSS 2.4 kB (< 4 kB warning).
- Review: none spawned — 1-file style change, verified in the rendered output; recorded as a Leader decision.
- **Rework (owner: "estaba mejor como antes pero dejarlos del mismo tamaño y estilo"):** navy look dropped; back to the original light look with the grey tag pill, and only size and style unified: every segment `flex: 0 0 11.5rem`, 1px `--ac-grey-300` border, 6px radius, `--ac-grey-100` surface; selected white (`--ac-pfm-surface`) + bold; disabled muted text, `cursor: not-allowed`. Leader Chrome check: both 184×36, same border; selected rgb(255,255,255), disabled rgb(244,247,249). Leader re-run: 7 suites / 146 tests; lint clean. **VERIFIED.**

### Owner-requested client fix — legend icon alignment (2026-12-14) — awaiting owner visual approval
- Owner: in the Report KPIs status legend the icons sat below the text's centre line.
- Implementer (sonnet): `report-kpis.component.scss` `.legend` — `li { display: inline-flex; align-items: center; gap: 4px }`, `.pi { font-size: 13px; line-height: 1 }` (same pattern as `.unit-chip`).
- Leader Chrome check: icon centre = item centre (464.5px) for all three items; icons 13px. Leader re-run: 7 suites / 146 tests; lint clean. **VERIFIED.** No Reviewer: 2-line style change verified in rendered output (Leader decision).

### Owner-requested client fix — Report KPIs table headers (2026-12-14) — awaiting owner visual approval
- Owner: header labels wrapped at different heights ("Dimension · indicator / ↑↓", "2026 / target", "Value reported to date / ↑↓").
- Implementer (sonnet): `report-kpis.component.html` adds `col-kpi|indicator|departments|target|value` classes to the header `th` (testids untouched); `report-kpis.component.scss`: header `th` `white-space: nowrap; vertical-align: middle`, sort icon inline-flex with 6px gap; min-widths KPI 18rem, indicator 13rem, departments 14rem, target 8rem, value 12rem (pattern of the approved `kpi-table` fix).
- Leader Chrome check (1728px viewport): all headers one line, all 49px tall, no horizontal scroll (1558/1558). 1024px not checked (window resize does not apply in this browser); below ~65rem the existing `overflow-x: auto` wrap scrolls the table.

### T-19 — closed (2026-12-14)
- Owner visual approval: "apruebo dale commit y siguamos" (2026-12-14), covering T-19 and the owner-requested client fixes (Data column, deadline, year strip, legend alignment, table headers).
- Running totals at T-19 close: tasks done T-01…T-10, T-06a, T-12…T-15, T-17…T-19; LOC ≈ 23,300 (T-19 ≈ +800 tracked plus 2 new components) against the owner-accepted ≈ 28,000 for I1+I2; review rounds 28. Within budget.
- Committed as two commits: owner-requested client fixes, then T-19.

### T-11 — closed (2026-12-14) — PASS
- **Owner sign-in:** the owner ran `npm run e2e:auth`, which printed `✓ [setup] › e2e/auth.setup.ts › manual SSO sign-in, then save storage state (2.6m) — 1 passed`. That is the P-24 option 1 path, and it works.
- **First smoke run was red:** `locator('.sidebar')` hit a strict-mode violation because it matched 2 elements: the layout wrapper in `platform.component.html:6` and the panel inside `<alliance-sidebar>`. The Welcome assertion passed.
- **Continuation 1:** Implementer sonnet, 12 calls, 87,484 tokens, ended complete. Only `e2e/smoke.spec.ts` changed.
  - The sidebar locator is `page.locator('alliance-sidebar')` → `.sidebar-header .sidebar-title`, with `toHaveText('RESOURCES')`.
  - It checks text, not visibility: the host has no box, and the collapsed panel hides the title with CSS `display:none`. There is also a second `.sidebar-title` (the PI section), which `.sidebar-header` excludes.
  - The Welcome guard is kept.
- **Falsifier:** label `RESOURCES-NOPE` gave `Error: expect(locator).toHaveText(expected) failed  Expected: "RESOURCES-NOPE"  Received: " RESOURCES"` on both viewports, 2 failed. Restored, the run gave 2 passed (38.0s).
- **Leader re-run (non-author):** **VERIFIED**.
  - `npm run e2e`: 2 passed (desktop-1024 18.6s, desktop-1440 18.9s).
  - `npx jest --listTests | grep -c e2e/`: 0.
  - `npm run lint -- --quiet`: All files pass linting.
  - Full client `npm test -- --silent`: 437/437 suites, 10405/10405 tests. Same count as after T-19, so T-11 adds no jest tests.
  - Implementer ran `ng build` and it completed. Initial 1.38 MB, unchanged.
- **Reviewer (opus, checklist):** **PASS**. Every scope line, consumer and done criterion is covered, and the P-24 decision is recorded.
- **ADVISORY** (recorded; none is a task):
  1. "Fonts loaded" lives in the test body, not in the config. A shared `test.extend` fixture would stop later specs from forgetting it.
  2. KZ-017: `npm run lint` cannot see `e2e/` or `playwright.config.ts`, because `angular.json` `lintFilePatterns` covers only `src/**`. Playwright transpiles without type-checking, so a green lint says nothing about the e2e code.
  3. K-004: the Disqualifier guard (Welcome) was never seen red. A run with an empty or expired storageState would show it.
  4. The drift in the attempt 1 file list is corrected above.
  5. `e2e/tsconfig.json` uses `types: ["node"]`, but `@types/node` is not a direct devDependency; it resolves transitively today.
- **Visual approval:** not needed, because this is tooling and adds no UI. The commit was pre-approved by the owner ("apruebo dale commit y siguamos").
- **Running totals:**
  - Tasks done: T-01…T-15 (incl. T-06a) and T-17…T-19.
  - LOC: ≈ 23,500 (T-11 is ≈ 160 lines, plus lockfile) against ≈ 28,000 accepted.
  - Review rounds: 29. Within budget.

### T-16 — I1 Playwright flows, Dev checks, docs and HITL — IN PROGRESS (blocked: local server stalled)
- **Date:** 2026-12-14
- **Attempt 1, spawn 1:** Implementer sonnet, effort high, 63 calls, 231,112 tokens. Ended `STATUS: CHECKPOINT` and named a blocker. checkpoints: 1 (blocker: local server on :3001 not answering).
- **Files** (uncommitted, all under `client/research-indicators/`):
  - New: `e2e/fixtures.ts` (fonts-ready plus a no-login-redirect `app.open` and a `writeGuard` auto fixture that aborts non-GET `/api/` calls), `e2e/reporting-fake.ts` (a stateful `page.route` fake of `/api/kpi-reporting*`), and `e2e/{us01-home,us02-save-draft,us03-submit,us04-reopen,us06-unit-target,us08-follow,us09-admin-edit,live-readonly,a11y-layout,perf}.spec.ts`.
  - Modified: `e2e/README.md` (adds a hand-over note section) and `playwright.config.ts` (`timeout: 90_000`).
  - No production code changed.
- **Approach:** nothing writes to the shared Dev DB. Every story that writes runs on the fake, and each spec asserts the write call it made. `live-readonly` does real GETs only.
  - The stored session is an ODS editor with no unit, so the member stories use stubbed `myUnits`.
  - **KZ-017, what this cannot reach:** the server half of R-RPT-007 AC.2 (the server recomputes totals) and the server's 409/400 rules. The stubs prove what the client sends and renders, not that the server accepts the body or recomputes.
- **Evidence reported by the Implementer. Not yet re-run by the Leader.**
  - Stories at 1440: 8 passed.
  - `live-readonly`: 4/4 at both widths.
  - `a11y-layout`: 8/8 green before the last helper edit.
  - Falsifiers seen red, each quoted in the report: us01, us02, us03, us04 (the first mutation did not bite), us06 (the first mutation hit the title), us08, us09, live-readonly, a11y, perf.
  - Lint and `tsc -p e2e/tsconfig.json` are clean. `jest --listTests | grep -c e2e/` gives 0.
- **Axe, serious/critical:**
  - S1: `color-contrast` 2.37:1 on the `p-select` placeholders `#homeArea` and `#homeDimension`.
  - S2 (real data): the same finding on `#reportUnit`.
  - S2 (stubbed member form): 0.
  - The three selectors are listed in `KNOWN_PLACEHOLDER_CONTRAST`, which prints `KNOWN-DEFECT`.
  - Platform shell findings (button-name, link-name, contrast) are logged and not asserted; they are outside this spec.
- **Timing (local server over the link to Dev MySQL, 1 published KPI-year):**
  - Home: 2250, 4079 and 6486 ms; spread 104%, **INCONCLUSIVE**.
  - Page: 593, 540 and 941 ms; spread 68%, **INCONCLUSIVE**.
  - Not at NFR scale (72 KPI-years).
- **Geometry baseline:**
  - At 1024: the page scrollWidth is 1024 and the table, 1104 px wide, scrolls inside PrimeNG's `.p-datatable-table-container`, which is 886 px.
  - At 1440: page scrollWidth 1440, the same as the viewport.
- **Not done:**
  - The widen-to-2000 px falsifier has not been seen red. Attempts failed on `kpi-row` count 0 while the server was stalling.
  - The final full `npm run e2e` has not run since the last edits.
- **Blocker:** the Leader confirmed it with `curl -m 10 http://localhost:3001/api/configuration/date-format`, which returned `000 10.0s`. PID 90668 is still listening. This is the same stale-pool stall seen earlier today. The server is the owner's process, so the owner restarts it.
- **Attempt 1, spawn 2 (after checkpoint 1):**
  - The blocker was the owner's VPN dropping. With the VPN back, the server was restarted, and the Leader saw `curl` return 200 in about 40 ms.
  - Implementer: sonnet, effort high, 24 calls, 107,927 tokens. Ended complete with `Not Done`, no files changed.
  - Widen falsifier: red at `a11y-layout.spec.ts:115`, "a table with no scrolling container must fit the viewport. Expected <= 1024, Received 2000". `pageScrollWidth` stayed 1024 and was not seen red.
  - Full `npm run e2e`: 30 passed, 2 failed. Both failures are perf: home 5960/5674/6246 ms, spread 10%, **OVER BUDGET** against 2 s. The page measured 739/614/564 ms, within budget.
  - tsc, lint and the jest-ignore check are clean.
- **Leader re-run (non-author):**
  - `npx playwright test --project=desktop-1024 --project=desktop-1440 --grep-invert "NFR-RPT-001"`: **30 passed (6.5m)**. **VERIFIED.**
  - The perf failure was not re-run. It is a measurement of the local server over the VPN link, and the server's `home` reads the whole year through `kpiRead.readYear` (`loadYear` + `attachSeam`), whose queries run one after another.
- **Reviewer (opus, full): FAIL**, issues 1 of 1:
  1. No observed red backs the page-overflow property. `pageScrollWidth <= viewport` cannot go red because the shell clips. `offenders` was never falsified. The table-fit red does not cover S2. Violated rule: the T-16 Falsifier, K-004/KZ-014, and reviewer.md §5. Remediation: inject a 2000 px non-table element into `.report-home` and `.kpi-page`, quote the `offenders` red at 1024, and replace the inert `documentElement.scrollWidth` check with the clipping ancestor's `scrollWidth <= clientWidth`, or delete it.
  - ADVISORY, recorded:
    - The perf comment contradicts the code. An inconclusive reading shows as a green row.
    - The fake's 400 description differs from the server's ("To submit, add an overall description.").
    - The guard is `page.route` only: no popups, no WebSocket, and the service worker is not blocked.
    - The known contrast exception matches by id, so it would also excuse the selected-value text.
    - S2-real does not assert `fonts.status` after navigation.
- Review rounds: +1 (T-16: 1).
- **Attempt 2 (rework):** Implementer sonnet, effort xhigh, 12 calls, 98,092 tokens. Ended complete.
  - `a11y-layout.spec.ts`: the inert `pageScrollWidth` is replaced by `pageScrollers`. Every ancestor of the screen root with `overflow-x` not `visible`, plus `html`, must have `scrollWidth <= clientWidth`. The clipping element is `div.content` (`overflow-x:auto`).
  - Red with an injected 2000 px div at 1024: "S1-real: div.content … must not hold content wider than its box. Expected: <= 1024 Received: 2080", and the same for S2 with 2096.
  - `offenders` alone, scroller check temporarily off: `+ Array [ "div. right=2080", ]` / `"div. right=2096"`.
  - Restored: a11y-layout 8 passed. `grep -c FALSIFY` returns 0.
  - [advisory-grade] done:
    - The perf comment now matches the code.
    - The fake's 400 description is the server's text (`report-write.service.ts:96-100, 415-420`).
- **Owner decision (chat 2026-12-14, "dale sigue"):**
  - The local perf readings are not representative: a local server over VPN to Dev MySQL. NFR-RPT-001 is measured on deployed Dev at point B.
  - Implementer sonnet, medium, 6 calls, 82,774 tokens: perf.spec moved to projects `perf-1024`/`perf-1440`, run by `npm run e2e:perf` (honours `E2E_BASE_URL`). The desktop projects `testIgnore` it, and the README documents the deployed-host storageState limit.
- **Leader re-run (non-author):**
  - `npx playwright test --project=desktop-1024 --project=desktop-1440 --grep-invert "NFR-RPT-001"` gave **30 passed (6.4m)**, and `tsc -p e2e/tsconfig.json` was OK. This was after attempt 2 and before the perf split.
  - After the split: the default `--list` gives `Total: 30 tests in 10 files`, with 0 perf. `npm run e2e:perf -- --list` gives 2 tests (perf-1024, perf-1440).
  - **VERIFIED.**
- **Reviewer (opus, full): PASS.** Issue 1 is resolved: both parts of the page-overflow check were seen red on S1 and S2, and the split adds no regression.
  - ADVISORY:
    - The falsifier wording cannot hold as written. **Execute-time spec edit:** the tasks.md T-16 Falsifier was amended to name the table-fit red plus the injected-element red. Reason: the shell clips inside `div.content`. The requirement's meaning is unchanged.
    - The `playwright.config.ts:3` comment said `:3000`. The Leader fixed it to `:3001`.
    - If the deployed Dev API is not under `/api/`, the perf filter and the writeGuard would miss it. Confirm at the HITL.
    - `overflow-x: clip` ancestors are a theoretical false negative.
- **KZ-017, what the suite cannot reach:**
  - The server half of R-RPT-007 AC.2 and the server's 409/400 rules (the specs stub writes).
  - NFR-RPT-001 at Dev and at NFR scale.
  - Keyboard order, and contrast over the bars and tinted chips: owner HITL.
- **Known exception:** p-select placeholder contrast 2.37:1 (`#homeArea`, `#homeDimension`, `#reportUnit`) is listed in `KNOWN_PLACEHOLDER_CONTRAST`. It follows the owner's standing preference for visual consistency.
- **Still owed before T-16 is done (point B):**
  - The owner deploys to Dev.
  - Owner HITL on Dev: keyboard pass, contrast over bars, wording.
  - `E2E_BASE_URL=<dev> npm run e2e:perf`, which needs a signed-in storageState for Dev.
- **I1 budget check:**
  - Tasks done: T-01…T-15 (incl. T-06a), T-17…T-19, plus T-16 code.
  - LOC: ≈ 24,700 (T-16 ≈ 1,150) against the owner-accepted ≈ 28,000 for I1+I2.
  - Review rounds: 31.
  - Within budget.

### T-20 — I2 Playwright (US-05) and HITL — IN PROGRESS (code Reviewer PASS; owner HITL owed)
- **Date:** 2026-12-14. Owner chose to start T-20 locally while T-16 waits at point B (chat answer: "Start T-20 locally").
- **Attempt 1:** Implementer sonnet, effort medium. Ended complete; its report carries `Not Done / Assumptions` with assumptions only, no owed item and no blocker.
- **Files**, all under `client/research-indicators/e2e/`. No production code changed.
  - New: `us05-shared-contributions.spec.ts` (3 tests), `us05-shared-with-me.spec.ts` (6), `a11y-shared.spec.ts` (3), `shared-entry.helper.ts`, `a11y-helpers.ts` (T-16's `scan`/`geometry`/`assertFits`/known list, moved verbatim; `scan` gains an optional `extraKnown`).
  - Modified: `reporting-fake.ts` (joint KPIs; units DMOS 108, SPEC 110, Africa West 111; `jointReporting`, `structure[]`, `reports[].sharedContributions[]`, `sharedWithMe[]`; `warnings[]` on R3/R4), `a11y-layout.spec.ts` (imports the helpers; tests unchanged), `README.md` (I2 section).
- **Implementer verification:** full `npx playwright test --project=desktop-1024 --project=desktop-1440` → 54 passed (12.0m). The first full run gave 52 passed and 2 failed: `a11y-layout` real data at 1024, `home-tiles` not visible within 30 s on a cold start against the VPN-backed server. Both were green when re-run. tsc exit 0; `npx eslint e2e` clean; `jest --listTests | grep -c e2e/` → 0; `grep -c FALSIFY` → 0 after restore.
- **Reds observed, quoted:**
  1. Task falsifier (KPI-039 expect 3): `Locator: getByTestId('value-sum') Expected: "3" Received: "2"`.
  2. us05-shared-with-me: `shared-with-value Expected: "5" Received: "4"`.
  3. a11y-shared with `[]` as the known list: `aria-input-field-name`, impact `serious`.
- **Axe:**
  - *Shared with* section: serious/critical 0 at 1024 and 1440. Whole `.kpi-page` of KPI-127: 0 (incomplete: `aria-required-children`).
  - Shared-contributions editor: **3 serious, listed in `KNOWN_I2` and printed as `KNOWN-DEFECT` on every run**:
    - `aria-input-field-name` and `nested-interactive` on the PrimeNG autocomplete in the KPI unit picker, which is reused from KPI setup.
    - `color-contrast` on the danger "Remove" text-button label and on `#sharedUnits<N>Hint`.
  - **NFR-RPT-004 is NOT met for the I2 editor.** This is an open product defect for the owner to decide, not coverage.
  - Geometry (`assertFits`) passes on both joint pages at both widths.
- **Leader re-run (non-author):** `npx playwright test --project=desktop-1024 --project=desktop-1440 e2e/us05-shared-contributions e2e/us05-shared-with-me e2e/a11y-shared e2e/a11y-layout` → **32 passed (7.4m)**; `tsc -p e2e/tsconfig.json` OK; `npx eslint e2e` OK; no `FALSIFY` left. **VERIFIED.**
- **Reviewer (opus, checklist): PASS.**
  - The specs assert the R-RPT-020/021/022 scenarios, including their BUT/MUST NOT clauses.
  - The fake matches the server shapes (`kpi-reporting.types.ts`, `report-write.service.ts` `withWarnings`, `report-rules.ts` `reciprocalWarnings`). The only drift is ordering, and no assertion depends on it.
  - The refactor is behavior-preserving.
  - The `KNOWN_I2` whitelist is acceptable as test design, on the T-16 precedent, but must be recorded as not met.
  - ADVISORY, recorded:
    - RISK: two `KNOWN_I2` patterns are broader than the defect. The `.kpi-page` scan would also hide any `.p-button-danger` contrast failure or any `.p-autocomplete-input-multiple` name failure. Tie them to `[data-testid=shared-entry]` / `#sharedUnits\d+`.
    - RELIABILITY: the fake refuses a `value` key even when it is `null`, where the server refuses only a non-null one (`report-rules.ts:129`). This can give a false red, never a false green.
    - SPEC: "7 + 4 = 11" in the R-RPT-022 scenario conflicts with R-RPT-020. Once Africa has an entry of 4, its value is the sum of its entries. **Wording question for the owner.**
    - RELIABILITY: the save-success check reads Draft, which it was already. A `last-saved` assertion would make success explicit, and the submit test does not assert the body sent.
    - SPEC: R-RPT-021 AC.1 names ADG Research/KPI-039, but it is covered through the Africa/KPI-127 case.
- **KZ-017, what the suite cannot reach:** the server's sum, the own-unit and typed-value 400s and the 409 (writes are stubbed; covered only by server Jest and integration); the reciprocal derivation (the fake computes it); the overlays (picker, Browse), which axe never scans; keyboard order; real Dev data.
- **Assumptions (verbatim gist):** the stored session is an ODS editor with no unit, so member stories stub `myUnits`. The KPI-127 seed (Africa draft 7, SPEC draft 4 naming Africa, Americas submitted 2 naming Africa West) is the Implementer's, shaped after the scenario.
- spawns: implementer 104 calls, 252,129 tokens, ended complete (over the 60-call checkpoint bound without checkpointing; noted, not gated); reviewer 16 calls, 115,014 tokens, ended complete.
- Review rounds: +1 (T-20: 1).
- **I2 budget check:** LOC ≈ 24,700 + ≈ 580 (T-20 net) ≈ 25,300, against the owner-accepted ≈ 28,000 for I1+I2. Review rounds: 32. **Within budget.**
- **Still owed before T-20 is done (point C):** an owner HITL on the I2 sections (keyboard, the picker/Browse overlays, contrast over chips, wording), plus the owner's decision on the 3 `KNOWN_I2` a11y defects and on the 7 + 4 = 11 wording.

### T-20a — A11y fixes in the shared-contributions editor and the unit picker — Reviewer PASS (attempt 2); owner visual approval owed before commit
- **Date:** 2026-12-14. **Origin:** the owner's decision on the T-20 finding ("fix the a11y defects in a production task"). The task was added to tasks.md by that decision.
- **Attempt 1:** Implementer sonnet, effort medium. Ended complete with assumptions only.
  - Files, all under `client/research-indicators/`:
    - `kpi-unit-picker.component.{ts,scss,spec.ts}`
    - `shared-contributions-editor.component.{html,scss}`
    - `shared-contributions-editor.component.spec.ts` (new)
    - `e2e/a11y-shared.spec.ts`: `KNOWN_I2` removed, so the scans gate on `[]`.
  - Fixes:
    - PrimeNG 19.0.6 has no pass-through for the multiple-autocomplete `ul[role=listbox] > li[role=option] > input`. `flattenEmptyListbox()` sets `role="none"` on that `ul`/`li` and removes `aria-orientation`. The combobox input keeps its role, `aria-label`, `aria-describedby` and `label[for]`.
    - The Remove label uses `var(--ac-pfm-danger-fg)`.
    - The picker count/hint moves from `--ac-grey-600` to `--ac-grey-800`, at the source, so KPI setup changes too.
  - Contrast:
    - Remove: 3.49 → 5.10 light (axe); 7.02 dark (computed).
    - Hint: 2.91 → 7.44 light (axe); 7.95 dark (computed).
  - Falsifiers:
    - Hint revert → `color-contrast … 2.91 (foreground color: #8d9299, background color: #f4f7f9)` red.
    - Remove selector broken → `color-contrast … 3.49 (foreground color: #ef4444 …)` red.
    - Roles off → `aria-input-field-name` red, but the `nested-interactive` line was cut by an output filter.
  - Implementer verification: Playwright a11y-shared + us05 ×2 at both widths, 24 passed; jest 15 + 8 suites green; lint passed; e2e tsc clean.
  - **Leader re-run (non-author):**
    - `npx jest …/kpi-setup …/institutional-indicators --silent` → 22 suites, 720 tests passed.
    - `npx playwright test --project=desktop-1024 --project=desktop-1440 e2e/a11y-shared e2e/us05-shared-contributions e2e/us05-shared-with-me` → 24 passed (5.6m).
    - `npm run lint -- --quiet` → All files pass linting.
    - **VERIFIED.**
  - The Implementer was stopped by the Leader after it reported, because it still had a background job. This avoided an overlapping Playwright run.
  - **Reviewer (opus, checklist): FAIL**, 1 issue, evidence only:
    1. **Discovered Issue:** the roles falsifier quotes only `aria-input-field-name`. The `nested-interactive` red was never seen.
       - **Violated Rule:** T-20a Falsifier and Done criteria; CLAUDE.md §4.3 K-004/KZ-014; K-014.
       - **Remediation:** disable `flattenEmptyListbox()` again, run unfiltered, quote both rules, restore.
    - The Reviewer judged `role="none"` NOT a Disqualifier hit. It checked the PrimeNG template in `primeng-autocomplete.mjs` around lines 2250-2319: the `li` has no handlers or tabindex; the combobox's `aria-controls` and `aria-activedescendant` to the overlay are intact; the bindings are static, so the patch persists.
- **Attempt 2 (rework, evidence only):** Implementer sonnet, effort high, 6 calls.
  - Falsifier: an early `return;` in `flattenEmptyListbox()`, then `npx playwright test --project=desktop-1440 e2e/a11y-shared -g KPI-039 --reporter=line`, unfiltered (scratchpad `t20a-roles-red.txt`) → `1 failed`.
  - The red, quoted: `AXE shared-editor @1440 scoped([data-testid=shared-editor]): serious/critical=2 :: serious:aria-input-field-name[… .p-autocomplete-input-multiple[role="listbox"][aria-orientation="horizontal"] …]; serious:nested-interactive[… .p-autocomplete-input-multiple[role="listbox"][aria-orientation="horizontal"] > .p-autocomplete-input-chip[role="option"] …]`.
  - Restored: the file diff is IDENTICAL to the one before the falsifier, and the re-run gave `1 passed (14.1s)` with serious/critical=0.
  - The Leader checked: the tree diff is byte-identical to the reviewed diff (`diff -q`), and `grep` finds the `nested-interactive` line in the red file. **VERIFIED.**
  - **Reviewer (opus, same context, resumed): PASS.** Issue 1 is resolved: the red was read in full, and lines 118-177 hold the `nested-interactive` detail.
- **ADVISORY, recorded:**
  - The PrimeNG `ul` keeps `tabindex="-1"`, so `role="none"` may be ignored. That gives a minor `presentation-role-conflict`; it is harmless.
  - The SCSS comment says 3.6:1, but the measured value is 3.49.
  - `--ac-pfm-danger-fg` is a Pooled Funding Monitor token reused as a generic danger colour.
  - The Remove button's hover colour depends on stylesheet order (equal specificity with Aura's hover rule). Check it at the HITL.
- **KZ-017, what the checks cannot reach:** dark-mode contrast was computed, not run through axe; jsdom cannot run axe; screen-reader announcement and keyboard order go to the owner HITL.
- spawns:
  - implementer: not reported by host (≈ 43 calls, 149,330 tokens), ended complete, stopped by the Leader afterwards;
  - reviewer: 9 calls, 74,733 tokens, ended FAIL;
  - implementer: 6 calls, 89,069 tokens, ended complete;
  - reviewer (resumed): not reported by host, ended PASS.
- Review rounds: +2 (T-20a: 2). Running total 34. LOC ≈ 25,300 + ≈ 70 ≈ 25,370, against ≈ 28,000 for I1+I2. Within budget.
- **Still owed:** owner visual approval of the KPI setup picker's "N selected" count (now grey-800) and of the editor's Remove colour, plus a hover check in both themes. Only then commit and set `[x]`.
- **Owner visual check (2026-12-15), two follow-ups on the owner's feedback:**
  1. "the hover isn't showing at all". Implementer sonnet, low, 5 calls, 88,322 tokens.
     - Hover and `:focus-visible` on Remove got `var(--ac-pfm-danger-bg)`, an inset 1px `var(--ac-pfm-danger-fg)` outline and an underline.
     - `:not(:disabled)` outranks Aura's hover rule.
     - Contrast (computed): 4.80:1 light, 7.06:1 dark.
     - The SCSS comment was corrected to 3.49:1 (Reviewer advisory).
     - Checks: jest editor 8 tests passed; lint passed; `a11y-shared -g KPI-039` @1440 1 passed.
     - Stylelint: 18 → 20 errors, and the 2 new ones are of the kinds the file already had (`selector-class-pattern` BEM, `::ng-deep`). The Leader confirmed this by comparing against HEAD.
  2. "remove the underline from the text". Implementer sonnet, low, 5 calls, 83,619 tokens. The underline was removed; lint passed.
  - The Leader saw both hovers in Chrome on the Dev data (PISA, KPI-039).
  - These are style-only continuations after the Reviewer PASS, made at the owner's request; no new review round.
- **Owner visual approval (chat 2026-12-15):** "ya se ve bien, haz el commit". This covers the KPI setup "N selected" grey-800, the Remove colour, and the hover (outline + fill, no underline).
- **Incident:** during the check, the owner clicked Remove by accident. It is client-side only; the page was reloaded without saving, and the entry is intact.
- **Final status: PASS.**

### Execute-time spec edit (2026-12-15): R-RPT-022 scenario wording
- **Owner decision** (chat, 2026-12-15): "4 + 4 = 8". This settles the T-20 Reviewer advisory (SPEC/readability) that "7 + 4 = 11" conflicts with R-RPT-020.
- **Edit:** `requirements.md` R-RPT-022, scenario *Warning on a reciprocal entry*. The BUT line now reads "the value is 4 + 4 = 8 (each value is the sum of its own entries, R-RPT-020; nothing is subtracted)".
  - The meaning is unchanged: a plain sum with no deduction.
- **Correction Closure sweep:**
  - Forward: `grep '7 + 4|= 11'` over the spec folder finds one more site, `tasks.md:378`. That is T-17's calculator test, "reciprocal submitted entries 7 and 4 → 11". It is left as is: the calculator sums submitted report values, and the values used there do not depend on R-RPT-020's entry-sum rule. It is a done task's record.
  - Backward: the T-20 specs never asserted 11 (the T-20 KZ-017 note), so no test cites the old text.

### T-16 — point B, Dev timing (2026-12-15)
- **Dev deploy confirmed:** `ba0e2cadb` is in `origin/dev`. https://allianceindicatorstest.ciat.cgiar.org/institutional-indicators/report-kpis loads Report KPIs 2026 with KPI-039 published, checked by the Leader in Chrome with the owner's session.
- **storageState:** the owner signed in with SSO in the headed `npm run e2e:auth` (`E2E_BASE_URL=<Dev>`), which gave `1 passed (4.4m)`. The local `user.json` was backed up before the run and restored after it. Its origin is `http://localhost:4200` again.
- **`E2E_BASE_URL=https://allianceindicatorstest.ciat.cgiar.org npm run e2e:perf`:** 2 passed (36.7s), quoted:
  - `TIMING home (R1): runs=[326, 1275, 1010] ms, median=1010 ms, spread=94%, budget=2000 ms -> INCONCLUSIVE (spread > 30%)` (1024)
  - `TIMING KPI page (R2): runs=[139, 269, 251] ms, median=251 ms, spread=52%, budget=1000 ms -> INCONCLUSIVE (spread > 30%)` (1024)
  - `TIMING home (R1): runs=[655, 1979, 1211] ms, median=1211 ms, spread=109%, budget=2000 ms -> INCONCLUSIVE (spread > 30%)` (1440)
  - `TIMING KPI page (R2): runs=[196, 134, 254] ms, median=196 ms, spread=61%, budget=1000 ms -> INCONCLUSIVE (spread > 30%)` (1440)
- **Reading (per the T-16 Disqualifier):** **INCONCLUSIVE, not a pass.**
  - Every single run is within budget: home max 1979 ms of 2000, page max 269 ms of 1000.
  - The spread exceeds 30% because the absolute times are small and the first run is a cold one.
- **KZ-017, what this cannot reach:** NFR scale. Dev has 1 published KPI-year; the NFR assumes 72.
- **Still owed for T-16:** the owner's HITL on Dev (keyboard, contrast over bars, wording), plus the owner's call on the inconclusive timing.
- **Owner decision on the timing (chat 2026-12-15, "si correcto"):** the owner accepts the Dev timing as it is: every run within budget, spread inconclusive. NFR-RPT-001 is recorded as **accepted by the owner, measured inconclusive**, not as a pass.

### T-16 and T-20 — closed (2026-12-15) — PASS
- **Owner HITL on Dev** (chat 2026-12-15: "si, revisé todo y está bien"), on https://allianceindicatorstest.ciat.cgiar.org. Covered, per the checklist the Leader gave:
  - T-16: keyboard on the Report KPIs home and on KPI-039, contrast over the progress bars, wording;
  - T-20: keyboard in the unit picker, the search and *Browse* overlays, *Shared with* and the reciprocal warning.
  - The owner found nothing to correct.
- **T-16 Done criteria:**
  - suite green with each red quoted (attempt 2 entry);
  - axe quoted;
  - timings quoted and accepted by the owner as inconclusive;
  - HITL quoted above;
  - I1 budget check reported.
- **T-20 Done criteria:**
  - specs green with the red quoted;
  - HITL quoted above;
  - I2 budget check reported (≈ 25,370 LOC against ≈ 28,000; 34 review rounds).
  - The `KNOWN_I2` defects were fixed in T-20a.
- **Final status: PASS** for both.

## Pivot Record: I3 (T-21…T-24) — evidence becomes links only (2026-12-15)
- **Trigger:** an owner message in chat on 2026-12-15, relaying Manuel. Quoted verbatim:
  - *"Hola David… eso fue lo que te dije ayer en la reu con Hector… por ahora no implementemos esa funcionalidad de subir archivos, solo deberia ser colocar un link y ya"*
  - *"saltate eso… siguiente tarea :stuck_out_tongue:"*
  - Owner instruction: do what Manuel said (links only) and park the task with a tag saying Héctor decided it is not developed yet.
- **Owner decision on the submit rule** (AskUserQuestion, 2026-12-15): submitting needs **at least one evidence link**.
- **What changes:**
  - **requirements.md**
    - R-RPT-023: links only; the files clause and AC.2 are struck and deferred.
    - R-RPT-024 and R-RPT-007: "file or link" becomes "evidence link".
    - DC-10: links half only.
    - Integrations row "File storage": deferred.
  - **design.md**
    - §3.2 evidence table: the I3 migration ships LINK columns only.
    - §4: R7/R8 marked parked; the `keepEvidenceIds` note.
    - §7.2: PARKED banner. Its prerequisites no longer gate I3.
    - §9: the Uploads row is parked.
    - §11: I3 is "evidence links"; the switch may be turned on once I3 is deployed.
    - D-RPT-10: parked, and `docs/infrastructure.md` is not changed.
  - **tasks.md**
    - T-21 is **PARKED** with the tag `[parked: Héctor 2026-12-15 — file upload not developed yet]`.
    - T-22, T-23 and T-24 are re-specified for links (no R7/R8/multer/Graph; the missing-item text becomes *at least one evidence link* at `report-write.service.ts:99` and `report-page.util.ts:111`).
    - T-22 now depends on T-20.
    - The graph, coverage, DC map, NFR-RPT-002 row and RB-2 (moot) are updated.
- **ADR:** none overturned in the TRD. D-RPT-10 is a spec decision, parked rather than superseded.
- **Correction Closure sweep:**
  - Forward: `grep 'file or link|Upload file|R7'` over requirements/tasks. The only remaining hits are intentional: the struck clauses, the "was …" notes, and the T-22/T-23 baselines that name the text to change.
  - The code still carries "at least one file or link" in `report-write.service.ts:99`, `report-page.util.ts:111` and `kpi-report-page.component.spec.ts:489`. These are owned by T-22/T-23.
  - Backward: design §2.2 `evidence-editor` stays; its scope is now links, per T-23.
- **Side effect:** the Slack question to Manuel about the SharePoint folder URL (2026-12-15) is moot until T-21 is reopened.
- **Approval:** the owner's instruction above is the pivot decision. The Leader resumes with T-22 once the owner sees this summary.

### T-22 — Evidence links: schema, R3/R4 links, submit rule (2026-12-15) — PASS
- **Attempt 1:** Implementer sonnet, effort medium, 48 calls, 229,736 tokens. Ended complete, with assumptions only.
- **Files**, all server, under `server/researchindicators/`:
  - New:
    - `src/db/migrations/1797000000006-createKpiReportEvidence.ts`: LINK columns only; `down` = `DROP TABLE`.
    - `src/db/migration-specs/1797000000006-createKpiReportEvidence.spec.ts`
    - `entities/kpi-report-evidence.entity.ts`
  - Modified:
    - `dto/save-report.dto.ts`: `links`, `keepEvidenceIds`, `EvidenceLinkDto`.
    - `report-rules.ts`: `validateEvidence`, with rule codes `link_url_invalid`, `link_url_too_long`, `link_label_too_long`, `too_many_links`.
    - `report-write.service.ts`: replace set, 10-item cap on kept + new, JD-N4 check on the post-detach set, missing-item text *at least one evidence link*, and `changes.evidence` snapshots.
    - `report-read.service.ts`: R2 `reports[].evidence`.
    - Specs, plus the write/shared-with integration and HTTP e2e. Existing submit paths now carry a link.
- **Contract for T-23 (copied from the report):**
  - R3/R4 body: `links?: {url, label?}[]`; `keepEvidenceIds?: number[]` (omitted means unchanged, `[]` detaches all).
  - R2: `reports[].evidence: {id, url, label|null}[]`.
  - The R3/R4 response does not carry evidence, so the client re-reads R2.
  - Errors: the 400 `missing` includes `'evidence'`; field errors are `links[i].url|label`, and `links` for the cap.
- **Implementer verification:**
  - `npm test` 561 suites / 7413 passed.
  - `test:integration -- kpi-reporting` 7/101 passed. The full integration run has 9 non-KPI suites failing on pre-existing scratch drift.
  - `test:e2e -- kpi-reporting` 41/41 passed.
  - eslint and prettier clean; build OK.
  - Migration on the scratch DB: up → down (`DROP TABLE`) → up. The shared Dev DB was not touched.
- **Falsifiers:**
  - (a) Check against the stored evidence set: red, "JD-N4: submitting while detaching the only stored link is refused … expected the write to be refused, but it succeeded".
  - (b) URL check disabled: red, "validateEvidence url javascript:alert(1) -> ok=false … Array [ "link_url_invalid" ]" and "the link ftp://example.org/file is refused as invalid … succeeded".
  - Restore confirmed by `cmp`.
- **Leader re-run (non-author):**
  - `npm test -- --silent`: 561 suites / 7414 tests passed.
  - `test:integration -- kpi-reporting`: 7 suites / 101 passed.
  - `test:e2e -- kpi-reporting`: 1 suite / 41 passed.
  - `npm run build`: OK.
  - **VERIFIED.** (7414 against 7413 reported: counted after the Implementer's final edit.)
- **Reviewer (opus, full): PASS.**
  - Checked and confirmed:
    - Locked on Submitted for units.
    - The cap counts kept + new.
    - JD-N4 holds on R4 and on an ODS edit.
    - History uses whole-list snapshots.
    - No R7/R8/files are built.
    - The migration is additive.
    - The `keepEvidenceIds` lookup is filtered by `report_id`, so it is not an IDOR.
  - All 6 assumptions accepted.
  - ADVISORY, recorded:
    - **Spec tension (D-14):** an ODS value-only edit of a Submitted report stored without evidence (pre-I3) gives `400 {missing:['evidence']}`, but R-RPT-008 AC.4 speaks of "an edit that removes a required item". Taken to the owner at this gate.
    - The `evidenceSnapshot` const sits under the `decimal` JSDoc, which now documents the wrong const.
    - No unit spec covers `ReportReadService.loadEvidence` (only the e2e does).
    - Whitespace in the label becomes `null` and the URL is trimmed. T-23 must trim before it validates.
- spawns: implementer 48 calls, 229,736 tokens, ended complete; reviewer 12 calls, 109,101 tokens, ended PASS.
- Review rounds: +1 (35). LOC +≈ 1,063 net (server, about 70% tests). Total ≈ 26,430, against ≈ 24,000 planned for the whole spec. The +10% sits within the owner-accepted I1+I2 figure of 28,000, with I3 now smaller than planned and I4 blocked. Reported at this gate.
- **Owner decision on the D-14 spec tension (AskUserQuestion, 2026-12-15): leave it as is.**
  - An ODS edit of a pre-I3 Submitted report without evidence must add a link in the same edit.
  - It affects no real data: there are 0 submitted reports on Dev, and the Prod switch is off until I3.
  - **Forward pointer → T-24:** the hand-over note must state this.

### T-23 — Client: evidence links editor and display (2026-12-15) — Reviewer PASS; owner visual approval owed before commit
- **Attempt 1:** Implementer sonnet, effort medium, 48 calls, 186,886 tokens. Ended complete.
- **Files** (`client/research-indicators/`):
  - New: `components/evidence-editor/` with `evidence-editor.component.{ts,html,scss,spec.ts}` and `evidence.util{,.spec}.ts`.
  - Modified:
    - `shared/interfaces/kpi-reporting.interface.ts`: `EvidenceLink`, `EvidenceLinkInput`, `PageReport.evidence`, `SaveReportPayload.links|keepEvidenceIds`.
    - `report-form.component.{ts,html}`
    - `other-department-card/*`: the links list.
    - `kpi-report-page.component.ts`: the body.
    - `report-page.util.ts:111`: the text is now *at least one evidence link*.
    - `kpi-report-page.component.spec.ts`: line 489 updated, plus 8 evidence tests.
    - `e2e/reporting-fake.ts`: mirrors T-22.
    - `e2e/us03-submit.spec.ts`, `e2e/us05-shared-with-me.spec.ts`: they add a link, because submit now needs one. No assertion was loosened (Reviewer).
- **Implementer verification:**
  - jest: 13 suites / 223 passed; api.service 295 passed.
  - lint passed.
  - Playwright @1440: us02, us03 and us05 green after the us05 Submit fix; a11y-shared 3 passed, with 0 serious/critical on the form.
- **Falsifiers:**
  - (1) `rel` dropped: 3 red, e.g. "opens a stored link in a new tab with rel="noopener noreferrer" Expected: "noopener noreferrer" Received: null".
  - (2) Old text restored: "Expected: "To submit, add an overall description, at least one evidence link." Received: "… at least one file or link."".
  - The first sed attempt was void (BSD `sed -i`).
- **Leader re-run (non-author):**
  - `npx jest src/app/pages/platform/pages/institutional-indicators src/app/testing src/app/shared/services/api.service --coverage=false --silent`: 14 suites / 518 passed.
  - `npm run lint -- --quiet`: All files pass linting.
  - `npx playwright test --project=desktop-1440 e2e/us03-submit e2e/us02-save-draft e2e/us05 e2e/a11y-shared`: 14 passed (3.4m).
  - **VERIFIED.**
- **Reviewer (opus, checklist): PASS.**
  - The body matches `SaveReportDto`.
  - Trim-then-validate follows the server's order.
  - The replace set is right: `[12]` / `[]` / omitted.
  - Locked on Submitted.
  - Links appear on the cards, with `rel` on every link.
  - Labels, `aria-describedby` and numbered aria-labels are in place.
  - Tokens are defined in both themes.
  - No *Upload file* control.
  - ADVISORY, recorded:
    - The inputs have the same names across rows (suggest `aria-labelledby` "Link N").
    - There is no "opens in a new tab" hint.
    - The cross-session race on `too_many_links` falls through to the generic form error.
    - A blank new row blocks even a Draft save (the message says to remove it; for the owner HITL).
    - **Forward pointer → T-25/T-26:** hide the evidence editor for STAR KPIs (R-RPT-023).
    - Re-measure the full client suite (covered by the Leader re-run of the touched scope).
- **KZ-017:** jsdom judges no layout or colour. The link colour (`--ac-grey-900` underlined), the Remove contrast and the row layout go to the owner's visual check.
- spawns: implementer 48 calls, 186,886 tokens, ended complete; reviewer 10 calls, 91,154 tokens, ended PASS.
- Review rounds: +1 (36). LOC +≈ 658 net. Total ≈ 27,090.
- **Still owed:** owner visual approval. On Dev this needs T-22's migration, so the owner pushes/merges `dev`; or locally, with the owner's server on this branch.

### Execute-time spec edit (2026-12-15): official scope message — whole links list, "at least one link", evidence note, mockup refresh
- **Source:**
  - The official message from Manuel, pasted by the owner in chat on 2026-12-15: *"El campo keepEvidenceIds y la tabla de archivos dejan de ser necesarios … Por favor ajusta la spec (requirements, design y mockup)"*.
  - The online mockup https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg, version `1797349256-bef7` (Héctor's edits): *"at least one link"*, and the note *"Make sure each link can be opened by the ODS team and the stakeholders across the organization who will review this information."*
- **Owner approval:** "si, haz a, b, c y d" (2026-12-15), with the optional label kept (the official message says "URL con una etiqueta opcional"; the mockup shows a URL only).
- **Edits:**
  - requirements.md R-RPT-007/023/024: *at least one evidence link* becomes *at least one link*; R-RPT-023 adds the note and the whole-list rule.
  - design.md §4 R3 body: `keepEvidenceIds` removed; the replace paragraph now says `links` is the whole list; §5.1 step; JD-N4.
  - tasks.md:
    - New **T-22a** (server contract and text).
    - T-23 re-scoped (whole list, text, note) and now depends on T-22a.
    - T-22's done entry is kept as history.
- **Sweep:** `grep keepEvidenceIds` over requirements/design finds only the superseded-history notes. In code, `keepEvidenceIds` and *at least one evidence link* remain in server and client: T-22a and T-23 own them.
- **Mockup refresh (d), 2026-12-15:** `mockup/Report KPIs.dc.html` was copied byte for byte from artifact version `1797349256-bef7`. The sha256 `9ce83d0e…3031` matches the server listing, and the file is 1,783 lines / 320,231 bytes. The diff is 3 lines: the evidence note was added, the *Upload file* control was removed, and the missing-item text now reads *at least one link*. The design.md §16 reference was updated to match. The §5 line 522 reference stays on `1796681033-5cdc`, because that is the version the I1/I2 alignment was done against.

### T-22a — attempt 1 Reviewer FAIL (2026-12-15)
- **Implementer attempt 1** (sonnet): changed 9 server files: `save-report.dto.ts`, `report-write.service.ts`, `kpi-reporting.types.ts`, `report-swagger.dto.ts`, plus specs, integration and e2e.
  - Self-reported results:
    - `npm test` 561/7414;
    - integration kpi-reporting 7/101 (scratch DB);
    - e2e 1/41;
    - build OK; eslint clean.
  - Falsifiers (a) and (b) were each observed red with 8 failures, e.g. `report-write.service.spec.ts:1141 Expected length: 2, Received length: 0`.
- **Reviewer (opus): FAIL**, 1 issue, quoted:
  - *"Storage does not keep the order the links were sent in, and the history row then records an order the database does not hold. `loadEvidence` reads `ORDER BY id`… stored [A, B], send `links: [B, A]`… `evidenceChanged` is true. That bumps `row_version` and writes a history row with `evidence: { old: [A,B], new: [B,A] }`, while the next R2 still returns [A, B]."*
  - Violated rule: design §4 R3 *"in the order sent"*; R-RPT-009.
  - Remediation options: (a) delete and re-insert moved rows, or (b) amend the design to stored order.
- **Spec tension, raised to the owner at this gate:** design §4 had two clauses that cannot both hold without an order column: *"in the order sent"* and *"its `added_by`/`added_at` stay"*.
  - Owner answer (AskUserQuestion, 2026-12-15): **"Keep stored order"**.
  - Execute-time spec edits:
    - design.md §4 R3 `links` paragraph: kept rows keep stored order, new rows follow in sent order, and a pure reorder is a no-op.
    - tasks.md T-22a scope, the same wording.
- **Advisories** (not gating):
  - `[A, A]` inserts a duplicate (product question);
  - `replaceEvidence` docstring still says "detaching";
  - the `too_many_links` text changed (the client must not string-match it);
  - e2e does not exercise the replace semantics (integration does).
- **Next:** attempt 2, at effort high.

### T-22a — Evidence contract: whole links list, "at least one link" — PASS (2026-12-15)
- **Attempts:** 2. Attempt 1 FAIL (order); see the entry above.
- **Attempt 2 (sonnet, effort high):**
  - **Change:** `nextEvidence` = the kept stored rows in stored order, then the new rows in sent order. `evidenceChanged`, the history and `replaceEvidence` all read that list, so a pure reorder writes nothing. The docstring was fixed.
  - **Tests added:**
    - unit: [A,B]→[B,A] makes no write, no history and leaves `row_version` at 1;
    - unit: [C,A] over [A] reads back [A,C] and history `new` = [A,C];
    - integration: reorder no-op, and [C,B,A] reads back [A,B,C].
  - **Falsifier** (sent-order `nextEvidence`): red, 2 failed; spec line 1213 `expect(harnessed.store.history).toEqual([])` received a history row.
- **Files:** `save-report.dto.ts`, `report-write.service.ts`, `kpi-reporting.types.ts`, `report-swagger.dto.ts`, `report-write.service.spec.ts`, `report-write.dto.spec.ts`, `kpi-reporting.swagger.spec.ts`, `test/kpi-reporting-write.integration-spec.ts`, `test/kpi-reporting-http.e2e-spec.ts`.
- **Leader evidence re-run: VERIFIED**, run after every worker had finished:

  | Check | Result |
  | --- | --- |
  | `npm test -- --silent` | 561 suites / 7416 tests passed |
  | `npm run test:integration -- kpi-reporting` | 7 / 102 passed (scratch DB) |
  | `npm run test:e2e -- kpi-reporting` | 1 / 41 passed |
  | `npm run build` | OK |
  | `npx eslint` on the 9 changed files | clean |

- **Reviewer (opus): PASS** — conforms to design §4 R3 `links` as amended 2026-12-15 (owner: keep stored order) and to the T-22a scope.
- **ADVISORY** (not gating):
  - `report-rules.ts` `validateEvidence` doc still says "each NEW link"/"kept items plus new";
  - the comment above `missingForSubmit` still says "after the detach";
  - kept rows are re-validated (not reachable today);
  - the `replaceEvidence` docstring has a dangling "the";
  - `[A,A]` inserts a duplicate (product question);
  - the `too_many_links` text changed;
  - e2e does not exercise replace or order (unit and integration do).
- **Incident:** the client worker's `prettier --write` reached these server files; formatting only, covered by the re-run above. Four client files that got formatting-only churn were restored with `git restore` (they were not part of any task).
- **Requirements covered:** R-RPT-023 Details, R-RPT-024 AC.1, R-RPT-007, R-RPT-009.
- **Spawns:** Implementer 17 calls / 125k tokens, complete; Reviewer 8 calls / 76k, FAIL; Implementer 9 calls / 102k, complete; Reviewer 17 calls / 90k, PASS.
- **Running totals:** 2 more review rounds (38 total). The budget overrun is already owner-accepted for I1+I2. I3 is now links only and smaller than planned.

### T-23 — continuation (2026-12-15): whole list, "at least one link", evidence note — Reviewer PASS, owner visual approval owed
- **Implementer** (sonnet, effort medium):
  - `evidenceFields` sends the whole `links` list only when it differs from the stored list. An untouched save omits it, which design §4 reads as unchanged; `[]` removes all.
  - `keepEvidenceIds` removed from the client; text is now *at least one link*.
  - The note (`data-testid="evidence-note"`, icon `aria-hidden`) shows only in the editable view.
  - `e2e/reporting-fake.ts` uses replace semantics.
- **Falsifiers seen red:**
  - old text: Expected "...at least one link." / Received "...at least one evidence link.";
  - `rel="noopener"`: Expected "noopener noreferrer" / Received "noopener".
- **Leader evidence re-run: VERIFIED**, after every worker had finished:
  - jest institutional-indicators + shared/services: 135 suites / 2358 tests passed;
  - `npm run lint -- --quiet`: all files pass;
  - `npx tsc -p tsconfig.spec.json --noEmit`, unfiltered: exit 2, 940 `error TS`, **0** in `report-kpis` / `kpi-reporting` / `e2e/`. This matches the known pre-existing backlog (root guide K-004: about 945).
  - Playwright us03 + us05-shared-with-me + a11y-shared: 20 passed (4.9m). The axe scans include the new note.
- **Reviewer (opus): PASS** — conforms to design §4 R3/R4 as amended 2026-12-15, R-RPT-023/024/007, and the note text verbatim.
- **ADVISORY** (not gating):
  - `onEvidence` clears every row's errors on any edit (cosmetic);
  - the note is hidden in the locked view. Leader reading: the note guides whoever adds links, so editable-only is kept.
- **Incident:** the worker's prettier run churned four out-of-scope client files (`reporting-year-strip.component.scss`, `report-home.util.ts`, `report-kpis.component.{html,spec.ts}`). The Leader restored them to HEAD.
- **Spawns:** Implementer 17 calls / 125k tokens, complete; Reviewer 10 calls / 76k, PASS.
- **Open:** owner visual approval, then commit.
- **T-23 mockup alignment, 2026-12-15:**
  - The Leader compared the local screen with mockup `1797349256-bef7` (Evidence section, mockup lines ~892-902).
  - Owner approved ("si"):
    1. the heading is just "Evidence";
    2. the helper line is removed;
    3. each link is a compact row: link icon, URL input, label input on the same row, and a × remove button;
    4. the label stays optional, on the same row as option (a); the official scope message says "URL + optional label";
    5. the Add link button is dashed, uses the primary color and has a link icon.
  - Colours come from STAR tokens, not mockup hex. This is a UI-only change; the contract is unchanged.

### T-23 — Client: evidence links editor and display — PASS (2026-12-15)
- **Layout alignment** (Implementer sonnet, effort medium; 14 calls / 118k tokens, complete):
  - heading "Evidence"; helper line removed;
  - each link is a compact row: `pi-link` icon, URL, optional label (240px, wraps below 768px), × button;
  - a stored link renders as an anchor in the row;
  - Add link is dashed with `--ac-pfm-info-fg`;
  - focus is shown with `:focus-within` on the row and `:focus-visible` on the ×.
  - Files: `evidence-editor.component.{html,scss,spec.ts}`, `kpi-report-page.component.spec.ts`.
- **Leader evidence re-run: VERIFIED**
  - jest institutional-indicators: 10 suites / 168 tests passed;
  - `npm run lint -- --quiet`: all files pass;
  - Playwright us03 + us05-shared-with-me + a11y-shared: 20 passed (4.7m).
  - The earlier continuation re-run also holds: jest institutional-indicators + shared/services 135 / 2358; tsc 0 errors in touched paths.
- **Reviewer (opus): PASS** (10 + 6 calls across both reviews). Conforms to the six owner decisions, R-RPT-023 client half, design §9 (`rel` on all three anchors) and the a11y checks.
- **ADVISORY** (not gating):
  - the row link icon uses `--ac-primary-blue-400`, nearly invisible in dark theme;
  - WCAG 1.4.11: the row border `--ac-grey-200` is probably below 3:1 — matches the mockup, owner prefers visual consistency;
  - an SCSS comment lists token hex;
  - the editable `h3` has `.label` but the locked `h3` does not;
  - the earlier-reviewed version was never committed, so the final diff is reviewed whole.
- **Owner visual approval:** "super" (2026-12-15), after the Leader demonstrated it in Chrome on localhost:4200. That demo typed an unsaved example link, added a row and removed it with ×; nothing was saved to the Dev DB.
- **Requirements covered:** R-RPT-023 client half and AC.1, R-RPT-015, R-RPT-014.

### T-24 — I3 Playwright, HITL, docs, opening rule — code and docs PASS; owner HITL on Dev owed (2026-12-15)
- **Implementer** (sonnet, effort medium; 10 calls, 101k tokens, ended complete):
  - New `e2e/us03-evidence-links.spec.ts`. It runs on `ReportingFake`, with writeGuard intact, and covers: add a link; add and remove a second; save; the stored anchor `href`/`target`/`rel`; remove the stored link → `links: []`; submit without a link → "at least one link"; submit with one link → locked, with the locked anchor checked.
  - `e2e/README.md`: hand-over subsection "I3 — evidence links (T-24, US-03)". It covers:
    - D-14 opening rule: the switch stays off in Prod until I3 is deployed there;
    - the owner's D-14 tension decision: a pre-I3 Submitted report edited by ODS must add a link in the same edit, or the server returns 400;
    - links-only, one list, stored order, a pure reorder is a no-op;
    - file upload is parked (T-21);
    - `docs/infrastructure.md` unchanged.
  - `[advisory-grade, owner-approved]` The row link icon token is now `--ac-pfm-info-fg`, so it is visible in the dark theme. The hex values were dropped from the SCSS comment.
- **Falsifier, observed red:** with the expected `href` set to URL_B, `Expected: "https://example.org/evidence-b" Received: "https://example.org/evidence-a"` at line 38. Restored afterwards.
- **Leader evidence re-run: VERIFIED.**
  - jest institutional-indicators: 10 suites / 168 tests passed.
  - Lint: all files pass.
  - Playwright us07 + us03-submit + a11y-shared: 12 passed (2.9m).
  - After the rename below, `e2e/us03-evidence-links.spec.ts` alone: 4 passed.
- **Reviewer** (opus, 12 calls): **PASS**.
- **ADVISORY**
  - Applied by the Leader: the file was named US-07, but US-07 is the STAR story (requirements.md:742). It was renamed to `us03-evidence-links.spec.ts`, and its describe label and the README now say US-03. Mechanical rename; the re-run above covers it.
  - Recorded only:
    - the submit-without step does not assert whether a request was sent;
    - the reorder no-op is covered by the server Jest from T-22a, not by Playwright;
    - prettier reformatted existing README lines (cosmetic).
- **Open:**
  - The owner's HITL on Dev, after push and merge. It includes a dark-theme glance at the icon.
  - The I3 budget check: about 27.5k LOC total, against 28k owner-accepted for I1 + I2 and about 24k planned for the whole spec; 41 review rounds, against about 39 planned. These figures are to be confirmed at close.

### Q-13 asked to Manuel Almanzar (2026-12-15)
The owner approved the text, and the DM was sent on Slack: https://cgiar-ibd.slack.com/archives/D03E48A70FN/p1797363163632319

It asks three things:
- whether the STAR KPIs (T-25/T-26) are in this delivery;
- if they are, which KPIs, the final formulas and which result statuses count. The message names the mismatch: the mockup has 4 STAR KPIs (107/119/128/131), the source spec names 119 and 128, and per C-11 only KPI-119 matches the seed;
- whether file upload (T-21) stays parked.

T-25/T-26 remain blocked until he answers.

### T-24 — PASS, I3 closed (2026-12-15)
- **Leader check on Dev:** the deploy is live on https://allianceindicatorstest.ciat.cgiar.org (KPI-039, ADG Research). Seen on the page:
  - "Evidence" heading and the ⓘ note;
  - compact link row (🔗, URL, optional label, ×);
  - dashed *Add link* button;
  - no *Upload file* button.
  - One empty row was added for the check, then the page was reloaded; nothing was saved.
  - Dark theme: forcing `data-theme='dark'` turns the icon to `rgb(157, 194, 242)` (`--ac-pfm-info-fg` dark). The app exposes no dark toggle and the page surfaces stay light, so a dark visual check is not possible on Dev.
- **Owner HITL** (chat, 2026-12-15): *"ya probé todo en dev y está bien, cierra T-24"*. This covers add/save/reload, invalid URL, remove and order, and submit without links.
- **Budget check for I3:**
  - I3 code since T-22 (`10679f8db~1..HEAD`, server + client): +2,109 / −38 lines across 36 files.
  - Running total ≈ 28,500 LOC, against ≈ 24,000 planned for the whole spec and 28,000 owner-accepted for I1 + I2. Most of the overrun is tests.
  - Review rounds: 41, against ≈ 39 planned.
  - Remaining: I4 (T-25/T-26) is blocked on Q-13 and T-21 is parked, so no further build is planned until Manuel answers.
  - Reported to the owner at this gate.
- **Status:**
  - done: 26 of 29 tasks;
  - T-21 parked (Héctor);
  - T-25 and T-26 blocked on Q-13 (asked of Manuel 2026-12-15).

### Navigation moved to the top navbar (2026-12-16, owner)
- **Finding (owner):** the mockup puts *Institutional Indicators* in the top navbar (`Home · Projects · Results Center · Results Dashboard · Institutional Indicators`), but T-13 built a sidebar group.
- **Cause:** at specify time I read D-8's "new top-level item" as a top-level **sidebar** group (R-RPT-019, design §2.2). No Reviewer and no visual review compared the global navigation with the mockup header; the visual checks were per screen. Same family as the child-4 kaizen lesson 1 (layout fidelity).
- **Owner decision** (chat): *"sí, muévelo al navbar y quítalo del sidebar"*.
- **Execute-time spec edit:** R-RPT-019 details + AC.1 and design §2.2 amended (navbar option, prefix-active, sidebar group removed). No requirement meaning changes beyond the placement the owner set; recorded here and carried to the Reviewer as a named conformance check.
- **Work item:** a correction to T-13's surface, run as **T-13a** through the triad (client only).

### T-13a delivered + mockup alignment of the report home header (2026-12-17, owner)
- **Navbar move (T-13a):** *Institutional Indicators* is a navbar option (`/institutional-indicators/report-kpis`, prefix-active on KPI pages); the sidebar group is removed. `matchOptionsFor` accepts `string | undefined` (NG5 under `strictTemplates`, seen by the owner on `ng serve`).
- **Tab bar (owner, from the mockup):** new `institutional-indicators-shell` with the mockup sub-navigation. Only *Report KPIs* today; a new tab is one entry in `tabs` plus a child route. Both KPI routes are now children of the shell; URLs unchanged.
- **Section header hidden on these pages:** opt-in route flag `data.hideSectionHeader` read by `platform.component` (only this route sets it). Also read on init — the first `NavigationEnd` of a reload/deep link fires before the subscription, which the owner caught on Dev-local after the first version passed its tests.
- **Year strip (owner, from the mockup):** navy selected pill with green *Open* tag, next year tagged *Opens Jan 1, <year>* (was *Not open yet*; R-RPT-003 amended), note *Closed years are read-only.*, label in Space Grotesk navy.
- **Evidence:** full client suite run: only `app.routes.spec.ts` (updated for the nested routes, 30/30) and `ods-field.spec` (0 failed tests, passes alone — known runner flake) were red. Platform hide tests (route change + direct load) observed RED with the condition / init sync removed, GREEN restored (K-004). Spec type-check: no errors in the touched files.
- **Owner HITL** (chat, local): *"ya está haz commit"*. No separate Reviewer round was run for this cut.
