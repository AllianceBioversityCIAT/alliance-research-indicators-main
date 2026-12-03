# Judgment Day — `changes/kpi-reporting-year` design

| Field | Value |
| --- | --- |
| Target | `design.md` sha1 `4eef2e8d` against `requirements.md` `d10da7fa` and `proposal.md` `27b5b1dd`, commit `23761aaf6` |
| Mode | judgment_day, two blind read-only judges (Sonnet; design authored on Opus) |
| Round | 0 (initial judgment) |
| Skills passed | nestjs-expert, angular-developer (named, optional) |
| Status | closed — APPROVED after round 1 |

## Frozen ledger

### Confirmed by both judges

| ID | Sev | Finding | Judges |
| --- | --- | --- | --- |
| J-1 | **severe** | §7.3 / D-KRY-5: `[disabled]` on a p-select bound by `formControlName` does not disable it. Forms calls `setDisabledState(false)` during `setUpControl`, which overwrites the input, and `FormControlName` only warns about a `[disabled]` attribute. So 4 of the 5 editor selects stay clickable. Fix: call `form.disable()` in read-only mode. Keep `[disabled]` only on the ngModel selects (editor `html:179`, `kpi-target-section.component.html:50`). The test clicks every p-select. | A-1, B-1 |
| J-2 | warn | The fieldset boundary is not stated. A fieldset around the whole `<form>` would also disable Close, History and the back button. | A-2, B-2 |
| J-3 | warn | "5 p-select" leaves out the 6th, `kpi-target-section.component.html:50`, along with the p-autoComplete and browse-dialog triggers of the unit picker and staff picker. | A-3, B-3 |
| J-4 | warn | There are two carry-forward buttons with different targets: the header targets `nextYear()`, and `empty-carry-forward` targets the selected year. The empty-state button must hide when `readOnly()`. | A-5, B-4 |
| J-5 | warn | Spec and constructor consumers are missing from §3 and the budget: the positional `new KpiReadService(`/`new KpiWriteService(` calls, the integration `toEqual` on the context, the module spec, the migration-spec convention, and the client `KpiContext` fixtures. Either make the client `phase` optional or list the fixture updates. | A-7, B-7, B-9 |
| J-6 | sugg | The phase goes stale after the reporting year changes until the context is reloaded. The 409 covers it. Add a line to §7.1, and optionally refetch on `year_read_only`. | A-10, B-11 |

### Contradiction (human decision)

| ID | Topic | Judge A | Judge B |
| --- | --- | --- | --- |
| X-1 | Resolver when the DB read fails | Throw, so the request fails with 500 (fail-closed: no write goes through without knowing the year) | Catch, warn and return null (fail-open, the same as "unset = today's behaviour") |

Both judges also say to trim the value before validating (B-8).

### Single-judge (suspect, not auto-fixed)

| ID | Sev | Finding | Architect re-run |
| --- | --- | --- | --- |
| B-6 | warn | The P-5 citation returns 24 files, not 9 | `grep -rln ReportingYearResolver server/researchindicators/src \| wc -l` → **24**; with `--exclude='*.spec.ts'` → **9**. The substance holds, the citation is imprecise. Fix the command text. |
| B-5 | warn | "Guard before anything else": the deadline length check (400) runs before the transaction | — |
| A-6 | warn | The phase strip is inside the card, which only renders when `frameworkContext()` exists | — |
| A-8 | sugg | Migration timestamp must be above `1795100000003` | — |
| A-9 / B-12 | sugg | Category `ODS` has no precedent (facets are dynamic, B confirms); task counts cannot be checked until `tasks.md` exists | — |
| B-10 | sugg | Disabled controls leave the tab order. Accept and record it in D-KRY-5. | — |

### Premise Ledger result

All 10 citations reproduce. Both judges confirmed P-8 at the source (the p-select is a `div role=combobox` that a fieldset cannot reach), so it is no longer UNVERIFIED. Its impact moves from Low to High because of J-1. One premise class was missing a row: reactive-forms disabled state.

Counts: confirmed 6 (1 severe), contradiction 1, suspect 6, INFO rows = the warnings and suggestions above.

## Round 1 correction (2026-12-03)

User decision: fix J-1 and clarify J-2…J-6. X-1 was resolved as **fail-closed** (a query failure throws a 500); this is recorded as D-KRY-8. `design.md` went from `4eef2e8d` to `91b65b53`.

| ID | Where fixed |
| --- | --- |
| J-1 | §7.3 layer table (`form.disable()`), D-KRY-5, P-11 (citations re-run by the architect: forms 19.1.6 `:3123,3146,4855-4859`; primeng `:1968-1975`; selects 60/85/137/217 use `formControlName`, 179 uses ngModel) |
| J-2 | §7.3 fieldset boundary + CSS reset, P-12 |
| J-3 | §7.3: the 6th select (`kpi-target-section:50`) and the p-autoComplete/browse checks; §3 file list |
| J-4 | §7.2 table with the two carry-forward buttons |
| J-5 | §3 spec/fixture files, migration-spec, D-KRY-7 test ownership, budget raised to ~550 LOC |
| J-6 | §7.1 freshness: refetch on `year_read_only` |
| X-1 | §2 resolver row, §6.1, D-KRY-8 |
| Suspects also absorbed | B-6 (P-5 command), B-5 (§6.1 deadline order), A-6 (§7.2 card condition), A-8 (§3 timestamp), B-8 trim (§2), B-10 (D-KRY-5 trade-off) |

## Round 1 scoped re-judgment (2026-12-03)

Both judges reviewed the frozen ledger plus the fix delta (`91b65b53`).

| Ledger | Judge A | Judge B |
| --- | --- | --- |
| J-1…J-5, X-1, absorbed suspects | resolved | resolved |
| J-6 | intent resolved, mechanism missing (RA-1) | partially resolved (RB-2) |

New findings caused by the fix: **0 severe** from either judge.

| ID | Sev | Both? | Finding | Handling |
| --- | --- | --- | --- | --- |
| RA-1 = RB-2 | warn | yes | The refetch on 409 had no mechanism, and the existing loaders would wipe the rows and the deadline draft | §7.1 `refreshContext()` table |
| RA-3 = RB-6 | warn/sugg | yes | "target section injects state" is false today | §7.3: new `readOnly` input |
| RA-4 = RB-5 | sugg | yes | Off-by-one citations | P-11 `1968-1971` (re-run by the architect: `setDisabledState` opens at 1968), P-12 `27-479`/`424-430`, §6.1 `648-656` (re-run) |
| RA-2 | warn | A | An early return in `leave()` would make Close dead | §7.3 footer: call `closeEditor()` directly |
| RB-1 | warn | B | Wrong path for the list spec | §3: `kpi-setup/kpi-setup-list.component.spec.ts` (re-run with `ls`) |
| RB-3 | sugg | B | Mid-edit flip to past; Enter still submits | §7.3: `save()` early return; silent discard accepted |
| RB-4 | sugg | B | A failed query is not "unset" | §6.1 note |
| RA-5 | sugg | A | Effect ordering wording | §7.3 row 1 |

These warnings and suggestions were folded in after the re-judgment as info clarifications (`design.md` → `500315db`). They were **not re-judged**. None of them changes a mechanism the judges had approved.

JUDGMENT: APPROVED ✅
