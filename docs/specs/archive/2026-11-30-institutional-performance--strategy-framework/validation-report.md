# Validation Report — Strategy Framework (ODS Admin: Framework and Institutional Objectives)

## 1. Document Control

| Field | Value |
| --- | --- |
| Spec | `docs/specs/institutional-performance/strategy-framework/` (family child 3 of 5) |
| Date | 2026-11-30 |
| Code under validation | branch `institutional-kpis`, HEAD `eb0df8380` (UI `991e2d004`); merged into `origin/dev` |
| Validators | Leader (gates, run in this session) · independent auditor `akili-reviewer` (opus, read-only coverage audit) |
| Spec revision | requirements rev 4 + B-1…B-11; design r9 + D-STF-1…45 |

## 2. Summary

**Verdict: PASS with accepted WARNs (re-validated 2026-11-30).** The first pass was a conditional FAIL on three findings; all three are closed (§11). No functional or security defect.

| Area | Result |
| --- | --- |
| Build, lint, types, tests (server + client) | **PASS** — one client style-budget WARN |
| Tasks T-01…T-23 | **PASS** (T-17 WARN-accepted) |
| Requirements R-STF-001…016, NFR-STF-001…005 | **PASS** on behaviour; 2 doc FAILs, several WARNs |
| Security / authorization | **PASS** |
| Design conformance | **PASS** on code; doc drift inside design.md |
| Constitution | **PASS** — hex literals replaced by tokens (FAIL-2 closed); guide/TRD sync left to archive Step 3 (WARN) |

Counts: **0 open FAIL** (3 closed) · **10 WARN** (4 owner-accepted; viewport WARN closed) · advisories carried in §7.

## 3. Task Completion

| Task | Result | Evidence (`execution.md`) |
| --- | --- | --- |
| T-01…T-12 | PASS | each with Reviewer PASS (attempts 1–3) |
| T-13, T-14, T-15, T-16 | PASS, superseded by rev 4 | code replaced by T-18…T-23 |
| T-17 | WARN-accepted | DB checks + live P-3 (role 11 → 200 / Center admin 403 / menu) PASS; live write, Dev timing, requester seed review accepted as follow-ups by the owner (2026-11-30) |
| T-18, T-20, T-21, T-22 | PASS | attempt 2 each, owner visual OK |
| T-19 | PASS (process WARN) | attempt 4, owner-approved after a HALT |
| T-23 + follow-ups 1–9 | PASS | Reviewer PASS each; owner visual OK; Leader Chrome measurement not run after fu5/6/8/9 |

## 4. File Existence

- **Present as designed:** 5 entities, repositories, controller, services, registry, utils, 4 migrations `1795000000000…003` + specs, seed + data, 8 integration suites, client guard, interface, routes.
- **Removed as designed:** `outline-editor/*`, `outline-row/*`, `overlay-escape-guard.directive.ts`, `ods-action-button.scss`.
- **WARN — not in design §2.1:** `panel-heading/`, `ods-empty-panel/`, `ods-find-field/`, `ods-pressed.directive.ts`, seven `ods-*.scss` partials, `framework-query.dto.ts`, `framework-swagger.dto.ts`.
- **WARN — dead code:** `outline-node.model.ts` and five `tree-filter.util` functions (spec comment falsely says the outline editor uses them), `summaryLine()`, shared `exportSheetsToXlsx` (no production caller).
- **WARN — no co-located spec:** `framework-delete.handler.ts`, `objective-view.util.ts` (covered through page specs).

## 5. Build Integrity

| Check | Result |
| --- | --- |
| Server `npm run build` | PASS (exit 0) |
| Server `npx eslint` (module + 4 migrations) | PASS (exit 0) |
| Server `npm test -- --silent` | PASS — 513/513 suites, 5,897 tests |
| Server `npm run test:integration` (strategy-framework, scratch DB) | PASS — 8/8 suites, 30 tests |
| Client `npm run build` | PASS (exit 0) · **WARN**: `framework.component.scss` 4.22 kB > 4 kB warning budget (error 8 kB) |
| Client `npm run lint -- --quiet` | PASS |
| Client `tsc -p tsconfig.spec.json` | PASS — 0 errors in ods-admin (pre-existing errors elsewhere) |
| Client `npm test -- --silent` | PASS — 413/413 suites, 9,445 tests |

Not run: Swagger boot, coverage thresholds report.

## 6. Requirement Coverage

| Requirement | Result | Note |
| --- | --- | --- |
| R-STF-001, 002, 004, 005, 010, 012, 013, 014, 015 | PASS | code + unit/integration evidence; R-STF-013 AC.2 and R-STF-014 also proven live on Dev data (2026-11-30) |
| R-STF-003 | WARN | "parent in another Dimension" rejection covered at util level only, no service/integration row |
| R-STF-006 | WARN | tooltip shows the way-out text, not the blocker name; IOB confirm lacks "· name" — both open owner calls |
| R-STF-007 | PASS / WARN | behaviour PASS; Details line 238 still places the toggle in the page toolbar (B-10 moved it into the card) |
| R-STF-008 | PASS | *was FAIL (doc):* Details and AC.3 amended 2026-11-30 to one sheet (B-11/D-STF-45) |
| R-STF-009 | PASS | |
| R-STF-011 | PASS / WARN-accepted | Dev counts 3 / 48 / 35 / 28 / 36 match; requester review not recorded |
| R-STF-016 | PASS | *was FAIL (doc) + WARN:* Delete line amended to the footer (D-STF-41); AC.4 re-measured 2026-11-30 at 1280×800 and 1280×650 on both pages, page scroll 0, panel inside the viewport |
| NFR-STF-001 | WARN-accepted | not measured on Dev; local server against Dev DB: editor 353–521 ms (> 300 ms) — open risk |
| NFR-STF-002, 003, 005 | PASS | |
| NFR-STF-004 | WARN | `aria-label` on the role-less `p-treeTable` host; no screen-reader pass |

## 7. Linting & Code Quality

**Closed — constitution (root `CLAUDE.md` §4.2):** the hex literals are now tokens: `--ac-grey-800` (existing) and new `--ac-light-blue-75` / `--ac-light-blue-95` (light identical, dark #8197b1 / #93a7bd, icon contrast 3.24:1 / 3.94:1); Reviewer PASS round 30; no colour literal left in ods-admin. `framework.component.scss` is 4.28 kB (warning budget 4 kB) — WARN.

**Advisory (4R), carried from `execution.md`, unresolved:**
1. Swagger schemas omit the `data` envelope and the 409 `blockers` / 400 `field` bodies (child 4 consumes this contract).
2. `forbidNonWhitelisted` on consumer reads rejects cache-buster params.
3. Child-4 pointers: delete blockers read outside the transaction; a rejecting usage provider returns 500; A8 builds all of A1e.
4. Seed `down` gives a raw FK error for two dependant cases (fails safe); IOB-7 and IOB-27 statements carry a trailing space.
5. Integration hygiene: role suite needs zero ODS Admin holders on the scratch DB; stale `__T10_` portfolios not pre-cleaned.
6. Error paths without catch: `exportWorkbook()`, `exportObjectives()`, `reloadYears`, tables `refresh()`.
7. Second Save during the post-create GET can send a duplicate POST; back/forward bypasses the unsaved-changes guard.
8. IOB save with a changed Year clears the selection (contradicts R-STF-016 "stays selected") — owner decision pending.
9. Linked indicators field 47 px vs 39 px; dark-mode code pill text ≈ 1.7:1 (pre-existing); tree Responsibles width; Table view Responsibles wrap (shared `app-data-table`).
10. Client jest worker SIGSEGV flake (Node 24) — runner issue, accepted.

## 8. Design Conformance

- **Conforms:** D-STF-5 (role 11, guarded migration; Dev row "ODS Admin"), D-STF-14/26/29 (no drawer, focus trap or escape guard), D-STF-31 (fixed column), D-STF-37 (one table), D-STF-40/43/44/45 (layout, fields, buttons, chips, one-sheet export).
- **Accepted deviation:** export sheet named "Values" (D-STF-45 amended 2026-11-27).
- **Doc drift inside design.md:** §6.4 line 287 "one sheet per level" (**FAIL with R-STF-008**); §6.2 toolbar holds the toggle; §10 client row lists retired outline/drawer tests; status header "awaiting scoped re-judgment".
- **Cross-document figures:** 4 / 13 / 31 / 48 / 28 / 36 / 35 agree everywhere except proposal line 72 (rev ≤ 5 body: "14 DIM · 30 IND · 5 IO…") — WARN. Task total is **23**, but design §14, tasks.md and execution.md Document Control say 17 — WARN.

## 9. Test Evidence Summary

No `test-report.md` (`/akili-test` not run — owner-accepted). Evidence is the per-task Reviewer PASS records in `execution.md` plus this run's gates (§5). Live evidence: T-17 on Dev data (2026-11-30).

## 10. Agent Guide / Constitution Impact

No `## Constitution Impact` section in `execution.md`. Stale for archive:
- `docs/trd/trd.md`, `server/researchindicators/src/CLAUDE.md`, `client/research-indicators/src/CLAUDE.md` (+ `AGENTS.md`), `docs/prd.md`: no mention of the module, `/api/strategy-framework`, role `ODS_ADMIN = 11`, `odsAdminGuard`, `HumanCredentialGuard` on writes, the seed query-runner pattern, or the opt-in `DataTable` inputs `keyboardSelectable` / `showToolbar`.
- `family.md` row 3 status `pending`; requirements status line and §14 sign-off without a rev-4 row; tasks.md status line, RB-1/RB-2 open, Done definition unchecked.

## 11. Remediation

| # | Finding | Level | Recommendation |
| --- | --- | --- | --- |
| 1 | R-STF-008 Details/AC.3 and design §6.4 say one sheet per level | ~~FAIL~~ **closed** | Amended inline 2026-11-30 |
| 2 | Hex literals in ods-admin styles | ~~FAIL~~ **closed** | Tokens (owner choice), Reviewer PASS round 30 |
| 3 | R-STF-016 Details says Delete at the top | ~~FAIL~~ **closed** | Amended inline 2026-11-30 |
| 4 | Viewport fit not re-measured after fu5–fu9 | ~~WARN~~ **closed** | Measured 2026-11-30: PASS on both pages, both heights |
| 5 | Spec doc sweep | **mostly closed** | Amended 2026-11-30; `family.md` row 3 flips at archive (Step 3 item 5) |
| 6 | Constitution/guide sync (§10) | WARN | At archive (Step 3) |
| 7 | Style budget 4.22 kB | WARN | Follow-up (trim partial) or accept |
| 8 | NFR-STF-001 on Dev, live write, seed review | WARN-accepted | Follow-up list |
| 9 | Dead code (§4) | WARN | Follow-up cleanup |
| 10 | Undecided product calls (§7 items 8–9, R-STF-006 tooltip/confirm) | WARN | Owner: accept or follow-up |
| 11 | R-STF-003 other-Dimension parent at service level | WARN | Follow-up test |
| 12 | Advisories §7 items 1–7 | advisory | Follow-up; 1–3 go to the child-4 spec |

## 12. Archive Readiness Recommendation

**Ready to archive** (re-validated 2026-11-30). Open items travel as follow-ups in `archive-summary.md`: NFR-STF-001 on Dev, live write, requester seed review, style budget, dead code, undecided product calls, advisories (1–3 to the child-4 spec), and the guide/TRD sync (archive Step 3).

```text
/akili-archive institutional-performance/strategy-framework
```
