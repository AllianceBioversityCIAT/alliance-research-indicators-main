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
