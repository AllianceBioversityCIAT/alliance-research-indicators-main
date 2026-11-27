# Archive Summary — PI digest data aggregation (AC-1826)

> **Done.** A read-only aggregation builds one payload per PI per period: delegate changes, new projects, result events, statistics, pending items and a `no_activity` flag. It is exposed only through a SYSTEM_ADMIN preview endpoint. It sends no email; that is children 2 and 3.

## 1. Document Control

| Field | Value |
|---|---|
| Spec | PI digest data aggregation |
| Jira | AC-1826 (epic AC-1825) |
| Family | `changes/pi-activity-digest` (`family.md` row 1, child 1 of 3) |
| Branch | `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications` (unpushed) |
| Owner | David Casañas |

## 2. Original Spec Path

`docs/specs/changes/pi-activity-digest/pi-digest-aggregation/`

## 3. Archive Date

2026-11-27

## 4. Final Status

| Item | Status |
|---|---|
| Tasks | 5/5 `[x]` |
| Validation | PASS (after remediation; the first pass was WARN) |
| Test report | None. `/akili-test` was not run; the owner accepted its absence by ordering the archive. The evidence is in execution.md and validation-report.md |
| Push | Pending (the owner pushes) |

## 5. Requirements Delivered

R-PDG-001 … R-PDG-010 and NFR-PDG-001 … 003, every scenario and clause (validation-report §6).

Known limits accepted by the owner:
- **R-1:** a PI change on an existing contract is not detected.
- **R-4:** TIP results without a primary contract are excluded; that is 6725 of 8577 on Dev.
- **R-5:** a carnet without a staff row produces no payload.
- **R-6:** past TIP bulk-load dates show up as arrivals when a period covers them.

## 6. Files Changed Summary

| Area | Files |
|---|---|
| New module `src/domain/entities/pi-digest/` | `pi-digest.module.ts`, `.controller.ts`, `.service.ts`, `repositories/pi-digest.repository.ts` (Q1–Q7), `assembler/pi-digest.assembler.ts`, `period/pi-digest-period.ts`, `dto/pi-digest-payload.dto.ts`, `dto/pi-digest-preview.query.dto.ts`, `enum/pi-digest-event.enum.ts`, and specs for the controller, service, assembler and period helper |
| Registration | `entities.module.ts` (+2), `routes/main.routes.ts` (+5) |
| Tests | `test/pi-digest.integration-spec.ts` (19 cases, scratch MySQL), `test/pi-digest.e2e-spec.ts` (4 cases, real AppModule) |
| Size | ≈4,720 server LOC (4,555 at T-05, plus 163 in remediation) against a re-estimated budget of ≈4,900 |

## 7. Test Evidence Summary

| Gate | Result |
|---|---|
| Unit (full) | 467/467 suites, 4917 tests |
| pi-digest integration | 19/19 (20 mutation reds observed across T-02 and the remediation) |
| pi-digest e2e | 4/4 (200 / 403 / 404 / `/api/v1` 404) |
| Build, `tsc`, ESLint | 0 |
| HITL on Dev | Owner: *"si esta funcionando revisando esos datos"* (PIs 13722, 10748, BIO101706) |
| Timing on Dev (read-only, 3 runs) | 304 PIs, 2219 projects, mean ≈6.0 s, spread 3.44 % |

## 8. Validation Summary

The first pass was WARN:
- 4 requirement clauses had no SQL-level evidence: REJECTED bilateral, `oicr_approved`, revoke with actor, PI without a STAR account.
- 6 document figures were stale.

All five remediations were applied: fixtures F16–F19 (Reviewer PASS) and the document fixes. The final verdict is **PASS**.

## 9. Accepted Warnings Or Follow-Ups

| # | Follow-up | Owner / target |
|---|---|---|
| 1 | Run EXPLAIN on Dev before scheduling the batch (full scans, ≈6 s) | child 3 (AC-1828) |
| 2 | The batch must use the app DataSource (`utf8mb4_0900_ai_ci`); a default-charset connection hit MySQL 1267 | child 3 |
| 3 | `Promise.all` takes up to 7 pool connections per call | child 3 |
| 4 | 304/304 PIs have `no_activity=false`, so the no-activity email will almost never be sent | child 2 (AC-1827), decide with OQ-7 |
| 5 | `result_events` are in first-seen order, not chronological | child 2 |
| 6 | Q7 verdict lookup without platform; Q5 drops an acceptance after a year change; Q4 has no `kp.is_active` filter | follow-up candidates (validation-report A-6…A-8) |
| 7 | F16 does not tell the verdict ordering apart from ordering by `occurred_at` / `id`; no decoy rows for the correlated filters | follow-up (A-13) |
| 8 | `test/pi-delegates.e2e-spec.ts` boots on the shared Dev DB and POSTs (an FK blocked the insert; nothing was written) | owner, outside this spec |
| 9 | The local scratch schema holds 21,646 `results` rows, so several other integration suites refuse to run | owner, outside this spec |

## 10. Historical Notes

- **Pivot at T-01:** premises P-15 and P-17 were refuted. TIP `results.created_at` is not the arrival date, and most TIP results have no primary contract. Owner decisions: DD-12 (TIP time = live KP `created_at`) and DD-13 (TIP without a contract = accepted limit).
- **T-02 took 3 attempts.** Both FAILs were about collations: first the fixtures used fake collations, then a COLLATE fork was based on migration text. They were resolved by measuring Dev's real collations.
- **The budget tripwire fired twice.** The estimate went from ≈1,500 to ≈4,900 LOC; the owner approved each re-estimate.

## 11. Diagrams

The spec has no `diagrams/` folder. tasks.md holds the task DAG (mermaid). No baseline diagram slot was made stale.
