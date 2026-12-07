# Validation Report — PI digest email content (AC-1827)

## Document Control

| Field | Value |
|---|---|
| Spec | `docs/specs/changes/pi-activity-digest/pi-digest-email` |
| Date | 2026-12-02 |
| Code under audit | `1e409459a` (no code change since; later commits are docs only) |
| Auditor | Independent `akili-reviewer` (Opus, read-only) for clause coverage; Leader (Opus) for gates and claim checks. Implementer was Grok 4.7 (author ≠ auditor) |
| Verdict | **PASS with WARN** — 0 FAIL. D-2 and the R-PDE-011 envelope gap were fixed in V-01 (2026-12-03); the remaining WARNs are optional test depth and docs |

## Summary

Every requirement is implemented and every task is done with evidence. No clause fails. Two findings matter:

- **X-1:** the OQ-E2 copy list handed to the owner had the wrong text for item 3. It is corrected in `execution.md`, and the owner must re-send it.
- **D-2:** a malformed active template fails the batch once per PI instead of once in total. The cause is lazy Handlebars compilation.

Everything else is test depth or document hygiene.

## Task Completion

| Task | Status | Evidence | Result |
|---|---|---|---|
| T-01 Pure view builder | [x] | Reviewer PASS on attempt 2; 8 falsifier reds quoted | PASS |
| T-02 Template + migration | [x] | Reviewer PASS; scratch up/down/up; idempotency counts | PASS |
| T-03 Renderer | [x] | Reviewer PASS on attempt 2 | PASS |
| T-04 Preview `format=html` | [x] | Reviewer PASS; e2e 8/8 | PASS |
| T-05 Dev HITL, timing, gates | [x] | Checklist PASS; owner quote; timing VERIFIED | PASS |

## File Existence

Every path in design §2.1 exists on disk, with no extra files:
- view, renderer and errors, with their specs;
- migration `1796050481943`;
- the HTML mirror and its spec;
- the `TemplateEnum` member;
- both DTOs;
- the controller and its spec;
- the module provider and export;
- the e2e. **PASS.**

## Build Integrity (re-run 2026-12-02 by the Leader)

| Gate | Result |
|---|---|
| `npm run build` | exit 0 |
| `npx eslint` pi-digest, template, migration, e2e | exit 0 |
| `npx jest src/domain/entities/pi-digest src/domain/shared/auxiliar/template` | 10 suites / 93 tests passed |
| `npm run test:e2e -- pi-digest` | 1 suite / 8 tests passed (Agresso `ECONNREFUSED` is boot noise) |
| Full `npm test` (T-05, same code) | 470 suites / 4978 tests passed |

## Requirement Coverage

The clause-level table is the auditor's report, condensed here. PASS rows are summarized; every WARN is listed.

| Requirement | Result | WARN clauses |
|---|---|---|
| R-PDE-001 period label | WARN | The TZ-boundary red appears only under a non-UTC `TZ`, and no committed script sets one, so a UTC CI runner cannot see the mutation (also DC-12). An unparsable `end` is untested |
| R-PDE-002 sections | PASS | — |
| R-PDE-003 overview | PASS | — |
| R-PDE-004 action required | WARN | The `project_code` numeric sort (P9 vs P10) is untested. The four-line scenario is covered piecewise, not by one fixture |
| R-PDE-005 activity | WARN | The block-4 OICR sort is never tested with 2+ lines |
| R-PDE-006 no results | PASS | — |
| R-PDE-007 counts-only | PASS | — |
| R-PDE-008 links | WARN | The "TIP opens on Dev" clause rests on an un-itemized owner quote (coverage inferred, recorded in `execution.md`) |
| R-PDE-009 escaping | WARN | Delegate and actor names share the escaped `{{text}}` slot, but no rendered test uses hostile names |
| R-PDE-010 template row | WARN (KZ-017) | "Highest id wins" and "inactive row excluded" are asserted only as `findOne` arguments. They never ran against a DB with two rows |
| R-PDE-011 preview HTTP | WARN (KZ-017) | The 503 (unset host) and 500 (render) cases are asserted in a controller spec with no `GlobalExceptions`, so the envelope's `errors` is untested. The 503 template `description` is not asserted |
| R-PDE-012 blank fields | WARN | A non-blank but unparsable `at` sorting last is handled in code but untested |
| NFR-PDE-001 / 002 | PASS | One read per batch. Render-only 48.33 / 53.01 / 44.81 ms, spread 17%, 304/304 PIs |
| DC-1…DC-11 | PASS | DC-4 has the same caveat as R-PDE-008 |
| DC-12 | WARN | TZ gate, as in R-PDE-001 |

No `test-report.md` exists (`/akili-test` was not run). Coverage was verified directly against code and specs.

## Linting & Code Quality

eslint is clean.

**4R advisories (advisory, not gating):**
- `@ApiOperation` description still says "Returns the digest payload"; it should mention `format=html`.
- The controller, module and DTO headers carry only the child-1 `@akili-spec` tag.
- `assertKnownEvent` and the `eventLabel` default branch do the same check twice.
- Migration `down` deletes every `pi-activity-digest` row, including later out-of-band copy rows. Low risk; worth a doc note.
- e2e `if (!repo) return;` skips stubbing silently.

## Design Conformance

| ID | Level | Drift | Remediation |
|---|---|---|---|
| D-1 | WARN | Design §9 says one log line per failed payload. Single `render` does not log; `GlobalExceptions` logs it on the preview path | Note it in §9, or log in `render` |
| D-2 | WARN | Design §5.3 says a compile error becomes `PiDigestRenderException` at load. `Handlebars.compile` is lazy (verified: `compile('{{#if x}}open')` does not throw; the first call throws `Parse error`). So the `try/catch` is dead, and in `renderMany` a malformed template gives **N per-PI failures**, against D-PDE-14 | Force the parse at load (`Handlebars.precompile`, or a probe call inside the `try`), plus a renderer-spec case |
| X-1 | WARN | The OQ-E2 copy item 3 handed to the owner said `— <title>`; code, R-PDE-005 and design §5.2 say `: <title>` | **Done:** corrected in `execution.md`. Owner to re-send the corrected item |
| X-2 | WARN | Design §14 budget still says ≈1,900 LOC; `tasks.md` records the owner's re-estimate to ≈2,600 | Carry the note into design §14 |
| X-3 | WARN | Header status fields are stale: `tasks.md` `not-started`, requirements/design `draft` | Update at archive |
| X-4 | WARN (low) | Requirements §1 still marks the TIP route and Dev indicator names `UNVERIFIED` | Mark them settled |

Cross-document figures are consistent across all three documents:
- 4 sections;
- 6 overview lines;
- 6 R-PDE-011 scenarios;
- 16/16 premises;
- 5 tasks.

## Test Evidence Summary

| Evidence | Count |
|---|---|
| Unit (module) | 93 tests |
| e2e | 8 tests |
| Falsifier reds | Quoted per task in `execution.md` |
| Timing | 3 valid runs |
| Owner HITL | Quoted |

The gaps are the KZ-017 items above: properties asserted on the call sequence rather than on generated output.

## Agent Guide / Constitution Impact

`execution.md` records no `## Constitution Impact`. No guide sync is owed.

## Remediation

| # | Item | Kind | Suggested |
|---|---|---|---|
| 1 | D-2 force template parse at load + test | Code (small) | **Done 2026-12-03** (V-01, `execution.md`) |
| 2 | X-1 re-send corrected copy item 3 | Owner action | Now |
| 3 | R-PDE-011 envelope tests for 503 host / 500 render (app with `GlobalExceptions`) | Test | **Done 2026-12-03** (V-01; e2e 11/11) |
| 4 | R-PDE-010 highest-id / inactive-row against scratch DB | Test | Optional |
| 5 | Sort tests: `project_code` numeric, 2+ OICR lines, unparsable `at`, unparsable `end` | Test | Optional |
| 6 | TZ gate as a committed command (e.g. a jest run under `TZ=Pacific/Kiritimati`) | Test infra | Optional |
| 7 | X-2, X-3, X-4, D-1 doc fixes | Docs | At archive |
| 8 | 4R advisories | Hygiene | Optional |

## Archive Readiness Recommendation

**Archivable with accepted WARNs.** Recommended path: fix items 1 and 3 (one small task), apply the doc items at archive, then `/akili-archive changes/pi-activity-digest/pi-digest-email`. Release still waits on the OQ-E2 sign-off (RB-3).
