# Proposal — Institutional Performance / Institutional Indicators (KPI setup)

> **Answer first:** a new page, **ODS Admin › KPI setup**, where ODS Admins and System Admins maintain the institutional KPIs **per year**: list and filter them, create, edit, move and delete them, set the year's expected target (one for the Alliance, or split by unit), name the KPI owner and custodian, pick contributing units from that year's org structure, and flag SMT and joint reporting. Each KPI hangs off an **Indicator** of the Strategy Framework (child 3) by permanent ID and keeps a fixed `KPI-###` across years. The 2026 KPIs are **loaded once** from the tracking-tool workbook and maintained in STAR from then on — **there is no Excel import**. The KPI vocabularies are new Control Lists, with per-value metadata that drives the rules.

## 1. Document Control

| Field | Value |
| --- | --- |
| **Spec path** | `docs/specs/institutional-performance/institutional-indicators` |
| **Slug** | `institutional-indicators` — pre-registered as child 4 in `../family.md` §2 |
| **Type** | **Change** |
| **Deliverable** | software |
| **Approval Mode** | `gated` |
| **Parent Spec** | `docs/specs/institutional-performance` (`family.md`, child 4 of 5) |
| **Requirement source** | `KPI-Setup-Specification.md` v0.2 (30 Nov 2026, Manuel Almánzar / IBD), supplied in chat, **as amended by the requester's decisions of 2026-11-30 (§12)**. Only the KPI setup page and the KPI editor of the mockup are in scope. Where this proposal and the source spec differ, this proposal wins |
| **Seed source** | `2026_Strategic-Objectives-Tracking-Tool.xlsx`, sheet *Institutional Objectives 2026* — [SharePoint, Alliance-StrategyRefresh › KPI Validation](https://cgiar.sharepoint.com/:x:/r/sites/Alliance-StrategyRefresh/Shared%20Documents/General/Measurement%20Framework%20Dev/Monitoring%20Framework%20Analysis/KPI%20Validation/2026_Strategic-Objectives-Tracking-Tool.xlsx). Not readable from this machine (authenticated); counts (67 KPIs, 31 indicators, 26 objectives) are the source spec's, `UNVERIFIED — confirm at source before relying on it` |
| **Status** | **approved 2026-11-30** (rev 4, 2026-12-01) — requester decisions Q-1…Q-15 and the Control Lists metadata model (§5.3.1) applied |
| **Hand-off** | The requester takes this child through `/akili-specify`; implementation (`/akili-execute`) is done by the teammate who delivers child 3, after child 3 closes |
| **Source copy** | [`source/KPI-Setup-Specification.md`](source/KPI-Setup-Specification.md) (v0.2, as supplied) |
| **Date** | 2026-11-30 |
| **Branch** | `institutional-kpis` |
| **JPD idea** | [PARI-258](https://cgiarmel.atlassian.net/browse/PARI-258) covers children 1–3; a ticket for this child is not known (R-7) |
| **Depends on** | `institutional-performance/strategy-framework` (child 3) — **`done`**, archived 2026-11-30 → [`../../archive/2026-11-30-institutional-performance--strategy-framework/`](../../archive/2026-11-30-institutional-performance--strategy-framework/) |
| **Parallel-safe** | **no** — extends the Control Lists module, registers usage providers in Strategy Framework and Control Lists, adds an item to the ODS Admin menu |
| **Shared rules** | F-1 … F-9 (`../family.md` §4). F-4 holds unchanged (no statuses, no import). Child-4 exceptions recorded in the family on 2026-12-01: **F-1** (ODS Admin and System Admin only), **F-3** (menu item; portfolio selector plus year selector), **F-6** (`KPI-###` fixed), **F-8** (seed from the tracking tool) |

### Revision history
| Rev | Date | Change |
| --- | --- | --- |
| 1 | 2026-11-30 | First draft from the source spec |
| 3 | 2026-11-30 | Control Lists metadata model added (§5.3.1); Q-7…Q-10 accepted with their defaults |
| 4 | 2026-12-01 | Requester decisions Q-11…Q-15 (Slack): access, fixed KPI Id, seed exception, portfolio + year selectors, reporting deadline kept, carry forward blocked until next year's objectives exist |
| 2 | 2026-11-30 | Requester decisions: **no Excel import** (one-time seed instead); **KPIs are per year** (each year: update, create, delete; an edit may change metadata or only add that year's target); indicator review status **out**; KPI control lists created **with metadata and values**; child 3 staff picker reused; KPIs belong to **Portfolio 2** |

## 2. Intent

Give ODS a single place in STAR to maintain, year by year, the KPIs that measure each Indicator of the Alliance Strategy 2026–2030, so that *Report KPIs* (child 5) and the *Institutional Indicators* dashboard read one set of definitions, targets and contributing units instead of the Excel tracking tool.

## 3. Problem / Current Behavior

| # | Fact | Evidence |
| --- | --- | --- |
| 3.1 | KPIs live only in the Excel tracking tool; STAR has no KPI entity. | no `kpi` entity under `server/…/src/domain/entities/` (folder listing 2026-11-30) |
| 3.2 | The Strategy Framework stores PA → DIM → IND in one self-referencing table **scoped by portfolio, not by year**. Only Institutional Objectives carry a `year`. | `strategy-framework/entities/framework-element.entity.ts`, `institutional-objective.entity.ts` (`@Column` grep, 2026-11-30) |
| 3.3 | Indicators link to objectives many-to-many. | `institutional-objective-element.entity.ts` |
| 3.4 | The framework exposes a **usage registry**: a later module registers a provider that counts its records per element or objective, and the framework blocks deletes on it. | `strategy-framework/framework-usage.registry.ts:8-13,33-42` |
| 3.5 | The framework has an **active-staff search** (`GET …/staff`, at most 20) and stores people by `staff_carnet`. | `strategy-framework.controller.ts:207-221`; `framework-element-responsible.entity.ts:35` |
| 3.6 | Control-list values hold `code`, `value`, `description`, `display_order` and a portfolio restriction — **no per-value metadata**. Codes are proposed as `<prefix>-<nn>` (e.g. `UOM-08`) and **editable** by the admin, so they are not safe rule keys. | `control-list-value.entity.ts`; `control-lists.service.ts` `proposeNextCode` (read 2026-11-30); family F-6 |
| 3.7 | Control Lists has an **in-use registry**: a consumer registers a provider per list key and in-use values cannot be deleted. ~~No KPI list exists yet.~~ **Corrected 2026-12-01 (Judgment Day JD-1):** the KPI lists already exist with fixed ids — `kpi.unit_of_measure`, `kpi.direction`, `kpi.measurement_frequency`, `kpi.level` (prefix `KLV`), `kpi.type` — under category *Key Performance Indicators (KPIs)*; this spec adds metadata only | `control-list-usage.registry.ts:10-21,60-73`; `src/db/seeds/control-lists.seed.ts:40-46,87-127` |
| 3.8 | The Organizational Structure is global and versioned per year, with director and delegates per unit; delegates grant no permission yet. | archive `2026-11-10-…organizational-structure/requirements.md` R-ORG-010 |
| 3.9 | The family reserved two decisions for this child: the per-portfolio *Manages institutional KPIs* unit flag, and predecessor history for successor units. | archive `…organizational-structure/proposal.md` (Q-3, Q-4) |

## 4. Proposed Outcome

| Given | When | Then |
| --- | --- | --- |
| An ODS Admin on *KPI setup* | they pick a year | the KPIs **of that year**: summary cards, filters and the table (KPI, indicator, objective, units, target, SMT, data), as in `mockup/kpi-setup-list.png` |
| A new KPI with only an indicator and a statement | they press **Save KPI** | it gets the next `KPI-###` (never reused), stays in the editor and is listed with "Missing: …" |
| A KPI carried into a new year | they open it | they can change any metadata for that year, or only enter that year's expected target; earlier years keep their values |
| A KPI no longer measured | they delete it in one year | it leaves that year only; earlier years keep it |
| A Count KPI with four regional units | they choose *Targets by unit* and enter 4/3/3/2 | the organization target shows 12, read-only |
| A KPI whose level is not Strategic | they look at *To present to SMT* | *Yes* is disabled; a third SMT KPI on one indicator is blocked |
| ODS adds "Hours" to the unit-of-measure list | they open the editor | "Hours" is offered, with no code change; its metadata decides validation and whether unit targets are allowed |
| A department delegate | they open the KPI setup URL | access denied; the menu item is hidden |

## 5. Scope

### 5.1 Data model (per year)

| Logical entity | Holds |
| --- | --- |
| `Kpi` | permanent identity `KPI-###`, never reused, portfolio (Portfolio 2) |
| `KpiYear` | one row per KPI per year: indicator, objective, statement, calculation, unit, baseline, **expected target of that year**, target mode (Organization / By unit), direction, frequency, data source, evidence, level, SMT, joint reporting, comments, readiness, legacy owner text. Deleting a KPI in a year removes only this row (*amended 2026-12-01, Q-JD-1: physically, with a full snapshot in the audit log*) |
| `KpiYearPerson` | owners and custodians by `staff_carnet` |
| `KpiYearUnit` | contributing units (org unit permanent ID) and the optional unit target |
| `KpiAudit` | field-level audit (old → new, user, time) |

There are **no cycle statuses and no year decisions** (F-4). A new year gets its KPIs by **carrying forward** the previous year (copy with blank target and the previous target as reference), the same pattern child 3 uses for Institutional Objectives, or by creating KPIs directly. **Carry forward is blocked until the Institutional Objectives of the target year exist** (Q-15); the block names the missing year.

Each portfolio and year also holds a free-text **reporting deadline** (R-CY-7, Q-14), shown to departments in *Report KPIs*.

### 5.2 Rules kept from the source spec

R-ID, R-SAVE, R-IND, R-OBJ (objective of the KPI's year), R-TGT (validation by unit-of-measure metadata), R-SMT, R-ACC, R-UNIT, R-JR, R-DEL (per year), R-AUD-1/2, R-LIST (with value metadata).

### 5.3 Control lists (existing category *Key Performance Indicators (KPIs)*; keys as seeded — see 3.7)

| List key | Prefix | Values (code · label) | Per-value metadata |
| --- | --- | --- | --- |
| `kpi.unit_of_measure` | `UOM` | `UOM-01` Percentage (%) · `UOM-02` Count · `UOM-03` Days · `UOM-04` Score (0-100) · `UOM-05` USD · `UOM-06` Ratio · `UOM-07` Yes/No | `value_type` (percent · integer · decimal · score · boolean), `min`, `max`, `decimals`, `allows_unit_targets` (No for Percentage, Score, Yes/No and Ratio; Yes for Count, Days, USD) |
| `kpi.direction` | `DIR` | `DIR-01` Increase · `DIR-02` Decrease · `DIR-03` Maintain within range | `is_range` (Yes only for *Maintain within range*) |
| `kpi.measurement_frequency` | `FRQ` | `FRQ-01` Monthly · `FRQ-02` Quarterly · `FRQ-03` Semi-annual · `FRQ-04` Annual | `periods_per_year` (12 · 4 · 2 · 1) |
| `kpi.level` | `KLV` | `KLV-01` Strategic · `KLV-02` Tactical · `KLV-03` Operational | `allows_smt` (Yes only for Strategic), `hint` (R-LVL-1 text) |

- **Control Lists is extended** with per-value metadata. Each list declares its metadata fields, and the admin edits their values per value (R-LIST-2: extend the module, no parallel table). Rules read **metadata, never labels or codes** (R-LIST-4).
#### 5.3.1 Control Lists metadata model (approved by the requester, 2026-11-30)

Two new tables; the four existing ones (`control_list_categories`, `control_lists`, `control_list_values`, `control_list_value_portfolios`) are unchanged.

| Table | Columns | Purpose |
| --- | --- | --- |
| `control_list_attributes` | `id`, `list_id` FK, `attr_key` (unique per list, immutable), `name`, `description`, `data_type` (`BOOLEAN` · `NUMBER` · `TEXT` · `CHOICE`), `choices` json, `is_required`, `default_value`, `is_system`, `display_order`, audit columns | What metadata a list declares |
| `control_list_value_attributes` | `value_id` FK + `attribute_id` FK (PK), `value` varchar(500), audit columns | Each value's metadata, validated against `data_type` on save |

Rules:
- **`is_system` attributes.** Code reads these attributes, so they cannot be deleted and their `attr_key` and `data_type` cannot change.
- **Adding an attribute to a list that already has values.** Existing values receive the `default_value`.
- **Lists with no attributes.** They behave as today (e.g. `org.level`).
- **By-key read.** It returns each value with a typed `metadata` object (e.g. `{ "value_type": "integer", "min": 0, "allows_unit_targets": true }`).
- **Admin form.** On the Control Lists screen, the value form renders one field per declared attribute.
- **Why not a JSON column on `control_list_values`.** It cannot declare per list which fields exist and of what type, so the admin form cannot be built and typos such as `allow_unit_targets` go undetected.

- **Fixed system values**, not lists (R-LIST-6): target mode (Organization / By unit).
- No department-mapping list: there is no import, and the one-time seed maps workbook departments to org units in its generator.
- Each KPI list registers an in-use provider, so used values can be deactivated but not deleted (R-LIST-5).

### 5.4 Screens

- **List:** portfolio selector (as in child 3) and year selector (Q-13), the year's *Reporting deadline* field (Q-14), three summary cards (*KPIs defined*, *KPIs to present to the SMT*, *Required data missing*), filters, table (F-7, including **Export .xlsx**), *Add KPI*, *Carry forward to {Y+1}*.
- **Editor:** sections Definition, Measurement, How is the target set?, Accountability, Classification, Contributing units, as in `mockup/kpi-setup-editor.png`; *Save*, *Cancel*, *Delete* only (F-4).

### 5.5 Seed

The 2026 KPIs of the workbook, plus unit targets KPI-017 (4/3/3/2) and KPI-018 (10/6/5/4), loaded **once** through a committed data file and seed migration, like child 3. The source spec's §12 data issues are settled before seeding.

### 5.6 Access

ODS Admin and System Admin (role from child 3); server-side check on every write (P-1, P-2).

## 6. Non-Goals

- **Any Excel import** (requester, 2026-11-30). Export stays, as the F-7 table standard.
- Cycle statuses (Draft / Open / Closed), year decisions (Continue / Modify / Discontinue / New), definition window, department view and proposals, owner approval, notifications, strategic lock (source spec R-CY-2…6, R-CY-8, R-NOT-1, P-3).
- Indicator review status and the *Indicators ready for review* card (requester, 2026-11-30).
- Reporting values and evidence (child 5); achievement calculation and the dashboard.
- Editing the framework, objectives or org structure; other mockup artboards.
- Target ranges for *Maintain within range* (R-TGT-8, *proposed*): the `is_range` metadata is stored now, and the min/max capture is left to a later change.

## 7. Affected Users, Systems, And Specs

| Area | Impact |
| --- | --- |
| Users | ODS Admin, System Admin (write). Unit responsibles, delegates and KPI owners: no access |
| Server | new KPI module (KPI, year rows, persons, units, audit, carry forward, export); **Control Lists extended** with list-declared value metadata; four KPI lists seeded; usage providers into Strategy Framework and Control Lists; migrations + seed; Swagger |
| Client | new route and **KPI setup** item in the ODS Admin group; list page and editor; unit picker with *Browse* tree modal; **Control Lists screen** shows and edits value metadata |
| Specs | `strategy-framework` (reads framework, usage registry, staff search; menu group); archived `control-lists` + `changes/control-lists-global-scope` (extended, by this spec); `organizational-structure` (year view); `kpi-reporting` (child 5 plugs into R-DEL-2 / R-JR-2); `family.md` F-3 |

## 8. Visual Reference

- **Source:** generated mockup (Claude Design), v89, page `Report KPIs.dc.html`, screen *ODS Admin › KPI setup*.
- **Location:** https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg (artboard `b21ae2c129dc`); screenshots [`mockup/kpi-setup-list.png`](mockup/kpi-setup-list.png), [`mockup/kpi-setup-editor.png`](mockup/kpi-setup-editor.png).
- **Differences from the mockup (decided 2026-11-30):**
  - **Removed:**
    - the *Import from Excel* button;
    - the *Indicators ready for review* card;
    - the *Open · reporting* badge and the open-year banner, because there are no statuses.
      *(Amended 2026-12-03, `changes/kpi-reporting-year`: the banner returns as a reporting-year banner, driven by the `KPI.REPORTING_YEAR` config key rather than by statuses.)*
  - **Changed:** *Prepare 2027 KPIs* becomes *Carry forward to 2027*.
  - **Kept:** the *Reporting deadline* field of the year (Q-14).
  - **Added:** child 3's portfolio selector next to the year selector (Q-13).
  - **Menu:** the mockup's sidebar shows *Framework* and *KPI setup*. Child 3 also delivered *Institutional Objectives*, so the group has three items.

## 9. Requirement Delta Preview

### ADDED
- KPI setup list and editor per year; carry forward to next year; KPI identity, completeness, target-by-unit, SMT and accountability rules; field-level audit and *History*; `.xlsx` export.
- Four KPI control lists with values and metadata.
- Per-value metadata in Control Lists.

### MODIFIED
- Control Lists: lists can declare metadata fields; values carry them; the admin screen edits them.
- Strategy Framework: indicators with KPIs cannot be deleted (through its existing registry).
- `family.md` F-3: *KPI setup* added to the ODS Admin group.

### REMOVED
- none.

## 10. Approach Options

| Option | Pros | Cons |
| --- | --- | --- |
| **A. KPI identity + one row per year; Control Lists gains list-declared value metadata** | Matches "KPIs are per year"; edits never rewrite history; rules follow admin-editable metadata, so a new unit like "Hours" needs no code | Touches the archived Control Lists module |
| B. One KPI row with per-year target columns | Simplest table | A metadata change rewrites every year; deleting in one year is impossible |
| C. Rules keyed on control-list codes | No Control Lists change | Codes are editable (3.6); renaming `UOM-01` silently breaks validation (**K-005**) |

## 11. Recommended Approach

**Option A.** It is the only option that keeps each year's KPI independent, as decided, and makes the lists truly maintainable from the application. The Control Lists extension is small: metadata fields are declared per list and stored per value. It reuses what the family built: the framework's usage registry and staff search, the objectives' carry-forward pattern, Control Lists' in-use registry, and the org structure's year view.

## 12. Decisions, Risks And Open Questions

### Decisions (requester, 2026-11-30)
| # | Decision |
| --- | --- |
| Q-1 | **No Excel import.** The 2026 data is loaded once from the SharePoint workbook and maintained in the application. F-4 needs no exception |
| Q-2 | **KPIs are per year.** Each year KPIs can be updated, created or deleted. An edit may change any KPI metadata or only add that year's expected target |
| Q-3 | Indicator review status **out of scope** |
| Q-4 | **Create the needed control lists, with their metadata and values** (§5.3) — *amended 2026-12-01 (Q-JD-2): the lists already exist (fact 3.7); only metadata is added* |
| Q-5 | **Reuse** child 3's staff picker (`staff_carnet`) |
| Q-6 | KPIs belong to **Portfolio 2**; today only 2026 exists |
| Q-7 | **Past years stay editable** by ODS, every change audited; child 5 decides what reporting locks |
| Q-8 | **Delete in a year with reports** (R-DEL-2, R-JR-2) goes through a report-count seam that returns 0 until child 5 registers |
| Q-9 | **No *Manages institutional KPIs* unit flag**: the units with KPIs are derived from each KPI's contributing units. **Predecessor history** for successor units is left to child 5 / the dashboard; this spec stores units by permanent ID (F-9) and flags units missing from the year's structure (R-UNIT-3) |
| Q-10 | **Ratio**: no unit targets, decimal ≥ 0. **Percentage**: 0–100 hard limit, adjustable later through metadata |
| Q-11 | **Access:** only ODS Admin and System Admin, in the same *ODS Admin* menu as child 3; not Center Admin or Technical Support (Slack, 2026-12-01; family F-1) |
| Q-12 | **`KPI-###` is fixed** — never edited or reused; exception to F-6 (Slack, 2026-12-01) |
| Q-13 | **Selectors:** child 3's portfolio selector, plus a year selector; exception to F-3 (Slack, 2026-12-01). The one-time seed from the tracking tool is an exception to F-8 |
| Q-14 | **Reporting deadline (R-CY-7) is in scope** and shown on the page (Slack, 2026-12-01) |
| Q-15 | **Carry forward to Y+1 is blocked** until the Institutional Objectives of Y+1 exist (Slack, 2026-12-01) |

No open questions remain.

### Risks
| # | Risk | Mitigation |
| --- | --- | --- |
| R-1 | Child 3 closed on 2026-11-30 (archived); its tables, ODS Admin role and menu are the base this child builds on | Read child 3 from its archive folder; do not edit archived files — changes go through this spec |
| R-2 | **Seed workbook is on SharePoint** and cannot be read from this machine | The owner downloads it locally for the seed task; record file date and sha256, as child 3 did (T-09) |
| R-3 | **Source-data issues** (source spec §12: KPI-035 unit, OPD and regions mapping, objective gaps, KPI-029 under objective "00") | Settle with ODS before seeding; the generator fails on an unknown indicator, objective or unit |
| R-4 | **Extending the archived Control Lists module** can regress the org-structure and other consumers | Additive schema only; Control Lists regression suite in the done definition |
| R-5 | Seed matching across workbook and framework | Match by code and record what was executed to verify each mapping (**KZ-008**) |
| R-6 | December target | Seed and the editor first; summary cards last |
| R-7 | No Jira/JPD ticket for this child | BA to create or link one |

## 13. Success Criteria

- Source-spec acceptance criteria 1–6, 12 and 13 pass, read per year; 7–11 do not apply (no import, no year decisions; 11 is covered by access).
- A KPI edited in 2027 leaves its 2026 row unchanged; a KPI deleted in 2027 is still listed in 2026.
- Adding a unit-of-measure value with metadata in Control Lists changes the editor's options and validation with no code change.
- Every MVP rule has a server-side unit test; the client mirrors it.
- An indicator with KPIs cannot be deleted in *ODS Admin › Framework*; a used control-list value cannot be deleted.
- The list of up to 300 KPIs loads in under 2 s (NF-3).

## 14. Next Step

After approval:

```text
/akili-specify institutional-performance/institutional-indicators
```
