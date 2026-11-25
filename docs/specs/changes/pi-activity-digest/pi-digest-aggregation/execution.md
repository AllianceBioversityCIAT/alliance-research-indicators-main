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
| Budget (design §15) | 5 tasks · ≈ 1,500 LOC · ≈ 8 review rounds |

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
