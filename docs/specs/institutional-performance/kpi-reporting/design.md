# Design — Report KPIs (`institutional-performance/kpi-reporting`)

## 0. Document control

| Field | Value |
| --- | --- |
| Spec path | `docs/specs/institutional-performance/kpi-reporting/` |
| Parent spec | `institutional-performance` (child 5 of `family.md`) |
| Requirements | `requirements.md` rev 3 (Q-17, Q-18, Q-19 answered 2026-12-07; Q-20 added 2026-12-10) |
| Status | **approved 2026-12-10** — Phase 2 gate passed with *Adjust and continue* (David Casañas, on the strength of judgment-day APPROVED). The adjustments are listed in §17; none was re-judged |
| Depth | Full: new module, schema in three modules, file storage, a new test runner |
| Approval Mode | `gated` |
| AI Agent | no |
| Increments | I1 core reporting · I2 shared contributions · I3 evidence · I4 STAR KPIs (proposal D-1) |
| Depends on | child 4 `institutional-indicators`, **done** (archived 2026-12-09; seam, completeness, change log, `KPI.REPORTING_YEAR`) |
| Base commit | `908899e92`; re-checked at `94aedd940` on 2026-12-10: `git diff --stat 908899e92 94aedd940 -- server/researchindicators/src client/research-indicators/src` → empty, so every verified premise still holds |

**What the owner decides at this gate** (each has a section below):

| # | Decision | Section | Recommendation |
| --- | --- | --- | --- |
| Q-8 | How a joint result is counted once (BR-12) | §5.6 | **Answered 2026-12-07 (owner)** — prevent at entry with *Shared with* (Draft included, status always shown) and a non-blocking warning; no subtraction |
| Q-11 | Where evidence files live, size limit, file types | §7.2 | **Answered 2026-12-07 (owner)** — SharePoint through Microsoft Graph, following the Reporting Tool's pattern; 10 MB, office/PDF/image/CSV types |
| Q-16 | Name and default of the reporting switch | §3.4 | **Answered 2026-12-07 (owner: "ok")** — `KPI.REPORTING_OPEN`, seeded `false` |

---

## 1. Summary

A new server module `kpi-reporting` stores one report per KPI-year and contributing unit. It writes a history row on every change. One pure calculator turns reports into KPI values, which the two new pages and the dashboard read all use. Child 4 gains a Draft / Published status, *Publish* / *Back to draft*, the unit-removal block, a STAR source [I4], and a real provider behind its report-count seam.

Write rights come from the org structure: the director or a delegate of a contributing unit, for the reporting year. ODS Admin and System Admin can write any report. Every signed-in user reads.

```mermaid
flowchart LR
  subgraph Client["STAR client"]
    H["Report KPIs home<br/>institutional-indicators/report-kpis"]
    P["KPI page<br/>…/report-kpis/:year/:kpiYearId"]
    S["KPI setup (child 4)<br/>+ status, Publish, STAR source"]
  end
  subgraph Server["kpi-reporting module"]
    RC["KpiReportingController<br/>/api/kpi-reporting"]
    AC["ReportingAccessService"]
    WR["ReportWriteService"]
    RD["ReportReadService"]
    CA["KpiReportCalculator (pure)"]
    SW["ReportingSwitchResolver (no cache)"]
    PR["KpiReportCountsProvider"]
    EV["EvidenceStorage [I3]"]
    ST["StarSourceRegistry [I4]"]
  end
  subgraph Existing
    K4["institutional-kpis (child 4)<br/>KpiReportCountRegistry · completeness · change log"]
    OS["OrgStructureReadService"]
    CL["ControlListMetadataService"]
    CFG["app_config"]
    RES["results (STAR)"]
    SP["SharePoint library<br/>(Microsoft Graph)"]
  end
  H & P --> RC
  S --> K4
  RC --> AC & WR & RD
  WR --> CA
  RD --> CA
  AC --> OS
  WR & AC --> SW --> CFG
  RD --> CL
  PR --> K4
  EV --> SP
  ST --> RES
```

---

## 2. Module layout

### 2.1 Server (`server/researchindicators/src`)

```
domain/entities/kpi-reporting/
├── kpi-reporting.module.ts           # imports InstitutionalKpisModule, OrganizationalStructureModule, ControlListsModule
├── kpi-reporting.controller.ts       # /api/kpi-reporting (RouterModule, §4)
├── entities/
│   ├── kpi-report.entity.ts
│   ├── kpi-report-history.entity.ts
│   ├── kpi-shared-contribution.entity.ts        [I2]
│   ├── kpi-shared-contribution-unit.entity.ts   [I2]
│   └── kpi-report-evidence.entity.ts            [I3]
├── dto/                               # SaveReportDto, SubmitReportDto, ReopenReportDto, query DTOs
├── services/
│   ├── reporting-access.service.ts    # who can write which unit (§6)
│   ├── reporting-switch.resolver.ts   # KPI.REPORTING_OPEN, no cache (§3.4)
│   ├── report-write.service.ts        # save / submit / reopen / admin edit + history (§5)
│   ├── report-read.service.ts         # home, KPI page, dashboard read
│   ├── kpi-report.calculator.ts       # pure, no DI dependencies (§5.5)
│   ├── kpi-report-count.provider.ts   # registers on KpiReportCountRegistry (§5.8)
│   ├── kpi-report-lookup.provider.ts  # registers on KpiReportLookup (§5.3)
│   ├── evidence-storage.service.ts    [I3]
│   └── star/                          [I4] star-source.registry.ts + one file per confirmed source
└── kpi-reporting.errors.ts            # conflict()/badRequest() helpers, same shape as child 4's kpi-errors.ts
```

- Register the module in **both** `domain/routes/main.routes.ts` (`path: 'kpi-reporting'`, as `institutional-kpis` at `:290-291`) **and** the entities module that imports it (KZ-017; child 4 §11).
- Child 4 changes live in `domain/entities/institutional-kpis/`: entity column, rules, write service (publish, unit-removal block), controller (two routes), and the read (status column).

### 2.2 Client (`client/research-indicators/src/app`)

```
pages/platform/pages/institutional-indicators/
├── report-kpis/
│   ├── report-kpis.component.ts            # S1 home
│   ├── kpi-report-page/kpi-report-page.component.ts   # S2
│   └── components/
│       ├── status-chip/                    # Not started / Draft / Submitted / Partial / Complete
│       ├── reporting-year-strip/
│       ├── department-selector/
│       ├── report-form/                    # my department's report
│       ├── other-department-card/
│       ├── shared-contributions-editor/    [I2] reuses app-kpi-unit-picker + app-unit-browse-dialog
│       ├── shared-with-me/                 [I2]
│       ├── evidence-editor/                [I3]
│       └── star-results/                   [I4]
shared/interfaces/kpi-reporting.interface.ts
shared/services/api.service.ts              # GET_KpiReporting*, PUT_KpiReport*, POST_KpiReport*
client/research-indicators/e2e/             # Playwright (D-12, §10)
```

- Route `institutional-indicators/report-kpis` and `institutional-indicators/report-kpis/:year/:kpiYearId`, lazy `loadComponent`, no role guard (every signed-in user, D-9). They sit under the platform shell's existing auth guard.
- Navigation (**amended 2026-12-16, owner**): a fifth top navbar option **Institutional Indicators** → `/institutional-indicators/report-kpis` in `alliance-navbar.component.ts` `options`, after *Results Dashboard*, as the mockup header shows. It matches by prefix so it stays active on `…/report-kpis/:year/:kpiYearId`. No role check. The sidebar group T-13 added is removed. *Was: a sidebar group, a misreading of D-8 "top-level" at specify time.*
- The KPI-setup pickers move or are re-exported for reuse. `KpiUnitPickerComponent` and `UnitBrowseDialogComponent` live in `pages/platform/pages/administration/ods-admin/kpi-setup/components/` (path corrected 2026-12-10; `find client/research-indicators/src/app -name 'kpi-unit-picker*'`). They gain an `excludeIds` input so the report's own unit cannot be picked. Their KPI setup consumers stay unchanged.

---

## 3. Data model

### 3.1 Changes to child 4 tables

| Table | Column | Type | Notes | Inc. |
| --- | --- | --- | --- | --- |
| `institutional_kpi_years` | `status` | `enum('DRAFT','PUBLISHED') NOT NULL DEFAULT 'DRAFT'` | Every existing row becomes `DRAFT` (D-7). Index `(portfolio_id, year, status)` | I1 |
| `institutional_kpi_years` | `star_source` | `varchar(64) NULL` | Key from the fixed list (§9); `NULL` = reported by units | I4 |

`status` is **not** part of `row_version`'s compare-and-set fields. Publish and Back to draft use the same `row_version` check as any edit, and they bump it.

### 3.2 New tables (all `utf8mb4`; every entity extends `AuditableEntity`)

**`institutional_kpi_reports`** [I1]

| Column | Type | Notes |
| --- | --- | --- |
| `id` | bigint PK | |
| `kpi_year_id` | bigint FK → `institutional_kpi_years.id` **ON DELETE RESTRICT** | Child 4 already blocks deleting a KPI-year with reports (`kpi-write.service.ts:413-418`). The FK makes it a database guarantee |
| `org_unit_id` | bigint FK → `org_units.id` | The permanent unit ID (child 2) |
| `status` | `enum('DRAFT','SUBMITTED')` | *Not started* = no row (R-RPT-005) |
| `value` | `decimal(18,4) NULL` | Same scale as child 4 targets (D-KPI-5); Yes/No as 1/0 |
| `description` | `text NULL` | |
| `row_version` | int NOT NULL DEFAULT 1 | Explicit increment, as child 4 D-KPI-6 |
| `last_saved_by` | **bigint** FK → `sec_users.sec_user_id` | `sec_user_id` is `bigint` (P-22); an `int` FK would not apply |
| `last_saved_at` | datetime | |
| `last_saved_capacity` | varchar(16) | `UNIT` or `ADMIN` |
| `submitted_by` / `submitted_at` | bigint NULL / datetime NULL | Cleared on Reopen |
| **unique** | `uq_kpi_report_year_unit (kpi_year_id, org_unit_id)` | One report per KPI-year and unit. Two concurrent first saves are serialised by the KPI-year lock (§5.1 step 0): the second one sees the new row and gets the version `409`. The key is the database backstop if a path ever skips the lock (NFR-RPT-003; JD-W2) |

**`institutional_kpi_report_history`** [I1] — append-only, the same pattern as `org_unit_change_log` (child 4 P-15)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | bigint PK | |
| `report_id` | bigint FK → reports (RESTRICT) | Reports are never deleted while history exists |
| `action` | `enum('SAVE_DRAFT','SUBMIT','REOPEN','ADMIN_EDIT')` | |
| `sec_user_id`, `user_name`, `carnet` | bigint FK, varchar(255), varchar NULL | The name and carnet are snapshotted, so the history reads correctly after the user leaves (R-RPT-009 asks for the carnet; B-5) |
| `capacity` | varchar(64) | Unit acronym, or `Admin` |
| `changes` | json | `{ field: { old, new } }`; `sharedContributions` and `evidence` as whole-list snapshots [I2, I3] |
| `recorded_at` | datetime(3) | Not named `created_at`, which `AuditableEntity` already maps (A-9) |

**`institutional_kpi_shared_contributions`** [I2]: `id`, `report_id` FK (CASCADE), `value decimal(18,4)`, `description text NOT NULL`, `position smallint`.

**`institutional_kpi_shared_contribution_units`** [I2]: `shared_contribution_id` FK (CASCADE), `org_unit_id` FK. PK on both. A check in the service (not the database) refuses the report's own unit.

**`institutional_kpi_report_evidence`** [I3]

> **Scope change 2026-12-15 (Héctor via Manuel):** evidence is **links only** for now; file upload and SharePoint are parked (T-21). The I3 migration ships only the LINK columns: `id`, `report_id`, `kind enum('LINK')`, `url` NOT NULL, `label`, `added_by`, `added_at`. The FILE columns below (`drive_item_id`, `folder_path`, `file_name`, `mime_type`, `size_bytes`) and the `FILE` enum value are added by a later migration when T-21 is reopened. Until then, links arrive only through R3/R4 `links`, and no R7 creates a report.

| Column | Type | Notes |
| --- | --- | --- |
| `id`, `report_id` FK NOT NULL (CASCADE) | | Every item belongs to a report row from the start: R7 creates the Draft report when none exists (§5.1). A crash between upload and commit, or a failed best-effort delete, can still leave an orphan drive item; it is logged with its item id and folder path, and no automatic sweep is built (JD-N1, §7.2) |
| `kind` | `enum('FILE','LINK')` | |
| `url` | varchar(2048) NULL | LINK: `http(s)` only |
| `label` | varchar(255) NULL | |
| `drive_item_id` | varchar(128) NULL | FILE: the SharePoint drive item id returned by Graph |
| `folder_path` | varchar(512) NULL | FILE: `/<year>/<KPI code>/<unit acronym>`; the stored name is `<KPI code>-<unit acronym>-<uuid8>.<ext>`, never the user's file name |
| `file_name`, `mime_type`, `size_bytes` | | FILE only; the file name is sanitized for display |
| `added_by`, `added_at` | bigint FK → `sec_users.sec_user_id`, datetime | |

### 3.3 Control-list metadata (child 4 R-KPI-004) [I1]

One migration adds two system attributes through the same insert path as `kpi-list-attributes.seed.ts` (`data_type` `CHOICE` and `BOOLEAN` exist, `:22`):

| List | `attr_key` | Type | Required | Default | Seeded values |
| --- | --- | --- | --- | --- | --- |
| `kpi.unit_of_measure` | `aggregation` | CHOICE `SUM`,`AVERAGE`,`ALL_YES` | yes | `SUM` | Count, USD → `SUM`; Percentage, Score, Ratio, Days → `AVERAGE`; Yes/No → `ALL_YES` |
| `kpi.direction` | `lower_is_better` | BOOLEAN | yes | `false` | Decrease → `true`; Increase, Maintain within range → `false` |

The migration follows child 4's seed: values are resolved by **fixed value id** (unit of measure 1–7, direction 8–10), after asserting that each id belongs to its list, never by code or label (`kpi-list-attributes.seed.ts:16-18,40-60`; JD-W5). The seeded names above match the control-lists seed (`control-lists.seed.ts:176-249`: 1 Percentage, 2 Count, 3 Days, 4 Score, 5 USD, 6 Ratio, 7 Yes/No, 8 Increase, 9 Decrease, 10 Maintain within range; read 2026-12-10). Its `down` removes only these two attributes and their value rows. A unit of measure or direction added later gets the attribute's default (`SUM`, `false`) through child 4's default back-fill (B-11); the task confirms that path.

### 3.4 Reporting switch (Q-16) [I1]

| Item | Value |
| --- | --- |
| Key | **`KPI.REPORTING_OPEN`** — enum member `KPI_REPORTING_OPEN` next to `KPI_REPORTING_YEAR` (`app-config-key.enum.ts:10`) |
| Value | `simple_value` `'true'` or `'false'` (case-insensitive, trimmed) |
| Seed | `'false'`, with a description that says "Turn on only after evidence (I3) is deployed" (D-14). The seed migration follows `1795100000004-seedKpiReportingYear.ts` |
| Read | `ReportingSwitchResolver.isOpen()` reads `app_config` through `DataSource` on **every** call, with no cache. It is a singleton and does not inject the request-scoped `AppConfigService` (the same reasons as `kpi-reporting-year.resolver.ts:8-9`, K-016) |
| Missing, inactive or unparseable | `false`, plus `LoggerUtil.warn` (R-RPT-002 AC.3) |
| Edited in | *Configuration variables*, as `KPI.REPORTING_YEAR` |

### 3.5 Migrations (append-only; numbers checked again at T-01)

Numbered after the newest migration on any remote branch (`1796915981034-addOrcidIdToAllianceUserStaff`, on `origin/dev`, `origin/staging` and `origin/main` since 2026-12-10, P-8), not only after this branch's last one, so they stay in order once the branch reaches `dev`. Renumbered on 2026-12-10 from `17965…` to `17970…`.

| # | Name | Content | Inc. |
| --- | --- | --- | --- |
| `1797000000000` | `addKpiYearStatus` | `status` column + index; existing rows `DRAFT` | I1 |
| `1797000000001` | `extendKpiChangeLogActions` | `institutional_kpi_change_log.action` enum + `'publish','unpublish'` (P-23); `KpiChangeAction` and the history labels follow | I1 |
| `1797000000002` | `createKpiReports` | reports + history | I1 |
| `1797000000003` | `seedKpiReportingAttributes` | §3.3 | I1 |
| `1797000000004` | `seedKpiReportingOpen` | §3.4 | I1 |
| `1797000000005` | `createKpiSharedContributions` | two tables | I2 |
| `1797000000006` | `createKpiReportEvidence` | evidence table | I3 |
| `1797000000007` | `addKpiYearStarSource` | `star_source` | I4 |

The Dev pipeline applies migrations on merge to `dev` (root `CLAUDE.md` §4.3, 2026-08-27 correction). On Prod this is unverified.

---

## 4. API

Base `/api/kpi-reporting`, **unversioned** (no `@Version`, root `CLAUDE.md` §4.1). Responses use the `ServerResponseDto` envelope. Every handler declares `@ApiTags('KPI reporting')`, `@ApiBearerAuth`, `@ApiOperation` and per-parameter docs. Writes add `HumanCredentialGuard` (child 4 P-19), so machine tokens cannot write.

**Roles legend:** *Any* = any authenticated user; no `@Roles`. *Access* = `ReportingAccessService` decides (§6), not `@Roles`.

| # | Method + path | Who | Input | Data | Errors | Inc. |
| --- | --- | --- | --- | --- | --- | --- |
| R0 | `GET /context` | Any | — | `{ reportingYear, open, portfolioId, deadline, years: {year, state: 'OPEN'\|'CLOSED'\|'NOT_OPEN'}[], myUnits: {id, acronym, name}[], isEditor }` | 409 reporting year not set | I1 |
| R1 | `GET /?year&unitId?` | Any | query | `{ tiles, units: SelectorUnit[], rows: HomeRow[] }`; each row has chips per unit, target, value, method line, partial/complete, `star` | 400 year | I1 |
| R2 | `GET /:kpiYearId?unitId?` | Any | — | `KpiReportPage` (header, cards, `jointReporting: boolean` and, for joint KPI-years only, `structure[]` `{id, name, acronym, parentId}` of the units covering the reporting year (B-4) — else `[]` — the picker's unit source for every user (amended 2026-12-14, T-19 owner decision), `reports[]` per contributing unit with `canEdit`, `rowVersion`, its own `sharedContributions[]` `{value, description, orgUnitIds[]}` [I2] (amended 2026-12-14, T-17 review), `sharedWithMe[]` [I2] for `unitId`, `evidence[]` [I3], `star` [I4]) | 404 (incl. Draft KPI-year: reads hide it) | I1 |
| R3 | `PUT /:kpiYearId/units/:orgUnitId` | Access | `SaveReportDto { rowVersion: number\|null, value?, description?, sharedContributions?: {value, description, orgUnitIds[]}[], links?: {url,label}[] }` | `KpiReport` + `warnings[]` (reciprocal entries, §5.6) [I2] | 400 field rules · 403 · 404 · 409 version / closed / submitted / year | I1 |
| R4 | `POST /:kpiYearId/units/:orgUnitId/submit` | Access | same as R3 | `KpiReport` | 400 `{ missing: ['value','description','evidence'] }` · 403 · 409 | I1 |
| R5 | `POST /:kpiYearId/units/:orgUnitId/reopen` | Access | `{ rowVersion }` | `KpiReport` | 403 · 409 | I1 |
| R6 | `GET /read?year` | Any | — | `DashboardKpi[]` (R-RPT-018) | 400 | I1 |
| R7 | `POST /:kpiYearId/units/:orgUnitId/evidence/files` | Access | `multipart/form-data`: `file`, `rowVersion` (`null` when no report yet) | `{ evidence: EvidenceItem, report: KpiReport }`. The file is attached at once: when no report exists, R7 creates it as Draft (history `SAVE_DRAFT`) and bumps `row_version` (§5.1, §7.2) | 400 size/type/11th item · 403 · 409 (same gates as R3) | I3 — **parked 2026-12-15** (T-21) |
| R8 | `GET /evidence/:evidenceId/file` | Any | — | the file, proxied from Graph `/content`, `Content-Disposition: attachment` with the original name | 404 | I3 — **parked 2026-12-15** (T-21) |
| R9 | `GET /:kpiYearId/star-results` | Any | — | `{ value, asOf, formula, rule, countsByStatus, results[] }` | 404 · 409 no source | I4 |

**R3 semantics** (one endpoint for *Save draft* and *Save changes*):

| Stored status | Caller | Result | History action |
| --- | --- | --- | --- |
| none / Draft | unit member or ODS editor | Draft | `SAVE_DRAFT` |
| Submitted | unit member | `409` *"This report is submitted. Reopen it to make changes."* | — |
| Submitted | ODS editor | stays Submitted; the submit rules re-run (`missingForSubmit`), and an edit that leaves the report incomplete → `400 { missing }` (D-RPT-14, owner 2026-12-11) | `ADMIN_EDIT` |

`rowVersion: null` means "I expect no report yet". If a row exists, the response is a `409` version conflict.

`links` is the **whole list** (official scope change, 2026-12-15): omitted = evidence unchanged; given = it replaces the stored list. A stored row whose `url` and `label` match a sent item is kept (its `added_by`/`added_at` stay); the rest are deleted and the new ones inserted. **Order (owner, 2026-12-15):** kept rows keep their stored order and new rows follow in the order sent; the stored list is read back in that order and the history snapshot uses it, so a request that only reorders links changes nothing (no write, no history row). STAR only adds and removes links. `keepEvidenceIds` is **removed**. *(Before 2026-12-15 the design had `keepEvidenceIds` as a replace set of ids plus `links` for additions, and file items through R7 — both superseded.)*

**Child 4 additions** (base `/api/institutional-kpis`, roles `ODS_ADMIN, SYSTEM_ADMIN` as every write there, P-3):

| # | Method + path | Input | Errors | Inc. |
| --- | --- | --- | --- | --- |
| K12 | `POST /:kpiYearId/publish` | `{ rowVersion }` | 409 `{ missing: [...] }` (completeness) · 409 version | I1 |
| K13 | `POST /:kpiYearId/unpublish` | `{ rowVersion }` | 409 *"N reports exist for this KPI in <Y>."* | I1 |
| K5 | `PATCH /:kpiYearId` (existing) | + `starSource?: string\|null` [I4] | + 409 when a Published KPI-year becomes incomplete; + 409 unit removal with a report (R-RPT-016) | I1, I4 |
| K1/K2 | existing reads | + `status`, + `starSource` | — | I1, I4 |

Literal routes (`context`, `read`, `evidence`) are declared **before** `/:kpiYearId`, and a controller test asserts it (child 4 JD-9).

---

## 5. Workflows and business rules

### 5.1 Write pipeline (R3, R4, R5, R7)

All of it runs in one transaction. **R7 is the exception** (JD-N1): it runs the gates of step 3 once read-only, uploads, and only then runs this pipeline from step 0, re-running every gate (§7.2 *Order of R7*).

0. Lock the KPI-year row: `SELECT … FOR UPDATE` on `institutional_kpi_years`. This serialises writes per KPI-year, so a joint-reporting change in KPI setup and a report save cannot interleave.
1. Validate the DTO shape (`class-validator`). Values are JSON numbers with |x| < 1e14 and ≤ 4 decimals.
2. Load the snapshot:
   - the KPI-year (`status`, `year`, `joint_reporting`, `target_mode`, units, unit-of-measure metadata through `ControlListMetadataService.forValueIds`, `star_source`);
   - the report, with a **plain read, no `FOR UPDATE`** (D-RPT-13, owner 2026-12-11). The KPI-year lock of step 0 already serialises every writer of this KPI-year, and step 0 is the transaction's first statement, so the read view opens after the previous writer committed;
   - the reporting year (`KpiReportingYearResolver.resolve`, no cache) and the switch (`ReportingSwitchResolver.isOpen`).
3. Gates, in this order, each with its own error:

   | Gate | Error |
   | --- | --- |
   | KPI-year not found | 404 |
   | KPI-year is Draft | 409 *"<KPI> is not published for <Y>."* (R-RPT-003: writes `409`; reads R2/R8/R9 answer 404) |
   | `year ≠ reportingYear` | 409 *"<Y> is closed for reporting."* |
   | `orgUnitId` not a contributing unit | 403 *"<unit> does not contribute to this KPI."* |
   | caller not allowed for this unit (§6) | 403 |
   | unit caller and switch off | 409 *"Reporting is closed."* |
   | version mismatch | 409 `{ field: 'rowVersion', changedBy, changedAt }` (as child 4 `versionConflict`, `kpi-write.service.ts:1050`) |
   | unit caller, stored Submitted, R3, R4 or R7 | 409 *"This report is submitted. Reopen it to make changes."* (R-RPT-008 AC.1: any unit write but Reopen) |
   | R5 and stored status is not Submitted | 409 *"Only a submitted report can be reopened."* |

4. Field rules (`ReportRules.validate`, pure):
   - the value follows the unit-of-measure metadata (`min`, `max`, `decimals`, Yes/No → 0/1), R-RPT-006;
   - with entries: no typed value (400), own unit refused, each entry needs ≥ 1 unit, a value and a description [I2];
   - links `http(s)`, at most 2048 characters [I3];
   - STAR KPI: a typed value or evidence → 400 [I4].
5. On submit (R4), `ReportRules.missingForSubmit(snapshot)` returns the ordered missing keys; a non-empty list → `400 { missing }`. **Before I3**, `evidence` is never in the list (R-RPT-007).
6. Compute the stored value. With entries, it is the sum of the entry values (R-RPT-020).
7. Diff old/new. When **nothing changed and the status does not change**, return the report unchanged: no write, no history row (R-RPT-009 AC.1). Otherwise:
   - upsert the report and bump `row_version`;
   - replace the entries;
   - replace the stored links with the sent `links` list when it is given (R3/R4); *(R7 attach parked with T-21)*;
   - write one history row.
8. Return the report.

### 5.2 Statuses

```mermaid
stateDiagram-v2
  [*] --> NotStarted
  NotStarted --> Draft: Save draft (R3)
  NotStarted --> Submitted: Submit (R4)
  Draft --> Draft: Save draft
  Draft --> Submitted: Submit
  Submitted --> Draft: Reopen (R5)
  Submitted --> Submitted: Save changes (ODS editor, R3)
```

### 5.3 Publish and Back to draft (K12, K13)

| Action | Gates | On success |
| --- | --- | --- |
| Publish | lock the portfolio row (child 4 D-KPI-17) → version → `completeness(state)` empty (`kpi-rules.service.ts:316`) | change-log `publish` (new enum value, migration `1797000000001`) |
| Back to draft | version → report-count seam `reports = 0` | change-log `unpublish` |
| K5 edit of a Published KPI-year | after child 4's own rules, `completeness` of the **new** state must be empty, else 409 `{ missing }` | — |
| K5 unit removal | for each removed unit with a report row (Draft or Submitted) → 409 naming the unit and status | — |
| Carry forward (K7) | — | new rows take the column default `DRAFT` |

The unit-removal check reads the reports table directly, through a small `KpiReportLookup` port that child 4 defines and this module implements. It is registered like the count seam and returns an empty result when no provider is registered. This keeps child 4 free of an import on this module.

### 5.4 Reopen

R5 (Submitted → Draft):

- clears `submitted_*`;
- unit members can reopen only while the switch is on; ODS editors can always reopen;
- writes a `REOPEN` history row.

### 5.5 Calculator (R-RPT-010, R-RPT-011)

`KpiReportCalculator.compute(kpi, reports)` is pure, with no database access and no DI. Its input is:

- the KPI-year: target, target mode, unit targets, `aggregation`, `lowerIsBetter`, contributing units in structure order, and the STAR value [I4];
- the reports: unit, status, value, entries.

The read services and the dashboard read all call it. Steps:

1. `submitted` = the reports with status `SUBMITTED`. Drafts are dropped here and **only** here (DC-1 mutation: drop this filter → the "Drafts never count" test goes red).
2. Value:

   | Case | Value | Method line |
   | --- | --- | --- |
   | STAR [I4] | STAR value | "Achieved in STAR" |
   | `submitted` empty | `null`, shown as "—" | "Nothing submitted yet" |
   | 1 contributing unit | that value | "Value submitted" |
   | `SUM` | Σ submitted values (no deduction, §5.6) | "Sum of submitted" |
   | `AVERAGE` | arithmetic mean | "Average of submitted" |
   | `ALL_YES` | 1 when every submitted value = 1, else 0 | "Yes only if all submitted say Yes" |

3. `% of target`:
   - `target` is null → `null` ("Not set"), and the KPI is excluded from averages and from the "reaching target" count;
   - otherwise compute `lowerIsBetter ? (value = 0 ? 100 : target/value×100) : value/target×100`, then `min(100, round(·))`. A target of 0 with higher-is-better → 100 when value ≥ 0 (Q-20, owner approved 2026-12-07).
4. Unit progress (only *By unit*): the same formula per unit, against its unit target.
5. `partial = |submitted| < |contributing units|`, chip *"Partial · X of N submitted"* or *"Complete · N of N"*.
6. Counts: `draft`, `notStarted`.

The rounding is `Math.round` on the server only (the client shows what the server returns).

### 5.6 Joint result reported once — prevention (Q-8, owner 2026-12-07) [I2]

**Decision.** The system does **not** subtract joint results. A joint result is reported once, by the unit that reports it first. Every other unit it names sees it under *Shared with <unit>* (§5.7), with its status, even in Draft, and leaves it out of its own value. The KPI value is the plain aggregation of §5.5.

**Reciprocal warning** (non-blocking). On R3/R4, after the field rules, `ReportRules.reciprocalWarnings(snapshot)` checks each entry of the saved report. For each unit X that the entry names, it looks for an entry in X's report (any status) that names this report's unit or one of its sub-units. Each hit becomes `{ unitId, unitName, value }`. The response carries `warnings[]`; the client shows *"<X> already reported a shared contribution with <unit> (<value>). If it is the same result, do not add it again."* above the buttons. One query per save over the entries of the same KPI-year.

**Example (KPI-127).** SPEC reports 7: 4 with Africa and 3 with Americas, in Draft. Africa opens KPI-127 and sees *Shared with Africa: SPEC · 4 · Draft*. Africa reports only its other work. If Africa still adds 4 naming SPEC, it gets the warning; if it submits anyway, the value is 11. The double count stays visible to ODS in the *Contributions from other departments* cards.

**Accepted consequence.** The credit stays with the reporting unit; in *By unit* mode the other unit does not count it against its own target.

**Rejected options** (kept for the record):

| Option | Rule | Why rejected |
| --- | --- | --- |
| A — mockup | Subtract 1 per pair of submitted reports that name each other | Wrong when a shared value is not 1 (KPI-127: 10 instead of 7) and for three units (0 instead of 1) |
| B — automatic | Pair entries in structure order and subtract the smaller value | Guesses: two different results between the same units are deducted as one |
| C — confirm | The receiving unit confirms another unit's entry; confirmed pairs count once | Exact, but adds a confirmation step; prevention reaches the same outcome with no extra action |

### 5.7 Shared with my unit [I2]

Read the entries of **other** units' reports, in any status, that name the selected unit or one of its sub-units in the reporting year. Each shows the report status chip. The result is never added to the value (BR-13). Sub-units come from a new read method, `OrgStructureReadService.descendants(unitId, year)`, built on parent links of versions **covering** the reporting year (B-4), not on `findActiveChildren`'s from-year rule (`org-hierarchy.util.ts:211`) (corrected 2026-12-14, T-18 review); the read service has no children method today (P-12).

### 5.8 Report-count provider (R-RPT-017)

`KpiReportCountsProvider.onModuleInit` (as built in T-08; renamed 2026-12-11) registers `{ consumerName: 'KPI reporting', countByKpiYearIds }` on `KpiReportCountRegistry` (`kpi-report-count.registry.ts:29`), behind an idempotence guard on `getConsumerNames()` (`:33`). It makes one grouped query:

- `reports` = report rows (Draft or Submitted);
- `sharedContributions` = entry rows [I2], 0 before I2.

### 5.9 Side effects

None outside the database. `LoggerUtil` logs:

- `warn` on a missing switch value or reporting year;
- `log` on publish and unpublish.

No OpenSearch, Socket.IO or RabbitMQ.

---

## 6. Access (R-RPT-004)

`ReportingAccessService.writableUnits(user, year): Set<orgUnitId>` resolves rights on every write, with no cache (AC.3: a removed delegate loses access on the next request):

1. `carnet` = `sec_users.carnet` of `request.user.sec_user_id` (`sec-user.entity.ts:55-59`). When the carnet is `NULL`, the set is empty.
2. The units whose **version covering `year`** has `director_carnet = carnet`, or that have a delegate `staff_carnet = carnet` on that version. This is a new method, `OrgStructureReadService.unitsManagedBy(carnet, year)`, implemented as one SQL query in the org-unit repository. No such query exists today (P-11).
3. Membership is exact: a director of a parent unit does **not** gain the sub-units' reports (R-RPT-004 says "of that unit").

| Caller | Write unit U on KPI-year K |
| --- | --- |
| `roles ∋ ODS_ADMIN (11)` or `SYSTEM_ADMIN (1)` | yes — capacity `Admin`; ignores the switch |
| U ∈ `writableUnits` and U contributes to K | yes — capacity = U's acronym |
| otherwise | 403 |

Reads (R0–R2, R6, R8–R9) are open to any authenticated user (D-9). R0 returns `myUnits` and `isEditor`, so the client can mark the selector and show the badge. The client never decides a write.

---

## 7. Integrations

### 7.1 Org structure, Control Lists, app config

- Read-only use of `OrgStructureReadService`, which gains two methods: `unitsManagedBy` and `descendants`.
- `ControlListMetadataService` (exported, `control-lists.module.ts:52`) reads the two metadata attributes.
- `app_config` is read by `DataSource` (§3.4).

### 7.2 Evidence storage — SharePoint (Q-11, owner 2026-12-07) [I3] — **PARKED 2026-12-15**

> **Scope change 2026-12-15 (Héctor via Manuel):** evidence is **links only** for now; file upload and SharePoint are parked (T-21). Héctor decided file upload is not developed yet. This section stays as the design for when it is reopened; nothing in it is built in I3, and its prerequisites do not gate I3. T-21 is parked; T-22…T-24 deliver links only.

**Decision.** Evidence files live in a SharePoint document library, written and read through Microsoft Graph. This follows the pattern the Reporting Tool (`AllianceBioversityCIAT/onecgiar_pr`) runs in production, in `onecgiar-pr-server/src/shared/services/share-point/share-point.service.ts` (read 2026-12-07, P-21). STAR has no SharePoint or Graph code today (P-13).

| Piece | Reporting Tool | STAR (this design) |
| --- | --- | --- |
| Identity | Entra ID app, *client credentials* token from `login.microsoftonline.com/<tenant>/oauth2/v2.0/token`, cached in memory until it expires | Same flow, through **STAR's own** app registration; `@azure/identity` `ClientSecretCredential` (already in `package.json:46`, unused) |
| Configuration | `sp_*` rows in its global-parameters table, the client secret included | Tenant, app id, site id and drive id as `app_config` keys; the **client secret only as an environment secret**, never in the database |
| Folders | `/<phase>/Result <code>` | `/<year>/<KPI code>/<unit acronym>`, created on demand (`items/root:<path>` PUT) |
| Upload | Server creates an upload session; the **browser** PUTs the bytes (`createUploadSession`); a server-side variant `uploadFromStream` exists | **Server-side only** (as `uploadFromStream`): R7 receives the file through `multer` (memory, 10 MB limit), validates it, creates the session and PUTs it in one request with an **explicit `Content-Length`** (their production failure without it) and a 30 s timeout |
| Reading | A sharing link (`createLink`, scope `anonymous` or `organization`) stored and opened by the user | **No sharing links.** R8 proxies Graph `/items/{id}/content` after STAR's own authentication, so every signed-in STAR user reads (D-9) and nobody else does. This avoids their documented problem: revoking an anonymous link is not reliable |
| Delete | Graph delete | Removing an item from a report deletes the drive item after the database commit; a failed delete is logged, never shown to the user |
| Order of R7 (JD-N1, 2026-12-10) | — | **(1)** the §5.1 gates run read-only, without the lock, so a refused caller never pushes a file; **(2)** the file is validated and uploaded, outside any database lock, so a slow Graph call (up to 30 s) never blocks KPI-year writes; **(3)** the transaction takes the KPI-year lock, **re-runs every gate** and the 10-item cap, attaches the item, writes history and commits. If step 3 fails, R7 deletes the drive item it just created; a failed delete, or a crash between steps 2 and 3, leaves an orphan, which is logged with its item id and `folder_path`. No automatic sweep is built |
| History for R7 (JD-N2) | — | An upload **is** a change. R7 on a missing or Draft report writes `SAVE_DRAFT`; an ODS editor's R7 on a Submitted report writes `ADMIN_EDIT`. `changes` = `{ evidence: { old: [...], new: [...] } }`, whole-list snapshots as for R3 |

**Limits:**
- **10 MB** per file and 10 items per report;
- types `pdf, docx, xlsx, pptx, csv, png, jpg`, checked by extension **and** by magic bytes (possible because the bytes pass through the server);
- stored names come from the KPI code, unit and a random id, never from the user's file name; the original name is kept in `file_name` for display and download.

**Prerequisites (human steps, before I3 ships to an environment):**
1. IT of CGIAR registers an Entra ID application for STAR, with Graph access to **one** site or library for KPI evidence (preferably `Sites.Selected` on that site), and grants admin consent.
2. The site or library exists, and ODS gets read access to browse the evidence there.
3. The STAR server in each environment can reach `login.microsoftonline.com` and `graph.microsoft.com` (P-18).

Until all three are done in an environment, I3 is not deployed there and the reporting switch stays off (D-14). *(Superseded 2026-12-15 for links-only I3: these gate file upload only, once reopened.)*

### 7.3 STAR results [I4]

- **Source:** `results` (`result.entity.ts:53`), with `report_year_id` (`:134-140`), `result_status_id` (`:143-150`), `indicator_id`, and `result_official_code`. Of the type tables, only `result_policy_change` has a stage (`policy_stage_id`, `:30-33`); the others have no status column (P-17).
- **Registry:** `StarSourceRegistry` maps each key to a class with `compute(year): { value, results[], countsByStatus, formula, rule }`. Each class is one parameterised SQL query over non-snapshot, active results of the year.
- **Status:** the statuses that count (e.g. `SUBMITTED=2`, `ACCEPTED=3`, `APPROVED=6`, `OICR_APPROVED=10`, `PUBLISHED=14`; enum `result-status.enum.ts:7-21`) are **per source**, and ODS confirms them under Q-13.
- **Contents:** the keys and SQL are **not designed here**. This section is completed when Q-13 is answered, before I4's tasks start (proposal R-11).
- **Links:** results link to `/result/:code` (`app.routes.ts:95-96`).

---

## 8. Frontend

### 8.1 Pages

- **S1 home** (R-RPT-012): page header, reporting-year strip, department selector, tiles, filters, `p-table` with paginator, *Show all* after 20 rows, a row click opens S2. Table data and tiles come from R1; filtering and sorting run on the client over the returned rows (72 rows).
- **S2 KPI page** (R-RPT-013…015): header with the calculation box, chips, owner and custodian; two cards; *My department's report* (`report-form`); *Contributions from other departments*.
  - ODS editor: a unit selector at the top of the form sets `unitId` and switches to admin edit.
  - Save → R3; Submit → R4; Reopen → R5.
  - `409` version → an alert with **Reload**, as in child 4 §6.4.
- **State per persona** is computed from R2's `canEdit`, the report status and R0's `open`. Each state from R-RPT-014 has its own template branch and a test.
- **Signals** for page state; `ApiService` for HTTP; standalone components only.

### 8.2 Chips and tokens (NFR-RPT-005)

| Chip | Text | Token pair |
| --- | --- | --- |
| Not started | "Not started" | existing `--ac-grey-800` on `--ac-grey-100` (`#4c5158` / `#f4f7f9`) |
| Draft | "Draft" | existing `--ac-warning-fg` on `--ac-warning-surface` (`#8a4b08` / `#fff8e6`) |
| Submitted, Complete | "Submitted", "Complete · N of N" | existing `--ac-green-600` on `--ac-green-100` (`#235b2d` / `#d3e7d5`) |
| Partial | "Partial · X of N submitted" | the Draft pair (amber) |
| KPI setup: Draft / Published (KPI-year) | "Draft", "Published" | Draft: the Draft pair (amber). Published: the Submitted pair (`--ac-green-600` on `--ac-green-100`, 6.20:1) — added 2026-12-14 at T-12, accepted by the owner at the visual check |

**No new tokens** (2026-12-07, after the design review A-17 and the STAR alignment of the mockup): every colour comes from `client/research-indicators/src/styles/colors.scss`. Components use `var(--ac-…)` or the `.abc-*` / `.atc-*` classes. The contrast of each pair is checked once with a script in the task (≥ 4.5:1) and recorded.

**STAR form conventions** (`styles/custom-fields.scss`, `docs/ux-ui/design.md` §7.1): field labels use `.label` (Space Grotesk 14 px, `--ac-primary-blue-400`); form section headings use `.section-title`; helper text uses `.description`; controls are STAR's wrapped PrimeNG components (`app-input`, `dropdown`, `custom-tag`, `custom-progress-bar`), not native controls. *(Clarified 2026-12-14, T-14/T-15 reviews: where a wrapper is bound to the result form machinery or does not fit, as with a page filter, a toggle group or a stand-alone report field, the PrimeNG component or directive is used directly: `pInputText`, `pTextarea`, `p-select`, `p-selectbutton`, `p-button`. A native control styled by hand is never used.)*

| Mockup deviation | Reason | Built as |
| --- | --- | --- |
| Muted text `--ac-grey-800` instead of `.description`'s `--ac-grey-700` | `#777c83` on white is 4.4:1, below AA for body text | `.description` with a local override to `--ac-grey-800`, recorded as a design-token finding for `docs/ux-ui/design.md` |
| `.section-title` in `--ac-grey-800` instead of `--ac-grey-500` | `#a2a9af` on white is 2.4:1 | same override; same finding |
| Primary buttons `--ac-light-blue-400` (`#035ba9`) | white text 6.9:1; STAR's Aura primary `#1689ca` gives 3.6:1 | STAR's primary button component, whatever its theme colour is |

### 8.3 Visual source

Claude Design artifact *Institutional monitoring framework*, version `1796681033-5cdc` (2026-12-07), pages *Report KPIs* and *Institutional Indicators*. It replaces mockup v89 (proposal D-13). Local copy and screenshots: `mockup/` in this spec folder.

| Item | Value |
| --- | --- |
| STAR alignment (2026-12-07, version `1796681033-5cdc`) | Every colour mapped to a `colors.scss` token; labels in Space Grotesk as `.label`; KPI setup section headings as `.section-title`; page background `--ac-background`. Native selects and inputs stay in the mockup; the build uses STAR's components (§8.2) |
| Changes since v89 | Q-8: no deduction; *Shared with* lists entries in any status with the status chip, in neutral (information) styling; the reciprocal warning shows, for each entry of the other unit, its status, the value shared, the description, the units and the save date and author. KPI setup: Draft / Published chip, status filter, *Publish* / *Back to draft* |
| Design review (2026-12-07) | Impeccable `critique` + `clarify` + `polish` on the reporting screens: no eyebrow labels or uppercase tracked labels, no one-sided colour bars on cards, no middot-chained copy, sentence-case labels, accessible names on filters and remove buttons, contrast fixes (`#6b7888` → `#5b6878`; *Create Result* `#2a8fd6` → `#1f6fb5`) |
| Page mode | **Operate** for every screen of this spec (home, KPI page, report form, KPI setup) |
| Impeccable | Skill source `vendored (4.11.0)`; engine `installed (consented)`, 0.1.30, `~/.impeccable/bin/0.1.30/impeccable.exe` |
| Detector, source scan | Exit `2`: 0 findings on the reporting screens; `overused-font` (Space Grotesk) is STAR's own font and is waived; 9 `cramped-padding` on admin screens (KPI configuration, KPI setup, Framework; likely false positives of a scan without rendering) and 1 `dark-glow` without a line. Open for `/akili-validate` |
| Detector, URL scan and first visit | `Unevaluated` — the artifact needs a sign-in; run at `/akili-validate` against the built Angular page |
| Skills for UI tasks | `angular-developer`, `ui-ux-pro-max`. *(2026-12-10: `impeccable-bridge` was named here, but it is not an installed skill in this checkout; the Impeccable scans stay a `/akili-validate` step run by hand)* |


---

## 9. Security

| Concern | Control |
| --- | --- |
| Write authorization | Server-side gates in §5.1 and §6, one e2e test per role and state (DC-2) |
| Machine tokens | `HumanCredentialGuard` on R3–R5, R7, K12–K13 |
| Uploads [I3] — **parked 2026-12-15** | Size limit before buffering (`multer` `limits.fileSize`); extension + magic-byte check; random stored names; no SharePoint sharing links; Graph secret only in the environment; `Content-Disposition: attachment`; `X-Content-Type-Options: nosniff`; no file content in logs |
| Links [I3] | `http(s)` only; rendered with `rel="noopener noreferrer"` |
| PII | Names and carnets already visible in child 4; the history stores the name snapshot. No new PII |

---

## 10. Testing strategy

| Layer | What | Runner |
| --- | --- | --- |
| Pure | `kpi-report.calculator.spec.ts`: every row of §5.5, the cap, *Decrease*, no target, and a reciprocal-entries case that asserts the plain sum (§5.6). Each test is paired with a named mutation that turns it red (DC-1) | `npm test` (server) |
| Pure | `report-rules.spec.ts`: metadata validation, missing-for-submit per increment | `npm test` |
| Integration | `test/kpi-reporting-*.integration-spec.ts` against the scratch schema: concurrent first saves (one row), version 409, the access SQL (director, delegate, removed delegate, other year), sub-unit lookup, the switch flip between two requests (DC-8, K-016), the provider counts, migrations up and down. **Assertions are on rows and generated SQL results, not on call sequences** (KZ-017, DC-3) | `npm run test:integration` — note `npm test` does **not** run these (`rootDir src`) |
| e2e | Controller roles per persona (ODS Admin, System Admin, director, delegate, non-member, no-carnet user, machine token); route order | `npm run test:e2e` |
| Client unit | Components per state; `ApiService` methods; selector logic | `npm test` (client Jest) |
| Playwright | **New** (D-12). `@playwright/test` as a client devDependency, `e2e/` folder, `playwright.config.ts`. It runs against the **native** local stack (`ng serve` + the server started from its package; the owner does not run Docker, 2026-12-10). How it signs in is open (P-24): a `storageState` saved from one manual SSO login (gitignored), or `page.route` stubs at the `/api` edge for the persona matrix. Covers US-01…US-09 with the §5.9 scenarios, `@axe-core/playwright` scans of S1 and S2, and bounding-rect checks at 1024 and 1440 px (DC-4, DC-5). The suite is proven able to fail once (K-004) | `npx playwright test` |
| Builds | `npm run build` (server), `ng build` (client), each observed red once (K-004) | |

Playwright is new to the repository (P-15). Its first task installs it, adds one smoke test, shows it failing and passing, and documents how to run it. CI wiring is **out of scope** unless the owner asks; the suite runs locally and at the HITL.

---

## 11. Rollout

| Increment | Ships | Switch |
| --- | --- | --- |
| I1 | statuses, reports, calculator, pages, publish, provider, dashboard read | stays **off** in every environment except a local or Dev test window (D-14) |
| I2 | shared contributions, *Shared with*, reciprocal warning | off |
| I3 | evidence **links** (files and SharePoint parked 2026-12-15) | **may be turned on** once I3 is deployed in that environment; the §7.2 prerequisites apply only when file upload is reopened |
| I4 | STAR source and values | unchanged |

- After the I1 migration, **every 2026 KPI-year is Draft**. ODS must publish them before units see anything. The hand-over says so (§12, reversion challenge).
- **Backout:** revert the code, then run `down` in reverse order. The `down` of `1797000000002` fails when reports exist, naming the count, so that no report data is dropped silently.

---

## 12. Design decisions log

| # | Date | Decision | Rationale |
| --- | --- | --- | --- |
| D-RPT-1 | 2026-12-07 | New module `kpi-reporting`, separate from `institutional-kpis` | Different access model (org structure, not roles); child 4 stays the definitions module and learns about reports only through seams |
| D-RPT-2 | 2026-12-07 | *Not started* = no row | No seeding or backfill when units change; one report is created lazily on first save |
| D-RPT-3 | 2026-12-07 | One PUT for Save draft and Save changes; POST for submit and reopen | The status outcome depends on caller and stored status (§4 table); fewer endpoints for the same validation |
| D-RPT-4 | 2026-12-07 | Lock the KPI-year row per write | Serialises report writes with KPI-setup edits of the same KPI-year (joint reporting off, unit removal) |
| D-RPT-5 | 2026-12-07 | Pure calculator, no DI | One tested function for pages and dashboard (R-RPT-010 AC.3), testable without a database |
| D-RPT-6 | 2026-12-07 | Access is resolved per write, uncached | AC.3; avoids the TTL trap (K-016) |
| D-RPT-7 | 2026-12-07 | `KpiReportLookup` port owned by child 4 | Unit-removal block without a circular module import |
| D-RPT-8 | 2026-12-07 | Switch `KPI.REPORTING_OPEN`, seeded `false` (Q-16, owner approved 2026-12-07) | Mirrors `KPI.REPORTING_YEAR`; off is the safe default (D-14) |
| D-RPT-9 | 2026-12-07 | BR-12 by prevention, not subtraction (Q-8, owner) | The system cannot know whether two entries are the same result; the unit that knows decides, informed by *Shared with* and the warning. Options A–C rejected (§5.6) |
| D-RPT-10 | 2026-12-07 | Evidence on SharePoint via Graph, streamed and read through the server, no sharing links, 10 MB (Q-11, owner) | The pattern is proven in the Reporting Tool; ODS can browse the files; reads stay behind STAR's authentication. Deviates from `docs/infrastructure.md:42` (S3), which is updated at archive. **Parked 2026-12-15** (Héctor via Manuel: links only for now); `docs/infrastructure.md` is not changed until it is reopened |
| D-RPT-11 | 2026-12-07 | Three new status token pairs | The source fixes the chip colours; no hex in components |
| D-RPT-12 | 2026-12-07 | Playwright local-only in this spec | It is new; CI wiring is a separate decision |
| D-RPT-13 | 2026-12-11 | The report is read without `FOR UPDATE` in §5.1 step 2 (owner, T-06 ADVISORY 1) | Under REPEATABLE READ a locking read of a missing key takes a gap lock on `uq_kpi_report_year_unit`; two first saves on different KPI-years in the same gap can then deadlock (1213) on their INSERTs. The KPI-year lock already serialises writers, so the report lock added nothing. Constructed, not observed — T-06a must observe it red first (KZ-014) |
| D-RPT-14 | 2026-12-11 | An ODS editor's R3 on a Submitted report re-runs `missingForSubmit`; incomplete → `400 { missing }` (owner, T-06 ADVISORY 2) | A Submitted report must stay complete, or the chip reads "Complete · N of N" over a report with no value. Amends R-RPT-008 (AC.4) |

**Reversion challenge (Step 2.3).** Three decisions change delivered behaviour of child 4:

1. **Seeded KPIs become Draft.** What breaks: nothing visible in KPI setup, which gains a column. Child 4's consumer read K11 (`GET /read`, open) now returns a `status` field. It does **not** filter Drafts, so the future dashboard decides; child 6 must read only Published. This is recorded in `family.md` for child 6.
2. **An edit that makes a Published KPI incomplete is refused.** What breaks: an ODS editor who clears a required field of a published KPI. They must use *Back to draft* first, which is possible only while it has no reports. This is the intent of R-RPT-001.
3. **Unit removal is blocked with a report**, and the count seam now returns real numbers. Child 4's *delete* and *joint off* blocks start firing. Those are their designed behaviours (R-KPI-012, R-KPI-013), never exercised until now. Their existing tests assumed zero counts, so they are re-run in the provider task.

---

## 13. Premise Ledger

**Count:** 24 rows — 19 verified, 1 partly verified (P-20, Low), 1 verified only against an external repository (P-21), 3 `UNVERIFIED` (all High: P-18, P-19, P-24). P-22 and P-23 were added by the design review (JD-S3, JD-S5); P-8 was re-run and P-24 added at the Phase 2 gate (2026-12-10).
**Blast-radius triggers:**
- `live-path`: sidebar → route → page; P-14.
- `shared-state`: the KPI-year row and its status, the shared sidebar, child 4's registries; P-1, P-3, P-14.
- `consumer`: child 4's K1/K2/K11 response gains fields; the pickers gain an input; the report-count seam; P-2, P-4, P-16.

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
| --- | --- | --- | --- | --- | --- | --- |
| P-1 | `KpiReportCountRegistry` has `register` / `getConsumerNames` / `countByKpiYearIds`, returns zeros with no provider, and is exported | location | `kpi-report-count.registry.ts:23,29,33,38`; `institutional-kpis.module.ts:46,59` | `908899e92` | High — §5.8 | — |
| P-2 | Child 4 controller mounts via RouterModule at `institutional-kpis`; every write is `@Roles(ODS_ADMIN, SYSTEM_ADMIN)`; `GET read` has no `@Roles` | location | `main.routes.ts:290-291`; `institutional-kpis.controller.ts:101,184,188,271-437` | `908899e92` | Low | — |
| P-3 | Joint-off and delete already call the seam and `409` | location | `kpi-write.service.ts:316-322,413-418` | `908899e92` | High — R-RPT-017 AC.1 | — |
| P-4 | Completeness is one function `completeness(state)` | location | `kpi-rules.service.ts:315-316` | `908899e92` | Low | — |
| P-5 | Version conflict shape: `versionConflict` → `ConflictException({message:{description,…}})` | location | `kpi-write.service.ts:291-292,1050,1231-1234`; `kpi-errors.ts:31-34` | `908899e92` | Low | — |
| P-6 | `KpiReportingYearResolver.resolve()` reads `app_config` with no cache, as a singleton on `DataSource`; returns `null` on a bad value | location | `kpi-reporting-year.resolver.ts:8-9,19-38` | `908899e92` | High — §3.4 copies it | — |
| P-7 | `AppConfigService` injects request-scoped `CurrentUserUtil` | shared-state | `app-config.service.ts:18,23`; `current-user.util.ts:7` | `908899e92` | Low — would allow reuse | — |
| P-8 | The newest migration on any remote branch is `1796915981034-addOrcidIdToAllianceUserStaff.ts` (on `origin/dev`, `origin/staging`, `origin/main`); this branch ends at `1795100000005`. This spec's migrations start at `1797000000000`, after all of them | data-env | `git ls-tree --name-only <branch> server/researchindicators/src/db/migrations/ \| grep '\.ts$' \| sort \| tail -1` for `origin/dev`, `origin/staging`, `origin/main`, `HEAD`, plus every `origin/*` branch grepped for `179[6-9]` (2026-12-10; the 2026-12-07 reading `1796400219042` was superseded the same day the owner's orcid migration landed). Note: without `grep '\.ts$'` the sort ends on the `seed-data` folder | `94aedd940`, fetched 2026-12-10 | Low — renumber again at T-01 if a later one lands | T-01 first step |
| P-9 | `sec_users.carnet` exists, nullable | existence | `users/entities/sec-user.entity.ts:55-59` | `908899e92` | High — §6 needs another key (email → `alliance_user_staff`, `agresso-contract.repository.ts:427`) | — |
| P-10 | Org: `director_carnet` on versions, `staff_carnet` on delegates; `resolve(ids, year)` returns versions + delegates; service exported | location | `org-unit-version.entity.ts:46-53`; `org-unit-delegate.entity.ts:22-24`; `org-structure-read.service.ts:192-224`; `organizational-structure.module.ts:42` | `908899e92` | High — §6 | — |
| P-11 | No query finds the units a carnet manages | existence | `grep -rn -E "(director_carnet\|staff_carnet)\s*(=\|IN)\s*[?:(]" src/domain --include=*.ts \| grep -v spec` → 0 | `908899e92` | Low — reuse it | — |
| P-12 | No children-of-unit read method; util `findActiveChildren(versions, unitId, fromYear)` exists | existence | `org-hierarchy.util.ts:211`; read service methods `:85,192,233` | `908899e92` | Low | — |
| P-13 | No S3 client or upload handling in the server; only `@types/multer` | existence | `grep -rn "S3Client\|client-s3\|putObject\|getSignedUrl\|FileInterceptor\|multer" src \| wc -l` → 0; `package.json:59` | `908899e92` | Low — reuse | — |
| P-14 | Client: KPI setup route with `odsAdminGuard`; sidebar ODS group gated by `canAccessOdsAdmin()` | live-path | `app.routes.ts:397-401`; `alliance-sidebar.component.ts:124-146`; `ods-admin.guard.ts:5` | `908899e92` | High — page unreachable | — |
| P-15 | No Playwright in the repo; client tests are Jest | existence | `grep -rn -i playwright client/research-indicators --exclude-dir=node_modules --exclude-dir=.angular --exclude-dir=dist` → 0; client `package.json:10` | `908899e92` | Low | — |
| P-16 | Unit picker and browse dialog components exist in KPI setup | consumer | `kpi-unit-picker.component.ts:21,28`; `unit-browse-dialog.component.ts:25,32` | `908899e92` | Low | — |
| P-17 | Results: `results.report_year_id`, `result_status_id`; status enum values; only policy change has a stage | location | `result.entity.ts:53,134-150`; `result-status.enum.ts:7-21`; `result-policy-change.entity.ts:30-33` | `908899e92` | High for I4 — §7.3 | — |
| P-18 | STAR's servers (Dev on-prem, Prod AWS) can reach `login.microsoftonline.com` and `graph.microsoft.com`, and IT grants STAR an app registration with access to one site | data-env | `UNVERIFIED — confirm at source before relying on it` | — | **High** — I3 has no storage | I3 first task; IT of CGIAR |
| P-19 | The delegates and directors in the 2026 org structure carry carnets that match `sec_users.carnet` for real users | data-env | `UNVERIFIED — confirm at source before relying on it` | — | **High** — nobody can write | I1 access task: count of matches on Dev |
| P-20 | `CHOICE`/`BOOLEAN` attributes accept the seeded values through the child 4 insert path | location | `kpi-list-attributes.seed.ts:22,75,135`; `control-list-attribute.entity.ts:17` (type exists; the insert of a new `CHOICE` list is not re-run) | `908899e92` | Low | migration task runs up/down |
| P-21 | The Reporting Tool stores evidence in SharePoint through Graph with client credentials, an upload session and an explicit `Content-Length` on server-side PUTs | location | `onecgiar_pr` `onecgiar-pr-server/src/shared/services/share-point/share-point.service.ts` (`createUploadSession`, `uploadFromStream`, `getToken` `:378-405`, `addFileAccess`); `api/results/evidences/evidences.controller.ts` | `onecgiar_pr` `master`, shallow clone 2026-12-07 | Low — STAR writes its own service | — |
| P-22 | `sec_users.sec_user_id` is `bigint`, so every user FK of the new tables is `bigint` | location | `sec-user.entity.ts:16-18` (`@PrimaryColumn({ type: 'bigint', name: 'sec_user_id' })`) | `908899e92` | **High** — an `int` FK fails the migration | T-01 |
| P-23 | `institutional_kpi_change_log.action` is a closed enum without `publish`/`unpublish` | location | `1795100000001-createInstitutionalKpis.ts:148`; `institutional-kpis.types.ts:1-8` (`KpiChangeAction`) | `908899e92` | **High** — Publish would fail on insert | migration `1797000000001` |
| P-24 | A Playwright run can sign in to the local STAR stack as each persona (unit member, ODS Admin, viewer). STAR signs in through Cognito SSO, which earlier blocked automated screenshots for the user manual (owner memory, 2026-12) | data-env | `UNVERIFIED — confirm at source before relying on it` | — | **High** — the Playwright gates of DC-4 and DC-5 fall back to human checks | T-11 first step (choose `storageState` or `/api` stubs; owner HITL) |

---

## 14. Budget (tripwire for `/akili-execute`)

| Measure | Estimate | Basis |
| --- | --- | --- |
| Tasks | **26** (I1 16 · I2 4 · I3 4 · I4 2) | `tasks.md` (2026-12-10); I4 count is fixed again after Q-13 |
| LOC incl. tests | **≈ 24,000** (server ≈ 15,000 · client ≈ 7,000 · Playwright ≈ 2,000) | Child 4 re-estimate ≈ 21,500 LOC for 18 tasks, about two-thirds tests (child 4 §14; a re-estimate, not measured actuals — A-13) |
| Review rounds | **≈ 39** (1.5 × 26) | Child 4 ratio |
| Planned budget checks | after T-06 (calculator + access + write path) and at each increment end (T-16, T-20, T-24) | |

**Depth check:** Full confirmed — three modules' schemas, new storage, a new test runner, cross-module seams.

---

## 15. Open questions

| # | Question | Blocks |
| --- | --- | --- |
| Q-13 | STAR sources and formulas (ODS) | I4 |

*Answered 2026-12-07 (owner):* **Q-16** `KPI.REPORTING_OPEN`, default `false`; **Q-20** target 0 with higher-is-better → 100%. **Q-8** prevention (§5.6); **Q-11** SharePoint through Graph (§7.2).

---

## 16. References

- proposal rev 3; requirements rev 3; `source/Report-KPIs-Specification.md`;
- child 4 `institutional-indicators/design.md`;
- mockup `Report KPIs.dc.html`, artifact version `1796681033-5cdc`; the local copy in `mockup/` was refreshed on 2026-12-15 to version `1797349256-bef7` (Upload file removed, evidence note added, *at least one link*);
- `docs/infrastructure.md` §Object storage, OI-3;
- Kaizen K-004, K-015, K-016, KZ-017.

---

## 17. Phase 2 gate adjustments (2026-12-10)

Applied with *Adjust and continue*, after judgment-day APPROVED. **Not re-judged.** Every open item from `judgment.md` either has a decision here or a named owning task, so none stays loose.

**Point fixes in this document**

| Fix | Where |
| --- | --- |
| Migrations renumbered `17965…` → `17970…`, after `1796915981034` (landed 2026-12-10) | §3.5, P-8 |
| Child 4 is `done`, not "T-18 pending"; base commit re-checked, no code drift | §0 |
| Client picker path is `administration/ods-admin/kpi-setup/components/` | §2.2 |
| Playwright runs on the native stack; sign-in is open (P-24) | §10, P-24 |
| `impeccable-bridge` is not an installed skill; UI tasks use `ui-ux-pro-max` | §8.3 |

**Review items (decision → owning task)**

| ID | Decision | Task |
| --- | --- | --- |
| JD-W2 | The lock serialises first saves; the unique key is a backstop (§3.2) | T-06 (integration test asserts one row + a version `409`) |
| JD-W3 | Each undeclared premise is re-read at `file:line` as the owning task's first step: child 4's lock order and `request.user` shape → T-06; portfolio selection and deadline source → T-09; lock-error filter → T-10; `StreamableFile` pass-through through `ResponseInterceptor` → T-22 | T-06, T-09, T-10, T-22 |
| JD-W4 | R8 and R9 answer `404` for a Draft KPI-year, as R2 does. Machine tokens may **read** R8, like every read (D-9 is "signed-in", and writes already refuse them). The client downloads through `ApiService` as a blob. The unit acronym in `folder_path` is sanitised to `[A-Za-z0-9_-]` | T-22 (server), T-23 (client), T-21 (folder path) |
| JD-W5 | Resolve by fixed value id, as child 4 (§3.3) | T-03 |
| JD-N1 | Gates read-only → upload → lock, re-check, attach, commit; orphans logged (§7.2) | T-22 |
| JD-N2 | An upload is a change; `SAVE_DRAFT` or `ADMIN_EDIT` (§7.2) | T-22 |
| JD-N3 | The client adopts `report.rowVersion` from every R7 response before the next R3/R4 | T-23 |
| JD-N4 | R4's evidence check runs on the list left after the sent `links` replace the stored ones (was: after `keepEvidenceIds`, superseded 2026-12-15) | T-22, T-22a |
| JD-N5 | Migration `1797000000001` and the `KpiChangeAction` / label change belong to T-01 | T-01 |
| A-6 | `is_range` is not read: *Maintain within range* is higher-is-better (R-RPT-010); a calculator test pins it | T-04 |
| A-7 | The sum of the entries is validated against the unit-of-measure rules too | T-17 |
| A-9 | History time column is `recorded_at` (§3.2) | T-02 |
| A-11 | No portfolio covering the reporting year → `409` *"No portfolio covers <Y>."*; more than one → `409` naming them. No guessing | T-09 |
| A-12 | Office types: extension + ZIP signature; csv: extension + no NUL byte and valid UTF-8 in the first 8 KB; pdf/png/jpg: their signatures. No virus scan — accepted risk RB-4 in `tasks.md` | T-22 |
| A-13 | §14 says the child 4 figure is a re-estimate | §14 |
| A-16 | Child 4's *joint off* block first fires at I2, when entries exist | T-17 |
| A-17 | Resolved before the gate: no new tokens (§8.2) | — |
| A-18 | The STAR link resolver is cited in the I4 task | T-26 |
| B-4 | `descendants(unitId, year)` walks versions **active in that year**, not `findActiveChildren`'s from-year semantics; tested with a unit moved under the parent only from the next year, the case the two rules disagree on (a sub-unit inactivated mid-year is counted by both; corrected 2026-12-14, T-18 review) | T-18 |
| B-5 | History stores the carnet (§3.2) | T-02 |
| B-6 | R4 returns `warnings[]` too | T-18 |
| B-7 | Entries on a non-joint KPI → `400`; every unit id must exist in the reporting year's structure → `400` | T-17 |
| B-8 | A null value with a target: % is null and the KPI is not "reaching target" | T-04 |
| B-9 | Q-20 is now in R-RPT-010 | requirements |
| B-10 | KPI setup client: status column and filter, *Publish* / *Back to draft*, `409` messages | T-12 |
| B-11 | Values added later get the default through child 4's back-fill; T-03 confirms it with a test | T-03 |
| B-15 | The new controller uses child 4's `KpiExceptionFilter` (1213/1205 → retryable `409`) or an equivalent | T-10 |
| B-19 | Kept: the guard is harmless and protects a second `onModuleInit` in tests | — |
| B-20 | `DashboardKpi` is defined in the module's types file and in Swagger; R6 uses R0's portfolio | T-09 |
| B-21, B-23 | Resolved in round 1 | — |
| B-22 | The access tests name `SYSTEM_ADMIN` explicitly | T-05 |
