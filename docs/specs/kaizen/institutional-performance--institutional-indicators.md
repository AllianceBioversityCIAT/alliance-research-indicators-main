# Kaizen Entry — institutional-performance/institutional-indicators

## Document Control

| Field | Value |
|---|---|
| Spec Path | `institutional-performance/institutional-indicators` |
| Date | 2026-12-09 |
| Branch | institutional-kpis |
| Archive Run | 1 |
| Approval Mode | gated (owner's standing direction: autonomous until FATAL_FAIL) |

## Metrics

| Signal | Value | Source |
|---|---|---|
| Tasks executed | 18 | tasks.md |
| Reviewer FAIL rework attempts | 7 (T-01, T-07, T-08, T-09, T-11, T-12, T-13 — one each) | execution.md task headings |
| HALTs / FATAL_FAILs | 0 | execution.md |
| Pivots | 0 | execution.md |
| PRODUCT_BUGs | n/a (no test-report.md) | — |
| Judgment-day severe findings | recorded in judgment.md (design r3 APPROVED) | judgment.md |
| Defects found after Reviewer PASS | 21 layout errors (visual review 2026-12-02) + 4 QA fixes (2026-12-07) | visual-review-2026-12-02.md §F; execution.md 2026-12-07 entries |
| Budget | ≈ 27,000 LOC vs 6,500 estimate (≈ 4×); tripwire raised at T-04, T-07, T-17 | execution.md budget notes |
| Validation FAIL / WARN | 0 / 6 requirement WARN + 3 design WARN + 4 figure WARN | validation-report.md |
| Tasks closed under `REVIEW_WAIVED` | 0 | execution.md |
| Tasks closed under `REVIEW_SKIPPED` | 0 (the R-KPI-007 amendment closed without a Reviewer and without a record — see Noted) | execution.md |
| Escaped defects (§3) | 0 against a `REVIEW_SKIPPED` record | — |

## Lessons

- **KZ-institutional-performance--institutional-indicators-1 — Layout fidelity was owned only by the end-of-spec HITL, so 21 layout errors passed four client Reviewers.** (Product + Methodology, Medium)
  - Root cause: tasks.md assigned the *layout fidelity* defect class to T-18 alone. The client tasks (T-14…T-17) were reviewed on the diff, and the reference in the brief was PNG screenshots of the mock, not the interactive mock. No Reviewer could see the rendered page, so the first rendered comparison came after all four PASSes.
  - Evidence: execution.md §1.4 and "Visual rework after the 2026-12-02 mock validation" (21 real errors, 3 rework batches); visual-review-2026-12-02.md §F; tasks.md T-18 *Requirements* line ("defect classes *layout fidelity*").
  - Standardization: → P1 (local) and P2 (upstream).

## Noted, not a lesson

- Seven tasks needed a second attempt, each for a different finding. No shared root cause was found.
- The R-KPI-007 amendment (2026-12-07) closed without a Reviewer and without a `REVIEW_SKIPPED` record ("small, single-purpose UI change"). It caused no escaped defect, but the gap is invisible to metrics. Feeds the recurrence check.
- The T-12 Dev pre-check result was never recorded; this was mitigated by seeing 72 seeded KPIs live at T-18.
- Ten foreign integration suites and four e2e suites fail on the local scratch DB (`PID_MYSQL_PASSWORD` unset, `Unknown column 'result_id'`). The scratch environment is not fully provisioned for the full integration config.
- Two root causes recurred, recorded as digest updates P3 and P4:
  - owner amendments leaving dependent figures stale
  - a LOC budget sized without the test volume

## Pending Items

### P1

| Field | Value |
|---|---|
| Kind | standardization |
| Target | `docs/specs/general-setup/task.md` |
| Edit | A client task that renders a screen with a mockup owns a rendered comparison against the **interactive** mock source (not screenshots) before its Reviewer PASS; the end-of-spec HITL confirms fidelity, it does not discover it. |
| Severity | Medium |
| Status | pending |

### P2

| Field | Value |
|---|---|
| Kind | upstream |
| Target | methodology |
| Edit | `/akili-specify` defect-class rule: a *layout fidelity* class must be owned by each UI task (rendered check against the interactive design source), never only by a closing HITL task — a diff-only Reviewer cannot see rendering. |
| Severity | Medium |
| Status | pending |

### P3

| Field | Value |
|---|---|
| Kind | digest-update |
| Target | KZ-institutional-performance--strategy-framework-1 |
| Edit | Recurrence (institutional-indicators): owner amendments (migration `…0003` → `…0005`, KPI-017/018 without targets, 72 seeded KPIs, KPI-035/036/037 without an objective) updated the cited site but left dependent figures in design §10/§11, the tasks.md done definition, C-11/P-23 and R-KPI-022 AC.1 stale; validation found 4 figure WARNs. Raise severity to Medium. |
| Severity | Medium |
| Status | pending |

### P4

| Field | Value |
|---|---|
| Kind | digest-update |
| Target | KZ-changes--control-lists-global-scope-3 |
| Edit | Recurrence (institutional-indicators): 6,500 LOC estimate vs ≈ 27,000 actual (≈ 4×), mostly tests and real-MySQL integration suites; tripwire fired three times. Add as a source. |
| Severity | Low |
| Status | pending |

### P5

| Field | Value |
|---|---|
| Kind | factual-sweep |
| Target | root `CLAUDE.md` §4.2 (line "Design tokens") |
| Edit | Replace "Light + dark via PrimeNG Aura." with "Light theme via PrimeNG Aura; a dark preset is configured (`darkModeSelector: '.dark-mode'`) but no UI applies it — `DarkModeService` is injected in the navbar and never called." |
| Severity | Low |
| Status | pending |
