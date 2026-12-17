# Requirements — Institutional Performance / KPI reporting (Report KPIs)

- **Module:** institutional-performance — server + client
- **Spec id:** 2026-12-kpi-reporting
- **Status:** **rev 3** — Phase 1 passed 2026-12-07 (owner answers applied: Q-17 agreed, Q-18 inverted formula for *Decrease*, revised the same day; Q-19 yes). Rev 3 (2026-12-10, Phase 2 gate): Q-20 added to R-RPT-010 (design review B-9); the *Depends on* line updated
- **Depth:** **Full** — new module (reports, shared contributions, evidence, history), the first permission granted by org-structure membership, file storage, changes to the delivered KPI setup (publication, unit-removal block, STAR source), an `app_config` switch, and a calculation contract the dashboard (child 6) will reuse
- **Type:** Change · **Deliverable:** software · **AI Agent:** no · **Approval Mode:** `gated`
- **Owner:** Manuel Almánzar (IBD, product owner, source author) · ODS (business owner) · Hector F. Tobón (family requester)
- **Parent spec:** [`../family.md`](../family.md), child 5. F-2, F-5, F-7 and F-9 apply as written. **F-1 and F-4 carry child-5 exceptions** (family amendment 2026-12-07)
- **Depends on:** `institutional-performance/institutional-indicators` (child 4), **done** (archived 2026-12-09), so proposal R-1 is satisfied
- **Extends:** child 4 (R-KPI-004, R-KPI-012, R-KPI-013, R-KPI-019, R-KPI-021) and `changes/kpi-reporting-year`
- **Linked PRD section:** [`docs/prd.md`](../../../prd.md) — admin tools
- **Linked tickets:** none known (proposal R-8)
- **Proposal:** [`proposal.md`](proposal.md), rev 3, approved 2026-12-07. Decisions are cited as `D-n`. **Source:** [`source/Report-KPIs-Specification.md`](source/Report-KPIs-Specification.md); source rules are cited as `src BR-…`, `src US-…` and `src §…`
- **Visual reference:** Claude Design canvas v89, page *Report KPIs* (proposal §8, D-13). Screenshots are captured into `mockup/` at Phase 2
- **Delivery:** four increments, in order (proposal §5.1). Each requirement names its increment as **[I1]…[I4]**
- **Last updated:** 2026-12-10

## 1. Executive summary

A new page, **Institutional Indicators › Report KPIs**, lets each contributing unit report its yearly value for every **published** KPI of the reporting year.

| Concept | Meaning |
| --- | --- |
| Published KPI | A KPI-year that ODS has published in KPI setup. Only published KPI-years are reported |
| Report | One per published KPI-year and contributing unit. Status: *Not started → Draft → Submitted*; *Reopen* returns it to *Draft* |
| Reporting switch | An `app_config` value that opens or closes reporting **for units**. ODS can always edit |
| Shared contribution | A result a unit produced with other units on a joint-reporting KPI. The unit's value is the sum of its shared contributions. Other units see it as information, so they do not report it again [I2] |
| Evidence | Files and links attached to a report. Submission needs at least one [I3] |
| STAR KPI | A KPI-year whose value STAR calculates from the year's results. Units only describe it [I4] |
| Calculation service | The single server service that turns **submitted** reports into each KPI's value, % of target and *Partial / Complete* flag. Report KPIs and the dashboard read it |

**Increments.** I1 Core reporting · I2 Shared contributions · I3 Evidence · I4 KPIs calculated from STAR. **Reporting stays closed to units until I3 is in production** (D-14).

## 2. Glossary

| Term | Meaning |
| --- | --- |
| **KPI-year** | Child 4's row for one KPI in one portfolio and year (`institutional_kpi_years`) |
| **Reporting year** | The value of `app_config` key `KPI.REPORTING_YEAR` (`changes/kpi-reporting-year`) |
| **Reporting switch** | A new `app_config` key (name settled at Phase 2, Q-16). *On* = units may write; *off* = units are read-only |
| **Contributing unit** | An org unit (permanent ID) linked to a KPI-year in child 4 (`institutional_kpi_year_units`) |
| **Unit member** | A staff member who is the director, or a delegate, of a unit in the org-structure version valid for the reporting year. Matched by `carnet` |
| **Editable unit** (for a user) | A contributing unit of which the user is a unit member |
| **ODS editor** | A user with role ODS Admin or System Admin |
| **Report** | One unit's report on one KPI-year: value, overall description, shared contributions, evidence, status |
| **Submitted value** | The value of a report whose status is *Submitted*. Drafts are never submitted values |
| **Joint result** | A result produced by two or more units. It is reported once, by one of them, as a shared contribution; the others see it under *Shared with* (src BR-12, as amended by Q-8) |
| **Method line** | The short text under a value that says how it was calculated, e.g. "Sum of submitted" |
| **Target** | The KPI-year's organization target (`target_value`); in *By unit* mode, also the unit targets (child 4 R-KPI-009) |

## 3. System context & scope

| # | Current behavior | Evidence |
| --- | --- | --- |
| C-1 | There is no report entity. Child 4 stores KPI identity, KPI-years, people, units, year settings and a change log | `server/…/institutional-kpis/entities/` listing (2026-12-07) |
| C-2 | A KPI-year holds statement, calculation method, unit / direction / frequency / level value ids, baseline, `target_value`, `previous_target`, `target_mode`, `present_to_smt`, `joint_reporting`, data source, evidence text, comments, readiness, legacy owner text and `row_version`. There is no status column and no STAR source | `institutional-kpi-year.entity.ts:33-143` (`@Column` grep, 2026-12-07) |
| C-3 | A contributing unit row holds `kpi_year_id`, `org_unit_id`, an optional `unit_target` and a `position` | `institutional-kpi-year-unit.entity.ts:28-46` |
| C-4 | Child 4's report-count registry returns zeros until a provider registers. Deleting a KPI-year and turning joint reporting off consult it | `kpi-report-count.registry.ts:4-55`; child-4 R-KPI-021 |
| C-5 | Child 4's completeness check lists every missing required item. Save never blocks on it | child-4 R-KPI-006 |
| C-6 | `KPI.REPORTING_YEAR` exists. KPI setup makes earlier years read-only | `app-config-key.enum.ts:10`; `changes/kpi-reporting-year` |
| C-7 | The reporting deadline is free text per portfolio and year | `institutional-kpi-year-setting.entity.ts:14,31-33` |
| C-8 | Each org-unit version stores a director (`director_carnet`) and delegates (`staff_carnet`). Delegates grant no permission today | `org-unit-version.entity.ts:46-48`; `org-unit-delegate.entity.ts:22-24`; archived R-ORG-010 |
| C-9 | STAR users carry a `carnet` | `sec-user.entity.ts:55-59` |
| C-10 | The 2026 seed holds **72** KPI-years, all in *Organization* target mode. 7 have joint reporting: KPI-017, 018, 031, 035, 039, 081, 127. KPI-017 and KPI-018 are seeded with units and **no** unit targets | `institutional-kpis.data.ts`: `grep -c "jointReporting: true"` = 7, `"jointReporting: false"` = 65; `targetMode: 'ORGANIZATION'` × 73 (72 rows + the type); `institutional-kpis.data.spec.ts:81-82` |
| C-11 | The seeded statements of KPI-107, KPI-128 and KPI-131 **differ** from the mockup's STAR KPIs with the same ids. KPI-119 matches ("OICRs curated and reported") | `institutional-kpis.data.ts:1623-1627,1695-1699,1767-1771,1794-1796` vs mockup `ii-data.json` `kpis[].star` (proposal fact 3.11) |
| C-12 | STAR has no general file storage. Result evidence is stored as URLs | proposal fact 3.10 |
| C-13 | No Playwright setup exists in the client | proposal fact 3.9 |
| C-14 | Direction in the 2026 seed: **54 Increase, 0 Decrease, 9 Maintain within range, 9 unset**. KPI-001 (cycle-time reduction) is expressed as a % reduction with direction Increase. The 9 *Maintain within range* KPI-years are counts, ratios and Yes/No deliverables with target 1 or 1.65 (KPI-036, 037, 039, 051, 059, 075, 085, 086, 093). The 9 unset ones are incomplete, so they cannot be published (R-RPT-001) | `institutional-kpis.data.ts`, `directionValueId` per row (8 = Increase, 9 = Decrease, 10 = Maintain within range, per `control-lists.seed.ts:233-255`), counted 2026-12-07 |

**Affected surface (what renders on the routes):**
- the shared sidebar, which gains *Institutional Indicators › Report KPIs*;
- the new *Report KPIs* home and KPI page;
- the shared unit picker and *Browse* dialog of child 4;
- the shared modal/alert host and toast;
- the **Control Lists** value forms of `kpi.unit_of_measure` and `kpi.direction`, which show the new `aggregation` and `lower_is_better` attributes;
- in **KPI setup** (child 4): the list (a status column and filter), the editor (*Publish* / *Back to draft*, and the *STAR source* field [I4]), and the delete, unit-removal and joint-reporting blocks, which now see real counts.

**In scope:** everything in §5, by increment.

**Not changing:**
- the KPI setup rules other than those listed under *Affected surface*;
- the Framework and Institutional Objectives;
- the org-structure data;
- `KPI.REPORTING_YEAR` semantics;
- roles;
- anything in results, except reading them for STAR KPIs [I4].

## 4. Stakeholders / personas

| Persona | Role here |
| --- | --- |
| Unit member (director or delegate) | Reports for their editable units; reads everything |
| ODS Admin, System Admin (ODS editor) | Publish KPI-years; edit any report at any time; choose STAR sources [I4] |
| Any signed-in STAR user | Reads every report (D-9) |
| KPI owner, KPI custodian | Shown on the KPI page; no extra rights in 2026 (src §5.2) |
| Child 6 (dashboard) | Reads the calculation service |
| Manuel Almánzar, ODS | Own the content and confirm the open questions |

---

## 5. Functional requirements

### A. Publication and the reporting window [I1]

### R-RPT-001 — KPI-year publication (modifies child 4; F-4 exception, D-6, D-7)

- **As an** ODS editor **I want** to publish a KPI-year once it is complete **so that** units only report KPIs that are ready.

**Details**
- Every KPI-year has a status, **Draft** or **Published**. New KPI-years are Draft. The 72 seeded 2026 KPI-years become Draft through the migration that adds the status (D-7).
- *Publish* is offered in the KPI setup editor only when child 4's completeness check (C-5) returns no missing item. On the server, publishing a KPI-year with any missing item → `409` that lists the items.
- *Back to draft* is allowed only when the KPI-year has **no reports** in any status other than *Not started* (report-count seam, R-RPT-017). Otherwise → `409` naming the count.
- Editing a published KPI-year keeps it Published. If an edit makes it incomplete, the save is refused with `409` listing the missing items. A published KPI must stay reportable.
- *Carry forward* (child 4 R-KPI-016) creates Draft KPI-years.
- The KPI setup list shows the status as a column and a filter.
- Publication and *Back to draft* are written to child 4's change log.

#### Scenario: Publish a complete KPI
- GIVEN KPI-003 in 2026 with no missing item
- WHEN an ODS Admin presses **Publish**
- THEN its status is Published (`200`) and it appears in *Report KPIs*
- AND IT MUST be refused (`409`, items listed) when any item is missing, even if the client sent the request

#### Scenario: Unpublish with reports
- GIVEN published KPI-003 with one Draft report from BOF
- WHEN an ODS Admin presses **Back to draft**
- THEN the request fails (`409`): "1 report exists for this KPI in 2026. …"
- BUT it must NOT change the status or any report

**Acceptance criteria**
- [ ] AC.1 — Publish complete → `200`; publish incomplete → `409` with the items; the seeded KPI-years are Draft after the migration.
- [ ] AC.2 — Back to draft without reports → `200`; with any Draft or Submitted report → `409`.
- [ ] AC.3 — An edit that would leave a published KPI-year incomplete → `409`, and nothing is saved.
- [ ] AC.4 — Carried-forward KPI-years are Draft; the list column and filter show the status; the change log records both actions.

### R-RPT-002 — Reporting switch (D-5, D-14)

- **As** ODS **we want** to open and close reporting with one setting **so that** units report only during the reporting window.

**Details**
- A new `app_config` key holds *on* or *off*. Its name and default are settled at Phase 2 (Q-16). It is seeded *off*, edited in *Configuration variables* like `KPI.REPORTING_YEAR`, and read **without a cache**, so a change applies on the next request (K-016).
- **Off:** units cannot save a draft, submit, reopen or edit shared contributions or evidence. Any such request → `409` *"Reporting is closed."* The page shows a banner saying reporting is closed, and every unit form is read-only. ODS editors can still edit any report, and the history records it (R-RPT-009).
- **On:** units write under every other rule.
- A missing or unreadable value is treated as **off**, with a warning in the log.

#### Scenario: Closed reporting
- GIVEN the switch is off
- WHEN a BOF delegate submits KPI-003 by calling the API
- THEN `409` *"Reporting is closed."*
- BUT an ODS Admin's edit of the same report must NOT be refused

**Acceptance criteria**
- [ ] AC.1 — Off: every unit write → `409`; ODS editor writes → `200`. On: unit writes pass to the other rules.
- [ ] AC.2 — A change to the value applies on the next request, with no restart.
- [ ] AC.3 — A missing or invalid value acts as off and logs a warning.

### R-RPT-003 — Reportable KPI-years and years (src BR-07, BR-09; D-6)

**Details**
- The reported portfolio is the one whose date range contains the reporting year (Portfolio 2 today). The page has no portfolio selector.
- *Report KPIs* lists only **Published** KPI-years of that portfolio and the selected year.
- The **reporting-year strip** shows:
  - the reporting year, tagged *Open* when the switch is on, *Closed* when it is off;
  - earlier years that have published KPI-years, read-only, tagged *Closed*;
  - the next year, disabled, tagged *Opens Jan 1, <year>* (mockup wording, owner 2026-12-17);
  - the note *Closed years are read-only.* after the strip.
- Writes are accepted only for KPI-years of the reporting year; any other year → `409`, for every user, ODS editors included. This matches KPI setup, where earlier years are read-only.
- A Draft KPI-year never appears in *Report KPIs*, and its reports cannot be written (`409`).

**Acceptance criteria**
- [ ] AC.1 — Only Published KPI-years of the reporting year are listed and writable; Draft → not listed, writes `409`.
- [ ] AC.2 — An earlier year opens read-only, and a write to it is refused (`409`) for an ODS editor too.

### B. Reports [I1]

### R-RPT-004 — Who can write and read (F-1 exception; src §5.2, BR-07; D-9, D-11)

**Details**
- **Write a unit's report:** a unit member of that unit, and only when the unit is a contributing unit of the KPI-year (src BR-07). Membership is evaluated against the org-structure version valid for the reporting year, by the signed-in user's `carnet` (C-8, C-9). A user with no `carnet` writes nothing.
- **Write any report:** ODS editors, including on submitted reports (src BR-05) and while the switch is off (R-RPT-002).
- **Read:** every signed-in STAR user reads every report, contribution and evidence (D-9).
- KPI owner and custodian get no extra rights (src §5.2).
- Every write is checked on the server; hiding a control is not the check (src §6).

#### Scenario: Not a member
- GIVEN a user who is neither a unit member of BOF nor an ODS editor
- WHEN they save BOF's report on KPI-003 by calling the API
- THEN `403`
- BUT they must NOT be refused when **reading** the same report

**Acceptance criteria**
- [ ] AC.1 — Director → `200`; delegate → `200`; member of a non-contributing unit → `403`; non-member → `403`; user without `carnet` → `403`; ODS Admin → `200`; System Admin → `200`.
- [ ] AC.2 — Reads succeed for any signed-in user, and an unauthenticated read fails as every API does.
- [ ] AC.3 — A delegate removed from the unit in the org structure loses write access on the next request.

### R-RPT-005 — Report lifecycle and drafts (src BR-01, BR-02, US-02)

**Details**
- There is one report per KPI-year and contributing unit (src BR-01). It reads *Not started* until its first save. There is no row before then; *Not started* is the absence of a row.
- **Save draft** stores whatever was entered, empty fields included, and sets *Draft* (src US-02).
- Reports carry a version. A save with a stale version → `409` *"This report was changed by <name> at <time>. Reload to see it."* (as child 4 R-KPI-015).
- Every save records the date and the person, shown as "Last saved <date> by <name> · <unit or Admin>" (src BR-06).

#### Scenario: Save an empty draft
- GIVEN BOF has not started KPI-003
- WHEN a BOF member presses **Save draft** with nothing entered
- THEN the report is *Draft* (`200`) with "Last saved … by …"
- AND IT MUST not count anywhere (R-RPT-011)

**Acceptance criteria**
- [ ] AC.1 — The first save creates the report as Draft; later saves update it; at most one report per KPI-year and unit exists, even under two concurrent first saves.
- [ ] AC.2 — A stale version → `409`, with nothing saved.

### R-RPT-006 — Value entry by unit of measure (Q-19, owner 2026-12-07)

**Details**
- The value is entered in the KPI-year's unit of measure. The input follows the unit's control-list metadata, as KPI setup does for targets (child 4 R-KPI-008): numeric type, minimum, maximum and decimals. *Yes/No* is a Yes/No choice stored as 1 / 0.
- A value outside the metadata rules → `400` naming the rule, on save and on submit.
- With shared contributions [I2], or for a STAR KPI [I4], the value is not typed (R-RPT-020, R-RPT-027).

**Acceptance criteria**
- [ ] AC.1 — Percentage 0–100 accepted and 101 refused; Count rejects decimals; Yes/No accepts only Yes or No.

*Source:* the source asks only for "a numeric value" (src BR-03). The owner confirmed validation by unit metadata on 2026-12-07 (Q-19).

### R-RPT-007 — Submit (src BR-03, US-03; D-14)

**Details**
- **Submit report** requires all of:
  - a value (not for STAR KPIs);
  - an overall description;
  - at least one link (not for STAR KPIs) [I3]. *(Was "file or link"; links only from 2026-12-15.)*
- When anything is missing, one message lists every missing item, above the buttons: *"To submit, add a numeric value, an overall description, at least one link."* (src §4; "file or link" until 2026-12-15).
- On success: the status is *Submitted*, and the date and person are recorded. The form becomes a locked summary: *"Submitted on <date> by <name>. The entry is locked; reopen it to make changes."* The home shows a confirmation banner, and the row shows *Just updated* (src S1).
- **Before I3 ships**, the evidence item is not checked, because there is nowhere to store evidence. The switch stays off in production until I3 (D-14), so no unit can submit without evidence there.

#### Scenario: Missing items
- GIVEN BOF's Draft of KPI-003 with a value and no description
- WHEN a BOF member presses **Submit report**
- THEN `400`, and one message lists *overall description* and *at least one link* [I3]
- BUT it must NOT change the status

**Acceptance criteria**
- [ ] AC.1 — Each missing item, alone and combined, appears in the single message; nothing changes.
- [ ] AC.2 — A complete submit → *Submitted*, locked summary, banner, *Just updated*; totals now include the value.

### R-RPT-008 — Lock, reopen and admin edit (src BR-02, BR-05, US-04, US-09)

**Details**
- A submitted report is read-only for unit members. A unit write on it, other than **Reopen**, → `409`.
- **Reopen** (unit members, while the switch is on; ODS editors always) returns the report to *Draft*. Its value leaves every total until it is submitted again (src US-04).
- **ODS admin edit** (src S2, US-09):
  - the KPI page offers a selector of the KPI-year's contributing units, which picks whose report to edit;
  - the section title becomes *"Department report · admin edit"*;
  - on a submitted report, a note says changes are saved with the admin's name, and the button reads **Save changes**;
  - the report stays *Submitted*, and its totals update at once;
  - an admin edit of a submitted report must leave it complete: an edit that removes a required item → `400 { missing }`, as on submit (owner, 2026-12-11; design D-RPT-14);
  - ODS editors can also *Save draft*, *Submit* and *Reopen* for any unit.

#### Scenario: Admin edits a submitted report
- GIVEN PISA's submitted report on KPI-039
- WHEN an ODS Admin picks PISA and changes the value with **Save changes**
- THEN the report stays *Submitted*, the new value is in the totals, and "Last updated by <admin> · Admin" shows
- AND IT MUST record the edit in the history with the admin's name

**Acceptance criteria**
- [ ] AC.1 — A unit edit of a submitted report → `409`; Reopen → *Draft*, and the value leaves the totals.
- [ ] AC.2 — An admin edit keeps *Submitted*, updates the totals and records the admin.
- [ ] AC.3 — Reopen by a unit member while the switch is off → `409` (R-RPT-002).
- [ ] AC.4 — An admin edit that clears the value (or another required item) of a submitted report → `400 { missing }`; the report and its history are unchanged (added 2026-12-11, owner).

### R-RPT-009 — History (src BR-06)

**Details**
- Every save, submit, reopen and admin edit appends one history entry. An entry holds: the report, the action, the person (carnet and name), their capacity (the unit, or *Admin*), the time, and the before and after values of every changed field. Shared contributions [I2] and evidence [I3] are included.
- History entries are never updated or deleted.
- The KPI page shows the last save and the submission as text (R-RPT-007, R-RPT-005). A history viewer is not required in this spec.

**Acceptance criteria**
- [ ] AC.1 — Each of the four actions appends exactly one entry with who, when, capacity and the field changes; a save that changes nothing appends none.

### C. Calculations [I1, completed in I2 and I4]

### R-RPT-010 — One calculation service (src §5.5, BR-04, §5.7)

- **As** Report KPIs and the dashboard **we want** one tested calculation **so that** both show the same numbers.

**Details**
- **Only submitted values count** — in every value, tile, flag and dashboard read (src BR-04).
- **Aggregation by unit of measure** (src §5.5; Q-17, owner 2026-12-07). The rule is read from a new **system attribute `aggregation`** on the `kpi.unit_of_measure` control list (`CHOICE`: `SUM`, `AVERAGE`, `ALL_YES`), never from labels or codes (child 4 R-KPI-004 principle). Seeded values: Count and USD `SUM`; Percentage, Score, Ratio and Days `AVERAGE`; Yes/No `ALL_YES`. A unit of measure added later by an Admin carries its own `aggregation` (required attribute, default `SUM`).

  | Case | KPI value | Method line |
  | --- | --- | --- |
  | One contributing unit (any aggregation) | That unit's submitted value | "Value submitted" |
  | `SUM` | Sum of submitted values (no deduction; double counting is prevented at entry, R-RPT-022) | "Sum of submitted" |
  | `AVERAGE` | Simple average of submitted values | "Average of submitted" |
  | `ALL_YES` | 1 (Yes) when every submitted unit reports Yes, otherwise 0 (No) | "Yes only if all submitted say Yes" |
  | STAR KPI [I4] | STAR's calculated value | "Achieved in STAR" |
- **% of target** (src §5.5, amended by Q-18, owner 2026-12-07), rounded to a whole number and **capped at 100%**, STAR KPIs included:
  - **higher is better** (*Increase*, *Maintain within range*): value ÷ target × 100, as in the source;
  - **lower is better** (*Decrease*): target ÷ value × 100. A value of 0 reads 100%. Example: target 10 days → 5 days = 100%, 10 days = 100%, 20 days = 50%.
  - No 2026 seeded KPI is *Decrease* today (C-14); the rule is in place for later years and for edits in KPI setup.
  - Which rule applies is read from a new **system attribute `lower_is_better`** (`BOOLEAN`, required, default No) on the `kpi.direction` control list, seeded Yes for *Decrease* and No for the others — never from the label (child 4 R-KPI-004 principle).
  - **Target 0** with higher is better: any value ≥ 0 reads 100% (Q-20, owner 2026-12-07).
  - A KPI-year without a target shows *"Not set"* and is excluded from every average.
- **Unit progress** = unit value ÷ unit target × 100 (or unit target ÷ unit value × 100 when lower is better), capped at 100%, only in *By unit* mode.
- **No submitted value yet:** the value reads "—" and % of target is not computed. The KPI still counts in *Partial / Complete*.
- The client computes none of these; it shows what the server returns.

#### Scenario: Drafts never count
- GIVEN KPI-003 with BOF submitted 10, POD in Draft with 5, and DT not started (Count)
- WHEN anyone reads KPI-003
- THEN the value is 10, "Sum of submitted", *Partial · 1 of 3 submitted*
- BUT it must NOT include POD's 5 anywhere: not in the value, a tile or the dashboard read

**Acceptance criteria**
- [ ] AC.1 — Each table row is covered by a test on the service with mixed Draft and Submitted reports; the % cap is checked at 100%, below and above it; a *Decrease* KPI uses target ÷ value (target 10 → values 5, 10, 20 give 100%, 100%, 50%), and a value of 0 gives 100% (Q-18).
- [ ] AC.4 — The `aggregation` attribute exists on `kpi.unit_of_measure` as a system attribute with the seeded values above; changing a value's `aggregation` changes the calculation with no code change. The `lower_is_better` attribute exists on `kpi.direction` as a system attribute, Yes only for *Decrease*.
- [ ] AC.2 — A KPI without a target → "Not set", and it is excluded from averages and from "reaching target" counts; a target of 0 with higher is better → 100% (Q-20); a KPI with a target but no submitted value has no % and is not "reaching target".
- [ ] AC.3 — The dashboard read (R-RPT-018) and the pages return the same numbers for the same data.

### R-RPT-011 — Partial / Complete (src §5.5, US-08)

**Details**
- A KPI-year is *Complete* when every contributing unit has a submitted report, and *Partial* otherwise. Chips read *"Partial · X of N submitted"* and *"Complete · N of N"*.
- STAR KPIs [I4] follow the same rule, counting submitted descriptions.

**Acceptance criteria**
- [ ] AC.1 — KPI-003 (1 of 3) → Partial; KPI-002 with all units submitted → Complete; a Draft does not count as submitted.

### D. Screens [I1, extended by I2–I4]

### R-RPT-012 — Report KPIs home (src S1, US-01, US-08; D-11)

**Details**
- **Title** *"KPI Reporting <year>"*. **Subtitle** *"Annual report · deadline <deadline text> · everyone can see every department's contributions"*. When the deadline is empty: *"deadline not set"*.
- **Department selector** (top right):
  - lists *All departments and units* and every unit that contributes to at least one published KPI-year of the selected year;
  - the user's editable units are marked *"– my department"* and listed first;
  - it opens on the user's first editable unit in structure order; ODS editors and users with no editable unit open on *All departments and units*;
  - picking a unit the user cannot edit shows it read-only (D-11).
- **Tiles, one unit selected:**
  - *"Your department · X of N KPIs submitted"*, with the draft and not-started counts;
  - *"Left to report: N KPIs"*, with the deadline and how many are in draft;
  - *"Last update"*: date, KPI and who saved it.
- **Tiles, all departments:**
  - *"Departments fully reported X of N"*: units whose every KPI-year report is submitted, out of units with at least one KPI-year;
  - *"KPIs fully reported X of N"*: *Complete* KPI-years, out of published ones;
  - *"KPIs reaching their <year> target X of N with a target"*: % of target = 100, from submitted values only.
- **Filters:**
  - search over name, Id, indicator and dimension;
  - performance area;
  - dimension, limited to the selected area;
  - status: *Any*, *Not started*, *Draft*, *Submitted*. With one unit selected it filters that unit's status; with all departments, a KPI matches when any unit has the status;
  - *Clear filters*.
- **Table:**
  - Columns:
    - KPI (name, area · Id);
    - Dimension · indicator;
    - Departments: one status chip per contributing unit, the user's own outlined;
    - <year> target, or "Not set" in grey;
    - Value reported to date, with its method line, the *Partial / Complete* chip, and *Auto · STAR* [I4].
  - With one unit selected, only that unit's KPI-years are listed.
  - 20 rows, then *Show all*. A row opens the KPI page.
  - With no match: *"No KPIs match these filters."*
- **States:**
  - loading;
  - empty year: *"No KPIs are published for <year> yet."*;
  - error, with a retry;
  - reporting closed (banner, R-RPT-002);
  - after a submit, the confirmation banner and *Just updated* (R-RPT-007).

#### Scenario: A unit member opens the home
- GIVEN a BOF delegate and published KPI-003 and KPI-017 where BOF contributes only to KPI-003
- WHEN they open *Report KPIs*
- THEN the selector shows *"BOF – my department"*, the tiles count BOF's 1 KPI, and the table lists KPI-003 with BOF's chip outlined
- AND IT MUST list KPI-017 when they switch to *All departments and units*, read-only for BOF

**Acceptance criteria**
- [ ] AC.1 — The selector's default and marking per persona (unit member, member of two units, ODS editor, user with no units).
- [ ] AC.2 — The tiles per mode match the calculation service; the filters behave as described, including the status semantics per mode.
- [ ] AC.3 — The states render: loading, empty, error, closed, *Just updated*.

### R-RPT-013 — KPI page: header and cards (src S2 Header)

**Details**
- Breadcrumb *Report KPIs › <year> › KPI-xxx*; then *performance area › dimension › indicator*, and the KPI statement as the title.
- *How it is calculated* shows the KPI-year's calculation method, or *"Calculation not defined yet in KPI setup."* in orange.
- Chips: Id, unit of measure, *"N contributing units"*, and *"Calculated automatically from STAR"* [I4].
- *KPI owner* and *KPI custodian* by name, or *"Not assigned"* in orange.
- **Card "<year> organization target":** the target or *"Not set"*. The note reads *"Organization-wide commitment, not a department quota"*, or in *By unit* mode *"Sum of the targets of N units: Africa 4 · Americas 3 · …"*.
- **Card "Organization progress":**
  - the value;
  - *"of T · P% of target"* (for percentage units: *"average vs T% target"*);
  - a bar;
  - *"X of N departments submitted · Y in draft. Drafts are not counted."*;
- No information is carried by colour alone: every orange or grey state also has its text.

**Acceptance criteria**
- [ ] AC.1 — Each fallback text appears when its field is empty; the cards match the calculation service; *By unit* shows the unit breakdown.

### R-RPT-014 — KPI page: my department's report (src S2, US-02…US-04, US-06, US-09)

**Details**
- The section shows the selected unit's report: status chip; **value achieved** in the KPI's unit; **overall description**, with the hint *"What was achieved, why it differs from the expected value, and any corrective actions."*; *Shared contributions* [I2]; *Evidence* [I3]; **Save draft** and **Submit report**; *"Last saved <date> by <name>"*; errors above the buttons.
- In *By unit* mode: *"Your <year> target: T · reported V · P%"*, plus the organization target (src US-06).
- **States:**
  - **Submitted, unit member:** the locked summary, with **Reopen** and **Back to home** (R-RPT-008);
  - **ODS editor:** admin edit (R-RPT-008);
  - **Unit not contributing:** *"<unit> does not contribute to this KPI. You can view every department's report but cannot edit it."*;
  - **Reporting closed:** read-only, with the banner (R-RPT-002);
  - **Read-only unit** picked in the selector: read-only, with no buttons.

**Acceptance criteria**
- [ ] AC.1 — Each state renders for its persona; the unit-target line appears only in *By unit* mode.

### R-RPT-015 — KPI page: other departments (src S2)

**Details**
- One card per **other** contributing unit, showing:
  - status;
  - value, with *"of X (unit target) · P%"* in *By unit* mode;
  - *"Shared with …"* [I2];
  - description, or *"This department has not started its report."*;
  - evidence [I3];
  - report date and *Last updated by*.
- ODS editors get **Edit this report** on each card. It opens admin edit for that unit.

**Acceptance criteria**
- [ ] AC.1 — Cards for every other contributing unit, with each fallback text; *Edit this report* only for ODS editors.

### E. Integration with KPI setup and the dashboard [I1]

### R-RPT-016 — Contributing-unit removal blocked (modifies child 4 R-KPI-012; D-10)

**Details**
- In KPI setup, saving a KPI-year that removes a contributing unit whose report is *Draft* or *Submitted* → `409`: *"<unit> has a <status> report for this KPI in <year>. …"*. Nothing is saved. Units with no report (*Not started*) can still be removed.

**Acceptance criteria**
- [ ] AC.1 — Removal with a Draft or Submitted report → `409` naming the unit and status; removal with none → `200`.

### R-RPT-017 — Report-count provider (child 4 R-KPI-021, C-4)

**Details**
- The reporting module registers a provider into child 4's report-count registry. It returns per KPI-year: `reports` = reports in *Draft* or *Submitted*; `sharedContributions` = shared contribution entries [I2]. With it in place, child 4's delete (R-KPI-013), joint-reporting-off (R-KPI-012) and *Back to draft* (R-RPT-001) blocks see real counts.

**Acceptance criteria**
- [ ] AC.1 — Deleting a KPI-year with one Draft report → child 4's `409`; turning joint reporting off with one shared contribution → `409` [I2].

### R-RPT-018 — Dashboard read (src §5.7)

**Details**
- An injectable server service and an endpoint for any signed-in user return, per published KPI-year of a year:
  - value, % of target, method line and *Partial / Complete*, from submitted reports only;
  - per-unit values and statuses, with unit targets and unit progress in *By unit* mode;
  - the KPI setup fields the dashboard needs: indicator, dimension, area, objective, level, SMT flag, direction, unit, target, target mode;
  - STAR value and data time [I4].
- It is the same service the pages use (R-RPT-010). No dashboard UI is built (child 6).

**Acceptance criteria**
- [ ] AC.1 — For the same data, the read returns the numbers the KPI page shows; a year with no published KPI-years returns `[]`.

### R-RPT-019 — Navigation and access to the page (D-8, D-9)

**Details**
- A new top navbar item **Institutional Indicators**, after *Results Dashboard*, opening **Report KPIs**, visible to every signed-in user; it is not in the sidebar (mockup `1797349256-bef7` header; owner 2026-12-16). Child 6 adds *Dashboard* later.
- A badge at the top right of the page shows the user's editable units, or *Viewer* when there are none (src S1).

**Acceptance criteria**
- [ ] AC.1 — The navbar item and route are available to every signed-in user, and the item stays active on the KPI page; the sidebar has no *Institutional Indicators* group; KPI setup and the ODS Admin group are unchanged.

### F. Shared contributions [I2]

### R-RPT-020 — Shared contribution entries (src BR-10, BR-11, US-05)

**Details**
- The *Shared contributions* section appears only when the KPI-year has joint reporting = Yes (src BR-10). In 2026 those are KPI-017, 018, 031, 035, 039, 081 and 127 (C-10). Otherwise the section reads *"This KPI is reported by each department on its own: joint reporting between units is not enabled in its definition."*
- Each entry has:
  - **units involved** (at least one), picked with chips, search, or the *Browse* tree of the reporting year's org structure; the report's own unit cannot be picked;
  - **value shared** (unit-of-measure rules, R-RPT-006);
  - **description** (required).
- Entries are added with *Add a shared contribution* / *Add another shared contribution*, and deleted with *Remove*. They save with the report: as a draft, on submit, or in an admin edit.
- With at least one entry, the unit's value is **the sum of its entries' values**, read-only, *"Sum of your N shared contributions"* (src BR-11). A typed value sent with entries → `400`.
- Entries are locked with the report when it is submitted.

#### Scenario: Two shared entries
- GIVEN PISA's report on KPI-039 (joint reporting)
- WHEN PISA adds DMOS + DT with value 1, and ADG Research with value 1, then saves
- THEN PISA's value is 2, read-only, *"Sum of your 2 shared contributions"*
- BUT it must NOT allow PISA to be picked as a unit involved

**Acceptance criteria**
- [ ] AC.1 — The section shows only for joint-reporting KPI-years; entries need a unit, a value and a description; the own unit is refused (`400`).
- [ ] AC.2 — The value equals the sum and cannot be typed; removing all entries makes the value typeable again.

### R-RPT-021 — Shared with my unit (src S2, BR-13, US-05)

**Details**
- On a joint-reporting KPI, the section *"Shared with <unit> by other units"* lists entries from **other** units' reports that name this unit or one of its sub-units in the reporting year's structure, **in any status, Draft included** (owner, 2026-12-07), so a unit sees them as early as possible. Each shows: who shared it, **the status chip of that report** (always shown), value, description and date.
- The note reads *"They are already counted in their reports: add only what is missing, so nothing is counted twice."*
- These entries are **never** added to the receiving unit's value (src BR-13).
- The receiving unit does not need to be a contributing unit to see them (mockup case: Africa shared with SPEC on KPI-017).

**Acceptance criteria**
- [ ] AC.1 — ADG Research sees PISA's KPI-039 entry under *Shared with ADG Research*, and ADG Research's value is unchanged; an entry naming a sub-unit shows for its parent.
- [ ] AC.2 — An entry from a **Draft** report is listed with its *Draft* chip; after the other unit submits, the chip reads *Submitted*.

### R-RPT-022 — Joint result reported once: prevent, do not subtract (src BR-12, amended by Q-8)

- **As** a unit **I want** to see what other units already reported with mine **so that** I do not report the same result again.

**Details** (owner decision, 2026-12-07 — replaces the source's automatic subtraction)
- A joint result is reported **once**, by the unit that reports it first, as a shared contribution naming the other units. The other units see it under *Shared with <unit>* (R-RPT-021) and leave it out of their own value.
- The KPI value is the plain aggregation of submitted values (R-RPT-010). The system **never** subtracts or pairs entries.
- **Non-blocking warning:** when a unit saves or submits a shared contribution naming a unit X, and a report of X (any status) already has an entry naming this unit or one of its sub-units, the response carries a warning shown above the buttons: *"<X> already reported a shared contribution with <unit> (<value>). If it is the same result, do not add it again."* The save still succeeds.
- **Accepted consequence:** the credit stays with the unit that reported the result. In *By unit* mode, the other unit does not count it against its own unit target.
- *Source deviation:* src BR-12 asks to subtract the joint result once. The owner chose prevention because the system cannot tell whether two entries are the same result (design §5.6).

#### Scenario: Africa sees what SPEC reported with it
- GIVEN SPEC's report on KPI-127, in Draft, with an entry of 4 naming Africa
- WHEN an Africa member opens KPI-127
- THEN *Shared with Africa* lists SPEC's entry with value 4, its description and a *Draft* chip
- AND IT MUST NOT add 4 to Africa's value

#### Scenario: Warning on a reciprocal entry
- GIVEN that SPEC entry
- WHEN Africa saves an entry of 4 naming SPEC
- THEN the save succeeds (`200`) and the warning names SPEC and the value 4
- BUT the KPI value must NOT be reduced: with both submitted, the value is 4 + 4 = 8 (each value is the sum of its own entries, R-RPT-020; nothing is subtracted)

**Acceptance criteria**
- [ ] AC.1 — The warning appears exactly when a reciprocal entry exists (any status, sub-units included), and never blocks the save or submit.
- [ ] AC.2 — The calculation service has no pairing or deduction; a test with reciprocal entries asserts the plain sum.

### G. Evidence [I3]

### R-RPT-023 — Evidence links (src S2 Evidence, BR-03; files deferred 2026-12-15)

> **Scope change (2026-12-15, Héctor via Manuel):** file upload is **not developed for now** — evidence is a link only. The SharePoint file storage (Q-11, design §7.2) is **parked** (T-21). The files clause below is kept, struck, for when it is reopened.

**Details**
- A report holds evidence items, which are **links**, added through *Add link*: an `http(s)` URL and an optional label.
- ~~**files**, through *Upload file*, stored in a SharePoint library through Microsoft Graph, at most 10 MB each, types pdf, docx, xlsx, pptx, csv, png, jpg (Q-11, design §7.2)~~ — **deferred** (parked, T-21).
- Items can be added and removed while the report is editable. They lock with the report.
- Every signed-in user can open every link (D-9).
- The section shows the note *"Make sure each link can be opened by the ODS team and the stakeholders across the organization who will review this information."* (mockup, version `1797349256-bef7`).
- The report stores its links as **one list** (URL + optional label). Each save that sends `links` replaces the whole stored list; omitting `links` leaves it unchanged (official scope change, 2026-12-15).
- STAR KPIs have no evidence section (src S2).
- An invalid link shows its error in place, naming the problem and what to do.

**Acceptance criteria**
- [ ] AC.1 — Add and remove a link while editable; locked after submit; an invalid URL → `400` with the reason.
- [ ] ~~AC.2 — Any signed-in user can download a file; an unauthenticated request cannot.~~ — deferred with file upload.

### R-RPT-024 — Evidence completes the submit rule; opening condition (src BR-03; D-14)

**Details**
- From I3, *Submit report* also requires at least one link (R-RPT-007), except for STAR KPIs. *(Was "file or link"; links only from 2026-12-15, owner.)*
- The reporting switch (R-RPT-002) is not turned on in production before I3 is deployed there. This is an operational rule, recorded in the hand-over.

**Acceptance criteria**
- [ ] AC.1 — Submit without evidence → `400` listing *at least one link*; with one link → `200`.

### H. KPIs calculated from STAR [I4]

### R-RPT-025 — STAR source per KPI-year (modifies child 4; D-15)

**Details**
- KPI setup gains an optional **STAR source** per KPI-year, editable by ODS editors and chosen from a fixed list of supported calculations. A new calculation requires development.
- The list starts with the calculations ODS confirms under Q-13. The mockup proposes four; C-11 shows that three of them do not match the seeded KPIs with the same ids.
- Changing the STAR source of a KPI-year that has submitted reports is allowed, and is recorded in child 4's change log.

**Acceptance criteria**
- [ ] AC.1 — An ODS editor sets and clears the source; any other role → `403`; the change is logged.

### R-RPT-026 — STAR value and supporting results (src S2, §5.5, §5.7, US-07; D-15)

**Details**
- For a KPI-year with a STAR source:
  - the value is calculated **live** on read, from the reporting year's STAR results, by that source's rule;
  - the page shows *"data as of <time of read>"*;
  - the value is read-only for everyone, with the method line *"Achieved in STAR"*;
  - % of target follows R-RPT-010.
- **Supporting results in STAR** lists each counted result: code, title, project, status, created date, and a link to the result in STAR. It also shows counts by status, the formula, the counting rule and the data time.
- The home row shows *Auto · STAR*.

**Acceptance criteria**
- [ ] AC.1 — On a fixture of results, each confirmed source returns the expected value and list; a change in the results changes the value on the next read.

### R-RPT-027 — Submitting a STAR KPI (src BR-03, US-07)

**Details**
- On a STAR KPI, a unit's report has no value input and no evidence section. *Submit report* requires only the overall description.

**Acceptance criteria**
- [ ] AC.1 — Submit with a description → `200`; without → `400` listing *overall description* only.

---

## 6. Non-functional requirements

### NFR-RPT-001 — Performance
- **Category:** performance
- **Target:**
  - the home with the 2026 data (72 published KPI-years, 94 contributing-unit rows, every report submitted) loads its data in **≤ 2 s** p95 on Dev, 3 runs;
  - the KPI page loads in ≤ 1 s;
  - a STAR KPI loads in ≤ 2 s [I4].
- **How verified:** timed requests on Dev after seeding test reports, with the spread reported (a spread over 30% is inconclusive).

### NFR-RPT-002 — Security
- **Category:** security
- **Target:** every write is authorized on the server (R-RPT-004, R-RPT-002, R-RPT-003). Evidence downloads require authentication. No token or file content is logged.
- **How verified:** an API test per role and state; a code review of the guards.

### NFR-RPT-003 — Integrity
- **Category:** reliability
- **Target:** one report per KPI-year and unit (unique key); report, entries and evidence metadata saved all or nothing; history append-only; version conflict → `409`.
- **How verified:** integration tests against the scratch test database, including two concurrent first saves.

### NFR-RPT-004 — Accessibility and layout (src §4)
- **Category:** a11y
- **Target:**
  - WCAG 2.1 AA contrast;
  - every control reachable by keyboard, with visible focus;
  - labels tied to inputs, and errors linked to their field;
  - no information carried by colour alone;
  - responsive down to 1024 px wide, with tables scrolling inside their own container.
- **How verified:** Playwright with an automated a11y scan on S1 and S2, plus a rendered check at two widths (1024 px and 1440 px). Keyboard pass and contrast over the progress bars: human check at the HITL pause.

### NFR-RPT-005 — Wording and status chips (src §4)
- **Category:** dx / ux
- **Target:**
  - sentence case throughout;
  - the source's terms (KPI owner, KPI custodian, contributing units, shared contribution, value achieved, <year> target, organization target, unit target, ODS);
  - chip colours as in the source: Not started grey `#4a5564` on `#eef1f4`, Draft `#8a4a06` on `#fdf0e1`, Submitted `#1f6b3a` on `#e3f2e8`, Partial amber, Complete green — applied through STAR tokens, with no hex literals in components;
  - numbers with their unit and context.
- **How verified:** the owner's visual pass; the token rule through lint/review.

### NFR-RPT-006 — Tests
- **Category:** dx
- **Target:**
  - server unit, integration and e2e (Jest) for every rule and calculation;
  - client unit tests;
  - **Playwright end-to-end** for US-01 … US-09 using the source §5.9 scenarios (D-12);
  - coverage floors per package (server 60%; client 40/20/45/30).
- **How verified:** CI runs, and the Playwright suite proven able to fail before it is trusted (K-004).

## 7. Defect classes and their gates

| # | Defect class this spec can produce | Gate that catches it | Gap / substitute |
| --- | --- | --- | --- |
| DC-1 | Wrong number: a draft counted, the wrong aggregation, the % cap missing | Server unit tests on the calculation service with mixed Draft/Submitted fixtures, each with a named mutation that turns them red | — |
| DC-2 | A write allowed for the wrong person, year, status or switch state | Server e2e/integration per role and state (R-RPT-004 AC.1) | — |
| DC-3 | A SQL or aggregation error in generated queries (counts, sums, sub-unit lookups) | Integration tests against the scratch test database. A mocked query builder cannot represent SQL (KZ-017) | — |
| DC-4 | A layout that departs from the mockup; tables overflowing the page | Playwright rendered measurement at 1024 and 1440 px (bounding rects, container scroll), with fonts loaded | Visual fidelity to the mockup: owner HITL, or a T6 review |
| DC-5 | An a11y failure | Playwright a11y scan | Keyboard pass and contrast over bars or tinted chips: human check at HITL |
| DC-6 | A type or contract mismatch between client and server | `npm run build` / type-check in both packages, observed failing once (K-004) | — |
| DC-7 | A migration that does not apply or revert; seed status wrong (published instead of draft) | Migration run and revert on the scratch database; a count of Draft KPI-years after the migration | Applying on shared DBs: a human step (K-015 note in CLAUDE.md) |
| DC-8 | A config change not taking effect (cache) | An integration test that flips the switch between two requests (K-016) | — |
| DC-9 | A STAR formula that counts the wrong results [I4] | Integration test on a results fixture per source | Formula correctness against intent: ODS confirmation (Q-13) |
| DC-10 | An evidence link accepted with an invalid URL, or editable after submit [I3]. *(File-upload limits and storage: deferred with T-21, 2026-12-15.)* | API tests per URL rule and status | Owner HITL on Dev |
| DC-11 | Wrong or inconsistent wording | — no automated check | Owner visual pass at each increment's HITL (accepted) |

## 8. Data requirements (logical; physical design in `design.md`)

| Entity | Holds | Inc. |
| --- | --- | --- |
| KPI-year (child 4) | **+ status** (Draft / Published, default Draft); **+ STAR source** (nullable) | I1, I4 |
| `kpi.direction` metadata (child 4 R-KPI-004) | **+ system attribute `lower_is_better`** (`BOOLEAN`, required, default No), Yes for *Decrease* | I1 |
| `kpi.unit_of_measure` metadata (child 4 R-KPI-004) | **+ system attribute `aggregation`** (`CHOICE` SUM / AVERAGE / ALL_YES, required, default SUM) with the seeded values of R-RPT-010 | I1 |
| Report | KPI-year, org unit, status, value, overall description, version, last saved by/at, submitted by/at | I1 |
| Report history | Report, action, person, capacity, time, field changes (before/after) | I1 |
| Shared contribution | Report, value, description, position | I2 |
| Shared contribution unit | Shared contribution, org unit (permanent ID) | I2 |
| Evidence item | Report, kind (file / link), URL or stored-file reference, label, file name, size, type, added by/at | I3 |
| App config | The reporting switch key (Q-16) | I1 |

All migrations are append-only. No reports are seeded.

## 9. API surface delta (outline; paths fixed in `design.md`, unversioned per CLAUDE.md §4.1)

- **Read, any signed-in user:** home data for a year and an optional unit; KPI page data for a KPI-year; the dashboard read; evidence download [I3].
- **Write, guarded per R-RPT-004:** save draft, submit, reopen and admin save of a report, with its shared contributions [I2] and evidence [I3].
- **KPI setup (ODS editors):** publish, back to draft, set the STAR source [I4].
- Every endpoint is declared in Swagger (`@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, per-param docs).

## 10. Cross-system impact

| System | Impact |
| --- | --- |
| Org structure | Read: unit members per reporting year; sub-units for *Shared with* |
| KPI setup (child 4) | Publication, unit-removal block, report-count provider, STAR source |
| Control Lists | Two new system attributes, seeded by migration: `aggregation` on `kpi.unit_of_measure` (Q-17) and `lower_is_better` on `kpi.direction` (Q-18) |
| App config | One new key; *Configuration variables* lists it |
| STAR results [I4] | Read only: OICR, Policy Change, Capacity Sharing, Innovation Development, per Q-13 |
| File storage [I3] | **Deferred 2026-12-15** (Héctor via Manuel: links only for now). When reopened: SharePoint through Microsoft Graph, with STAR's own app registration (Q-11) |
| Socket.IO | None |

## 11. Open questions

| # | Question | Owner | Resolve by | Blocks |
| --- | --- | --- | --- | --- |
| Q-13 | Which seeded KPIs are STAR KPIs, and each confirmed formula (R-RPT-025). C-11: three mockup ids do not match | ODS via Manuel | Before I4 design | I4 |
| Q-16 | Reporting switch key name and default (R-RPT-002) | Phase 2 | Phase 2 gate | I1 |
*Answered at the Phase 2 gate (owner, 2026-12-07):* **Q-8** prevent instead of subtract; **Q-11** SharePoint through Graph, 10 MB, listed types; now R-RPT-021 AC.2 and R-RPT-022; **Q-16** `KPI.REPORTING_OPEN`, default off.

*Answered at the Phase 1 gate (owner, 2026-12-07):* **Q-17** agreed, now R-RPT-010 *Aggregation*; **Q-18** first answered "keep the source formula", then revised the same day to **target ÷ value for *Decrease***, now R-RPT-010 *% of target*; **Q-19** yes, now R-RPT-006.

## 12. Requirement ID index

| ID | Title | Inc. | Source |
| --- | --- | --- | --- |
| R-RPT-001 | KPI-year publication | I1 | D-6, D-7 |
| R-RPT-002 | Reporting switch | I1 | D-5, D-14 |
| R-RPT-003 | Reportable KPI-years and years | I1 | src BR-07, BR-09 |
| R-RPT-004 | Who can write and read | I1 | src §5.2, BR-07; D-9, D-11 |
| R-RPT-005 | Report lifecycle and drafts | I1 | src BR-01, BR-02, US-02 |
| R-RPT-006 | Value entry by unit of measure | I1 | Q-19 |
| R-RPT-007 | Submit | I1 (+I3) | src BR-03, US-03 |
| R-RPT-008 | Lock, reopen and admin edit | I1 | src BR-05, US-04, US-09 |
| R-RPT-009 | History | I1 | src BR-06 |
| R-RPT-010 | One calculation service | I1 (+I2, I4) | src §5.5, BR-04; Q-17, Q-18 |
| R-RPT-011 | Partial / Complete | I1 | src §5.5, US-08 |
| R-RPT-012 | Report KPIs home | I1 | src S1, US-01, US-08 |
| R-RPT-013 | KPI page: header and cards | I1 | src S2 |
| R-RPT-014 | KPI page: my department's report | I1 | src S2 |
| R-RPT-015 | KPI page: other departments | I1 | src S2 |
| R-RPT-016 | Contributing-unit removal blocked | I1 | D-10 |
| R-RPT-017 | Report-count provider | I1 (+I2) | child-4 R-KPI-021 |
| R-RPT-018 | Dashboard read | I1 | src §5.7 |
| R-RPT-019 | Navigation and access to the page | I1 | D-8, D-9 |
| R-RPT-020 | Shared contribution entries | I2 | src BR-10, BR-11, US-05 |
| R-RPT-021 | Shared with my unit | I2 | src BR-13, US-05 |
| R-RPT-022 | Joint result reported once (prevent, warn) | I2 | src BR-12 amended; Q-8 |
| R-RPT-023 | Evidence files and links | I3 | src S2, BR-03 |
| R-RPT-024 | Evidence completes the submit rule | I3 | src BR-03; D-14 |
| R-RPT-025 | STAR source per KPI-year | I4 | D-15 |
| R-RPT-026 | STAR value and supporting results | I4 | src §5.5, §5.7, US-07 |
| R-RPT-027 | Submitting a STAR KPI | I4 | src BR-03, US-07 |
| NFR-RPT-001…006 | Performance, security, integrity, a11y and layout, wording, tests | all | src §4, §6 |

**Source coverage:** src US-01 → R-RPT-012 · US-02 → 005 · US-03 → 007 · US-04 → 008 · US-05 → 020, 021 · US-06 → 014 · US-07 → 026, 027 · US-08 → 011, 012 · US-09 → 008. US-10 and US-11 are child 4. src BR-01…BR-13 → R-RPT-005…022 as indexed. BR-14…BR-19 are children 3 and 4.

## 13. Sign-off

- [ ] Engineering lead — TBD
- [ ] Product owner — Manuel Almánzar
- [ ] Business owner — ODS
- [ ] Security review (org-structure permissions, file storage) — TBD
