# Requirements — PI Delegates / PI digest data aggregation

- **Module:** pi-digest (new server module)
- **Spec id:** 2026-11-pi-digest-aggregation
- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-aggregation/`
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 1)
- **Type:** Change · **Deliverable:** software · **Depth:** Standard
- **Approval Mode:** gated
- **Status:** draft
- **Owner:** David Casañas / ARI
- **Linked PRD section:** [`docs/prd.md`](../../../../prd.md) — notifications, PI Delegates
- **Linked tickets:** AC-1826 (epic AC-1825, idea PARI-261)
- **Extends:** `changes/my-pi-delegates*` (archived: `pi_delegate_history`, PI resolution)
- **Visual source:** [`../mockup/star-email-digest-draft-2026-10-16.png`](../mockup/star-email-digest-draft-2026-10-16.png) (drives which data exists, not layout)
- **Last updated:** 2026-11-25

---

## Executive Summary

A read-only server service that, given a **PI** and a **period**, returns one JSON payload with four blocks for all of the PI's active projects:
- **updates:** delegate changes, new projects, result events
- **statistics:** portfolio counts
- **pending:** result-level calls to action
- a **`no_activity`** flag

It runs for one PI or for all PIs in a batch with a fixed number of queries, needs no HTTP request user, and is exposed to SYSTEM_ADMIN through one JSON endpoint for verification. Children 2 (email) and 3 (schedule) consume it.

---

## 1. Context

Per-event delegate emails were rejected (PARI-261: PRMS fatigue). The epic replaces them with a periodic digest per PI. This child builds only the **data**. The payload is the **union** of what AC-1826/AC-1827 and the reporting team's email draft ask for, so the layout decision (OQ-7) cannot reopen it.

**Not changing:** existing PI Delegates endpoints, result workflow, PRMS sync, any table or schema, the STAR client.

**Current behavior (cited or marked):**
- Delegate assign/revoke events are stored in `pi_delegate_history` with `project_id`, `delegate_user_id`, `action`, `created_by` and `created_at`: `pi-delegates.repository.ts:873-890`, `pi-delegate-history-action.enum.ts:2-5`.
- PI of a project = `agresso_contracts.projectLeadId → alliance_user_staff.carnet → sec_users.email`: `pi-delegates.repository.ts:668-686`.
- PI assignment has **no history**. `projectLeadId` is a plain column: `agresso-contract.entity.ts:234-239`.
- My Projects lists only `agresso_contracts.is_active = TRUE`: `agresso-contract.repository.ts:402-407`.
- Result status changes are logged in `submission_history` (`result_id`, `from_status_id`, `to_status_id`, `created_at`): `green-checks/entities/submission-history.entity.ts:13-71`. That every transition writes a row: `UNVERIFIED — confirm at source before relying on it`.
- Results have live rows and version rows (`is_snapshot = 1`), keyed by `result_official_code` + `platform_code`: `pooled-funding-monitor.repository.ts:379-382`.
- PRMS status derivation: not synced → `Not sent`; synced → `Approved` / `Rejected` / `Pending Review` from `result_prms_sync_history`: `pfm-derivation.ts:207-219`.
- Reporting year = `app_config ARI_PRMS_SYNC`, read through `ReportingYearResolver`, which has **no cache** and reads the row on every call: `shared/utils/reporting-year.resolver.ts:16-26`, `1791488432640-seedPrmsSyncReportingYear.ts:20-31`.

---

## 2. Glossary

| Term | Meaning |
|---|---|
| PI | Person whose staff carnet equals `agresso_contracts.projectLeadId` on at least one active project |
| Active project | `agresso_contracts.is_active = TRUE` (same rule as My Projects) |
| Period | `[start, end)`: start inclusive, end exclusive, UTC |
| Event date | `COALESCE(custom_date, created_at)` of the history row, the same date Results Center shows (owner, 2026-11-25, judgment J-2) |
| TIP arrival date | `result_knowledge_products.created_at` of the result's **live** row: the moment STAR first stored the TIP result. TIP results arrive already in `COMPLETED_IN_TIP`, so this is also the `completed_in_tip` event date. `results.created_at` is **not** used for TIP: it holds the TIP-side creation date and is overwritten on every sync (owner, 2026-11-25, T-01 pivot, design P-17/P-21) |
| Live result | Result row with `is_snapshot = 0` and `is_active = 1` |
| Project of a result | The result's **primary** active contract (`result_contracts.is_primary = TRUE`) |
| Pending approval | Live result in status `SUBMITTED (2)`; the PI and the delegates can both approve it |
| Not synced to PRMS | Live result of a pool-funding/bilateral project, already approved in STAR or completed in TIP, whose PRMS status is `Not sent` or `Rejected` |
| Activity (of a project) | Any update or pending item for that project in the period |

---

## 3. Personas

| Persona | Use |
|---|---|
| STAR system (batch) | Calls the aggregation for all PIs, with no request user (child 3) |
| SYSTEM_ADMIN | Calls the verification endpoint for one PI and period |
| PI / delegates | Indirect: read the email built from the payload (child 2) |

---

## 4. Functional Requirements

### R-PDG-001 — Resolve the PI portfolio

The system SHALL, for a PI identified by carnet, resolve the PI's identity (name, email, `sec_user_id` when the PI has a STAR account) and the set of **active** projects where they are PI.

#### Scenario: PI with and without a STAR account
- GIVEN a carnet that leads 3 active projects and 1 inactive project
- WHEN the portfolio is resolved
- THEN 3 projects are returned, with code and title
- AND the PI's name and email come from the staff record
- AND `sec_user_id` is the STAR user id, or `null` when there is no STAR account
- BUT it must NOT include the inactive project anywhere in the payload

#### Scenario: Unknown or project-less carnet
- GIVEN a carnet that leads no active project
- WHEN the aggregation runs for it
- THEN no payload is produced (single-PI call: "not a PI"; batch: the PI is absent)

### R-PDG-002 — Delegate changes in the period

The system SHALL list delegate assignments and revocations recorded in the period on the PI's projects, each with project, delegate name and email, the actor's name, and timestamp.

#### Scenario: Assign and revoke
- GIVEN in the period delegate D was assigned to project A by actor X, and delegate E was revoked from project B
- WHEN the payload is built
- THEN `delegates_added` holds D on A with actor X, and `delegates_removed` holds E on B
- AND `statistics.delegate_changes_in_period` = 2
- AND IT MUST exclude events at or after `end` and before `start`

### R-PDG-003 — New projects in the period

The system SHALL list the PI's active projects whose contract record was **created** in the period.

#### Scenario
- GIVEN project N was created in the period and project O before it
- THEN `new_projects` holds N and not O
- BUT a change of PI on an existing contract is NOT detected (accepted limit, see R-1)

### R-PDG-004 — Result events in the period

The system SHALL list, per project, the result events that happened in the period: **approved**, **synced to PRMS**, **completed in TIP**, **OICR approved**. Each event carries the result code, title, indicator name and timestamp.

#### Scenario
- GIVEN result R on project A moved to `APPROVED` in the period, and result S was accepted by PRMS in the period
- THEN `result_events` holds `R approved` and `S synced_to_prms`, both under project A
- AND IT MUST count each result once per event type in the period, even if it has version rows
- BUT it must NOT include events of results whose primary contract is not one of the PI's projects

#### Scenario: TIP completion dated by arrival in STAR
- GIVEN TIP result T on project A whose live knowledge-product row was created in the period, and whose `results.created_at` (the TIP-side date) is two years earlier
- THEN `result_events` holds `T completed_in_tip` under project A, dated with the TIP arrival date
- BUT it must NOT list a TIP result whose TIP arrival date is outside the period, whatever its `results.created_at`

### R-PDG-005 — Portfolio statistics

The system SHALL compute:
- `projects_covered`: the number of active projects
- `projects_with_activity`
- `projects_without_results`: projects with **no new result created in the period**, as a list
- `new_results_in_period`: live results created in the period, dated by `results.created_at` for STAR and by the TIP arrival date for TIP
- `results_synced_to_prms_in_period`
- `delegate_changes_in_period`
- `delegates_per_project`: current active delegates per project
- `results_submitted_reporting_year`: live results whose `report_year_id` equals the reporting year and whose status is **not** Editing (1), Draft (4), Revised (5), Rejected (7) or Requested (9) (owner, 2026-11-25, judgment W-4)
- `reporting_year`

All counts count live results only.

#### Scenario: Counts ignore version rows
- GIVEN result R has a live row and two version rows
- THEN R counts once in every statistic

#### Scenario: Inactive projects in counts only
- GIVEN project C has no activity in the period
- THEN C counts in `projects_covered` and appears in `delegates_per_project`
- BUT it must NOT appear in `updates` or `pending`

### R-PDG-006 — Pending items

The system SHALL list, per result, on the PI's projects:
- `results_pending_approval`: live results in `SUBMITTED`.
- `bilateral_not_synced`: per the glossary, with `source` = `STAR` or `TIP`.
- `projects_without_delegate`: active projects with zero active delegates.

Pending items are the **state at the moment the payload is generated**, not events in the period, and `end` does not affect them. *Amended 2026-11-25 (owner, judgment W-2): the first draft said "state at `end`", which the data cannot reconstruct for a past `end`.*

#### Scenario
- GIVEN result P is `SUBMITTED` on project A, and project B has no active delegate
- THEN P is in `results_pending_approval` under A, and B is in `projects_without_delegate`
- AND IT MUST treat a project without a delegate as activity, so a PI whose only pending item is such a project is NOT `no_activity`
- AND IT MUST list P even if it was submitted before `start`

### R-PDG-007 — No-activity flag

The system SHALL set `no_activity = true` when `updates` and `pending` are both empty, and still return the full `statistics`.

#### Scenario
- GIVEN a PI with no events and no pending items in the period
- THEN `no_activity = true`, `updates` and `pending` are empty lists, and the statistics are complete

### R-PDG-008 — Batch for all PIs

The system SHALL produce the payloads of all PIs in one call, **without** an HTTP request user, with a query count that does not depend on the number of PIs.

#### Scenario
- GIVEN 1 PI and then 200 PIs in the data
- WHEN the batch runs outside any request
- THEN it returns one payload per PI with an active project
- AND the number of SQL queries issued is the same in both cases
- BUT it must NOT throw for lack of a current user

### R-PDG-009 — Default period helper

The system SHALL provide a default period of the last 7 (weekly) or 14 (biweekly) days ending at a given instant, for callers with no prior digest (child 3 replaces this with the delivery log).

#### Scenario
- GIVEN frequency weekly and now = 2026-11-25T10:00Z
- THEN the period is `[2026-11-18T10:00Z, 2026-11-25T10:00Z)`

### R-PDG-010 — Verification endpoint (SYSTEM_ADMIN)

The system SHALL expose `GET /api/pi-digest/preview` with query `carnet`, `start` and `end` (both optional; default weekly period), returning the payload in the `ServerResponseDto` envelope.

#### Scenarios
- GIVEN a SYSTEM_ADMIN and a PI carnet → `200`, `data` = payload, description "PI digest payload"
- GIVEN a non-admin user → `403`
- GIVEN `start` ≥ `end`, or an invalid date → `400`
- GIVEN a carnet that is not a PI → `404`
- AND IT MUST declare `@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, and `@ApiQuery` per parameter
- BUT it must NOT send email or write to any table

---

## 5. Non-Functional Requirements

### NFR-PDG-001 — Batch cost
- **Category:** performance
- **Target:** fixed query count regardless of PI count. Full batch on the Dev dataset measured and recorded in `execution.md` (3 runs, spread reported).
- **How verified:** unit test counting queries for 1 vs N PIs, plus a timed run on Dev.

### NFR-PDG-002 — Read-only
- **Category:** reliability
- **Target:** no INSERT/UPDATE/DELETE issued.
- **How verified:** code review, and a grep of the module SQL for write keywords.

### NFR-PDG-003 — Reporting year read per call
- **Category:** reliability
- **Target:** the reporting year is read through `ReportingYearResolver` once per aggregation call (no own cache), so a change to `ARI_PRMS_SYNC` applies to the next call. *Corrected 2026-11-25: the first draft assumed a TTL cache (K-016); the resolver has none (`reporting-year.resolver.ts:16`).*
- **How verified:** unit test: two calls with different resolver values return different `reporting_year`.

---

## 6. Data requirements

None. No new tables, columns, indexes or migrations. Reads: `agresso_contracts`, `alliance_user_staff`, `sec_users`, `pi_delegates`, `pi_delegate_history`, `results`, `result_contracts`, `result_knowledge_products`, `bilateral_project_mapping`, `submission_history`, `result_prms_sync_log`, `result_prms_sync_history`, `indicators`, `app_config`.

## 7. API surface delta

| Method + URL | Roles | DTO | Data |
|---|---|---|---|
| `GET /api/pi-digest/preview` (unversioned, root `CLAUDE.md` §4.1) | `SYSTEM_ADMIN` | `PiDigestPreviewQueryDto` (`carnet`, `start?`, `end?`) | `PiDigestPayload` |

## 8. Cross-system impact

None. No CLARISA, Agresso, TIP, broker, socket or client change.

---

## 9. Defect classes and their gates

| Defect class | Gate |
|---|---|
| Wrong SQL semantics (joins, `OR` precedence, version rows counted twice, period boundaries) | **Integration test against a real MySQL schema** (TEST scratch schema). A mocked query builder cannot represent it (KZ-001, KZ-017) |
| Wrong assembly of rows into payload (grouping, flags, exclusion of inactive projects) | Unit tests over the pure assembler with fixtures where the mutation changes the output |
| Query count grows with PIs | Unit test counting `dataSource.query` calls for 1 vs N PIs |
| Request-user dependency | Unit/integration call with no request context |
| Endpoint unreachable (module not registered) | e2e boot of the route (KZ-017: `my-pi-delegates` 404) |
| Role leak | e2e or controller test: admin `200` / non-admin `403` |
| Type contract broken | `npm run build` |
| Data correctness on real Dev data | **No automated check:** human check at the HITL pause, by comparing the endpoint output for one known PI against My PI Delegates and Results Center |

---

## 10. Assumptions, dependencies, risks

| ID | Item | Mitigation |
|---|---|---|
| R-1 | A PI reassignment on an existing contract is invisible (no history) | Accepted. Child 3 may add a snapshot table if the owner asks |
| R-2 | `submission_history` is written only by the STAR status workflow (`result-status-workflow.service.ts:288,426`); TIP sets `COMPLETED_IN_TIP` directly (`tip-integration.service.ts:318`) and PRMS acceptance lives in `result_prms_sync_log` | Design sources each event type from where it is actually written (design §5) |
| R-3 | Batch volume on Prod | Measured on Dev (NFR-PDG-001) before child 3 schedules it |
| A-1 | Agresso-based PI chain is the same for every project type (STAR, TIP, bilateral) | **Refuted** at T-01 (design P-18): 1148 of 3368 active contracts carry a `projectLeadId` with no staff row. Those projects reach no PI digest. Accepted as a source-data limit, see R-5 |
| R-4 | 6725 of 8577 live TIP results (Dev, 2026-11-25) have no primary contract: the TIP mapper skips agreements unknown to Agresso (`tip-projects.mapper.ts:74-87`). Those results belong to no STAR project and reach no PI digest | **Accepted as a known limit** (owner, 2026-11-25, T-01 pivot, design P-15) |
| R-5 | A project whose PI carnet has no `alliance_user_staff` row has no name or email, so it produces no payload | Accepted (design P-18). Fixing the staff source is outside this spec |
| R-6 | Three past TIP bulk loads (2026-02-11, 2026-08-09, 2026-08-20) put most TIP arrival dates on three days. A period that covers one of them reports the load as arrivals | Accepted (owner, 2026-11-25). All three dates are in the past; a future bulk reload would repeat the effect |

## 11. Open questions

| ID | Question | Owner | Status |
|---|---|---|---|
| OQ-7 | Email layout (draft's 5 sections vs story's 3) | Reporting team | Deferred to child 2 |
| ~~OQ-10~~ | `results_submitted_reporting_year` status set | Owner | **Answered 2026-11-25:** exclude Editing, Draft, Revised, Rejected, Requested (see R-PDG-005) |

## 12. Requirement ID Index

| ID | Title |
|---|---|
| R-PDG-001 | Resolve the PI portfolio |
| R-PDG-002 | Delegate changes in the period |
| R-PDG-003 | New projects in the period |
| R-PDG-004 | Result events in the period |
| R-PDG-005 | Portfolio statistics |
| R-PDG-006 | Pending items |
| R-PDG-007 | No-activity flag |
| R-PDG-008 | Batch for all PIs |
| R-PDG-009 | Default period helper |
| R-PDG-010 | Verification endpoint |
| NFR-PDG-001…003 | Batch cost · Read-only · Reporting year read per call |

## 13. Sign-off
- [ ] Engineering lead — David Casañas
- [ ] Product owner / reporting team — pending
