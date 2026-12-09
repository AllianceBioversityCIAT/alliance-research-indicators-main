# Prompt for Claude Code: build the STAR "Report KPIs" module

> Paste everything below into Claude Code, from the repository of STAR.

---

## 1. Your role and goal

You are the lead developer of the **Report KPIs** module in **STAR** (Alliance of Bioversity International and CIAT). Alliance departments, offices, units and regions use the module to report their yearly contribution to each institutional KPI. ODS (Organizational Development and Strategy) uses it to define those KPIs. Only **submitted** contributions reach the Institutional Performance dashboard.

Build the module in four phases, in this order. **Stop at the end of each phase and wait for my approval.**

1. **Discovery:** understand the repository and the references, then send me a short plan.
2. **Design:** make the screens in **Claude Design**, then wait for my approval.
3. **Implementation:** build what was approved, following the repository's conventions.
4. **Tests and handover:** test the module and hand it over.

Product owner: Manuel Almánzar (IBD). Business owner: ODS.

---

## 2. References (read all of them before planning)

| What | Where | Use it for |
|---|---|---|
| Interactive mockup (Claude Design canvas) | https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg (pages `Report KPIs` and `Institutional Indicators`) | The validated behaviour and layout. Read it with the Artifact tool (`action: read`). |
| Exported review version (one HTML) | https://marlotest.s3.us-east-1.amazonaws.com/claude_mockups/Institutional_monitoring_framework_Mockup.html | Clicking through every screen as reviewers saw it. |
| Reviewer comments and decisions | Google Sheet "Alliance institutional framework comments", tab *Comments*: https://docs.google.com/spreadsheets/d/1Z2hDEO6JE5QfH7d58O9uBAWi4Ybh3u1g8ZSh2Folo2g/edit | Why each rule exists. Columns *Status* and *IBD comments* hold the decisions. |
| Seed data inside the mockup | `project/kpi-framework.json` (areas, dimensions, indicators, 67 KPIs, objectives), `project/ii-data.json` (KPIs, example reports, org structure), `project/star-evidence.json` (STAR results behind STAR KPIs) | Test data and the data shape. |
| Source of the 2026 KPIs | `2026_Strategic-Objectives-Tracking-Tool.xlsx`, sheet "Institutional Objectives 2026" | Import from / export to Excel. Ask me for the file. |

The links are private. If you cannot open one, tell me which one, and I will share it or attach the files. **Never guess the content of a reference you could not read.**

---

## 3. Working rules

1. **Discovery first.** Inspect the STAR repository: stack, folder structure, auth and roles, existing UI components, design tokens, API style, database migrations and test setup (STAR already has Playwright tests).
   - Reuse all of these. Do not add a new framework or UI library without asking.
   - Send me a plan: affected areas, new entities and endpoints, screens, migrations, test plan and risks.
2. **Mockups in Claude Design, before any production UI code.**
   - Create or update the screens in Claude Design, starting from the existing canvas linked above.
   - Use one artboard per screen and per key state: empty, draft, submitted (locked), admin edit, unit not contributing, STAR KPI, joint-reporting KPI with shared contributions, KPI with unit targets, and errors.
   - Share the Claude Design link with me and wait for approval. Only approved screens are built.
3. **Use every relevant skill.** Before designing or writing UI text, load the design, frontend, accessibility, data-visualization and writing skills available in this environment. For example, frontend-design, artifact-design, dataviz, and any writing or style-guide skill. Apply them to both screens and text.
4. **Do not invent.** If a rule is not in this prompt or the references, ask me. The items in section 7 are **open decisions**: do not implement any of them without my answer. Leave them configurable or clearly marked.
5. **English** for all UI text, code, comments, commits and documents. I write to you in Spanish; answer in Spanish.
6. **Small, reviewable steps:** one feature per commit or PR. Each PR description says what changed and how it was tested.
7. **Never commit secrets** or real personal data beyond what the seed files already contain.

---

## 4. Design and writing standards for the screens

The module must feel like the rest of STAR and be understood without training.

### Look
- Use STAR's existing components and tokens. Main colour: STAR navy `#1c3d6b`. Font: Barlow, as in the mockup.
- Status chips always use the same colours and wording:
  - Not started: grey `#4a5564` on `#eef1f4`
  - Draft: orange `#8a4a06` on `#fdf0e1`
  - Submitted: green `#1f6b3a` on `#e3f2e8`
  - Partial: amber
  - Complete: green
- One primary action per screen area. Secondary actions are outlined buttons.
- Show what is missing in place (e.g. "Not assigned" or "Not set" in orange) instead of leaving a field empty.
- Accessibility: WCAG 2.1 AA contrast, every control reachable by keyboard, visible focus, labels tied to inputs, error messages linked to their field, and no information carried by colour alone.
- Responsive down to 1024 px wide. Tables scroll inside their own container, never the whole page.

### Text
- Plain, short, specific. Sentence case for every label, button and heading ("Save draft", not "SAVE DRAFT").
- Buttons say what they do: "Submit report", "Save changes", "Reopen", "Add a shared contribution".
- Every error says what to do: "To submit, add a numeric value, an overall description, at least one file or link."
- Use the same term for the same thing everywhere:
  - KPI owner
  - KPI custodian
  - contributing units
  - shared contribution
  - value achieved
  - 2026 target
  - organization target
  - unit target
  - ODS (never "ODU")
- Numbers come with their unit and context: "3 of 4 units submitted", "4 of 12 · 75% of target".
- Explain each calculation next to its value ("Average of submitted", "Sum of submitted", "Achieved in STAR").

---

## 5. Functional specification

### 5.1 Scope

**In scope (2026 cycle):**
- Annual reporting of each institutional KPI by every contributing unit.
- Shared contributions for joint-reporting KPIs.
- KPIs calculated from STAR.
- Reporting progress by department and by KPI.
- ODS Admin: KPI setup, strategy framework and institutional objectives.
- Preparing next year's KPIs as a draft cycle.

**Out of scope (2027):**
- Organizational structure loaded from Agresso. For 2026, use the Master Monitoring Framework structure, sheet "04. ORG structure", already in `ii-data.json`. Keep the source swappable.
- KPI owners editing their own KPIs, with approval.
- Year-after-year charts in the dashboard.
- Per-unit targets for every shared KPI.

The dashboard is a separate piece of work. Here, only expose what it needs (see 5.7).

### 5.2 Roles and permissions

Access comes from the **departments control list** (responsible + delegates per unit), not from the KPI module.

| Role | Who | Can do |
|---|---|---|
| Unit reporter | Responsible and delegates of a unit | Save draft, submit and reopen its own unit's reports, only for KPIs where the unit is a contributing unit. Read every report. |
| KPI owner | Named in KPI setup (accountable) | Shown in the KPI header. No extra rights in 2026. |
| KPI custodian | Named in KPI setup (reports progress) | Shown in the KPI header. No extra rights in 2026. |
| ODS Admin | ODS team | Everything: KPI setup, framework, objectives and deadline. Can see and edit any unit's report, including submitted ones. |
| Viewer | Any STAR user with module access | Read all KPIs and all contributions. |

### 5.3 Screens

All screens live under **Institutional Indicators**, with the tabs **Dashboard** and **Report KPIs**. ODS Admin is in the side menu: ODS Admin › Framework, KPI setup. A badge at the top right shows the user's unit.

#### S1 · KPI Reporting home
- Title "KPI Reporting 2026". Subtitle: "Annual report · deadline <deadline> · everyone can see every department's contributions".
- **Reporting year:** the open year (tag "Open") and the next year, disabled ("Opens Jan 1, 2027"). Closed years are read-only.
- **Department selector** (top right) filters the tiles and the table.
  - A unit reporter starts on "<unit> – my department". The selector also offers "All departments" and the other units.
  - ODS Admin starts on "All departments and units".
- **Tiles with one unit selected:**
  - "Your department · X of N KPIs submitted", with draft and not-started counts.
  - "Left to report: N KPIs", with the deadline and how many are in draft.
  - "Last update": date, KPI and who saved it.
- **Tiles with all departments:**
  - "Departments fully reported X of N".
  - "KPIs fully reported X of 67".
  - "KPIs reaching their 2026 target X of N with a target". This one uses submitted reports only.
- **After a submit:** a confirmation banner, and the row is marked "Just updated".
- **KPI table:**
  - Filters:
    - search (name, Id, indicator, dimension);
    - performance area;
    - dimension (limited to the selected area);
    - status: Any, Not started, Draft or Submitted. With one unit selected, it filters that unit's status; with all departments, a KPI matches if any unit has the status;
    - "Clear filters".
  - Columns:
    - KPI (name, area · Id);
    - Dimension · indicator;
    - Departments (one status chip per contributing unit, the user's own outlined);
    - 2026 target ("Not set" in grey);
    - Value reported to date. It shows the value, the method line, the chip "Partial · X of N submitted" or "Complete · N of N", and "Auto · STAR" for STAR KPIs.
  - The table shows 20 rows, then "Show all". A row opens S2.

#### S2 · KPI report (Report KPIs › 2026 › KPI-xxx)

**Header**
- Performance area › dimension › indicator, then the KPI statement as the title.
- A box "How it is calculated" holds the calculation from KPI setup. If it is empty, show "Calculation not defined yet in KPI setup." in orange.
- Chips: Id, unit (Number or Percentage) and the number of contributing units. STAR KPIs also get "Calculated automatically from STAR".
- KPI owner and KPI custodian. Show "Not assigned" in orange when empty.
- **Card "2026 organization target":**
  - the target, or "Not set";
  - the note "Organization-wide commitment, not a department quota", or, with unit targets, "Sum of the targets of N units: Africa 4 · Americas 3 · …".
- **Card "Organization progress":**
  - the value;
  - "of T · P% of target" (for percentages: "average vs T% target");
  - a bar;
  - "X of N departments submitted · Y in draft. Drafts are not counted.";
  - when a joint result was removed: "N reported by departments; 1 joint result (A and B) is counted once."

**Shared with <unit> by other units**
- Only for joint-reporting KPIs, when another unit named this unit, or one of its sub-units, in a shared contribution.
- Shows who shared it, status, value, description and date.
- Note: "They are already counted in their reports: add only what is missing, so nothing is counted twice."

**My department's report**
- Status chip.
- **Value achieved**, in the KPI unit:
  - With a unit target: "Your 2026 target: T · reported V · P%", plus the organization target.
  - With shared contributions: read-only, the sum of the shared values ("Sum of your N shared contributions").
  - STAR KPI: read-only value "from STAR".
- **Overall description:** what was achieved, why it differs from the expected value, and any corrective actions.
- **Shared contributions** (optional; only when joint reporting = Yes):
  - One entry per result produced with other units.
  - Each entry has: units involved (chips, search, and a "Browse" tree of the Alliance structure; the user's own unit cannot be picked), value shared, and a description.
  - "Add a shared contribution" / "Add another shared contribution", and "Remove".
  - Without joint reporting, show: "This KPI is reported by each department on its own: joint reporting between units is not enabled in its definition."
- **Evidence:** upload files and add links. Not used for STAR KPIs.
- Buttons: **Save draft** and **Submit report**, with "Last saved <date> by <name>". Errors appear above the buttons.
- **Submitted (unit reporter):** a locked summary: "Submitted on <date> by <name>. The entry is locked; reopen it to make changes." Buttons: **Reopen** and **Back to home**.
- **ODS Admin:**
  - The title becomes "Department report · admin edit".
  - A selector of the contributing units picks whose report to edit.
  - On a submitted report, show a note that changes are saved with the admin's name; the button reads **Save changes**.
- **Unit not contributing:** "<unit> does not contribute to this KPI. You can view every department's report but cannot edit it."

**Contributions from other departments**
- One card per other contributing unit, with:
  - status;
  - value (with "of X (unit target) · P%" when there is a unit target);
  - "Shared with …";
  - description ("This department has not started its report." when empty);
  - evidence;
  - report date and last updated by.
- ODS Admin gets "Edit this report" on each card.

**Supporting results in STAR** (STAR KPIs only)
- STAR result code, title, project, status, created date and link.
- Counts by status, the formula, the counting rule and the date of the data.

#### S3 · ODS Admin › KPI setup
- **KPI year bar:**
  - The open year ("Open · reporting") and draft years ("Draft · planning").
  - "Prepare <next year> KPIs" copies the active KPIs with an empty target.
  - "Delete draft <year>".
  - In a draft year, a summary: "Continue N · Modify N · Discontinue N · New N · N without decision".
  - The reporting deadline is edited here, per year.
- **KPI list:**
  - Tiles, "Import from Excel" and "Export to Excel" (tracking tool format).
  - Filters: search, area, indicator, level, unit, objective, SMT and data source.
  - Columns: KPI (Id, level, "Joint"), indicator, objective, units, target, SMT and data.
  - Missing required fields are listed on each KPI ("Missing: baseline, KPI custodian").
- **KPI editor sections** (* = required):
  - **Decision for <year>** (draft years only): Continue, Modify or Discontinue, showing the previous target. New KPIs are marked "New for <year>".
  - **Definition:**
    - Indicator*.
    - Institutional objective*. The indicator's objectives are listed first.
    - KPI statement*.
    - Calculation method.
  - **Measurement:** unit of measure*, baseline*, annual target*, frequency*, direction*, data source, evidence.
  - **How is the target set?**
    - Either one target for the Alliance, or targets by unit.
    - Targets by unit means one value per contributing unit; their sum is the organization target.
  - **Accountability:**
    - KPI owner* (staff picker, several allowed).
    - KPI custodian* (staff picker).
    - Show the owner text from the tracking tool as a hint.
  - **Classification:** KPI level* (Strategic, Tactical or Operational), to present to SMT*, joint reporting between units.
  - **Contributing units:** at least one, chosen with chips, search or the structure tree.

#### S4 · ODS Admin › Framework and Institutional Objectives
- **Framework tab:**
  - Tree or table of performance areas › dimensions › indicators, with search and "Export .xlsx".
  - The item editor has:
    - code*;
    - parent;
    - name*;
    - description;
    - derived performance area;
    - responsible (optional, "pending SMT decision");
    - linked objectives;
    - children.
- **Institutional Objectives tab:**
  - Year selector and "carry over from the previous year".
  - Table with code, statement and owner unit; sortable and paged.
  - The editor has:
    - code* (IOB- followed by a number);
    - year*;
    - statement*;
    - owner unit (units flagged "Manages institutional KPIs");
    - linked indicators.

### 5.4 Business rules

**Reporting**
- **BR-01:** One report per contributing unit, KPI and year. It starts as Not started.
- **BR-02:** Statuses are Not started → Draft (Save draft) → Submitted (Submit report). Reopen returns a submitted report to Draft. There are no other statuses.
- **BR-03:** Submit needs:
  - a numeric value (not for STAR KPIs);
  - an overall description;
  - at least one file or link (not for STAR KPIs).

  Otherwise, show one message listing everything that is missing.
- **BR-04:** Drafts never count, in any value, flag, tile or the dashboard.
- **BR-05:** A submitted report is read-only for the unit until it is reopened. ODS Admin can edit it directly.
- **BR-06:** Every save, submit, reopen and admin edit stores the date and the person, e.g. "David Abreu · DT" or "… · Admin". Keep a full change history in the database.
- **BR-07:** Only contributing units of a KPI can report it. Everyone can read every report.
- **BR-08:** There is one deadline per reporting year, set by ODS. For 2026 it is "end of February 2027 (to be confirmed)". Show it on the home and in "Left to report".
- **BR-09:** Each year is reported against that year's KPI versions. A year opens on 1 January of the following year. Closed years are read-only.

**Shared contributions**
- **BR-10:** The section exists only when the KPI has joint reporting = Yes. In 2026 that is KPI-017, 018, 031, 035, 039, 081 and 127.
- **BR-11:** With at least one shared contribution, the unit's value is the sum of the shared values. It cannot be typed by hand.
- **BR-12:** When two units each name the other as collaborator on submitted reports, the joint result is subtracted once from the KPI total. The KPI page explains it.
- **BR-13:** "Shared with my unit" is informational only. It is never added to the receiving unit's value.

**KPI setup**
- **BR-14:** A KPI Id is fixed and never reused. Modify creates a new version under the same Id.
- **BR-15:** Required fields:
  - objective, statement, unit, baseline, annual target, direction, frequency;
  - KPI owner, KPI custodian;
  - level, SMT flag;
  - at least one contributing unit;
  - in a draft year, the decision for the year.
- **BR-16:** Only Strategic KPIs can go to the SMT, with at most 2 per indicator. Warn when an indicator has none.
- **BR-17:** With targets by unit, the organization target is the sum of the unit targets.
- **BR-18:** A framework item that has children or KPIs cannot be deleted. Codes are unique; indicator codes are numbers and dots (1.2.3).
- **BR-19:** KPI setup is the single source of areas, dimensions, indicators and KPIs, for both Report KPIs and the dashboard.

### 5.5 Calculations

| KPI type | KPI value | Method line shown |
|---|---|---|
| Count, number or USD | Sum of submitted unit values, minus joint results counted twice (BR-12) | "Sum of submitted" (+ "(joint counted once)") |
| Percentage or score | Simple average of submitted unit values | "Average of submitted" |
| One contributing unit | That unit's submitted value | "Value submitted" |
| STAR KPI | Calculated by STAR from reported results | "Achieved in STAR" |

- **% of target** = value ÷ target × 100.
  - It is capped at 100% for every KPI, STAR KPIs included.
  - A KPI without a target shows "Not set" and is excluded from every average.
- **Partial / Complete:** a KPI is Partial while any contributing unit has not submitted, and Complete when all have.
- **Unit progress:** unit value ÷ unit target.
- Every calculation lives in one tested service or function, used by both Report KPIs and the dashboard.

### 5.6 Data model (minimum)

- **PerformanceArea / Dimension / Indicator:** code, name, description, parent, optional responsible.
- **InstitutionalObjective:** code, year, statement, owner unit, linked indicators.
- **KpiVersion**, one per KPI Id and year, with:
  - indicator, objective, statement, calculation;
  - unit, baseline, target, target mode, unit targets;
  - frequency, direction, data source, evidence;
  - owners, custodian;
  - level, SMT flag, joint reporting flag;
  - contributing units;
  - year decision;
  - STAR source (if any).
- **Report:** KPI Id, year, unit, status, value, description, files, links, saved at, saved by, plus a change history.
- **SharedContribution:** report, units involved, value shared, description.
- **ReportingYear:** year, state (open, closed or draft), deadline.
- **OrgUnit:** name, full name, type (Division, Department, Office, Unit or Region), parent, "manages institutional KPIs" flag. The source must be swappable from the Master Monitoring Framework to Agresso.

### 5.7 Integrations
- **STAR results:** source of the STAR KPIs (e.g. OICRs curated and reported; OICRs documenting a policy change), with the result list and formula.
- **Departments control list:** responsible and delegates per unit, used for access.
- **Staff directory:** the people pickers.
- **Excel import/export:** the format of the 2026 tracking tool.
- **Dashboard:** expose, per KPI and year:
  - the value and % of target, from submitted reports only;
  - the Partial / Complete flag;
  - the per-unit values;
  - the KPI setup fields the dashboard needs.

### 5.8 User stories and acceptance criteria

- **US-01 · See what my unit has to report.**
  - The home opens on my unit and shows X of N submitted, KPIs left and the deadline.
  - The table shows only my unit's KPIs, with my chip outlined.
- **US-02 · Save a draft.**
  - Save draft works with empty fields and sets Draft.
  - The draft is not counted anywhere.
- **US-03 · Submit.**
  - Submit is refused with the BR-03 message when something is missing.
  - On success the report is locked, a confirmation appears, and the value and flag are recalculated.
- **US-04 · Reopen.**
  - The status goes back to Draft, and the value leaves the totals until the report is submitted again.
- **US-05 · Shared contribution.**
  - I can add several entries with several units each.
  - My value is their sum.
  - The units I named see the entry under "Shared with …".
- **US-06 · Unit target.**
  - The form shows "Your 2026 target: T · reported V · P%" and the organization target as the sum.
- **US-07 · STAR KPI.**
  - The value and evidence come from STAR and are read-only.
  - Submit needs only the description.
  - The STAR results are listed with their links.
- **US-08 · Follow the Alliance (ODS).**
  - "All departments" shows departments fully reported, KPIs fully reported and KPIs reaching target.
  - Every KPI shows Partial or Complete.
- **US-09 · Admin edit.**
  - ODS picks the unit on the KPI page.
  - On a submitted report the button reads "Save changes", and the admin's name is stored.
- **US-10 · Define a KPI.**
  - Required fields are flagged until complete; the SMT rules apply.
  - The KPI appears for its contributing units and in the dashboard.
- **US-11 · Prepare next year.**
  - Copied KPIs need Continue, Modify or Discontinue and a new target; new KPIs can be added.
  - The open year keeps working unchanged.

### 5.9 Use cases to reproduce as test scenarios

These come from the mockup's "Use cases" page and its seed data.

- KPI-127 (SPEC): joint reporting.
- KPI-039 (PISA): 2 shared entries, DMOS + DT and ADG Research, value 2. ADG Research sees "Shared with ADG Research".
- KPI-017 (Africa): unit targets 4/3/3/2 = 12. Africa reported 3, which is 75%.
- KPI-119 and KPI-128: STAR KPIs.
- KPI-003: BOF submitted, POD in draft, DT not started, so the KPI is Partial.
- KPI-093 (PISA): different roles on the same result, so nothing is counted twice.
- KPI-002: fully reported.
- Units of measure: KPI-014 (USD), KPI-044 and KPI-086 (Yes/No), KPI-075 (rate).
- Incomplete KPIs: KPI-001 has no target; KPI-007 has no contributing units.
- Admin edits PISA's submitted report of KPI-039.

---

## 6. Definition of done

- The approved Claude Design screens and the built screens match. Note any agreed difference in the PR.
- Every business rule (BR-01 to BR-19) and every calculation has an automated test:
  - unit tests for the calculation service;
  - Playwright end-to-end tests for US-01 to US-11, using the 5.9 scenarios.
- Permissions are enforced on the server, not only hidden in the UI.
- The accessibility checks in section 4 pass.
- The seed or import loads the 67 KPIs of 2026 without errors.
- A short handover note covers:
  - how to run the module;
  - the migrations;
  - how to import the tracking tool;
  - what is still pending from section 7.

---

## 7. Open decisions: ask me, do not implement on your own

- **OD-1:** Shared KPIs, common or collaborative? Per-unit targets for all shared KPIs depend on this.
- **OD-2:** Should reporting be limited to the KPI custodian plus one alternate per unit, instead of the whole control list?
- **OD-3:** Who reopens after the deadline? Proposal: units reopen until the deadline; after that, only ODS.
- **OD-4:** Responsible per indicator. Keep the field optional until the SMT decides.
- **OD-5:** A KPI definition window (January–February), and locking strategic KPIs so only ODS edits them.
- **OD-6:** Spread cut-offs (100% / 70%) and the weights of the performance areas in the institutional figure. Keep both configurable; weights are equal for now.
- **OD-7:** Confirm the 2026 deadline: end of February 2027.
- **OD-8:** Notifications: deadline reminders, and a notice to the KPI owner when all units have submitted.

---

**Start now with phase 1 (discovery).** Read the references, inspect the repository, and send me the plan plus any questions. Do not write production code or create screens before I approve the plan.
