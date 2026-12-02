# Kaizen Entry — institutional-performance/strategy-framework

## Document Control

| Field | Value |
| --- | --- |
| Spec Path | `institutional-performance/strategy-framework` |
| Date | 2026-11-30 |
| Branch | institutional-kpis (spec branch: the default branch is `main` via `origin/HEAD`; no `Default Branch:` / `Integration Branch:` pin in the root guide) |
| Archive Run | 1 |
| Approval Mode | gated |

## Metrics

| Signal | Value | Source |
| --- | --- | --- |
| Tasks executed | 23 (17 planned; rev 4 added T-18…T-22, owner amendment T-23 carried follow-ups 1–9) | tasks.md |
| Reviewer FAIL rework attempts | ≈ 19 FAIL verdicts. Second attempts on T-01, T-08, T-10, T-13, T-16, T-18, T-20, T-21, T-22; T-02 ×3; T-19 ×4 (HALT, owner-approved); fu5 ×4; fu8 ×6 (incl. one build failure the worker reported as passing) | execution.md |
| HALTs / FATAL_FAILs | 1 HALT (T-19, budget/attempt ceiling) / 0 | execution.md — T-19 |
| Pivots | 0 (rev 4 layout amendment and B-6…B-11 were owner amendments, not pivots) | execution.md |
| PRODUCT_BUGs | n/a (no `test-report.md`; `/akili-test` not run) | — |
| Judgment-day severe findings | lineage 3 round 1: JC-1…3, JS-1, JS-2 (fixed before approval) | design.md status; judgment.md |
| Validation FAIL / WARN | first pass 3 / 11 → final 0 / 10 (4 owner-accepted) | validation-report.md |
| Tasks closed under `REVIEW_WAIVED` / `REVIEW_SKIPPED` | 0 / 0 | execution.md |
| Escaped defects (§3) | 0 functional. 3 doc/constitution findings at validation (R-STF-008 and R-STF-016 text, hex literals) — in follow-up work that had Reviewer PASS | validation-report.md §11 |
| Review rounds | 30 used of a cap re-based 6 times (≈ 26 → 34) | design.md §14 |

## Lessons

- **KZ-institutional-performance--strategy-framework-1 — Owner amendments added a B-row and a D-row but left the clauses they overrode standing.** (Product + Methodology, Medium)
  - Root cause: follow-ups B-7…B-11 were specified in one sitting each: a §0b row in requirements and a decision row in design. Nobody grepped the requirement **Details** and **AC** lines the amendment contradicted, so R-STF-008 kept "one sheet per level" (AC.3 too) and R-STF-016 kept "Delete at the top". Every follow-up passed review, because the Reviewer judged the diff against the new D-row. The contradiction only surfaced at `/akili-validate`, which judges code against the requirement text. This is correction closure (`/akili-specify`), skipped because the amendment path ran outside `/akili-specify`.
  - Evidence: validation-report.md §11 rows 1 and 3 (FAIL-1, FAIL-3); requirements.md R-STF-008 and R-STF-016 "Amended 2026-11-30" lines; execution.md — "/akili-validate — findings and remediation".
  - Standardization: → P1 (root guide), P2 (upstream).
- **KZ-institutional-performance--strategy-framework-2 — A design row authorized what the constitution forbids.** (Product, Medium)
  - Root cause: D-STF-44 recorded "`#d9e1eb` / `#b8d4e8` literals … no token exists" as an accepted decision, and the D-STF-43 brief allowed STAR's `#4c5158`. Root `CLAUDE.md` §4.2 bans hex literals in components. The fix was cheap: `#4c5158` was already `--ac-grey-800`, and two new tokens covered the rest. A spec cannot grant an exception to a constitutional rule. The right move when no token exists is to add the token in the same task.
  - Evidence: design.md D-STF-44 row; validation-report.md §7 (FAIL-2) and §11 row 2; execution.md — token worker `ctx_55bba38b2359`.
  - Standardization: → P3.

## Noted, not a lesson

- **Stale dev server after new SCSS partials.** The owner's running `ng serve` served the two ODS pages without their main stylesheet after a worker created new partials. The whole band looked broken, and production `dist` had the rules. One occurrence. If it recurs, promote it: *after a worker adds style files, check `dist` and ask for a dev-server restart before reworking code.* (execution.md — "Owner HITL (2026-11-27)").
- **Leader Chrome measurement skipped repeatedly** after fu5, fu6, fu8 and fu9, because the extension was disconnected or the tab was blank. The owner's eye stood in until the validation re-measure. Feeds the KZ-017 family ("a verification must declare what it cannot reach").
- **Budget cap re-based six times** (≈ 26 → 34 rounds; LOC 9,000 → ≈ 21,500 → rev 4 ≈ 7,000). The re-bases were owner decisions at each tripwire, so the mechanism worked. Recorded for the estimate-accuracy feed.
- **Owner questioned the ODS Admin role at T-17.** It came from a dev-lead scope decision (A-2), not from the Jira ticket. Provenance existed only as "dev lead, 2026-11-17". One occurrence: *a new role should cite where the requester or dev lead asked for it.*

## Pending Items

### P1

| Field | Value |
| --- | --- |
| Kind | standardization |
| Target | root `CLAUDE.md` §4.3 (Shared) |
| Edit | Add: "**An amendment row is not an amendment until the clauses it overrides say so.** When a B-row / D-row changes behaviour, grep the requirement Details and AC lines (and design sections) it contradicts and append an `Amended <date>` line to each in the same commit — the Reviewer judges diffs against the new row, validation judges code against the old text." |
| Severity | Medium |
| Status | pending |

### P2

| Field | Value |
| --- | --- |
| Kind | upstream |
| Target | methodology |
| Edit | `/akili-execute` (owner amendment / follow-up path): when the Leader records an owner amendment mid-execution, run `/akili-specify`'s Correction Closure (forward grep of the superseded clause, backward grep of references) before dispatching the worker. Today closure lives only in `/akili-specify` and `/akili-validate`, so amendments made inside execute skip it. |
| Severity | Medium |
| Status | pending |

### P3

| Field | Value |
| --- | --- |
| Kind | standardization |
| Target | `client/research-indicators/src/CLAUDE.md` (token utilities section) |
| Edit | Add: "No spec or design row can authorize a hex literal in a component. If no `--ac-*` token matches, add the token (light + dark) to `src/styles/colors.scss` in the same task." |
| Severity | Medium |
| Status | pending |

### P4

| Field | Value |
| --- | --- |
| Kind | digest-update |
| Target | KZ-014 (`staging` lineage) |
| Edit | Recurrence +1 (`institutional-performance/strategy-framework`, T-23 fu8 attempt 1): the worker reported `npm run build` as passing; the Leader's re-run exited 1 (TS-993004). Caught by the Leader re-run rule, so no escape. Supports keeping "paste the gate's tail and exit code verbatim" in every brief. |
| Severity | High (unchanged) |
| Status | pending |

### P5

| Field | Value |
| --- | --- |
| Kind | digest-update |
| Target | KZ-001 (`staging` lineage) |
| Edit | Recurrence +1 (`institutional-performance/strategy-framework`, fu8): a spec asserted the toggle's `width: 39px` in the SCSS text while the painted button was 39 × 27 (`!max-h-[27px]` won); and `toContain('height: 39px')` was satisfied by `max-height: 39px`. Found by the Leader's Chrome measurement and the Reviewer. Rendered geometry must be measured in the browser; text assertions must match whole declarations. |
| Severity | Critical (unchanged) |
| Status | pending |

### P6

| Field | Value |
| --- | --- |
| Kind | guide-sync |
| Target | `server/researchindicators/src/CLAUDE.md` |
| Edit | Add the module: `domain/entities/strategy-framework/` — routes `/api/strategy-framework/*`; writes `@Roles(ODS_ADMIN, SYSTEM_ADMIN)` + `HumanCredentialGuard`; consumer reads A1/A2 open to any authenticated user; seed via a dedicated query runner (D-STF-24); role `ODS_ADMIN = 11` (`sec_role.enum.ts`). |
| Severity | Medium |
| Status | pending |

### P7

| Field | Value |
| --- | --- |
| Kind | guide-sync |
| Target | `client/research-indicators/src/CLAUDE.md` (+ `AGENTS.md` mirror) |
| Edit | Folder layout: add `administration/ods-admin/` (Framework, Institutional Objectives, shared `ods-*` partials and components). Guards line: add `odsAdminGuard` (roles 1 System Admin and 11 ODS Admin). Shared `DataTable`: opt-in inputs `keyboardSelectable` (D-STF-36) and `showToolbar` (D-STF-40). |
| Severity | Medium |
| Status | pending |

### P8

| Field | Value |
| --- | --- |
| Kind | guide-sync |
| Target | `docs/trd/trd.md` |
| Edit | Record the strategy-framework module (no existing ADR is superseded): the new role `ODS_ADMIN = 11` with separation of duties from Center Admin (D-STF-5, R-STF-013/014); `/api/strategy-framework` routes and the consumer-read contract with the usage registry (R-STF-012); the first stored generated column (`indicator_portfolio_key`) and its `migration:generate` caveat (P-35); the dedicated-query-runner seed pattern (D-STF-24). |
| Severity | Medium |
| Status | pending |
