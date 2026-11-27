# Kaizen Entry — changes/pi-activity-digest/pi-digest-aggregation

## Document Control

| Field | Value |
|---|---|
| Spec Path | `changes/pi-activity-digest/pi-digest-aggregation` |
| Date | 2026-11-27 |
| Branch | AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications |
| Branch Context | spec (no `Default Branch:` / `Integration Branch:` pin; `origin/HEAD` → `main`) |
| Archive Run | 1 |
| Approval Mode | gated (spec branch, so record-only) |

## Metrics

| Signal | Value | Source |
|---|---|---|
| Tasks executed | 5 | tasks.md |
| Reviewer FAIL rework attempts | 2 (T-02 attempts 1 and 2, both about collation) | execution.md — T-02 |
| HALTs / FATAL_FAILs | 0 / 0 | execution.md |
| Pivots | 1 (T-01: P-15 and P-17 refuted, so DD-12 and DD-13) | execution.md — ## Pivot Record: T-01 |
| Budget tripwires | 2 (≈1,500 → ≈3,100 → ≈4,900 LOC) | execution.md — Budget Tripwire after T-02, after T-03 |
| PRODUCT_BUGs | 0 (no test-report) | — |
| Validation FAIL / WARN | 0 / 2 areas on the first pass (4 coverage clauses, 6 stale figures), all remediated | validation-report.md |
| Tasks closed under `REVIEW_WAIVED` | 0 | execution.md |
| Tasks closed under `REVIEW_SKIPPED` | 1 (T-05, evidence collection) | execution.md — T-05 |
| Escaped defects (§3) | 0 | validation-report.md |

## Lessons

- **KZ-changes--pi-activity-digest--pi-digest-aggregation-1 — A brief that demands fidelity to a measured environment property must carry the measured value, not the instruction to be faithful.** (Product + Methodology, Medium)
  - Root cause: the T-02 rework brief asked for "real Dev collations" but did not include them. The worker filled the gap from the migration text (`utf8mb4_unicode_520_ci`) and shipped a COLLATE fork. Dev was measured at `utf8mb4_0900_ai_ci` only after the Reviewer FAIL. A migration's text says what was intended, not what the database holds today.
  - Evidence: execution.md — T-02 attempt 2 FAIL (the `poolFundingSql` fork with COLLATE 520), attempt 3 brief (measured values added), "Leader facts measured on the shared Dev DB 2026-11-25".
  - Standardization: → P1 (local), P2 (upstream).
- **KZ-changes--pi-activity-digest--pi-digest-aggregation-2 — Every branch of a CASE / OR in shipped SQL that a requirement names needs its own positive integration fixture; a negative fixture or an assembler unit does not stand in for it.** (Product, Medium)
  - Root cause: the T-02 fixture list was written around defect classes (versions, period bounds, scope leaks). Four positive branches were therefore proven only through assembler units over hand-made rows: `oicr_approved` (CASE 10), the REJECTED OR-branch in Q7, the `revoke` action with actor, and the LEFT JOIN null `sec_user_id`. Validation found all four (WARN), and F16–F19 closed them.
  - Evidence: validation-report.md §6 (4 WARN rows), §11 item 1; execution.md — Validation Remediation.
  - Standardization: → P3.

## Noted, not a lesson

- The T-02 collation fixture-fidelity problem (fake collations in TEMPORARY tables) recurs as **KZ-001** (a test double that does not represent what it stands in for). Recorded as P4 (digest-update), not as a new lesson.
- The pivot at T-01 worked as designed: the High UNVERIFIED premises P-15 and P-17 were settled first and refuted before any code. No lesson.
- The budget was underestimated 3.2× (≈1,500 → ≈4,900 LOC), mostly in integration fixtures (1,300 LOC) and assembler units (1,370 LOC). If this recurs, size SQL-heavy specs by fixture count.
- `test/pi-delegates.e2e-spec.ts` boots AppModule on the shared Dev DB and POSTs. An FK refused the insert, so nothing was written. Owner item; outside this spec.
- The local scratch schema `ari_scratch_test` holds 21,646 `results` rows, so several other integration suites refuse to run. Owner item.
- A mysql2 connection without `charset: 'utf8mb4_0900_ai_ci'` makes `prmsExternalReferenceSql` joins fail with MySQL 1267. The collation item is already pending in the `changes--tip-prms-phase-2--prms-platform-identity` entry; not duplicated here.

## Pending Items

### P1

| Field | Value |
|---|---|
| Kind | standardization |
| Target | `.agents/leader.md` (append to the brief-writing rules) |
| Edit | "A brief that requires fidelity to a measured environment property (collation, charset, DB version, row counts) carries the measured value **and** the query that produced it. A migration, config file or doc is intent, not measurement; never send 'match the real X' without X." |
| Severity | Medium |
| Status | pending |

### P2

| Field | Value |
|---|---|
| Kind | upstream |
| Target | methodology |
| Edit | `/akili-execute` Step 2.2 (Implementer brief): "When the task's correctness depends on a property of a live environment, the brief carries the Leader's measured value with its source query. An instruction to be 'faithful to the real X' without the value is a brief defect." |
| Severity | Medium |
| Status | pending |

### P3

| Field | Value |
|---|---|
| Kind | standardization |
| Target | `docs/specs/general-setup/task.md` (integration-fixture guidance) |
| Edit | "For SQL tasks: every CASE branch, OR-branch and outer-join null path that a requirement names gets one positive integration fixture, observed red under a mutation of that branch. Assembler or unit tests over hand-made rows do not cover it." |
| Severity | Medium |
| Status | pending |

### P4

| Field | Value |
|---|---|
| Kind | digest-update |
| Target | KZ-001 (staging lineage) |
| Edit | Add source `changes/pi-activity-digest/pi-digest-aggregation`, recurrence +1: "T-02: TEMPORARY fixture tables declared with invented collations hid a coercion problem. The fix was to declare the collations measured on Dev (`0900_ai_ci`; `pi_delegate_history.project_id` `utf8mb3_general_ci`)." Severity stays Critical. |
| Severity | High |
| Status | pending |

### P5

| Field | Value |
|---|---|
| Kind | guide-sync |
| Target | `docs/trd/trd.md` §6 API Surface & Contracts |
| Edit | Add one line: "`GET /api/pi-digest/preview?carnet=&start=&end=` (unversioned, SYSTEM_ADMIN): read-only per-PI digest payload (spec archive `2026-11-27-changes--pi-activity-digest--pi-digest-aggregation`)." |
| Severity | Low |
| Status | pending |
