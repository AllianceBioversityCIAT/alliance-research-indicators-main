# Proposal — Institutional Performance / KPI reporting (Report KPIs)

> **Answer first:** a new **Report KPIs** page where each contributing unit reports its yearly value for every institutional KPI of the **reporting year**, as one spec delivered in **four increments**:
> 1. **Core:** KPIs are *published* in KPI setup before they can be reported; draft, submit and reopen per unit; the home; the KPI page; the calculations; an `app_config` switch that opens and closes reporting.
> 2. **Shared contributions:** units report joint results, and each joint result is counted once.
> 3. **Evidence:** files and links on each report.
> 4. **KPIs calculated from STAR:** the value comes from STAR results, and the unit only describes it.
>
> Every STAR user can read every report, and ODS Admins can edit any unit's report. **Reporting opens to units only when increments 1–3 are in production** (D-14). One server-side calculation service turns **submitted** reports into each KPI's value, % of target and *Partial / Complete* flag. The *Institutional Indicators* dashboard (child 6) will read that same service. This child plugs into the report-count seam that child 4 left open.

## 1. Document Control

| Field | Value |
| --- | --- |
| **Spec path** | `docs/specs/institutional-performance/kpi-reporting` |
| **Slug** | `kpi-reporting`, pre-registered as child 5 in `../family.md` §2 |
| **Type** | **Change** |
| **Deliverable** | software |
| **Approval Mode** | `gated`. The owner confirmed "phase by phase" on 2026-12-07 |
| **Status** | **approved 2026-12-07** (rev 3) by the owner (Manuel Almánzar, chat: "Aprobar y especificar") |
| **Parent Spec** | `docs/specs/institutional-performance` (`family.md`, child 5) |
| **Stack (detected)** | `not evaluated — stack-detection.md absent` |
| **Requirement source** | *Prompt for Claude Code: build the STAR "Report KPIs" module*, supplied in chat on 2026-12-07 by Manuel Almánzar (IBD, product owner). ODS is the business owner. Copy: [`source/Report-KPIs-Specification.md`](source/Report-KPIs-Specification.md), sha256 `aadf730c4d378873…`. **Narrowed by the decisions already taken in children 3 and 4** (§5.6). Where this proposal and the source differ, this proposal wins |
| **Source phases** | The source asks for four gated phases. They map to AKILI as follows: discovery is this proposal; design is `/akili-specify` plus the mockup check (§8); implementation is `/akili-execute`, one increment at a time; tests and handover are `/akili-test` and `/akili-validate` |
| **Source questions** | Requirement source: the owner's spec (above). Visual source: the mockup referenced inside that spec (§8) |
| **Date** | 2026-12-07 (rev 3, same day) |
| **Branch** | to be decided at `/akili-execute`. Child 4 is still open on `institutional-kpis` (T-18) |
| **JPD idea** | none known for this child (R-8) |
| **Depends on** | `institutional-performance/institutional-indicators` (child 4). It is **not `done`**: T-01…T-17 are delivered and T-18 is pending (docs, Dev checks, owner visual pass). Specifying can start now; execution waits for child 4 to close (R-1) |
| **Parallel-safe** | **no**. It registers into child 4's report-count seam, adds a rule to child 4's unit removal (§9 MODIFIED) and reads `KPI.REPORTING_YEAR` |
| **Shared rules** | F-1 … F-9 (`../family.md` §4). Two new exceptions are requested, both recorded in §12 and written into the family manifest only on approval: **F-1**, because reporting rights come from the org structure and not from roles; and **F-4**, because reports have the statuses Not started, Draft and Submitted, **and KPI-years in KPI setup gain the statuses Draft and Published** (D-6) |

### Revision history
| Rev | Date | Change |
| --- | --- | --- |
| 1 | 2026-12-07 | First draft. Scope: manual reporting and shared contributions; evidence and STAR KPIs out |
| 2 | 2026-12-07 | Owner decision: **specify every feature at once and build in increments**. Evidence and STAR KPIs come back into scope as increments 3 and 4. The dashboard UI becomes child 6. Q-1 (evidence versus BR-03) is withdrawn |
| 3 | 2026-12-07 | Owner answers to Q-2…Q-15 (D-5…D-15): a reporting switch in `app_config`; KPI-year **Draft / Published** in KPI setup; department selector rules; Playwright added; no submission without evidence, so reporting opens only after increment 3. Q-13 keeps its default |

## 2. Intent

Replace the yearly Excel round of KPI reporting with STAR. Each contributing unit reports its value, its explanation and its evidence against the KPI definitions and targets kept in *KPI setup*. Shared work is counted once. KPIs that STAR can already measure are calculated, not typed. At any moment, ODS sees which units have submitted and how each KPI stands against its target, counting submitted reports only.

## 3. Problem / Current Behavior

| # | Fact | Evidence |
| --- | --- | --- |
| 3.1 | STAR has no KPI report entity. Child 4 only defines KPIs per year: `institutional-kpi`, `-year`, `-year-person`, `-year-unit`, `-year-setting`, `-change-log`. | `server/…/institutional-kpis/entities/` listing (2026-12-07) |
| 3.2 | Child 4 exposes a **report-count seam**. A consumer registers a provider that returns `{ reports, sharedContributions }` per KPI-year id, and with no provider every count is 0. These counts block deleting a KPI in a year and turning joint reporting off. | `kpi-report-count.registry.ts:4-18,26-55` |
| 3.3 | Contributing units are stored per KPI-year by org-unit permanent ID, with an optional unit target (*Targets by unit*). | child-4 `proposal.md` §5.1 (`KpiYearUnit`). Entity `institutional-kpi-year-unit.entity.ts`: `UNVERIFIED — confirm at source before relying on it` (columns not re-read) |
| 3.4 | The reporting year is the `app_config` key `KPI.REPORTING_YEAR`, read without a cache. Years before it are read-only in KPI setup. | `app-config-key.enum.ts:10`; `changes/kpi-reporting-year/proposal.md` §4 |
| 3.5 | Each portfolio and year has a free-text **reporting deadline**. | `institutional-kpi-year-setting.entity.ts:14,31-33` |
| 3.6 | Each org-unit version stores its **director** (`director_carnet`) and its **delegates** (`OrgUnitDelegate.staff_carnet`). Delegates grant no permission yet. | `org-unit-version.entity.ts:8-9,46-48`; `org-unit-delegate.entity.ts:7-8,22-24`; archived `organizational-structure` R-ORG-010 |
| 3.7 | STAR users carry a `carnet`, which is how a signed-in user is matched to a director or delegate. | `sec-user.entity.ts:55-59` |
| 3.8 | The 2026 KPIs are seeded: 72 KPIs and 94 contributing-unit rows. The source spec says 67. | child-4 `execution.md` T-12 *Scratch DB* (72 / 94); source §5.4, §6 (67) |
| 3.9 | The source says STAR already has Playwright tests. No Playwright config or dependency was found in the client package. | `grep -rl playwright client/research-indicators` (json/ts, excluding `node_modules`): no hit, 2026-12-07. The rest of the repo is `UNVERIFIED` |
| 3.10 | STAR has **no general file storage**. Result evidence is stored as URLs (`evidence_url`, `is_private`). No HTTP endpoint accepts a file upload: `AiRoarMiningApp.create(file: Express.Multer.File)` only types its argument and has no caller with `FileInterceptor`. *(Corrected 2026-12-07 after the design review: the earlier text called it a multipart upload path.)* | `result-evidence.entity.ts` columns; grep `FileInterceptor\|multer\|putObject\|presign` over `server/…/src` and `client/…/src` → 0 matches (2026-12-07); `ai-roar-mining.app.ts:18`. `@nestjs/platform-express` and `@types/multer` are installed (`package.json:53,59`). The server depends on `@aws-sdk/client-dynamodb` only, with no S3 client (`package.json`) |
| 3.11 | The mockup defines **four STAR KPIs** with a formula, a counting rule and the list of results behind each one. They are listed under the mockup's ids, which may not match the seeded ids (fact 3.8): KPI-107 (published OICRs linked to an Innovation Development result ÷ published OICRs), KPI-119 (published OICRs, count), KPI-128 (submitted Policy Change results at Stage 2 ÷ published OICRs) and KPI-131 (projects with a submitted or approved Capacity Sharing result ÷ projects reporting in STAR). The mockup reads a static export ("data as of 16 Oct 2026"). | mockup `project/ii-data.json` → `kpis[].star` (read 2026-12-07). Mapping to the seeded KPIs is `UNVERIFIED — confirm at source before relying on it` |

## 4. Proposed Outcome

Reporting year = 2026 in every row.

| Given | When | Then | Inc. |
| --- | --- | --- | --- |
| An ODS Admin in KPI setup | KPI-003 has every required field and at least one contributing unit | **Publish** is enabled. Once published, KPI-003 appears in *Report KPIs*; while it is Draft, units do not see it | 1 |
| An ODS Admin | tries to set a published KPI-year with reports back to Draft | blocked, naming the reports (seam count) | 1 |
| The reporting switch is off (key name settled at `/akili-specify`) | a unit opens *Report KPIs* | everything is read-only for units: no Save draft, Submit or Reopen. ODS Admins can still edit, with history | 1 |
| The director or a delegate of BOF | they open *Report KPIs* | the selector lists every department that reports in 2026 and opens on **BOF – my department**. A person in several units can pick any of them to edit; every other department is read-only. The home shows "X of N KPIs submitted", "Left to report: N KPIs" with the deadline, and "Last update". The table lists BOF's KPIs, with BOF's chip outlined | 1 |
| BOF on KPI-003 with empty fields | **Save draft** | the status is *Draft*, and the value counts nowhere (BR-04) | 1 |
| BOF on KPI-003 with a value but no description or evidence | **Submit report** | refused with one message: "To submit, add an overall description, at least one file or link." (BR-03, complete from the first day reporting opens) | 1 + 3 |
| BOF submits KPI-003 | — | the report locks ("Submitted on … by …"), the home shows the confirmation banner and "Just updated", and KPI-003 reads *Partial · 1 of 3 submitted* | 1 |
| BOF reopens it | **Reopen** | the status is back to *Draft*, and the value leaves every total until it is submitted again | 1 |
| Africa on KPI-017 (unit targets 4/3/3/2) | reports 3 and submits | "Your 2026 target: 4 · reported 3 · 75%"; the organization target is 12 | 1 |
| A user of a unit that does not contribute to KPI-003 | opens KPI-003 | "<unit> does not contribute to this KPI. You can view every department's report but cannot edit it." | 1 |
| An ODS Admin on KPI-039 | picks PISA and edits its submitted report | the title reads "Department report · admin edit", the button reads **Save changes**, and the history stores the admin's name | 1 |
| PISA on KPI-039 (joint reporting) | adds 2 shared contributions (DMOS + DT; ADG Research), value 2 | PISA's value is 2, read-only, "Sum of your 2 shared contributions". ADG Research sees the entry under *Shared with ADG Research*, and it is not added to ADG Research's value (BR-13) | 2 |
| PISA on KPI-039 | uploads a PDF and adds a link | both are listed on PISA's report and on PISA's card for other units | 3 |
| ADG Research on a STAR KPI (KPI-119 in the mockup) | opens it | the value achieved is read-only "from STAR", with the formula, the counting rule, the data date and the list of results behind it. Submitting needs only the description (BR-03, US-07) | 4 |
| Anyone | calls a report write for a year other than `KPI.REPORTING_YEAR` | `409`. Earlier years are read-only, and later years are not open for reporting | 1 |
| An ODS Admin in KPI setup | tries to delete KPI-003 in 2026 after BOF saved a draft | blocked by child 4's existing message, because the seam now counts reports | 1 |

## 5. Scope

### 5.1 Increments (one spec, one `tasks.md`, built and shipped in this order)

| # | Increment | Content | Ships when | Why this order |
| --- | --- | --- | --- | --- |
| 1 | **Core reporting** | KPI-year **Draft / Published** in KPI setup (*Publish* once required fields are complete; unpublish blocked when reports exist; seeded KPIs start as Draft); reporting on/off switch in `app_config`; Playwright set up in the client; report per KPI-year × contributing unit; Save draft, Submit, Reopen; history; access; reporting-year lock; S1 home; S2 KPI page (header, target and progress cards, my report, admin edit, unit not contributing, other departments' cards); calculation service; seam provider; dashboard read API | its tasks pass review and the owner's check | Nothing can be reported without it |
| 2 | **Shared contributions** | Shared-contribution entries with several units; read-only value as their sum (BR-11); *Shared with <unit>* (BR-13); joint result counted once (BR-12) | after increment 1 | Used by 7 KPIs (source BR-10); builds on the report |
| 3 | **Evidence** | File upload and links per report; shown on the report and on other units' cards; the evidence part of BR-03 | after increment 2, **before the 2026 reporting window opens** (R-2) | Needed for submission; storage decided by Q-11 (SharePoint through Microsoft Graph, design §7.2) |
| 4 | **KPIs calculated from STAR** | STAR source per KPI-year; value calculated from STAR results; *Auto · STAR* chip; read-only value; *Supporting results in STAR* (results, counts by status, formula, rule, data date); submission needs only the description (US-07) | after increment 3 | Has the most open questions (Q-13). It blocks this increment only |

**Reporting stays closed to units until increment 3 ships** (D-14). The `app_config` switch stays off in production, so BR-03 is enforced complete (value, description, at least one file or link) from the first submission. Increments 1 and 2 are checked on Dev, and by the owner, with the switch on there. Increment 4 can ship while reporting is open, because STAR KPIs need only a description.

### 5.2 Screens

| Screen | Content | Inc. |
| --- | --- | --- |
| **S1 Home** | Title and deadline subtitle; reporting-year strip (the reporting year open, earlier years read-only, later years disabled); department selector; tiles for one unit and for all departments; confirmation banner and "Just updated"; filters (search, area, dimension limited to the area, status, clear); KPI table with a status chip per unit, 2026 target, value to date with its method line and *Partial / Complete*, and *Auto · STAR* (increment 4); 20 rows, then "Show all" | 1, 4 |
| **S2 KPI report** | Header (path, statement, *How it is calculated* or the orange "not defined yet", chips, KPI owner and custodian or "Not assigned"); *2026 organization target* and *Organization progress* cards; *Shared with <unit>* (2); *My department's report*: status, value achieved, overall description, shared contributions (2), evidence (3), Save draft / Submit report / Reopen, locked summary; admin edit with a unit selector; *unit not contributing*; *Contributions from other departments*; *Supporting results in STAR* (4) | 1–4 |

### 5.3 Rules and calculations

- **Rules:** BR-01 … BR-13. BR-09 is read through `KPI.REPORTING_YEAR` (§5.6), and units' writes are also gated by the reporting switch (D-5).
- **Which KPIs are reported:** only **Published** KPI-years of the reporting year (D-6). *Publish* is offered once every required field of KPI setup is filled (BR-15, which includes at least one contributing unit). A published KPI-year with reports cannot go back to Draft (D-7).
- **Department selector:** lists every department with at least one published KPI-year in the reporting year. A user edits only the departments where they are director or delegate, and can switch between them; every other department opens read-only (D-11).
- **Statuses:** `Not started → Draft (Save draft) → Submitted (Submit report)`. *Reopen* returns a submitted report to *Draft* (BR-02). A submitted report is read-only for the unit. An ODS Admin edits it directly, and the history records the edit (BR-05, BR-06). Only the reporting year accepts writes (BR-09). Units write only while the reporting switch is on; ODS Admins and System Admins can also edit when it is off (D-5).
- **Calculations** (source §5.5):
  - sum for count, number and USD, minus joint results counted twice;
  - simple average for percentage and score;
  - a single unit's value when there is one unit;
  - "Achieved in STAR" for STAR KPIs;
  - % of target capped at 100%; a KPI with no target shows "Not set" and is excluded from averages;
  - *Partial / Complete*, and unit progress.

  **All of them live in one tested server service**, which Report KPIs and the dashboard read. The client computes nothing.

### 5.4 Shared contributions (increment 2)

The section appears only when the KPI-year has joint reporting = Yes (BR-10). In 2026 the source lists KPI-017, 018, 031, 035, 039, 081 and 127; this list is `UNVERIFIED` against the seeded flags (KZ-002).

Each entry has:
- the units involved, picked with chips, search or the *Browse* tree of that year's org structure (the user's own unit cannot be picked);
- a value;
- a description.

With at least one entry, the unit's value is their sum and cannot be typed (BR-11). An entry that names another unit, or one of its sub-units, shows under that unit's *Shared with* block, for information only (BR-13). When two units each name the other on submitted reports, the joint result is counted once (BR-12). Q-8 settled the rule on 2026-12-07: nothing is subtracted; the joint result is prevented at entry by *Shared with* and a non-blocking warning (design §5.6).

### 5.5 KPIs calculated from STAR (increment 4)

| Element | Content |
| --- | --- |
| STAR source | Recorded per KPI-year: which result type and rule produce the value (the source §5.6 lists *STAR source (if any)* on `KpiVersion`). ODS sets it in KPI setup, from a fixed list of supported calculations (D-15) |
| Value | Calculated by STAR from the reported results of the year, read-only for every unit, "Achieved in STAR" |
| Evidence | The list of STAR results behind the value (code, title, project, status, created date, link), with counts by status, the formula, the counting rule and the date of the data. No upload |
| Submission | Needs only the overall description (BR-03, US-07) |
| Starting set | The mockup's four KPIs (fact 3.11), mapped to the seeded KPI ids and confirmed by ODS (Q-13) |

### 5.6 Reconciled with decisions already taken in children 3 and 4

| Source says | Already decided | This child does |
| --- | --- | --- |
| S3 KPI setup: draft years, year decisions (Continue / Modify / Discontinue), *Prepare next year*, *Delete draft*, Excel import | Child 4: no statuses or year decisions (F-4), *Carry forward* instead, **no Excel import** (Q-1, Q-2) | Nothing. S3 is delivered by child 4, and S4 by child 3 |
| BR-09: a year opens on 1 January of the next year | `KPI.REPORTING_YEAR`, set by an admin (`changes/kpi-reporting-year`) | Reads the key. Earlier years are read-only, and later years are shown disabled |
| BR-08: one deadline per year, set by ODS | Free text per portfolio and year, edited in KPI setup | Shows it. Opening and closing is the `app_config` switch, not the date (D-5) |
| Access comes from the "departments control list" (responsible + delegates) | Org structure: director + delegates per unit version (fact 3.6) | Uses the org structure of the reporting year |
| OrgUnit flag "manages institutional KPIs" | Rejected in child 4 (Q-9) | Not used |
| BR-15: required KPI fields | Child 4 saves incomplete KPIs and lists "Missing: …" (R-KPI-006) | Child 4 keeps saving incomplete KPIs, but gains **Draft / Published**: *Publish* needs every required field, and only published KPI-years are reported (D-6, D-7) |
| *KpiVersion* holds a *STAR source* | Child 4's KPI year has no STAR source field | Increment 4 adds it (D-15) |
| 67 KPIs | 72 seeded (fact 3.8) | Uses whatever KPI setup holds |
| Menu: *Institutional Indicators* with tabs Dashboard and Report KPIs | No dashboard yet; the *ODS Admin* group exists (F-3) | New top-level item *Institutional Indicators › Report KPIs*; child 6 adds the Dashboard tab (D-8) |
| "STAR already has Playwright tests" | Not found in the client (fact 3.9) | Playwright is added to the client in increment 1 (D-12) |

## 6. Non-Goals

- **The *Institutional Indicators* dashboard UI.** It becomes **child 6** of the family. This child only exposes its read API (§7).
- Any change to KPI setup, Framework or Institutional Objectives, except those in §9 MODIFIED.
- Excel import or export of reports.
- The source's open decisions OD-1 … OD-8 (source §7). Nothing is built for them, and they move to the family's *Deferred Work*. OD-2 keeps the source rule (the director and every delegate of a unit report). OD-3 is answered by D-5 (the reporting switch). OD-7 is the deadline text, which ODS edits in KPI setup.
- Notifications (OD-8), and Agresso as the org-structure source (source: "out of scope 2027").

## 7. Affected Users, Systems, And Specs

| Area | Impact |
| --- | --- |
| Users | Unit directors and delegates report for their units. ODS Admin and System Admin can edit any report. Every user with page access can read |
| Server | New reporting module: report, shared contribution, evidence and history entities, plus migrations. It also adds: a write service with the status machine and the access check; the calculation service; read endpoints (home, KPI page, dashboard read); a provider into `KpiReportCountRegistry`; file storage for evidence (Q-11); a STAR-results query per STAR source (4); Swagger |
| Client | New route and menu item (D-8); Publish action in KPI setup (D-6); Playwright setup (D-12); S1 and S2; the unit picker and *Browse* tree reused from child 4; evidence upload (3); STAR blocks (4) |
| Specs | `institutional-indicators`: seam consumer, the unit-removal rule (§9) and the STAR source field (4). `changes/kpi-reporting-year`: reads the key. Archived `organizational-structure`: director and delegates now grant reporting rights (R-ORG-010). `family.md`: F-1 and F-4 exceptions, child 6 and the deferred items |
| Shared DB | New tables through append-only migrations. No reports are seeded: the example reports in the mockup's `ii-data.json` are test data only |

## 8. Visual Reference

- **Source:** generated mockup (Claude Design), the one the owner's spec names. It is page **`Report KPIs`** of https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg: the same canvas as child 4, version `1796649384-3b47`, read 2026-12-07.
- **Not read:** the exported review version and the reviewers' comment sheet (source §2), because their links are private.
- **Screens covered:**
  - S1, *KPI Reporting 2026* (home);
  - S2, the KPI report. It includes *Shared with*, *My department's report* with evidence, the locked summary, admin edit, *Contributions from other departments* and *Supporting results in STAR*.
- **Test scenarios:** the *Use cases* page of the canvas lists the scenarios reused in §13.
- **Not used from the canvas:** the *KPI configuration* screen (replaced by child 4's KPI setup) and the framework screens.
- **Pending for `/akili-specify`:** capture screenshots of the S1 and S2 states into `mockup/`. The source asks for one artboard per key state (empty, draft, submitted, admin edit, unit not contributing, STAR KPI, joint reporting with shared contributions, unit targets, errors). The canvas already holds most of them as states driven by the user bar. See D-13.

## 9. Requirement Delta Preview

### ADDED
- Reports per contributing unit, KPI and reporting year. Each has the statuses Not started, Draft and Submitted, can be reopened, and keeps a full history (1).
- The Report KPIs home (S1) and the KPI report page (S2), including admin edit (1).
- One calculation service (value, % of target, *Partial / Complete*, unit progress) and a dashboard read endpoint (1).
- Access by org-structure membership (director or delegate of a contributing unit), enforced on the server (1).
- Shared contributions with *Shared with* visibility, and each joint result counted once (2).
- Evidence on each report, as files and links (3).
- KPIs calculated from STAR, with their supporting results (4).

### MODIFIED
- **KPI setup (child 4):** the report-count seam returns real counts. Deleting a KPI-year and turning joint reporting off are blocked when reports or shared contributions exist (1).
- **KPI setup (child 4):** removing a contributing unit that already has a draft or submitted report is blocked, so no report is orphaned (D-10) (1).
- **KPI setup (child 4):** KPI-years gain **Draft / Published**: a *Publish* action once required fields are complete, unpublish blocked when reports exist, and the seeded 2026 KPIs starting as Draft (D-6, D-7) (1).
- **App config:** a new key that opens and closes reporting for units (D-5) (1).
- **KPI setup (child 4):** a *STAR source* per KPI-year (D-15) (4).
- **Org structure:** delegates now grant a permission (reporting), which R-ORG-010 left for later (1).
- **`family.md`:** F-1 and F-4 exceptions (report statuses; KPI-year Draft / Published); F-3 menu placement (D-8).

### REMOVED
- none.

## 10. Approach Options

### Data and module

| Option | Pros | Cons |
| --- | --- | --- |
| **A. Separate reporting module:** one report row per KPI-year × org unit, with shared contributions and evidence as child rows and an append-only history. Calculations live in one server service | Setup and reporting stay apart, so KPI setup edits never touch reports. The dashboard reuses the service. The seam already exists for exactly this | One more module and its migrations |
| B. Report columns added to child 4's `KpiYearUnit` rows | Fewer tables | Mixes setup and reporting. Removing a unit in setup deletes its report, and the history and audit of the two get tangled |
| C. Calculations in the client | Fast to show | The dashboard would duplicate them, which the source forbids ("one tested service"). Drafts could leak into totals |

### Delivery

| Option | Pros | Cons |
| --- | --- | --- |
| **One spec, four increments** (owner, 2026-12-07) | The data model is designed whole, so no rework when evidence and STAR arrive. Each rule is written once. One proposal, requirements, design and validation | Specifying takes longer, and the child stays open until increment 4 |
| One child per feature | Each closes sooner | The rules are split across specs (BR-03 half in one, half in another), and the report entity is migrated three times |

## 11. Recommended Approach

**Option A, delivered as one spec in four increments.** It reuses what the family already built: the seam, the reporting-year key, the unit picker and the org-structure year view.

It keeps the source's central rule, *drafts never count*, in one server service that both pages read. It also designs the report with its evidence and STAR source from the start, so later increments add behavior rather than reshaping data.

Increment 4's open questions are written into the requirements, and they block only that increment.

## 12. Decisions, Risks And Open Questions

### Decisions (owner, 2026-12-07)
| # | Decision |
| --- | --- |
| D-1 | **Scope:** all of S1 and S2, meaning manual reporting, shared contributions, evidence and STAR KPIs. They are **specified at once and built in increments** (§5.1). *Rev 1 left evidence and STAR out; rev 2 brings them back* |
| D-2 | **Source:** the owner's *Report KPIs* spec, with the mockup it references |
| D-3 | **The dashboard UI is child 6** of the family, not part of this child |
| D-4 | **Approval mode:** gated, phase by phase |
| D-5 | **Reporting switch (was Q-4, OD-3):** a new `app_config` key, in the table STAR already uses for such parameters, turns reporting on or off. When it is off, units are read-only (no draft, submit or reopen); ODS Admins and System Admins can still edit, with history. Units can reopen whenever it is on |
| D-6 | **KPI-year Draft / Published (was Q-6):** KPIs in KPI setup get a status. A *Publish* button appears once every required field is filled. Only published KPI-years appear in *Report KPIs*. *Amends child 4 and family F-4* |
| D-7 | **Back to Draft:** allowed only when the KPI-year has no reports (seam count). The seeded 2026 KPIs start as Draft until ODS publishes them |
| D-8 | **Menu (was Q-2):** a new top-level item *Institutional Indicators › Report KPIs*, visible to every user with access. Child 6 adds the Dashboard tab |
| D-9 | **Reading (was Q-3):** every signed-in STAR user can read every report |
| D-10 | **Removing a contributing unit with a report (was Q-5):** blocked, with a message naming the unit and the report status |
| D-11 | **Department selector (was Q-9):** it lists every department enabled for reporting. A user can pick any department they belong to (director or delegate) and edit it; every other department is read-only |
| D-12 | **Tests (was Q-10):** **add Playwright** to the client for the end-to-end flows, besides the Jest suites used in children 3 and 4 |
| D-13 | **Design (was Q-7):** reuse the reviewed mockup v89 states as screenshots; new artboards only for states it lacks (errors, admin editing a submitted report, evidence) |
| D-14 | **Evidence before opening (was Q-15):** no submission without evidence. Reporting stays closed (switch off) until increment 3 is in production |
| D-15 | **STAR KPIs (was Q-12, Q-14):** ODS sets a *STAR source* per KPI-year in KPI setup, chosen from a fixed list of supported calculations (the mockup's four at first; a new calculation needs development). The value is **live**: calculated on read from the year's results, with "data as of <time of read>" |

### Open questions (answered at `/akili-specify`, before the design of the increment they block)
| # | Question | How it closes | Blocks |
| --- | --- | --- | --- |
| Q-8 | **BR-12, joint result counted once:** the exact matching rule (which entries pair up, and how much is subtracted) | Proposed at `/akili-specify` with worked examples from KPI-039, KPI-127 and KPI-017, confirmed by the owner before design (owner, 2026-12-07) | 2 |
| Q-11 | **Where evidence files are stored:** STAR has no general file storage (fact 3.10) | Decided at `/akili-specify` with the team: S3 through the server (pre-signed upload) or another store; size limit, file types, and download for every reader (owner, 2026-12-07) | 3 |
| Q-13 | **Which seeded KPIs are STAR KPIs, and are the mockup's formulas and rules final?** For example, KPI-107 notes "Innovation Use is not yet in the STAR export", and KPI-131 uses a proxy for bilateral projects | ODS confirms the mapping from mockup ids to seeded ids and each formula before increment 4 is designed (default kept) | 4 |
| Q-16 | **Name and default of the reporting switch** (D-5), and whether ODS edits made while it is off need any extra marker | Settled at `/akili-specify`, following the existing `app_config` keys (`KPI.REPORTING_YEAR`, `ARI_PRMS_SYNC`) | 1 |

*Q-1 of rev 1 is withdrawn by D-1. Q-2…Q-7, Q-9, Q-10, Q-12, Q-14 and Q-15 are answered by D-5…D-15.*

### Risks
| # | Risk | Mitigation |
| --- | --- | --- |
| R-1 | Child 4 is not `done` (T-18 pending) — **closed 2026-12-10: child 4 archived `done` on 2026-12-09** | Specify now. Start `/akili-execute` only after child 4 closes, or with the owner's explicit go |
| R-2 | **Timing.** 2026 reporting runs until "end of February 2027 (to be confirmed)", and reporting cannot open before increment 3 is in production (D-14). Every week increments 1–3 slip shortens the window | Increments 1–3 go first, with the storage decision (Q-11) settled at `/akili-specify`. Increment 4 can follow during the window. The owner decides the opening date with the switch |
| R-3 | KPI setup stays editable during reporting (child 4 Q-7), so units, targets or the unit of measure can change under existing reports | Q-5 covers units. Calculations always read the current KPI-year, and the history records what was reported |
| R-11 | **Playwright is new to the repo** (D-12): install, config, test users and data, and CI wiring | One task in increment 1 sets it up and proves it with one red-then-green flow (K-004) before the US flows are written |
| R-12 | **Publishing is new to KPI setup**, which is already delivered and seeded | Additive column with a default of Draft; seeded KPIs stay Draft until ODS publishes them; child 4's tests re-run as regression |
| R-4 | This is the first permission granted by org-structure membership, matched by `carnet` | A server-side check on every write; tests for director, delegate, non-member and admin. A user with no `carnet` is read-only |
| R-5 | BR-12 can double-subtract, or miss a pair, if the rule stays vague | Q-8: settle the rule with examples before design, in one tested function |
| R-6 | The source covers the whole module, including S3 and S4, which are already built differently | §5.6 records every difference. The source is kept verbatim in `source/`, and this proposal wins |
| R-7 | The private references (review HTML, comment sheet) were not read | Ask the owner for the comment sheet's decisions that touch S1 and S2 before `/akili-specify` |
| R-8 | No Jira or JPD ticket for this child | The BA creates or links one |
| R-9 | Increment 4 depends on STAR result data (OICR, Policy Change, Capacity Sharing, Innovation) whose statuses and links are owned by other modules | Read them through existing services, never duplicate their rules. Q-13 fixes each formula before design |
| R-10 | **A spec this large** may slow the approval of requirements and design | Requirements and design are organized by increment. Open questions block only their own increment |

**Active lessons applied:** KZ-002. Scope aggregates (the seven joint-reporting KPIs, the four STAR KPIs, 67 versus 72 KPIs) must be checked against the seeded data at `/akili-specify`, not taken from the source's counts or the mockup's ids. They have not been checked yet.

## 13. Success Criteria

- Source user stories **US-01 … US-09** pass, with Playwright end-to-end tests for the screen flows (D-12). US-10 and US-11 (KPI setup) are already child 4.
- The §5.9 scenarios pass as tests:
  - KPI-039 shared entries;
  - KPI-017 unit targets (3 of 4 = 75%);
  - the STAR KPIs (mapped per Q-13);
  - KPI-003 *Partial*, and KPI-002 *Complete*;
  - KPI-093 roles;
  - the units of measure: KPI-014 (USD), KPI-044 and KPI-086 (Yes/No), KPI-075 (rate);
  - KPI-001 without a target, and KPI-007 without units;
  - an admin editing PISA's submitted KPI-039.
- A draft never changes any value, tile, flag or dashboard read (BR-04), proven on the calculation service.
- The server refuses every write by a non-member, every write for a year other than the reporting year, and any edit of a submitted report by its own unit.
- Deleting a KPI-year with reports is blocked in KPI setup.
- The accessibility checks of source §4 pass on S1 and S2.
- Each increment is reviewed and checked by the owner in the running product before the next one starts.

## 14. Next Step

After approval, and with the open questions answered or their defaults accepted:

```text
/akili-specify institutional-performance/kpi-reporting
```
