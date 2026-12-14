# Tasks — Institutional Performance / KPI reporting year

- **Module:** institutional-kpis (server) + KPI setup page (client)
- **Spec id:** changes/kpi-reporting-year
- **Status:** done 2026-12-03 — all 5 tasks PASS (see execution.md); approved 2026-12-03 (Phase 3 gate, David)
- **Owner:** David (implementation via `akili-implementer`, review via `akili-reviewer`)
- **Linked requirements:** [`./requirements.md`](requirements.md) (R-KRY-001…006, NFR-KRY-001…003)
- **Linked design:** [`./design.md`](design.md), Judgment Day **APPROVED** ([`judgment.md`](judgment.md))
- **Baseline commit for every observed red below:** `23761aaf6` (branch `institutional-kpis`)
- **Last updated:** 2026-12-03

> **Answer first.** 5 tasks in 2 phases: server (T-01…T-03), then client (T-04, T-05). Estimate ~550 LOC including tests (design §10). **One PR** on `institutional-kpis`: it amends child 4, which is not merged to `main` yet. Review order: T-03 (the lock) first, then T-05 (the read-only editor). Tripwire: after T-03, if server actuals exceed ~250 LOC by more than 50 %, stop and report.

**Shared rules for every task**
- **Test DB rule:** integration suites use only the local `ARI_TEST_MYSQL_*` database and clean up the rows they create. Never run `migration:test:bootstrap` or `baseline:test:load`. **Never apply a migration to the shared Dev DB.** The owner does that; the Jenkins dev deploy runs `migration:execute`.
- **Lint as a gate:** server `npx eslint <path>` (never `npm run lint`, K-001); client `npm run lint -- --quiet`.
- **Server test configs:** `npm test` reaches `src/` only. Integration suites run with `npm run test:integration` (KZ-017: name the config you ran).
- **Concurrency:** one full-suite run at a time. The Leader re-runs the full suites after each worker reports. Never two tasks in the same package at once.
- **Client `tsc -p tsconfig.spec.json`:** gate on the normalized error set of the touched files, never on the total.
- **Absent field values** are written `n/a` or `none`. A greenfield red reads `predicted — greenfield artifact (observed in T-NN)`, and that task quotes the observed red in `execution.md`.
- **Updating, not deleting:** a test that pins old behaviour (for example `defaultYear` = calendar year) is updated to the new rule in the task that changes the behaviour (D-KRY-7).

---

## 1. Dependency graph

```mermaid
graph TD
  T01[T-01 Config key + seed + resolver + phase util] --> T02[T-02 Context: reportingYear, phase, default year]
  T02 --> T03[T-03 Write guard on the 5 write paths]
  T02 --> T04[T-04 Client contract, state, page strip, list read-only]
  T04 --> T05[T-05 Editor read-only + HITL]
  T03 --> T05
```

Parallel-safe: T-03 (server) with T-04 (client), editing only. T-05 waits for both, because its HITL needs the real 409.

---

## 2. Tasks

### Phase A — Server

### T-01 — Config key, seed migration, KPI resolver, phase util
- **Status:** [x] done (2026-12-03, PASS — see execution.md) · **Size:** M · **Depends:** none
- **Requirements:** R-KRY-001, all three scenarios. *Seeded value*, including "AND IT MUST NOT overwrite a value an admin already changed". *Change takes effect on the next request*, at the resolver level (no cache). *Unset RY*: missing, inactive, `abc`, `26`, `2026.5`, plus a warning naming the key and the raw value. Also R-KRY-002, the pure phase rule: *Phases relative to RY*, *RY outside the portfolio range* (2031 → all past, 2025 → all planning), and *Unset RY* (null phase, "MUST NOT guess"). NFR-KRY-002.
- **Design:** §2 (config, enum, resolver, util rows), §3, §4, §6.3, D-KRY-1, D-KRY-6, D-KRY-8; P-4, P-5, P-6
- **Scope:**
  - **First step:** `ls server/researchindicators/src/db/migrations | sort | tail -1`. Pick a timestamp above the newest (today `1795100000003`).
  - Migration `<ts>-seedKpiReportingYear.ts`: `INSERT IGNORE` into `app_config` with `(key, simple_value, description, category, subcategory)` = `('KPI.REPORTING_YEAR', '2026', <design §4 text>, 'ODS', 'KPI')`. `down` deletes that key. It mirrors `1791488432640-seedPrmsSyncReportingYear.ts`.
  - Migration spec `db/migration-specs/<ts>-seedKpiReportingYear.spec.ts`, following the PRMS seed spec.
  - `AppConfigKey.KPI_REPORTING_YEAR = 'KPI.REPORTING_YEAR'`.
  - `KpiReportingYearResolver`, a singleton in `institutional-kpis/`, using DataSource only. `resolve(): Promise<number | null>` reads the active row on every call. It trims the value, then requires `^\d{4}$` and a year in 2000–2100. Unset or invalid → `LoggerUtil._warn` with the key and raw value, then `null`. **A failed query throws** (no catch).
  - Register and export the resolver in `institutional-kpis.module.ts`.
  - `kpi-year-phase.util.ts`: `yearPhase(year, ry)` → `past | reporting | planning | null` (null when `ry` is null).
  - Backend: `nestjs-expert`. Test-first: `tdd`.
- **Tests:**
  - Resolver table: `'2026'` → 2026; `' 2027 '` → 2027; missing → null; inactive → null; `abc`, `26`, `2026.5`, `1999`, `2101` → null plus a warning.
  - A rejected query → the promise rejects.
  - Two consecutive calls with a changed row → the second returns the new value (no cache).
  - Phase util table: RY 2027 over years 2026…2030; RY 2031; RY 2025; RY null.
  - Migration spec: the query uses `INSERT IGNORE` and the key; `down` deletes only that key.
  - Module spec: providers and exports include the resolver.
- **Falsifier:**
  - (a) Return `2026` instead of `null` on invalid input (the PRMS behaviour, P-4) → the `abc`/`26` rows go red.
  - (b) Wrap the query in try/catch returning null → the rejected-query test goes red.
  - (c) Cache the first value → the changed-row test goes red.
  - (d) Use `<=` instead of `<` in `yearPhase` → the RY year reads `past` → red.
  - (e) A plain `INSERT` → the migration spec goes red.
- **Red run:** baseline observed: `grep -c "KPI_REPORTING_YEAR" server/researchindicators/src/domain/entities/app-config/enum/app-config-key.enum.ts` → `0` (`23761aaf6`). Resolver, util and migration: predicted — greenfield artifact (observed in T-01).
- **Disqualifier:** if a test builds its expected phase by calling `yearPhase` itself, it is tautological; expected phases are written literally. A resolver test against a mocked DataSource cannot show the no-cache property alone, so the T-02 integration test re-checks it against the real local DB.
- **Consumers:** `institutional-kpis.module.spec.ts` (providers/exports). `grep -rln "AppConfigKey\." server/researchindicators/src` is enum-only additive, so no consumer breaks. The implementer re-runs the grep and lists any spec that pins the enum's member list.
- **Review:** checklist. It mirrors an existing pattern; the one judgment call (fail-closed) is decided in D-KRY-8.
- **Done criteria:**
  - Specs green under `npm test`.
  - Migration revert/execute/execute on the **local scratch DB only**, with output quoted. The second execute leaves an edited value untouched: set it to `2030` by hand, re-run up, read it back as `2030`.
  - Falsifiers (a)–(e) executed and their reds quoted.
  - `npx eslint` on the touched files and `npm run build` green.
- **Skills:** `nestjs-expert`, `tdd`

### T-02 — Context read: `reportingYear`, per-year `phase`, default year
- **Status:** [x] done (2026-12-03, PASS — see execution.md) · **Size:** M · **Depends:** T-01
- **Requirements:**
  - R-KRY-002: *Phases relative to RY*, *RY outside the portfolio range*, *Unset RY* ("RY is null and no year carries a phase").
  - R-KRY-003: *Opens on RY* (server `defaultYear`); *RY out of range or unset* → today's rule.
  - R-KRY-001 *Change takes effect on the next request*, end to end against the local DB.
  - R-KRY-001 *Unset RY* for the read: "behaviour is exactly today's: calendar-year default, no phase".
  - NFR-KRY-001 (phase computed on the server only), NFR-KRY-002.
  - D-KRY-8 for the read: a resolver failure surfaces as `500`.
- **Design:** §2 (read service row), §5 (K0), §6.2, §8, D-KRY-2, D-KRY-7 (reversion: update tests, do not delete them); P-1, P-7
- **Scope:**
  - `KpiReadService.getContext` resolves RY once, maps `years[]` to `{ year, count, phase }`, and returns `reportingYear`. `defaultYear` = RY when `start ≤ RY ≤ end`, else the existing expression (`kpi-read.service.ts:211-214`). `currentYear` is kept.
  - `kpi-read.types.ts` and `dto/kpi-swagger.dto.ts` (`KpiContextDto`) get both fields.
  - Inject `KpiReportingYearResolver` into `KpiReadService`.
  - Update the positional constructor in `kpi-read.service.spec.ts:234`.
  - Amend child-4 `requirements.md` R-KPI-018 with a one-line pointer to R-KRY-003, and amend the child-4 proposal §8 drift note to say the banner returns as a *reporting year* banner.
  - Backend: `nestjs-expert`, `api-design-principles`.
- **Tests:**
  - Unit, Portfolio 2026–2030: RY 2027 → phases `[past, reporting, planning, planning, planning]`, `defaultYear` 2027.
  - RY 2031 → all `past`, `defaultYear` = today's rule. RY 2025 → all `planning`. RY null → all `null`, `reportingYear` null, `defaultYear` = today's rule. Resolver rejects → `getContext` rejects.
  - Update the existing pins at `kpi-read.service.spec.ts:580-600` to the new rule; do not delete them.
  - Integration (`institutional-kpis-read.integration-spec.ts`):
    - Update the whole-context `toEqual` at `:157-171`.
    - Set the `app_config` row to 2027, read, set it to 2028, read again; the second read shows 2027 `past`. Restore the row afterwards.
    - Delete or deactivate the row → today's default and null phases.
  - Swagger spec: the `Mutual<KpiContext, KpiContextDto>` check compiles.
- **Falsifier:**
  - (a) Keep the old `defaultYear` expression → the RY 2027 / calendar 2026 row expects 2027 and gets 2026 → red.
  - (b) Compute `phase` from `new Date().getUTCFullYear()` when RY is null → the null row goes red ("MUST NOT guess").
  - (c) Resolve RY once per process (memoize) → the integration row 2027 → 2028 goes red.
- **Red run:** baseline observed: `grep -c "reportingYear\|phase" server/researchindicators/src/domain/entities/institutional-kpis/kpi-read.types.ts` → `0`; `kpi-read.service.spec.ts:600` pins `expect(context.defaultYear).toBe(2026)` under calendar logic (`23761aaf6`). The behavioural red for (a) is observed in T-02 after the test is updated and before the service changes.
- **Disqualifier:** an integration test that does not restore the `app_config` row leaks state into other suites, so its green is not evidence. It must restore in `afterEach`/`afterAll` and show the restore. A unit test whose fixture portfolio contains only RY cannot tell `past` from `planning`; the fixture spans RY−1…RY+2.
- **Consumers:** `kpi-read.service.spec.ts`, `institutional-kpis.swagger.spec.ts`, `institutional-kpis.controller.spec.ts`, `institutional-kpis.module.spec.ts`, `test/institutional-kpis-read.integration-spec.ts`, `test/institutional-kpis-read-timing.integration-spec.ts`. This is the P-7 server list; the implementer re-runs `grep -rln "KpiContext\b\|defaultYear\|new KpiReadService(" server/researchindicators/{src,test}` and adds any new hit.
- **Review:** full. It changes a contract the client reads, and it reverts R-KPI-018.
- **Done criteria:**
  - `npm test` and `npm run test:integration` green on the consumer suites, both configs named.
  - Falsifiers (a)–(c) executed and quoted.
  - Child-4 doc amendments in the diff.
  - `npx eslint` and `npm run build` green.
- **Skills:** `nestjs-expert`, `api-design-principles`, `tdd`

### T-03 — Write guard on the five write paths
- **Status:** [x] done (2026-12-03, PASS — see execution.md) · **Size:** M · **Depends:** T-02 (same package, sequential)
- **Requirements:**
  - R-KRY-004, every row of the table: create → its year; update and delete → the stored year; deadline → its year; carry forward → target Y+1.
  - R-KRY-004 scenarios:
    - *Update in a past year*: 409 with the exact message, and "AND nothing is written: no row changed, no change-log row, version unchanged".
    - *Carry forward into RY from a past year* succeeds.
    - *Carry forward into a past year*: 409, and "the existing carry-forward checks … are not reached".
    - *Reporting and planning years stay writable*, including "BUT a System Admin gets no exception".
    - *Reads stay available on past years*: list, detail, History, export.
  - R-KRY-001 *Unset RY* for writes: "no year lock".
  - D-KRY-3: the guard runs before the version check. D-KRY-8: a resolver failure → 500, nothing written.
- **Design:** §5 (409 body), §6.1 (positions table, the deadline length-check order, `notFound` first), D-KRY-3, D-KRY-4, D-KRY-8; P-2, P-3
- **Scope:**
  - `kpi-errors.ts`: `yearReadOnly(year, ry)` → `conflict("<Y> is read-only: years before the reporting year (<RY>) cannot be changed.", { rule: 'year_read_only', year, reportingYear })`.
  - `KpiWriteService`: inject the resolver and add a private `assertYearWritable(year)` that resolves RY inside the call. Call it at the five positions of design §6.1:
    - create: after `:177`;
    - update and delete: after the `FOR UPDATE` row read, before the version check;
    - carry forward: on `fromYear + 1`, after `:446-455`;
    - deadline: after `:659`.
  - Update the positional constructor in `kpi-write.service.spec.ts:194`.
  - Swagger: each write's `@ApiResponse(409)` description mentions the read-only year.
  - Backend: `nestjs-expert`, `error-handling-patterns`.
- **Tests:**
  - Unit (`kpi-write.service.spec.ts`), per write path at RY = 2027: year 2026 → 409 with the exact body; 2027 → passes; 2028 → passes; RY null → passes.
  - Update and delete with a **stale version** in 2026 → `year_read_only`, not a version conflict (D-KRY-3).
  - Carry forward: from 2026 at RY 2027 → passes the guard; from 2026 at RY 2028 → 409 for 2027, and the IOB/empty-target checks are never called (spy).
  - Deadline: a too-long text in 2026 → 400 (the order is kept).
  - The resolver rejects → the write rejects and nothing is persisted.
  - The guard has no role branch: the System Admin user context gets 409 too.
  - Integration (`institutional-kpis-write.integration-spec.ts`, `institutional-kpis-delete-carry-forward.integration-spec.ts`), with the local `app_config` row set to 2027:
    - an update to a seeded 2026 KPI year → 409, and the row, its `row_version` and the change-log count are unchanged (read back);
    - delete, deadline and carry forward into 2027 from 2026 behave as specified;
    - GET list, detail, history and export for 2026 return 200.
  - Restore the row afterwards.
- **Falsifier:**
  - (a) Remove the guard call from each path in turn → that path's 2026 row goes red (5 reds quoted).
  - (b) Check the carry-forward **source** year instead of the target → the "from 2026 at RY 2027" row returns 409 → red.
  - (c) Place the update guard after the version check → the stale-version row reports a version conflict → red.
  - (d) Add `if (user.isSystemAdmin) return` → the System Admin row goes red.
  - (e) Catch the resolver error → the rejected-resolver row goes red.
- **Red run:** baseline observed: `grep -c "year_read_only\|yearReadOnly" server/researchindicators/src/domain/entities/institutional-kpis/kpi-errors.ts` → `0`; `grep -c "assertYearWritable" …/kpi-write.service.ts` → `0` (`23761aaf6`). Behavioural reds: predicted — greenfield artifact (observed in T-03).
- **Disqualifier:**
  - An integration "nothing written" assertion that only checks the HTTP status proves nothing. It must read back `row_version`, the edited field and the change-log count.
  - A carry-forward fixture where 2027 already has KPIs reaches the "target not empty" rule and returns its own 409, which looks like a pass. The fixture has IOBs and no KPIs in the target, and the test asserts `rule: 'year_read_only'`, not just the 409 status.
- **Consumers:** `kpi-write.service.spec.ts`, `institutional-kpis.controller.spec.ts`, `kpi-exception.filter.spec.ts`, `test/institutional-kpis-write.integration-spec.ts`, `test/institutional-kpis-delete-carry-forward.integration-spec.ts`, `test/institutional-kpis-usage.integration-spec.ts`. The implementer re-runs `grep -rln "new KpiWriteService(\|KpiWriteService" server/researchindicators/{src,test}`.
- **Review:** full. This is the lock, and a missed path is an unlocked write.
- **Done criteria:**
  - `npm test` and `npm run test:integration` green, configs named.
  - Falsifiers (a)–(e) executed, with each red quoted.
  - Tripwire LOC check reported to the Leader.
  - `npx eslint` and `npm run build` green.
- **Skills:** `nestjs-expert`, `error-handling-patterns`, `tdd`

### Phase B — Client

### T-04 — Client contract, state, phase strip, list read-only
- **Status:** [x] done (2026-12-03, PASS — see execution.md) · **Size:** M · **Depends:** T-02
- **Requirements:**
  - R-KRY-003 *Opens on RY*: the client uses the server's `defaultYear` and computes nothing.
  - R-KRY-005: the full table (four phase rows including "none"), *Reporting year* (chip, green banner, lock-open icon), and *Switching years* ("without a page reload").
  - R-KRY-006 *List in a past year*:
    - *Add KPI* hidden in the header and the empty state;
    - *Carry forward* hidden when its target is `past`;
    - "AND History and Export .xlsx work";
    - "AND the deadline field is read-only".
  - NFR-KRY-001 (the client never compares years), NFR-KRY-003 (tokens only; text, not colour alone; icon `aria-hidden`).
  - R-KRY-006 *RY moves while the editor is open*: the state half, `refreshContext()`.
- **Design:** §7.1 (signals and the `refreshContext()` table), §7.2 (strip, card condition, two carry-forward buttons), §8; P-7, P-10
- **Scope:**
  - `institutional-kpis.interface.ts`: `KpiContext.reportingYear: number | null` and `years[].phase: 'past' | 'reporting' | 'planning' | null`, both required. Update every fixture listed in Consumers.
  - `KpiSetupStateService`:
    - signals: `reportingYear`; `yearPhase` (computed from the selected year's row); `readOnly` (= `past`);
    - `refreshContext()` exactly as the design §7.1 table says: K0 only, never touching `loading`, `loadToken`, `rows`, `cards`, `deadline` or `deadlineDraft`, and silent on failure;
    - `saveDeadline` calls it on `409` with `rule === 'year_read_only'`.
  - `kpi-setup.component`:
    - the phase strip in the deadline card;
    - `readOnly()` hides `add-kpi-header` and `empty-add-kpi`;
    - the two carry-forward rules from the §7.2 table;
    - deadline `[readOnly]` adds `state.readOnly()`;
    - page `carryForward` calls `refreshContext()` on `year_read_only`.
  - SCSS: `var(--ac-*)` tokens only, no hex.
  - Frontend: `angular-developer`, `ui-ux-pro-max`.
- **Tests:**
  - State spec:
    - `yearPhase` and `readOnly` follow the selected year across a year switch.
    - Unset RY → `yearPhase` null.
    - `refreshContext()` updates `years` and `reportingYear` while leaving `rows`, `deadlineDraft` and `loading` untouched (assert each).
    - `saveDeadline` with a 409 `year_read_only` → `refreshContext` called and the draft kept.
  - Page spec:
    - Per phase: chip text, banner text, the past note with RY, and no strip when the phase is null.
    - In `past`: no `add-kpi-header`, no `empty-add-kpi`, no `empty-carry-forward`; the deadline input has `readonly`; History and Export are present and enabled.
    - Header carry-forward hidden when the `nextYear()` row's phase is `past`, and shown when it is `planning`.
    - Phase `planning` with a year below RY in the fixture: the page shows *Planning*. This proves the client renders what it receives and does not compare years.
- **Falsifier:**
  - (a) Compute `readOnly` as `year() < reportingYear()` → the inverted-fixture row (phase `planning` with year < RY) goes red.
  - (b) Implement `refreshContext()` by calling `loadPortfolio` → the "rows untouched" and "draft kept" assertions go red.
  - (c) Hide only the header carry-forward → the `empty-carry-forward` row in `past` goes red.
  - (d) Make `phase` optional in the interface → no compile red. That is why the fields are required, and `npm run build` is the compile gate.
  - Wrong-shape falsifier: assign `phase: 'closed'` in a fixture → `tsc -p tsconfig.spec.json` red.
- **Red run:** baseline observed: `grep -c "reportingYear" client/research-indicators/src/app/shared/interfaces/institutional-kpis.interface.ts` → `0`; `grep -c "readOnly\|yearPhase\|refreshContext" …/kpi-setup-state.service.ts` → `0` (`23761aaf6`). Behavioural reds: predicted — greenfield artifact (observed in T-04).
- **Disqualifier:** jsdom cannot judge the chip and banner look, placement or contrast. These tests prove text, presence and state only. The look is an explicit gap, closed by the human visual check at the T-05 HITL (requirements §7). A fixture with a single year cannot exercise a year switch, so the state fixture holds at least three years with three different phases.
- **Consumers:** `kpi-setup-state.service.spec.ts`, `kpi-setup.component.spec.ts`, `kpi-setup-list.component.spec.ts` (fixtures at `:28,33,36,605`), `api.service.ts`, plus any `testing/*.mock.ts` that builds a `KpiContext`. The implementer runs `grep -rln "KpiContext\|GET_InstitutionalKpiContext" client/research-indicators/src` and lists every hit.
- **Review:** full. Shared state plus the client contract.
- **Done criteria:**
  - `npm test -- --silent` green on the consumer specs.
  - `npm run build` green; it is the compile gate for the required fields.
  - `npm run lint -- --quiet` green.
  - The normalized `tsc -p tsconfig.spec.json` error set of the touched files is empty.
  - Falsifiers executed and quoted.
- **Skills:** `angular-developer`, `ui-ux-pro-max`, `tdd`

### T-05 — Editor read-only mode, then HITL
- **Status:** [x] done (2026-12-03, PASS + owner HITL approved — see execution.md) · **Size:** M · **Depends:** T-04, T-03
- **Requirements:**
  - R-KRY-006 *Editor in a past year*: "every field is read-only, Save KPI and Delete are not shown, and the leave button reads Close", and "AND IT MUST NOT show the unsaved-changes prompt on close".
  - R-KRY-006 *RY moves while the editor is open*: the server 409 shows in the existing alert, the editor stays open, and the user's input stays on screen.
  - R-KRY-005 chip and banner "in both list and editor views": the strip is visible above the editor, and the HITL confirms it.
  - The requirements §7 visual-check row (chip and banner vs the mock).
- **Design:** §7.3 (the three-layer table, fieldset boundary and CSS reset, the autocomplete and browse checks, red-first step, `leave()`/`save()` rules, mid-edit flip), D-KRY-5; P-8, P-9, P-11, P-12
- **Scope:**
  - **First step, red first:** write the editor spec that mounts the **real** editor with `readOnly() = true`.
    - It clicks each of the 6 selects (editor `html:60,85,137,179,217`, `kpi-target-section.component.html:50`), both autocompletes and Browse.
    - It asserts that no overlay or dialog opens and no form value changes.
    - Run it against an interim version that only binds `[disabled]` on the selects, and quote the red (P-11). Then implement.
  - `kpi-editor.component.ts`:
    - an `effect` on `state.readOnly()`: `form.disable()`, and `form.enable()` only on a true → false change;
    - `leave()` calls `state.closeEditor()` directly when read-only;
    - `save()` returns early when read-only;
    - save and delete failures with a 409 `year_read_only` call `state.refreshContext()` (calls at `:608,614,700`).
  - `kpi-editor.component.html`:
    - `<fieldset [disabled]="state.readOnly()">` around the `<section>` blocks only (`51-403`), with the top bar and footer outside;
    - `[disabled]` OR-ed onto the ngModel select at `:179`;
    - `readOnly` input passed to the target section;
    - Save and Delete `@if (!state.readOnly())`;
    - the Cancel label becomes *Close*.
  - `kpi-editor.component.scss`: fieldset reset (`border: 0; padding: 0; margin: 0; min-inline-size: 0`).
  - `kpi-target-section`: `readOnly = input(false)`, OR-ed into its select's `[disabled]`.
  - Frontend: `angular-developer`, `ui-ux-pro-max`.
- **Tests:**
  - The red-first spec above.
  - Read-only: the back, History and Close buttons are enabled and work; Save and Delete are absent.
  - Closing after typing nothing shows no prompt, and closing after a mid-edit flip shows no prompt either.
  - Enter in a field does not call the save API.
  - Not read-only (phase `reporting`): every control is enabled and Save is present. This proves the effect does not disable a normal editor.
  - A 409 `year_read_only` on save → the alert shows the server message, the editor stays open, the typed values are still in the form, and `refreshContext` is called.
- **Falsifier:**
  - (a) Bind only `[disabled]` on the formControlName selects (the pre-judgment design) → the red-first spec goes red on 4 selects. This is the quoted red.
  - (b) Wrap the whole `<form>` in the fieldset → the Close/History-enabled row goes red.
  - (c) Make `leave()` return early → the Close row goes red (the editor stays open).
  - (d) Call `form.enable()` on every effect run → the "mid-edit flip" row re-enables the form → red.
  - (e) Drop the `readOnly` input from the target section → its select opens → red.
- **Red run:** baseline observed: `grep -c "readOnly\|fieldset\|\.disable()" …/kpi-editor.component.ts …/kpi-editor.component.html` → `0` and `0` (`23761aaf6`). Behavioural red (a): predicted — greenfield artifact (observed in T-05, first step). The red must be on the "overlay not opened" assertion, not on setup.
- **Disqualifier:**
  - A spec that renders a hand-written `p-select` inside a fieldset, rather than the real editor, is a plumbing test. It cannot see P-11, so it is not evidence.
  - jsdom click on a PrimeNG select: if the spec cannot open a select **in the enabled case** either, the "nothing opens" assertion is inert. The spec first proves that a click opens the overlay with `readOnly() = false`.
  - Layout of the fieldset reset is not measurable in jsdom. It goes to the HITL.
- **Consumers:** `kpi-editor.component.spec.ts`; the `kpi-target-section` component has no spec, so the editor spec owns its assertion. Staff picker, segmented and unit picker are **not** modified (D-KRY-5); the implementer confirms with `git diff --stat` that no shared component changed.
- **Review:** full. This is the read-only promise and a judged-severe mechanism (J-1).
- **Done criteria:**
  - Red (a) quoted in `execution.md`; specs green with `npm test -- --silent`.
  - `npm run build` and `npm run lint -- --quiet` green.
  - Falsifiers (b)–(e) executed.
  - **HITL (owner, native run):** with the local server pointed at a DB where `KPI.REPORTING_YEAR` = 2026, the owner checks:
    1. 2026 shows *Reporting year* plus the green banner, and the screenshot matches the mock card.
    2. 2027 shows *Planning*.
    3. With the value set to 2027 on the **local scratch DB** (never the shared Dev DB), 2026 shows *Read-only* plus the note; there is no Add KPI; the editor opens read-only and Close works; History and Export work.
    4. A save attempted on an editor opened before the change shows the 409 alert.

    No commit before the owner approves the visual check.
- **Skills:** `angular-developer`, `ui-ux-pro-max`, `tdd`

---

## 3. Coverage (scenario and clause level)

| Requirement · scenario / clause | Owner |
| --- | --- |
| R-KRY-001 *Seeded value* + "MUST NOT overwrite an admin change" | T-01 (migration spec + scratch-DB re-run) |
| R-KRY-001 *Change takes effect on next request* + "MUST NOT require a restart or cache" | T-01 (resolver), T-02 (integration against the DB) |
| R-KRY-001 *Unset RY*, read side + warning | T-01 (warning, null), T-02 (today's default, no phase) |
| R-KRY-001 *Unset RY*, "no year lock" | T-03 (RY null → passes) |
| R-KRY-001 *Unset RY*, "no phase chips or banners" | T-04 (no strip when the phase is null) |
| R-KRY-002 *Phases relative to RY* | T-01 (util), T-02 (context) |
| R-KRY-002 *RY outside range* (2031, 2025) | T-01, T-02 |
| R-KRY-002 *Unset RY* + "MUST NOT guess" | T-01, T-02 falsifier (b) |
| R-KRY-003 *Opens on RY* | T-02 (server), T-04 (client uses `defaultYear`) |
| R-KRY-003 *RY out of range or unset* | T-02 |
| R-KRY-004 table, 5 rows | T-03 |
| R-KRY-004 *Update in a past year* + "nothing is written" | T-03 (integration read-back) |
| R-KRY-004 *Carry forward into RY from past* | T-03 |
| R-KRY-004 *Carry forward into past* + "existing checks not reached" | T-03 (spy) |
| R-KRY-004 *Reporting/planning stay writable* + "BUT no System Admin exception" | T-03 falsifier (d) |
| R-KRY-004 *Reads stay available* | T-03 (integration GETs), T-04 (History and Export enabled) |
| R-KRY-005 table (4 rows) + *Reporting year* + lock-open icon | T-04 |
| R-KRY-005 *Switching years* "without reload" | T-04 |
| R-KRY-005 "list and editor views", look vs mock | T-05 HITL |
| R-KRY-006 *List in a past year* (Add KPI ×2, carry forward, History/Export, deadline) | T-04 |
| R-KRY-006 *Editor in a past year* + "MUST NOT show the unsaved prompt" | T-05 |
| R-KRY-006 *RY moves while editor open* | T-04 (`refreshContext`), T-05 (alert, input kept), T-03 (server 409) |
| NFR-KRY-001 | T-02 (server computes), T-04 falsifier (a) |
| NFR-KRY-002 | T-01, T-02 |
| NFR-KRY-003 | T-04 (tokens, text, `aria-hidden`), T-05 HITL (look) |
| D-KRY-8 (fail-closed) | T-01 (resolver throws), T-02 (read), T-03 (write) |

Every Premise Ledger row is verified (design §11). The `consumer` rows P-5 and P-7 appear in the Consumers fields of T-01 and of T-02/T-04.
