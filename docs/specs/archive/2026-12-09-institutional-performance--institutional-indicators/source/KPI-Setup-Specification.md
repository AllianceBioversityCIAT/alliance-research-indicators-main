> **Source copy — read with the proposal.** Verbatim copy of the requester's source spec (v0.2), supplied in chat on 2026-11-30. It is **amended by the approved decisions Q-1…Q-10 in [`../proposal.md`](../proposal.md) §12**: no Excel import (§6.3 and IMP-* withdrawn; one-time seed instead); KPIs are per year with no cycle statuses or year decisions (R-CY-2…6 replaced by per-year rows and *carry forward*); indicator review status out of scope; control lists carry per-value metadata (§5.3, §5.3.1 of the proposal); staff picker reused from `strategy-framework`; KPIs belong to Portfolio 2. **Where this file and the proposal differ, the proposal wins.**

# KPI Setup — Functional and Technical Specification

- **Module:** STAR · Institutional KPIs (ODS Admin › KPI setup)
- **Version:** 0.2 (draft for review) · 30 Nov 2026 · added §5.11 Control lists
- **Author:** Manuel Almánzar (IBD), with Claude
- **Visual reference:** Claude Design mockup v89, page `Report KPIs.dc.html`, screen *ODS Admin › KPI setup*
- **Source data:** `2026_Strategic-Objectives-Tracking-Tool.xlsx`, sheet "Institutional Objectives 2026" (67 KPIs, 31 indicators, 12 dimensions, 26 objectives)

> **How to use this document with Claude Code.** Build what is marked **MVP** first. Items marked **2027** are for the next cycle and must not block the MVP, but the data model must already support them. Items marked **OPEN** need a decision from ODS; implement the default given and keep it configurable. Before coding, explore the STAR repository and reuse its existing stack, authentication, organizational structure tables (units, responsible, delegates) and UI components. Do not create a parallel org structure or user table. **Every list of values (control list) used by this page, including any new one, must be created and maintained in STAR's existing Control lists functionality (see §5.11). Do not hardcode list values in the code and do not create new list tables.**


## 1. Purpose and scope

KPI setup is the single place where ODS defines the institutional KPIs of the Alliance monitoring framework for a given year. Everything else reads from it:

- **Report KPIs** uses each KPI's definition, unit targets, contributing units and joint-reporting flag to decide who reports what.
- **Institutional Indicators (dashboard)** uses the same definitions, targets, levels and SMT flags to calculate achievement.

In scope:

1. List, filter and search the KPIs of a year.
2. Create, edit, delete and move KPIs between indicators.
3. Set the annual target, either for the organization or split by unit.
4. Assign accountability (KPI owner, KPI custodian) and contributing units.
5. Classify KPIs (level, SMT, joint reporting).
6. Manage yearly versions: prepare next year's KPIs and decide Continue, Modify, Discontinue or New for each.
7. Import from and export to the Excel tracking tool.
8. Show completeness checks and an audit trail.

Out of scope (covered by other screens or specs):

- The framework hierarchy itself (performance areas, dimensions, indicators, objectives): *ODS Admin › Framework* and *Objectives*.
- The organizational structure (units, responsible person, delegates): existing STAR screen.
- Reporting values and evidence: *Report KPIs*.
- Achievement calculation and display: *Institutional Indicators*.

Principle: the STAR KPI module is an interim home for departmental KPIs. Keep the model simple and close to the Excel tracking tool so data can move in and out without loss.


## 2. Users and permissions

| Role | Who | KPI setup access |
|---|---|---|
| **ODS Admin** | ODS team (e.g. Nicole Demers, Luana Golemi) | Full: create, edit, delete, prepare and publish years, import and export. **MVP** |
| **System Admin** | IBD / STAR team | Same as ODS Admin, plus technical settings. **MVP** |
| **Unit responsible / delegate** | Responsible person of a unit and the delegates named in the STAR org structure | **MVP:** no access to KPI setup; they see their KPIs in Report KPIs. **2027:** read-only view of their unit's KPIs, plus proposing tactical or operational KPIs during the definition window (see §9). |
| **KPI owner** | Person accountable for a KPI's result | **MVP:** no access (works through ODS). **2027 / OPEN:** edits own KPI, and approves changes proposed by focal points. ODS is notified of every change. |
| **Anyone else** | All other staff | No access. The menu item is hidden. |

Rules:

- **P-1** The *ODS Admin* menu and the KPI setup route are shown only to ODS Admin and System Admin. A direct URL from any other user returns "not authorized".
- **P-2** Permissions are checked on the server for every write, not only in the UI.
- **P-3 (2027)** Strategic KPIs can only be edited by ODS. Departments cannot change them, even in the definition window.


## 3. Concepts and glossary

| Term | Meaning |
|---|---|
| **Performance area** | Top level of the framework (4). Example: "1. Embody Institutional Excellence". |
| **Dimension** | Second level (12). Example: "1.1 Operational efficiency and agility". |
| **Indicator** | Third level (31). Example: "1.1.1 Process efficiency". Each KPI belongs to exactly one indicator. |
| **Institutional objective** | One of the 26 objectives of Strategy 2026–2030. Objectives are numbered with gaps (3 and 28 were removed). An indicator can be linked to several objectives. Each KPI is linked to exactly one objective. |
| **KPI** | Measurable statement with a unit, baseline, annual target and direction. It has a fixed **KPI Id** (e.g. `KPI-017`). |
| **KPI year (cycle)** | Each year has its own version of every KPI: target, owner, custodian, units and so on. One year is **Open** (departments report against it), later years can be **Draft**, and earlier years are **Closed** (read-only). |
| **Year decision** | In a draft year, every KPI carried over from the previous year gets one decision: **Continue**, **Modify**, **Discontinue**. KPIs created in the draft year are **New**. |
| **Contributing units** | Departments, offices or units that must report a value for the KPI. They come from the STAR org structure of that year. |
| **Contribution** (default) | Each contributing unit reports its own value independently. |
| **Joint reporting** | A flag on the KPI. When it is Yes, a unit can register one value shared with partner units (quantity and description per partner). Partners see it, so it is not reported twice. The KPI value is the sum of the shared contributions. |
| **Target mode** | **Organization target:** one target for the Alliance. **Targets by unit:** each contributing unit has its own target, and the organization target is their sum. |
| **KPI owner** | Accountable for the result (usually the director of the lead unit). |
| **KPI custodian** | Responsible for reporting progress. |
| **SMT KPI** | A strategic KPI presented to the Senior Management Team. There can be at most 2 per indicator. |


## 4. Data model

The names below are logical. Map them to STAR's conventions (table prefixes, audit columns, soft delete) once you have explored the repository.

### 4.1 Entities

```
KpiCycle            (year PK, status: DRAFT|OPEN|CLOSED, reporting_deadline_text, definition_window_start, definition_window_end,
                     copied_from_year, created_at/by, opened_at/by, closed_at/by)

Kpi                 (kpi_id PK  e.g. "KPI-017"   -- permanent identity, never reused
                     created_in_year, created_at/by)

KpiVersion          (id PK, kpi_id FK, year FK→KpiCycle,
                     version_no            -- increases when the definition is modified
                     year_decision: CONTINUE|MODIFY|DISCONTINUE|NEW|PENDING|null(open year, not carried)
                     indicator_code FK, objective_id FK,
                     statement, calculation_method,
                     unit_of_measure, baseline, target_value, target_mode: ORG|UNIT,
                     previous_target       -- read-only reference copied from the previous year
                     direction, frequency, data_source, evidence,
                     level: STRATEGIC|TACTICAL|OPERATIONAL|null,
                     present_to_smt: bool|null,
                     joint_reporting: bool,
                     owner_legacy_text     -- free text imported from Excel "Owner / Responsible"
                     comments, readiness,
                     created/updated at/by, is_deleted)
                     UNIQUE (kpi_id, year)

KpiVersionPerson    (kpi_version_id FK, role: OWNER|CUSTODIAN, staff_id FK→STAR staff, order)
KpiContributingUnit (kpi_version_id FK, unit_id FK→STAR org unit of that year, unit_target nullable)
KpiAuditLog         (id, kpi_id, year, field, old_value, new_value, action, user, timestamp)
```

The framework tables (areas, dimensions, indicators, objectives, indicator↔objective) already exist or are defined in the Framework spec. The indicator review status (Not started, In progress, Ready for review, Validated) belongs to the indicator, not to the KPI.

### 4.2 Field dictionary

| Field (UI label) | Excel column | Type | Required | Rules |
|---|---|---|---|---|
| KPI Id | KPI Id | text `KPI-###` | auto | Generated as max existing number + 1, zero-padded to 3 digits. Never edited or reused, even after a delete (**R-ID-1/2**). |
| Indicator | Indicators | FK | **yes** | Shown as `area › dimension › indicator`. Changing it moves the KPI (**R-IND-1**). |
| Institutional objective | Objective | FK | **yes** | The picker lists the indicator's linked objectives first, then all others. If the indicator has exactly one objective, it is preselected. |
| KPI statement | KPI Statement | text ≤ 500 | **yes** | Must be clear and measurable. It is the only field needed to save a draft (**R-SAVE-1**). |
| Calculation method | Calculation Method | text ≤ 2000 | no | Numerator, denominator and rules. |
| Unit of measure | Unit of Measure | control list | **yes** | Percentage (%), Count, Days, Score (0-100), USD, Ratio, Yes/No. |
| Baseline | Baseline | text/number | **yes** | Can be "TBD" while the KPI is in progress, but it is then shown as missing. |
| *Year* target | 2026 Target (Value) | number | **yes** | Label shows the year ("2027 target"). Read-only when the target mode is *Targets by unit* (it is the sum). Validated against the unit of measure (**R-TGT-***). |
| Previous target | — | number | — | Read-only reference shown in draft years. |
| Direction | Direction | control list | **yes** | Increase, Decrease, Maintain within range. |
| Frequency | Measurement Frequency | control list | **yes** | Monthly, Quarterly, Semi-annual, Annual. |
| Data source | Data Source / System | text | no | System or report the value comes from. |
| Evidence | Evidence | text | no | What supports the value. |
| How is the target set? | — (new) | ORG / UNIT | **yes** (default ORG) | See §5.4. |
| Target by unit | — (new; proposed Excel column "Target by unit") | number per unit | if UNIT | See §5.4. |
| KPI owner | Owner / Responsible | staff (1..n) | **yes** | Staff picker. Show the legacy Excel text as a hint ("In the tracking tool: …"). |
| KPI custodian | — (new) | staff (1..n) | **yes** | Staff picker. |
| KPI level | KPI level | control list | **yes** | Strategic, Tactical, Operational. |
| To present to SMT | To present to SMT | Yes/No | **yes** | See **R-SMT-***. |
| Joint reporting between units | Joint reporting between units | Yes/No | no (default No) | Turns on the shared-contribution section in Report KPIs. |
| Contributing units | ADG Research … Europe (one column per department, X) | units (1..n) | **yes** | Picked from the STAR org structure of that year. |
| Comments | Comments | text | no | Internal ODS notes. |
| KPI readiness | KPI readiness | text | no | Imported and exported; not edited in the UI in the MVP. |

Values shown for fields of type *control list* are the current seed values. They live in the Control lists functionality, not in code (§5.11).


## 5. Business rules

### 5.1 Identity

- **R-ID-1** The KPI Id is generated by the server when the KPI is first saved. The client shows a preview ("KPI-068") with a lock icon and the text "KPI Id is fixed · do not change or reuse".
- **R-ID-2** A deleted KPI Id is never reused. Generation uses the highest Id ever issued, including deleted and historical ones.
- **R-ID-3** The same KPI Id is kept across years. A modified definition creates a new `version_no` under the same Id.

### 5.2 Saving and completeness

- **R-SAVE-1** A KPI can be saved as soon as it has an indicator and a statement. Other required fields do not block saving.
- **R-SAVE-2** On save, the completeness check lists the required fields that are still empty. They are shown on the KPI row as "Missing: baseline, KPI custodian…" and the row gets an orange marker.
- **R-SAVE-3** Required fields for completeness are: objective, statement, unit, baseline, annual target, direction, frequency, KPI owner, KPI custodian, KPI level, to present to SMT, and at least one contributing unit. In a draft year, a carried KPI also needs a year decision. Discontinued KPIs are never checked.
- **R-SAVE-4** A KPI is **complete** when its completeness check is empty. The *Data* filter shows *Complete* or *Missing fields*.
- **R-SAVE-5** Leaving the editor with unsaved changes asks for confirmation inside the page.

### 5.3 Indicator and objective

- **R-IND-1** Changing the indicator moves the KPI. Before saving, show "Saving moves this KPI from 1.1.1 to 1.2.3".
- **R-IND-2** An indicator with KPIs cannot be deleted in the Framework screen ("It has KPIs; delete them in KPI setup first").
- **R-OBJ-1** The objective must exist in the framework of the same year.

### 5.4 Targets

- **R-TGT-1** *Targets by unit* is available only when (a) the unit of measure is **not** Percentage or Score, and (b) the KPI has **more than one** contributing unit. Otherwise the option is hidden and the mode is ORG.
- **R-TGT-2** In UNIT mode, one target input is shown per contributing unit. The organization target is read-only and always equals the sum ("Sum of the unit targets below"). Example: KPI-017 is 4 + 3 + 3 + 2 = 12 across Africa, Americas, Asia and Europe.
- **R-TGT-3** In UNIT mode, a unit without a target makes the KPI incomplete ("Target missing for 1 unit").
- **R-TGT-4** Switching UNIT to ORG keeps the current sum as the organization target and discards the unit targets after confirmation. Switching ORG to UNIT starts with empty unit targets.
- **R-TGT-5** Adding or removing a contributing unit in UNIT mode adds or removes its target row and recalculates the sum.
- **R-TGT-6** Validation by unit: Percentage 0–100 (allow above 100 only when the direction is Increase and the statement is a growth rate; **OPEN**); Score 0–100; Count and Days are non-negative integers; USD is non-negative with 2 decimals; Yes/No accepts Yes or No.
- **R-TGT-7** Help text: "One target for the whole Alliance. Use targets by unit when units report their own results independently (e.g. regions)." In UNIT mode: "Each unit has its own target. The organization target is their sum (N)."
- **R-TGT-8 (proposed)** When the direction is *Maintain within range*, the target is captured as a minimum and a maximum.

### 5.5 Classification and SMT

- **R-LVL-1** Level hints: Strategic = "Institutional direction, followed by the SMT"; Tactical = "Unit or programme level, medium term"; Operational = "Day-to-day processes".
- **R-SMT-1** Only Strategic KPIs can be presented to the SMT. If the level is not Strategic, *To present to SMT = Yes* is disabled with the message "Only Strategic KPIs can be presented to the SMT. Set the KPI level first." If the level changes away from Strategic, the SMT flag is set to No.
- **R-SMT-2** At most 2 SMT KPIs per indicator. A third is blocked ("This indicator already has 2 KPIs for the SMT").
- **R-SMT-3** An indicator with no SMT KPI shows the warning "No KPI selected for the SMT yet. At least one Strategic KPI per indicator should be selected." The warning does not block anything.

### 5.6 Accountability

- **R-ACC-1** The KPI owner and the KPI custodian are chosen from the Alliance staff directory, with search by name or email. At least one of each is needed for completeness. **OPEN:** the source of the staff directory (STAR users, the data lake, or Agresso).
- **R-ACC-2** The same person can be owner and custodian.
- **R-ACC-3** Reporting rights do **not** come from these fields. Only the responsible person and the delegates of each contributing unit (STAR org structure) can report for that unit.

### 5.7 Contributing units and joint reporting

- **R-UNIT-1** The unit picker uses the STAR org structure of the KPI's year: three divisions (Research, Global Support, Regional), then departments or offices, then units. It offers chips, type-ahead search and a *Browse* button that opens a collapsible "Alliance structure" tree (Expand all, Collapse all, Clear selection, Done).
- **R-UNIT-2** Any level of the tree can be selected. Selecting a parent does not select its children.
- **R-UNIT-3** A unit that no longer exists in the year's structure is shown struck through with the warning "Not in the 2027 structure", and the KPI is incomplete until it is replaced.
- **R-JR-1** Joint reporting defaults to No. When it is Yes, Report KPIs shows the shared-contributions section for this KPI, and the KPI value is the sum of the shared contributions.
- **R-JR-2** Turning joint reporting off when shared contributions already exist in the open year is blocked: "This KPI has N shared contributions in 2026. Remove them in Report KPIs first."
- **OPEN:** whether joint reporting should be limited by unit type (for example, a savings percentage cannot be shared). The MVP keeps it as a free flag per KPI.

### 5.8 Delete

- **R-DEL-1** In a draft year, any KPI can be deleted. A carried KPI should normally be *Discontinued* instead, so the editor suggests that.
- **R-DEL-2** In the open year, a KPI can be deleted only if no unit has saved a draft or submitted a report for it. Otherwise the action is disabled: "Reports exist. Discontinue it next year instead."
- **R-DEL-3** In closed years nothing can be deleted.
- **R-DEL-4** Delete is a soft delete with an audit entry. It asks for confirmation inside the page, showing the KPI Id and statement.

### 5.9 Yearly cycle

- **R-CY-1** There is exactly one **Open** year at a time. Departments report against it.
- **R-CY-2** *Prepare {Y+1} KPIs* (ODS only) creates a draft year. Every non-discontinued KPI of the latest year is copied with the same KPI Id and all fields. The target is blank, `previous_target` holds the old target, and `year_decision` is PENDING. The framework and org structure of the new year are copied from the previous year if they do not exist yet.
- **R-CY-3** In a draft year, each carried KPI shows a decision bar:
  - **Continue:** same definition as the previous year. Definition fields (indicator, objective, statement, calculation, unit, direction) are **locked** ("Definition fields are locked. Choose Modify to change them."). Target, owner, custodian, units, level, SMT, joint reporting, data source and evidence stay editable.
  - **Modify:** the definition changes. Saving creates `version_no + 1`, and the multi-year trend shows a break between versions.
  - **Discontinue:** the KPI is not reported that year. History is kept, the KPI is excluded from completeness and from Report KPIs, and it is shown greyed out.
  - **New:** set automatically for KPIs created in the draft year ("New KPI for 2027 · it has no history in previous years").
- **R-CY-4** The year bar shows the counts: "Continue n · Modify n · Discontinue n · New n · Pending n".
- **R-CY-5** A draft year can be deleted while it is a draft (confirmation inside the page).
- **R-CY-6 (proposed)** *Open {Y}* is allowed only when no KPI is PENDING and every non-discontinued KPI is complete. Opening closes the previous year (read-only) and makes the year visible in Report KPIs.
- **R-CY-7** Reporting deadline: free text per year, shown to departments in Report KPIs (2026 default: "end of February 2027 (to be confirmed)").
- **R-CY-8 (2027, pending #4)** Definition window: ODS sets start and end dates (proposed 1 January to end of February, before the staff performance cycle starts on 1 March). Outside the window, departments cannot propose KPIs, and after it closes no new KPIs are added for that year. ODS can still correct definitions with an audit entry.

### 5.10 Audit and notifications

- **R-AUD-1** Every create, update, delete, move, year decision and year-status change is written to the audit log, field by field (old and new value).
- **R-AUD-2** The editor shows "Last updated by X on date" and a *History* link that lists the audit entries of the KPI.
- **R-NOT-1 (2027, OPEN)** ODS is notified of every KPI change made by someone other than ODS. Changes proposed by focal points go to the KPI owner for approval.


### 5.11 Control lists

- **R-LIST-1** All lists of values used by KPI setup are managed in STAR's existing **Control lists** functionality, which was built before this module. That covers the lists in this spec: unit of measure, direction, measurement frequency, KPI level, indicator review status, target mode, the Excel department to STAR unit mapping (IMP-5), and any list added later.
- **R-LIST-2** Any new control list that this module needs is created as a new list in that same functionality. Do not create a separate table, enum or hardcoded array for it. If the existing functionality cannot support a list (for example it needs an extra attribute), extend the Control lists functionality instead of building a parallel one.
- **R-LIST-3** Dropdowns, filters, validation (server and client) and the Excel import and export read their values from Control lists at runtime. Adding or renaming a value in Control lists must not need a code change or a deployment.
- **R-LIST-4** Rules that depend on a specific value, such as *Targets by unit* not being allowed for Percentage or Score (R-TGT-1), and *To present to SMT* requiring Strategic (R-SMT-1), use a stable code or an attribute of the list value, never its display label. For example, unit of measure values get an attribute `allows_unit_targets`, and KPI level values get an attribute `allows_smt`.
- **R-LIST-5** A value that is used by any KPI version cannot be deleted from its control list. It can only be deactivated. Deactivated values stay visible on existing KPIs but are not offered for new ones.
- **R-LIST-6** Values that drive the system's own logic stay as fixed system values and are not editable control lists: cycle status (Draft, Open, Closed) and year decision (Continue, Modify, Discontinue, New, Pending).

## 6. Screens

### 6.1 KPI list (landing view of KPI setup)

```
┌───────────────────────────────────────────────────────────────────────────────────────────┐
│ Admin · ODS                                                                                │
│ Alliance KPI setup · Institutional Objectives 2026                 [Import from Excel] [Export to Excel] │
│ Define the KPIs of each indicator, as in the 2026 Strategic Objectives Tracking Tool…      │
├───────────────────────────────────────────────────────────────────────────────────────────┤
│ KPI YEAR  [2026 · Open] [2027 · Draft] [⧉ Prepare 2028 KPIs] [🗑 Delete draft 2027]          │
│ 2026 is the open year: departments report against these definitions and targets.           │
│ 📅 Reporting deadline: [end of February 2027 (to be confirmed)]  Shown to departments…     │
│ (draft only) Decisions for 2027: Continue 52 · Modify 6 · Discontinue 3 · New 4 · Pending 2 │
├───────────────────────────────────────────────────────────────────────────────────────────┤
│ KPIs · 67 of 67   Click a KPI to edit it, or add a new one.        [Clear filters] [+ Add KPI] │
│ [🔍 Search Id, statement, owner, unit] [Area ▾] [Indicator ▾] [Level ▾] [Department ▾]       │
│ [Objective ▾] [SMT ▾] [Data: All | Complete | Missing fields ▾]                             │
├──────────┬────────────────────────────┬───────────┬──────┬──────────────────┬───────┬──────┬───┤
│ KPI      │ Statement                  │ Indicator │ Obj. │ Depts and units  │Target │ SMT  │Data│
├──────────┼────────────────────────────┼───────────┼──────┼──────────────────┼───────┼──────┼───┤
│▌KPI-017  │ Number of evolving and new │ 1.2.1     │ 5    │ Africa Americas  │ 12    │ —    │ ✓ │
│  Joint   │ funding opportunities…     │           │      │ Asia Europe      │by unit│      │   │
│▌KPI-031  │ …                          │ 1.3.1     │ 7    │ SPEC             │ …     │ ★ SMT│ ⚠ │
│          │ Missing: KPI custodian     │           │      │                  │       │      │   │
└──────────┴────────────────────────────┴───────────┴──────┴──────────────────┴───────┴──────┴───┘
```

Behaviour:

- **L-1** Filters combine with AND. The search covers the KPI Id, statement, owner and unit names. Filters are kept while the user moves between the list and the editor in the same session.
- **L-2** The left colour bar of each row shows its state: blue for SMT, green for complete, orange for missing fields, grey for discontinued.
- **L-3** Row badges: *Joint* (joint reporting), year decision (draft years), "Target by unit", "Missing: …".
- **L-4** Default sort is by indicator code, then KPI Id. Clicking a column header sorts by it.
- **L-5** Empty state: "No KPIs match these filters." with a *Clear filters* button.
- **L-6** Clicking a row opens the editor (§6.2). *Add KPI* opens a blank editor. Its indicator is the indicator filter, if one is set.
- **L-7** Closed years are read-only: no Add, Edit, Delete or Import, and the rows open in a read-only view.
- **L-8** Pagination or virtual scrolling above 100 rows.

### 6.2 KPI editor

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ [← All KPIs]  KPI-017  🔒 KPI Id is fixed · do not change or reuse               │
│ (draft) Decision for 2027: [→ Continue] [✎ Modify] [⊘ Discontinue]  hint text…   │
│ ⚠ Required field still empty: KPI custodian                                       │
├── DEFINITION ────────────────────────────────────────────────────────────────┤
│ Indicator *        [1 › 1.2 › 1.2.1 Revenue Strength ▾]    [⇄ change]          │
│ Institutional obj.*[5 · … (4 and 5 linked to 1.2.1, listed first) ▾]                     │
│ KPI statement *    [_______________________________________________]            │
│ Calculation method [_______________________________________________]            │
├── MEASUREMENT ───────────────────────────────────────────────────────────────┤
│ Unit of measure * [Count ▾]  Baseline * [__]  2026 target * [12] (sum, read-only) │
│ Frequency * [Annual ▾]  Direction * [Increase ▾]  Data source [__]  Evidence [__] │
├── HOW IS THE TARGET SET? ────────────────────────────────────────────────────┤
│ ( ) Organization target   (•) Targets by unit                                     │
│   Africa [4]  Americas [3]  Asia [3]  Europe [2]      Organization target (sum) 12│
├── ACCOUNTABILITY ────────────────────────────────────────────────────────────┤
│ KPI owner *     [🔍 search staff]                        In the tracking tool: Regions │
│ KPI custodian * [🔍 search staff]   Reports progress each year in Report KPIs.    │
├── CLASSIFICATION ────────────────────────────────────────────────────────────┤
│ KPI level * [Strategic|(Tactical)|Operational]   To present to SMT [No] (disabled)│
│ Joint reporting between units [Yes|No]  Units can add collaborating units…        │
├── CONTRIBUTING UNITS ────────────────────────────────────────────────────────┤
│ Contributing departments, offices and units * (at least one)                      │
│ [Africa ×][Americas ×][Asia ×][Europe ×] [🔍 type a unit]  [🌳 Browse]             │
├───────────────────────────────────────────────────────────────────────────────┤
│ Last updated by N. Demers · 26 Nov 2026 · History        [🗑 Delete KPI] [Cancel] [✓ Save KPI] │
└───────────────────────────────────────────────────────────────────────────────┘
```

Behaviour:

- **E-1** Required fields have a red asterisk. The summary banner at the top lists the missing fields and turns green ("All required fields are complete") when there are none.
- **E-2** Before a statement exists, the only message is "Write the KPI statement first. Required fields are checked once a statement exists." Save is disabled with "Write the KPI statement before saving".
- **E-3** *Save KPI* stores the KPI, shows a confirmation toast ("KPI-017 saved") and stays in the editor. *Cancel* returns to the list. Unsaved changes ask for confirmation (**R-SAVE-5**).
- **E-4** In a draft year with *Continue*, the definition fields are rendered read-only with a lock icon (**R-CY-3**).
- **E-5** The SMT and target-mode controls follow **R-SMT-*** and **R-TGT-*** live, as the user changes the level, the unit or the contributing units.
- **E-6** The *Browse* tree is a modal dialog. It is keyboard accessible, with focus trapped while open, and Esc closes it.
- **E-7** Concurrency: if another admin saved the same KPI after it was opened, saving shows "This KPI was changed by X at hh:mm. Reload to see their changes." Use optimistic locking with `updated_at` or a row version.

### 6.3 Import from Excel (MVP)

- **IMP-1** Accepts the tracking tool `.xlsx`. It reads the sheet "Institutional Objectives {year}", with the header row as in §4.2. The 14 department columns are read as contributing units when they contain any mark.
- **IMP-2** The import runs as a dry run first and shows a preview: new KPIs, changed KPIs (field-level differences), KPIs in STAR that are missing from the file (never deleted automatically) and errors (unknown indicator, objective or unit, invalid value).
- **IMP-3** The user confirms, and only valid rows are applied. Each applied change is written to the audit log with the action IMPORT.
- **IMP-4** KPIs are matched by KPI Id. Rows without a KPI Id are created as new KPIs.
- **IMP-5** Department names from the Excel are mapped to STAR org units through a control list in the Control lists functionality (R-LIST-1). For example, "Regions (all)" maps to the four regional offices.
- **IMP-6** Import is disabled for closed years.

### 6.4 Export to Excel (MVP)

- **EXP-1** Exports the selected year, using the same columns and order as the tracking tool. New columns are added at the end: KPI custodian, Target mode, Target by unit (as `Africa=4; Americas=3; …`), Year decision, Version.
- **EXP-2** The current filters apply when "Export filtered" is chosen. "Export all" ignores them.


## 7. Integration with other modules

| Consumer | What it reads | Rule |
|---|---|---|
| Report KPIs | Non-discontinued KPI versions of the open year, contributing units, unit targets, joint reporting, unit of measure, frequency | A unit sees a KPI only if it is a contributing unit. Unit targets show as "of X (unit target)". |
| Dashboard | The same, plus level, SMT flag, indicator, objective and direction | Achievement = actual ÷ target × 100. For percentage KPIs with several units, average the unit achievements (step 0). Then average upward; never sum different KPIs. |
| Framework | Count of KPIs per indicator, area and dimension | Blocks deletes of items that hold KPIs. |
| Org structure | Units per year | It is the source for contributing units and for reporting rights. |

Expose the KPI setup data through a service or API layer. Report KPIs and the Dashboard must not duplicate the rules in §5.


## 8. Non-functional requirements

- **NF-1 Language:** the UI is in English.
- **NF-2 Accessibility:** labels are tied to inputs, every control is keyboard reachable, focus is visible, and contrast is at least WCAG AA.
- **NF-3 Performance:** the list of up to 300 KPIs loads in under 2 seconds, and filtering responds in under 200 ms.
- **NF-4 Validation:** every rule in §5 is enforced on the server. The client mirrors it for immediate feedback.
- **NF-5 Testing:** unit tests for every rule ID in §5, plus an end-to-end test of create → save → prepare next year → Continue/Modify/Discontinue → open the year. The existing Playwright setup for STAR can host the end-to-end tests.
- **NF-6 Seed:** a script loads the 2026 tracking tool (67 KPIs) and the unit targets for KPI-017 (4/3/3/2) and KPI-018 (10/6/5/4).


## 9. Phasing

| Phase | Includes |
|---|---|
| **MVP (2026 reporting, target December 2026)** | §6.1, §6.2, §6.3, §6.4; rules R-LIST, R-ID, R-SAVE, R-IND, R-OBJ, R-TGT, R-SMT, R-ACC, R-UNIT, R-JR, R-DEL, R-AUD-1/2; year model with 2026 open. |
| **2027 cycle (January 2027)** | Prepare next year, year decisions and open year (R-CY-2…6), definition window (R-CY-8), read-only department view, department proposals for tactical and operational KPIs, owner approval and notifications (R-NOT-1), lock of strategic KPIs for departments (P-3). |


## 10. Acceptance criteria (selection)

1. Given an ODS Admin, when they create a KPI with only an indicator and a statement, then it is saved with the next free KPI Id and listed with "Missing: …".
2. Given KPI-017 with unit Count and four regional units, when ODS chooses *Targets by unit* and enters 4/3/3/2, then the organization target shows 12 and cannot be edited.
3. Given a KPI with unit Percentage, then *Targets by unit* is not offered.
4. Given indicator 1.1.1 with 2 SMT KPIs, when ODS marks a third, then the change is blocked with the R-SMT-2 message.
5. Given a Tactical KPI, then *To present to SMT = Yes* is disabled.
6. Given a KPI with a submitted report in 2026, then *Delete KPI* is disabled with the R-DEL-2 message.
7. Given 2026 open, when ODS runs *Prepare 2027 KPIs*, then 2027 contains every non-discontinued KPI with the same Id, a blank target, the 2026 target as reference and the decision *Pending*.
8. Given a 2027 KPI marked *Continue*, then its statement cannot be edited, but its target can.
9. Given a 2027 KPI marked *Modify* and saved with a new statement, then its version number increases and 2026 keeps the old statement.
10. Given the tracking tool file, when it is imported, then a preview with new, changed and error rows is shown and nothing changes until the user confirms.
11. Given a department delegate, when they open the KPI setup URL, then access is denied.
12. Given ODS adds the value "Hours" to the unit-of-measure control list in Control lists, then it appears in the KPI editor and is accepted by the import with no code change.
13. Given a unit of measure used by a KPI, when someone tries to delete it in Control lists, then the delete is blocked and only deactivation is offered.


## 11. Open decisions

| # | Decision | Default in this spec | Owner |
|---|---|---|---|
| D-1 | Approval route for tactical and operational KPIs | ODS edits everything; owner approval in 2027 | ODS |
| D-2 | Source of the staff directory (STAR users, the data lake or Agresso) | STAR users | IBD |
| D-3 | Limit joint reporting by KPI type | Free flag per KPI | Manuel and Hector |
| D-4 | Percentage targets above 100 | Not allowed, except growth rates | ODS |
| D-5 | Cap achievement at 100% for over-achievement (affects the dashboard; KPI-105 shows 112%) | Not capped in setup; decided in the dashboard spec | ODS / SMT |
| D-6 | Status thresholds (on track, at risk) per KPI, raised in the OPD review | Not stored in the MVP | ODS |
| D-7 | Add a "Target by unit" column to the Excel tracking tool | Export it as a new column | Manuel |
| D-8 | Definition window dates | 1 Jan – end of Feb | ODS |
| D-9 | Who can open a draft year | ODS Admin only | ODS |

## 12. Known data issues to fix before seeding

- KPI-035 has the unit "Percentage (%)" but counts relationships; it should probably be Count.
- OPD (KPI-017, 130, 131) and the regions (KPI-134, 135) own KPIs but are missing from the "Progress by department" list in the mockup. The unit mapping must include them (IMP-5).
- The objective numbering has gaps (3 and 28 were removed). Do not renumber; keep the official numbers.
- KPI-029 appears under objective "00" with no owner in the dashboard. Its indicator (1.2.4 Cost Efficiency) has no linked objective in the mockup data, and KPI-029 is not in the current framework file. Check both in the Excel.
