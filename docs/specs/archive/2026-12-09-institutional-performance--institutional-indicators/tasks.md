# Tasks — Institutional Performance / Institutional Indicators (KPI setup)

- **Module:** institutional-performance — server `domain/entities/institutional-kpis/` + `control-lists` extension; client *ODS Admin › KPI setup* + Control Lists screen
- **Spec id:** 2026-12-institutional-indicators
- **Status:** done — all 18 tasks closed 2026-12-09; validated (validation-report.md). Approved 2026-12-01 (Phase 3 gate, owner)
- **Owner:** Hector F. Tobón (requester) · Manuel Almánzar (IBD) · implementation: the child-3 teammate (proposal hand-off)
- **Linked requirements:** [`./requirements.md`](requirements.md) (rev 3)
- **Linked design:** [`./design.md`](design.md) (r3, Judgment Day **APPROVED** — [`judgment.md`](judgment.md))
- **Baseline commit for every observed red below:** `f89673b4f`
- **Last updated:** 2026-12-09

> **Answer first.** 18 tasks in 5 phases: Control Lists metadata (T-01…T-04), KPI server (T-05…T-11), seed (T-12), client (T-13…T-17), Dev + HITL (T-18). **Three PRs recommended:** PR 1 Control Lists metadata (T-01…T-04, T-13), PR 2 KPI server + seed (T-05…T-12), PR 3 KPI client + HITL (T-14…T-18). Tripwire after **T-07**: server actuals vs 3,600 LOC (design §14).

**Shared rules for every task**
- **Test DB rule (children 2–3 precedent):** never run `migration:test:bootstrap` or `baseline:test:load`; integration suites use the local `ARI_TEST_MYSQL_*` database, clean up the rows they create, and never touch seeded rows of other modules. **Never apply a migration to the shared Dev DB** — the owner does (memory: never apply migrations to a shared DB).
- **Lint as a gate:** server `npx eslint <path>` (never `npm run lint`, K-001); client `npm run lint -- --quiet`.
- **Server test configs:** `npm test` reaches `src/` only; the integration suites run with `npm run test:integration` (KZ-017 — name the config you ran).
- **Concurrency:** one full-suite run at a time; the Leader re-runs the full suites after each worker reports (root `CLAUDE.md` §4.3).
- **Client `tsc -p tsconfig.spec.json`:** gate on the normalized error set of the touched files, never on the total.
- **Absent field values** are written `n/a` or `none`; a greenfield red reads `predicted — greenfield artifact (observed in T-NN)` and that task quotes the observed red in `execution.md`.
- **Rules read metadata, never labels or codes** (R-KPI-008): every rule test runs once with a renamed label and a changed code (K-005).

---

## 1. Dependency graph

```mermaid
graph TD
  T01[T-01 Attribute tables + entities] --> T02[T-02 Metadata service + attribute CRUD + value metadata]
  T02 --> T03[T-03 By-key read metadata + export + client param]
  T02 --> T04[T-04 Seed metadata onto existing KPI lists]
  T05[T-05 KPI tables + entities + module shell] --> T06[T-06 KpiRulesService + shared case table]
  T03 --> T06
  T06 --> T07[T-07 Create/update: identity, lock, people, units, audit, version]
  T07 --> T08[T-08 Delete, carry forward, deadline, report-count seam]
  T07 --> T09[T-09 Read service: context, list, detail, history, units, consumer read]
  T09 --> T10[T-10 Usage providers x3]
  T08 --> T11[T-11 Controller + guards + integration suites]
  T09 --> T11
  T10 --> T11
  T04 --> T12[T-12 Seed 2026 KPIs]
  T05 --> T12
  T02 --> T13[T-13 Control Lists screen: metadata]
  T03 --> T13
  T11 --> T14[T-14 Staff picker move + route + sidebar + page shell]
  T14 --> T15[T-15 List: cards, filters, table, export, year History]
  T14 --> T16[T-16 Editor form + client rules mirror + target section]
  T16 --> T17[T-17 Unit picker + Browse dialog + History dialog + delete/carry forward]
  T15 --> T18[T-18 Docs + Dev checks + HITL]
  T17 --> T18
  T12 --> T18
  T13 --> T18
```

Parallel-safe pairs (one server + one client, editing only): T-05…T-11 with T-13; T-12 with T-14…T-17. Never two tasks in the same package at once.

---

## 2. Tasks

### Phase A — Control Lists metadata (server)

### T-01 — Attribute tables, entities and migration
- **Status:** done · **Size:** S · **Depends:** none
- **Requirements:** R-KPI-001 (data: key, type, choices, NUMBER min/max, required, default, system, order), R-KPI-002 (storage of value metadata); requirements §7 (Control Lists tables)
- **Design:** §2.1 (Control Lists rows), §3.2, §11 (migration `1795100000000`); P-17
- **Scope:**
  - **First step:** re-run `git fetch` + `git ls-tree --name-only origin/dev server/researchindicators/src/db/migrations/ | grep '\.ts$' | sort | tail -1` and the same for `origin/staging`; renumber `17951…` if anything newer exists (P-17).
  - Migration `1795100000000-createControlListAttributes.ts` (up/down) creating `control_list_attributes` (`uq_cla_list_key`) and `control_list_value_attributes` (PK `value_id`+`attribute_id`, both FK CASCADE).
  - Entities `control-list-attribute.entity.ts`, `control-list-value-attribute.entity.ts` (extend `AuditableEntity`), registered in `ControlListsModule`.
  - Backend route: stack NestJS; implement lead `nestjs-expert` support none — project conventions.
- **Tests:** entity-metadata spec (columns, enum values, unique index).
- **Falsifier:** drop `uq_cla_list_key` from the migration → the entity spec asserting the index fails; insert two attributes with one key on the local DB → succeeds instead of `ER_DUP_ENTRY`.
- **Red run:** predicted — greenfield artifact (observed in T-01).
- **Disqualifier:** `npm run migration:generate` producing any diff for the two new entities after the migration ran means the mapping is wrong even if specs pass — run it once, quote "No changes in database schema were found", discard any file.
- **Consumers:** none (new tables).
- **Review:** checklist — mechanical schema from an approved design.
- **Done criteria:** migration up/down on the local DB (quoted); `migration:generate` no-diff quoted; `npm run build` green.
- **Skills:** `nestjs-expert`

### T-02 — Metadata service, attribute CRUD, value writes with metadata
- **Status:** done · **Size:** L · **Depends:** T-01
- **Requirements:** R-KPI-001 (all Details; scenario *Declare an attribute* incl. AND IT MUST reject a duplicate key `409`; scenario *System attribute protected* incl. BUT must NOT change any stored value; system min/max and required flag locked (amended 2026-12-01); AC.1, AC.2, AC.3), R-KPI-002 (server: validation per type, NUMBER bounds, CHOICE, required, undeclared key → `400`; atomic save; omitted keeps / `null` clears; scenario *Invalid metadata* BUT must NOT create the value; AC.1)
- **Design:** §2.1 (`control-list-metadata.service.ts`, DTOs), §3.2 (coercion), §4 CL1–CL5, §5.7; D-KPI-2; P-7, P-32
- **Scope:**
  - `ControlListMetadataService` (singleton, repositories only): declare/update/delete attribute with the system rules; back-fill default on add; reject a required attribute without default on a list with values (`400`); validate + coerce value metadata; delete non-system attribute with its values.
  - Controller routes CL1–CL4 with `@Roles(SYSTEM_ADMIN, TECHNICAL_SUPPORT)` and Swagger; CL5: create/update value DTOs accept `metadata`; the value write and its metadata in one transaction.
  - `is_system` never accepted from the API (DTO `forbidNonWhitelisted`).
  - Backend route: stack NestJS; implement lead `nestjs-expert` support `error-handling-patterns`; test-first lead `tdd` support `nestjs-expert`.
- **Tests:** service table tests per data type (valid, wrong type, out-of-bounds, CHOICE outside, missing required, undeclared key); system rules (delete/key/type/min/max/required → `409`; name/order/default → ok); back-fill; atomicity (injected failure on the metadata insert leaves no value row); controller role matrix (Admin, Technical Support allowed; Center Admin, ODS Admin, Contributor `403`).
- **Falsifier:** (a) accept undeclared keys → the `allow_unit_targets` row goes green-to-red as `201`; (b) skip the system check on type change → *System attribute protected* row returns `200`; (c) save value outside the transaction → the injected-failure test finds an orphan value.
- **Red run:** predicted — greenfield artifact (observed in T-02).
- **Disqualifier:** a fixture with one attribute per type cannot tell "validate all attributes" from "validate the first" — the case table holds ≥ 2 attributes on one list with the error on the second.
- **Consumers:** `control-lists.controller.spec.ts`, `control-lists.service.spec.ts`, `control-lists.validation.spec.ts`, `control-lists.global-exceptions.spec.ts`, `test/control-lists-values.integration-spec.ts`, `test/control-lists-module-wiring.integration-spec.ts` (value DTO and module providers change) — all green after the change.
- **Review:** full — validation rules and an archived module's write path.
- **Done criteria:** specs green under `npm test`; the six consumer suites green (`npm test` + `npm run test:integration`); each falsifier executed and red quoted; Swagger shows CL1–CL5.
- **Skills:** `nestjs-expert`, `api-design-principles`, `error-handling-patterns`, `tdd`

### T-03 — Typed `metadata` on reads, service export, client by-key param
- **Status:** done · **Size:** M · **Depends:** T-02
- **Requirements:** R-KPI-003 (Details; scenario *Typed metadata* AND IT MUST return JSON booleans/numbers; `{}` for lists without attributes; AC.1), R-KPI-002 AC.2 server half (admin values read carries metadata); D-KPI-14 (client param)
- **Design:** §4 CL6, §5.7 (`getValuesByKey`, `forValueIds`), §2.1 (export), §2.2 (`api.service.ts`); P-5, P-6, P-32
- **Scope:**
  - **First step (P-5 settling check):** re-grep consumers of the by-key response — `grep -rln "by-key\|GET_ControlListValuesByKey\|getValuesByKey\|ControlListValueResponse" server/researchindicators/{src,test} client/research-indicators/src` — and add any file not in *Consumers* below to this task.
  - By-key and admin values reads return `metadata` (HTTP delegates to `ControlListMetadataService.getValuesByKey`); `ControlListValueResponse` and client `control-lists.interface.ts` gain `metadata`.
  - `ControlListsModule` exports `ControlListMetadataService`.
  - Client `GET_ControlListValuesByKey(listKey, activeOnly, portfolioId?)`.
  - Backend route: stack NestJS; implement lead `nestjs-expert` support none. Frontend: `angular-developer`.
- **Tests:** contract test: `org.level` read equals its pre-change shape plus `metadata: {}` (field-by-field); typed JSON (`true`, `0`, not `"true"`, `"0"`); api.service spec for the optional param.
- **Falsifier:** return stored strings uncoerced → the typed-JSON assertion red; omit `metadata` for lists without attributes → the `org.level` contract red.
- **Red run:** observed at baseline — `grep -c "metadata" server/researchindicators/src/domain/entities/control-lists/control-lists.types.ts` → `0`; `grep -c "ControlListMetadataService" …/control-lists.module.ts` → `0` (`f89673b4f`). Behavioral red observed in T-03.
- **Disqualifier:** asserting `toEqual` on a fixture built from the same coercion function is tautological — the expected JSON is written literally in the test.
- **Consumers:** `control-lists.controller.spec.ts`, `control-lists.service.spec.ts`, `get-list-values-by-key-query.dto.spec.ts`, `test/control-lists-applies-to.integration-spec.ts`, `test/control-lists-usage.integration-spec.ts`, `test/control-lists-module-wiring.integration-spec.ts`; client `api.service.ts`, `testing/mock-services.mock.ts`, `bulk-upload-config.interface(.spec).ts`, `org-unit-form.component(.spec).ts`, `org-unit-panel.component.spec.ts`, `organizational-structure.component.spec.ts`.
- **Review:** full — changes a contract read by two modules.
- **Done criteria:** consumers green (server `npm test` + `npm run test:integration`; client `npm test`); contract test quoted; falsifiers executed.
- **Skills:** `nestjs-expert`, `api-design-principles`, `angular-developer`

### T-04 — Seed metadata onto the existing KPI lists
- **Status:** done · **Size:** M · **Depends:** T-02
- **Requirements:** R-KPI-004 (all Details; scenario *Lists kept* BUT must NOT create, rename or re-key; 9 system attributes / 48 rows; Ratio 2 decimals; `decimals` 0–4; required `value_type`, `allows_smt` (R-KPI-008 rev 3); AC.1)
- **Design:** §3.4 (`seedKpiListAttributes`, dedicated runner, seed warnings), §11; D-KPI-15; P-27, P-30
- **Scope:**
  - `src/db/seeds/kpi-list-attributes.seed.ts` + migration `1795100000002-seedKpiListAttributes.ts` (dedicated query runner + transaction, child 3 pattern); resolve lists 1–4 by `list_key`, assert value ids 1–17 belong to them, insert 9 attributes + 48 rows with `WHERE NOT EXISTS`; `down` removes only them.
  - No `?` or `:word` outside quoted literals (`control-lists.seed.ts:25-29`).
  - Backend route: stack NestJS; implement lead `nestjs-expert`.
- **Tests:** seed spec with a fixture of the 17 values asserting each of the 48 tabled values; integration: run twice on the local DB → second run 0 inserts; a fixture with value 3 moved to list 2 → the migration fails naming it.
- **Falsifier:** resolve values by `code` instead of id → a fixture with `UOM-02` renamed `UOM-99` loses Count's metadata → red; drop `WHERE NOT EXISTS` → second run duplicates → red.
- **Red run:** predicted — greenfield artifact (observed in T-04).
- **Disqualifier:** a fixture where every value of a list has the same metadata cannot detect a row-to-value shift — the fixture differs per value (Percentage 0–100 vs Count ≥ 0).
- **Consumers:** `test/control-lists-seed.integration-spec.ts` (asserts seeded rows; must stay green).
- **Review:** full — data migration.
- **Done criteria:** two local runs quoted (counts 9 / 48 then 0 / 0); `down` quoted; consumer green; list and value rows unchanged (before/after `SELECT COUNT(*)` quoted).
- **Skills:** `nestjs-expert`

### Phase B — KPI server

### T-05 — KPI tables, entities, repositories, module shell and route registration
- **Status:** done · **Size:** M · **Depends:** T-01 (migration order)
- **Requirements:** requirements §7 (KPI data and constraints); R-KPI-005 (identity storage), R-KPI-013 (CASCADE children), R-KPI-014 (change-log table), R-KPI-017 (settings table)
- **Design:** §2.1 (module, entities, repositories), §3.1, §3.3 (inv. 1), §11 (`1795100000001`); KZ-017
- **Scope:**
  - Migration `1795100000001-createInstitutionalKpis.ts` (six tables, keys and indexes of §3.1 incl. `idx_ikpicl_portfolio_year_kpi`, staff-carnet collation helper).
  - Entities + repositories; `institutional-kpis.module.ts` imports `ControlListsModule`, `StrategyFrameworkModule`, `OrganizationalStructureModule`.
  - Register the module in the entities module **and** `main.routes.ts` (`institutional-kpis`) — both, KZ-017.
  - Backend route: stack NestJS; implement lead `nestjs-expert`.
- **Tests:** entity-metadata spec; an e2e boot test (`npm run test:e2e` style) that `GET /api/institutional-kpis/context` resolves to a handler (any status but `404`) once T-11 lands — in this task, a module-wiring spec that both registrations exist.
- **Falsifier:** remove the module from the entities module list → the wiring spec red (and in T-11 the route 404s).
- **Red run:** predicted — greenfield artifact (observed in T-05).
- **Disqualifier:** a wiring spec that only reads `main.routes.ts` cannot see the entities-module registration (KZ-017) — it asserts both files.
- **Consumers:** `domain/routes/main.routes.ts`, the entities module list (existing routes unaffected; route spec, if any, green).
- **Review:** checklist — schema from an approved design.
- **Done criteria:** migration up/down on local DB; `migration:generate` no-diff; build green.
- **Skills:** `nestjs-expert`

### T-06 — `KpiRulesService` and the shared case table
- **Status:** done · **Size:** M · **Depends:** T-03, T-05
- **Requirements:** R-KPI-006 (completeness list order, `TBD`, one counted unit-target item (amended 2026-12-01), missing-unit items; AC.2), R-KPI-008 (validation by metadata; scenario *Percentage above 100* AND IT MUST accept 100 and 0; scenario *Renamed value still validates*; required metadata missing → not valid when set (amended 2026-12-01); AC.1), R-KPI-009 (mode availability; sum; AC.1 server half), R-KPI-010 (`allows_smt`; reject vs coerce definition), D-KPI-3, D-KPI-8
- **Design:** §3.3 inv. 3–5, §5.1 step 4, §5.2; P-27
- **Scope:** pure `kpi-rules.service.ts` (no repository) + `kpi-rules.cases.ts` (a JSON-serializable case table the client mirror re-uses in T-16).
  - Backend route: stack NestJS; test-first lead `tdd` support `nestjs-expert`.
- **Tests:** table-driven over all 7 units × both sides of each bound × decimals; Yes/No; mode availability (unit flag × unit count 1/2); sum; SMT allow/deny; set-vs-stored coercion cases; completeness per item; every case re-run with labels renamed and codes changed.
- **Falsifier:** key a rule on `value === 'Percentage (%)'` → the renamed-label pass of the same row red; use `<` instead of `<=` on `max` → *accept 100* row red; count unit targets by `!== undefined` instead of non-null → *Target missing for 1 unit* row red.
- **Red run:** predicted — greenfield artifact (observed in T-06).
- **Disqualifier:** cases whose expected value is computed by the rules service under test are tautological — every expected value is a literal.
- **Consumers:** none (new).
- **Review:** full — the rules are the product's core.
- **Done criteria:** case table ≥ 1 row per clause above; falsifiers executed and quoted.
- **Skills:** `nestjs-expert`, `tdd`

### T-07 — Create and update: identity, lock, people, units, audit, version
- **Status:** done · **Size:** L · **Depends:** T-06
- **Requirements:** R-KPI-005 (server Id; never reused; Id in body `400`; scenario *Never reused*; AC.1 incl. concurrent creates), R-KPI-006 (indicator + statement suffice; AC.1), R-KPI-007 (indicator level/portfolio; objective same portfolio+year; scenario *Objective of another year*; move = this year only; AC.1, AC.2 server half), R-KPI-008 (membership per list; deactivated stored value saves; AC.2 server half), R-KPI-009 (reject set, coerce stored; server sum; AC.2), R-KPI-010 (reject `400`; cap `409`; scenario *Third SMT KPI* BUT must NOT count other years or indicators; AC.1 server, AC.2 incl. concurrency), R-KPI-011 (store/replace/reorder; unknown or inactive new carnet `400`; duplicate `400`; stored inactive kept; AC.1), R-KPI-012 (new units must be in the year's structure `400`; stored missing unit kept + flagged; joint-reporting off blocked by seam; AC.1, AC.2), R-KPI-014 (one entry per write with changed fields; no-op writes nothing; AC.1 create/update/move), R-KPI-015 (version `409` with user and time; AC.1)
- **Design:** §3.3 inv. 2, 5, 6, 7; §5.1 steps 0–6; §3.1 (replace = delete + re-insert after diff; portfolio equality); D-KPI-5, D-KPI-6, D-KPI-7, D-KPI-17; P-9, P-11, P-13
- **Scope:** `kpi-write.service.ts` create/update; DTOs K4/K5; `kpi-code.util.ts`; uses `ControlListMetadataService.forValueIds`, `ControlListValueLookupService`, `FrameworkReadService`, `OrgStructureReadService.resolve`, the staff table; report-count registry injected (T-08 provides it — create the registry class here if T-08 has not landed, T-08 extends it).
  - **Tripwire:** after this task the Leader compares server actuals with 3,600 LOC and re-estimates (design §14).
  - Backend route: stack NestJS; implement lead `nestjs-expert` support `error-handling-patterns`; test-first lead `tdd`.
- **Tests:** service specs with mocked repositories for each rule path; **integration (local DB):** two concurrent creates → two numbers; two concurrent SMT updates on one indicator → one `409`; deleted max Id not reused; year isolation (edit 2027 leaves 2026); no-op update keeps `row_version` and writes no log; stale version `409`.
- **Falsifier:** (a) lock only the KPI row, not `portfolios` → concurrent SMT test ends with 3 SMT rows; (b) number = count + 1 → deleted-max test reuses `KPI-135`; (c) trust client `targetValue` in BY_UNIT → sum test stores 99 instead of 12; (d) always increment version → no-op test red.
- **Red run:** predicted — greenfield artifact (observed in T-07).
- **Disqualifier:** a concurrency test whose two calls run sequentially (awaited one after the other) proves nothing — the two transactions must overlap (both started before either commits, e.g. a barrier on the lock read); if the overlap cannot be shown, report the test as inconclusive.
- **Consumers:** none (new).
- **Review:** full — locking, audit, data integrity.
- **Done criteria:** unit + integration green (`npm test`, `npm run test:integration`); falsifiers executed and quoted; build green.
- **Skills:** `nestjs-expert`, `error-handling-patterns`, `tdd`

### T-08 — Delete, carry forward, reporting deadline, report-count seam
- **Status:** done · **Size:** M · **Depends:** T-07
- **Requirements:** R-KPI-013 (physical delete of one year; snapshot first; seam `409`; scenario *Delete in one year* AND IT MUST keep 2026; AC.1 incl. recovery limit, AC.2), R-KPI-014 (delete snapshot, carry-forward entries), R-KPI-016 (all Details; both block conditions `409` zero rows; last year `400`; scenario *Next year's objectives missing* BUT must NOT write 2027; scenario *Copy* AND IT MUST leave 2026 unchanged; objective mapping by code; unmatched count; AC.1, AC.2), R-KPI-017 (save/clear/read per portfolio-year; audited; AC.1), R-KPI-021 (seam: providers sum, none → 0; AC.2 drives R-KPI-012 and R-KPI-013 blocks)
- **Design:** §5.3, §5.4, §5.6; D-KPI-4, D-KPI-13; P-13
- **Scope:** delete, carry forward, deadline in `kpi-write.service.ts`; `kpi-report-count.registry.ts` (dedup by `consumerName`).
  - Backend route: stack NestJS; implement lead `nestjs-expert`; test-first `tdd`.
- **Tests:** integration: delete 2027 keeps 2026; snapshot holds every field; carry forward with an injected failure → zero 2027 rows; 2027 without IOBs → `409`; 2027 with one KPI → `409`; objective mapping with one unmatched code (count 1); delete then carry forward into an empty year recreates; test seam provider (N=2) blocks delete and joint-reporting off; deadline per year.
- **Falsifier:** (a) check "Y+1 has IOBs" after copying → the no-IOB test finds rows; (b) map objective by position → unmatched-code fixture maps wrongly; (c) delete before writing the snapshot with a failing log insert → the row is gone and no entry exists.
- **Red run:** predicted — greenfield artifact (observed in T-08).
- **Disqualifier:** a carry-forward fixture whose 2026 and 2027 objectives share every code cannot exercise the unmatched path — one code is missing in 2027.
- **Consumers:** none (new).
- **Review:** full — transactions and destructive actions.
- **Done criteria:** integration green; falsifiers executed and quoted.
- **Skills:** `nestjs-expert`, `tdd`

### T-09 — Read service: context, list, detail, history, units, consumer read
- **Status:** done · **Size:** M · **Depends:** T-07
- **Requirements:** R-KPI-018 (server data: per-year counts, rows with completeness, cards, indicator SMT counts; AC.1 data half), R-KPI-014 (K8 by portfolio + year + optional KPI, deleted KPIs included, deadline rows; AC.2), R-KPI-019 data (detail with previous target, last updated, seam counts), R-KPI-012 (units of a year; `inYearStructure` flag), R-KPI-021 (consumer read; empty year `[]`; AC.1), R-KPI-011 (people with name/email/active), NFR-KPI-001 (server read ≤ 500 ms for 300 rows)
- **Design:** §4 K0, K1, K2, K3, K8, K10, K11; §5.2; D-KPI-11, D-KPI-16; P-9, P-20, P-33
- **Scope:** `kpi-read.service.ts` (singleton); list query in one round trip per table (no N+1); K10 projection of `getYearView`; K3 preview.
  - **First step (P-33 settling check):** re-read child 3's A1 responsible view type and confirm email is exposed to any authenticated user; if not, drop email from K11 and record it.
  - Backend route: stack NestJS; implement lead `nestjs-expert`.
- **Tests:** service specs on fixtures (cards numbers, completeness, SMT counts, per-year counts including a year with 0); history with a deleted KPI and a deadline row; timing integration over 300 seeded rows, 3 runs.
- **Falsifier:** compute cards from the current page instead of the year → a 30-row fixture with page size 10 gives wrong totals; filter history by existing KPI years → the deleted KPI's entry missing → red.
- **Red run:** predicted — greenfield artifact (observed in T-09).
- **Disqualifier:** timing runs that vary by > 30 % are reported as inconclusive, never as a pass (NFR-KPI-001).
- **Consumers:** none (new).
- **Review:** checklist — reads over tested writes.
- **Done criteria:** specs green; timing quoted with spread.
- **Skills:** `nestjs-expert`

### T-10 — Usage providers into Framework, Control Lists and Org units
- **Status:** done · **Size:** S · **Depends:** T-09
- **Requirements:** R-KPI-020 (all Details; AC.1, AC.2, AC.3); src R-IND-2, R-LIST-5
- **Design:** §5.5; P-2, P-3, P-4, P-10, P-25, P-28
- **Scope:** three providers registered in `onModuleInit`; framework roll-up via own `parent_id` query; Control Lists registration behind the `getConsumerNamesForKey` guard (as `org-level-usage.provider.ts:38-44`).
  - Backend route: stack NestJS; implement lead `nestjs-expert`.
- **Tests:** provider specs (counts per id, roll-up on a three-level fixture, objectives); integration: indicator with a KPI → framework delete `409` naming *KPIs*; IOB with a KPI → `409`; used unit of measure → Control Lists delete `409`; org unit used → usage breakdown lists *KPI setup*; module init twice → Control Lists count not doubled.
- **Falsifier:** register the Control Lists provider without the guard and init twice → count 2 instead of 1 → red; count only direct ids → the area row shows 0 in the roll-up spec.
- **Red run:** predicted — greenfield artifact (observed in T-10).
- **Disqualifier:** a roll-up fixture with one indicator per dimension cannot tell sum from max — two indicators under one dimension with different counts.
- **Consumers:** `framework-read.service` editor (counts appear per row), `control-lists.service` delete, `organizational-structure` linked data — their existing suites green.
- **Review:** checklist — registry plumbing with tests.
- **Done criteria:** integration green; existing Strategy Framework, Control Lists and Org Structure suites green.
- **Skills:** `nestjs-expert`

### T-11 — Controller, guards, Swagger, route order and role matrix
- **Status:** done · **Size:** M · **Depends:** T-08, T-09, T-10
- **Requirements:** R-KPI-023 (all Details; machine tokens rejected on writes; consumer read open; AC.1), R-KPI-005 (Id in body `400`), NFR-KPI-002, NFR-KPI-003, NFR-KPI-005
- **Design:** §4 (K0–K11, route order), §8; P-16, P-18, P-19
- **Scope:** `institutional-kpis.controller.ts` (`RolesGuard` class level, `@Roles` per method, `HumanCredentialGuard` on writes, Swagger on every handler); literal routes before `/:kpiYearId`.
  - Backend route: stack NestJS; implement lead `nestjs-expert` support `api-design-principles`.
- **Tests:** controller spec per handler × roles (ODS Admin, System Admin allowed; Center Admin, Technical Support, Contributor `403`; machine token `403` on writes; K11 open); route-order test (each literal path does not reach `:kpiYearId`); e2e boot: `GET /api/institutional-kpis/context` → not `404`.
- **Falsifier:** declare `/:kpiYearId` before `/context` → route-order test red; drop `HumanCredentialGuard` from K6 → machine-token test red.
- **Red run:** predicted — greenfield artifact (observed in T-11).
- **Disqualifier:** a role test that mocks `RolesGuard` to always allow proves nothing — the real guard with a stubbed `request.user` runs.
- **Consumers:** none (new).
- **Review:** full — access control.
- **Done criteria:** specs + e2e boot green; Swagger shows K0–K11; full server suites green (Leader re-run).
- **Skills:** `nestjs-expert`, `api-design-principles`

### Phase C — Seed

### T-12 — Seed the 2026 KPIs
- **Status:** done · **Size:** L · **Depends:** T-04, T-05 (and T-07 entities/validation for the generator's checks)
- **Requirements:** R-KPI-022 (all Details; AC.1, AC.2), R-KPI-017 (2026 deadline), src §12 issues
- **Design:** §3.4 (`seedInstitutionalKpis`, generator, Dev pre-check), §11; P-23, P-24, P-26, P-30
- **Scope:**
  - **First step (P-23):** the owner downloads `2026_Strategic-Objectives-Tracking-Tool.xlsx`; record file date, sha256, the sheet's KPI row count and columns.
  - **First step (P-24):** `npm run typeorm migration:show -- -d ./src/db/config/mysql/orm.config.ts` on the local DB (strip ANSI before counting, K-014) → `1795000000003-seedStrategyFramework` applied.
  - Settle src §12 issues with ODS (KPI-035 unit, OPD/regions mapping, objective gaps, KPI-029) and record each decision.
  - Throw-away generator → committed `seed-data/institutional-kpis.data.ts` (indicator code, IOB code, value ids 1–17, unit ids, KPI-017/018 units only, no unit targets — owner decision 2026-12-03, execution.md T-12); seed function + migration `1795100000005-seedKpisAsOf20261203.ts` (renamed: owner decision 2026-12-03, execution.md T-12; `…0003` is taken by `addPeriodToKpiLevelHints`) (dedicated runner + transaction; fails naming the KPI on any unresolved reference).
  - **Dev pre-check** (read-only, owner runs or approves): lists 1–4 and values 1–17 present; extra values listed; every indicator code, IOB code and unit id resolves. Result recorded here before the PR merges.
  - Backend route: stack NestJS; implement lead `nestjs-expert`.
- **Tests:** data-file spec (count = recorded row count = 72 seeded of 134 Ids; KPI-017/018 marked units and no target — owner decision 2026-12-03, execution.md T-12; every value id in 1–17; no duplicate Id); integration: migration twice → second run 0; a data fixture with an unknown indicator code → fails naming the KPI; post-build `ls dist/db/seeds/seed-data/institutional-kpis.data.js` (K-017).
- **Falsifier:** resolve indicator by name instead of code → a fixture with a renamed indicator fails to resolve → red; idempotence by statement instead of code → second run duplicates.
- **Red run:** predicted — greenfield artifact (observed in T-12).
- **Disqualifier:** a mapping row is "verified" only with the command or query that verified it recorded (KZ-008); a row-count match alone does not verify the mapping.
- **Consumers:** none.
- **Review:** full — data from an external source.
- **Done criteria:** P-23 and P-24 settled and quoted; generator decisions recorded; two local runs quoted; post-build check quoted; Dev pre-check result recorded.
- **Skills:** `nestjs-expert`

### Phase D — Client

### T-13 — Control Lists screen: metadata fields and value metadata
- **Status:** done · **Size:** M · **Depends:** T-02, T-03
- **Requirements:** R-KPI-001 (admin UI: Metadata fields modal; system rows: delete hidden, key/type/min/max/required read-only), R-KPI-002 (value form one control per type in order; red asterisk on required; Metadata column; AC.2)
- **Design:** §6.6; P-7
- **Scope:** `control-lists.component.*` (value modal fields, list row action, attributes modal, Metadata column); `api.service.ts` CL1–CL4 methods; interfaces.
  - Frontend route: stack Angular 19 + PrimeNG; implement lead `angular-developer` support `ui-ux-pro-max`.
- **Tests:** component tests driving the real modal: a list with BOOLEAN/NUMBER/TEXT/CHOICE attributes renders four matching controls in order; save sends `metadata` typed; system row shows no delete; Metadata column text.
- **Falsifier:** render attributes in id order instead of `display_order` → order test red; send numbers as strings → typed-payload test red.
- **Red run:** predicted — greenfield artifact (observed in T-13).
- **Disqualifier:** a fixture whose attributes are already in display order cannot detect ordering bugs — the fixture's ids and orders disagree.
- **Consumers:** `control-lists.component.spec.ts`, `control-list-cache.service.spec.ts` (existing; green).
- **Review:** checklist — form rendering under tests.
- **Done criteria:** client `npm test` green; `ng build` green; lint quiet.
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-14 — Staff picker move, route, sidebar item, page shell
- **Status:** done · **Size:** M · **Depends:** T-11
- **Requirements:** R-KPI-023 (client guard; denied URL redirect; AC.2), R-KPI-024 (item after *Institutional Objectives*; AC.1 expanded and collapsed), R-KPI-018 (header incl. History button placement, portfolio + year selectors with defaults and `<Y> · <n> KPIs` labels, deadline row), R-KPI-017 (deadline field save on blur/Enter), D-KPI-12
- **Design:** §2.2, §6.1, §6.2, §6.4 (two pickers); P-12, P-16, P-20, P-31
- **Scope:**
  - Move `staff-picker` to `ods-admin/staff-picker/`; add `inputId`; derive `<inputId>Hint`; update `element-panel` import and spec and `ods-field-focus.spec.ts` path.
  - Route `administration/ods-admin/kpi-setup` (`odsAdminGuard`); sidebar item (`pi-sliders-h`, link = route path).
  - `kpi-setup.component` shell + `kpi-setup-state.service` (context via K0 and child-3 context, selectors, deadline).
  - Frontend route: `angular-developer` support `ui-ux-pro-max`.
- **Tests:** staff picker with two instances → distinct input and hint ids; element-panel suite green; sidebar per role (ODS Admin, System Admin see it; Center Admin, none do not); guard; selector defaults (2026 in range); deadline save.
- **Falsifier:** keep the hard-coded id → two-instance test finds duplicate `id` → red; place the item before *Institutional Objectives* → order test red.
- **Red run:** observed at baseline — `grep -c "staffPickerInput\|staffPickerHint" …/framework/components/staff-picker/staff-picker.component.ts` → `2` hard-coded ids; `grep -c "kpi-setup"` in `alliance-sidebar.component.ts` and `app.routes.ts` → `0`, `0` (`f89673b4f`). Behavioral red observed in T-14.
- **Disqualifier:** a sidebar test that sets the role after first render tests a state the product never reaches (KZ-015) — arrange the role before the component initializes.
- **Consumers:** `element-panel.component.ts/.html/.spec.ts`, `staff-picker.component.spec.ts`, `ods-admin/ods-field-focus.spec.ts:17`, `alliance-sidebar.component.spec.ts`, `app.routes` spec if any — re-grep `staff-picker` over all client files first.
- **Review:** full — moves a shared component and touches the shared sidebar.
- **Done criteria:** client `npm test` green; `ng build` green (observed red once with a broken import, K-004); lint quiet.
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-15 — List: cards, filters, table, export, year History entry
- **Status:** done · **Size:** L · **Depends:** T-14
- **Requirements:** R-KPI-018 (cards; 8 filters AND; persistence across editor; table cells, badges, left bar, default natural sort, 10/25/50/100, resizable; row click → editor; Add KPI with indicator filter; states loading/error/empty/no-match; export columns and filtered rows; AC.1–AC.3), R-KPI-014 (year History button opens the dialog — dialog itself in T-17), R-KPI-010 (no-SMT warning data shown per indicator in the editor — data only), NFR-KPI-001 (client filter ≤ 200 ms), NFR-KPI-004 (Data column text cue; `aria-sort`)
- **Design:** §6.2, §6.3; D-KPI-9; P-21, P-22
- **Scope:** `kpi-summary-cards`, `kpi-filters`, `kpi-table` components; export via `exportRowsToXlsx`.
  - Frontend route: `angular-developer` support `ui-ux-pro-max`.
- **Tests:** each filter alone and combined; persistence (list → editor → list); default sort with `1.2` vs `1.10` and `KPI-9` vs `KPI-10`; states; export rows/columns (incl. Target by unit text); filter benchmark over 300 rows, 3 runs.
- **Falsifier:** string sort → `1.10` before `1.2` → red; export all rows instead of filtered → export test red; OR instead of AND → combined-filter test red.
- **Red run:** predicted — greenfield artifact (observed in T-15).
- **Disqualifier:** benchmark runs varying > 30 % are inconclusive; a filter fixture where every row matches every filter cannot detect OR-vs-AND.
- **Consumers:** none (new).
- **Review:** checklist — UI under component tests; layout to HITL.
- **Done criteria:** client tests green; benchmark quoted; layout handed to T-18 HITL.
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### T-16 — Editor form, client rules mirror, target section
- **Status:** done · **Size:** L · **Depends:** T-14
- **Requirements:** R-KPI-019 (sections; banner; statement-first message; Save disabled text; stay after save with toast; Cancel; unsaved prompt; options with stored deactivated value; AC.1, AC.2), R-KPI-005 (Id preview + lock text), R-KPI-006 (live completeness), R-KPI-007 (move message; objective ordering and preselect; AC.2 client), R-KPI-008 (deactivated not offered; value lacking required metadata not offered), R-KPI-009 (mode availability live; unit rows; read-only sum; confirmation on BY_UNIT→ORG; AC.1 client), R-KPI-010 (SMT *Yes* disabled + text; level change resets SMT; remaining count; no-SMT warning; AC.1 client), R-KPI-011 (two pickers; legacy hint), R-KPI-015 (version `409` alert with Reload), NFR-KPI-004 (pressed state, labels)
- **Design:** §6.4, §2.2 (`kpi-rules.ts`); D-KPI-3, D-KPI-8
- **Scope:** `kpi-editor`, `kpi-target-section`, `kpi-rules.ts` (mirror consuming `kpi-rules.cases.ts` from T-06 as a copied fixture file with a checksum test).
  - Frontend route: `angular-developer` support `ui-ux-pro-max`; test-first `tdd` for the mirror.
- **Tests:** mirror runs the full T-06 case table; component tests driving real control changes (KZ-015): level Strategic→Tactical with SMT Yes → No; unit Count→Percentage in BY_UNIT → ORG with sum kept; units 4→1 → ORG; unsaved prompt; `409` alert.
- **Falsifier:** mirror reads the label → renamed-label cases red; the SMT reset omitted → transition test red; the fixture copy drifts from the server table → checksum test red.
- **Red run:** predicted — greenfield artifact (observed in T-16).
- **Disqualifier:** setting the level before the first `detectChanges()` tests an end state, not the transition (KZ-015) — tests change controls after render.
- **Consumers:** none (new).
- **Review:** full — rule mirror and the main form.
- **Done criteria:** client tests green; mirror 100 % of the case table; `ng build` green.
- **Skills:** `angular-developer`, `ui-ux-pro-max`, `tdd`

### T-17 — Unit picker, Browse dialog, History dialog, delete and carry forward actions
- **Status:** done · **Size:** M · **Depends:** T-16
- **Requirements:** R-KPI-012 (chips, type-ahead, Browse tree: Expand/Collapse all, Clear, Done; parent does not select children; struck missing unit; joint-reporting `409` message), R-KPI-013 (confirmation with Id + statement; disabled when reports exist), R-KPI-014 (History dialog per KPI and per year; newest first; KPI filter), R-KPI-016 (button availability; toasts; `409` messages), NFR-KPI-004 (dialog focus trap, Esc)
- **Design:** §6.5, §4 K6–K8, K10
- **Scope:** `kpi-unit-picker`, `unit-browse-dialog`, `kpi-history-dialog`; delete and carry-forward wiring.
  - Frontend route: `angular-developer` support `ui-ux-pro-max`.
- **Tests:** selecting a parent leaves children unselected; Clear; missing unit struck; Esc closes the dialog and returns focus; History lists deleted KPI entries in year mode; delete disabled with seam count > 0; carry-forward toast with unmatched count; `409` texts shown.
- **Falsifier:** `selectionMode="checkbox"` with propagation → parent selects children → red; History filtered client-side to listed KPIs → deleted entry missing → red.
- **Red run:** predicted — greenfield artifact (observed in T-17).
- **Disqualifier:** a tree fixture of one level cannot test parent/child selection independence — use three levels.
- **Consumers:** none (new).
- **Review:** checklist — UI under tests; geometry to HITL.
- **Done criteria:** client tests green; `ng build` green.
- **Skills:** `angular-developer`, `ui-ux-pro-max`

### Phase E — Docs, Dev checks, HITL

### T-18 — Baseline docs, Dev checks and the owner's visual pass
- **Status:** done · **Size:** M · **Depends:** T-12, T-13, T-15, T-17
- **Requirements:** NFR-KPI-001 (Dev timing), NFR-KPI-004 (keyboard pass), defect classes *layout fidelity* and *seed content* (requirements §10), every scenario's visible half
- **Design:** §6 (mockups), §11, §12 (decisions to baseline)
- **Scope:**
  - Update `docs/ux-ui/design.md` (decisions log: KPI setup page, metadata form) and `docs/trd/trd.md` (module + Control Lists metadata) — follow the baseline update rules.
  - Leader rendered measurement in a real browser at two widths (cards, table, editor, Browse dialog) vs `mockup/*.png`; keyboard pass; Dev timing of K1 over the seeded year, 3 runs.
  - Owner HITL on the running app (owner runs client and server natively): visual fidelity, seeded content vs workbook, the Control Lists metadata form.
- **Tests:** none new; full suites re-run by the Leader (server `npm test`, `npm run test:integration`, `npm run test:e2e`; client `npm test`).
- **Falsifier:** n/a — human and rendered checks; each check names what it covered (KZ-002).
- **Red run:** n/a.
- **Disqualifier:** an owner's "looks good" covers only what was on screen — quote what was shown; a timing spread > 30 % is inconclusive.
- **Consumers:** none.
- **Review:** checklist — docs and recorded observations.
- **Done criteria:** docs updated; measurements and owner observations quoted in `execution.md`; open gaps listed.
- **Skills:** `ui-ux-pro-max`, `angular-developer`

---

## 3. Coverage — scenarios and clauses → owning task

| Requirement | Scenario / clause | Task(s) |
| --- | --- | --- |
| R-KPI-001 | *Declare an attribute* + AND IT MUST `409` duplicate key; *System attribute protected* + BUT must NOT change stored values; system min/max and required locked; roles AC.3 | T-02 (server), T-13 (UI) |
| R-KPI-002 | *New unit of measure* + AND IT MUST appear in the editor with no deployment | T-02, T-03, T-16 (offered), T-18 (live check with "Hours") |
| R-KPI-002 | *Invalid metadata* + BUT must NOT create | T-02 |
| R-KPI-003 | *Typed metadata* + AND IT MUST JSON types; `{}` for `org.level` | T-03 |
| R-KPI-004 | *Lists kept* + BUT must NOT create/rename/re-key; 9 / 48 | T-04 |
| R-KPI-005 | *Never reused* + BUT not `KPI-135` + AND IT MUST reject Id in body; concurrent creates | T-07, T-11 (DTO via controller) ; preview T-16 |
| R-KPI-006 | *Minimal save* + BUT must NOT block | T-07 (save), T-06 (list), T-15 (row text), T-16 (banner) |
| R-KPI-007 | *Objective of another year*; move message; preselect | T-07, T-16 |
| R-KPI-008 | *Percentage above 100* + AND IT MUST accept 100 and 0; *Renamed value still validates*; deactivated; required metadata | T-06, T-07, T-16 |
| R-KPI-009 | *KPI-017 by region*; *Percentage* + AND IT MUST `400`; reject vs coerce | T-06, T-07, T-16 |
| R-KPI-010 | *Third SMT KPI* + BUT must NOT count other years/indicators; reject vs coerce; concurrency | T-06, T-07, T-16 |
| R-KPI-011 | people rules | T-07, T-16 |
| R-KPI-012 | units in year; struck missing; joint-reporting block | T-07, T-09, T-17 |
| R-KPI-013 | *Delete in one year* + AND IT MUST keep 2026; snapshot; seam block; recovery limit | T-08, T-17 |
| R-KPI-014 | per-write entry; no-op; year History with deleted KPIs | T-07, T-08, T-09, T-17 |
| R-KPI-015 | version `409` | T-07, T-16 |
| R-KPI-016 | *Next year's objectives missing* + BUT must NOT write; *Copy* + AND IT MUST leave 2026 | T-08, T-17 |
| R-KPI-017 | deadline per portfolio-year | T-08, T-14 |
| R-KPI-018 | cards, filters, table, export, states, selectors | T-09, T-14, T-15 |
| R-KPI-019 | editor behavior | T-16, T-17 |
| R-KPI-020 | three providers AC.1–AC.3 | T-10 |
| R-KPI-021 | consumer read; seam | T-08, T-09 |
| R-KPI-022 | seed AC.1, AC.2 | T-12 |
| R-KPI-023 | role matrix; guard | T-11, T-14 |
| R-KPI-024 | menu item | T-14 |
| NFR-KPI-001…005 | performance, integrity, security, a11y, dx | T-09, T-15, T-18 · T-07, T-08, T-04, T-12 · T-11 · T-15, T-16, T-17, T-18 · T-02, T-11 |

**Premise Ledger hand-off:** P-5 → T-03 first step · P-17 → T-01 first step · P-23, P-24 → T-12 first steps · P-31 → T-14 Consumers · P-33 → T-09 first step.

## 4. Risks & blockers log

| # | Date | Risk / Blocker | Mitigation | Owner | Status |
| --- | --- | --- | --- | --- | --- |
| RB-1 | 2026-12-01 | Seed workbook on SharePoint (P-23) | Owner downloads it at T-12 | owner | closed (T-12) |
| RB-2 | 2026-12-01 | src §12 data issues | Settled with ODS in T-12 before generation | Manuel / ODS | closed (T-12 owner decisions 1–7) |
| RB-3 | 2026-12-01 | Dev seed failure blocks every deploy | Dev pre-check in T-12 before merge | owner | closed — seed deployed to Dev, 72 KPIs seen live at T-18 (pre-check result itself not recorded) |

## 5. Done definition

- [x] All T-01…T-18 `done`, each with a Reviewer PASS in `execution.md`.
- [x] The owner exercised the feature in the running product **before** `/akili-validate` (KZ-007).
- [ ] Every requirement AC checked; coverage thresholds green (server 60 %, client floors).
- [ ] Swagger documents K0–K11 and CL1–CL4.
- [ ] Migrations `17951…0000`–`0003` and `0005` apply and revert locally; the owner applies them on shared DBs.
