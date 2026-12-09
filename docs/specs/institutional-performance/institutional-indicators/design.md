# Design — Institutional Performance / Institutional Indicators (KPI setup)

- **Module:** institutional-performance — server + client
- **Spec id:** 2026-12-institutional-indicators
- **Status:** **approved 2026-12-01** (Phase 2 gate after Judgment Day APPROVED; Phase 3 gate) · **r3 (2026-12-01)**: Judgment Day round 2 fixes JD-20…JD-27 applied, awaiting final scoped re-judgment · r2: round 1 fixes JD-1…JD-19 ([`judgment.md`](judgment.md))
- **Owner:** Hector F. Tobón (requester) · Manuel Almánzar (IBD)
- **Linked requirements:** [`./requirements.md`](requirements.md) (approved 2026-12-01)
- **Linked detailed design:** [`docs/trd/trd.md`](../../../trd/trd.md) — server module layout, persistence, client architecture
- **Baseline commit:** `8114f452d`
- **Last updated:** 2026-12-09 — validation corrections: §2.1 folder, §6.2 selectors, §9 log level, §10 seed test, §11 migrations, P-23 resolved. Previous: 2026-12-01

> **Answer first.** One new server module `institutional-kpis` (five KPI tables + a settings table, one controller, a write service, a read service, a validation service, three usage providers, a report-count registry) and one new client page under *ODS Admin*. Control Lists gains two tables and a typed `metadata` object on every value read. Every KPI rule reads control-list **metadata** through an injected read, never a label or a code. Each KPI year is its own row, so years never share state.

## 1. Goals & non-goals

**Goals**
- G-1 Per-year KPI data with a fixed identity, server-side rules and field-level audit (R-KPI-005…017).
- G-2 Control Lists carries typed, list-declared metadata, backward compatible for `org.level` (R-KPI-001…004).
- G-3 The KPI setup list and editor as in the mockups, with the decided drift (R-KPI-018, 019, 023, 024).
- G-4 Seams for later modules: one read, a report-count registry, providers into three existing registries (R-KPI-020, 021).
- G-5 A one-time, idempotent 2026 seed (R-KPI-022).

**Non-goals** — requirements §12 *Deferred*; no change to Control Lists access (OQ-1), to Strategy Framework or Organizational Structure code beyond provider registration and the staff-picker move (D-KPI-12).

## 2. Architecture

```
STAR client  ──►  /api/institutional-kpis/*  ──►  InstitutionalKpisController
  kpi-setup page                                     │
  (list ◄─► editor)                                  ├─ KpiWriteService ──► KpiRulesService ──► ControlListMetadataService (control-lists, singleton, exported)
                                                     │        │                                   FrameworkReadService (strategy-framework)
                                                     │        ├─► KpiChangeLog                    OrgStructureReadService (organizational-structure)
                                                     │        └─► KpiReportCountRegistry (seam, 0 until child 5)
                                                     └─ KpiReadService  (admin list, consumer read, completeness)
  control-lists page ─► /api/control-lists/*  (attributes CRUD; values with metadata; by-key read + metadata)

Registered at module init:  FrameworkUsageRegistry ◄ KpiFrameworkUsageProvider
                            ControlListUsageRegistry ◄ KpiControlListUsageProvider
                            OrgUnitUsageRegistry ◄ KpiOrgUnitUsageProvider
```

Module owners: `control-lists` (archived child 1 + `changes/control-lists-global-scope`), `strategy-framework` (child 3), `organizational-structure` (child 2) — this spec only **registers** into their registries and calls their exported read services; the one code change outside the new module is the Control Lists extension and the staff-picker move.

### 2.1 Composition — server (`server/researchindicators/src/`)

| Path | Responsibility |
| --- | --- |
| `domain/entities/institutional-kpis/institutional-kpis.module.ts` | Module; imports TypeORM entities, `ControlListsModule`, `StrategyFrameworkModule`, `OrganizationalStructureModule`; registers providers `onModuleInit` |
| `…/institutional-kpis.controller.ts` | HTTP edge (§4). `@UseGuards(RolesGuard)` at class level, `@Roles` per method, `HumanCredentialGuard` on writes |
| `…/kpi-write.service.ts` | Create, update, delete, carry forward, deadline; one transaction each; audit rows |
| `…/kpi-read.service.ts` | Admin list with completeness and cards data; detail; history; consumer read. Singleton (no `CurrentUserUtil`) so providers and child 5 can inject it |
| `…/kpi-rules.service.ts` | Pure rule evaluation over a loaded snapshot: target validation by metadata, mode availability, SMT, completeness. No repository access |
| `…/kpi-code.util.ts` | `KPI-###` formatting and parsing |
| `…/kpi-report-count.registry.ts` | Report-count seam (R-KPI-021); dedup by `consumerName` (as `OrgUnitUsageRegistry`) |
| `…/usage/kpi-framework-usage.provider.ts`, `kpi-control-list-usage.provider.ts`, `kpi-org-unit-usage.provider.ts` | Usage counts for the three registries |
| `…/entities/*.entity.ts` | §3 tables |
| `…/repositories/*.repository.ts` | Query encapsulation (list query with joins, max number, SMT count) |
| `…/dto/*.dto.ts` | Request DTOs, `whitelist` + `forbidNonWhitelisted` (an Id in the body → `400`, R-KPI-005) |
| `…/institutional-kpis.types.ts` | View types shared by read service and controller |
| `domain/entities/control-lists/entities/control-list-attribute.entity.ts`, `control-list-value-attribute.entity.ts` | §3.2 |
| `domain/entities/control-lists/control-list-metadata.service.ts` | Declares/validates attributes, coerces stored strings to typed values, back-fills defaults. Singleton (repositories only — `ControlListsService` is request-scoped through `CurrentUserUtil`, P-32). **Exported** from `ControlListsModule` (added to its `exports`, P-32) |
| `domain/entities/control-lists/dto/*attribute*.dto.ts` | Attribute DTOs |
| `db/migrations/1795100000000-createControlListAttributes.ts` | §3.2 tables |
| `db/migrations/1795100000001-createInstitutionalKpis.ts` | §3.1 tables |
| `db/migrations/1795100000002-seedKpiListAttributes.ts` | R-KPI-004: attributes + value metadata onto the **existing** KPI lists (P-27) |
| `db/migrations/1795100000005-seedKpisAsOf20261203.ts` | R-KPI-022 (renamed: owner decision 2026-12-03, execution.md T-12) |
| `db/seeds/kpi-list-attributes.seed.ts`, `db/seeds/institutional-kpis.seed.ts`, `db/seeds/seed-data/institutional-kpis.data.ts` | Seed logic and committed data, as child 3 (P-17) |

Route registration in `domain/routes/main.routes.ts` and module in the entities module list — both, because one without the other 404s in production (KZ-017, `changes/my-pi-delegates`).

### 2.2 Composition — client (`client/research-indicators/src/app/`)

| Path | Responsibility |
| --- | --- |
| `pages/platform/pages/administration/ods-admin/kpi-setup/kpi-setup.component.*` | Page: header, portfolio/year selectors, deadline, cards, list ⇄ editor switch; owns filter state (signals, kept for the session in a page-level service) |
| `…/kpi-setup/kpi-setup-state.service.ts` | Signals: context, year data, filters, selected KPI year; survives list ⇄ editor |
| `…/kpi-setup/components/kpi-summary-cards/` | Three cards (R-KPI-018) |
| `…/kpi-setup/components/kpi-filters/` | Search + 7 selects + Clear |
| `…/kpi-setup/components/kpi-table/` | PrimeNG `p-table` with F-7 features and rich cells (D-KPI-9) |
| `…/kpi-setup/components/kpi-editor/` | Reactive form, sections, live rules, footer, unsaved-changes guard (reuses `ods-admin/unsaved-changes.util.ts`) |
| `…/kpi-setup/components/kpi-target-section/` | *How is the target set?* (mode + unit rows + sum) |
| `…/kpi-setup/components/kpi-unit-picker/` + `unit-browse-dialog/` | Chips, type-ahead, modal tree |
| `…/kpi-setup/components/kpi-history-dialog/` | History list |
| `…/kpi-setup/kpi-rules.ts` | Client mirror of the rules (pure functions; same fixtures as the server tests, D-KPI-8) |
| `…/ods-admin/staff-picker/` | **Moved** from `framework/components/staff-picker/`, gains an `inputId` input; the hint id is derived from it (`<inputId>Hint`) (D-KPI-12, P-31) |
| `pages/…/configuration/control-lists/` | Value modal renders attribute fields; **Metadata fields** modal per list; Metadata column |
| `shared/services/api.service.ts` | New KPI and attribute methods; `GET_ControlListValuesByKey` gains optional `portfolioId` |
| `shared/interfaces/institutional-kpis.interface.ts` | Client types |
| `app.routes.ts`, `shared/components/alliance-sidebar/alliance-sidebar.component.ts` | Route `administration/ods-admin/kpi-setup` + third ODS Admin item |

### 2.3 Reuse

`RolesGuard`, `HumanCredentialGuard` (P-19), `ResponseUtils.format`, `AuditableEntity`, `staff-carnet-column` helper, `FrameworkReadService` (framework tree, IOBs, default portfolio via the child-3 context read), `OrgStructureReadService.getYearView` / `resolve` (P-9), `ControlListValueLookupService.assertValueInList` (membership), `exportRowsToXlsx` (P-22), child-3 client pieces (`side-panel`-free page column styles `ods-*.scss`, `ods-find-field`, `ods-pressed.directive`, `unsaved-changes.util`, `ods-field.scss`).

## 3. Data model

### 3.1 KPI tables (migration `1795100000001-createInstitutionalKpis`)

| Table | Columns (beyond `AuditableEntity`) | Keys / indexes |
| --- | --- | --- |
| `institutional_kpis` | `id` bigint PK · `portfolio_id` bigint FK `portfolios` · `number` int · `code` varchar(12) | `uq_ikpi_portfolio_number`, `uq_ikpi_portfolio_code` |
| `institutional_kpi_years` | `id` bigint PK · `kpi_id` FK · `portfolio_id` (must equal the KPI's; checked by the write service) · `year` smallint · `indicator_element_id` FK `framework_elements` · `objective_id` FK `institutional_objectives` NULL · `statement` varchar(500) · `calculation_method` text NULL · `unit_value_id`, `direction_value_id`, `frequency_value_id`, `level_value_id` FK `control_list_values` NULL · `baseline` varchar(100) NULL · `target_value` decimal(18,4) NULL · `previous_target` decimal(18,4) NULL · `target_mode` enum(`ORGANIZATION`,`BY_UNIT`) default `ORGANIZATION` · `present_to_smt` tinyint NULL · `joint_reporting` tinyint default 0 · `data_source`, `evidence` varchar(500) NULL · `comments` text NULL · `readiness`, `legacy_owner_text` varchar(500) NULL · `row_version` int default 1 | `uq_ikpiy_kpi_year` (`kpi_id`,`year`); `idx_ikpiy_portfolio_year`; `idx_ikpiy_indicator_year` |
| `institutional_kpi_year_people` | `id` · `kpi_year_id` FK CASCADE · `role` enum(`OWNER`,`CUSTODIAN`) · `staff_carnet` (helper collation, FK `alliance_user_staff.carnet` RESTRICT) · `position` int | `uq_ikpip_year_role_carnet` |
| `institutional_kpi_year_units` | `id` · `kpi_year_id` FK CASCADE · `org_unit_id` FK `org_units` RESTRICT · `unit_target` decimal(18,4) NULL · `position` int | `uq_ikpiu_year_unit` |
| `institutional_kpi_change_log` | `id` · `kpi_id` bigint NULL (no FK) · `portfolio_id` · `year` · `action` enum(`seed`,`create`,`update`,`move`,`delete`,`carry_forward`,`deadline`) · `changes` json `Record<field,{old,new}>` (a `delete` holds every field as `{old: <value>, new: null}` — the snapshot) | `idx_ikpicl_portfolio_year_kpi` (`portfolio_id`,`year`,`kpi_id`) for K8; append-only; `deadline` rows have `kpi_id NULL` and show *Reporting deadline* in the KPI column (mirrors `org_unit_change_log`, P-15) |
| `institutional_kpi_year_settings` | `id` · `portfolio_id` · `year` · `reporting_deadline` varchar(200) NULL | `uq_ikpis_portfolio_year` |

- All FKs `ON DELETE RESTRICT` except the two child collections of a KPI year (`CASCADE`, used by the physical delete of R-KPI-013). `RESTRICT` is safe because a KPI year is never kept after deletion (Q-JD-1): every row the FKs see is live and is counted by the providers (§5.5), so another module's delete is blocked by the provider's `409` **before** MySQL `1451` could fire (P-28).
- People and units are **replaced** by physical delete + re-insert inside the write transaction, after the audit diff is computed (JD-11).
- Booleans of *Yes/No* units are stored as `target_value` 1/0. The API returns the stored 1/0 on every read (K2, K11, K1 rows), and the client shows Yes/No through the unit's `value_type`; writes take 1/0 too, so read and write use one format (D-KPI-5, amended 2026-12-01 at T-09).
- `is_active` (from `AuditableEntity`) stays `1`; it is not used as a delete marker (D-KPI-4).

### 3.2 Control Lists tables (migration `1795100000000-createControlListAttributes`)

As proposal §5.3.1: `control_list_attributes` (`list_id` FK, `attr_key` varchar(50), `name` varchar(150), `description` varchar(500) NULL, `data_type` enum(`BOOLEAN`,`NUMBER`,`TEXT`,`CHOICE`), `choices` json NULL, `min_value`, `max_value` decimal(18,4) NULL (NUMBER only; JD-7), `is_required`, `default_value` varchar(500) NULL, `is_system`, `display_order`; `uq_cla_list_key`) and `control_list_value_attributes` (PK `value_id`+`attribute_id`, both FK CASCADE, `value` varchar(500) NULL). Stored as strings; `ControlListMetadataService` coerces (`BOOLEAN` → `true/false`, `NUMBER` → finite number, `CHOICE` → member of `choices`, `TEXT` → trimmed string). Values deleted physically (P-7) take their rows with them (CASCADE).

### 3.3 Invariants (service-enforced, one transaction per write)

1. At most one `institutional_kpi_years` row per (`kpi_id`, `year`) (`uq_ikpiy_kpi_year`); a deleted year has no row, so a carry forward into that year while it has no KPI years can recreate it (R-KPI-013 AC.1).
2. `number` = max(`number`) of the portfolio's `institutional_kpis` + 1, computed after `SELECT … FOR UPDATE` on the **`portfolios` row** (child 3's lock pattern, `strategy-framework.service.ts:1176-1186`, P-13); identity rows are never deleted, so a number is never reused.
3. In `BY_UNIT` mode `target_value` = Σ `unit_target` (server-computed; a client-sent `targetValue` is ignored in that mode).
4. `target_mode = BY_UNIT` ⇒ unit has `allows_unit_targets = true` and ≥ 2 units.
5. `present_to_smt = 1` ⇒ level has `allows_smt = true`; ≤ 2 `present_to_smt = 1` rows per (`portfolio_id`, `year`, `indicator_element_id`). **Every write that can change SMT, level or indicator (K4, K5) and K7 lock the `portfolios` row first**, so the count and the write are serialised per portfolio (JD-5).
6. `objective_id` ⇒ IOB with the row's `portfolio_id` and `year`; `indicator_element_id` ⇒ indicator-level element of `portfolio_id`.
7. `row_version` increments on every update **that changes at least one field**; a no-op update writes no change-log row and keeps the version (JD-24); update/delete with a different version → `409`.

### 3.4 Seeds

Both seed migrations run their inserts on a **dedicated query runner with its own transaction**, as child 3 (`1795000000003-seedStrategyFramework.ts:12-16,48-53`, P-30), because the shared runner is not transactional once DDL ran in the same batch (JD-13). Seed functions live in `src/db/seeds/` (exported functions under `migrations/` are loaded as migrations), and raw SQL avoids `?` and `:word` outside quoted literals (`namedPlaceholders`) — both warnings from `control-lists.seed.ts:8-16,25-29`.

- **`seedKpiListAttributes`** — onto the **existing** lists (P-27): resolves lists 1–4 by `list_key` and asserts their ids and the 17 value ids (1–17) match; inserts the **9** system attributes and **48** value-attribute rows (`INSERT … SELECT … WHERE NOT EXISTS`); creates no list or value. A missing list or a value id that does not belong to its list fails the migration naming it.
- **`seedInstitutionalKpis`** — reads `institutional-kpis.data.ts` (committed, typed): resolves indicator by code within Portfolio 2's framework, IOB by code and year 2026, control-list values by **list key + fixed value id 1–17** (never by label or code, R-KPI-008), org units by permanent id (org seed ids are fixed, 1–117); inserts KPIs, KPI years, units (no unit targets — owner decision 2026-12-03, execution.md T-12), the 2026 deadline, and one `seed` change-log row per KPI. Idempotent by `uq_ikpi_portfolio_code`. Fails (rolled back) on any unresolved reference, naming the KPI.
- **Generator** — a throw-away script (not committed, as child 3) reads the workbook and writes the data file; the seed task records file date, sha256, row count and the ODS decisions on src §12 (KZ-008: what was executed per mapping row).
- **Dev pre-check** (JD-16, JD-22) — before the merge that carries `…0002`/`…0003`, a read-only query on Dev confirms lists 1–4 and values 1–17 exist in their lists (they are deletable on Dev until the KPI provider is registered), lists any **extra** admin-added values of lists 1–4 (they get no seeded metadata; an Admin fills it in the value form before they are offered — a value without required metadata is not offered and fails validation), and confirms every indicator code, IOB code and unit id of the data file resolves; the result goes in the seed task's record. A failing seed would block every Dev deploy (root `CLAUDE.md` §4.3, 2026-08-27).

## 4. API surface

Base `/api/institutional-kpis` (unversioned — root `CLAUDE.md` §4.1). Roles: **W** = `@Roles(ODS_ADMIN, SYSTEM_ADMIN)` + `HumanCredentialGuard`; **R** = `@Roles(ODS_ADMIN, SYSTEM_ADMIN)`; **A** = any authenticated user. Swagger on all.

| # | Method + path | Roles | Input | Data | Errors |
| --- | --- | --- | --- | --- | --- |
| K0 | `GET /context?portfolioId` | R | — | `{ currentYear, startYear, endYear, years: {year, count}[], defaultYear }` — one row per portfolio year, `count` = KPI years (JD-3) | 404 portfolio |
| K1 | `GET /?portfolioId&year` | R | query | `{ year, deadline, rows: KpiListRow[], cards, indicatorSmt: {indicatorId, smtCount}[] }`; each row with `completeness: string[]` | 400 year out of range · 404 portfolio |
| K2 | `GET /:kpiYearId` | R | — | `KpiYearDetail` (all fields, people with name/email/active, units with name/inYearStructure/unitTarget, control-list values with metadata, previous target, completeness, `rowVersion`, `lastUpdated {by, at}`, `reports`, `sharedContributions` from the seam) | 404 |
| K3 | `GET /next-code?portfolioId` | R | — | `{ code }` preview | 404 |
| K4 | `POST /` | W | `CreateKpiDto` (`portfolioId`, `year`, `indicatorElementId`, `statement`, optional fields incl. `owners`, `custodians`, `units`; targets are JSON numbers, |x| < 1e14, ≤ 4 decimals) | `KpiYearDetail` (`201`) | 400 per rule · 409 SMT cap |
| K5 | `PATCH /:kpiYearId` | W | `UpdateKpiDto` (`rowVersion` + fields; omitted = unchanged; `owners`/`custodians` (carnet lists in position order) and `units` (`{orgUnitId, unitTarget?}[]`) replace the set when present; an explicit `null` on a non-nullable field is `400` — *amended 2026-12-01, owner, T-07 review*) | `KpiYearDetail` | 400 · 404 · 409 version / SMT / joint-reporting seam |
| K6 | `DELETE /:kpiYearId?rowVersion=` | W | — | `{ id }` — physical delete after the snapshot entry (R-KPI-013) | 404 · 409 version / reports exist |
| K7 | `POST /carry-forward` | W | `{ portfolioId, fromYear }` | `{ copied, withoutObjective }` (`200`) | 400 last year / empty source · 409 no IOBs in Y+1 / Y+1 has KPIs |
| K8 | `GET /history?portfolioId&year[&kpiId]` | R | — | `KpiChangeEntry[]` newest first (KPI code, action, user, time, changes) — keyed by portfolio, year and optional KPI, so **deleted KPIs stay reachable** (JD-20) | 400 · 404 portfolio |
| K9 | `PUT /deadline` | W | `{ portfolioId, year, text }` | `{ text }` — `text` is `null` once cleared (an empty string clears), the same as K1 `deadline`; amended at T-11 | 400 |
| K10 | `GET /units?year` | R | — | org year view rows (id, code, name, acronym, level, parentId) — a **projection** of `OrgStructureReadService.getYearView`, whose rows nest name/acronym/level/parent under `version` (P-9) | 400 |
| K11 | `GET /read?portfolioId&year` | A | — | `KpiYearDetail[]` (consumer read, R-KPI-021) | 400 · 404 |

**Route order:** the literal routes (`context`, `next-code`, `units`, `read`, `history`, `carry-forward`, `deadline`) are declared **before** `/:kpiYearId`, and a controller test asserts each literal path does not reach the `:kpiYearId` handler (JD-9; same rule as `organizational-structure.controller.ts:213`).

**Lock conflicts (amended at T-11):** on any write (K4–K7, K9), a MySQL deadlock (1213) or lock-wait timeout (1205) returns `409` with `description` *"Another change is in progress, try again"* and `errors.retryable: true`; nothing was written, so the client may simply retry. It is distinct from the version-conflict `409` of K5/K6 (§6.4, which carries user and time and no `retryable`). Any other unexpected error is a `500` with a fixed description; the raw driver text is logged, never returned. Both are mapped by a filter scoped to this controller; `GlobalExceptions` is unchanged.

Control Lists (`control-lists.controller.ts`; roles `SYSTEM_ADMIN, TECHNICAL_SUPPORT` as every admin route there, P-7):

| # | Method + path | Change |
| --- | --- | --- |
| CL1 | `GET /lists/:id/attributes` | new |
| CL2 | `POST /lists/:id/attributes` | new (`is_system` not accepted) |
| CL3 | `PATCH /attributes/:id` | new (key/type immutable; on system attributes also min/max and the required flag locked — R-KPI-001, amended 2026-12-01) |
| CL4 | `DELETE /attributes/:id` | new (`409` on system) |
| CL5 | `POST /lists/:id/values`, `PATCH /values/:id` | accept optional `metadata: Record<string, boolean\|number\|string\|null>` |
| CL6 | `GET /by-key/:listKey/values`, `GET /lists/:id/values` | each value gains `metadata` (additive, P-5) |

Staff search: child 3's `GET /api/strategy-framework/staff` (ODS roles already, P-11). Portfolio context: child 3's `GET /api/strategy-framework/context` (P-20).

## 5. Workflows & business rules

### 5.1 Write pipeline (K4, K5)
0. Lock the `portfolios` row (`FOR UPDATE`) — K4, K5, K6, K7 (invariants 2 and 5).
1. DTO validation (shape only).
2. Load snapshot in the transaction: existing row (K5, `FOR UPDATE`), indicator element, IOB, control-list values with metadata (`ControlListMetadataService`), people (active check on **new** carnets only), units (year view membership on **new** units only), SMT count of the indicator-year excluding this row, report counts from the seam.
3. `KpiRulesService.validate(snapshot, input)` → list of field errors → `400` with every error; SMT cap / seam blocks → `409`.
4. **Reject vs coerce (JD-15, JD-23):** a field is *set* when the request creates the KPI year or sends a value **different from the stored one**. A request that *sets* SMT *Yes* without `allows_smt`, or *sets* `BY_UNIT` outside invariant 4 → `400`. When the request changes another field (level, unit of measure, units) and that invalidates a **stored** value — or, on any save, the stored value is already invalid (e.g. an Admin turned off `allows_smt` on the stored level; *amended 2026-12-01, owner, T-06 review*) — coerce it: stored SMT *Yes* → *No* (an unset SMT stays `NULL`); stored `BY_UNIT` → `ORGANIZATION` keeping the sum of the unit targets still selected (*amended 2026-12-01*). The coercion is recorded in the change-log row. Then compute `target_value` in `BY_UNIT`.
5. Diff old/new per field; **no changed field → return the detail unchanged** (no write, no log row, same version). Otherwise persist and write one change-log row (`create`/`update`/`move` when the indicator changed).
6. Return K2's detail.

### 5.2 Completeness (R-KPI-006)
`KpiRulesService.completeness(snapshot)` returns ordered item keys; the read maps them to labels (*"<Y> target"* uses the row's year). Same function feeds K1 rows, cards (`Required data missing` = Σ items, `in m KPIs` = rows with ≥ 1), and K2.

### 5.3 Delete (K6)
Lock portfolio → version check → seam `reports > 0` → `409` → change-log `delete` with the full snapshot → physical delete of the KPI year (people and units cascade). Other years untouched; the identity row stays (Q-JD-1).

### 5.4 Carry forward (K7)
Lock portfolio row → validate range (`fromYear < end_year`) → source has ≥ 1 KPI year → Y+1 has ≥ 1 IOB else `409` → Y+1 has no KPI year else `409` → for each source row: copy fields, people, units (unit targets `NULL`), `target_value NULL`, `previous_target` = source target, objective = Y+1 IOB with the same code or `NULL` → change-log `carry_forward` per row → commit. Single transaction (NFR-KPI-002).

### 5.5 Usage providers
- Framework: `countByElementIds(ids)` — KPI years per `indicator_element_id`, rolled up to ancestors by the provider's **own** query over `framework_elements.parent_id` for the portfolio (not `FrameworkReadService.resolve`, which caps at 200 ids — JD-10); areas/dimensions show totals (rendered on every row, P-25) and get a *KPIs* blocker, harmless because they already have children. `countByObjectiveIds(ids)` — KPI years per `objective_id`. Label *KPIs*.
- Control Lists: `listKeys` = the four KPI keys; `countByValueIds` over the four FK columns. Registered in `onModuleInit` behind the idempotence guard `getConsumerNamesForKey(key).includes(name)` that `org-level-usage.provider.ts:38-44` uses (the registry itself does not dedup, P-4).
- Org units: KPI years per `org_unit_id` via the units table.

### 5.6 Report-count seam
`KpiReportCountRegistry.register({consumerName, countByKpiYearIds(ids) → Record<id,{reports, sharedContributions}>})`; sums providers; none → zeros.

### 5.7 Metadata reads
`ControlListMetadataService` offers (a) `getValuesByKey(listKey, opts)` — the **same shape** as the HTTP by-key read, `metadata` included (R-KPI-003), and (b) `forValueIds(ids)` → `{ valueId → { listKey, isActive, metadata } }` for validation, one query per call. KPI rules read only `metadata` (R-KPI-008 *no label or code*). The HTTP by-key read delegates to (a).

### 5.8 Side effects
None outside the DB: no OpenSearch, Socket.IO, RabbitMQ. `LoggerUtil` lines on carry forward and seed (counts).

## 6. Frontend — STAR client

### 6.1 Navigation and access (R-KPI-023, 024)
Route `administration/ods-admin/kpi-setup` with `canMatch: [odsAdminGuard]` (System Admin or ODS Admin, P-16). Sidebar ODS Admin group: third child *KPI setup*, `pi-sliders-h`, link equal to the route path (KZ-017).

### 6.2 Page layout (mockup `kpi-setup-list.png`)
Header (eyebrow, title, subtitle; right: History · Carry forward · Add KPI · Export .xlsx). Deadline row. Cards row (3 cards, top accent per card). List card: count line, find field + selects (Portfolio · Year right-aligned on the find row, child-3 B-10), filters row, table. Editor replaces the list card, keeping header and deadline visible; the Portfolio and Year selectors live in the list card (R-KPI-018) and are hidden while editing (amended 2026-12-09 at validation; owner: the code that passed QA wins).

### 6.3 Table (R-KPI-018, F-7) — D-KPI-9
`p-table` with paginator 10/25/50/100, `resizableColumns`, sortable headers with `aria-sort`, default natural sort indicator code → KPI number. Row left bar via a state class (`smt` / `complete` / `missing`) using tokens; the Data column text is the accessible cue. Export through `exportRowsToXlsx` with the filtered, sorted rows.

### 6.4 Editor (R-KPI-019)
Reactive form; sections as in the mockup; segmented buttons via `ods-pressed.directive` (`aria-pressed`); options from `GET_ControlListValuesByKey(key, true, portfolioId)` merged with the stored value when deactivated (shown *"(inactive)"*). Live rules from `kpi-rules.ts`: SMT *Yes* disabled + hint, target mode availability, unit target rows, sum. Save → K4/K5 → toast *"KPI-017 saved"*, stay. `409` version → alert with the server message and a **Reload** action; the time shown is formatted in the browser from the response's ISO `changedAt` (*amended 2026-12-01, owner, T-07 review: the server's `hh:mm` is only a fallback*).

Live client mirror (JD-23): changing the level to one without `allows_smt` resets the form's SMT to *No* (unset stays unset); changing the unit of measure or the units so that *By unit* is no longer allowed switches the form to *Organization* keeping the sum — so the editor never sends a value the server would reject.

Owner and custodian use two `app-staff-picker` instances with distinct `inputId`s (`kpiOwnerPicker`, `kpiCustodianPicker`); the hint ids derive from them (D-KPI-12).

### 6.5 Unit picker
Chips + type-ahead over K10 rows (name, acronym, code); **Browse** opens a `p-dialog` (modal, focus trap, Esc) with a `p-tree` of the year view (Expand all, Collapse all, Clear selection, Done); selection is independent per node (`selectionMode="multiple"`, no propagation). Stored units missing from the year → struck chip with *"Not in the <Y> structure"*.

### 6.6 Control Lists screen
Value modal: one control per attribute after the existing fields, in attribute order. A **Metadata fields** button in the selected list's header, next to *Edit list* (decided 2026-12-01 at T-13 review: navigator rows only select) → modal with a small attributes table (key, name, type, required, system lock) and add/edit/delete (system rows: delete hidden; key, type, min, max and required read-only). Values table: **Metadata** column (text, ellipsis + tooltip).

### 6.7 Tokens
Existing utilities and `var(--ac-*)`; no hex literals. Card accents reuse existing status tokens (primary, green, amber) — confirmed at the T-17-style HITL; no new token unless the HITL asks for one (D-KPI-10).

## 7. Integration impact
None external. Internal: three registries (§5.5), two exported read services (P-9, P-20), Control Lists schema/API/screen.

## 8. Security & authorization
§4 roles; writes reject machine tokens (`HumanCredentialGuard`); K11 open to any authenticated user (consumer read, as child 3 A1); it returns staff name and email as child 3's open framework read returns responsibles' email (P-33); Control Lists routes unchanged roles (OQ-1). No PII beyond staff names/emails already shown by child 3.

## 9. Observability
`LoggerUtil.log` on carry forward (`copied`, `withoutObjective`) and seed (counts). A version conflict returns 409 with no log line (amended 2026-12-09 at validation; owner: the code that passed QA wins). No new log tables beyond the change log.

## 10. Testing strategy
- **Server unit:** `kpi-rules.service.spec.ts` table-driven per rule with renamed labels/codes (K-005 discriminators); `control-list-metadata.service.spec.ts` (types, coercion, system rules, back-fill); write/read services with mocked repositories **plus** integration-style tests against the local DB for: concurrent create, two concurrent SMT saves on one indicator (cap holds), year History with a deleted KPI (K8), no-op update keeps the version, carry forward with injected failure, SMT cap SQL, year isolation (KZ-001: properties of generated SQL asserted against the DB, not the call sequence).
- **Controller:** roles per handler (ODS Admin, System Admin, Center Admin, Technical Support, Contributor) and machine-token rejection.
- **Control Lists regression:** existing suites + `org.level` response contract (only additive `metadata: {}`).
- **Client:** `kpi-rules.spec.ts` on the shared fixture; editor component tests driving real control changes (KZ-015 transition, not end state); table filter/sort/export; sidebar and guard; control-lists value modal with attributes.
- **Seed:** data-file fixture test (counts, KPI-017/018 marked units and no target — owner decision 2026-12-03), migration run twice locally, post-build `ls dist/…/institutional-kpis.data.js` (K-017).
- **Builds:** `npm run build` (server) and `ng build` (client), each observed red once (K-004).

## 11. Rollout
Order: `1795100000000` (attribute tables) → `…0001` (KPI tables) → `…0002` (metadata onto the existing KPI lists) → `…0003` (`addPeriodToKpiLevelHints`) → `…0005` (2026 KPIs, renamed from `…0003` by owner decision 2026-12-03, execution.md T-12; `…0003` is `addPeriodToKpiLevelHints`; requires child 3's seed present — P-24 — and passes the Dev pre-check of §3.4). Dev pipeline applies migrations on merge to `dev` (root `CLAUDE.md` §4.3, 2026-08-27 correction). No feature flag: the page is behind the ODS Admin role. Backout: code revert + `down` of the five migrations in reverse (`0005`, `0003`, `0002`, `0001`, `0000`) (down of `0005` deletes only seeded KPIs, `0002` only the seeded attributes and value metadata — never the lists or values; `0000` drops the attribute tables only when no non-system attribute exists, else fails naming the count).

## 12. Design decisions log

| # | Date | Decision | Rationale |
| --- | --- | --- | --- |
| D-KPI-1 | 2026-12-01 | Identity table + one row per KPI and year (proposal option A) | Year isolation (Q-2); history never rewritten |
| D-KPI-2 | 2026-12-01 | Metadata as two typed tables, not a JSON column | Proposal §5.3.1: per-list declaration, typed admin form, typo detection |
| D-KPI-3 | 2026-12-01 | Rules live in one pure `KpiRulesService` + a client mirror sharing one fixture file shape | One source per rule; server authoritative (NF-4) |
| D-KPI-4 | 2026-12-01 (r2) | ~~Soft delete, never revived, carry forward skips deleted rows~~ **Superseded (Q-JD-1):** a KPI year is deleted **physically** after a full snapshot is written to the change log | Kept rows would point at rows other modules delete physically (P-28, JD-2) and blocked carry forward (JD-4) |
| D-KPI-5 | 2026-12-01 | One `decimal(18,4)` target column; Yes/No stored as 1/0, and returned as 1/0 by the API (the client maps to Yes/No; amended at T-09, owner) | One numeric path for validation and the dashboard's achievement math; read and write round-trip in one format |
| D-KPI-6 | 2026-12-01 | Optimistic lock with an explicit `row_version` incremented by the service (not `@VersionColumn`) | No `@VersionColumn` anywhere (P-14); explicit increment keeps the check in the same `UPDATE … WHERE row_version = ?` |
| D-KPI-7 | 2026-12-01 | Field-level audit as one append-only row per write with a `changes` map | Mirrors `org_unit_change_log` (P-15); "one entry per field" is read from the map |
| D-KPI-8 | 2026-12-01 | Client mirror tested on the same case table as the server | Prevents client/server drift (NF-4) |
| D-KPI-9 | 2026-12-01 | Own `p-table` instead of the shared `DataTable` | `DataTable` cells are text/code/badge/number only (P-21); the KPI cell needs badges + missing text + row bar |
| D-KPI-10 | 2026-12-01 | No new colour tokens up front | Reuse status tokens; HITL decides |
| D-KPI-11 | 2026-12-01 | KPI module serves its own unit tree (K10) from `OrgStructureReadService` | Org structure's `units` route is Center/System Admin only (P-9) |
| D-KPI-12 | 2026-12-01 | Move child 3's staff picker to `ods-admin/staff-picker/` and add an `inputId` input | It is used twice on one form (owner, custodian) and hard-codes `#staffPickerInput` (P-12) |
| D-KPI-13 | 2026-12-01 | Objective mapping on carry forward by IOB code | Child 3 copies IOB codes to Y+1 (P-13) |
| D-KPI-14 | 2026-12-01 | `GET_ControlListValuesByKey` gains an optional `portfolioId` | Client method lacks it (P-6); R-KPI-019 reads with the portfolio filter |
| D-KPI-15 | 2026-12-01 (r2) | Attach metadata to the **existing** KPI lists; keep their keys (`kpi.measurement_frequency`, `KLV`) and leave `kpi.type` alone (Q-JD-2) | The lists exist with fixed ids (P-27); keys are immutable (R-CLG-003) |
| D-KPI-16 | 2026-12-01 (r2) | KPI context route K0 with per-year counts | The year label needs counts; child 3's context has none (JD-3) |
| D-KPI-17 | 2026-12-01 (r2) | Serialise every KPI write per portfolio with the `portfolios` row lock | Closes the SMT-cap race (JD-5) with the pattern child 3 already uses |

**Reversion challenge (Step 2.3):** no decision removes, disables or inverts delivered behavior. (D-KPI-4's switch to a physical delete changes this spec's own draft, not shipped behavior.) The Control Lists read and writes are additive; the staff-picker move keeps its API (one added optional input) and its consumers are updated in the same task. *What does moving it break?* — the import path in `element-panel.component.ts:20`, its spec, and `ods-admin/ods-field-focus.spec.ts:17`, which reads the picker's SCSS by path (P-31); all three in the task's Consumers.

## 13. Premise Ledger

**Count:** 33 rows (r2) — 31 verified (P-1…P-22, P-25…P-33; P-25 settled by Judgment Day), 2 `UNVERIFIED` (High: 2 — P-23, P-24 · Low: 0).
**Blast-radius triggers:** `live-path` (menu click → route → page; P-16) · `shared-state` (shared sidebar; Control Lists value read used by org structure; staff picker shared with child 3; P-4, P-5, P-12, P-16) · `consumer` (by-key read response, `GET_ControlListValuesByKey`, staff picker selector/import, the three registries; P-5, P-6, P-12, P-2, P-4, P-10).

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
| --- | --- | --- | --- | --- | --- | --- |
| P-1 | No KPI table, entity, route or client page exists (KPI **control lists** do exist — P-27; this pattern could not match them) | existence | `grep -rliE "institutional_kpi\|kpi_year\|KpiYear\|kpi-setup\|institutional-kpis" server/researchindicators/src client/research-indicators/src \| wc -l` → `0` | `8114f452d` | High — integrate instead of create | — |
| P-2 | Framework delete/editor consults every registered usage provider; `countElements` passes **all** element ids of the portfolio; provider contract `{consumerName,label,countByElementIds?,countByObjectiveIds?}` | location | `framework-usage.registry.ts:8-13,33,57-80`; `framework-read.service.ts:313-326,453,481` | `8114f452d` | High — R-KPI-020 needs framework code change | — |
| P-3 | No module registers on `FrameworkUsageRegistry` today | consumer | scout: `grep -rn "\.register(" server/…/src/domain \| grep -v .spec.` → 4 code hits, none on `FrameworkUsageRegistry` | `8114f452d` | Low — counts would add up | — |
| P-4 | `ControlListUsageRegistry.register` pushes without dedup; its only consumer registers in `onModuleInit` | shared-state | `control-list-usage.registry.ts:33-36`; `grep -rln ControlListUsageRegistry server/researchindicators/src --include='*.ts' \| grep -v spec` → control-lists module/service/registry + `org-level-usage.provider.ts` (`:38-44`) | `8114f452d` | Low — double counts if registered twice | — |
| P-5 | By-key read: `GET control-lists/by-key/:listKey/values`, no `@Roles`; per value `id, listId, code, value, description, displayOrder, isActive, inUse, appliesTo, appliesToAll` | consumer | `control-lists.controller.ts:344-380`; `control-lists.types.ts:47-58`; service `:353-410` | `8114f452d` | High — additive `metadata` would break a strict consumer | T-03 re-greps consumers of the response type |
| P-6 | Client `GET_ControlListValuesByKey(listKey, activeOnly)` has no `portfolioId` | consumer | `api.service.ts:340-344` | `8114f452d` | Low | — |
| P-7 | Control Lists admin routes are `@Roles(SYSTEM_ADMIN, TECHNICAL_SUPPORT)`; delete is physical with a usage `409`; deactivate is PATCH `isActive` | location | `control-lists.controller.ts:59-332`; `control-lists.service.ts:567-610`; `dto/update-control-list-value.dto.ts:62-63` | `8114f452d` | Low | — |
| P-8 | Values have no metadata column/table; client and server have no attribute concept | existence | scout: `grep -rn -i -E "attribute\|metadata\|attr_" domain/entities/control-lists` → only Nest/test metadata hits; `control-list-value.entity.ts:16-40` | `8114f452d` | High — reuse instead of add | — |
| P-9 | Org year view `GET organizational-structure/units` is `CENTER_ADMIN, SYSTEM_ADMIN`; `OrgStructureReadService` (`getYearView`, `resolve`) and `OrgUnitUsageRegistry` are exported | location | `organizational-structure.controller.ts:81-100`; `organizational-structure.module.ts:42`; `org-structure-read.service.ts:85,192` | `8114f452d` | High — D-KPI-11 | — |
| P-10 | `OrgUnitUsageRegistry` dedups by `consumerName`; `countByUnitIds` contract | location | `org-unit-usage.registry.ts` (class + `register` via `Map.set`) | `8114f452d` | Low | — |
| P-11 | Staff search `GET strategy-framework/staff` is `@Roles(ODS_ADMIN, SYSTEM_ADMIN)`; queries active `alliance_user_staff`, returns `{carnet,name,email}` | location | `strategy-framework.controller.ts:207-221`; `strategy-framework.service.ts:156-181` | `8114f452d` | Low | — |
| P-12 | Staff picker hard-codes `#staffPickerInput`; one production consumer `element-panel` | shared-state | `staff-picker.component.ts:54-55`; `grep -rn "staff-picker" client/research-indicators/src/app --include='*.ts' \| grep -v spec \| grep import` → `element-panel.component.ts:20` | `8114f452d` | Low — D-KPI-12 | — |
| P-13 | IOB carry forward copies `code` and `statement`; `409` when Y+1 has IOBs | location | `strategy-framework.service.ts:529,1086,1131-1176` | `8114f452d` | High — D-KPI-13 mapping fails | — |
| P-14 | No optimistic locking exists in the server | existence | `grep -rn "VersionColumn" server/researchindicators/src \| wc -l` → `0` | `8114f452d` | Low — D-KPI-6 | — |
| P-15 | Change log pattern: `org_unit_change_log` with `changes` json `{old,new}`, append-only, no FK | location | `org-unit-change-log.entity.ts:6-12,48-50` | `8114f452d` | Low | — |
| P-16 | ODS Admin route/guard/sidebar: routes `app.routes.ts:370-389` with `odsAdminGuard`; guard admits role 1 or 11; sidebar group `alliance-sidebar.component.ts:122-140` | live-path | files read at the cited lines | `8114f452d` | High — page unreachable | — |
| P-17 | Seed pattern: seed functions in `src/db/seeds/`, committed TS data in `seed-data/`, migrations `1795000000000…0003` newest locally and on `origin/dev`; `origin/staging` newest `1792764939185` | data-env | `ls src/db/seeds src/db/seeds/seed-data`; `git ls-tree --name-only origin/dev …/migrations/ \| grep '\.ts$' \| sort \| tail -1` → `1795000000003-seedStrategyFramework.ts` | `8114f452d` | Low — renumber | T-01 re-runs before writing |
| P-18 | `RolesGuard` lets `SYSTEM_ADMIN` through any `@Roles` | location | `roles.guard.ts:29` | `8114f452d` | Low | — |
| P-19 | `HumanCredentialGuard` exists and is used on child 3 writes | location | `strategy-framework.controller.ts:52,64,237` | `8114f452d` | Low | — |
| P-20 | Child 3 context read `GET strategy-framework/context` returns portfolios and default portfolio; client uses `GET_StrategyFrameworkContext` | location | `strategy-framework.controller.ts:94-97`; `framework.component.ts:182-191` | `8114f452d` | Low — own context route | — |
| P-21 | `DataTable` column types are `text\|code\|badge\|number` | consumer | `data-table.component.ts:12` | `8114f452d` | Low — D-KPI-9 | — |
| P-22 | `exportRowsToXlsx` loads `exceljs` dynamically and writes one sheet | location | `xlsx-export.util.ts:46-52` (scout `:47`) | `8114f452d` | Low | — |
| P-23 | **Resolved at T-12: 72 KPIs seeded (execution.md T-12).** The workbook holds the KPIs as the source spec says (≈67 rows, columns of src §4.2, 14 department columns, KPI-017/018 rows) | data-env | `UNVERIFIED — confirm at source before relying on it` | — | **High** — seed task and R-KPI-022 AC.1 change | seed task (T-14) first step, owner downloads the workbook |
| P-24 | The target DB of the KPI seed already has child 3's framework and 2026 IOBs (migration `1795000000003` applied) | data-env | `UNVERIFIED — confirm at source before relying on it` | — | **High** — seed migration fails on unresolved indicators | T-14 first step: `migration:show` on the local DB; Dev applies in order on deploy |
| P-25 | Child 3's framework renders provider counts on every row | other | `framework-view.util.ts:149-152,217` (Judge B, round 1) | `07ce1831d` | Low — totals not shown | — |
| P-26 | Portfolio 2 is id 2, years 2026–2030 | data-env | `1782328490591-CreatePlatformsTable.ts:14`; `SEED_PORTFOLIO_ID = 2` in `seed-data/strategy-framework.data.ts` | `8114f452d` | Low | — |
| P-27 | The KPI lists exist with fixed ids: category 1; lists 1 `kpi.unit_of_measure`, 2 `kpi.direction`, 3 `kpi.measurement_frequency`, 4 `kpi.level` (KLV), 5 `kpi.type`; values 1–17 = the 17 labels, 18–19 `kpi.type`; `uq_control_lists_key` unique | existence | `sed -n 40,46p` + `grep -n "'UOM-\|'DIR-\|'FRQ-\|'KLV-"` on `src/db/seeds/control-lists.seed.ts` (architect re-run); `1790900000001-createControlLists.ts:43` (Judge B) | `07ce1831d` | High — D-KPI-15 | — |
| P-28 | Other modules delete physically: framework elements and control-list values always; org units **when the entry's first version starts at or after the current year** (otherwise a logical delete) | shared-state | `strategy-framework.service.ts:334`; `control-lists.service.ts:591-603`; `organizational-structure.service.ts:600-665` (branch `:602-604`, Judge B round 1 re-check) | `07ce1831d` | High — D-KPI-4 | — |
| P-29 | The editor's child-3 reads exist for ODS Admin: `framework/editor`, `objectives`, `objectives/years`; client methods in `api.service.ts` | location | `strategy-framework.controller.ts:111,310,329`; `api.service.ts:1694-1758` (Judge A) | `07ce1831d` | Low — own routes | — |
| P-30 | Child 3's seed migration uses a dedicated query runner with its own transaction | location | `1795000000003-seedStrategyFramework.ts:12-16,48-53` (Judge B) | `07ce1831d` | Low | — |
| P-31 | The staff picker also hard-codes `staffPickerHint`; `ods-field-focus.spec.ts:17` reads its SCSS by path | consumer | `staff-picker.component.ts:54-55`; `ods-admin/ods-field-focus.spec.ts:17` (Judge B) | `07ce1831d` | Low | staff-picker task re-greps `staff-picker` over all specs |
| P-32 | `ControlListsModule` exports three providers (not the new service yet); `ControlListsService` is request-scoped through `CurrentUserUtil` | location | `control-lists.module.ts:38-42` (both judges) | `07ce1831d` | Low | — |
| P-33 | Child 3's open framework read (A1, no `@Roles`) returns responsibles with email | location | `strategy-framework.controller.ts:137` (A1 without `@Roles`); responsible view `framework-read.service.ts:151,562,580` (`s.email AS email`) | `07ce1831d` | Low — drop email from K11 | consumer-read task re-reads the view type |

## 14. Budget (tripwire for `/akili-execute`)

| Measure | Estimate |
| --- | --- |
| Tasks | 16 at design time → **18** at decomposition (tasks.md: editor split in two, docs/HITL task) |
| LOC (incl. tests) | ~~≈ 6,500 (server ≈ 3,600 · client ≈ 2,900)~~ **Re-estimated 2026-12-01 at the budget tripwire after T-04 (owner: "Continue, re-estimate"):** ≈ 16,500 (server ≈ 12,000 · client ≈ 4,500). Actuals T-01…T-04: server ≈ 4,230, about two thirds tests; the original figure under-counted tests. T-07 check stays · **Re-estimated again 2026-12-01 at the planned T-07 check (owner: "Continue, re-estimate"):** ≈ 21,500 (server ≈ 17,000 · client ≈ 4,500); server actuals after T-07 ≈ 9,880, mostly tests |
| Review rounds | ≈ 27 (1.5 per task × 18; rules-heavy service and editor tasks expected at 2) |

Depth check: **Full** confirmed — new module, schema in two modules, seed, three registries.

## 15. Open questions
None blocking. `UNVERIFIED` rows P-23 and P-24 are owned by tasks.

## 16. References
Proposal rev 4 · source spec v0.2 · archived child 1 (`2026-10-08-…control-lists`), `changes/control-lists-global-scope`, child 2 (`2026-11-10-…organizational-structure`), child 3 (`2026-11-30-…strategy-framework`) · Kaizen K-004, K-005, K-017, KZ-001, KZ-008, KZ-015, KZ-017.
