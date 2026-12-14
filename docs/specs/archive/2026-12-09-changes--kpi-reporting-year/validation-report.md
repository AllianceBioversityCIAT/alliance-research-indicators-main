# Validation Report — KPI reporting year

## 1. Document Control

| Field | Value |
| --- | --- |
| Spec | `docs/specs/changes/kpi-reporting-year` |
| Branch / HEAD | `institutional-kpis` @ `d2cdbe97f` (the code was committed in `181c84aa1`…`d2f7a5401`; 294 commits have landed since, 5 of them child-4 fixes on the same files) |
| Validator | Claude Opus 5.5 (T3). The Implementer was Sonnet, so author ≠ auditor holds |
| Date | 2026-12-09 |
| Inputs | proposal, requirements, design, judgment, tasks, execution. **No `test-report.md`**: `/akili-test` never ran; execution.md's per-task reds and falsifiers are the coverage evidence |

## 2. Summary

**Verdict: PASS with WARN. Archive-ready: both doc fixes (W-1, W-2) are applied, and the owner accepted W-3…W-6.**

| Result | Count |
| --- | --- |
| FAIL | 0 |
| BLOCKED | 0 |
| WARN | 6 (2 doc fixes, 4 carried and accepted or owner-level) |
| Requirements PASS | 9 / 9 (R-KRY-001…006, NFR-KRY-001…003) |

Every suite was re-run on today's HEAD, after the later child-4 commits. All are green.

## 3. Task Completion

| Task | Status | Evidence | Result |
| --- | --- | --- | --- |
| T-01 config key, seed, resolver, phase util | `[x]` | execution §T-01: falsifiers (a)–(e) observed red; scratch run up, down, up | PASS |
| T-02 context: `reportingYear`, `phase`, default | `[x]` | red 4/28 before the service change; falsifiers (a)–(c) | PASS |
| T-03 write guard, 5 paths | `[x]` | red 17/85 with the guard missing; per-path falsifiers; 2 lens reviewers | PASS |
| T-04 client contract, state, strip, list | `[x]` | 7 reds quoted; falsifiers (a)–(d) | PASS |
| T-05 editor read-only + HITL | `[x]` | red (a) confirms P-11; owner HITL approved 2026-12-03 (light + dark) | PASS |

Minor: the T-05 heading in execution.md still reads "code PASS, HITL pending". The `#### T-05 HITL — APPROVED` block under it records the closure. Cosmetic.

## 4. File Existence

Every file in design §3 exists:
- server: migration `1795100000004`, its migration spec, the resolver, the phase util (+ specs), the enum member
- client: the `kpi-setup` and `kpi-editor` files, and `kpi-target-section` with its `readOnly` input

Result: **PASS**.

## 5. Build Integrity (re-run by the validator, 2026-12-09, tree quiet)

| Check | Command | Result |
| --- | --- | --- |
| Server unit | `npx jest src/domain/entities/institutional-kpis src/db/migration-specs/1795100000004 --silent` | 17 suites / 629 tests passed |
| Server integration (scratch DB :3307) | `npm run test:integration -- institutional-kpis` | 6 suites / 70 tests passed |
| Server lint | `npx eslint` on the module, migration, migration spec and enum | exit 0 |
| Server build | `npm run build` | exit 0 |
| Client unit | `npx jest …/ods-admin/kpi-setup --silent` | 14 suites / 548 tests passed |
| Client lint | `npm run lint -- --quiet` | "All files pass linting." |
| Client build | `npx ng build` | exit 0, with budget warnings (W-5) |

**What these checks cannot reach (KZ-017):**
- The full server and client suites were not re-run here. They were green at each task's Leader re-run.
- `test:e2e` and the HTTP layer (`KpiExceptionFilter`, `GlobalExceptions`) are not exercised for the 409 (W-4).

## 6. Requirement Coverage

| ID | Clauses checked | Code evidence | Test evidence | Result |
| --- | --- | --- | --- | --- |
| R-KRY-001 | seed `2026`; MUST NOT overwrite; next request without a restart (K-016); unset → today's behaviour + warning naming the key and raw value | `1795100000004` `INSERT IGNORE`; `kpi-reporting-year.resolver.ts` (no cache, trim, `^\d{4}$`, 2000–2100, `_warn` with key and raw) | T-01 falsifiers (a), (c), (e); scratch re-execute keeps `2030`; T-02 integration "read on every request" | PASS |
| R-KRY-002 | phases at RY 2027; RY 2031 → all past; RY 2025 → all planning; unset → null, MUST NOT guess | `kpi-year-phase.util.ts` returns `null` when RY is null | T-01 table rows (2027/2031/2025/null); T-02 falsifier (b) | PASS |
| R-KRY-003 | opens on RY in range; else calendar or first year | `getContext` `defaultYear` | T-02 falsifier (a); client state spec | PASS (advisory: RY = portfolio end year not pinned) |
| R-KRY-004 | 5 writes × the year table; 409 message exact; nothing written; carry forward checks the target; IOB/empty checks not reached; no role bypass; reads stay open | `assertYearWritable` at create `:187`, update `:290`, delete `:409`, carry forward `toYear` `:469`, deadline `:673`; `yearReadOnly` in `kpi-errors.ts:37`; guard before the version check | T-03 per-path falsifier (a); (b) source vs target; (c) order; (d) SYSTEM_ADMIN; (e) catch; DB read-back for "nothing written" | PASS |
| R-KRY-005 | chip and note per phase, copy word for word; inside the deadline card in list and editor; switching without a reload; lock-open icon | `kpi-setup.component.html:78-91`; the deadline card sits outside `view() === 'list'` | T-04 page spec; HITL visual approved | PASS |
| R-KRY-006 list | Add KPI hidden (header + empty); carry forward hidden when the target is past; History/Export work; deadline read-only | `html:26,40,111,205,218`; `nextYearIsPast` reads `years[].phase` | T-04 falsifier (c) | PASS |
| R-KRY-006 editor | every field read-only; Save/Delete hidden; *Close*; MUST NOT prompt | `form.disable()` effect, fieldset `html:51-409`, explicit `[disabled]` on 2 ngModel selects, `leave()` skip, `save()` early return | T-05 red (a), falsifiers (b)–(e) | PASS |
| R-KRY-006 RY moves | 409 shown in the alert; editor stays open with input | `onSaveFailure` → `refreshContext()` on `year_read_only` | T-05 mid-edit flip test; T-04 refreshContext falsifier (b) | PASS |
| NFR-KRY-001 | no year comparison on the client | only `readOnly = phase === 'past'` and `nextYearIsPast` from `years[]` | T-04 falsifier (a) | PASS |
| NFR-KRY-002 | no cache | resolver reads on each call | T-01 (c), T-02 (c) | PASS |
| NFR-KRY-003 | `--ac-*` only; text not colour alone; icon `aria-hidden` | no hex in the touched SCSS (grep: 0) | T-04 review; HITL | PASS (dark contrast ≈2.3:1 accepted by the owner, W-4) |

**Interaction with later commits.** Child-4 commit `908899e92` added a per-control rule: the objective control is disabled when there is no indicator. It reads `state.readOnly()` and is declared after the read-only effect, so `form.enable()` on leaving read-only is corrected. This is the case design §7.3 anticipated ("re-apply the per-control disabled rules"), and it is now real and handled. Carry forward (`ef41a4cc9`) keeps the `nextYearIsPast` gate.

## 7. Linting & Code Quality

Lint is clean on both packages (§5). The 4R advisory items below are carried from execution.md, with no spec violation:

| # | Lens | Advisory |
| --- | --- | --- |
| A-1 | reliability | Each write holds 2 pool connections: the resolver uses `DataSource` while the transaction holds one. Fix: pass `manager` to `resolve()`. Theoretical |
| A-2 | risk | No filter-spec row sends `yearReadOnly` through `kpi-exception.filter.ts`; the HTTP body shape is inferred |
| A-3 | reliability | RY = portfolio end year has no unit row (`<=`→`<` on the end bound would stay green) |
| A-4 | readability | `VERSION_CONFLICT` Swagger text now also carries the read-only sentence, on create too |
| A-5 | readability | `isYearReadOnlyConflict` also accepts `errorDetail.rule`, which the server never sends |
| A-6 | readability | The `matchMedia` stub in the editor spec is not restored in `afterAll` |

## 8. Design Conformance

| Area | Result | Note |
| --- | --- | --- |
| §6.1 guard placement (5 paths, order) | PASS | matches line by line; `notFound` comes before the guard; the deadline length check stays first |
| §5 Swagger | PASS | `@ApiConflictResponse` on all 5 writes (`controller:281,312,346,400,435`) |
| §7.1 `refreshContext` scope | PASS | per the T-04 review |
| §7.2 tokens | WARN (recorded) | Design named an "SMT badge success pair" that does not exist. The implementation chose `--ac-green-100/700`; recorded in execution T-04 *Decisions* |
| §7.3 fieldset CSS | WARN (recorded) | It adds `display:flex; gap:22px` beyond the reset; recorded as deviation 3 and approved at the HITL |
| D-KRY-8 fail-closed | PASS | no catch in the resolver or guard |
| §10 budget | WARN (recorded) | ≈2,100 LOC vs ~550; the tripwire fired twice and the owner continued both times |
| Proposal intent and non-goals | PASS | no statuses or transitions; no RY control inside KPI setup; PRMS untouched |

**Cross-document figure check.**
- Write count: 5 in requirements, 5 in design §6.1, 5 in T-03. Consistent.
- Select count: 6 in design §7.3 (4 `formControlName` + 2 `ngModel`) and 6 in T-05 (5 editor + 1 target section). Consistent.
- No contradicted figure found.

**Doc drift found:**
- **W-1.** `requirements.md:9` and `design.md:5` link to `../../institutional-performance/institutional-indicators/`. Child 4 was archived on 2026-12-09 to `archive/2026-12-09-institutional-performance--institutional-indicators/`, so both links are dead. `proposal.md:16` ("not archived") is a dated statement and stays as written.
- **W-2.** Requirements §8 says *"`family.md` is amended at archive"* with the F-4 KPI-setup exception, and proposal §2 says the same. `institutional-performance/family.md:72` (F-4) does not record it yet.

## 9. Test Evidence Summary

| Source | Evidence |
| --- | --- |
| `test-report.md` | **absent** (`/akili-test` not run) — W-6 |
| execution.md | every task has an observed red and falsifiers mapped to clauses (K-004 satisfied per task) |
| Validator re-run | 629 server unit, 70 server integration, 548 client unit, all green on HEAD |
| Manual | owner HITL on T-05 (light and dark) covers the defect class "chip/banner look vs mock" (requirements §7, no automated check) |

## 10. Agent Guide / Constitution Impact

execution.md has no `## Constitution Impact` notes. Nothing changed a module boundary: one new resolver lives inside `institutional-kpis`, and design §8 already records that it is exported for child 5. There is nothing to sync in the guides. Result: **PASS**.

## 11. Remediation

| ID | Sev | Item | Proposed action |
| --- | --- | --- | --- |
| W-1 | ~~WARN~~ **fixed** | Dead links to child 4 in `requirements.md:9`, `design.md:5` | Repointed to `../2026-12-09-institutional-performance--institutional-indicators/…`, the path that resolves from this spec's archive folder (correction closure: these were the only 2 relative links in the folder) |
| W-2 | ~~WARN~~ **fixed** | F-4 exception not recorded in `family.md` | Added to `institutional-performance/family.md`: a dated KPI-setup exception on the F-4 row and a *Last updated* entry, both linking the archived spec |
| W-3 | WARN | Hector's sign-off on the F-4 reversal (proposal §12) is not confirmed | Owner/product follow-up; does not block the code |
| W-4 | WARN | Advisories A-1…A-6, dark contrast ≈2.3:1 (owner accepted) | Follow-ups; none blocks |
| W-5 | WARN | `kpi-setup.component.scss` +52 B and `kpi-editor.component.scss` +6 B over the 4 kB budget (warning, not error) | Already an accepted follow-up at child 4; this spec's strip and fieldset contribute to it |
| W-6 | WARN | No `test-report.md` | Accept: per-task red and falsifier evidence plus today's re-run cover all 9 requirements |

## 12. Archive Readiness Recommendation

**Ready to archive.** W-1 and W-2 were fixed on 2026-12-09. The owner accepted W-3…W-6 as follow-ups the same day ("Fix W-1 + W-2, then archive").

Deployment note: migration `1795100000004-seedKpiReportingYear` is applied on the local scratch DB only. The Dev deploy pipeline runs `migration:execute` after the merge to `dev`. Until the row exists, RY is unset: no strip shows and nothing is locked.

```text
/akili-archive changes/kpi-reporting-year
```
