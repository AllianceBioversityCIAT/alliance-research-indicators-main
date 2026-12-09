# Kaizen Entry — changes/kpi-reporting-year

## Document Control

| Field | Value |
|---|---|
| Spec Path | `changes/kpi-reporting-year` |
| Date | 2026-12-09 |
| Branch | institutional-kpis |
| Archive Run | 1 |
| Approval Mode | gated (owner's standing direction: continue until FATAL_FAIL or a tripwire) |

## Metrics

| Signal | Value | Source |
|---|---|---|
| Tasks executed | 5 | tasks.md |
| Reviewer FAIL rework attempts | 0 | execution.md §3 |
| HALTs / FATAL_FAILs | 0 | execution.md |
| Pivots | 0 | execution.md |
| PRODUCT_BUGs | n/a (no test-report.md) | — |
| Judgment-day severe findings | 1 (J-1, reactive-forms `[disabled]` overwrite), fixed in design before execution | judgment.md |
| Budget | ≈ 2,100 LOC vs ~550 (≈ 3.8×), ~70 % tests; tripwire fired twice (after T-02 and T-03) | execution.md T-02, T-03 tripwire decisions |
| Validation FAIL / WARN | 0 / 6 (2 doc fixes applied at validation) | validation-report.md |
| Tasks closed under `REVIEW_WAIVED` | 0 | execution.md |
| Tasks closed under `REVIEW_SKIPPED` | 0 | execution.md |
| Escaped defects (§3) | 0 | validation-report.md |

## Lessons

Not a clean run, because the budget tripwire fired twice. No new lesson was distilled. The only root cause, a LOC budget that ignores the test volume the tasks mandate, is already a lesson, so it is recorded as a recurrence (P1).

## Noted, not a lesson

- **A doc edit promised "at archive" had no owner.** Requirements §8 and proposal §2 said `family.md` F-4 "is amended at archive", but no task owned it and `/akili-archive` has no step that reads such promises. Validation caught it (W-2). This is the first occurrence; it feeds the recurrence check.
- **The design named a token pair that does not exist.** Design §7.2 cited the "success bg/fg pair used by the KPI SMT badge". The pair did not exist, so the implementer chose `--ac-green-100/700` (execution.md T-04 *Decisions*). It was a premise with no ledger row, and it had no consequence.
- **A guard placed inside the transaction holds a second pool connection.** The resolver reads through `DataSource` inside the write transaction. Both T-03 lens reviewers flagged it; it is theoretical. Watch for it in child 5.
- Judgment day worked as intended: J-1 was found at design time and confirmed empirically by T-05's red (a).

## Pending Items

### P1

| Field | Value |
|---|---|
| Kind | digest-update |
| Target | KZ-changes--control-lists-global-scope-3 |
| Edit | Recurrence (changes/kpi-reporting-year): ~550 LOC estimate vs ≈ 2,100 actual (≈ 3.8×), ~70 % tests (per-path falsifiers + real-MySQL integration at the RY boundary mandated by requirements §7); tripwire fired twice. Add as a source; merge with the institutional-indicators P4 recurrence on the same ID. |
| Severity | Low |
| Status | pending |
