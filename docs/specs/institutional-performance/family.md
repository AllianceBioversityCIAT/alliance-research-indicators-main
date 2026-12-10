# Spec Family — Institutional Performance (STAR)

## 0. Document Control

- **Family path:** `docs/specs/institutional-performance/`
- **Parent spec / Feature:** Institutional Performance / Alliance Strategy 2026–2030 configuration, KPI planning and KPI reporting in STAR
- **Date created:** 2026-09-25
- **Last updated:** 2026-12-10 — child 5 `kpi-reporting` specified: design approved at the Phase 2 gate with adjustments (design §17; migrations renumbered to `17970…`), `tasks.md` approved (26 tasks, I4 blocked on Q-13). Previous: 2026-12-09 — F-4 gains a KPI-setup exception (reporting-year phase and past-year lock, no statuses) by [`changes/kpi-reporting-year`](../archive/2026-12-09-changes--kpi-reporting-year/requirements.md). Previous: 2026-12-07 — child 5 proposal **approved** (rev 3): F-1 and F-4 gain child-5 exceptions (reporting rights from the org structure; report statuses; KPI-year Draft / Published, which also amends child 4). Earlier the same day — owner (Manuel Almánzar, chat): child 5 `kpi-reporting` is proposed as **one spec delivered in four increments** (core reporting, shared contributions, evidence, KPIs calculated from STAR); the *Institutional Indicators* dashboard UI becomes **child 6**; the source spec's open decisions OD-1…OD-8 and its 2027 items move to §5 *Deferred Work*; child 4 marked `active`. The F-1 and F-4 exceptions requested by child 5 are added only when its proposal is approved. Previous: 2026-12-01 — child-4 exceptions to F-1 (KPI setup is ODS Admin and System Admin only), F-3 (portfolio selector plus year selector), F-6 (`KPI-###` is fixed) and F-8 (seed from the tracking tool) (requester, Slack). Previous: 2026-11-30 — child 4 `institutional-indicators` proposal approved; F-3 amended (ODS Admin › KPI setup). Previous: 2026-11-25 — `strategy-framework` rev 4: F-4's child-3 exception (inline name editing) withdrawn; F-4 now holds for every child. Previous: 2026-11-17 — dev lead: child 3 narrowed to the monitoring framework (PA → DIM → IND) and the Institutional Objectives, in a new *ODS Admin* menu for a new ODS Admin role (and System Admins); objectives have no owner; responsibles are people on Indicators. F-1 and F-3 carry a child-3 exception. Previous: 2026-10-13 — requester decisions: control lists are global, read by key, and move to *System admin* (Admin + Technical Support); Organizational Structure sits in *Center admin* outside Portfolio Management; F-2 and F-3 amended by [`changes/control-lists-global-scope`](../changes/control-lists-global-scope/proposal.md). Previous: 2026-10-08 — requester decision: Organizational Structure is global (not portfolio-scoped), versioned per year, and keeps every entry visible in earlier years; F-2/F-3 amended, child 2 row updated. Previous: 2026-09-26 — former child 1 split into three (Control Lists, Organizational Structure, Strategy Framework)
- **Spec-family status:** `open`
- **Owner / Squad:** Hector F. Tobón (requester, on behalf of PISA4 / Strategy Refresh)
- **Source ideas:** `STAR Module ideas/00_README_Institutional-Performance-Ideas.md` and `Idea-1/2/3_*.md` (OneDrive · Strategy Refresh · KPI Validation, 2026-09-25)
- **Linked PRD section:** [`docs/prd.md`](../../prd.md) — Center Admin tools (portfolio management)
- **Linked TRD section:** [`docs/trd/trd.md`](../../trd/trd.md) — backend/frontend architecture
- **JPD idea:** [PARI-258](https://cgiarmel.atlassian.net/browse/PARI-258) — *Institutional Performance - Systematization of the Alliance Strategy and Organizational Structure* (Q3 2026; covers children 1–3). Earlier overlapping ideas PARI-224, PARI-230, PARI-219 are left for the BA to reconcile
- **Shared mockup:** https://claude.ai/artifact/EPtLbFVhaEQb3Vgq7kuyRP (private) · local copy [`mockup/`](mockup/)

---

## 1. Context & Splitting Rationale

Idea 1 (reference data) was split into three children because each one is useful on its own and each depends on the one before it:

- **Control Lists** holds the vocabularies that the other two read, including the organizational levels. Since 2026-10-13 every list is global and read by its key (`changes/control-lists-global-scope`).
- **Organizational Structure** holds the versioned org units that own dimensions, objectives and, later, KPIs and mapped records. It is **one living tree, not tied to a portfolio** (2026-10-08); portfolio-scoped children refer to its units by permanent ID.
- **Strategy Framework** holds the monitoring hierarchy (Performance Areas → Dimensions → Indicators, each Indicator with responsible people) plus the annual Institutional Objectives linked to Indicators. Narrowed 2026-11-17: Impact Outcomes, Strategic Objectives and Enablers stay as they are; no org-unit owners.

Ideas 2 (KPI planning) and 3 (KPI reporting) follow. A mapping module (results and other records → indicators and org units) is expected after this family's reference data; it is not yet a row here.

---

## 2. Child Specs Manifest

| # | Spec Path | Title / Scope | Depends on | Parallel-safe | Status | Owner |
|---|---|---|---|---|---|---|
| 1 | `institutional-performance/control-lists` | Control lists: categories, lists and values, with in-use protection. Delivered portfolio-scoped; made global and read by key by `changes/control-lists-global-scope` (2026-10-13) | `none` | `no` (shared nav + table pattern introduced here) | `done` (archived: `archive/2026-10-08-institutional-performance--control-lists/`) | Hector F. Tobón |
| 2 | `institutional-performance/organizational-structure` | **Global** (no portfolio) living 4-level org structure (L1 Division › L2 Department › L3 Office › L4 Unit): permanent IDs, versions per year, year views that include later-deleted/inactivated entries, inactivate/successor, logical delete, append-only change log | `control-lists` | `no` | `done` (archived 2026-11-10 → `../archive/2026-11-10-institutional-performance--organizational-structure/`) | Hector F. Tobón |
| 3 | `institutional-performance/strategy-framework` | Monitoring framework (Area → Dimension → Indicator, one self-referencing table so levels can grow) with responsible people on Indicators; annual Institutional Objectives linked to Indicators. *ODS Admin › Framework* and *› Institutional Objectives* (narrowed 2026-11-17; IO/SO/EN deferred) | `organizational-structure` | `no` | `done` | Hector F. Tobón |
| 4 | `institutional-performance/institutional-indicators` | Idea 2 — KPI definition, planning cycles, published view, edit mode for directors and delegates | `strategy-framework` | `no` | `done` (archived 2026-12-09 → `../archive/2026-12-09-institutional-performance--institutional-indicators/`) | Hector F. Tobón |
| 5 | `institutional-performance/kpi-reporting` | Idea 3 — **Report KPIs**: yearly report per contributing unit (draft, submit, reopen, admin edit), shared contributions, evidence, KPIs calculated from STAR, one calculation service and the dashboard read API. One spec, built in four increments (proposal §5.1) | `institutional-indicators` | `no` | `pending` (specified 2026-12-10: requirements rev 3, design approved, `tasks.md` 26 tasks; ready for `/akili-execute`; T-25/T-26 blocked on Q-13) | Hector F. Tobón |
| 6 | `institutional-performance/institutional-indicators-dashboard` | *Institutional Indicators* dashboard: achievement by KPI, indicator, dimension and area from submitted reports of **Published** KPI-years only, read through child 5's calculation service (child 4's read K11 returns Draft KPI-years too; `kpi-reporting` design §11). Weights and spread cut-offs stay configurable (source OD-6) | `kpi-reporting` | `no` | `pending` (registered 2026-12-07; no folder yet) | Hector F. Tobón |

Children 1–5 have a folder with a `proposal.md` (child 4 approved 2026-11-30; child 5 approved 2026-12-07). Child 6 gets its folder when it is proposed.

### Status Vocabulary
- `pending`: Child spec is proposed, drafted, or awaiting prerequisite child completion.
- `active`: Child spec is currently approved and in active implementation (`/akili-execute`).
- `done`: Child spec implementation and testing (`/akili-test`) are complete and verified.
- `blocked`: Child spec is blocked by external dependencies or prerequisite child blockers.

---

## 3. Dependency Graph

```mermaid
graph TD
    C1["1. control-lists"] --> C2["2. organizational-structure"]
    C2 --> C3["3. strategy-framework"]
    C3 --> C4["4. institutional-indicators"]
    C4 --> C5["5. kpi-reporting"]
    C5 --> C6["6. institutional-indicators-dashboard"]
```

---

## 4. Shared Rules (bind every child)

Decided by the requester on 2026-09-25 and 2026-09-26. Children cite these IDs instead of restating them.

| ID | Rule |
| --- | --- |
| **F-1 Access** | Center Admin and System Admin can read and write everything. Client: `centerAdminGuard` (`canAccessCenterAdmin` already admits role 1 Admin and role 9 Center Admin — `client/…/shared/services/cache/roles.service.ts:9-10,34`). Server: `@Roles(...)` for the same roles; `SYSTEM_ADMIN` bypasses. No new roles **Exception (2026-10-13): Control Lists** is used by the System admin roles — Admin and Technical Support — and not by Center Admin (`changes/control-lists-global-scope` R-CLG-008) **Exception (2026-11-17): Strategy Framework** is used by a new **ODS Admin** role and by System Admin, not by Center Admin (`strategy-framework` R-STF-013, R-STF-014) **Exception (2026-12-01): KPI setup** (`institutional-indicators`) is used only by the ODS Admin role and by System Admin, in the same *ODS Admin* menu as child 3; not by Center Admin or Technical Support (requester, Slack 2026-12-01; proposal §5.6, P-1, P-2) **Exception (2026-12-07): Report KPIs** (`kpi-reporting`) — **write** rights come from the org structure, not from roles: the director or a delegate of a contributing unit edits that unit's reports; ODS Admin and System Admin edit any report; **every signed-in STAR user reads** every report (`kpi-reporting` proposal D-9, D-11) |
| **F-2 Portfolio scope** | Every strategy-framework element (and, later, KPI planning and reporting data) belongs to a portfolio; control lists and the organizational structure do not (see the two notes below). Only **Portfolio 2 (2026–2030)** is configured now; Portfolio 1 appears in the selector as "not configured". **Control lists are not portfolio-scoped (2026-10-13):** categories and lists are global and every list is read by its key; **each value can be restricted to one or more portfolios** (none = all), and a screen asks for the values that apply to its portfolio through the by-key read's portfolio filter (`changes/control-lists-global-scope` R-CLG-009). **Exception (2026-10-08): the Organizational Structure is global** — one living tree with no portfolio; portfolio-scoped elements reference its units by permanent ID (F-9) |
| **F-3 Navigation** | Menu placement (amended 2026-10-13): **Control Lists** under *System admin* (after Prompt Manager); **Organizational Structure** under *Center admin*, as its own item outside Portfolio Management; **Strategy Framework** nested under *Center admin › Portfolio Management*. A page that holds portfolio-scoped data has a portfolio selector, defaulting to the portfolio whose dates contain today. **Control Lists has none** (global, 2026-10-13; its *Show values for* filter is a table filter, not a page selector); **Organizational Structure** has a *Structure year* selector instead (2026-10-08). Existing Center admin items and the Portfolio Management page are **not changed** **Amended 2026-11-17:** Strategy Framework moves to a new sidebar group **ODS Admin** with two items, **Framework** and **Institutional Objectives**, between *Center admin* and *System admin*, shown to ODS Admin and System Admin (`strategy-framework` R-STF-015); it is no longer nested under Portfolio Management **Amended 2026-11-30:** the ODS Admin group gains a third item, **KPI setup** (`institutional-indicators`), shown to the same roles. KPI setup keeps child 3's **portfolio selector** and adds a **year selector** (requester, Slack 2026-12-01) |
| **F-4 CRUD** | Admins add, edit and delete; the only form actions are **Save**, **Cancel** and **Delete**. No lifecycle statuses, no per-element source, no workbook import **Exception (2026-12-07): Report KPIs** — reports have the statuses Not started → Draft → Submitted, with *Save draft*, *Submit report* and *Reopen*; and **KPI setup** KPI-years gain **Draft / Published**, with a *Publish* action once required fields are complete (unpublish blocked when reports exist). A per-KPI-year *STAR source* is allowed (`kpi-reporting` proposal D-6, D-7, D-15) *(Rev-4 note, 2026-11-24: the Strategy Framework child-3 exception of 2026-11-17 — inline name editing in an outline editor — is **withdrawn**. Names are read-only in the tree and edited only in the side panel with Save, Cancel and Delete; `strategy-framework` requirements rev 4 B-3, R-STF-007, R-STF-016.)* *(KPI-setup exception, 2026-12-03, [`changes/kpi-reporting-year`](../archive/2026-12-09-changes--kpi-reporting-year/requirements.md): one admin-set KPI reporting year (`app_config` `KPI.REPORTING_YEAR`) gives each year an informational phase (*Read-only* / *Reporting year* / *Planning*), and the server refuses writes to years before it (`409`). There are no statuses and no transitions; the form actions stay Save, Cancel and Delete, and a past year shows only *Close*.)* |
| **F-5 Delete protection** | Nothing with children or associated information can be deleted. The dialog names the blocker and offers the alternative (deactivate a value, close an org entry) |
| **F-6 Codes** | Codes are proposed automatically, editable, and unique within their scope **Exception (2026-12-01): KPI setup** — the `KPI-###` Id is generated by the server and is **fixed**: never edited and never reused, even after a delete (`institutional-indicators` R-ID) (requester, Slack 2026-12-01) |
| **F-7 Table standard** | Every **new** table: rows per page (10 / 25 / 50 / 100), resizable columns, click-to-sort headers with an indicator, **default sort by code or ID ascending** in natural numeric order, search, **Export .xlsx** of the filtered and sorted rows. Existing tables are out of scope (see §5) |
| **F-8 Data** | Seeded with example data for review by a colleague; each module also works when empty. Framework: `Alliance-Strategy-2026-2030_20260902.xlsx`. Master Monitoring Framework: organizational structure only **Exception (2026-11-17): Strategy Framework** seeds its structure, objectives and links from `2026_Strategic-Objectives-Tracking-Tool.xlsx`, descriptions from the strategy workbook, and Indicator responsible people from the Master Monitoring Framework v2, emails completed from the *Institutional Indicators* canvas `kpi-framework.json` (`strategy-framework` R-STF-011) **Exception (2026-12-01): KPI setup** also seeds the 2026 KPIs, once, from `2026_Strategic-Objectives-Tracking-Tool.xlsx` (sheet *Institutional Objectives 2026*), plus the unit targets of KPI-017 and KPI-018 (`institutional-indicators` proposal §5.5) (requester, Slack 2026-12-01) |
| **F-9 Stable links** | Any record linked to an org unit or a framework element links to its **permanent ID**, never to its name, code or parent |

---

## 5. Deferred Work (not a child; tracked here so it is not lost)

| Item | Why deferred |
| --- | --- |
| Apply F-7 to the 10 existing tables — `results-table`, `project-results-table`, `results-center-table`, `my-projects`, `select-linked-results-modal`, `authors-contact-persons-table`, `portfolio-management`, `bilateral-mapping`, `prompt-manager`, `variable-configuration` | Today 5 have a paginator, all sort on some columns, none have resizable columns, and export exists only in the results center and my-projects. Retrofitting touches live screens and their specs; do it as its own change (`/akili-propose changes/table-standard-retrofit`), ideally by first extracting the shared table pattern built in child 1 |
| Configure Portfolio 1 (2010–2025) from what STAR already holds | Results are already mapped to P1 levers (CLARISA levers are linked to a portfolio), IO/SO, SDGs and OICRs. Whether those become a P1 structure is a separate decision |
| Report KPIs open decisions OD-1 … OD-8 (source `kpi-reporting/source/Report-KPIs-Specification.md` §7): shared KPIs common vs collaborative and per-unit targets for every shared KPI (OD-1); reporting limited to the custodian plus one alternate per unit (OD-2); reopen after the deadline (OD-3); responsible per indicator (OD-4); KPI definition window and strategic-KPI lock (OD-5); spread cut-offs and area weights (OD-6, to child 6); 2026 deadline confirmation (OD-7, a value ODS edits in KPI setup); notifications (OD-8) | Owner rule: not implemented without an answer. `kpi-reporting` keeps the source rule for OD-2 and answers OD-3 with its D-5 reporting switch (proposal §12); each answered item becomes a `changes/…` spec or a new child row |
| Organizational structure loaded from Agresso; KPI owners editing their own KPIs with approval; year-after-year dashboard charts | Source spec "out of scope (2027)" |

---

## 6. Closed-Set Rule (Non-Negotiable)

> [!IMPORTANT]
> **Closed-Set Rule:** The child table in Section 2 is the **exhaustive child set** of this spec family.
> - No AKILI command or agent may create or execute a child spec folder without a prior registered row in this manifest.
> - Adding, removing, or re-ordering child specs requires a Human-In-The-Loop (HITL) approved manifest edit.
> - The spec family is considered `complete` only when all child specs in this manifest have achieved `done` status and have been verified.
