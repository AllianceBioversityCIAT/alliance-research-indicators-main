# Tasks — Institutional Performance / KPI reporting (Report KPIs)

- **Module:** institutional-performance — server `domain/entities/kpi-reporting/` (new) + `institutional-kpis` (child 4) + `organizational-structure` read methods + Control Lists seed; client *Institutional Indicators › Report KPIs* + KPI setup changes + Playwright
- **Spec id:** 2026-12-kpi-reporting
- **Status:** in-progress (T-01…T-10 incl. T-06a, T-12…T-15 done; T-17 started before T-16 by owner decision 2026-12-14; T-06a added 2026-12-11 by owner decision on T-06 ADVISORY 1–2) — approved 2026-12-10 (Phase 3 gate, David Casañas)
- **Owner:** Manuel Almánzar (product owner) · ODS (business owner) · Hector F. Tobón (family requester)
- **Linked requirements:** [`./requirements.md`](requirements.md) (rev 3)
- **Linked design:** [`./design.md`](design.md) (approved 2026-12-10 with §17 adjustments; judgment-day **APPROVED** — [`judgment.md`](judgment.md))
- **Baseline commit for every observed red below:** `94aedd940`
- **Last updated:** 2026-12-10

> **Answer first.** 26 tasks in four increments, built and shipped in order: **I1** core reporting (T-01…T-16), **I2** shared contributions (T-17…T-20), **I3** evidence links (T-22…T-24; T-21 file storage **parked** 2026-12-15), **I4** STAR KPIs (T-25, T-26 — **blocked on Q-13**). Each increment ends with a Playwright + HITL task and is its own PR set. Budget tripwires: after **T-06** and at **T-16, T-20, T-24** (design §14).

**Shared rules for every task**
- **Never apply a migration to the shared Dev DB** — the owner does (memory: never apply migrations to a shared DB). Migrations run up/down only on the local `ARI_TEST_MYSQL_*` scratch database; never run `migration:test:bootstrap` or `baseline:test:load`.
- **Lint as a gate:** server `npx eslint <path>` (never `npm run lint`, K-001); client `npm run lint -- --quiet`.
- **Name the config you ran (KZ-017):** `npm test` reaches `src/` only; integration suites need `npm run test:integration`; e2e needs `npm run test:e2e`.
- **Concurrency:** one full-suite run at a time; the Leader re-runs the full suites after each worker reports (root `CLAUDE.md` §4.3).
- **Client `tsc -p tsconfig.spec.json`:** gate on the normalized error set of the touched files, never on the total (K-004).
- **Rules read metadata, never labels or codes** (child 4 R-KPI-008): every calculation and validation test runs once with a renamed label and a changed code (K-005).
- **Assertions on rows and SQL results, not call sequences** (KZ-017, DC-3) for every query this spec adds.
- **Config is read uncached** (K-016): the switch and the reporting year are read on every request.
- **Absent field values** are written `n/a` or `none`; a greenfield red reads `predicted — greenfield artifact (observed in T-NN)` and that task quotes the observed red in `execution.md`.
- **Runs natively, not Docker** (owner, memory): HITL steps use the native client and server.
- **No commit of UI before the owner sees it working** (memory): client tasks T-12…T-15, T-19, T-23 stop for visual approval before their commit.

---

## 1. Dependency graph

```mermaid
graph TD
  subgraph I1["I1 — Core reporting"]
    T01[T-01 KPI-year status + change-log actions] --> T07
    T02[T-02 Reports + history tables, module shell] --> T06
    T03[T-03 Attribute seed + switch seed + resolver] --> T04
    T04[T-04 Calculator + report rules, pure] --> T06
    T05[T-05 Access: unitsManagedBy + access service] --> T06
    T06[T-06 Write pipeline R3/R4/R5 + history] --> T06a[T-06a Pipeline fixes: no report lock, admin-edit completeness]
    T06a --> T08
    T06a --> T09
    T01 --> T02
    T07[T-07 Child 4: publish, back to draft, K5 rules, unit-removal port, reads] --> T08
    T08[T-08 Report-count + lookup providers] --> T10
    T06 --> T09[T-09 Read service R0/R1/R2/R6]
    T04 --> T09
    T09 --> T10[T-10 Controller, Swagger, guards, e2e]
    T11[T-11 Playwright setup + sign-in] --> T16
    T07 --> T12[T-12 KPI setup client: status, publish]
    T10 --> T13[T-13 Client shell: routes, sidebar, API, chips]
    T13 --> T14[T-14 S1 home]
    T13 --> T15[T-15 S2 KPI page + report form]
    T12 --> T16[T-16 I1 Playwright flows + Dev checks + HITL]
    T14 --> T16
    T15 --> T16
  end
  subgraph I2["I2 — Shared contributions"]
    T16 --> T17[T-17 Entries: schema, rules, save, counts]
    T17 --> T18[T-18 descendants, Shared with, warnings]
    T18 --> T19[T-19 Client: entries editor, Shared with, warnings]
    T19 --> T20[T-20 I2 Playwright + HITL]
  end
  subgraph I3["I3 — Evidence"]
    T21[T-21 SharePoint storage — PARKED 2026-12-15]
    T20 --> T22[T-22 Evidence links: schema, R3/R4 links, submit rule]
    T22 --> T23[T-23 Client: evidence links editor + display]
    T23 --> T24[T-24 I3 Playwright + HITL + docs]
  end
  subgraph I4["I4 — STAR KPIs (blocked on Q-13)"]
    T24 --> T25[T-25 STAR source: schema, K5, registry, KPI setup field]
    T25 --> T26[T-26 STAR value, R9, submit rule, client]
  end
```

Parallel-safe pairs (one server + one client, editing only): T-11 with any of T-01…T-10; T-12 with T-08…T-10; T-13…T-15 with nothing server-side once T-10 is done. **Never two tasks in the same package at once.** T-21 is parked (2026-12-15, Héctor: file upload not developed yet); I3 runs T-22 → T-24 with links only.

---

## 2. Tasks

### Increment 1 — Core reporting

### T-01 — KPI-year status column and change-log actions (child 4 schema)
- **Status:** done (2026-12-10, Reviewer PASS — `execution.md`) · **Size:** S · **Depends:** none
- **Requirements:** R-RPT-001 Details (every KPI-year has Draft/Published; new KPI-years Draft; the 72 seeded become Draft through the migration), R-RPT-001 AC.1 third clause (seeded Draft after the migration), AC.4 first clause (carried-forward KPI-years Draft — column default); DC-7
- **Design:** §3.1 (`status`), §3.5 (`1797000000000 addKpiYearStatus`, `1797000000001 extendKpiChangeLogActions`), §5.3 (carry forward takes the default); P-8, P-23; §17 JD-N5
- **Scope:**
  - **First step (P-8 settling check):** `git fetch` and, for `origin/dev`, `origin/staging`, `origin/main`: `git ls-tree --name-only <b> server/researchindicators/src/db/migrations/ | grep '\.ts$' | sort | tail -1`; renumber `17970…` if anything newer exists, and update design §3.5 in the same commit.
  - Migration `1797000000000-addKpiYearStatus.ts`: `status enum('DRAFT','PUBLISHED') NOT NULL DEFAULT 'DRAFT'`, index `(portfolio_id, year, status)`; `down` drops both.
  - Migration `1797000000001-extendKpiChangeLogActions.ts`: the `action` enum gains `'publish','unpublish'`; `down` refuses (throws, naming the count) when rows with either value exist.
  - `InstitutionalKpiYear.status` column + `KpiYearStatus` enum; `KpiChangeAction` gains `'publish' | 'unpublish'`.
  - Client history labels for the two actions (`kpi-history.util.ts`, `institutional-kpis.interface.ts`): *Published*, *Back to draft*.
- **Tests:** entity-metadata spec (column, enum, default, index); migration spec in `src/db/migration-specs/` (up/down SQL, refusal of `down` with rows); local DB: count of `status='DRAFT'` equals the total of KPI-years after `up`.
- **Falsifier:** default `'PUBLISHED'` in the migration → the local count `SELECT COUNT(*) … WHERE status='DRAFT'` ≠ total → red; drop `'publish'` from the enum → inserting a change-log row with action `publish` on the local DB fails `ER_TRUNCATED` / `Data truncated` → red.
- **Red run:** observed at baseline — `grep -c "'status'\|status:" …/institutional-kpis/entities/institutional-kpi-year.entity.ts` → `0`; `grep -c publish …/institutional-kpis/institutional-kpis.types.ts` → `0` (`94aedd940`). Behavioral red predicted — greenfield artifact (observed in T-01).
- **Disqualifier:** a local DB with zero KPI-years makes "all Draft" vacuous — the count is run on a scratch DB holding the child 4 seed (72 rows); report the total next to the Draft count.
- **Consumers:** `institutional-kpi.entities.spec.ts`, `kpi-write.service.spec.ts`, `kpi-read.service.ts`, `kpi-read.types.ts`, `institutional-kpi-change-log.entity.ts`, `test/institutional-kpis-delete-carry-forward.integration-spec.ts`, `test/institutional-kpis-write.integration-spec.ts`; client `kpi-history.util.ts(.spec)`, `kpi-history-dialog.component.spec.ts`, `institutional-kpis.interface.ts` — all green after the change.
- **Review:** checklist — mechanical schema from an approved design.
- **Done criteria:** both migrations up/down on the local DB, quoted; `migration:generate` reports no schema diff for the entity (quoted, file discarded); Draft count = total quoted; consumers green (`npm test` + `npm run test:integration`; client `npm test`); `npm run build` green.
- **Skills:** `nestjs-expert`

### T-02 — Reports and history tables, entities, module shell, route registration
- **Status:** done (2026-12-10, Reviewer PASS — `execution.md`) · **Size:** M · **Depends:** T-01 (migration order)
- **Requirements:** R-RPT-005 Details (one report per KPI-year and unit; *Not started* = no row; version), R-RPT-005 AC.1 storage half (at most one report — unique key), R-RPT-009 Details (entry fields: report, action, person carnet + name, capacity, time, changes; append-only), NFR-RPT-003 (unique key; FK RESTRICT)
- **Design:** §2.1 (module layout), §3.2 (`institutional_kpi_reports`, `institutional_kpi_report_history` incl. `carnet`, `recorded_at`), §3.5 (`1797000000002 createKpiReports`), §11 (backout: `down` fails when reports exist); P-22; §17 A-9, B-5
- **Scope:**
  - Migration `1797000000002-createKpiReports.ts` (up/down); `down` throws naming the report count when any report exists.
  - Entities `kpi-report.entity.ts`, `kpi-report-history.entity.ts` (extend `AuditableEntity`), user FKs `bigint`.
  - `KpiReportingModule` shell (imports `InstitutionalKpisModule`, `OrganizationalStructureModule`, `ControlListsModule`), registered in `main.routes.ts` (`path: 'kpi-reporting'`) **and** in the entities module that imports modules (KZ-017).
  - `kpi-reporting.errors.ts` with the child-4 error shape (`kpi-errors.ts:31-34`).
- **Tests:** entity-metadata spec (unique key, RESTRICT FKs, `bigint` user columns, no `created_at` clash); module-wiring integration spec (the module boots with its imports); migration spec.
- **Falsifier:** declare `last_saved_by` as `int` → `up` on the local DB fails with `ER_FK_INCOMPATIBLE_COLUMNS` → red; drop the unique key → inserting two rows for one KPI-year and unit succeeds instead of `ER_DUP_ENTRY` → red.
- **Red run:** observed at baseline — `ls server/researchindicators/src/domain/entities/kpi-reporting` → `No such file or directory`; `grep -c kpi-reporting …/domain/routes/main.routes.ts` → `0` (`94aedd940`). Behavioral red predicted — greenfield artifact (observed in T-02).
- **Disqualifier:** an FK check on a DB with `foreign_key_checks=0` proves nothing — quote `SELECT @@foreign_key_checks` = 1 next to the `ER_DUP_ENTRY` / FK reading.
- **Consumers:** none (new tables and module); `main.routes.ts` route table — `test/app.e2e-spec.ts` boots the app and must stay green.
- **Review:** checklist — schema and wiring from the approved design.
- **Done criteria:** up/down quoted, incl. the `down` refusal with one report row; no-diff `migration:generate` quoted; module-wiring spec green under `npm run test:integration`; `npm run build` green.
- **Skills:** `nestjs-expert`

### T-03 — Control-list attributes seed, reporting-switch seed and resolver
- **Status:** done (2026-12-10, Reviewer PASS — `execution.md`) · **Size:** M · **Depends:** T-02 (migration order)
- **Requirements:** R-RPT-010 AC.4 (`aggregation` on `kpi.unit_of_measure` and `lower_is_better` on `kpi.direction` as system attributes with the seeded values; changing a value's `aggregation` changes the calculation with no code change — data half), R-RPT-002 Details (key seeded off; edited in *Configuration variables*; read without a cache; missing/unreadable → off with a warning), R-RPT-002 AC.2, AC.3; DC-8
- **Design:** §3.3 (fixed value ids 1–10), §3.4 (`KPI.REPORTING_OPEN`, `ReportingSwitchResolver`), §3.5 (`1797000000003`, `1797000000004`); P-6, P-20; §17 JD-W5, B-11
- **Scope:**
  - Seed function + migration `1797000000003-seedKpiReportingAttributes.ts` on the child 4 path (`kpi-list-attributes.seed.ts`): two system attributes, 10 value rows, resolved by fixed id after asserting list membership, `WHERE NOT EXISTS`; `down` removes only them.
  - `AppConfigKey.KPI_REPORTING_OPEN = 'KPI.REPORTING_OPEN'`; migration `1797000000004-seedKpiReportingOpen.ts` (`'false'`, description "Turn on only after evidence (I3) is deployed"), following `1795100000004-seedKpiReportingYear.ts`.
  - `ReportingSwitchResolver.isOpen()` — singleton on `DataSource`, no cache; `'true'`/`'false'` case-insensitive and trimmed; missing, inactive or unparseable → `false` + `LoggerUtil.warn`.
  - **B-11 check:** add a value to `kpi.unit_of_measure` on the local DB through the Control Lists service and assert it gets `aggregation = SUM`.
- **Tests:** seed spec with the 10 values (each value's own expected cell, e.g. Days → `AVERAGE`, USD → `SUM`); migration specs; resolver spec (`'true'`, `' TRUE '`, `'false'`, `'yes'`, missing row, inactive row); integration: flip the switch between two calls on the local DB → second call reflects it (DC-8, K-016).
- **Falsifier:** (a) resolve by `code` instead of id → a fixture with `UOM-03` re-coded `UOM-99` loses Days' `aggregation` → red; (b) cache the switch for 5 minutes → the two-call flip test reads the old value → red; (c) treat an unparseable value as `true` → the `'yes'` row returns `true` → red.
- **Red run:** observed at baseline — `grep -c REPORTING_OPEN …/app-config/enum/app-config-key.enum.ts` → `0` (`94aedd940`). Behavioral red predicted — greenfield artifact (observed in T-03).
- **Disqualifier:** a fixture where every unit of measure has the same `aggregation` cannot detect a row-to-value shift — the fixture asserts at least one `SUM`, one `AVERAGE` and the `ALL_YES` row by id.
- **Consumers:** `test/kpi-list-attributes-seed.integration-spec.ts` (asserts child 4's 9 attributes / 48 rows; if it counts all attributes of the lists rather than child 4's own, the run fails and T-03 scopes it to child 4's keys — let the failing run write the list, K-018); `kpi-reporting-year.resolver.spec.ts` (pattern only, unchanged); `src/domain/tools/pdf-viewer/pdf-viewer.service(.spec).ts` and `test/tip-prms-push.integration-spec.ts` enumerate `AppConfigKey` — green after the new member.
- **Review:** full — data migration on a shared control list.
- **Done criteria:** two local runs of the seed quoted (2 / 10 inserts, then 0 / 0); `down` quoted; the flip test green under `npm run test:integration`; B-11 check quoted; consumers green; each falsifier executed, red quoted.
- **Skills:** `nestjs-expert`, `tdd`

### T-04 — Calculator and report rules (pure)
- **Status:** done (2026-12-10, Reviewer PASS — `execution.md`) · **Size:** M · **Depends:** T-03 (attribute shapes)
- **Requirements:** R-RPT-010 Details (only submitted values count; aggregation table rows One unit / SUM / AVERAGE / ALL_YES; % of target higher- and lower-is-better, rounded, capped at 100; target 0 → 100% (Q-20); no target → "Not set", excluded from averages; unit progress in *By unit*; no submitted value → "—", no %; client computes nothing), scenario *Drafts never count* incl. BUT must NOT include POD's 5 anywhere, R-RPT-010 AC.1, AC.2, AC.4 calculation half (changing `aggregation` changes the result); R-RPT-011 Details + AC.1; R-RPT-006 Details + AC.1 (Percentage 0–100, 101 refused; Count rejects decimals; Yes/No only 1/0); R-RPT-007 Details (missing items, one ordered list; evidence not checked before I3); R-RPT-022 AC.2 calculation half (no pairing or deduction — asserted again in T-17 with entries); DC-1
- **Design:** §5.5 (steps 1–6), §5.1 step 4–5 (`ReportRules.validate`, `missingForSubmit`); D-RPT-5; §17 A-6, B-8
- **Scope:**
  - `kpi-report.calculator.ts`: `compute(kpi, reports)` — no DI, no DB; method lines as in §5.5; `Math.round`; *Maintain within range* = higher-is-better (`is_range` not read, A-6); value null with a target → % null, not reaching target (B-8).
  - `report-rules.ts`: `validate(snapshot, input)` per unit-of-measure metadata (min, max, decimals, Yes/No); `missingForSubmit(snapshot, input, { evidenceRequired })` ordered `['value','description','evidence']`, `evidenceRequired=false` until I3.
- **Tests:** `kpi-report.calculator.spec.ts` — a case table with one row per §5.5 cell, mixed Draft/Submitted reports, cap at 99/100/101 raw, *Decrease* 10 → 5/10/20 → 100/100/50, value 0 → 100, target 0, no target, *By unit* progress, *Partial · 1 of 3* / *Complete · 3 of 3*; each run once with renamed labels and changed codes (K-005). `report-rules.spec.ts` — value bounds per unit, missing items alone and combined.
- **Falsifier:** (a) remove the `SUBMITTED` filter → *Drafts never count* (BOF 10 submitted, POD 5 draft) reads 15 → red; (b) drop `min(100, …)` → raw 120% row reads 120 → red; (c) use value÷target for *Decrease* → 20 days reads 200→100 instead of 50 → red; (d) read the aggregation from the label → the renamed-label run fails → red.
- **Red run:** predicted — greenfield artifact (observed in T-04).
- **Disqualifier:** a fixture where Draft and Submitted values are equal cannot detect a missing filter — POD's draft value (5) differs from every submitted value; a single-unit fixture cannot tell SUM from AVERAGE — the aggregation rows use ≥ 2 submitted units with different values.
- **Consumers:** none (new files).
- **Review:** full — the single number source for pages and dashboard (DC-1).
- **Done criteria:** both specs green under `npm test`; the four falsifiers executed against the post-change code, reds quoted; coverage of both files ≥ 90% lines (quoted).
- **Skills:** `nestjs-expert`, `tdd`

### T-05 — Access: units a carnet manages, and the access service
- **Status:** done (2026-12-10, Reviewer PASS ×2 lenses — `execution.md`) · **Size:** M · **Depends:** T-02
- **Requirements:** R-RPT-004 Details (write = unit member of a contributing unit, by carnet, against the org-structure version for the reporting year; no carnet → nothing; ODS editors write any report; owner/custodian no extra rights; server-side check), scenario *Not a member* (403) incl. BUT must NOT be refused when reading, R-RPT-004 AC.1 (the seven personas), AC.3 (removed delegate loses access on the next request); NFR-RPT-002 (server authorization); DC-2, DC-3
- **Design:** §6 (`writableUnits`, exact membership, caller table), §7.1 (`unitsManagedBy`); D-RPT-6; P-9, P-10, P-11, **P-19**; §17 B-22
- **Scope:**
  - **First step (P-19 settling check, owner: this task):** a read-only query on Dev (`ARI_MYSQL_*`, read-only per memory) counting, for the 2026 org-structure versions, directors and delegates whose carnet matches a `sec_users.carnet`. Quote matched / total. **If matched = 0, stop and escalate** (Pivot Protocol): nobody could write.
  - `OrgStructureReadService.unitsManagedBy(carnet, year)` — one SQL query over the version covering `year` (director) and its delegates; exact membership, no sub-units.
  - `ReportingAccessService.writableUnits(user, year)` and `capacityFor(user, unitId, kpiYear)` → `{ allowed, capacity: acronym | 'Admin' }`; roles `ODS_ADMIN (11)` and `SYSTEM_ADMIN (1)` checked explicitly (B-22); uncached.
- **Tests:** integration on the local DB: director, delegate, delegate of a sub-unit (no access to the parent), user in another year's version only, delegate removed between two calls (AC.3), carnet `NULL`; service spec for the role matrix, with `SYSTEM_ADMIN` named.
- **Falsifier:** (a) include sub-units in membership → the parent-unit case returns the child unit → red; (b) ignore the year → the other-year user gets access → red; (c) memoize per user → the removed-delegate second call still allowed → red.
- **Red run:** observed at baseline — `grep -c 'unitsManagedBy\|descendants(' …/organizational-structure/org-structure-read.service.ts` → `0` (`94aedd940`). Behavioral red predicted — greenfield artifact (observed in T-05).
- **Disqualifier:** a fixture where the director and the delegate share one carnet, or one unit, cannot tell the two branches apart — each persona has its own carnet and unit; quote the fixture rows.
- **Consumers:** `org-structure-read.service.spec.ts`, `test/org-structure-module-wiring.integration-spec.ts`, `test/org-structure-consumers.integration-spec.ts`, `test/support/org-test-consumer.ts` (new methods on an exported service) — green after the change.
- **Review:** full — authorization (security-critical).
- **Done criteria:** P-19 count quoted (or escalation); integration and unit specs green (`npm run test:integration`, `npm test`); falsifiers executed, reds quoted; the generated SQL quoted from a test run (KZ-017).
- **Skills:** `nestjs-expert`, `tdd`

### T-06 — Write pipeline: save draft, submit, reopen, admin edit, history
- **Status:** done (2026-12-10, Reviewer PASS ×2 lenses — `execution.md`) · **Size:** L · **Depends:** T-02, T-03, T-04, T-05
- **Requirements:** R-RPT-002 Details (*off*: unit writes → `409 "Reporting is closed."`; ODS editors still edit, history records it), scenario *Closed reporting* incl. BUT must NOT refuse the ODS Admin, AC.1; R-RPT-003 Details (writes only for the reporting year, any user incl. ODS → `409`; Draft KPI-year writes `409`), AC.1 write half, AC.2 write half; R-RPT-004 AC.1 (through the pipeline); R-RPT-005 Details (save draft stores what was entered; version; last saved date/person/capacity), scenario *Save an empty draft* incl. AND IT MUST not count anywhere, AC.1 (incl. two concurrent first saves → one row), AC.2; R-RPT-006 AC.1 server (`400` on save and submit); R-RPT-007 scenario *Missing items* incl. BUT must NOT change the status, AC.1, AC.2 server half (Submitted, submitter recorded); R-RPT-008 Details (unit write on Submitted → `409`; Reopen → Draft; ODS admin edit keeps Submitted), scenario *Admin edits a submitted report* incl. AND IT MUST record the edit in history, AC.1, AC.2 server half, AC.3; R-RPT-009 Details + AC.1 (one entry per action, none when nothing changes, never updated or deleted); NFR-RPT-003 (all or nothing, version `409`)
- **Design:** §5.1 (steps 0–8, gate order table), §5.2, §5.4, §4 R3/R4/R5 semantics table; D-RPT-3, D-RPT-4; P-5; §17 JD-W2, JD-W3
- **Scope:**
  - **First step (JD-W3):** re-read at `file:line` and quote in `execution.md`: child 4's KPI-year lock order (`kpi-write.service.ts`, the `FOR UPDATE` path) and the `request.user` shape and request scope used by child 4's writes. If either differs from §5.1/§6, Pivot.
  - `ReportWriteService.save / submit / reopen` in one transaction each, gates in the §5.1 order with their exact errors; history row per action with name + carnet snapshot and `changes` diff; no write and no history when nothing changes and the status stays.
  - DTOs `SaveReportDto`, `ReopenReportDto` with `class-validator` (|x| < 1e14, ≤ 4 decimals).
- **Tests:** service specs per gate (each gate alone, each error text); integration on the local DB: two concurrent first saves → exactly one row and one version `409` (JD-W2); switch off → unit `409`, ODS `200` + `ADMIN_EDIT` row; Draft KPI-year → `409`; past year with an ODS Admin → `409`; submitted + unit save → `409`; reopen non-submitted → `409`; empty draft → Draft and the calculator still reads "—"; no-op save → no history row; history rows asserted by `SELECT`.
- **Falsifier:** (a) check the switch for ODS editors too → *Closed reporting* BUT clause (ODS `200`) → red; (b) take the lock after loading the report → the concurrent-first-save test yields two rows or a `500` → red; (c) always write history → the no-op save test finds a row → red; (d) skip the year gate for ODS → the past-year ODS case returns `200` → red.
- **Red run:** predicted — greenfield artifact (observed in T-06).
- **Disqualifier:** a concurrency test run with sequential awaits is not concurrent — it fires both saves with `Promise.all` on two connections and quotes the timing; if both succeed one after the other with versions 1 and 2, the test did not race (report it, do not count it).
- **Consumers:** none outside the module (new service); child 4 lock path is read, not changed.
- **Review:** full — authorization, concurrency, money-like integrity.
- **Done criteria:** specs green (`npm test`, `npm run test:integration`); each falsifier executed, red quoted; the JD-W3 premise readings quoted; **budget check:** actual LOC of T-01…T-06 vs design §14 reported to the owner.
- **Skills:** `nestjs-expert`, `error-handling-patterns`, `tdd`

### T-06a — Pipeline fixes: report read without `FOR UPDATE`, admin edit keeps a submitted report complete
- **Status:** done (2026-12-11, Reviewer PASS — `execution.md`) · **Size:** S · **Depends:** T-06
- **Origin:** T-06 ADVISORY 1 and 2, decided by the owner on 2026-12-11 (`execution.md`, T-06 entry). Added to the approved plan by that decision.
- **Requirements:** R-RPT-005 AC.1 (concurrent first saves still give one row + one version `409`); R-RPT-008 Details (admin edit keeps a submitted report complete) + AC.4; NFR-RPT-003
- **Design:** §5.1 step 2 (D-RPT-13); §4 R3 semantics table, Submitted / ODS editor row (D-RPT-14)
- **Scope:**
  - `report-write.service.ts`: the report read in step 2 drops `FOR UPDATE` (plain read after the step-0 KPI-year lock). Confirm at `file:line` that the KPI-year lock is still the transaction's first statement and that no plain read precedes it.
  - `ADMIN_EDIT` of a Submitted report (R3 by an ODS editor) runs `ReportRules.missingForSubmit` on the post-edit state; non-empty → `400 { missing }`, nothing written.
- **Tests:** integration: two concurrent **first** saves on **two different KPI-years** whose keys fall in the same gap (empty table) → both succeed, one row each, no 1213; the existing same-KPI-year race keeps one row + one version `409`. Service spec + integration: ODS R3 clearing `value` on a Submitted report → `400 { missing: ['value'] }`, the row and history unchanged (by `SELECT`); ODS R3 changing the value on a Submitted report still → Submitted + `ADMIN_EDIT`.
- **Falsifier:** (a) the new two-KPI-year test run **before** the fix (with `FOR UPDATE`) → `Deadlock found when trying to get lock` → red; if it cannot be made red, report that, do not count the test (KZ-014); (b) remove the admin-edit completeness check → the clear-value test saves → red; (c) put `FOR UPDATE` back after the fix → (a) reddens again.
- **Red run:** predicted — (a) constructed from T-06 ADVISORY 1 and falsifier (b) of T-06; must be observed in this task.
- **Disqualifier:** a two-KPI-year test that awaits the saves in sequence, or whose two keys do not share a gap, cannot show the deadlock — fire both with `Promise.all` on two connections, hold both after their report read with the T-06 barrier pattern, and quote the timing.
- **Consumers:** `report-write.service.spec.ts`, `test/kpi-reporting-write.integration-spec.ts` — green after the change.
- **Review:** full — concurrency and data integrity.
- **Done criteria:** consumers green (`npm test`, `npm run test:integration -- kpi-reporting`); falsifiers executed, reds quoted.
- **Skills:** `nestjs-expert`, `tdd`

### T-07 — Child 4: publish, back to draft, published-stays-complete, unit-removal port, status in reads
- **Status:** done (2026-12-11, Reviewer PASS — `execution.md`) · **Size:** L · **Depends:** T-01
- **Requirements:** R-RPT-001 Details (Publish only when complete, server `409` listing items; Back to draft only with no reports, `409` naming the count; editing a published KPI-year keeps it Published, an edit that leaves it incomplete → `409`; change log records both), scenario *Publish a complete KPI* incl. AND IT MUST be refused when any item is missing even if the client sent it, scenario *Unpublish with reports* incl. BUT must NOT change the status or any report, AC.1, AC.2, AC.3, AC.4 server half (change log; carried-forward Draft asserted); R-RPT-016 Details + AC.1 (removal of a unit with a Draft or Submitted report → `409` naming unit and status; Not started removable); R-RPT-003 Details (Draft never appears — server reads carry `status`); R-RPT-025 none (I4)
- **Design:** §4 K12, K13, K5, K1/K2; §5.3 (gates table, `KpiReportLookup` port); D-RPT-7; reversion challenge items 1–3 (§12); P-1, P-3, P-4
- **Scope:**
  - K12 `POST /:kpiYearId/publish`, K13 `POST /:kpiYearId/unpublish` on `InstitutionalKpisController`, `@Roles(ODS_ADMIN, SYSTEM_ADMIN)`, `HumanCredentialGuard`, Swagger; change-log `publish` / `unpublish`; `LoggerUtil.log`.
  - K5: after child 4's own rules, a Published KPI-year's new state must pass `completeness` → else `409 { missing }`; unit removal consults `KpiReportLookup` (port defined here, empty when no provider) → `409` naming unit and status.
  - K1/K2/K11 responses and Swagger DTOs gain `status`; K1 accepts a `status` filter.
- **Tests:** write-service specs (publish complete/incomplete, unpublish with 0 / 1 reports via a stubbed count, K5 published-incomplete, K5 unit removal with a stubbed lookup returning Draft); integration: carry forward creates Draft; change-log rows by `SELECT`; read integration: `status` present and filtered.
- **Falsifier:** (a) skip the server completeness check → publishing an incomplete KPI-year returns `200` → red; (b) check `reports` > 1 instead of > 0 → unpublish with one report returns `200` → red; (c) run the K5 completeness check on the old state → an edit clearing the statement of a Published KPI saves → red.
- **Red run:** observed at baseline — `grep -c status …/institutional-kpis/kpi-read.types.ts` → `0`; `grep -rc KpiReportLookup server/researchindicators/src | grep -v ':0' | wc -l` → `0` (`94aedd940`). Behavioral red predicted — greenfield artifact (observed in T-07).
- **Disqualifier:** a stubbed count that returns the same number for every KPI-year cannot detect a wrong id being counted — the stub keys on the KPI-year id and returns 1 only for the target id.
- **Consumers:** `institutional-kpis.controller.spec.ts`, `institutional-kpis.swagger.spec.ts`, `kpi-read.service.spec.ts`, `kpi-write.service.spec.ts`, `dto/kpi-swagger.dto.ts`, `test/institutional-kpis-read.integration-spec.ts`, `test/institutional-kpis-write.integration-spec.ts`, `test/institutional-kpis-delete-carry-forward.integration-spec.ts`, `test/institutional-kpis.app-boot.e2e-spec.ts`; client `institutional-kpis.interface.ts`, `testing/kpi-list.fixtures.ts`, `testing/kpi-editor.fixtures.ts` (K1/K2 shape) — all green after the change.
- **Review:** full — changes the delivered behavior of an archived module (reversion challenge).
- **Done criteria:** consumers green (`npm test`, `npm run test:integration`, `npm run test:e2e` for the boot suite); falsifiers executed, reds quoted; Swagger shows K12/K13 and the `status` field (quoted).
- **Skills:** `nestjs-expert`, `api-design-principles`, `tdd`

### T-08 — Report-count provider and report-lookup provider
- **Status:** done (2026-12-11, Reviewer PASS — `execution.md`) · **Size:** S · **Depends:** T-06, T-07
- **Requirements:** R-RPT-017 Details (`reports` = Draft or Submitted; `sharedContributions` 0 before I2; child 4's delete, joint-off and Back-to-draft blocks see real counts), AC.1 first clause (delete with one Draft report → child 4's `409`); R-RPT-001 AC.2 second clause end-to-end (Back to draft with a Draft or Submitted report → `409`); R-RPT-016 AC.1 end-to-end (real lookup)
- **Design:** §5.8, §5.3 (lookup port), reversion challenge item 3 (child 4 block tests re-run with real counts); P-1, P-3; §17 A-16, B-19
- **Scope:**
  - `ReportCountProvider.onModuleInit` registers on `KpiReportCountRegistry` behind the `getConsumerNames()` guard; one grouped query.
  - `KpiReportLookup` implementation registered the same way.
  - Note in `execution.md`: child 4's *joint off* block first fires at I2 (T-17), when entries exist (A-16).
- **Tests:** integration on the local DB: one Draft report → delete KPI-year `409`, Back to draft `409`, unit removal `409` naming *Draft*; a Not-started unit removable; the registry counts by `SELECT`.
- **Falsifier:** count Submitted only → the one-Draft-report delete returns `200` → red; do not register (comment out `onModuleInit`) → all three blocks return `200` → red.
- **Red run:** observed at baseline — child 4's registry returns zeros with no provider (`kpi-report-count.registry.ts:23,38`, P-1); the three blocks have never fired. Behavioral red predicted — greenfield artifact (observed in T-08).
- **Disqualifier:** a test that stubs the registry proves nothing about the provider — these assertions run through the real module graph on the local DB.
- **Consumers:** `kpi-report-count.registry.spec.ts`, `kpi-write.service.spec.ts`, `kpi-read.service.spec.ts`, `institutional-kpis.controller.spec.ts`, `test/institutional-kpis-delete-carry-forward.integration-spec.ts`, `test/institutional-kpis-read.integration-spec.ts` (they assumed zero counts — re-run, reversion challenge 3).
- **Review:** checklist — small provider; the behavior change is covered by the consumer re-run.
- **Done criteria:** integration green; consumers green; falsifiers executed, reds quoted.
- **Skills:** `nestjs-expert`

### T-09 — Read service: context, home, KPI page, dashboard read
- **Status:** done (2026-12-11, Reviewer PASS on attempt 2 — `execution.md`) · **Size:** L · **Depends:** T-04, T-06
- **Requirements:** R-RPT-003 Details (portfolio = the one containing the reporting year; no selector; only Published KPI-years of that portfolio and year; year strip: reporting year Open/Closed, earlier years with published KPI-years Closed, next year Not open yet), AC.1 read half, AC.2 read half; R-RPT-004 AC.2 (reads for any signed-in user); R-RPT-010 AC.3 (pages and dashboard read return the same numbers); R-RPT-012 data (selector list and ordering, default unit, `– my department` marking data, tiles per mode, status-filter data per unit), AC.1 data, AC.2 data; R-RPT-013 data (fallbacks, cards, *By unit* breakdown), AC.1 data; R-RPT-014 data (`canEdit`, unit-target line in *By unit*); R-RPT-015 data (other units' cards); R-RPT-018 Details + AC.1 (same numbers; empty year → `[]`); R-RPT-019 badge data (`myUnits`, `isEditor`)
- **Design:** §4 R0, R1, R2, R6; §5.5 (calculator use); §6 (reads open); D-RPT-5; §17 JD-W3 (portfolio, deadline), A-11, B-20
- **Scope:**
  - **First step (JD-W3):** re-read at `file:line` how child 4 selects the portfolio for a year and where the deadline text lives (`institutional-kpi-year-setting.entity.ts:14,31-33`); quote both.
  - `ReportReadService.context / home / page / dashboardRead` — every number from `KpiReportCalculator`; Draft KPI-years hidden (R2 → `404`).
  - Portfolio resolution: none → `409 "No portfolio covers <Y>."`; several → `409` naming them (A-11).
  - `DashboardKpi` type in the module types file + Swagger DTO; R6 uses R0's portfolio (B-20).
- **Tests:** integration on the local DB with a fixture of 3 KPI-years (one Draft), 3 units, mixed report statuses: home tiles per mode, status-filter semantics, selector order, page cards, *By unit* breakdown, dashboard read equals page numbers for every KPI-year (AC.3), empty year `[]`, portfolio none/several `409`.
- **Falsifier:** (a) compute the tile "reaching target" from drafts → the fixture's draft-only KPI counts → red; (b) forget the Published filter → the Draft KPI-year appears in R1 and R6 → red; (c) dashboard read with its own sum → a seeded AVERAGE KPI differs from the page → red.
- **Red run:** predicted — greenfield artifact (observed in T-09).
- **Disqualifier:** a fixture where every unit has the same status cannot test the "any unit has the status" rule — at least one KPI-year has one Draft and one Submitted unit.
- **Consumers:** none (new service).
- **Review:** full — the numbers every screen and child 6 read.
- **Done criteria:** integration green under `npm run test:integration`; falsifiers executed, reds quoted; the JD-W3 readings quoted; the generated SQL of the home query quoted (KZ-017).
- **Skills:** `nestjs-expert`, `api-design-principles`, `tdd`

### T-10 — Controller, Swagger, guards, route order, e2e role matrix
- **Status:** done (2026-12-11, Reviewer PASS ×2 lenses — `execution.md`) · **Size:** M · **Depends:** T-06, T-08, T-09
- **Requirements:** R-RPT-004 AC.1 (seven personas end-to-end) and AC.2 (unauthenticated read fails); R-RPT-002 AC.1 end-to-end; NFR-RPT-002 (machine tokens cannot write; API test per role and state); requirements §9 (Swagger on every endpoint)
- **Design:** §4 (R0–R6, roles legend, route order), §9 (machine tokens); §2.1 (RouterModule); §17 JD-W3 (lock-error filter), B-15
- **Scope:**
  - `KpiReportingController` at `/api/kpi-reporting`, unversioned; literal routes (`context`, `read`) before `/:kpiYearId` (child 4 JD-9); `HumanCredentialGuard` on R3–R5; `@ApiTags('KPI reporting')`, `@ApiBearerAuth`, `@ApiOperation`, per-param docs.
  - Lock-error filter: reuse child 4's `KpiExceptionFilter` (1213/1205 → retryable `409`) or an equivalent (B-15).
- **Tests:** controller spec (route order assertion); e2e: ODS Admin, System Admin, director, delegate, non-member, no-carnet user, machine token (write `403`, read `200`), unauthenticated read `401`; switch off for a unit vs ODS.
- **Falsifier:** declare `/:kpiYearId` before `/read` → `GET /read` hits the page handler and returns `400`/`404` → red; drop `HumanCredentialGuard` → the machine-token write returns `200` → red.
- **Red run:** predicted — greenfield artifact (observed in T-10).
- **Disqualifier:** an e2e that mocks the access service proves the controller, not authorization — the e2e runs the real access service against the local DB.
- **Consumers:** `test/app.e2e-spec.ts` (route table) — green.
- **Review:** full — authorization edge.
- **Done criteria:** `npm run test:e2e` green (named suites quoted); Swagger shows R0–R6 with tags and params (quoted); falsifiers executed, reds quoted; `npm run build` green after being observed red once with a deliberate type error (K-004).
- **Skills:** `nestjs-expert`, `api-design-principles`

### T-11 — Playwright setup, sign-in and a smoke test
- **Status:** done (2026-12-14, Reviewer PASS — `execution.md`) · **Size:** M · **Depends:** none (client tooling)
- **Requirements:** NFR-RPT-006 (Playwright e2e; proven able to fail before trusted), NFR-RPT-004 *How verified* tooling (`@axe-core/playwright`, two viewports); DC-4, DC-5
- **Design:** §10 (Playwright row, native stack, local-only), D-RPT-12; P-15, **P-24**
- **Scope:**
  - **First step (P-24 settling check, owner: this task + owner HITL):** try a `storageState` saved from one manual SSO login on the native stack (file gitignored). If the session cannot be reused, use `page.route` stubs at the `/api` edge per persona. Record the choice and its limits in `execution.md`; if neither works, Pivot (DC-4/DC-5 fall back to human checks).
  - `@playwright/test` and `@axe-core/playwright` as client devDependencies; `client/research-indicators/e2e/`, `playwright.config.ts` (1024 × 800 and 1440 × 900 projects, fonts loaded), an `e2e/README.md` on how to run it.
  - One smoke test: the platform home renders its sidebar.
- **Tests:** the smoke test.
- **Falsifier:** assert a sidebar label that does not exist → the run reports one failure → red (quoted), then restore → green.
- **Red run:** observed at baseline — `grep -rn -i playwright client/research-indicators --exclude-dir=node_modules --exclude-dir=.angular --exclude-dir=dist` → 0 hits (P-15, `908899e92`; tree unchanged at `94aedd940`). Behavioral red predicted — greenfield artifact (observed in T-11).
- **Disqualifier:** a green smoke run against a page that never signed in (a login redirect that still shows a sidebar) is not evidence — the test also asserts the signed-in user's name in the header.
- **Consumers:** client `package.json`, `jest.config.ts` (must not pick up `e2e/**`), `tsconfig*.json` (exclude `e2e/` from the app build), `.gitignore` (auth state) — `npm test` and `ng build` green after the change.
- **Review:** checklist — tooling; the evidence is the red/green pair.
- **Done criteria:** red and green runs quoted; `npm test` and `ng build` unchanged (counts quoted before/after); P-24 decision recorded.
- **Skills:** `angular-developer`

### T-12 — KPI setup client: status column, filter, Publish and Back to draft
- **Status:** done (2026-12-14, Reviewer PASS + owner visual approval — `execution.md`) · **Size:** M · **Depends:** T-07
- **Requirements:** R-RPT-001 Details (*Publish* offered only when complete; list status column and filter), AC.4 client half (column and filter); R-RPT-001 scenarios client half (409 messages shown); NFR-RPT-005 (chips through tokens)
- **Design:** §4 K12, K13, K1/K2; §8.2 (Draft/Published chip tokens); §17 B-10; child 4 client patterns (`kpi-table`, `kpi-filters`, `kpi-editor`)
- **Scope:**
  - `ApiService` `POST_KpiPublish`, `POST_KpiUnpublish`; interface `status`.
  - `kpi-table`: status column (chip); `kpi-filters`: status filter; `kpi-editor`: *Publish* when the client completeness says complete (server decides), *Back to draft* on Published; `409` responses shown in the existing alert host (missing items listed; report count named).
  - Owner visual approval before commit.
- **Tests:** component specs: column, filter, button visibility per state, `409` message rendering; `kpi-list.util.spec.ts` filter case.
- **Falsifier:** show *Publish* regardless of completeness → the incomplete-KPI spec finds the button → red; filter on the label instead of the status value → a renamed-label case fails → red.
- **Red run:** observed at baseline — `grep -c publish client/…/shared/interfaces/institutional-kpis.interface.ts` → `0` (`94aedd940`). Behavioral red predicted — greenfield artifact (observed in T-12).
- **Disqualifier:** a filter test over a fixture where every KPI-year is Draft cannot see a broken filter — the fixture mixes both statuses.
- **Consumers:** `kpi-setup-list.component.spec.ts`, `kpi-setup.component.spec.ts`, `kpi-setup-state.service.spec.ts`, `kpi-list.util.spec.ts`, `kpi-editor.component.spec.ts`, `testing/kpi-list.fixtures.ts`, `testing/kpi-editor.fixtures.ts`, `testing/mock-services.mock.ts` — green.
- **Review:** checklist — UI on an approved pattern.
- **Done criteria:** client `npm test` green; `npm run lint -- --quiet` green; owner saw it working on the native stack (quote what they covered, KZ-002).
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-13 — Client shell: routes, sidebar, interfaces, API methods, status chip
- **Status:** done (2026-12-14, Reviewer PASS + owner visual approval — `execution.md`) · **Size:** M · **Depends:** T-10
- **Requirements:** R-RPT-019 Details (top-level *Institutional Indicators › Report KPIs*, every signed-in user; badge with editable units or *Viewer*), AC.1 (item and route for every user; KPI setup and ODS Admin group unchanged); NFR-RPT-005 (chip colours through tokens, no hex); R-RPT-011 chip texts
- **Design:** §2.2 (routes, sidebar not behind `canAccessOdsAdmin()`), §8.2 (token pairs, contrast script), D-RPT-11; P-14
- **Scope:**
  - Routes `institutional-indicators/report-kpis` and `…/report-kpis/:year/:kpiYearId`, lazy `loadComponent`, no role guard.
  - Sidebar group + item, visible to every signed-in user; badge component reading R0.
  - `kpi-reporting.interface.ts`; `ApiService` `GET_KpiReportingContext`, `GET_KpiReportingHome`, `GET_KpiReportPage`, `PUT_KpiReport`, `POST_KpiReportSubmit`, `POST_KpiReportReopen` (envelope `MainResponse<T>`).
  - `status-chip` component (Not started, Draft, Submitted, Partial, Complete) with the §8.2 tokens; a contrast script run once, each pair ≥ 4.5:1 quoted.
- **Tests:** route spec (both routes, no guard); sidebar spec (item for a plain user and for an ODS Admin; ODS group unchanged); chip spec (text per status); api.service specs.
- **Falsifier:** put the item behind `canAccessOdsAdmin()` → the plain-user sidebar spec finds no item → red; a hex literal in the chip SCSS → the token grep `grep -nE '#[0-9a-fA-F]{3,6}' status-chip.component.scss` returns a hit → red.
- **Red run:** observed at baseline — `grep -c 'Institutional Indicators' …/alliance-sidebar.component.ts` → `0`; `grep -c report-kpis …/app.routes.ts` → `0`; `grep -c KpiReporting …/api.service.ts` → `0` (`94aedd940`).
- **Disqualifier:** a sidebar test only with an ODS Admin cannot show the item is open to everyone — it runs with a user holding no admin role.
- **Consumers:** `app.routes.spec.ts`, `alliance-sidebar.component.spec.ts`, `roles.service.spec.ts`, `ods-admin.guard.spec.ts`, `testing/mock-services.mock.ts` — green.
- **Review:** checklist — wiring on known patterns.
- **Done criteria:** client `npm test` green; lint green; contrast readings quoted; owner saw the sidebar item.
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-14 — S1 Report KPIs home
- **Status:** done (2026-12-14, Reviewer PASS on attempt 2; owner chose to commit before a full visual pass — `execution.md`) · **Size:** L · **Depends:** T-13
- **Requirements:** R-RPT-012 Details (title/subtitle incl. *deadline not set*; selector: list, `– my department` first, default per persona, read-only pick; tiles per mode; filters incl. dimension limited by area, status semantics per mode, *Clear filters*; table columns, own chip outlined, *Not set* grey, 20 rows then *Show all*, row opens S2, no-match text; states loading / empty / error with retry / closed banner / after-submit banner + *Just updated*), scenario *A unit member opens the home* incl. AND IT MUST list KPI-017 under *All departments* read-only, AC.1, AC.2 (client shows server numbers), AC.3; R-RPT-003 year strip (Open/Closed/Not open yet; earlier year read-only); R-RPT-002 banner on home; R-RPT-007 confirmation banner + *Just updated*; NFR-RPT-004 (keyboard, labels, colour + text, 1024 px with table scrolling in its container) — automated part in T-16
- **Design:** §8.1 (S1), §8.2, §8.3 (mockup `s1-home-unit.jpg`); §2.2 components `reporting-year-strip`, `department-selector`
- **Scope:** `report-kpis.component.ts` + `reporting-year-strip` + `department-selector`; signals for state; client-side filtering and sorting over R1 rows; no number computed on the client. Owner visual approval before commit.
- **Tests:** component specs per state and per persona default (unit member, member of two units, ODS editor, user with no units); filter semantics (one unit vs all); *Show all* after 20; no-match text.
- **Falsifier:** default the selector to *All* for unit members → the unit-member spec reads *All departments* → red; filter "any unit has status" with *every* → the mixed-status fixture loses a row → red.
- **Red run:** predicted — greenfield artifact (observed in T-14).
- **Disqualifier:** a fixture of fewer than 21 rows cannot test *Show all* — it holds 25.
- **Consumers:** none (new page).
- **Review:** full — the main screen; many states.
- **Done criteria:** specs green; lint green; owner visual pass against `mockup/s1-home-unit.jpg` with what was covered quoted (DC-4, DC-11).
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-15 — S2 KPI page: header, cards, my department's report, other departments, admin edit
- **Status:** done (2026-12-14, Reviewer PASS on attempt 2; owner chose to commit before a full visual pass — `execution.md`) · **Size:** L · **Depends:** T-13
- **Requirements:** R-RPT-013 Details + AC.1 (breadcrumb, calculation box or orange fallback, chips, owner/custodian or *Not assigned*, target card incl. *By unit* note, progress card incl. "Drafts are not counted", no colour-only state); R-RPT-014 Details + AC.1 (value input per unit-of-measure metadata, description hint, buttons, last-saved line, errors above buttons, unit-target line only in *By unit*; states Submitted unit member with *Reopen* / *Back to home*, ODS admin edit, unit not contributing text, reporting closed, read-only unit); R-RPT-015 Details + AC.1 (cards per other unit with fallbacks; *Edit this report* only for ODS editors); R-RPT-008 admin-edit UI (unit selector, *Department report · admin edit*, note on submitted, **Save changes**), AC.2 client half; R-RPT-007 client half (single missing-items message, locked summary text); R-RPT-005 client half (`409` version → alert with **Reload**); R-RPT-006 AC.1 client half (input rules)
- **Design:** §8.1 (S2, state per persona from `canEdit`, status and `open`), §8.2, §8.3 (mockups `s2-kpi-page-*.jpg`); §2.2 components `report-form`, `other-department-card`
- **Scope:** `kpi-report-page.component.ts`, `report-form`, `other-department-card`; one template branch and one test per R-RPT-014 state; Save → R3, Submit → R4, Reopen → R5. Owner visual approval before commit.
- **Tests:** component specs per state and persona; missing-items message; `409` version alert; *Edit this report* visibility; Yes/No input.
- **Falsifier:** compute *Partial* on the client from reports → a server-sent *Complete* with a local Draft shows *Partial* → red; show *Edit this report* to unit members → the unit-member card spec finds it → red.
- **Red run:** predicted — greenfield artifact (observed in T-15).
- **Disqualifier:** state tests that set the component's internal state directly do not prove the branch selection — each test feeds an R2 response and R0 context.
- **Consumers:** none (new page).
- **Review:** full — many states and the admin path.
- **Done criteria:** specs green; lint green; owner visual pass against both S2 mockups with coverage quoted.
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-16 — I1 Playwright flows, Dev checks, docs and HITL
- **Status:** done (2026-12-15, Reviewer PASS on attempt 2 + owner HITL on Dev; timing accepted as inconclusive — `execution.md`) · **Size:** L · **Depends:** T-11, T-12, T-14, T-15
- **Requirements:** NFR-RPT-006 (US-01…US-04, US-06, US-08, US-09 with src §5.9 scenarios); NFR-RPT-004 (axe scan of S1, S2; bounding-rect checks at 1024 and 1440 px, table scrolls inside its container; keyboard + contrast over bars → human check); NFR-RPT-001 (home ≤ 2 s p95, page ≤ 1 s, 3 runs, spread > 30% inconclusive); NFR-RPT-005 (owner wording pass); R-RPT-007 AC.2 end-to-end (totals include the value; *Just updated*)
- **Design:** §10 (Playwright), §11 (rollout I1: switch stays off except a Dev test window); DC-4, DC-5, DC-11
- **Scope:**
  - Specs per user story on the native stack; axe scans (zero serious/critical); geometry at both widths (table container `scrollWidth > clientWidth` allowed only inside it; page `scrollWidth ≤ viewport`); baseline geometry measured first.
  - Timing on Dev with test reports (the owner seeds them or approves a script) — read-only otherwise.
  - Hand-over note: after I1 deploys, every 2026 KPI-year is Draft; ODS publishes them; the switch stays off.
  - `docs/trd/trd.md` / `docs/ux-ui/design.md` deltas are left for `/akili-archive`.
- **Tests:** the Playwright suite.
- **Falsifier:** break one assertion per spec file once (e.g. expect *Draft* where *Submitted* is) → that spec red, quoted; widen the table to 2000 px → the table-fit assertion at 1024 px → red; inject a 2000 px non-table element into S1 and S2 → the page-overflow (clipping-scroller) and `offenders` assertions at 1024 px → red. *(Amended 2026-12-14 at execute time: the shell clips inside `div.content`, so a wider table can never overflow the page; see `execution.md` T-16.)*
- **Red run:** predicted — greenfield artifact (observed in T-16).
- **Disqualifier:** timing runs whose spread exceeds 30% are reported as inconclusive, not as a pass; a geometry check run before fonts load is not evidence (assert `document.fonts.status === 'loaded'`).
- **Consumers:** none.
- **Review:** full — the increment gate.
- **Done criteria:** suite green + each red quoted; axe results quoted; timings with spread quoted; owner HITL on Dev: keyboard pass, contrast over bars, wording — quote what was covered; **budget check** for I1 reported.
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### Increment 2 — Shared contributions

### T-17 — Shared contributions: schema, rules, save, counts
- **Status:** done (2026-12-14; started before T-16 by owner decision) · **Size:** L · **Depends:** T-16
- **Requirements:** R-RPT-020 Details (section only for joint-reporting KPI-years; each entry ≥ 1 unit, value by unit-of-measure rules, description required; saved with the report in draft/submit/admin edit; value = sum, read-only; typed value with entries → `400`; locked on submit), scenario *Two shared entries* incl. BUT must NOT allow PISA to be picked, AC.1 server half (own unit `400`), AC.2 server half (sum; removing all entries makes the value typeable); R-RPT-017 AC.1 second clause (joint off with one entry → `409`); R-RPT-022 AC.2 (plain sum with reciprocal entries — calculator test with entries); R-RPT-009 (entries in history snapshots)
- **Design:** §3.2 (two tables), §3.5 (`1797000000005`), §5.1 steps 4 and 6, §5.8 (`sharedContributions` count); §17 A-7, A-16, B-7
- **Scope:** migration + entities; `ReportRules` entry rules incl. non-joint KPI → `400` (B-7), unit ids that do not exist in the reporting year's structure → `400` (B-7), sum validated against the unit-of-measure rules (A-7); write pipeline replaces entries; provider counts entries.
- **Tests:** rules spec per clause; integration: save with two entries → value 2, history snapshot; joint off in KPI setup with one entry → `409`; calculator with reciprocal submitted entries 7 and 4 → 11.
- **Falsifier:** (a) accept a typed value with entries → `200` instead of `400` → red; (b) allow the own unit → PISA naming PISA saves → red; (c) return `sharedContributions = 0` from the provider → turning joint reporting off with one entry (and no other report) returns `200` instead of child 4's `409` → red.
- **Red run:** predicted — greenfield artifact (observed in T-17).
- **Disqualifier:** entries all with value 1 cannot detect a count-instead-of-sum bug — the fixture uses values 1 and 3.
- **Consumers:** T-08 provider spec and `test/institutional-kpis-delete-carry-forward.integration-spec.ts` (joint-off now fires) — green.
- **Review:** full — rules + a seam firing for the first time.
- **Done criteria:** specs green (`npm test`, `npm run test:integration`); migration up/down quoted; falsifiers executed.
- **Skills:** `nestjs-expert`, `tdd`

### T-18 — Sub-units, *Shared with my unit*, reciprocal warnings
- **Status:** done (2026-12-14) · **Size:** M · **Depends:** T-17
- **Requirements:** R-RPT-021 Details (other units' entries naming the unit or a sub-unit, any status incl. Draft, with the status chip; never added to the value; receiving unit need not contribute), AC.1, AC.2 server half; R-RPT-022 Details (non-blocking warning when a reciprocal entry exists, any status, sub-units included; the save succeeds), scenario *Africa sees what SPEC reported with it* incl. AND IT MUST NOT add 4 to Africa's value, scenario *Warning on a reciprocal entry* incl. BUT must NOT reduce the KPI value, AC.1
- **Design:** §5.6 (reciprocal warnings), §5.7, §7.1 (`descendants`); P-12; §17 B-4, B-6
- **Scope:** `OrgStructureReadService.descendants(unitId, year)` over versions active in that year (B-4); R2 `sharedWithMe[]`; R2 `reports[].sharedContributions[]` — each report's own stored entries, needed by T-19's editor and the *Shared with …* card text (execute-time amendment 2026-12-14, T-17 lens-B review); `ReportRules.reciprocalWarnings` on R3 **and** R4 (B-6).
- **Tests:** integration: sub-unit inactivated mid-year still counted for that year; a unit moved under the parent only from the next year not counted; *Shared with* lists a Draft entry with its chip; Africa's value unchanged; warning present on save and on submit, absent without a reciprocal entry.
- **Falsifier:** use `findActiveChildren(versions, unitId, fromYear)` unchanged → the case of a unit moved under the parent only from the next year differs → red (corrected 2026-12-14: the mid-year-inactivated case is counted by both rules); return warnings from R3 only → the submit case has none → red.
- **Red run:** observed at baseline — `grep -c 'descendants(' …/org-structure-read.service.ts` → `0` (`94aedd940`). Behavioral red predicted — greenfield artifact (observed in T-18).
- **Disqualifier:** a structure with one level cannot test sub-units — the fixture has parent → child → grandchild.
- **Consumers:** `org-structure-read.service.spec.ts`, `test/org-structure-consumers.integration-spec.ts`, `test/org-structure-module-wiring.integration-spec.ts` — green.
- **Review:** full — SQL over the org tree (DC-3).
- **Done criteria:** specs green; generated SQL quoted; falsifiers executed.
- **Skills:** `nestjs-expert`, `tdd`

### T-19 — Client: shared contributions editor, *Shared with*, warnings
- **Status:** done (2026-12-14, Reviewer PASS + owner visual approval — `execution.md`) · **Size:** M · **Depends:** T-18
- **Requirements:** R-RPT-020 client half (section or the non-joint text; add/remove entries; chips, search, *Browse* tree; own unit not pickable; value read-only *Sum of your N shared contributions*; locked when submitted), AC.1, AC.2 client half; R-RPT-021 client half (note text; status chip always shown), AC.2 client half; R-RPT-022 warning text above the buttons; R-RPT-015 *Shared with …* on other units' cards
- **Design:** §2.2 (`shared-contributions-editor`, `shared-with-me`; picker and dialog gain `excludeIds`), §8.3 (mockup changes since v89)
- **Scope:** `excludeIds` input on `KpiUnitPickerComponent` and `UnitBrowseDialogComponent` (KPI setup consumers unchanged); the two new components; owner visual approval before commit. **Server half (owner decision 2026-12-14, spec gap found in T-19):** R2 adds `jointReporting` and, for joint KPI-years, `structure[]` (units covering the year); the client reads units from R2, never from KPI setup's admin-only K10.
- **Tests:** component specs (own unit absent from picker and dialog; sum line; non-joint text; warning rendering; chip per status).
- **Falsifier:** ignore `excludeIds` in the dialog only → the dialog spec lists the own unit → red.
- **Red run:** observed at baseline — `grep -c excludeIds kpi-unit-picker.component.ts` → `0`, `unit-browse-dialog.component.ts` → `0` (`94aedd940`).
- **Disqualifier:** a picker fixture with only the own unit cannot show exclusion works for the rest — it holds the own unit plus two others.
- **Consumers:** `kpi-unit-picker.component.spec.ts`, `unit-browse-dialog.component.spec.ts`, `kpi-editor.component.spec.ts`, `testing/kpi-units.fixtures.ts` — green.
- **Review:** checklist — UI on known components.
- **Done criteria:** specs green; lint green; owner saw it working (coverage quoted).
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-20 — I2 Playwright (US-05) and HITL
- **Status:** done (2026-12-15, Reviewer PASS + owner HITL on Dev; a11y fixed in T-20a — `execution.md`) · **Size:** S · **Depends:** T-19
- **Requirements:** NFR-RPT-006 (US-05); R-RPT-021 AC.1/AC.2 and R-RPT-022 scenarios end-to-end; NFR-RPT-004 for the new sections
- **Design:** §10, §11 (I2: switch off)
- **Scope:** Playwright specs for KPI-039 (two entries) and KPI-127 (Shared with, reciprocal warning); axe on the sections; owner HITL.
- **Tests:** the specs.
- **Falsifier:** expect value 3 instead of 2 on KPI-039 → red, quoted.
- **Red run:** predicted — greenfield artifact (observed in T-20).
- **Disqualifier:** as T-16.
- **Consumers:** none.
- **Review:** checklist — increment gate on built parts.
- **Done criteria:** specs green, red quoted; owner HITL quoted; **budget check** for I2.
- **Skills:** `angular-developer`

### T-20a — A11y fixes in the shared-contributions editor and the unit picker
- **Status:** done (2026-12-15, Reviewer PASS on attempt 2 + owner visual approval — `execution.md`) · **Size:** S · **Depends:** T-20
- **Origin:** T-20 finding (three serious axe rules, `KNOWN_I2` in `e2e/a11y-shared.spec.ts`), decided by the owner on 2026-12-14 ("fix the a11y defects in a production task"). Added to the approved plan by that decision.
- **Requirements:** NFR-RPT-004 (WCAG 2.1 AA contrast; labels tied to inputs; zero serious/critical axe findings on the I2 sections)
- **Design:** §2.2 (`shared-contributions-editor`; `KpiUnitPickerComponent` shared with KPI setup), §10
- **Scope:**
  - `KpiUnitPickerComponent`: the PrimeNG multiple autocomplete gets an accessible name tied to its visible label (`aria-input-field-name`), and the chip/input structure no longer nests a focusable control inside `role="option"` (`nested-interactive`) — via PrimeNG inputs/pass-through or template, not by hiding the input from AT. KPI setup (`kpi-editor`) keeps working and is re-checked.
  - `shared-contributions-editor`: the danger "Remove" text-button label and the `#sharedUnits<N>Hint` text reach ≥ 4.5:1 in light and dark, using tokens (`var(--ac-*)` / token classes), no hex literals.
  - `e2e/a11y-shared.spec.ts`: `KNOWN_I2` removed; the scans gate on `[]`. T-16's `KNOWN_PLACEHOLDER_CONTRAST` is out of scope.
- **Tests:** component specs for the picker (accessible name present) and the editor; the I2 a11y Playwright spec with no known list; KPI setup's picker consumers green.
- **Falsifier:** revert each of the three fixes in turn → `a11y-shared` (with no known list) red on that rule, quoted.
- **Red run:** observed at baseline — T-20 run with `[]` as the known list → `aria-input-field-name` serious (`execution.md` T-20).
- **Disqualifier:** a fix that silences axe by `aria-hidden`, `role="presentation"` on an interactive element, or by narrowing the scan scope does not count.
- **Consumers:** `kpi-unit-picker.component.spec.ts`, `unit-browse-dialog.component.spec.ts`, `kpi-editor.component.spec.ts`, `shared-contributions-editor` spec, `e2e/a11y-shared.spec.ts`, `e2e/us05-*.spec.ts` — green.
- **Review:** checklist — shared component (override b).
- **Done criteria:** consumers green; falsifiers executed, reds quoted; lint green; owner visual approval before commit (KPI setup picker and the editor).
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### Increment 3 — Evidence

### T-21 — SharePoint storage service (Microsoft Graph)
- **Status:** **PARKED** — `[parked: Héctor 2026-12-15 — file upload not developed yet]`. Owner relayed Manuel's message (chat 2026-12-15): *"eso fue lo que te dije ayer en la reu con Hector… por ahora no implementemos esa funcionalidad de subir archivos, solo deberia ser colocar un link y ya"*. Evidence is links only (T-22…T-24). Reopen = re-specify from design §7.2 (kept as the design) and add the FILE columns by a new migration · **Size:** M · **Depends:** reopening decision
- **Kept for reopening:** design §7.2, R7/R8 (design §4), the Uploads row (design §9), DC-10 storage half, P-18 prerequisites. The Slack question to Manuel about the SharePoint folder URL (2026-12-15) is moot until then.

### T-22 — Evidence links: schema, R3/R4 links, submit rule
- **Status:** done (2026-12-15, Reviewer PASS — `execution.md`) · **Size:** M · **Depends:** T-20 *(was T-21; links only from 2026-12-15)*
- **Requirements:** R-RPT-023 Details (links `http(s)` + optional label; add/remove while editable; locked with the report; every signed-in user opens them; STAR KPIs no evidence — I4; an invalid link names the problem), AC.1 server half; R-RPT-024 Details + AC.1 (submit needs at least one evidence link from I3); R-RPT-007 evidence clause; R-RPT-009 (evidence in history)
- **Design:** §3.2 (evidence table — LINK columns only, per the 2026-12-15 note), §3.5 (`1797000000006`), §4 R3/R4 `links`/`keepEvidenceIds`; §17 JD-N4
- **Scope:**
  - Migration + entity with the LINK columns only (`kind enum('LINK')`, `url` NOT NULL, `label`, audit); `down` drops the table.
  - R3/R4 `links` (add) and `keepEvidenceIds` (replace set; detaching deletes the row); 10-item cap per report; URL validation (`http(s)` only, ≤ 2048, label ≤ 255).
  - R4 evidence check on the post-detach set (JD-N4); `missingForSubmit` with `evidenceRequired = true`; the missing-item text changes from *at least one file or link* to *at least one evidence link* (`report-write.service.ts:99`).
  - R2 returns each report's evidence links; history snapshots carry them (R-RPT-009).
  - No R7/R8, no `multer`, no Graph (parked with T-21).
- **Tests:** service specs (bad URL `ftp:`/`javascript:` → `400`; 11th link → `400`; detach-last-link submit → `400`); e2e: submit without evidence `400` listing *at least one evidence link*, with one link `200`; history snapshot carries the links.
- **Falsifier:** (a) check evidence before applying `keepEvidenceIds` → the detach-last-link submit returns `200` → red; (b) accept `javascript:` URLs → the bad-URL spec → red.
- **Red run:** observed at baseline — `grep -c "file or link" server/researchindicators/src/domain/entities/kpi-reporting/report-write.service.ts` → `1` (the text this task changes). Behavioral red predicted — greenfield artifact (observed in T-22).
- **Disqualifier:** a submit test whose report has both a link and no detach cannot show JD-N4 — the fixture detaches the only link in the same R4.
- **Consumers:** T-06 write-pipeline specs (R3/R4 gain fields), `report-write.service.spec.ts` (missing-item text) — green.
- **Review:** full — write pipeline and a closed text the client mirrors.
- **Done criteria:** specs green (`npm test`, `npm run test:integration`, `npm run test:e2e`); falsifiers executed; Swagger shows `links` / `keepEvidenceIds` on R3/R4.
- **Skills:** `nestjs-expert`, `tdd`

### T-22a — Evidence contract: whole links list, "at least one link"
- **Status:** done (2026-12-15, Reviewer PASS attempt 2) · **Size:** S · **Depends:** T-22
- **Origin:** official scope-change message (owner chat 2026-12-15: *"El campo keepEvidenceIds y la tabla de archivos dejan de ser necesarios"*) and the updated mockup (`1797349256-bef7`: *"at least one link"*). Owner approved a/b on 2026-12-15. Added to the plan by that decision.
- **Requirements:** R-RPT-023 Details (links stored as one list; each save that sends `links` replaces it), R-RPT-024 AC.1 and R-RPT-007 (missing item *at least one link*), R-RPT-009 (history snapshots)
- **Design:** §4 R3/R4 (`links` whole list; `keepEvidenceIds` removed) and the paragraph under it; §5.1 step; §17 JD-N4 (amended)
- **Scope:**
  - `SaveReportDto`: remove `keepEvidenceIds`; `links` = the whole list (omitted = unchanged; `[]` = remove all).
  - Write pipeline: next list = sent `links` when given, else stored; keep stored rows whose `url`+`label` match a sent item (same `added_by`/`added_at`), delete the rest, insert the new ones in the order sent after the kept ones (kept rows keep stored order; a pure reorder is a no-op — owner 2026-12-15); 10-item cap on the sent list; JD-N4 check on the next list; history `changes.evidence` only when the snapshot differs.
  - Missing-item text *at least one evidence link* → *at least one link* (`report-write.service.ts`), and every spec/e2e that quotes it.
  - Swagger: `keepEvidenceIds` gone from R3/R4.
- **Tests:** service specs (send 2 → 2 stored; send 1 of them → the other deleted, the kept row's `added_at` unchanged; send `[]` → none; omit → unchanged; 11 → `400`; JD-N4 with `links: []` on submit → `400`); integration + e2e updated to the new body and text.
- **Falsifier:** (a) treat an omitted `links` as `[]` → the omit-means-unchanged spec → red; (b) evidence check on the stored list → the JD-N4 spec → red.
- **Red run:** observed at baseline — `grep -c keepEvidenceIds server/researchindicators/src/domain/entities/kpi-reporting/dto/save-report.dto.ts` → ≥ 1 (`10679f8db`).
- **Disqualifier:** a replace test that sends a list identical to the stored one cannot show deletion — one fixture drops an item.
- **Consumers:** `report-write.service.spec.ts`, `report-rules.spec.ts`, `kpi-reporting.swagger.spec.ts`, `test/kpi-reporting-write.integration-spec.ts`, `test/kpi-reporting-http.e2e-spec.ts` — green.
- **Review:** full — write-contract change.
- **Done criteria:** specs green (`npm test`, `npm run test:integration -- kpi-reporting`, `npm run test:e2e -- kpi-reporting`); falsifiers executed.
- **Skills:** `nestjs-expert`, `tdd`

### T-23 — Client: evidence links editor and display
- **Status:** in progress — attempt 1 Reviewer PASS; re-scoped 2026-12-15 (whole list, text, note), continuation owed; then owner visual approval · **Size:** S · **Depends:** T-22a
- **Requirements:** R-RPT-023 client half (*Add link*, remove while editable, locked after submit, invalid link error in place naming the problem and what to do; links on other units' cards), AC.1 client half; R-RPT-015 evidence on cards; R-RPT-014 evidence section
- **Design:** §2.2 (`evidence-editor`), §4 R3/R4 `links`, §9 (links with `rel="noopener noreferrer"`)
- **Scope:** `evidence-editor` for links only (no *Upload file*); send the **whole** `links` list with R3/R4 (no `keepEvidenceIds` — amended 2026-12-15 with T-22a); the missing-item text in `report-page.util.ts:111` becomes *at least one link* (mirror of T-22a; amended from *at least one evidence link*); the section shows the note *"Make sure each link can be opened by the ODS team and the stakeholders across the organization who will review this information."* (mockup `1797349256-bef7`); owner visual approval before commit.
- **Tests:** component specs (add/remove link, invalid URL message, locked state, link `rel`, missing-item text); `kpi-report-page.component.spec.ts:489` updated to the new text.
- **Falsifier:** drop `rel="noopener noreferrer"` → the link spec → red; keep the old missing-item text → the page spec → red.
- **Red run:** observed at baseline — `grep -c "file or link" …/report-page.util.ts` → `1`. Behavioral red predicted — greenfield artifact (observed in T-23).
- **Disqualifier:** a spec whose fixture URL is already valid cannot show the error path — one fixture is `ftp://…`.
- **Consumers:** `api.service` specs, `kpi-report-page.component.spec.ts`, `testing/mock-services.mock.ts` — green.
- **Review:** checklist — UI on a defined contract.
- **Done criteria:** specs green; lint green; owner saw it working.
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-24 — I3 Playwright, HITL, docs, opening rule
- **Status:** todo · **Size:** S · **Depends:** T-23
- **Requirements:** R-RPT-024 Details (the switch is not turned on in production before I3 is deployed there — hand-over); NFR-RPT-006 (evidence-link flows)
- **Design:** §11 (I3 may turn the switch on once deployed)
- **Scope:** Playwright: add link, remove link, submit with one link, submit without → the message; owner HITL on Dev; hand-over note naming the opening rule (D-14) and that file upload is parked (T-21). `docs/infrastructure.md` is **not** changed (SharePoint parked).
- **Tests:** the specs.
- **Falsifier:** expect the link's `href` to differ → red, quoted.
- **Red run:** predicted — greenfield artifact (observed in T-24).
- **Disqualifier:** as T-16.
- **Consumers:** none.
- **Review:** checklist — increment gate.
- **Done criteria:** specs green, red quoted; HITL quoted; **budget check** for I3.
- **Skills:** `angular-developer`

### Increment 4 — KPIs calculated from STAR (blocked on Q-13)

### T-25 — STAR source: schema, KPI setup field, registry
- **Status:** **blocked** — Q-13 (ODS via Manuel: which KPIs, which formulas). Design §7.3 is completed first, then this task is re-specified · **Size:** M · **Depends:** T-24, Q-13
- **Requirements:** R-RPT-025 Details + AC.1 (ODS editor sets and clears; other roles `403`; logged in change log; changing with submitted reports allowed)
- **Design:** §3.1 (`star_source`), §3.5 (`1797000000007`), §4 K5 `starSource`, §7.3 (registry); P-17
- **Scope:** migration + entity; K5 accepts `starSource` from the fixed list; change-log entry; KPI setup editor field; `StarSourceRegistry` shell.
- **Tests:** write spec (set, clear, unknown key `400`, non-ODS `403`, change-log row); client spec for the field.
- **Falsifier:** accept any string → an unknown key saves → red.
- **Red run:** predicted — greenfield artifact (observed in T-25).
- **Disqualifier:** n/a until Q-13 fixes the list.
- **Consumers:** K5 consumers of T-07 — green.
- **Review:** full.
- **Done criteria:** Q-13 answer recorded; specs green; falsifier executed.
- **Skills:** `nestjs-expert`, `angular-developer`

### T-26 — STAR value, supporting results, description-only submit, client
- **Status:** **blocked** — Q-13 · **Size:** L · **Depends:** T-25
- **Requirements:** R-RPT-026 Details + AC.1 (live value; *data as of*; read-only, "Achieved in STAR"; % per R-RPT-010; supporting results list with link; counts, formula, rule; *Auto · STAR*); R-RPT-027 Details + AC.1 (no value input, no evidence; description only); R-RPT-010 STAR row; R-RPT-011 STAR rule (count submitted descriptions); R-RPT-013 STAR chip; NFR-RPT-001 (STAR KPI ≤ 2 s); DC-9
- **Design:** §4 R9, §5.5 STAR row, §7.3; §17 A-18 (cite the `/result/:code` resolver), JD-W4 (R9 `404` on Draft)
- **Scope:** one class per confirmed source; R9; calculator STAR branch; `missingForSubmit` STAR case; client `star-results` and the chips.
- **Tests:** integration on a results fixture per source (DC-9); submit with/without description; client specs.
- **Falsifier:** count a non-counting status → the fixture's value changes → red.
- **Red run:** predicted — greenfield artifact (observed in T-26).
- **Disqualifier:** formula correctness against intent is not provable by tests — ODS confirms it (Q-13).
- **Consumers:** T-04 calculator spec — green.
- **Review:** full.
- **Done criteria:** specs green; ODS confirmation quoted; timing quoted; owner HITL.
- **Skills:** `nestjs-expert`, `angular-developer`, `tdd`

---

## 3. Coverage (scenario and clause granularity)

| Requirement clause | Task |
| --- | --- |
| R-RPT-001 *Publish a complete KPI* (200; AND IT MUST refuse incomplete even from the client) · AC.1 · AC.3 | T-07 (server), T-12 (button) |
| R-RPT-001 *Unpublish with reports* (409; BUT must NOT change status or reports) · AC.2 | T-07 (stub), T-08 (real count) |
| R-RPT-001 seeded Draft · carry forward Draft · AC.4 column/filter · change log | T-01, T-07, T-12 |
| R-RPT-002 *Closed reporting* (409; BUT ODS not refused) · AC.1 | T-06, T-10 |
| R-RPT-002 AC.2 (no restart) · AC.3 (missing → off + warning) | T-03 |
| R-RPT-002 banner + read-only forms | T-14, T-15 |
| R-RPT-003 AC.1 / AC.2 write half | T-06 |
| R-RPT-003 AC.1 / AC.2 read half · year strip | T-09, T-14 |
| R-RPT-004 *Not a member* (403; BUT reads allowed) · AC.1 · AC.3 | T-05, T-06, T-10 |
| R-RPT-004 AC.2 (reads for anyone, unauthenticated fails) | T-09, T-10 |
| R-RPT-005 *Save an empty draft* (Draft; AND IT MUST not count) · AC.1 (concurrent) · AC.2 | T-06 (+ T-04 for "not count") |
| R-RPT-005 `409` → Reload alert | T-15 |
| R-RPT-006 AC.1 | T-04 (rules), T-06 (`400`), T-15 (inputs) |
| R-RPT-007 *Missing items* (400; BUT status unchanged) · AC.1 | T-04, T-06, T-15 |
| R-RPT-007 AC.2 (Submitted, locked summary, banner, *Just updated*, totals) | T-06, T-14, T-15, T-16 |
| R-RPT-007 evidence clause | T-22 |
| R-RPT-008 *Admin edits a submitted report* (stays Submitted; AND IT MUST record history) · AC.1 · AC.2 · AC.3 | T-06 (server), T-15 (UI) |
| R-RPT-009 AC.1 | T-06; entries T-17; evidence T-22 |
| R-RPT-010 *Drafts never count* (BUT POD's 5 nowhere) · AC.1 · AC.2 · AC.4 | T-04 (calc), T-03 (attributes), T-09 (tiles, dashboard) |
| R-RPT-010 AC.3 (same numbers) | T-09 |
| R-RPT-011 AC.1 | T-04; STAR T-26 |
| R-RPT-012 scenario (AND IT MUST list KPI-017 read-only) · AC.1 · AC.2 · AC.3 | T-09 (data), T-14 (UI), T-16 (e2e) |
| R-RPT-013 AC.1 | T-09, T-15 |
| R-RPT-014 AC.1 | T-09, T-15 |
| R-RPT-015 AC.1 | T-09, T-15; *Shared with* T-19; evidence T-23 |
| R-RPT-016 AC.1 | T-07 (port), T-08 (real lookup) |
| R-RPT-017 AC.1 first clause · second clause | T-08 · T-17 |
| R-RPT-018 AC.1 | T-09 |
| R-RPT-019 AC.1 · badge | T-13 (+ data T-09) |
| R-RPT-020 *Two shared entries* (BUT own unit not pickable) · AC.1 · AC.2 | T-17 (server), T-19 (UI) |
| R-RPT-021 AC.1 · AC.2 | T-18, T-19, T-20 |
| R-RPT-022 *Africa sees…* (AND IT MUST NOT add 4) · *Warning…* (BUT value not reduced) · AC.1 · AC.2 | T-18, T-17 (plain sum), T-19 |
| R-RPT-023 AC.1 · AC.2 (deferred with T-21) | T-22, T-23 · parked |
| R-RPT-024 AC.1 · opening rule | T-22 · T-24 |
| R-RPT-025 AC.1 | T-25 |
| R-RPT-026 AC.1 · R-RPT-027 AC.1 | T-26 |
| NFR-RPT-001 | T-16; STAR T-26 |
| NFR-RPT-002 | T-05, T-10, T-22 (T-21 parked) |
| NFR-RPT-003 | T-02, T-06 |
| NFR-RPT-004 | T-11, T-16, T-20 (+ human checks at each HITL) |
| NFR-RPT-005 | T-12, T-13 (tokens, contrast), owner pass at T-16/T-20/T-24 |
| NFR-RPT-006 | T-11, T-16, T-20, T-24 |

**Defect classes (requirements §7) → gate task:** DC-1 T-04 · DC-2 T-05/T-06/T-10 · DC-3 T-05/T-09/T-18 · DC-4 T-16 (+ owner) · DC-5 T-16 (+ human) · DC-6 T-10 build red-once, client `tsc` per task · DC-7 T-01/T-02/T-03 · DC-8 T-03 · DC-9 T-26 (+ ODS) · DC-10 T-22 links half (+ Dev HITL T-24); storage half parked with T-21 · DC-11 owner pass (accepted).

---

## 4. Risks and blockers

| # | Date | Risk / blocker | Mitigation | Owner | Status |
| --- | --- | --- | --- | --- | --- |
| RB-1 | 2026-12-10 | P-19: directors' and delegates' carnets may not match `sec_users.carnet` → nobody can write | T-05 first step counts matches on Dev; Pivot if 0 | T-05 / owner | open |
| RB-2 | 2026-12-10 | P-18: no Graph app registration or network reach → I3 has no storage | T-21 first step; CGIAR IT request raised early (can start during I1) | owner / CGIAR IT | **moot 2026-12-15** — file upload parked (Héctor), I3 is links only |
| RB-3 | 2026-12-10 | P-24: Playwright cannot sign in through SSO → DC-4/DC-5 fall back to human checks | T-11 first step chooses `storageState` or `/api` stubs | T-11 / owner | open |
| RB-4 | 2026-12-10 | No virus scan on uploaded evidence (A-12) | Type + signature checks, download as attachment with `nosniff`, auth-only reads; accepted for 2026 | owner | accepted |
| RB-5 | 2026-12-10 | Q-13 open → I4 cannot be designed | T-25/T-26 blocked; I1–I3 ship without it | Manuel / ODS | open |
| RB-6 | 2026-12-10 | After I1 deploys, every 2026 KPI-year is Draft until ODS publishes them | Hand-over note in T-16 | owner | open |

---

## 5. Done definition

- [ ] All `T-NN` tasks `done` (T-25/T-26 may close the spec as `blocked` only with the owner's decision).
- [ ] Someone exercised each increment in the running product **before** `/akili-validate` (KZ-007): HITL in T-16, T-20, T-24.
- [ ] All requirement ACs checked; coverage thresholds green (server 60%; client 40/20/45/30).
- [ ] Swagger documents every new endpoint.
- [ ] Rollout note in place: switch stays off until I3 is deployed (D-14); ODS publishes the 2026 KPI-years.
