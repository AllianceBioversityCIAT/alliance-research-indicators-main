# Execution Log — PI Delegates / PI digest data aggregation

## 1. Document Control

| Field | Value |
|---|---|
| Spec path | `docs/specs/changes/pi-activity-digest/pi-digest-aggregation/` |
| Parent | [`changes/pi-activity-digest`](../family.md) (row 1) · Jira AC-1826 |
| Branch | `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications` |
| Started | 2026-11-25 |
| Leader | Claude Opus 5.5 (T1) |
| Implementer | Grok `grok-4.7-high` via Cursor (Orca `/orchestration`) — standing split: Grok implements, Claude reviews |
| Reviewer | Claude `akili-reviewer` wrapper (fresh context, `opus`) |
| Approval mode | Spec says `gated`; owner standing direction: continue task to task, stop only on FATAL_FAIL / HALT / Pivot / budget tripwire (memory `execute-autonomously-until-fatal-fail`) |
| Budget (design §15) | 5 tasks · ≈ 4,900 LOC · ≈ 15 review rounds (re-estimated twice, owner-approved; was ≈ 1,500 / ≈ 8) |

## 2. Task Execution History

### T-01 — Settle open premises and create the module's contracts

- **Status:** pivot (task `[~]`) · **Date:** 2026-11-25 · **Attempts:** 1 (Implementer stopped at scope step 1, as the task orders)
- **Attempt 1:** Implementer Grok `grok-4.7-high` (Cursor, dispatch `ctx_66985e5cf0f7`), effort medium, skills `nestjs-expert`, `tdd`, `systematic-debugging`.
  - files changed: `design.md` §14 (rows P-11, P-15…P-19 + Count line). No module code was written.
  - Implementer report: `STATUS: FATAL_FAIL — P-15 and P-17 refuted`. Evidence as run (Dev, `SET SESSION TRANSACTION READ ONLY` + SELECT); full citations are in design §14:
    - P-11 REFUTED (Low): `SELECT carnet, COUNT(*) AS cnt FROM alliance_user_staff GROUP BY carnet HAVING COUNT(*)>1` → 0 rows (3092 rows, 3092 distinct carnets). Dedup stays as a harmless guard.
    - P-15 REFUTED (**High**): live TIP results 8577; 1852 have one primary active `result_contracts` row, 6725 have none, 0 have more than one. Source `tip-projects.mapper.ts:74-87` skips agreements that are not known Agresso contracts.
    - P-16 VERIFIED (Low): `OICR_APPROVED = 10`; `submission_history` `to_status_id = 10` → 72 rows.
    - P-17 REFUTED (**High**): `results.created_at` for TIP is the TIP-side payload date, written over the STAR audit timestamp by `save-all-sections.service.ts:220-223`. Dev: all 8577 live TIP rows have `created_at` more than 1 day before `updated_at` (`created_at` 2020-02-10 … 2026-11-05).
    - P-18 REFUTED (Low): 3368 active contracts; 2219 lead matches a staff carnet, 1148 lead without a staff row, 1 blank.
    - P-19 VERIFIED (Low): `created_at` is `@CreateDateColumn`, not reset by the sync; 2774 of 3368 rows on 2024-10-28 (first load).
  - Leader spot-check (inline, 2 files): `save-all-sections.service.ts:220-223` and `tip-projects.mapper.ts:74-87` read; both confirm the report.
  - Reviewer: not spawned. A refuted High premise is a Pivot by the task's own rule; there is no diff to audit.
- **spawns:** implementer(grok) not reported by host, ended fatal.

## Pivot Record: T-01

**Trigger:** two High premises refuted at T-01 step 1 (P-15, P-17). The task orders a Pivot, never a quiet design edit.

**Blast radius (claim sweep, not only the cited rows):**
- **P-17 → `created_at` is the TIP creation date, not the STAR completion date.** It breaks Q4 (`completed_in_tip` event date). It **also** breaks Q6 `new_in_period` for TIP results: R-PDG-005 `new_results_in_period` would count TIP results created in TIP during the period, not results that arrived in STAR. That site was not named by the premise row. `updated_at` is no substitute: every TIP re-sync touches it (all 8577 rows were updated between 2026-06-28 and 2026-11-25).
- **P-15 → 78% of live TIP results carry no primary contract.** The mapper skips agreements unknown to Agresso, so those results belong to no STAR project and therefore to no PI. Q4 and Q7(b) still return the 1852 attributed results. This reads as a coverage limit of the source data, not an unviable query. It must be stated in the requirements, not left implicit.
- **P-11, P-18 (Low):** no design change. P-18 means about a third of active projects have a PI carnet with no staff row, so they produce no payload (R-PDG-001 already excludes PIs absent from Q1). This should be recorded as a known limit.

**Alternatives for P-17 (decision owed by the owner):**
1. Drop `completed_in_tip` from child 1 and count `new_in_period` with a TIP-safe definition. Smallest change, no migration.
2. Look first for a real completion signal in the TIP payload (a field TIP sends), then decide. Costs one bounded investigation.
3. Add a STAR-side first-seen/completion timestamp. Needs a migration and a TIP sync change, which is a scope change for this spec (it was approved with "no migration").

**State:** T-01 `[~]`. The worker stays open (memory `close-workers-when-done`: a worker is released only on PASS). The design §14 edits are uncommitted and kept as evidence.

**Owner decisions (2026-11-25, AskUserQuestion):**
- P-17: *Investigate the TIP payload* first (alternative 2); decide among 1 and 3 with that evidence. Sent to the same T-01 worker as a read-only follow-up.
- P-15: *Accept as a known limit*: a TIP result without a known Agresso contract reaches no PI digest. To be written into requirements when the pivot amendment is made.

**P-17 investigation (worker follow-up, dispatch `ctx_c8f0e8cef44f`, read-only, `STATUS: COMPLETE`):**
- The TIP payload (`TipKnowledgeProductDto`, `response-year-tip.dto.ts:50-72`) carries only `created_at`, `updated_at`, `publication_date`. It has no completion, approval or submission date.
- **Candidate found:** `result_knowledge_products.created_at` on the **live** row. It is written only on insert (`results.service.ts:559-560`). The re-sync updates the live row in place (`tip-integration.service.ts:716-729`) and the UPDATE audit sends only `updated_by` (`current-user.util.ts:55-56`). Dev: 8577 live TIP results, 0 without a KP row, range 2026-02-11 … 2026-11-18 over 23 days. Sample result 37052: result `created_at` 2026-11-05, KP `created_at` 2026-11-06 00:16, both `updated_at` 2026-11-25. TIP results arrive already at status 20, so insert = first time in `COMPLETED_IN_TIP`.
  - Limit: three bulk loads dominate the column (2026-08-20 = 4481, 2026-08-09 = 2317, 2026-02-11 = 1399). A period that covers one of those dates would report the load as arrivals.
  - It also fixes Q6 `new_in_period` for TIP. It does not apply to STAR (0 of 554 live STAR results have a KP row), so STAR keeps `results.created_at`.
- **Not usable:** `results.created_at` (TIP date, overwritten on every save), `results.updated_at` (last save), `publication_date` (TIP publication date, overwritten, dirty values such as `202609`), the snapshot KP `created_at` (version cut-off), `submission_history` (0 TIP rows), `sync_process_logs` (per run, not per result), `sync_staging_records` (no time column, purged), `result_evidences.created_at` (not set once).

**Owner decision (2026-11-25):** P-17 → use the live `result_knowledge_products.created_at` as the TIP time (alternative found by the investigation; no migration).

**Spec amendment (Pivot Protocol step 3, owner-approved), recorded at the moment of the edit:**
- `requirements.md`:
  - §2 Glossary: new *TIP arrival date* row.
  - R-PDG-004: new scenario *TIP completion dated by arrival in STAR*, with its BUT.
  - R-PDG-005: `new_results_in_period` definition (STAR `results.created_at`, TIP arrival date).
  - §10: A-1 marked refuted; R-4 (P-15 limit), R-5 (P-18 limit) and R-6 (bulk-load limit) added.
- `design.md`:
  - §5 Q4 and Q6 re-sourced to the live KP `created_at`.
  - DD-4 amended; DD-12 and DD-13 added.
  - §10 integration row extended.
  - §14: P-15 and P-17 rows annotated with their resolution; P-21 added (VERIFIED); Count line updated to 20 premises.
- `tasks.md`:
  - T-01 step 1 marked done (resume at step 2).
  - T-02 fixtures 13–14, mutation (13), Done-when counts 14 cases and 6 reds, design refs + DD-12/13.
  - Coverage table: two new rows.
  - Risk row closed.
- **Correction closure:** forward grep for `created_at` / `completed_in_tip` / `new_in_period` / `Q4` / `P-15` / `P-17` / `P-18` over requirements, design, tasks, proposal and family. `proposal.md` is pre-spec history and was left unchanged; `family.md` had no hit. Backward: the `git diff` of the three documents was read, and every removed line is an intended replacement.
- **Execute-time spec edit carry:** the T-01 Reviewer brief, and the next task's brief, list conformance to design §5 Q4/Q6, DD-12, DD-13 and requirements R-PDG-004/005 as amended 2026-11-25.

### T-01 — resume after pivot (steps 2–5) — final

- **Final status:** PASS · **Date:** 2026-11-25 · **Implementer attempts:** 1 (pivot follow-ups are not attempts)
- **Resume spawn:** same Grok worker (dispatch `ctx_1bb2c08942de`, follow-up of `ctx_66985e5cf0f7`), effort medium.
  - files changed (all new): `src/domain/entities/pi-digest/period/pi-digest-period.ts`, `period/pi-digest-period.spec.ts`, `dto/pi-digest-payload.dto.ts`, `dto/pi-digest-preview.query.dto.ts`, `enum/pi-digest-event.enum.ts` (347 lines)
  - Falsifier reds (observed by the Implementer, quoted verbatim, then reverted):
    - weekly offset 6 → `Expected: "2026-11-18T10:00:00.000Z" Received: "2026-11-19T10:00:00.000Z"` (`pi-digest-period.spec.ts:8`)
    - `validatePeriod` with `>` → `expect(received).toThrow() — Received function did not throw` (start==end case, `:37`)
    - build: `projects_covered: number = 'not-a-number'` → `pi-digest-payload.dto.ts:138:3 - error TS2322: Type 'string' is not assignable to type 'number'.`
  - Implementer verification: jest 1 suite / 4 tests passed; eslint exit 0; build exit 0.
  - **Evidence re-run (Leader inline, non-author): VERIFIED.**
    - `npx jest src/domain/entities/pi-digest --silent` → `Test Suites: 1 passed · Tests: 4 passed`
    - `npx eslint src/domain/entities/pi-digest` → exit 0
    - `npm run build` → exit 0
  - Not Done / Assumptions (verbatim, assumptions only, no owed item): "validatePeriod lanza Error. El 400 HTTP queda para el endpoint, que este task no incluye. Una cadena vacía cuenta como límite ausente. El now del spec es new Date('2026-11-25T10:00:00Z'), no new Date()."
  - **Reviewer (Claude `akili-reviewer`, opus, lens checklist): PASS.** Every payload field matches proposal §4 / design §4. The enum is exact. The `at` description conforms to the amended glossary "TIP arrival date" and DD-12. Half-open and validation semantics are correct. Issues: none.
  - ADVISORY (recorded, non-gating):
    - **[T-04]** The query DTO validates nothing without a per-controller `ValidationPipe`; `main.ts` has no global pipe. Cover it with a 400 test for a missing `carnet`.
    - **[T-04]** Empty-string bounds: `validatePeriod` treats `''` as absent, while `@IsISO8601` would 400 on it. Pick one behavior and test it.
    - **[T-04]** `@IsISO8601` accepts offset-less date-times, which `new Date()` reads as local time, but the period is defined in UTC. Use strict + offset, or document that callers send UTC.
    - `defaultPeriod` returns the caller's `now` object as `end` (aliasing). Not reachable today.
    - The enum's `@ApiProperty` has no `enumName`.
    - Test gap: a valid start with an invalid end is not covered.
  - **Forward pointers → T-04 brief:** the three [T-04] advisories above. They sit inside T-04's existing scope (R-PDG-010's 400 cases), so this is no new scope.
- **Requirements covered:** R-PDG-009 (both scenarios); R-PDG-010 contract shape; the payload shape of R-PDG-001…007.
- **decisions made:** spec amendment of 2026-11-25 (see Pivot Record: T-01). Skills as the task listed.
- **spawns:** implementer(grok) ×3 messages (initial, investigation, resume) not reported by host, ended complete; reviewer(claude) not reported by host, ended complete.
- **Budget running totals:** tasks 1/5 · LOC 347/≈1,500 · review rounds 1/≈8. Within budget.

### T-02 — Repository: queries Q1–Q7, proven on real MySQL

- **Started:** 2026-11-25 · Implementer Grok `grok-4.7-xhigh` (Cursor, dispatch `ctx_abb07b2db985`), effort xhigh (Leader raised it from the medium default: this task holds all the SQL semantics). Skills: `nestjs-expert`, `tdd`, `systematic-debugging`, `error-handling-patterns`.
- **Environment pre-check (Leader):** Docker is up. The scratch container `research_indicators_server_test_mysql` is **Exited**; the worker starts it with `npm run compose:test:up`. `PID_MYSQL_PASSWORD` = the scratch root password committed in `docker-compose.test.yml`, so the owner does not need to supply a secret (this corrects the risk row in tasks.md §5).
- **Brief deviation:** the task text is given by pointer to the tasks.md T-02 section (read verbatim at source), not copied, because it runs to about 60 lines.
- **Attempt 1 — Implementer report:** `STATUS: COMPLETE`.
  - files: `src/domain/entities/pi-digest/repositories/pi-digest.repository.ts` (607 lines), `test/pi-digest.integration-spec.ts` (1109 lines).
  - Fixtures 1–14 all pass.
  - Mutation reds quoted by the Implementer:
    - (1) F01 `Expected length: 1 / Received length: 2`
    - (2) F02 `Expected 0 / Received 1`
    - (4) F04 `Expected 1 / Received 2`
    - (8) F08 `["Start Delegate","End Delegate"]` vs `["Start Delegate"]`
    - (12) F12 `["PA","PB"]` vs `["PA"]`
    - (13) F13 `TIP-1302` vs `TIP-1301`; KP-IN `0` vs `1`; KP-OUT `1` vs `0`
    - Mutations 3, 5, 6, 7 and 10 were not run.
  - Grep gate: 0 hits; its falsifier gave 1 hit.
  - Declared assumptions: the reporting year is passed into `findResultCounters`; the staff tie-break is `created_at, email, sec_user_id` (no numeric id); Q7 is one SELECT with a `kind` column; the family sync flag is `MAX(is_synced_to_prms)`; `COLLATE utf8mb4_unicode_520_ci` was added after MySQL error 1267; each statement names each table once (MySQL error 1137 on TEMPORARY tables).
  - KZ-017, what the checks cannot reach (declared by the Implementer): Prod volumes, the assembler, the service query count, the reporting-year resolver.
- **Evidence re-run (Leader inline): VERIFIED.**
  - `PID_MYSQL_PASSWORD=scratch_root_pw npm run test:integration -- pi-digest` → `Tests: 14 passed`
  - `npx jest src/domain/entities/pi-digest --silent` → 4 passed
  - eslint exit 0; build exit 0; grep `INSERT|UPDATE|DELETE` on the repository → 0
- **Leader read-only facts (Dev):**
  - `VERSION()` = 8.0.46 (LATERAL supported).
  - Join columns are `utf8mb4_0900_ai_ci`, except `pi_delegate_history.project_id` (`utf8mb3_general_ci`).
  - The scratch default collation is `utf8mb4_unicode_520_ci`.
  - These go to the Reviewers as a named check: the forced COLLATE and fixture 11's fidelity.
- **Review mode:** parallel lens reviewers (effort xhigh) — (A) SQL semantics, reliability + risk; (B) test evidence / fixture fidelity.
- **Attempt 1 — Reviewer verdicts: FAIL (both lenses).**
  - Lens B (test evidence) FAIL, issue 1: fixture 11 declares non-Dev collations: `utf8mb3_general_ci` on agresso_contracts / alliance_user_staff / result_contracts / results, and `utf8mb4_unicode_520_ci` on the sync tables, against Dev `utf8mb4_0900_ai_ci`. The sync tables already moved to 0900 in migration `1792681023849-convertPrmsSyncTablesCollation.ts`.
    - Consequence: F11 is inert for A-18/N-1, and the forced `unicode520()` COLLATE was tuned to the fake fixture's MySQL 1267.
    - Violated: tasks T-02 Tests item 11 + Disqualifier "inert fixture"; KZ-017.
    - Remediation: real per-column collations; re-run; re-decide the coercion; prove F11 can go red.
  - Lens A (SQL semantics) FAIL:
    - Issue 1: the same collation finding, also citing design §10.
    - Issue 2: Q3 is not distinct per (live result, event type); violates design §5 C-4 and the assembler-rule note. Remediation: GROUP BY with MAX event date, plus a two-approvals fixture.
  - Lens A deviation verdicts (accepted):
    - Staff tie-break: `carnet` is the `@PrimaryColumn`, so "lowest staff id" is moot.
    - `MAX(is_synced_to_prms)` ≡ EXISTS (the column is NOT NULL).
    - The one-mention-per-table shape keeps the semantics, but materializes derived tables on every call.
    - The forced COLLATE is correct on Dev but defeats `idx_result_prms_sync_log_code_year`.
  - ADVISORY (recorded, non-gating):
    - Performance: run EXPLAIN on Dev before child 3 schedules the batch (`UNIX_TIMESTAMP(col)` plus derived tables means full scans).
    - **[T-03 forward pointer]** Q6 returns no row for a project with zero live results; the assembler must default `new_in_period` to 0 from Q1, or `projects_without_results` undercounts.
    - Inherited monitor risk: the Q7 history lookup matches by code + year without platform.
    - Not-run mutations 3, 5, 6, 7 and 10 are predictions only (K-004).
    - F02 has no reverse unit (custom_date inside, created_at outside).
    - F09 has pool=0 on both projects, so the bilateral branch is unproven against an inactive contract.
    - The harness conforms (TEMPORARY only, no default password, fails rather than skips).
  - Leader adjudication: both issues are in scope (C-4 is explicit spec text), so this consumes attempt 1. Rework goes to the same worker (memory `close-workers-when-done`), with the FAIL findings verbatim and an Attempt History line.
  - effort ceiling: held xhigh. The task started at the T2 ceiling. The Reviewer is already on a distinct model (Claude opus versus the Grok implementer), so no further escalation applies.
- **Attempt 2:** dispatched 2026-11-25 to the same worker.
- **Attempt 2 — Implementer report:** `STATUS: COMPLETE`.
  - Real collations are declared on the TEMPORARY tables; the test connection charset is `utf8mb4_0900_ai_ci`; `unicode520()` was removed and Q5 has no COLLATE.
  - F11 red: switching `external_reference` to 520 → `QueryFailedError: Illegal mix of collations (utf8mb4_unicode_520_ci,IMPLICIT) and (utf8mb4_0900_ai_ci,IMPLICIT) for operation '='`. Reverted.
  - Q3 now uses GROUP BY + MAX. New F15 red: `Expected length: 1 / Received length: 2`.
  - The F01 version copy became an OICR (status 10) so the live-id predicate stays discriminating under C-4.
  - The six original mutation reds were re-observed against the rewritten SQL.
  - Kept: `poolFundingSql()` adds `ac.agreement_id COLLATE utf8mb4_unicode_520_ci`. Reason given: MySQL 1267 against a fixture `bilateral_project_mapping.agresso_agreement_id` declared as 520 "per migration 1779190000011".
- **Evidence re-run (Leader inline): VERIFIED.** Integration `Tests: 15 passed`; unit 4 passed; eslint 0; build 0; grep → 0.
- **Leader fact (Dev, read-only):** `bilateral_project_mapping.agresso_agreement_id` = `utf8mb4_0900_ai_ci` on Dev (not 520). The remaining 1267 is a fixture artifact again. This was sent to both Reviewers to adjudicate; the Prod collation has not been measured.
- **Attempt 2 review:** both lens Reviewers resumed with their attempt-1 context.
- **Attempt 2 — Reviewer verdicts: FAIL (both lenses), one issue.**
  - Attempt-1 issues: both FIXED (real collations, F11 red genuine, Q3 grouped, F15 and the F01 OICR change non-inert). No regression in Q1–Q7.
  - Issue (both lenses): `poolFundingSql` forks `effectivePoolFundingContributorSql`, with a string-replace COLLATE 520 and a false Dev claim in its comment.
    - Dev has the column at 0900. The bare helper already runs in 5 production repositories. The 1267 came from the fixture's 520 declaration.
    - Violated: design §10 integration row; K-004/KZ-014 (unseen red asserted in a comment); tasks T-02 Scope "Reuse effectivePoolFundingContributorSql"; src/CLAUDE.md §5 (one pool predicate).
    - Remediation: fixture column at 0900; delete the fork; call the helper as-is; re-run.
  - ADVISORY:
    - The monitor's 520 cast in `latestPrmsStatusSql` blocks the history index. It is consistent with the monitor; any change belongs to both.
    - Rename F01's description (readability).
    - Mutations 3/5/6/7/10 are still predictions only.
    - The F02 reverse unit and F09 pool=1 are still open.
    - [T-03] `new_in_period` defaults to 0 from Q1.
- **Attempt 3 (last):** dispatched to the same worker, with the FAIL text verbatim and an attempt-history line. Effort ceiling held at xhigh. The F01 rename is tagged `[advisory-grade]`.
- **Attempt 3 — Implementer report:** `STATUS: COMPLETE`.
  - `poolFundingSql` deleted; Q7 calls `effectivePoolFundingContributorSql('ac')` as-is.
  - Fixture `bilateral_project_mapping.agresso_agreement_id` is now 0900. No 1267 appeared, so no coercion was added.
  - F01 renamed ("drops an OICR history that exists only on the version row").
  - Mutation reds re-observed: (12) `["PA","PB"]` vs `["PA"]`; (13) TIP-1302 vs TIP-1301.
- **Evidence re-run (Leader inline): VERIFIED.**
  - Integration `Tests: 15 passed`; unit 4; eslint 0; build 0; grep INSERT|UPDATE|DELETE → 0.
  - `grep COLLATE` → only the monitor cast (`pi-digest.repository.ts:140`).
- **Attempt 3 review:** both lens Reviewers resumed.
- **Attempt 3 — Reviewer verdicts: PASS (both lenses).**
  - Lens B (test evidence): the attempt-2 issue is fixed. Every join's fixture collation matches the Dev facts. No regression in the a2→a3 delta. Harness and Done-when items are met.
  - Lens A (SQL semantics): the issue is fixed. Only the monitor cast remains. Q1–Q6 are byte-identical to the attempt-2 state it had already cleared.
  - ADVISORY (recorded, non-gating):
    - No fixture seeds a `bilateral_project_mapping` row, so the mapping-only branch of the pool predicate never yields a match. The collation is still checked at parse time.
    - **[T-03 forward pointer]** `new_in_period` defaults to 0 from Q1, otherwise `projects_without_results` undercounts.
    - Performance: run EXPLAIN on Dev before child 3 schedules the batch.
    - Mutations 3, 5, 6, 7 and 10 are not observed (predictions only).
    - F02 has no reverse unit; F09's bilateral branch is asserted only as `[]`.
- **Final status T-02: PASS** · 2026-11-25 · Implementer attempts: 3 (FAIL, FAIL, PASS).
  - files changed: `src/domain/entities/pi-digest/repositories/pi-digest.repository.ts`, `test/pi-digest.integration-spec.ts` (1764 lines in total).
  - **Requirements covered:** R-PDG-001 (SQL half), R-PDG-002, R-PDG-003, R-PDG-004 (incl. the TIP scenario), R-PDG-005 (SQL counters), R-PDG-006, R-PDG-008 (SQL half), NFR-PDG-002.
  - **Mutation reds quoted (Done when needs six):** (1), (2), (4), (8), (12), (13), plus F11's collation red and F15's GROUP BY red.
  - **decisions made:**
    - Parallel lens review (effort xhigh). Effort ceiling held at xhigh on every rework.
    - Implementer deviations accepted by Reviewer A: the staff tie-break (`carnet` is the primary key), and `MAX(is_synced_to_prms)` ≡ EXISTS.
    - F01's version copy is an OICR row, so the live-id predicate stays discriminating under C-4.
  - **issues encountered:** twice the Implementer derived a collation from migration text or the scratch default instead of measuring it on Dev, and shaped production SQL around the resulting fixture error. The Leader's read-only Dev measurement settled it both times. (Kaizen candidate: a brief that asks for "real collations" must carry the measured values, not the instruction alone.)
  - **spawns:** implementer(grok-4.7-xhigh) ×3 messages, not reported by host, ended complete; reviewer(claude, SQL lens) ×3 and reviewer(claude, test lens) ×3, not reported by host, ended fail, fail, pass.
  - **Budget running totals:** tasks 2/5 · **LOC 2111 / ≈1,500 (EXCEEDED)** · review rounds 7 (T-01 1 + T-02 3 rounds × 2 lenses = 6 verdicts) / ≈8. **Budget tripwire fired; stop and escalate before T-03.**

## Budget Tripwire: after T-02 (2026-11-25)

- **Actual:** 2,111 LOC at 2 of 5 tasks, against ≈1,500 for the whole spec; 7 review rounds of ≈8.
- **Cause:** the T-02 integration suite (1,109 lines, 15 cases with full TEMPORARY-table fixtures, as the task requires), plus 3 attempts × 2 parallel lenses.
- **Owner decision (AskUserQuestion):** *Continue, re-estimated.*
- **Execute-time spec edits:**
  - design §15 LOC → ≈3,100 and review rounds → ≈13, annotated beside the originals;
  - the tasks.md header budget line likewise.
- Not logged as `auto-approved`.

### T-03 — Assembler: rows → payloads (pure)

- **Started:** 2026-11-25 · Implementer Grok `grok-4.7-high` (Cursor, fresh worker, dispatch `ctx_4567633fffc4`), effort high. Skills: `tdd`, `nestjs-expert`.
- **Forward pointer carried into the brief (copied):** Q6 returns no row for a project with zero live results, so the assembler defaults the counters to 0 from Q1. A fixture unit plus its red are required.
- **Brief deviation:** the task text is given by pointer to the tasks.md T-03 section (read verbatim at source).
- **Attempt 1 — Implementer report:** `STATUS: COMPLETE`.
  - files: `assembler/pi-digest.assembler.ts`, `assembler/pi-digest.assembler.spec.ts`. 9 units.
  - Reds quoted, then reverted:
    - (1) zero-delegate clause removed → `Expected: false / Received: true` (`expect(foundNia.no_activity).toBe(false)`, `:523`)
    - (2) inactive projects in pending → `projects_without_delegate` received `[{A11-QUIET}]` vs `[]` (`:342`)
    - (3) dedup removed → second `approved` STAR-1401 event present (`:831`)
    - (4) `?? 0` default removed → C17-MISS missing from `projects_without_results` (`:1162`)
  - Assumptions: empty Q1 → `[]` (the 404 belongs to T-04); null title/indicator/at → `''`; Q6 is not an activity signal; the first row per carnet fixes identity; `projects_without_results` = every Q1 project with `new_in_period` 0.
  - KZ-017: these checks cannot see the SQL, the 404, or `test/`.
- **Evidence re-run (Leader inline): VERIFIED.** `npx jest src/domain/entities/pi-digest --silent` → 2 suites, 13 passed; eslint 0; build 0.
- **Review:** single conformance Reviewer, lens checklist (effort high).
- **Reviewer (Claude `akili-reviewer`, opus): PASS.**
  - Every rule checked against design §5, DD-8, DD-11, DD-12, DD-13 and R-PDG-001, 002, 004, 005, 006, 007.
  - The forward pointer is honored: `?? 0`, the C17 fixture and its red.
  - Fixtures are discriminating and assert content. Issues: none.
  - ADVISORY (recorded, non-gating):
    - null `at` → `''` is not ISO 8601. It is unreachable today, because Q2–Q5 filter `at` into the period. If it ever becomes reachable, drop the row or throw.
    - The `projectIsActive` filters on update rows are redundant by construction. Only `projects_without_delegate` and `new_projects` carry the BUT; a comment would protect that.
    - PI identity depends on input order, which is safe because Q1 is deterministic.
    - `result_events` is in first-seen order, not chronological. **[T-04/child 2 note]** sort it there if a rendering order is needed.
    - O(projects × rows), which is negligible.
- **Final status T-03: PASS** · 2026-11-25 · 1 attempt.
  - files: assembler + spec (1748 lines).
  - Requirements covered: R-PDG-001 (grouping, empty → no payload), 002 (`delegate_changes_in_period`), 004 (dedup backstop), 005 (all counters + BUT), 006 (`projects_without_delegate` + AND IT MUST), 007.
  - decisions made: effort raised from the medium default to high (business rules).
  - **spawns:** implementer(grok-4.7-high) not reported by host, ended complete; reviewer(claude) not reported by host, ended complete.
  - **Budget running totals:** tasks 3/5 · **LOC 3,859 / ≈3,100 (re-estimate EXCEEDED)** · review rounds 8 / ≈13. T-03 came to 1,748 lines against ≈450 estimated (the spec alone is about 1,300 lines of fixtures). **Second budget tripwire: stop and escalate before T-04.**

## Budget Tripwire: after T-03 (2026-11-25)

- **Actual:** 3,859 LOC at 3 of 5 tasks, against the ≈3,100 re-estimate; 8 review rounds of ≈13.
- **Cause:** T-03 came to 1,748 lines against ≈450 estimated (376 production + 1,372 test). The spec's KZ-004 fixture rule (two PIs, three or more discriminating projects per case) drives the test size; production code is about 1,000 lines in total.
- **Owner decision (AskUserQuestion):** *Continue, re-estimated* at the same quality.
- **Execute-time spec edits:** design §15 → ≈4,900 LOC and ≈15 rounds; the tasks.md header likewise.
- Not logged as `auto-approved`.

### T-04 — Service, endpoint and module registration

- **Started:** 2026-11-25 · Implementer Grok `grok-4.7-high` (Cursor, fresh worker, dispatch `ctx_04b3c8cca62c`), effort high. Skills: `nestjs-expert`, `api-design-principles`, `error-handling-patterns`, `tdd`.
- **Forward pointers carried into the brief (copied, from the T-01 Reviewer):** a per-controller ValidationPipe plus a 400 test for a missing carnet; one behavior for empty-string bounds, with a test; offset-less ISO / UTC (reject preferred). All three sit inside R-PDG-010 400 scope, so they add no new scope.
- **Brief deviation:** the task text is given by pointer to the tasks.md T-04 section (read verbatim at source).
- **Attempt 1 — Implementer report:** `STATUS: COMPLETE`.
  - Consumer grep before the edits (18 hits):
    - `test/pooled-funding-monitor.e2e-spec.ts:22,780,781`
    - `entities.module.spec.ts`: membership of 3 modules and the boot order; it does not pin the full list, so it was not updated
    - `impersonation.routes.spec.ts:7,60`
  - files: service, controller and module; service and controller each with a spec (no module spec: registration is proven by the e2e registration red; corrected at validation 2026-11-27); `test/pi-digest.e2e-spec.ts`; `entities.module.ts` and `main.routes.ts` (one import each); `dto/pi-digest-preview.query.dto.ts` (forward pointer 3).
  - Reds quoted (reverted):
    - registration removed → e2e `Expected: 200 / Received: 404` (`Cannot GET /api/pi-digest/preview?carnet=C12345`)
    - `@Roles` removed → `Expected: 403 / Received: 200`
    - ValidationPipe removed → `Expected: 400 / Received: 200`
    - per-PI loop → `Expected number of calls: 7 / Received: 351`
    - CurrentUserUtil read → `Rejected to value: [Error: CurrentUserUtil accessed without a request]`
  - Forward pointers:
    - (1) the pipe sits on the handler, with a 400 test for a missing carnet;
    - (2) `?start=&end=` → 400 via the pipe;
    - (3) offset-less date-times are rejected (`@IsISO8601({strict:true})` + `@Matches(Z|±hh:mm)`).
  - KZ-017: the controller spec uses `/api/preview` (no RouterModule); only the e2e proves the mounted path. Swagger is asserted from source. The e2e spies on the repository, so it does not exercise the SQL.
- **Evidence re-run (Leader inline): VERIFIED.**
  - Unit (pi-digest + entities.module.spec + routes + impersonation.routes.spec) → 7 suites, 40 passed.
  - `npm run test:e2e -- pi-digest` → 4 passed.
  - eslint 0; build 0.
- **Review:** single conformance Reviewer, lens checklist with the security lens weighted (override f, auth surface).
- **Reviewer (Claude `akili-reviewer`, opus, security lens weighted): PASS.**
  - Covers R-PDG-010 (all scenarios), R-PDG-008, R-PDG-001 (404), NFR-PDG-001 (query count), NFR-PDG-003. P-14 is closed: the e2e boots the real AppModule.
  - 403 comes from RolesGuard and 401 earlier from JwtMiddleware. The guard runs before the pipe, so validation details are not leaked.
  - The route is unversioned, and `/api/v1` → 404 is asserted.
  - All three forward pointers are honored. Issues: none.
  - ADVISORY (recorded, non-gating):
    - `forbidNonWhitelisted` sends extra params (`_=1`) to 400. That is acceptable for an admin endpoint.
    - A whitespace-only carnet passes `@IsNotEmpty` and ends in a 404; harmless.
    - `Promise.all` takes up to 7 pool connections per call. **[T-05 / child 3 note]** keep this in mind when scheduling.
    - The `@ApiQuery` descriptions duplicate the DTO metadata.
    - Bookkeeping: the reds and the consumer grep must be quoted in execution.md. They already are, in the attempt-1 entry above, which was written after the diff was taken.
- **Final status T-04: PASS** · 2026-11-25 · 1 attempt.
  - files: service, controller, module, specs, e2e, `entities.module.ts` and `main.routes.ts` registration, preview query DTO (701 lines).
  - Requirements covered: R-PDG-001 (404), R-PDG-008, R-PDG-010, NFR-PDG-001 (query-count half), NFR-PDG-003.
  - **spawns:** implementer(grok-4.7-high) not reported by host, ended complete; reviewer(claude) not reported by host, ended complete.
  - **Budget running totals:** tasks 4/5 · LOC 4560 / ≈4,900 · review rounds 9 / ≈15.

## Constitution Impact: T-04

- **Module created:** `server/researchindicators/src/domain/entities/pi-digest/` (new public endpoint `GET /api/pi-digest/preview`, SYSTEM_ADMIN).
- **Child guide:** none needed. The module follows the existing entity-module conventions in `server/researchindicators/src/CLAUDE.md`. A one-line index mention can be added at archive.
- **Parent `## Module Guides`:** no change (there is no new package).
- **CodeGraph re-index:** pending (`/akili-archive`).

### T-05 — Dev verification (HITL), batch timing and full gates

- **Status: in progress** · 2026-11-27 · no worker dispatched (evidence collection, no code).
- **Candidate selection (Leader, read-only on Dev, `SET SESSION TRANSACTION READ ONLY` + SELECT only, connection charset `utf8mb4_0900_ai_ci` as in `orm.config.ts`).**
  - Ad-hoc SELECTs mirroring Q2–Q7 were run with `since 2026-10-28` to find PIs with activity. Dev `NOW()` = `2026-11-27 17:24:16` (UTC).
  - Candidates handed to the owner, with the expected content per window:
    - `13722` (Wuletawu Abera Worku; 6 projects, 1 active delegate), `[2026-11-09T00:00:00Z, 2026-11-11T00:00:00Z)`: 1 delegate assign (11-09), 2 approved (11-09/10), 1 PRMS accepted (11-09).
    - `10748` (María Fernanda Álvarez Vargas; 42 projects, 3 active delegates), `[2026-10-27T00:00:00Z, 2026-11-12T00:00:00Z)`: 3 delegate assigns (11-09), 1 TIP completion and 2 PRMS accepted (10-28), 3 new STAR results (11-11).
    - `BIO101706` (Riina Jalonen; 8 projects), `[2026-11-10T00:00:00Z, 2026-11-19T00:00:00Z)`: 3 approved, 3 PRMS accepted, 3 new results, 7 pending approval (period-independent).
    - No-activity control: `13722`, `[2026-11-01T00:00:00Z, 2026-11-02T00:00:00Z)`.
  - **Finding [child 3 note]:** the Q5 PRMS join (`prmsExternalReferenceSql` vs `result_prms_sync_log.external_reference`) raised `Illegal mix of collations (utf8mb4_0900_ai_ci,IMPLICIT) and (utf8mb4_bin,NONE) for operation '='` on a mysql2 connection with the default charset. It ran clean with `charset: 'utf8mb4_0900_ai_ci'`, which `orm.config.ts:60` already sets. The endpoint is not affected. The child 3 batch job must run through the application DataSource, never a separately configured connection.
- **HITL (owner, Dev, server run natively):** the owner called the preview for the candidates above and compared it with the data handed over (delegate history, approvals, PRMS sync, pending approval). Owner's observation, verbatim: *"si esta funcionando revisando esos datos"* ("yes, it works, checking those data"). The fields compared are the ones the candidate list names: delegate history, approved events, synced-to-PRMS events, new results, pending approval. The owner did not itemise a mismatch.
- **Full gates (Leader inline, no worker active, 2026-11-27):**
  - `npm test -- --silent` → `Test Suites: 467 passed, 467 total` · `Tests: 4917 passed, 4917 total`.
  - `npm run build` → exit 0.
  - `npx eslint src/domain/entities/pi-digest` → exit 0.
  - `npm run test:e2e` → **NOT GREEN, environmental.** `Test Suites: 6 failed, 1 skipped, 2 passed` · `Tests: 27 failed, 20 skipped, 26 passed`. Failing suites: `pooled-funding-monitor.e2e-spec.ts`, `results-ai-formalize-bulk.e2e-spec.ts`, `prms-sync.e2e-spec.ts`, `pi-digest.e2e-spec.ts`, `pooled-funding-monitor.app-boot.e2e-spec.ts`, `prms-webhook.e2e-spec.ts`. Cause, verbatim: `[TypeOrmModule] Unable to connect to the database. Retrying (1)...` / `Error: connect ECONNREFUSED 127.0.0.1:3307`. The scratch MySQL container is down because the Docker daemon is not running (`failed to connect to the docker API at unix:///Users/pelitos/.docker/run/docker.sock`). Must be re-run with the container up.
  - `npm run test:integration` → **not run**, same blocker (scratch container on 3307).
- **Gates re-run with Docker up (2026-11-27, no worker active; scratch container recreated by `npm run compose:test:up`, `mysqld is alive`):**
  - `npm run test:e2e` → `Test Suites: 4 failed, 1 skipped, 4 passed` · `Tests: 32 failed, 20 skipped, 40 passed`. **`PASS test/pi-digest.e2e-spec.ts`.** Failing: `pooled-funding-monitor.e2e-spec.ts`, `pooled-funding-monitor.app-boot.e2e-spec.ts`, `results-ai-formalize-bulk.e2e-spec.ts`, `prms-sync.e2e-spec.ts`.
  - `PID_MYSQL_PASSWORD=… PFM_MYSQL_PASSWORD=… npm run test:integration` → `Test Suites: 5 failed, 4 passed` · `Tests: 52 failed, 47 passed`. **`PASS test/pi-digest.integration-spec.ts`** (also `pi-delegates-auth-sql`, `tip-prms-push`, `prms-platform-identity`). Failing: `tip-versioning`, `pooled-funding-monitor`, `result-prms-sync-claim-concurrency`, `result-prms-sync-log-outcome`, `bilateral-primary-contributing-sp`.
  - **Classification: pre-existing environment state, outside this spec.** The failures sit in suites this branch does not touch. The branch server diff is only `pi-digest/**`, `entities.module.ts` (+2) and `main.routes.ts` (+5), 4,555 insertions. The scratch schema is not empty. Verbatim guards: `Refusing to run: ari_scratch_test.results holds 21646 rows - not a disposable, schema-only database.` and `TIP rows exist in result_prms_sync_log`. Other errors seen: `Unknown column 'result_id' in 'where clause'`, `Cannot read properties of undefined (reading 'query')`. The scratch data was left untouched (it is not this task's to drop). Root cause per suite not investigated (KZ-017: this classification cannot prove those suites green on a clean scratch).
  - **Risk observed [out of scope, for the owner]:** `test/pi-delegates.e2e-spec.ts` boots AppModule on `ARI_MYSQL_*` (the shared Dev DB) and POSTs `/api/pi-delegates`. The log shows `QueryFailedError: Cannot add or update a child row: a foreign key constraint fails (\`alliancereportingdb\`.\`pi_delegates\`, CONSTRAINT \`FK_pi_delegates_project_id\` ...)`, so the insert reached Dev and the FK refused it. Read-only check on Dev afterwards: `pi_delegates` and `pi_delegate_history` have 0 rows since 2026-11-20 and 0 rows with `created_by` 800000–800099. Nothing was written. The suite should be retargeted to the scratch schema the way `pooled-funding-monitor.app-boot.e2e-spec.ts` is.
- **Timing (3× `aggregateAll` on Dev), owner OK 2026-11-27 ("ok solo lectura").**
  - Implementer: Grok `grok-4.7-high` (dispatch `ctx_42b1ce847034`), STATUS: COMPLETE.
  - Script (uncommitted, scratchpad): `timing/aggregate-all-timing.js`. It builds the shipped `dist` `PiDigestRepository` and `PiDigestService` by hand (no AppModule boot) on a TypeORM DataSource with `charset: 'utf8mb4_0900_ai_ci'`.
  - READ ONLY proof: each pooled connection runs `SET SESSION TRANSACTION READ ONLY` before use, and `@@session.transaction_read_only` = `1`. The probe `INSERT INTO pi_delegates (project_id) VALUES ('x')` failed with errno `1792` `ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION`.
  - Reporting year: a stub returning 2026, read by SELECT from `app_config` `ARI_PRMS_SYNC` (stored `simple_value` "2026"). The real resolver needs the AppConfig entity, which `entities: []` does not register.
  - Period: weekly `[2026-11-20T00:00:00Z, 2026-11-27T00:00:00Z)`.
  - Implementer runs: 6292.03 / 6466.27 / 6192.44 ms · pi_count 304 · active 304 · projects 2219 · mean 6316.91 ms · spread 2.36%.
  - **Evidence re-run (Leader inline, after the worker reported): VERIFIED.** Same proof (`errno 1792`). Runs: 5965.92 / 5801.22 / 6192.28 ms · pi_count 304 · projects 2219 · mean 5986.47 ms · spread 3.44% (< 50%: valid evidence).
  - KZ-017: this cannot reach Dev load from other clients, VPN round-trip variance, or the real resolver's TypeORM read.
  - **Product note [child 2]:** 304/304 PIs have `no_activity = false`. The spec's rule makes a zero-delegate project, or any pending item, count as activity (R-PDG-006 AND IT MUST, R-PDG-007). So in practice the "no activity" version of the email will almost never be sent. Raise this with OQ-7 when the email layout is decided.
- **Family manifest row 1:** `pending` → `active` (validate pending). `done` requires `/akili-test`.
- **Review:** `checklist` (evidence collection, no code in the repo). REVIEW_SKIPPED. Review intensity is met: the diff is docs only, and every number above was re-run by the Leader (VERIFIED). No Reviewer was owed.
- **Final status T-05: PASS (REVIEW_SKIPPED, evidence VERIFIED)** · 2026-11-27 · 1 attempt.
  - Requirements covered: R-PDG-001…007 real-data correctness (HITL); NFR-PDG-001 timing half.
  - **spawns:** implementer(grok-4.7-high) not reported by host, ended complete.
  - **Budget running totals:** tasks 5/5 · LOC 4555 (branch server diff, `git diff --stat` 2026-11-27; the 4560 running total was a rounding of per-task counts) / ≈4,900 · review rounds 9 / ≈15.

## Validation Remediation (2026-11-27)

Source: `validation-report.md` §11. The owner chose option A (fix everything).

- **Remediation 1: four integration fixtures (test only).**
  - Implementer: Grok `grok-4.7-high` (dispatch `ctx_9c31fdffe784`), STATUS: COMPLETE. Files: `test/pi-digest.integration-spec.ts` (+163/−1). The `prmsHistory` helper now accepts `decidedAt` and `occurredAt` separately.
  - F16 covers the Q7 bilateral `REJECTED` branch plus the APPROVED-after-REJECTED case. F17 covers Q3 `oicr_approved`. F18 covers a Q2 revoke with `actor_name`. F19 covers a Q1 PI without a STAR account (`sec_user_id` null).
  - Reds on the shipped SQL, observed and reverted:
    - (16) drop the REJECTED OR-branch → F16 `Expected [STAR-1601…] / Received []`.
    - (17) `IN (6, 10)` → `IN (6)` → F17 `Expected [oicr_approved STAR-1701] / Received []`. The first attempt, `WHEN 10`→`WHEN 99`, threw `Unexpected PI digest event "null"` instead of failing an assertion.
    - (18) actor path set to `delegate_user_id` → `"Actor Alpha"` vs `"Delegate Delta"`.
    - (19) `LEFT JOIN sec_users` → INNER → F19 `Expected [C19 row] / Received []`.
    - `git diff --stat src/` is empty: no production change.
  - **Evidence re-run (Leader inline): VERIFIED.** `npm run test:integration -- pi-digest` → 19 passed. eslint 0. `tsc --noEmit` 0.
  - **Reviewer (Claude `akili-reviewer`, opus): PASS.** Each fixture discriminates its clause, the seeded rows meet the pool predicate the normal way, and there are no production edits.
  - ADVISORY, recorded and not gating; both worked out on paper by the reviewer, not run:
    - F16's APPROVED-after-REJECTED half catches an order by `decided_at` alone. It does not catch `ORDER BY occurred_at` or `ORDER BY id`. Fix: give REJECTED the later `occurred_at` and APPROVED the lower id.
    - No decoy rows test the correlated filters (non-CORRELATED, inactive, duplicate, other year). That SQL is copied from the monitor, so the monitor's own suite is where to test it.
- **Remediations 2–5 (Leader, documents):**
  - The `result_knowledge_products` and `bilateral_project_mapping` tables were added to the read sets in requirements §6 and design §3.
  - design §5 Q1 now describes the LATERAL tie-break. Forward sweep for "lowest staff id": 0 other hits.
  - tasks.md: header status set to done; T-02 fixtures 15–19 listed; §3 coverage updated.
  - execution.md: Document Control budget updated, T-04 module-spec claim corrected, LOC reconciled.
