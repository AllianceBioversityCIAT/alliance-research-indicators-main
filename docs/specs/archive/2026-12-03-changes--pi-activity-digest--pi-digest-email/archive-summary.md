# Archive Summary — PI digest email content (AC-1827)

> **Done.** The child-1 payload now renders into the reporting team's four-section HTML email from a seeded `sec_template` row. It is visible to SYSTEM_ADMIN through `GET /api/pi-digest/preview?…&format=html`. Nothing is sent yet; sending, cadence and recipients are child 3 (AC-1828).

## 1. Document Control

| Field | Value |
|---|---|
| Spec | PI digest email content |
| Jira | AC-1827 (epic AC-1825) |
| Family | `changes/pi-activity-digest` (`family.md` row 2, child 2 of 3) |
| Branch | `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications` (unpushed) |
| Owner | David Casañas |

## 2. Original Spec Path

`docs/specs/changes/pi-activity-digest/pi-digest-email/`

## 3. Archive Date

2026-12-03

## 4. Final Status

| Item | Status |
|---|---|
| Tasks | 5/5 `[x]` |
| Validation | PASS with WARN, 0 FAIL. The two WARNs worth fixing (D-2, R-PDE-011 envelope) were fixed in V-01 (`258c136a3`) |
| Test report | None. `/akili-test` was not run; the owner accepted its absence by ordering the archive. Evidence is in `execution.md` and `validation-report.md` |
| Dev migration | `1796050481943` applied by the owner (`sec_template_id 22`, 2747 bytes) |
| Push | Pending (the owner pushes) |

## 5. Requirements Delivered

R-PDE-001 … R-PDE-012, NFR-PDE-001 … 002 and DC-1 … DC-12 are delivered, with every scenario and clause covered (`validation-report.md` §Requirement Coverage).

Owner-accepted behaviour:
- **I-1:** *View OICR* opens the OICR edit-request modal for a non-admin.
- **DC-9:** rendering in Outlook was not checked.
- **R-2:** "Awaiting PRMS Synchronization" also covers results that PRMS rejected.
- **R-3:** "Awaiting Delegate Approval" is kept although the PI can also approve.

## 6. Files Changed Summary

All paths are under `server/researchindicators/`.

| Area | Files |
|---|---|
| View builder (T-01) | `src/domain/entities/pi-digest/email/pi-digest-email.{view,errors}.ts` + view spec |
| Template (T-02) | migration `1796050481943-insertPiActivityDigestTemplate.ts`; mirror `…/template/template/pi-activity-digest.html` + spec; `TemplateEnum.PI_ACTIVITY_DIGEST` |
| Renderer (T-03, V-01) | `pi-digest-email.renderer.ts` + spec; `pi-digest.module.ts` provider/export |
| Preview (T-04, V-01) | `pi-digest.controller.ts` + spec; `dto/pi-digest-preview.query.dto.ts` (`format`); `dto/pi-digest-email.dto.ts`; `test/pi-digest.e2e-spec.ts` |

Size: ≈ 2,610 LOC against the owner's re-estimate of ≈ 2,600; the original budget was ≈ 1,900.

## 7. Test Evidence Summary

| Gate | Result (2026-12-03) |
|---|---|
| Full `npm test` | 470 suites / 4980 tests |
| e2e `pi-digest` | 11/11 |
| build / eslint | exit 0 / exit 0 |
| Falsifier reds | Quoted per task in `execution.md` |
| Timing (304 PIs, render-only) | 48.33 / 53.01 / 44.81 ms, spread 17% (target ≤ 2 s) |
| Owner HITL on Dev | *"ya hice el click-through, todo funciona bien"* |

## 8. Validation Summary

PASS with WARN, 0 FAIL; one independent `akili-reviewer` audit plus the Leader's gate re-run.
- Fixed in V-01: D-2 (lazy `Handlebars.compile` turned a malformed template into N per-PI failures) and the R-PDE-011 envelope e2e.
- Fixed at archive: the stale docs, X-2/X-3/X-4/D-1.
- Corrected: X-1, item 3 of the OQ-E2 copy list.

## 9. Accepted Warnings Or Follow-Ups

| # | Item | Owner |
|---|---|---|
| F-1 | **OQ-E2 copy sign-off** by the reporting team, with item 3 corrected to "New Project Assigned: <title>" (RB-3). **Blocks release**, not archive | Owner → reporting team |
| F-2 | Optional tests: the `project_code` numeric sort, 2+ OICR lines, a non-blank unparsable `at`/`end`, and highest-id/inactive-row against scratch | Backlog |
| F-3 | The TZ-boundary red appears only under a non-UTC `TZ`, and no committed script sets one | Backlog |
| F-4 | 4R advisories: `@ApiOperation` text, child-1 `@akili-spec` headers, the duplicate event check, migration `down` scope, the e2e `if (!repo) return`, and the 500 cases not restoring `digestTemplate` | Backlog |
| F-5 | The TRD API surface does not list `format=html`. Recorded as a `guide-sync` pending item, because this runs on a spec branch | Apply phase on `main` |

## 10. Historical Notes

- **Owner decisions:**
  - OQ-E1: there is no shared email layout, so the template is plain HTML.
  - Budget tripwire after T-03: continue, re-estimated to ≈ 2,600.
- **Workers:** Grok (Cursor) died from provider limits three times (T-04 network drop, timing, V-01). Claude Sonnet subagents covered the timing run and V-01. Reviews were Claude Opus (author ≠ auditor).
- **Dev DB:** read-only throughout; the migration was applied by the owner.

## 11. Diagrams

The spec has no `diagrams/` folder and makes no baseline diagram stale.
