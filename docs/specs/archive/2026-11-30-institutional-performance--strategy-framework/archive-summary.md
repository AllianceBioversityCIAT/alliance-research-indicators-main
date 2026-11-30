# Archive Summary — Strategy Framework (ODS Admin)

**Outcome:** delivered and validated. STAR now has an **ODS Admin** menu with **Framework** (Performance Area → Dimension → Indicator, with responsible people on Indicators) and **Institutional Objectives** (yearly, linked to Indicators), for a new ODS Admin role and System Admins. It ships seeded with the 2026–2030 strategy (4 / 13 / 31, 28 objectives, 36 links, 35 responsibles). Merged into `dev`; live on Dev data.

## 1. Document Control

| Field | Value |
| --- | --- |
| Original spec path | `docs/specs/institutional-performance/strategy-framework/` |
| Archive date | 2026-11-30 |
| Family | `institutional-performance` child 3 of 5 (`../family.md` row 3 → `done`) |
| Branch | `institutional-kpis` (merged into `origin/dev`) |
| Owner | Hector F. Tobón (requester) · scope decisions by the dev lead |

## 2. Final Status

| Gate | Result |
| --- | --- |
| Tasks | 23/23 done (T-17 with owner-accepted gaps) |
| Validation | **PASS with accepted WARNs** (`validation-report.md`; first pass 3 FAIL → all closed) |
| Tests | server 513 suites / 5,897 tests + 8 integration suites / 30 tests; client 413 suites / 9,445 tests |
| Live (Dev data) | P-17, P-31, migrations, seed counts, ODS-only user → 200 / Center admin → 403 |

## 3. Requirements Delivered

| Area | Requirements |
| --- | --- |
| Data model (one self-referencing table, levels as data) | R-STF-001…003, 005 |
| Responsibles (staff picker, no free text) | R-STF-004 |
| Delete rules with blockers | R-STF-006 |
| Framework page: tree + one table, side panel, export | R-STF-007, 008, 016 |
| Institutional Objectives + carry forward | R-STF-009, 010 |
| Seed from the Tracking Tool / MMF v2 | R-STF-011 |
| Consumer contract for child 4 (usage registry) | R-STF-012 |
| Role, access, navigation | R-STF-013, 014, 015 |
| NFRs | 002, 003, 005 PASS · 004 WARN · 001 not measured on Dev |

## 4. Files Changed Summary

- **Server:** `domain/entities/strategy-framework/**` (5 entities, repositories, controller, services, usage registry, utils, DTOs); migrations `1795000000000` (role 11) … `1795000000003` (seed); 8 integration suites + fixtures.
- **Client:** `pages/platform/pages/administration/ods-admin/**` (Framework tree/table, side panels, staff picker, find field, list band, ods partials); `odsAdminGuard`, sidebar group, routes; `strategy-framework.interface.ts`; shared `DataTable` opt-in `keyboardSelectable` / `showToolbar`; tokens `--ac-light-blue-75/95`.
- Detailed per-task record: `execution.md`.

## 5. Test Evidence Summary

No `test-report.md` (owner-accepted). Evidence = per-task Reviewer PASS in `execution.md` + validation gates (§2) + T-17 live checks.

## 6. Validation Summary

First pass: conditional FAIL — R-STF-008 and R-STF-016 text contradicted the shipped behaviour, and ods-admin styles had hex literals. Fixed on 2026-11-30: the docs were amended inline and the literals became tokens (Reviewer PASS, round 30). Viewport fit was re-measured at 1280×800 and 1280×650: PASS.

## 7. Accepted Warnings and Follow-Ups

| # | Item | Owner / where |
| --- | --- | --- |
| 1 | NFR-STF-001 not measured on Dev (local server → Dev DB: editor 353–521 ms > 300 ms) | re-time on Dev; open risk |
| 2 | Live write → 200 with role 11 not run (shared-DB rule; T-10 covers) | accepted |
| 3 | Requester review of the seeded content not recorded | Hector F. Tobón |
| 4 | `framework.component.scss` 4.28 kB > 4 kB warning budget | trim in a cleanup |
| 5 | Dead code: `outline-node.model.ts`, unused `tree-filter.util` functions, `summaryLine()`, shared `exportSheetsToXlsx` | cleanup |
| 6 | Product calls undecided: IOB Year change on save clears selection; delete tooltip shows way-out only; IOB confirm without name; dark-mode code pill ≈ 1.7:1; Responsibles column width / Table wrap; Linked indicators 47 px; export sheet name "Values" | owner |
| 7 | R-STF-003 "parent in another Dimension" lacks a service-level test | test follow-up |
| 8 | Swagger envelope / 409-400 bodies; consumer-read whitelist; blockers read outside the transaction; rejecting usage provider → 500 | **child 4 `institutional-indicators` spec** |
| 9 | Error paths without catch (exports, `reloadYears`, table refresh); duplicate POST on double Save; back/forward bypasses the guard | follow-up |
| 10 | Guides and TRD not yet describing the module | kaizen P6–P8 (pending, apply on `main`) |

## 8. Historical Notes

- Scope was narrowed by the dev lead on 2026-11-17 (rev 6 of the proposal). IO, SO and Enablers were deferred, and the **ODS Admin role** was introduced as a dev-lead decision (A-2); the Jira ticket PARI-258 does not mention it. On 2026-11-30 the owner re-confirmed the role after weighing it against Center Admin.
- Rev 4 (2026-11-24) replaced the inline outline editor and the drawer with a tree table and a side panel, matching Organizational Structure. T-23 and its follow-ups 1–9 aligned both pages with STAR: fields, buttons, list band, count chips and a one-sheet export.
- Budget re-based six times at owner tripwires; 30 review rounds used.

## 9. Diagrams

No `diagrams/` folder; no baseline diagram slot made stale by this spec.
