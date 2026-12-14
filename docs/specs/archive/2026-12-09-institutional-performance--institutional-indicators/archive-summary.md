# Archive Summary — Institutional Indicators (KPI setup)

> **Done.** Child 4 of the Institutional Performance family is delivered, QA-approved on Dev and validated (PASS with accepted WARNs). Its folder is archived. Push and merge to `main` remain the owner's.

## 1. Document Control

| Field | Value |
| --- | --- |
| Original spec path | `docs/specs/institutional-performance/institutional-indicators/` |
| Archive path | `docs/specs/archive/2026-12-09-institutional-performance--institutional-indicators/` |
| Archive date | 2026-12-09 |
| Branch | `institutional-kpis`. Code through T-12 is on `origin/dev`; the QA fixes and the closure docs (`c8e10936c` … `7124fa732`) are **unpushed** |
| Family | Parent `institutional-performance/family.md`, row 4 → `done` |
| Amended by | `changes/kpi-reporting-year` (separate spec, archived separately) |

## 2. Final Status

| Item | Result |
| --- | --- |
| Tasks | 18 / 18 done |
| Validation | PASS with WARN — 0 FAIL, 0 BLOCKED (`validation-report.md`); every WARN fixed or accepted by the owner, 2026-12-09 |
| QA | Approved on Dev 2026-12-09; the approval was relayed by the owner |

## 3. Requirements Delivered

| Area | Requirements |
| --- | --- |
| Control Lists metadata | Typed attributes per list, value metadata, metadata on reads, by-key read with `portfolioId` (R-KPI-001, 002, 019) |
| KPI setup | List, filters, cards, export (R-KPI-018); editor with the client rules mirror (R-KPI-003…010, 016); units and browse (R-KPI-012); history (R-KPI-014); delete and carry forward (R-KPI-015, 016); reporting deadline (R-KPI-017) |
| Server API | K0–K11 at `/api/institutional-kpis`, ODS Admin and System Admin only, K11 consumer read (R-KPI-021) |
| Seed | 72 KPIs for 2026 from the ODS tracking tool (R-KPI-022) |
| NFRs | NFR-KPI-001…005 |

All 29 requirements are covered; 23 PASS and 6 WARN (accepted).

## 4. Files Changed Summary

| Package | What changed |
| --- | --- |
| Server | New module `domain/entities/institutional-kpis/` (6 entities, write/read/rules services, controller, exception filter, usage providers, seed data); `control-lists` metadata extension |
| Server migrations | `1795100000000` (attribute tables), `…0001` (KPI tables), `…0002` (metadata onto the KPI lists), `…0003` (period in `kpi.level` hints), `…0005` (2026 KPI seed) |
| Client | `ods-admin/kpi-setup/` (page, editor, unit browse dialog, history dialog, rules mirror plus cases); staff picker moved to `ods-admin/staff-picker/`; Control Lists screen metadata form |
| Baseline docs | `docs/ux-ui/design.md` decisions log and `docs/trd/trd.md` §4.1/§4.2 (T-18, `c999567ec`) |

Size: ≈ 27,000 LOC with tests (server ≈ 17,000, client ≈ 9,800) against the original 6,500 estimate; the owner was asked at each tripwire.

## 5. Test Evidence Summary

| Suite | Result |
| --- | --- |
| Server unit | 6860 tests pass; coverage 92 % lines |
| Client unit | 10217–10218 tests pass; coverage 98 % lines |
| Spec integration suites | All pass: 7 KPI, 9 Control Lists, 9 strategy-framework |
| KPI e2e app-boot | Pass |
| Manual on Dev (T-18) | K1 466 / 434 / 382 ms; layout at 1728 px and 1024 px; keyboard pass |

There is no `test-report.md`; accepted.

## 6. Validation Summary

`validation-report.md` reports 0 FAIL. The owner resolved the WARNs on 2026-12-09:

- **Fixed in the docs:** figure drift, R-KPI-022 AC.1, design §2.1 / §6.2 / §9 / §11, the `tasks.md` header and RB rows.
- **"The code wins":** for §6.2 (selectors in the editor) and the R-KPI-018 loading state.

## 7. Accepted Warnings and Follow-Ups

| # | Follow-up |
| --- | --- |
| 1 | NFR-KPI-002: injected-failure test for create/update (people, units, audit) |
| 2 | R-KPI-002: a live "Hours" unit check on Dev (writes to the shared DB, so it needs the owner's OK) |
| 3 | NFR-KPI-004: the filter selects' visible focus ring |
| 4 | NFR-KPI-001: 300-row timing and p95 on Dev |
| 5 | Style budget: `kpi-setup` +52 B, `kpi-editor` +6 B over the 4 kB warning |
| 6 | 4R advisories: the seed `down` deletes edited seeded KPIs; child 5 delete/report race; `strategy-framework` `?portfolioId=abc` probable 500 |
| 7 | Foreign integration and e2e suites fail on the scratch environment (`PID_MYSQL_PASSWORD`, schema drift); not this spec's |
| 8 | Offered, not requested: other `'warning'` toast callers; a list of seeded KPIs whose objective is not linked to their indicator |

## 8. Historical Notes

- **Implementer route:** Grok/Cursor was out of usage on 2026-12-01, so the owner chose the Claude Sonnet `akili-implementer` for the whole spec. Reviewers ran on Opus.
- **Visual review:** on 2026-12-02 a review against the interactive mock found 21 real layout errors after every client Reviewer PASS (kaizen lesson 1).
- **QA rework, 2026-12-07:** four post-QA fixes. R-KPI-007 was amended so the objective picker lists only the indicator's linked objectives.

## 9. Diagrams

The spec has no `diagrams/` folder. The interactive mock is https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg (Report KPIs page); its screenshots are in `mockup/`. No baseline diagram slot was made stale.
