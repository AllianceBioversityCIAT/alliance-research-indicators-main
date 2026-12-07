# Validation Report — PI digest data aggregation (AC-1826)

> **Verdict: PASS (after remediation, 2026-11-27). Archive-ready.** The code matches the spec, and every gate is green. The first pass (WARN) found 4 requirement clauses with no SQL-level test evidence, plus stale figures in the spec documents. All five remediations were applied: fixtures F16–F19 (Reviewer PASS) and the document fixes. See execution.md § Validation Remediation.

## 1. Document Control

| Field | Value |
|---|---|
| Spec | `changes/pi-activity-digest/pi-digest-aggregation` (family `pi-activity-digest`, child 1) |
| Date | 2026-11-27 |
| Branch / HEAD | `AC-1825-PI-Oriented-Periodic-Activity-Digest-…` / `8f435fa8f` (unpushed) |
| Auditor | Claude `akili-reviewer` (opus, T3, read-only). The implementer was Grok, so author ≠ auditor holds. The gates were run by the Leader (opus). |
| Inputs | proposal, requirements, design, tasks, execution. There is no `test-report.md` (`/akili-test` was not run), so coverage was verified directly. |

## 2. Summary

| Area | Result |
|---|---|
| Task completion | PASS: 5/5 `[x]`, each with recorded evidence |
| File existence | PASS |
| Build integrity | PASS |
| Requirement coverage | PASS: 30 clauses PASS (4 raised from WARN by F16–F19) |
| Code quality / constitution | PASS (advisories in §7) |
| Design conformance | PASS: Q1 tie-break and figures reconciled in the documents |
| Constitution impact | WARN: pending `/akili-archive` sync (expected) |

## 3. Task Completion

| Task | Status | Evidence | Result |
|---|---|---|---|
| T-01 Premises + contracts | `[x]` | Pivot record, premise ledger, Reviewer PASS | PASS |
| T-02 Repository Q1–Q7 | `[x]` | 15 integration cases, 6 mutation reds, 2-lens PASS (attempt 3) | PASS |
| T-03 Assembler | `[x]` | 9 units, reds quoted, Reviewer PASS | PASS |
| T-04 Service / endpoint | `[x]` | e2e 200/403/404/v1-404, query-count red, Reviewer PASS | PASS |
| T-05 HITL + timing + gates | `[x]` | Owner quote, timing 3× VERIFIED, gates recorded | PASS |

## 4. File Existence

Every file in design §2.1 is present: the module, controller, service, repository, assembler, period helper, both DTOs, the enum, `test/pi-digest.integration-spec.ts` and `test/pi-digest.e2e-spec.ts`.

Registration is in `entities.module.ts` (lines 105 and 209) and `main.routes.ts` (lines 80 and 458–459).

Sibling specs exist for the controller, service, assembler and period helper. The repository is proven by the integration suite instead. **No `pi-digest.module.spec.ts` exists**, although `execution.md` T-04 claims one (remediation 5).

## 5. Build Integrity

All commands were run by the Leader on 2026-11-27, with no worker active.

| Check | Result |
|---|---|
| `npm run build` | exit 0 |
| `npx tsc --noEmit -p tsconfig.json` (includes spec files) | exit 0 |
| `npx eslint src/domain/entities/pi-digest test/pi-digest.*` | exit 0 |
| `npx jest src/domain/entities/pi-digest src/domain/entities/entities.module src/domain/routes` | 6 suites, 34 tests passed |
| `PID_MYSQL_PASSWORD=… npm run test:integration -- pi-digest` | 1 suite, 15 tests passed; **19 after remediation** |
| `npm run test:e2e -- pi-digest` | 1 suite, 4 tests passed |
| Full `npm test -- --silent` (T-05) | 467/467 suites, 4917 tests |

Other e2e and integration suites outside this spec fail because of the local scratch-DB state. The scratch DB holds 21,646 `results` rows, and those suites refuse to run against non-empty data. See execution.md T-05.

## 6. Requirement Coverage

| Requirement / clause | Owner | Evidence | Result |
|---|---|---|---|
| R-PDG-001: portfolio, staff name and email | T-02/03 | IT F04, F09, F12 | PASS |
| R-PDG-001: `sec_user_id` null when there is no STAR account | T-02/03 | IT F19 (LEFT→INNER red) | PASS (remediated) |
| R-PDG-001: BUT inactive projects excluded; unknown carnet → 404 | T-02/04 | IT F09; e2e 404 | PASS |
| R-PDG-002: assign + revoke with actor | T-02/03 | IT F18 (actor-path red) | PASS (remediated) |
| R-PDG-002: AND `[start, end)` bounds | T-02 | IT F08, mutation-8 red | PASS |
| R-PDG-003: new project (BUT PI change: accepted R-1) | T-02/03 | Assembler spec | PASS |
| R-PDG-004: approved / synced events; once per type; other projects excluded | T-02/03 | IT F01, F05, F07, F12, F15 | PASS |
| R-PDG-004: `oicr_approved` event | T-02 | IT F17 (`IN (6)` red) | PASS (remediated) |
| R-PDG-004: TIP dated by arrival (+BUT) | T-02 | IT F13, mutation-13 red | PASS |
| R-PDG-005: counters; version rows ignored; BUT inactive project in counts only | T-02/03 | IT F01, F05, F07, F13; assembler red | PASS |
| R-PDG-006: SUBMITTED pending; zero-delegate project; submitted before start | T-02/03 | IT F10; assembler red | PASS |
| R-PDG-006: bilateral Not sent (STAR and TIP sources) | T-02 | IT F06, F14 | PASS |
| R-PDG-006: bilateral **Rejected** verdict branch | T-02 | IT F16 (dropped-branch red) | PASS (remediated) |
| R-PDG-007: `no_activity` with full statistics | T-03 | Assembler spec | PASS |
| R-PDG-008: same query count for 1 and N PIs; no current user | T-04 | Service spec 7 = 7; red 7 vs 351 | PASS |
| R-PDG-009: weekly / biweekly defaults | T-01 | Period spec; 6-day red | PASS |
| R-PDG-010: 200 / 403 / 400 / 404; Swagger; BUT no email, no writes | T-02/04 | e2e ×4, controller 400 ×6, write grep 0 | PASS |
| NFR-PDG-001: fixed query count + timing | T-04/05 | 7 queries; 3 runs on Dev, 304 PIs, mean ≈6.0 s, spread 3.44 % | PASS |
| NFR-PDG-002: read-only | T-02 | Write grep 0, with its falsifier | PASS |
| NFR-PDG-003: reporting year read per call | T-04 | Service spec 2026 → 2027 | PASS |

Real-data correctness: owner HITL on Dev (execution.md T-05), *"si esta funcionando revisando esos datos"*, compared against the candidates PIs 13722, 10748 and BIO101706.

## 7. Linting & Code Quality

The constitution rules are met:
- Swagger (`@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiQuery` ×3).
- `ResponseUtils.format` envelope.
- An unversioned route, with `/api/v1` → 404 asserted.
- `@Roles(SYSTEM_ADMIN)` + `RolesGuard`.
- `LoggerUtil`.
- Parameterized SQL.

**4R advisory findings.** These are advisory only and do not affect the verdict.

| # | Lens | Finding | Target |
|---|---|---|---|
| A-1 | Reliability | Run EXPLAIN on Dev before scheduling the batch. `UNIX_TIMESTAMP(col)` and derived tables force full scans; the batch measured ≈6 s | child 3 |
| A-2 | Resilience | `Promise.all` holds up to 7 pool connections per call | child 3 |
| A-3 | Risk | The batch must use the app DataSource (charset `utf8mb4_0900_ai_ci`). A default-charset connection raised MySQL 1267 on Q5 | child 3 |
| A-4 | Risk | 304/304 PIs measured `no_activity=false`, so the no-activity email will almost never be sent | child 2 / OQ-7 |
| A-5 | Reliability | `result_events` come out in first-seen order, not chronological | child 2 |
| A-6 | Risk | The Q7 verdict lookup matches code + year without platform (inherited from the monitor). A STAR and a TIP result that share a code and year could cross | follow-up |
| A-7 | Risk | Q5 matches `l.result_year = report_year_id`. After an update-result-year, a past acceptance drops out of the digest | follow-up |
| A-8 | Reliability | Q4 does not filter `result_knowledge_products.is_active`. Two KP rows would give two events; the assembler dedup absorbs them | follow-up |
| A-9 | Readability | The monitor's 520 cast bypasses the history index. It is shared with the monitor, so any change belongs to both | follow-up |
| A-10 | Test | Mutations 3/5/6/7/10 were never run. F02 has no reverse case. No fixture seeds a `bilateral_project_mapping` row. `entities.module.spec` has no `PiDigestModule` assertion | follow-up |
| A-11 | Readability | Minor endpoint and assembler issues: `forbidNonWhitelisted` returns 400 on extra params; a whitespace-only carnet ends in 404; `@ApiQuery` duplicates the DTO; `defaultPeriod` aliases `now`; the enum has no `enumName`; a null `at` becomes `''` | accepted |
| A-12 | Risk (out of scope) | `test/pi-delegates.e2e-spec.ts` boots on the shared Dev DB and POSTs. An FK refused the insert, and nothing was written | owner |

## 8. Design Conformance

- **§4 payload:** the DTO and the assembler output match proposal §4 field by field.
- **§5 Q2–Q7:** these conform, including:
  - C-1…C-6;
  - DD-12 (TIP arrival = live `kp.created_at`);
  - DD-13 (inner contract join; F14);
  - W-3 (`family_synced` window);
  - the monitor verdict SQL and the pool helper reused unchanged.
- **§5 Q1 drift (WARN):** the design says "lowest staff id per carnet". The code uses a LATERAL tie-break (`created_at, email, sec_user_id`). This is justified in execution.md (T-02 Lens A: staff has no numeric id), but design §5 was not updated.
- **Cross-document figures (WARN):**

| # | Claim | Contradiction |
|---|---|---|
| F-1 | tasks.md header `Status: not-started` | All 5 tasks are done |
| F-2 | tasks.md T-02 "14 integration cases" | The suite has 15. F15 (C-4 grouping) is missing from T-02 Tests and from §3 coverage |
| F-3 | execution.md Document Control budget "≈1,500 LOC · ≈8 rounds" | design §15 / tasks.md say ≈4,900 / ≈15 |
| F-4 | execution.md T-04 "module … each with a spec" | No module spec exists |
| F-5 | LOC running total 4560 | Branch diff is 4,555 insertions |
| F-6 | requirements §6 / design §3 read set | Both omit `result_knowledge_products` and `bilateral_project_mapping` |

These figures are consistent across documents: premise count 20, R-4 6725/8577, R-6 dates, 2219 projects, and query count 7.

## 9. Test Evidence Summary

There is no `test-report.md`. The evidence lives in execution.md:
- 15 integration cases on TEMPORARY tables with the real Dev collations, plus 6 observed mutation reds.
- 9 assembler units.
- Service, controller and period specs.
- 4 e2e cases on the real AppModule.
- The owner's HITL on Dev.
- 3 timing runs on Dev.

The 4 coverage gaps in §6 are closed by F16–F19. New advisory A-13: F16 does not tell `COALESCE(decided_at, occurred_at)` ordering apart from ordering by `occurred_at` or by `id`, and no decoy rows test the correlated filters (Reviewer, worked out on paper).

## 10. Agent Guide / Constitution Impact

execution.md `## Constitution Impact: T-04` records the new module `pi-digest/` and the new endpoint `GET /api/pi-digest/preview`. No child guide is needed. Still pending for `/akili-archive`:
- a CodeGraph re-index;
- an optional one-line index mention in `server/researchindicators/src/CLAUDE.md`;
- a TRD API-surface entry.

## 11. Remediation

| # | Severity | Where | Fix |
|---|---|---|---|
| 1 | Medium | `test/pi-digest.integration-spec.ts` | Add positive fixtures: (a) Q7 synced=1 with a latest CORRELATED `REJECTED` verdict is listed, and a later `APPROVED` verdict removes it; (b) a live status-10 row gives `oicr_approved`; (c) a `revoke` row with `actor_name` asserted; (d) a staff row without `sec_users` gives `sec_user_id` null. Alternative: the owner accepts these as known gaps. |
| 2 | Low | requirements §6, design §3 | Add `result_knowledge_products` and `bilateral_project_mapping` to the read set |
| 3 | Low | design §5 Q1 | Replace "lowest staff id" with the shipped LATERAL tie-break; cite T-02 Lens A |
| 4 | Low | tasks.md | Header Status → done; T-02 → 15 cases; add F15 to T-02 Tests and §3 |
| 5 | Low | execution.md | Update the Document Control budget; correct the T-04 module-spec claim; reconcile LOC 4560 vs 4555 |

## 12. Archive Readiness Recommendation

**Ready.** Remediations 1–5 are applied (§11 kept as the record). No FAIL or WARN is open. Advisories A-1…A-5 should be carried into children 2 and 3; A-6…A-10 are follow-up candidates.
