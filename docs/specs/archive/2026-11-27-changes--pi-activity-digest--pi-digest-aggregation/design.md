# Design — PI Delegates / PI digest data aggregation

- **Module:** pi-digest (new) · **Spec id:** 2026-11-pi-digest-aggregation
- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-aggregation/`
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 1)
- **Type:** Change · **Deliverable:** software · **Depth:** Standard · **Approval Mode:** gated
- **Status:** draft · **Owner:** David Casañas / ARI · **Last updated:** 2026-11-25
- **Requirements:** [`requirements.md`](requirements.md) (R-PDG-001…010, NFR-PDG-001…003)

---

## Executive Summary

A new `pi-digest` module with four parts:
- **Repository:** a few set-based SQL queries, one per data category. Each covers **all** PIs, or one carnet.
- **Assembler:** a pure function that groups the rows into one `PiDigestPayload` per PI.
- **Service:** two entry points, one PI or all PIs.
- **Controller:** one SYSTEM_ADMIN JSON endpoint.

There are no writes, no schema changes and no request-user dependency. Each event type is read from **where it is really written**:
- **Status changes:** `submission_history` (STAR workflow).
- **TIP completion:** TIP results' own rows.
- **PRMS acceptance:** `result_prms_sync_log`.

---

## 1. Goals & non-goals

**Goals:** R-PDG-001…010, a fixed query count (NFR-PDG-001), read-only (NFR-PDG-002).
**Non-goals:** email, cron, parameters, delivery log (children 2–3), client, schema.

## 2. Architecture

```mermaid
graph LR
  C[PiDigestController<br/>GET /api/pi-digest/preview<br/>SYSTEM_ADMIN] --> S[PiDigestService]
  J[child 3: cron job] -.-> S
  S --> R[PiDigestRepository<br/>one query per category]
  S --> Y[ReportingYearResolver]
  S --> A[assemblePiDigests<br/>pure]
  R --> DB[(MySQL, read-only)]
```

The service passes a **scope** to the repository: `{ kind: 'all' }` or `{ kind: 'pi', carnet }`. Every query takes the same scope, so one PI and all PIs run the same SQL with one extra predicate (DD-2).

### 2.1 Composition

| Path (under `server/researchindicators/src/domain/entities/pi-digest/`) | Responsibility |
|---|---|
| `pi-digest.module.ts` | Module. Imports nothing: DataSource and `ReportingYearResolver` are global (`GlobalUtilsModule`, `global-utils.module.ts:11-31`), so no local provider (W-7) |
| `pi-digest.controller.ts` | `GET preview`, SYSTEM_ADMIN, Swagger |
| `pi-digest.service.ts` | `aggregateForPi(carnet, period)`, `aggregateAll(period)` |
| `repositories/pi-digest.repository.ts` | 7 read queries (§5), all scope-aware |
| `assembler/pi-digest.assembler.ts` | Pure: rows → `PiDigestPayload[]`; flags, exclusions, counts |
| `period/pi-digest-period.ts` | Pure: `defaultPeriod(frequency, now)`, period validation |
| `dto/pi-digest-preview.query.dto.ts` | `carnet`, `start?`, `end?` (ISO), class-validator |
| `dto/pi-digest-payload.dto.ts` | Swagger-annotated payload classes (contract for children 2–3) |
| `enum/pi-digest-event.enum.ts` | `approved · synced_to_prms · completed_in_tip · oicr_approved` |
| `*.spec.ts` siblings | unit tests |
| `server/researchindicators/test/pi-digest.integration-spec.ts` | real-MySQL SQL semantics (TEMPORARY tables, `PID_MYSQL_*`) |
| `server/researchindicators/test/pi-digest.e2e-spec.ts` | route boots, admin 200 / non-admin 403 |

Registration: `entities.module.ts` **and** `routes/main.routes.ts` (`path: 'pi-digest'`). Both are needed: the KZ-017 `my-pi-delegates` 404 came from missing the first.

### 2.2 Reuse

| Reused | From | Use |
|---|---|---|
| PI chain `projectLeadId → aus.carnet → su.email` | `pi-delegates.repository.ts:668-686` | Same join, copied into the portfolio query, not called (that method takes a user id, not a carnet) |
| `effectivePoolFundingContributorSql('ac')` | `shared/utils/pool-funding.util.ts:16` | Bilateral/pool-funding predicate for "not synced" |
| `prmsExternalReferenceSql(platformCol, codeCol)` | `prms-external-reference.ts:86-92` (SQL twin of `prmsRef`, :40-49; NULL platform = STAR) | Q5 join to the sync log (DD-6, W-6) |
| Monitor PRMS-status SQL (sync EXISTS across versions + latest correlated history verdict) | `pooled-funding-monitor.repository.ts:340-344,385-395` | Q7(b), copied verbatim in shape, not re-derived (W-3) |
| Epoch period comparison `UNIX_TIMESTAMP(col) >= ? AND < ?` | `pooled-funding-monitor.repository.ts:125-138,543,576-577` | Every period filter (W-1) |
| PRMS status rule (`Not sent` / history verdict) | `pfm-derivation.ts:207-219` | Same rule, applied in SQL |
| `ReportingYearResolver.resolve()` | `shared/utils/reporting-year.resolver.ts:26` | Reporting year, read once per call |
| `@Roles`, `RolesGuard`, `SecRolesEnum.SYSTEM_ADMIN` | `shared/guards/roles.guard.ts`, `shared/enum/sec_role.enum.ts:2` | Endpoint auth |
| `ResponseUtils.format` | `shared/utils/response.utils.ts` | Envelope |
| `formatPersonName` | used in `pi-delegates.service.ts:899` | Names in payload |
| Integration-test harness pattern | `test/pi-delegates-auth-sql.integration-spec.ts` | TEMPORARY tables, single connection, `PID_MYSQL_PASSWORD` required |

## 3. Data model

No change. Read set: `agresso_contracts`, `alliance_user_staff`, `sec_users`, `pi_delegates`, `pi_delegate_history`, `results`, `result_contracts`, `result_knowledge_products` (DD-12), `bilateral_project_mapping` (through `effectivePoolFundingContributorSql`), `indicators`, `submission_history`, `result_prms_sync_log`, `result_prms_sync_history`, `app_config`.

## 4. API surface

### GET /api/pi-digest/preview

| Item | Value |
|---|---|
| Roles | `SYSTEM_ADMIN` (`@Roles` + `RolesGuard`) |
| Query | `carnet` (required string), `start`, `end` (optional ISO date-time; both or neither) |
| Defaults | both absent → `defaultPeriod('weekly', now)` |
| 200 | `data: PiDigestPayload`, description `PI digest payload` |
| 400 | invalid date, only one of `start`/`end`, `start ≥ end` |
| 403 | non-admin (RolesGuard) |
| 404 | carnet leads no active project |
| Swagger | `@ApiTags('PI Digest')`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiQuery` × 3, response type `PiDigestPayloadDto` |
| Version | unversioned (`/api/pi-digest/preview`), as root `CLAUDE.md` §4.1 says |

`PiDigestPayload` is exactly the shape in `proposal.md` §4. The DTO file is its single definition.

## 5. Workflows & business rules (query plan)

Every query receives `scope`; every query except Q7 also receives `[start, end)` (Q7 is state at generation time). There are **7 queries per call**, independent of PI count (NFR-PDG-001), plus 1 resolver read.

**Rules common to all queries** (revised after judgment round 1):

| Rule | Content | From |
|---|---|---|
| C-1 Period | Compared as `UNIX_TIMESTAMP(<date expr>) >= ? AND UNIX_TIMESTAMP(<date expr>) < ?` with epoch-second parameters, never a bound JS `Date`. The pool has no timezone setting | W-1 |
| C-2 Live row | A result is its row with `is_snapshot = 0` AND `is_active = 1` (a NULL `is_snapshot` is excluded, as in the monitor, `pooled-funding-monitor.repository.ts:745`). Version rows are joined only to reach the live row, with a null-safe platform match `COALESCE(platform_code,'STAR')` | DD-3, A-4 |
| C-3 Primary contract | One primary active contract per result, picked deterministically (lowest `result_contract_id`) so two `is_primary` rows cannot fan out | A-13 |
| C-4 Distinct | Every count is `COUNT(DISTINCT result_id)` of live rows. Every event list is distinct per (live result, event type) | J-1, W-8 |
| C-5 Event date | History events use `COALESCE(sh.custom_date, sh.created_at)` (owner, J-2) | J-2 |
| C-6 Platforms | Results are restricted to `COALESCE(platform_code,'STAR') IN ('STAR','TIP')` | A-11 |

| # | Query | Source and rule | Feeds |
|---|---|---|---|
| Q1 | **Portfolio** | Active contracts (`ac.is_active = TRUE`). The PI staff row is resolved **inside the query** with a deterministic `LATERAL` subquery: one staff row per carnet, ordered by `created_at`, then `email`, then `sec_user_id`, `LIMIT 1` (staff has no numeric id, and carnet is its primary key: T-02 Lens A, execution.md); email compared `LOWER(TRIM())` as the monitor does, `pooled-funding-monitor.repository.ts:716-722`, so a duplicate carnet cannot multiply rows (W-5). Returns carnet, PI name and email, `sec_user_id`, project code and title, `ac.created_at`, active delegate count | R-PDG-001, 003, 005 (`projects_covered`, `delegates_per_project`), 006 (`projects_without_delegate`) |
| Q2 | **Delegate history** | `pi_delegate_history` with `created_at` in period (C-1) on Q1's projects, with delegate and actor names (`created_by → sec_users`) | R-PDG-002 |
| Q3 | **Status events** | `submission_history` rows with `sh.is_active = 1` **and `sh.result_id` = the live row's id** (C-2), `to_status_id IN (APPROVED 6, OICR_APPROVED 10)`, event date (C-5) in period, by primary contract (C-3). Rows that `SP_versioning` copies onto version rows are excluded by construction (J-1) | R-PDG-004 `approved`, `oicr_approved` |
| Q4 | **TIP completions** | Live TIP results with status `COMPLETED_IN_TIP (20)` whose **live** `result_knowledge_products.created_at` (the TIP arrival date, DD-12) is in period (C-1), by primary contract. Never `results.created_at`: for TIP it is the TIP-side date, overwritten on every sync (P-17 refuted). TIP results without a primary contract return nothing, by design (DD-13) | R-PDG-004 `completed_in_tip` |
| Q5 | **PRMS accepted** | `result_prms_sync_log` with `outcome = 'ACCEPTED'`, `is_active = 1`, `created_at` in period, joined to live results on `platform_code` + `external_reference = prmsExternalReferenceSql(...)` + `result_year = report_year_id`. Distinct per result (C-4) | R-PDG-004 `synced_to_prms`; R-PDG-005 `results_synced_to_prms_in_period` |
| Q6 | **Result counters** | Per project over live results by primary contract: `new_in_period` (STAR: live `results.created_at` in period; TIP: live `result_knowledge_products.created_at` in period, DD-12), `submitted_reporting_year` (`report_year_id` = reporting year AND status NOT IN Editing 1, Draft 4, Revised 5, Rejected 7, Requested 9; owner W-4). Both counted distinct | R-PDG-005 |
| Q7 | **Pending** | Live results by primary contract with (a) status `SUBMITTED (2)` → pending approval; or (b) contract is a pool-funding contributor (`effectivePoolFundingContributorSql`) AND status IN (`APPROVED 6`, `COMPLETED_IN_TIP 20`) AND PRMS status ∈ {`Not sent`, `Rejected`}, where the PRMS status is computed with the **monitor's own SQL**: sync flag as `EXISTS` over live and version rows of the same code, platform and year, plus the latest `result_prms_sync_history` verdict filtered `correlation_outcome = 'CORRELATED'`, `duplicate_of_id IS NULL`, `is_active = 1`, `status IS NOT NULL`, ordered `COALESCE(decided_at, occurred_at) DESC, id DESC` (W-3). `source` from platform (C-6). Evaluated as **state at generation time**; `end` does not apply (owner, W-2) | R-PDG-006 |

**Assembler rules** (pure, unit-tested):
- A project has **activity** if it has any row in Q2, Q3, Q4, Q5 or Q7, **or zero active delegates**, or if it is new (Q1 `created_at` in period). The zero-delegate rule fixes J-4.
- `projects_with_activity` = number of projects with activity.
- `projects_without_results` = Q1 projects with `new_in_period = 0`.
- `delegate_changes_in_period` = number of Q2 rows.
- `new_results_in_period` = sum of `new_in_period`.
- Updates and pending items only for projects with activity. Statistics for every Q1 project.
- `no_activity` = updates and pending are both empty. `projects_without_delegate` counts as pending.
- Dedup: one `result_events` entry per (live result, event type). The latest event date wins (R-PDG-004 AND IT MUST). The SQL is already distinct (C-4); the assembler dedup is a backstop.
- PIs absent from Q1 produce no payload. A single-PI call with an empty Q1 → `NotFoundException`.
- Grouping is by carnet. Staff duplicates are resolved in Q1 (W-5); a second collapse in the assembler is only a backstop.

## 6. Frontend impact

None.

## 7. Integration impact

None. Read-only over tables written by PI Delegates, the result workflow, TIP sync and PRMS sync.

## 8. Security & authorization

- Endpoint: SYSTEM_ADMIN only. The payload holds names and emails of PIs and delegates.
- Service methods take no user and do no authorization. They are internal and are called only by the guarded controller and, later, by the cron (child 3).
- All SQL is parameterized (`?`, `IN (?)`). No string interpolation of input.

## 9. Observability

`LoggerUtil` debug line per `aggregateAll` with PI count and elapsed ms. Nothing logged per PI (volume, and no PII in logs).

## 10. Testing strategy

| Layer | What | Why this layer |
|---|---|---|
| Integration (real MySQL, `npm run test:integration`) | Q1–Q7 on TEMPORARY-table fixtures, one fixture per judged defect: history row **copied onto a version row** (J-1); back-dated `custom_date` (J-2); NULL `platform_code` STAR result (A-4); **duplicate staff carnet** (W-5); **two `is_primary` contracts** (A-13); sync flag only on a version row (W-3); repeated ACCEPTED log rows (W-8); event exactly at `end` with a non-UTC session timezone (W-1); `result_prms_sync_log.external_reference` join through `prmsExternalReferenceSql` under the real table collation, adding `COLLATE` only if MySQL raises 1267 (judge B round 2, N-1); inactive project; SUBMITTED-before-start still pending; `pi_delegate_history` ↔ `agresso_contracts` join collation (A-18); TIP result dated by the live KP `created_at`, not `results.created_at` (DD-12); TIP result without a primary contract absent (DD-13) | SQL semantics are invisible to mocks (KZ-001, KZ-017) |
| Unit: assembler | Grouping, activity rule (incl. **zero-delegate project = activity**, J-4), exclusions, `no_activity`, dedup backstop | Pure logic, fast, mutation-sensitive fixtures |
| Unit: service | Query count equal for 1 vs N PIs; no current-user access; resolver read once per call; 404 on empty Q1 | NFR-PDG-001/003, R-PDG-008 |
| Unit: period | Default weekly and biweekly; invalid ranges rejected | R-PDG-009 |
| Unit: controller | Delegation to service, envelope, 400 cases | R-PDG-010 |
| e2e (`npm run test:e2e`) | Route mounted; SYSTEM_ADMIN 200; non-admin 403 | KZ-017 (registration) |
| Build | `npm run build` | Typed DTO contract |
| HITL on Dev | Endpoint for one known PI vs My PI Delegates and Results Center; batch timing ×3 | Real-data correctness has no automated gate |

## 11. Rollout

No migration and no flag. Merging exposes only an admin read endpoint. Backout = revert the commit.

## 12. Design decisions log

| # | Date | Decision | Rationale |
|---|---|---|---|
| DD-1 | 2026-11-25 | PI keyed by **carnet** (`projectLeadId`), `sec_user_id` nullable | PIs without a STAR account still lead projects and have a staff email (proposal D-1) |
| DD-2 | 2026-11-25 | Set-based queries with a scope parameter; no per-PI loop; no reuse of `PiDelegatesService` methods | Query count fixed (NFR-PDG-001). Those methods assert a request user (`pi-delegates.service.ts:848,851`) |
| DD-3 | 2026-11-25 | Events and counts read the **live** row only (`is_snapshot = 0`, `is_active = 1`); history is read only where `sh.result_id` is the live row's id | `SP_versioning` copies every active history row onto each new version with the same `created_at` (P-12, judgment J-1), so reading all rows multiplies events |
| DD-4 | 2026-11-25 | Each event type sourced from where it is written: workflow → `submission_history`; TIP → live knowledge-product row (DD-12); PRMS → sync log | `submission_history` has no TIP or PRMS writers (P-4, P-5) |
| DD-5 | 2026-11-25 | Pending = state at generation time (`end` ignored); events = in `[start,end)` UTC, compared by epoch | A pending item submitted last month is still actionable, and a past state cannot be rebuilt (owner, W-2). Half-open period makes back-to-back digests exact. Epoch comparison avoids the driver's local-time formatting (W-1) |
| DD-6 | 2026-11-25 | Sync-log join uses the existing `prmsExternalReferenceSql` rather than adding a `result_id` column | No schema change in this child. The log intentionally has no FK (entity comment, `result-prms-sync-log.entity.ts:30-38`). Reuse avoids a second definition of the key (W-6) |
| DD-7 | 2026-11-25 | "Submitted in reporting year" = status not in Editing 1, Draft 4, Revised 5, Rejected 7, Requested 9 | Owner answer to OQ-10 (judgment W-4). Deleted needs no rule: live rows are `is_active = 1` |
| DD-8 | 2026-11-25 | "New project" = active contract with `created_at` in period | No PI-assignment history (requirements R-1, accepted) |
| DD-9 | 2026-11-25 | Endpoint returns the payload only; no email preview | AC-1828 puts the email preview out of scope (proposal D-3) |
| DD-10 | 2026-11-25 | Event date = `COALESCE(custom_date, created_at)` | Matches what Results Center shows, which the HITL check compares against (owner, judgment J-2) |
| DD-11 | 2026-11-25 | A project with zero active delegates counts as activity | Otherwise a PI whose only pending item is that project is flagged `no_activity` (judgment J-4) |
| DD-12 | 2026-11-25 | TIP time = live `result_knowledge_products.created_at` (Q4 event date and the TIP half of Q6 `new_in_period`); STAR keeps `results.created_at` | T-01 pivot: P-17 refuted, P-21 verified. It is the only per-result TIP stamp a re-sync does not move, and needs no migration. Known limit: past bulk loads (requirements R-6) (owner, 2026-11-25) |
| DD-13 | 2026-11-25 | TIP results without a primary contract are out of every query; no fallback attribution | P-15 refuted: those agreements are unknown to Agresso, so no STAR project or PI exists for them. Owner accepted as a known limit (requirements R-4) |

**Reversion challenge (Step 2.3):** n/a. No DD removes or disables delivered behavior. The module is additive and read-only.

## 13. Open questions

| ID | Question | Owner | Default if unanswered |
|---|---|---|---|
| OQ-7 | Email layout | Reporting team | Child 2 |

## 14. Premise Ledger

**Count:** 20 premises (P-1…P-13, P-15…P-21) · 16 verified · 4 `REFUTED` (2 High: P-15, P-17, both resolved by owner decision in the T-01 pivot, DD-12/DD-13; 2 Low: P-11, P-18) · 0 `UNVERIFIED` · plus 1 triggered `live-path` row (P-14), greenfield. *Revised after judgment round 1: P-4 citation corrected, P-12 and P-13 settled, P-15…P-20 added (J-3). T-01 settled P-11 and P-15…P-19 at `1a6600226`.*
**Blast-radius triggers:** `live-path` fires (the design names a user action: `GET /api/pi-digest/preview`) · `shared-state`: none apply (no shared state, service, base class or lifecycle hook is changed; the module only reads) · `consumer`: none apply (no existing exported symbol, selector, event, response shape or stored field is changed; the new payload's consumers are children 2–3, which do not exist yet).

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
|---|---|---|---|---|---|---|
| P-1 | Delegate assign/revoke events are stored in `pi_delegate_history` with project, delegate, action, `created_by`, `created_at` | existence | `pi-delegates.repository.ts:873-890` (`recordHistory`); `pi-delegate-history-action.enum.ts:2-5` | 88587601e | R-PDG-002 has no source; Q2 is redesigned (**High**) | — |
| P-2 | PI = `agresso_contracts.projectLeadId` = `alliance_user_staff.carnet`, email via `sec_users.email` | location | `pi-delegates.repository.ts:668-686`, `:537-548` | 88587601e | Q1 joins the wrong person; all payloads wrong (**High**) | — |
| P-3 | My Projects lists only `agresso_contracts.is_active = TRUE` | data-env | `agresso-contract.repository.ts:402-407` | 88587601e | "active" differs from My Projects; Q1 predicate changes (**Low**) | — |
| P-4 | `submission_history` is written by the STAR status workflow and **copied** by `SP_versioning` | location | Workflow writers: `result-status-workflow.service.ts:288,291,426`; `green-checks.service.ts:418`. Copy path: migration `1791468452856-UpdateSPVersionDeletePRMSPhase.ts:1093-1119` (both judges). *Corrected: `config-workflow.ts:80,124` are field declarations, not writers (judge A-17)* | 88587601e | Q3 loses its source (**High**) | — |
| P-5 | TIP sets `COMPLETED_IN_TIP` on the result directly and does not write `submission_history` | existence | `tip-integration.service.ts:318`; `grep -rn "submission_history\|SubmissionHistory" src/domain/tools/tip-integration` → 0 non-spec hits | 88587601e | Q4 duplicates Q3 events (**Low**) | — |
| P-6 | Results have live and version rows keyed by `result_official_code` + `platform_code`, `is_snapshot = 1` for versions; `platform_code` is nullable and NULL means STAR | data-env | `result.entity.ts:76,159,177-182`; `pooled-funding-monitor.repository.ts:379-382`; NULL = STAR in `prms-external-reference.ts:83-92` | 88587601e | DD-3 / C-2 wrong (**High**) | — |
| P-7 | PRMS status = `Not sent` when not synced, else latest correlated history verdict; the monitor computes both in SQL | location | `pfm-derivation.ts:207-219`; `pooled-funding-monitor.repository.ts:340-344,385-395` | 88587601e | Q7(b) diverges from the monitor (**Low**) | — |
| P-8 | `result_prms_sync_log` keys on `(platform_code, external_reference, result_year)` with `outcome` `ACCEPTED`, an `is_active` flag, no `result_id` | data-env | `result-prms-sync-log.entity.ts:24-127`; `prms-sync-outcome.enum.ts`; `result-prms-sync-log.repository.ts:273,281`; `is_active` filter used at `pooled-funding-monitor.repository.ts:538-543` | 88587601e | Q5 join changes (**Low**) | — |
| P-9 | `ReportingYearResolver.resolve()` reads `ARI_PRMS_SYNC` on every call, no cache, and is global | location | `reporting-year.resolver.ts:16,26`; `global-utils.module.ts:11,21,31` | 88587601e | NFR-PDG-003 wording; module providers (**Low**) | — |
| P-10 | `result_contracts.is_primary` marks the primary contract (plain boolean; nothing prevents two) | data-env | `result-contract.entity.ts:58-65` | 88587601e | C-3 rule changes (**Low**) | — |
| P-11 | Some staff carnets may have more than one `alliance_user_staff` row | data-env | **REFUTED.** Dev `SELECT carnet, COUNT(*) AS cnt FROM alliance_user_staff GROUP BY carnet HAVING COUNT(*)>1` → 0 rows (3092 staff rows, 3092 distinct carnets). The guard that anticipates duplicates remains at `pi-delegates.repository.ts:531-534` | 1a6600226 | Q1 dedup unnecessary but harmless (**Low**) | T-01 |
| P-12 | A status change writes `submission_history` against the row `changeStatus` received (live by default); `SP_versioning` then copies all active history rows onto the new version with the original `created_at` | data-env | `result-status-workflow.service.ts:237-250,426-427`; `results.util.ts:40-48`; `result-status-workflow.repository.ts:146-179`; migration `1791468452856:1093-1119` (settled by both judges, round 1) | 88587601e | Q3 counts copies (**High**) | — |
| P-13 | `prmsRef` returns the bare code for STAR and `<PLATFORM>-<code>` otherwise; `prmsExternalReferenceSql` is its SQL twin | location | `prms-external-reference.ts:40-49,86-92` (settled by both judges) | 88587601e | Q5 joins nothing for one platform (**Low**) | — |
| P-15 | TIP results have a primary active row in `result_contracts` | data-env | **REFUTED.** `mapTipProjects` emits a contract only for a known `agreement_id`, and `createContractId` may be null (`tip-projects.mapper.ts:74-87`). Dev live TIP (`platform_code='TIP' AND is_active=1 AND is_snapshot=0`): 8577 results, 1852 with one primary active `result_contracts` row, 6725 with none, 0 with more than one. All 8577 are `result_status_id=20` | 1a6600226 | Q4 and Q7(b) return nothing for TIP (**High**). *Actual impact: they return only the 1852 attributed results.* Resolved by DD-13 (owner accepted as limit, requirements R-4) | T-01 |
| P-16 | OICR approval is recorded as `to_status_id = 10` | data-env | **VERIFIED.** `ResultStatusEnum.OICR_APPROVED = 10` (`result-status.enum.ts:16`). `changeToOicrApproved` writes that value as `to_status_id` (`green-checks.service.ts:281-292`, `createHistoryObject` `:396-405`, insert `:418-422`); the email branch compares `OICR_APPROVED` at `:564`. Dev `result_status_workflow` for indicator 5 has `to_status_id=10` from `from_status_id` 9, 11, 12 and 15 (1 row each). `SELECT to_status_id, COUNT(*) FROM submission_history GROUP BY 1` includes `10 → 72` | 1a6600226 | `oicr_approved` events missing (**Low**) | T-01 |
| P-17 | For a TIP result, `results.created_at` is the time STAR stored it at `COMPLETED_IN_TIP`, close to completion | data-env | **REFUTED.** `mapTipProduct` sets `created_at` from the TIP payload (`tip-integration.service.ts:317-318`). `saveAllSections` then overwrites `results.created_at` with that value (`save-all-sections.service.ts:220-223`), after `createResult`'s audit timestamp. Dev: 8577 live TIP status-20 rows, every one with `created_at` more than 1 day before `updated_at` (`created_at` 2020-02-10 … 2026-11-05; `updated_at` 2026-06-28 … 2026-11-25) | 1a6600226 | Q4 event dates wrong; Q4 may need another column (**High**). *Also hit Q6 `new_in_period` for TIP.* Resolved by DD-12 via P-21 | T-01 |
| P-18 | The Agresso PI chain (P-2) applies to every project type (STAR, TIP, bilateral) | other | **REFUTED.** Dev active `agresso_contracts`: 3368. `projectLeadId` matches a staff carnet: 2219. Lead set but no staff row: 1148. Blank lead: 1. Unmatched in every `funding_type` except `UNFD` (BLR 256/1558; null type 796/1102) | 1a6600226 | Some project types get no PI (**Low**) | T-01 |
| P-19 | `agresso_contracts.created_at` is the first insert, not reset by Agresso resyncs | data-env | **VERIFIED.** The mapper omits `created_at` (`agresso-contract.mapper.ts:28-33`); the sync saves that partial (`agresso-tools.service.ts:16-23`, `base-control-list-save.ts:39-41`); the column is `@CreateDateColumn` (`auditable.entity.ts:4-9`). Dev: 3368 rows, 41 distinct days, 2774 on 2024-10-28 (first load), latest `created_at` 2026-09-28, all 3368 have `updated_at` > `created_at`, max `updated_at` 2026-11-23 | 1a6600226 | `new_projects` floods after a resync (**Low**) | T-01 |
| P-21 | For a TIP result, the **live** `result_knowledge_products.created_at` is set once, on STAR insert, and a TIP re-sync does not change it | data-env | **VERIFIED.** Insert only: `results.service.ts:559-560`; re-sync updates the live row in place (`tip-integration.service.ts:716-729`) and the UPDATE audit sends only `updated_by` (`current-user.util.ts:55-56`). The TIP payload has no completion date (`response-year-tip.dto.ts:50-72`: only `created_at`, `updated_at`, `publication_date`). Dev: 8577 live TIP results, 0 without a KP row, KP `created_at` 2026-02-11 … 2026-11-18 over 23 days (top: 2026-08-20 = 4481, 2026-08-09 = 2317, 2026-02-11 = 1399); of 6650 handles with live and snapshot rows, the live stamp is earlier in 6635. STAR live results: 0 of 554 have a KP row | 1a6600226 | Q4 and TIP Q6 dates wrong again (**High**) | T-01 pivot follow-up |
| P-20 | `submission_history.custom_date` is user-editable and Results Center shows `COALESCE(custom_date, created_at)` | data-env | `submission-history.entity.ts:48-54`; `green-checks.controller.ts:134` (`changeStatusDate`); `pooled-funding-monitor.repository.ts:368-376` | 88587601e | C-5 rule (**Low**) | — |
| P-14 (live-path) | `GET /api/pi-digest/preview` reaches `PiDigestController.preview` through `main.routes.ts` `path: 'pi-digest'` and the `entities.module.ts` import | live-path | Greenfield: the chain does not exist yet. The pattern is `main.routes.ts:453-454` + `entities.module.ts:104,207` for `pi-delegates` | — | Route 404 (**High**) | T-04: e2e boot asserts the route |

## 15. Budget (Step 2.4)

| Measure | Estimate |
|---|---|
| Tasks | 5 |
| LOC | ≈ 1,500 (≈ 600 production, ≈ 900 tests including the integration fixtures) · *revised after judgment round 1: +9 fixtures, +6 premises to settle* · **re-estimated 2026-11-25 (tripwire after T-02: 2,111 actual at 2/5 tasks, owner-approved): ≈ 3,100** · **re-estimated again 2026-11-25 (tripwire after T-03: 3,859 actual at 3/5 tasks; test fixtures, not production code, drive the overrun — ≈1,000 production lines so far; owner-approved): ≈ 4,900** |
| Review rounds | ≈ 8 (1 per task + 3 for the SQL task) · **re-estimated 2026-11-25 (budget tripwire after T-02, owner-approved): ≈ 13** (T-02 used 6: 3 rounds × 2 parallel lenses) · **≈ 15 after the T-03 tripwire** |

Depth check: Standard fits. This is a new module with real SQL risk, no schema change and no auth surface beyond one admin read.

## 16. References

- [`proposal.md`](proposal.md), [`requirements.md`](requirements.md), [`../family.md`](../family.md), [`../mockup/star-email-digest-draft-2026-10-16.png`](../mockup/star-email-digest-draft-2026-10-16.png)
- Jira AC-1826, AC-1825, PARI-261
