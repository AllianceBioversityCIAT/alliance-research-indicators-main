# Archive Summary — KPI reporting year

**Outcome:** delivered. One admin-set KPI reporting year (`app_config` `KPI.REPORTING_YEAR`, seeded `2026`) drives KPI setup:
- years before it are read-only, and the server enforces that with a `409`
- the reporting year itself is flagged in the page
- later years are *Planning*

Validated PASS with WARN, 0 FAIL.

## 1. Document Control

| Field | Value |
| --- | --- |
| Spec | `changes/kpi-reporting-year` |
| Amends | child 4 `institutional-performance/institutional-indicators` (archived 2026-12-09) |
| Branch | `institutional-kpis` (unpushed) |
| Code commits | `181c84aa1` T-01 · `747d76538` T-02 · `b89a36437` T-03 · `a533d48bf` T-04 · `d2f7a5401` T-05 |
| Validation commit | `707bc5558` |

## 2. Original Spec Path

`docs/specs/changes/kpi-reporting-year/`

## 3. Archive Date

2026-12-09 → `docs/specs/archive/2026-12-09-changes--kpi-reporting-year/`

## 4. Final Status

| Item | State |
| --- | --- |
| Tasks | 5 / 5 `[x]`, each on its first attempt, 0 Reviewer FAIL |
| Owner HITL | T-05 approved 2026-12-03, light and dark |
| Validation | PASS with WARN. W-1 and W-2 fixed; the owner accepted W-3…W-6 |

## 5. Requirements Delivered

| ID | Delivered |
| --- | --- |
| R-KRY-001 | Config row plus `INSERT IGNORE` seed. The resolver reads it on every request (no cache, K-016). Unset or invalid → `null` plus a warning |
| R-KRY-002 | K0 context returns `reportingYear` and a `phase` per year, all server-side |
| R-KRY-003 | Default year = RY when in range, else the old rule |
| R-KRY-004 | `409 year_read_only` on create, update, delete, carry forward (target year) and deadline. The guard runs before the version check and has no role bypass. Fail-closed when the read fails |
| R-KRY-005 | Phase chip and banner/note in the deadline card, in both list and editor |
| R-KRY-006 | List: write controls hidden. Editor: `form.disable()`, a fieldset around the sections, explicit disable on the 2 ngModel selects, *Close* with no prompt, and a context refresh on a `409` |
| NFR-KRY-001…003 | No client-side year comparison; no cache; `--ac-*` tokens only, phase shown by text, icon `aria-hidden` |

## 6. Files Changed Summary

| Package | Files |
| --- | --- |
| server | migration `1795100000004-seedKpiReportingYear` (+ migration spec), `AppConfigKey.KPI_REPORTING_YEAR`, `kpi-reporting-year.resolver.ts`, `kpi-year-phase.util.ts`, `kpi-errors.ts`, `kpi-read.service.ts`/`types`, `kpi-write.service.ts`, `kpi-swagger.dto.ts`, controller Swagger, module, specs; 3 integration specs |
| client | `institutional-kpis.interface.ts`, `kpi-setup-state.service.ts`, `kpi-setup.component.*`, `kpi-editor.component.*`, `kpi-target-section.component.*`, specs |
| docs | child-4 R-KPI-018 and proposal §8 amendments (T-02); `institutional-performance/family.md` F-4 exception (validation W-2) |

Size: ≈2,100 LOC against the ~550 estimate, mostly tests. The tripwire fired twice and the owner continued both times.

## 7. Test Evidence Summary

| Suite | Re-run 2026-12-09 on HEAD |
| --- | --- |
| Server unit (KPI module + migration spec) | 17 suites / 629 passed |
| Server integration (scratch DB) | 6 suites / 70 passed |
| Client unit (kpi-setup) | 14 suites / 548 passed |
| Lint and build, both packages | green (client: budget warnings only) |

Every task recorded an observed red and its falsifiers (K-004). There is no `test-report.md`; the owner accepted that as W-6.

## 8. Validation Summary

0 FAIL · 0 BLOCKED · 6 WARN. Full detail in [`validation-report.md`](validation-report.md).

## 9. Accepted Warnings Or Follow-Ups

| ID | Follow-up |
| --- | --- |
| W-3 | Confirm with Hector or Manuel that the informational phase is fine against child-4's "no statuses" line (proposal §12) |
| W-4 | Each write holds 2 pool connections (pass `manager` to `resolve()`) |
| W-4 | No filter-spec or HTTP-level test for the `409` |
| W-4 | No unit row for RY = the portfolio end year |
| W-4 | Dark contrast ≈2.3:1, accepted by the owner |
| W-5 | Style budget +52 B (`kpi-setup`) and +6 B (`kpi-editor`), shared with child 4's accepted follow-up |
| W-6 | No `test-report.md` |
| Deploy | Migration `1795100000004` is applied on the local scratch DB only. The Dev pipeline applies it after the merge to `dev`. Until then RY is unset, so nothing is locked |
| Child 5 | *Report KPIs* must read `KpiReportingYearResolver` (exported from the module), not `app_config` directly |

## 10. Historical Notes

- The Grok/Cursor implementer was out of quota, so the owner chose the Claude Sonnet implementer for the whole run; Opus reviewed.
- Judgment day caught the severe J-1 (a `[disabled]` input on `formControlName` selects is overwritten) at design time. The red in T-05 confirmed it empirically.
- D-KRY-8 (fail-closed resolver) was the owner's decision on judgment contradiction X-1.
- Child-4 commit `908899e92`, which came later, added a per-control disable on the objective picker. It respects `readOnly()`, as design §7.3 anticipated.

## 11. Diagrams

The spec has no `diagrams/` folder and no baseline diagram slot, so none went stale.
