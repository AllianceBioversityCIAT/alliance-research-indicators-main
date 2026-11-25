# Proposal — PI digest data aggregation (AC-1826)

> **In one line:** a read-only server service that takes a PI and a period and returns one structured JSON payload covering all of that PI's projects. It runs as a batch over every PI with set-based queries, never one request per PI. Child 1 of 3 in the PI Activity Digest family.

---

## 1. Document Control

| Field | Value |
|---|---|
| Spec Path | `changes/pi-activity-digest/pi-digest-aggregation` |
| Parent Spec | [`changes/pi-activity-digest`](../family.md) (row 1) |
| Type | Change |
| Deliverable | software |
| Approval Mode | gated |
| Requirement source | Jira [AC-1826](https://cgiarmel.atlassian.net/browse/AC-1826) (epic AC-1825, idea PARI-261), read 2026-11-24 via Jira MCP. Source questions answered by the owner in chat: the source is Jira |
| Visual source | Email draft from the reporting team (2026-10-16), pasted by the owner 2026-11-24 and saved at [`../mockup/star-email-digest-draft-2026-10-16.png`](../mockup/star-email-digest-draft-2026-10-16.png). It drives the **data** this child must expose (§8) |
| Depends on | none |
| Parallel-safe | yes |
| Branch | `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications` |
| Date | 2026-11-24 |

---

## 2. Intent

Give the digest (AC-1827 renders it, AC-1828 sends it) one trustworthy source of "what happened in this PI's projects in this period, and what is still pending". The payload is computed once and reused by the email and by a future preview.

## 3. Problem / Current Behavior

- STAR sends no notification when a delegate is assigned or revoked. Per-event emails were rejected because of the fatigue seen in PRMS (PARI-261). No aggregation exists today: `UNVERIFIED — confirm at source before relying on it` (no `digest` symbol found in the CodeGraph index, 2026-11-24).
- Delegate changes are already recorded. `pi_delegate_history` stores `assign` / `revoke` with `project_id`, `delegate_user_id`, `created_by` and `created_at`: `pi-delegate-history-action.enum.ts:2-5`, `pi-delegates.repository.ts:873-890` (`recordHistory`).
- The PI of a project is resolved through `agresso_contracts.projectLeadId → alliance_user_staff.carnet → sec_users.email`: `pi-delegates.repository.ts:668-686` (`findManagedProjectIds`) and `:537-548` (`findProjectSummary`). A PI with no `sec_users` row has no `sec_user_id` but still has a staff email. `UNVERIFIED — confirm at source before relying on it`: how many PIs lack a STAR account.
- **No history exists for PI assignment.** `projectLeadId` is a plain column on `agresso_contracts` (`agresso-contract.entity.ts:234-239`), overwritten by the Agresso sync. A change of PI leaves no event.
- Result status transitions are logged in `submission_history` (`result_id`, `from_status_id`, `to_status_id`, plus `created_at` from `AuditableEntity`): `green-checks/entities/submission-history.entity.ts:13-71`. This is the source for result events in a period. That every transition (including TIP and PRMS ones) writes a row: `UNVERIFIED — confirm at source before relying on it`.
- Result statuses include `SUBMITTED = 2`, `APPROVED = 6` and `BILATERAL_PENDING_REVIEW = 23`: `result-status.enum.ts:7-26`. Which ones mean "pending approval" for a PI: `UNVERIFIED — confirm at source before relying on it`.
- Bilateral sync state lives in `results.is_synced_to_prms` / `prms_result_code` (`1779190000002-addIsSyncedToPrmsAndPrmsResultCodeToResults.ts:9-16`). The bilateral monitor (`pooled-funding-monitor`) derives its PRMS status as `Not sent / Pending Review / Approved / Rejected` (`pfm-prms-status.enum.ts:1-6`). That this monitor is the AC-1693 panel: `UNVERIFIED — confirm at source before relying on it`.
- The current reporting year is `app_config` `ARI_PRMS_SYNC` (`1791488432640-seedPrmsSyncReportingYear.ts:4-31`), read through `ReportingYearResolver` (`result-prms-sync-log.repository.ts:123,151`). *(Corrected at specify 2026-11-25: the resolver has no cache, `reporting-year.resolver.ts:16`.)* `report_year.is_active` also exists (`report-year.service.ts:23-27`). Which one "current reporting year" means: open question OQ-2.
- Existing `PiDelegatesService` methods assert the **request user** (`assertCanQueryUser`, `assertAdminScope`, `pi-delegates.service.ts:851,848`), so a cron caller with no request user cannot reuse them: `UNVERIFIED — confirm at source before relying on it` (behaviour of `CurrentUserUtil` with no request).
- Cron infrastructure exists (`@nestjs/schedule`, `CronModule`, `cron.module.ts:9-18`). The scheduled job itself belongs to child 3.

## 4. Proposed Outcome

`PiDigestAggregationService` in a new server module `pi-digest`, with two entry points:

1. `aggregateForPi(pi, period)` returns `PiDigestPayload` for one PI.
2. `aggregateAll(period)` returns `PiDigestPayload[]` for every PI with at least one active/reportable project. It uses a **fixed number of set-based queries**, not a loop of per-PI calls.

Payload shape, a draft that `/akili-specify` finalizes:

The payload is the **union** of what the Jira story and the email draft ask for (see §8). Child 2 picks what to render, so a copy change there does not reopen this child.

```jsonc
{
  "pi": { "carnet": "…", "sec_user_id": 123 | null, "name": "…", "email": "…" },
  "period": { "start": "ISO", "end": "ISO" },
  "no_activity": false,
  "updates": {
    "delegates_added":   [{ "project_code", "project_title", "delegate": { "name", "email" }, "actor": { "name" }, "at" }],
    "delegates_removed": [ /* same shape */ ],
    "new_projects":      [{ "project_code", "project_title" }],
    // draft: "Activity Since Last Digest" (result-level events in the period)
    "result_events": [{ "project_code", "result_code", "result_title", "indicator", "event": "approved | synced_to_prms | completed_in_tip | oicr_approved", "at" }]
  },
  "statistics": {
    "projects_covered": 8,                        // = active/reportable projects
    "projects_with_activity": 5,                  // draft
    "projects_without_results": [{ "project_code", "project_title" }],   // draft
    "new_results_in_period": 12,                  // draft
    "results_synced_to_prms_in_period": 4,        // draft
    "delegate_changes_in_period": 2,              // draft
    "delegates_per_project": [{ "project_code", "project_title", "delegates": 2 }],   // story
    "results_submitted_reporting_year": 18,       // story
    "reporting_year": 2026
  },
  "pending": {
    // per result, not only per-project counts: the draft lists each one with a link
    "results_pending_approval": [{ "project_code", "result_code", "result_title", "indicator" }],
    "bilateral_not_synced":     [{ "project_code", "result_code", "result_title", "indicator", "source": "STAR | TIP" }],
    "projects_without_delegate": [{ "project_code", "project_title" }]   // story
  }
}
```

Rules from the story:
- Projects with no activity in the period are left out of `updates` and `pending`, but still counted in `statistics`.
- A PI with no updates and no pending items gets `no_activity: true` and statistics only.
- The payload is plain JSON (no email markup), so the email (child 2), the delivery-log snapshot (child 3) and a future preview can all reuse it.

## 5. Scope

- New module `domain/entities/pi-digest/`: service, repository with raw SQL, payload DTO and types, unit specs.
- PI identity keyed by **carnet** (`projectLeadId`), carrying `sec_user_id` when the PI has a STAR account (see D-1).
- Period comes in as `{ start, end }`. A pure helper `defaultPeriod(frequency, now)` returns the last 7 or 14 days. Child 3 replaces the caller with the delivery-log resolver.
- A **SYSTEM_ADMIN-only** read endpoint that returns the payload for one PI and period, used as the verification seam on Dev (see D-3, needs approval).
- Module registered in `entities.module.ts` **and** `main.routes.ts` (KZ-017: the `my-pi-delegates` 404 came from missing only the first).

## 6. Non-Goals

- Email rendering, copy, links (child 2, AC-1827).
- Cron, STAR Parameters, recipients, non-Prod redirect, delivery log table (child 3, AC-1828).
- One-off announcements, per-PI frequency or mute, admin email preview (out of scope in AC-1828).
- Any client (STAR UI) change.
- Back-filling a PI-assignment history from the past.

## 7. Affected Users, Systems, And Specs

| Area | Impact |
|---|---|
| `domain/entities/pi-digest/` (new) | service, repository, DTOs, specs |
| `pi_delegate_history`, `pi_delegates`, `agresso_contracts`, `alliance_user_staff`, `sec_users`, `results`, `result_contracts`, `app_config` | **read-only** |
| `entities.module.ts`, `main.routes.ts` | register module and route (endpoint only if D-3 is approved) |
| Related specs | `changes/my-pi-delegates*` (archived; history table and PI resolution), `bilateral/prms-sync` (sync state), `pooled-funding-monitor` (bilateral status derivation) |
| Downstream | children 2 and 3 of this family consume the payload |

## 8. Visual Reference

- Source: email draft by the reporting team, 2026-10-16 (the same image is attached to PARI-261 and AC-1825 as `image-20261016-140904.png`)
- Location: [`docs/specs/changes/pi-activity-digest/mockup/star-email-digest-draft-2026-10-16.png`](../mockup/star-email-digest-draft-2026-10-16.png)
- Notes: this child has no UI. The draft matters here only for **which data must exist**. Rendering is child 2.

### Draft vs Jira story: where they disagree

The draft (2026-10-16) predates the stories (2026-11-20), and they do not ask for the same things:

| Item | Draft | Jira AC-1826/1827 | Proposal |
|---|---|---|---|
| Sections | Portfolio Overview · Action Required · Activity Since Last Digest · Projects with No Results Reported · Announcements | PI updates · Project statistics · Pending tasks | Payload carries both; child 2 decides the layout (OQ-7) |
| Result-level events (approved, synced to PRMS, submitted in TIP, OICR approved) | **Yes**, one line per result with "View Result" | Not mentioned | **Added** (`result_events`) from `submission_history` and the PRMS sync log |
| Pending items | **Per result** ("Innovation Use Awaiting Delegate Approval") | Count per project | **Per result**; counts derive from the list |
| Projects with no results reported | **Yes** (count and list) | No | **Added** |
| New results / results synced to PRMS in the period | **Yes** | No (story counts submitted in the reporting year) | **Both** |
| Delegate change with **who made it** ("…by Mario Rasso") | **Yes** | Added/removed only | **Added** `actor` (`pi_delegate_history.created_by`) |
| Delegates per project, projects without delegate, new projects | No | **Yes** | **Kept** |
| Announcements and support | Yes (dynamic) | Out of scope (AC-1828) | **Out**, unchanged |
| Cadence and subject | Biweekly, "STAR Portfolio Digest \| 1-15 November 2026" | Weekly or biweekly (configurable) | Child 3 |

## 9. Requirement Delta Preview

### ADDED Requirements
- Aggregate, for a PI and a period, the delegate assignments and revocations per project from `pi_delegate_history`.
- Aggregate projects newly assigned to the PI in the period (definition per D-2).
- Compute per PI: active/reportable project count, current active delegates per project, results submitted in the current reporting year.
- Compute pending items per project: results pending approval, bilateral results not synced to PRMS, projects with zero active delegates.
- Aggregate result-level events in the period per project (approved, synced to PRMS, submitted in TIP, OICR approved), each with result code, title and indicator (from the draft).
- List pending items **per result** (pending approval; bilateral or TIP not synced to PRMS), not only as counts.
- Compute portfolio counts from the draft: projects with activity, projects with no results reported (with list), new results in the period, results synced to PRMS in the period, delegate changes in the period.
- Include the actor (who assigned or revoked) on each delegate change.
- Exclude inactive projects from the detailed sections and keep them in the counts. Flag `no_activity`.
- Batch mode over all PIs with a bounded number of queries, no request user required.

### MODIFIED Requirements
- None. Existing endpoints and tables are unchanged.

### REMOVED Requirements
- None.

## 10. Approach Options

| Option | How | Pros | Cons |
|---|---|---|---|
| **A. Set-based batch repository** (recommended) | One SQL query per data category over **all** PIs at once (grouped by carnet and project), joined in memory into payloads. `aggregateForPi` is the same queries filtered to one carnet | Query count is fixed regardless of PI count, so it meets the batch NFR. No request user needed. One code path for one PI or all PIs | More SQL to review. Needs an e2e or integration check on real SQL, not only a mocked builder (KZ-001, KZ-017) |
| B. Per-PI loop reusing `PiDelegatesService` | For each PI, call the existing list/history methods | Reuses tested code | N+1 queries (hundreds of PIs × several queries). Those methods assert the request user, and a cron has none |
| C. Materialized nightly table | Precompute counters into a digest table | Cheap reads | New schema and migration with a staleness window, for a job that runs at most weekly. Over-engineered |

## 11. Recommended Approach

**Option A.** This is the smallest safe path: read-only, no schema change in this child, a query count that does not grow with the number of PIs, and no dependency on request context. Define each data category once in the repository, reusing the established predicates instead of inventing new ones:
- PI chain from `findManagedProjectIds`.
- `effectivePoolFundingContributorSql` for bilateral or pool-funding projects.
- Bilateral sync state as the pooled-funding monitor derives it.

### Proposed decisions (confirm at specify)

| ID | Decision | Why |
|---|---|---|
| D-1 | A PI is identified by **carnet** (`projectLeadId`), with `sec_user_id` nullable | A PI without a STAR account still owns projects and has a staff email, and child 3 can still mail them |
| D-2 | "New project" = a project whose **contract row was created in the period** (`agresso_contracts.created_at`) and whose PI is this person | No PI-assignment history exists. A **PI change** on an existing contract cannot be detected (see R-1) |
| D-3 | Add a SYSTEM_ADMIN-only endpoint that returns the payload for one PI and period | Gives a real, end-to-end verification on Dev (KZ-006). It is a JSON read, not the email preview that AC-1828 puts out of scope |
| D-4 | Period end is exclusive and timestamps are compared in UTC | Back-to-back digest periods (child 3) can then neither double-count nor drop an event at the boundary |

## 12. Risks, Dependencies, And Open Questions

| ID | Item | Owner |
|---|---|---|
| R-1 | **PI changes are invisible.** Without a history of `projectLeadId`, "new projects assigned to the PI" only catches new contracts. Catching a reassignment needs a snapshot or history table, which could be added later in child 3 | Product: accept the limit or add scope |
| R-2 | **Volume.** All PIs × all projects in one batch. Queries must use existing indexes (`results.is_synced_to_prms` is indexed). Measure on Dev before child 3 schedules it | Implementation |
| ~~R-3~~ | ~~Cached reporting year~~: refuted at specify 2026-11-25. `ReportingYearResolver` reads on every call (`reporting-year.resolver.ts:16`); K-016 does not apply | — |
| R-4 | **Mocked SQL proves nothing** about joins and `OR` precedence (KZ-001, KZ-017). This child needs at least one integration check against a real schema | Specify / Test |
| OQ-1 | Which result statuses count as **"pending approval"** for the PI? Candidate: `SUBMITTED (2)`; is `BILATERAL_PENDING_REVIEW (23)` included? | Reporting team / owner |
| OQ-2 | **"Current reporting year"**: `app_config ARI_PRMS_SYNC` or `report_year.is_active`? | Owner |
| OQ-3 | **"Active / reportable project"**: which `contract_status` values (and end-date rule)? Reuse the definition behind My Projects if one exists | Owner |
| OQ-4 | **"Bilateral not synced"**: confirm the pooled-funding monitor is the AC-1693 panel, and whether "not synced" = `Not sent` only or also `Rejected` | Owner |
| OQ-5 | Count results by **primary contract** only, or by any linked contract? | Owner |
| OQ-7 | **Which source wins for the email layout**: the draft's 5 sections or the story's 3? This child exposes the union either way, so it only blocks child 2 | Reporting team / owner |
| ~~OQ-8~~ | **Answered (owner, 2026-11-25):** "projects with no results reported" means no new result **in the digest period**. With a weekly digest, a project that added nothing that week is listed | — |
| ~~OQ-9~~ | **Answered (owner, 2026-11-25):** **both** the PI and the delegates can approve. "Pending approval" is one list per project, not split by approver | — |
| OQ-6 | Delegates are CC'd on the full digest, including projects they don't support (AC-1828). This child exposes the data; the privacy decision belongs to child 3 and is recorded there | Child 3 |

### Owner answers (2026-11-25): accepted proposals

| ID | Answer |
|---|---|
| OQ-1 | Pending approval = `SUBMITTED (2)`; both the PI and the delegates approve (OQ-9) |
| OQ-2 | Current reporting year = `app_config ARI_PRMS_SYNC` (no cache: corrected at specify) |
| OQ-3 | Active/reportable = the definition "My Projects" already uses; confirm at source during specify |
| OQ-4 | Not synced = `Not sent` + `Rejected`, as derived by the pooled-funding monitor |
| OQ-5 | Results counted by **primary** contract |
| D-3 | **Approved**: SYSTEM_ADMIN-only JSON read endpoint as the Dev verification seam |
| OQ-7 | Deferred to child 2; this child exposes the union |

## 13. Success Criteria

- For a seeded PI with known assigns, revokes, pending results and a project without a delegate, the payload matches the expected values **as read from the real SQL output**, not from a mocked call sequence.
- A PI with nothing in the period gets `no_activity: true` with correct statistics.
- A project without activity appears in `statistics` and not in `updates` or `pending`.
- `aggregateAll` issues a fixed number of queries whatever the number of PIs (asserted), and finishes on the Dev dataset in a measured time recorded in `execution.md`.
- Runs with no HTTP request user (proven by calling it outside a request context).
- Server gates green: `npm test -- --silent`, `npx eslint <changed paths>`, `npm run build`.

## 14. Next Step

```text
/akili-specify changes/pi-activity-digest/pi-digest-aggregation
```

Before specify, answer OQ-1…OQ-5 (or accept the candidates) and approve or decline D-3.
