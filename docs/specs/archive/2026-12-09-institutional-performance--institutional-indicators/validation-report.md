# Validation Report — Institutional Indicators (KPI setup)

## 1. Document Control

| Field | Value |
| --- | --- |
| Spec path | `docs/specs/institutional-performance/institutional-indicators/` |
| Branch / HEAD | `institutional-kpis` / `fbcae13aa` |
| Date | 2026-12-09 |
| Auditor | Leader session `claude-opus-5-5` (T3) for the builds and the report; an independent read-only Opus auditor for coverage and conformance. The Implementer was Sonnet, so author ≠ auditor holds. |
| Amending spec | `changes/kpi-reporting-year` (reporting year, past years read-only). Its behavior is not counted as drift here. |

## 2. Summary

> **Verdict: PASS with WARN, archive-ready.** No FAIL and no BLOCKED.

| Count | Value |
| --- | --- |
| Requirements | 24 R-KPI + 5 NFR-KPI, of which **23 PASS · 6 WARN · 0 FAIL · 0 BLOCKED** |
| Design-conformance WARN | 3 (§9 log level, §6.2 selectors in editor view, §2.1 folder name) |
| Cross-document figure WARN | 4 (stale numbers in design, tasks and requirements) |
| Build, lint, coverage | all green; 2 component-style budget *warnings* |

None of the WARNs is a behavior defect seen by users. Two are untested-but-implemented properties (NFR-KPI-002, the R-KPI-002 live check). The rest are document drift or measurements narrower than their requirement.

## 3. Task Completion

| Tasks | Result | Evidence |
| --- | --- | --- |
| T-01…T-17 | PASS | Reviewer PASS entries in `execution.md` §2; commits on `institutional-kpis` / `origin/dev` |
| T-18 | PASS (Reviewer PASS on the docs half; Leader checks recorded) | `execution.md` "T-18 — closing", commits `c999567ec`, `07e379e23`, `fbcae13aa` |
| Post-QA reworks (2026-12-07) | PASS | `c8e10936c`, `51e1fa78e`, `ef41a4cc9`, `908899e92`. The R-KPI-007 amendment closed without a Reviewer, by Leader decision (a small single-purpose UI change); recorded in `execution.md`. |

**WARN (document):** the `tasks.md` header still reads `Status: not-started`, and RB-1…RB-3 still read `open`, although T-12 settled RB-1 and RB-2.

## 4. File Existence

| Area | Result |
| --- | --- |
| Server module `domain/entities/institutional-kpis/` (6 entities, write/read/rules services, controller, filter, usage providers) | PASS |
| Control Lists metadata extension (2 tables, metadata service, attribute routes) | PASS |
| Migrations `1795100000000`, `…001`, `…002`, `…003`, `…005` | PASS (all present) |
| Client `ods-admin/kpi-setup/` (page, editor, unit-browse dialog, history dialog, rules mirror plus cases) and the moved `ods-admin/staff-picker/` | PASS |

**WARN (design):** design §2.1 names the folder `providers/`, but the code uses `usage/`. The design's migration list also lacks `1795100000003`.

## 5. Build Integrity

| Check | Command | Result |
| --- | --- | --- |
| Server build | `npm run build` | ✅ exit 0 |
| Server lint (spec paths) | `npx eslint src/domain/entities/institutional-kpis src/domain/entities/control-lists test/institutional-kpis*.ts test/control-lists*.ts test/kpi-*.ts` | ✅ exit 0 |
| Client lint | `npm run lint -- --quiet` | ✅ exit 0 |
| Client build | `npx ng build` | ✅ exit 0. ⚠️ `kpi-setup.component.scss` 4.05 kB and `kpi-editor.component.scss` 4.01 kB exceed the 4 kB **warning** budget; the 8 kB error budget is not reached. The page stylesheet crossed 4 kB with `changes/kpi-reporting-year` T-04 (`a533d48bf`). |

**What these checks cannot reach (KZ-017):**
- `npm run build` excludes `*spec.ts`.
- The server lint covered only the spec's paths.

## 6. Requirement Coverage

Clause-level table: [Appendix A](#appendix-a--auditor-detail-tables). WARN rows:

| Req | Verdict | Gap |
| --- | --- | --- |
| R-KPI-002 | WARN | Clause *"AND IT MUST appear in the KPI editor's unit options … with no deployment"* was owned by a T-18 live check with "Hours". That live check was not run. Only a component test covers it, partially. |
| R-KPI-018 | WARN | The requirement says *loading skeleton*; the code shows a loading bar. Raised as an owner item at T-15 and in visual-review §C; no decision was recorded. |
| R-KPI-022 | WARN | AC.1 still says every seeded KPI year references a 2026 IOB, but the owner decided KPI-035/036/037 are seeded without one (`execution.md` T-12 decisions); the requirement text was not amended. The Dev pre-check result was never recorded; it is mitigated, since T-18 saw the 72 seeded KPIs live. |
| NFR-KPI-001 | WARN | Dev K1 was measured at 72 rows, 3 runs (466/434/382 ms, conclusive). The 300-row timing exists only on the local scratch DB, and no p95 was measured. |
| NFR-KPI-002 | WARN | No injected-failure test for create/update with people, units and audit. The code runs it in one transaction. Carry forward, delete, value + metadata and the seed each have such a test. |
| NFR-KPI-004 | WARN | The filter selects' visible focus ring was not checked. The rest of the keyboard pass is PASS (`execution.md` T-18). |

## 7. Linting & Code Quality

| Check | Result |
| --- | --- |
| `@Roles(ODS_ADMIN, SYSTEM_ADMIN)` and `HumanCredentialGuard` on every KPI write; K11 consumer read open by design | PASS |
| `ServerResponseDto` envelope on every handler; unversioned `/api/institutional-kpis` | PASS |
| Swagger on K0–K11 and CL1–CL4 (NFR-KPI-005) | PASS |
| New entities extend `AuditableEntity` | PASS |
| Client: standalone only, `ApiService` only, no hex literals outside SCSS comments | PASS |

**4R advisory** (non-gating; 8 items in Appendix A). The two that matter most:
1. **Seed rollback.** Reverting `1795100000005` would delete seeded KPIs that people have since edited on Dev.
2. **Child 5 race.** The delete's report-count check reads committed data. Once child 5 registers, a report saved between the check and the delete is not blocked.

Carried forward from `execution.md` (still open):
- 3 T-18 docs advisories
- strategy-framework `?portfolioId=abc` probable 500 (reasoned, not observed)

## 8. Design Conformance

| Item | Verdict | Note |
| --- | --- | --- |
| §9 Observability | WARN | The design says *"`warn` on version conflicts"*. No `warn` exists on the KPI write path; the only `_warn` in the module is in `kpi-reporting-year.resolver.ts:33`. This drift is not recorded. |
| §6.2 Editor view | WARN | The design keeps the selectors visible in the editor. The code renders them only in `@if (state.view() === 'list')` (`kpi-setup.component.html:122`), and R-KPI-018 puts them "inside the list card". Requirement and design disagree, with no owner decision recorded. |
| §2.1 Module layout | WARN | Folder `usage/` against `providers/`; migration `…003` missing from the list. |
| D-KPI-1…17 | PASS | Each decision is reflected in code (Appendix A). |

**Cross-document figure check:**

| Figure | Contradiction |
| --- | --- |
| Migrations owned by this spec | 5 (`0000`, `0001`, `0002`, `0003`, `0005`) against "four migrations" in design §11 and "`0000`–`0003`" in the tasks.md done definition |
| KPI-017/018 | Design §10 still says "KPI-017/018 sums"; the owner decided they have no unit targets |
| Seeded KPIs | C-11 and P-23 say ≈67; the seed has 72 |

These figures agree across documents: 12 endpoints, 6 KPI tables + 2 Control Lists tables, 9 system attributes / 48 value rows, 18 tasks.

## 9. Test Evidence Summary

There is no `test-report.md` (`/akili-test` was not run as a separate phase). Evidence comes from the per-task red/green runs in `execution.md` and the runs below.

| Suite | Result |
| --- | --- |
| Server unit + coverage | 542/542 suites, 6860 tests. Statements 91.95 %, Branches 79.29 %, Functions 89.3 %, Lines 92.03 % (floor 60 %) |
| Client unit + coverage | 429/430 suites, 10217 tests. Statements 97.67 %, Branches 93.4 %, Functions 97.69 %, Lines 98.42 %. The one failed suite was `dropdown.component.spec.ts`: a jest worker SIGSEGV, not this spec. It passes 1/1 re-run alone (known runner flake). |
| Server integration (spec suites) | All PASS: 7 KPI suites, 9 Control Lists, 9 strategy-framework. Foreign suites fail on environment (`PID_MYSQL_PASSWORD` unset, scratch-schema drift). See `execution.md` T-18. |
| Server e2e | `institutional-kpis.app-boot` PASS. Foreign suites fail on environment. |
| Manual / rendered | T-18: Dev K1 timing, 2 widths, keyboard pass. QA approval relayed by the owner 2026-12-09. |

**WARN:** no `test-report.md`.

## 10. Agent Guide / Constitution Impact

| Item | Result |
| --- | --- |
| `docs/ux-ui/design.md` decisions log + `docs/trd/trd.md` §4.1/§4.2 | PASS (T-18, `c999567ec`) |
| `## Constitution Impact` blocks in `execution.md` | None recorded. The module is new, but it follows the existing `domain/entities/<module>` layout, so no child guide is needed. |
| CodeGraph | Re-index recommended at archive. |

## 11. Remediation

All items are document or test follow-ups; none changes behavior. Recommended split:

| # | Item | Suggested action |
| --- | --- | --- |
| 1 | Figure drift (design §2.1, §10, §11; tasks.md header, RB rows, done definition; C-11/P-23) | Fix in the spec docs before archive. Docs only. |
| 2 | R-KPI-022 AC.1 amendment (the KPI-035/036/037 owner decision) | Amend the requirement text before archive. |
| 3 | §6.2 vs R-KPI-018 (selectors in editor view), R-KPI-018 skeleton vs bar | Owner decision. Record it and align the losing document. |
| 4 | §9 `warn` on version conflicts | Either drop it from the design (doc) or add the log line (code follow-up). |
| 5 | NFR-KPI-002 create/update injected-failure test; R-KPI-002 live "Hours" check; filter focus ring; 300-row Dev timing | Accept as follow-ups, or run them. Note: a live "Hours" unit on Dev writes to the shared DB, which needs the owner's OK. |
| 6 | Style budget warnings (+52 B, +6 B) | Accept. |

## 12. Archive Readiness Recommendation

**Ready to archive once the owner accepts the WARNs.** Fixing items 1–2 before the move is cheap and keeps the archive truthful; items 3–6 can be accepted as follow-ups.

```text
/akili-archive institutional-performance/institutional-indicators
```

### 12.1 Owner resolution (2026-12-09)

The owner chose **"fix docs, accept the rest"**, and for §6.2 / R-KPI-018, **"the code wins"**.

**Applied in the spec docs:**

| Document | Corrections |
| --- | --- |
| `design.md` | §2.1 `usage/`; §6.2 selectors live in the list card; §9 version conflict has no log line; §10 seed test wording; §11 lists five migrations with `…0003` in the order; P-23 resolved |
| `requirements.md` | R-KPI-018 loading bar; R-KPI-022 AC.1 exceptions KPI-035/036/037; C-11 resolved |
| `tasks.md` | header status `done`; RB-1…RB-3 closed; done definition lists `0005` |

Forward sweep: the superseded phrases survive only in historical `execution.md` entries, which are append-only.

**Accepted as follow-ups:**
- the NFR-KPI-002 create/update injected-failure test
- the R-KPI-002 live "Hours" check (writes to the shared Dev DB)
- the filter-select focus ring
- 300-row timing and p95 on Dev
- the style-budget warnings (+52 B, +6 B)
- the missing `test-report.md`
- the 4R advisories

**Result:** every WARN is now either fixed or accepted. **Archive-ready.**

---

## Appendix A — Auditor detail tables

## /akili-validate — independent T3 coverage audit
Spec: `docs/specs/institutional-performance/institutional-indicators/` · branch `institutional-kpis` · HEAD `fbcae13aa` · auditor read-only, 2026-12-09.
Amending spec `changes/kpi-reporting-year` (R-KRY-*, migration `1795100000004`, past-year lock) treated as recorded amendment, not drift.

**COUNTS: PASS 23 / WARN 6 / FAIL 0 / BLOCKED 0** (24 R-KPI + 5 NFR-KPI)

Abbreviations: `W` = `server/researchindicators/src/domain/entities/institutional-kpis/kpi-write.service.ts`, `RS` = `…/kpi-rules.service.ts`, `RD` = `…/kpi-read.service.ts`, `C` = `…/institutional-kpis.controller.ts`, `MS` = `…/control-lists/control-list-metadata.service.ts`, `CLC` = `…/control-lists/control-lists.controller.ts`. Client root `client/research-indicators/src/app/pages/platform/pages/administration/ods-admin/kpi-setup/` = `KS/`. Integration suites under `server/researchindicators/test/`. Execution evidence = `execution.md` section named.

### 1. Requirement coverage

| ID | Verdict | Owning task | Code evidence | Test evidence | Note |
| --- | --- | --- | --- | --- | --- |
| R-KPI-001 | PASS | T-02, T-13 | DTO key regex `dto/create-control-list-attribute.dto.ts:37`; dup key 409 `MS:97-101,760-767`; system lock key/type/min/max/required/choices-add-only `MS:173-206,770-777`; delete system 409 `MS:275-276`; required w/o default on non-empty list 400 `MS:116-120`; back-fill `MS:136-144`; is_system never from API `MS:133` + `forbidNonWhitelisted`; roles `CLC:354,378,412,442` | `test/control-lists-metadata.integration-spec.ts` "201: back-fills the default on EVERY existing value", "409 on a second attribute with the same key…", "DELETE -> 409 naming it; the attribute and stored value remain" (BUT clause), `it.each` key/type/min/max, "PATCH {isRequired:false} … -> 409", "PATCH name, order and default -> 200", role matrix AC.3, "deleting a non-system attribute deletes its stored values"; client `control-lists.component.spec.ts` (T-13) | All scenario + BUT/AND clauses covered |
| R-KPI-002 | **WARN** | T-02, T-03, T-16, T-18 | validation + atomic save `control-lists.service.ts:419-505` (`writeValueMetadata` inside the value transaction :472-483); omitted keeps / null clears `MS:297-350`; client value form one control per type `configuration/control-lists/control-lists.component.html:260-293`; Metadata column; race fix `attributesLoading` :117,151 | `control-lists-metadata.integration-spec.ts` "201 with valid metadata", invalid `it.each` (wrong type, CHOICE outside, undeclared `allow_unit_targets`), "PATCH: omitted keeps, null clears…", "a failing metadata insert leaves NO value row" (BUT must NOT create) | Clause "AND IT MUST appear in the KPI editor's unit options with those rules, with no deployment" — coverage table assigns **T-18 live check with "Hours"**; no such check is recorded in execution.md T-18. Partially backed by `kpi-editor.component.spec.ts` "does not offer a deactivated value or a value lacking required metadata" (options come from the by-key read), but the end-to-end "Hours" check owed by T-18 was not run |
| R-KPI-003 | PASS | T-03 | `MS:383` `getValuesByKey`, `MS:461` `forValueIds`; typed coercion `MS:508-512`; export `control-lists.module.ts:46,52`; type `control-lists.types.ts:58-60`; client param `shared/services/api.service.ts:360` | `test/control-lists-metadata-reads.integration-spec.ts` "by-key read returns typed JSON metadata (true, 0, false, 2.5, null) - not the stored strings" (AND IT MUST JSON types), "org.level (no attributes) equals its pre-change shape plus metadata: {} - field by field" | — |
| R-KPI-004 | PASS | T-04 | `src/db/seeds/kpi-list-attributes.seed.ts:275-295` (`INSERT … WHERE NOT EXISTS`), migration `1795100000002-seedKpiListAttributes.ts`; hint period fix `1795100000003-addPeriodToKpiLevelHints.ts` (rework A10, execution "Batch 3") | `test/kpi-list-attributes-seed.integration-spec.ts` "inserts 9 attributes and 48 rows, a second run inserts 0, and lists and values are unchanged" (BUT must NOT create/rename/re-key), "stores each tabled value against its value id", "still seeds Count when its code was renamed", "fails naming value 3 when it sits in list 2" | — |
| R-KPI-005 | PASS | T-07, T-11, T-16 | number = MAX+1 under portfolio lock `W:214-221`, `lockPortfolio` `W:1076-1089`; identity never deleted (delete removes only the year row `W:441`); body Id 400 via `kpiPipe` `forbidNonWhitelisted` `C:84-88`; preview `KS/components/kpi-editor/kpi-editor.component.ts:426`, lock text `…kpi-editor.component.html:43` | `institutional-kpis-write.integration-spec.ts` "R-KPI-005 AC.1: two concurrent creates overlap and get two different numbers", "R-KPI-005 scenario Never reused: highest issued 135 -> … KPI-136" (BUT not KPI-135); `institutional-kpis.controller.spec.ts` "POST with an id in the body is 400", "PATCH with an id in the body is 400 (R-KPI-005)"; editor spec "shows the next Id as a preview with the lock text" | — |
| R-KPI-006 | PASS | T-06, T-07, T-15, T-16 | ordered completeness `RS:316-350` (TBD case-insensitive :324, one counted unit-target item :325-335); labels `RD:1013-1050` ("Target missing for N unit(s)"); only indicator+statement required (`dto/create-kpi.dto.ts`) | `kpi-rules.service.spec.ts` completeness table (+renamed pass); `dto/kpi-write.dto.spec.ts` "R-KPI-006: indicator and statement are enough", "a blank or 501-character statement is 400"; list spec "renders the KPI cell … the missing text"; editor spec "updates the missing list live" | Scenario "BUT must NOT block the save" satisfied by DTO + write tests |
| R-KPI-007 | PASS | T-07, T-16 | `W:732-760` indicator-level + portfolio, objective same portfolio+year; move = `action: 'move'` `W:356-362`; picker linked-only/disabled/(not linked)/clear/preselect `KS/kpi-editor.util.ts:108`, `kpi-editor.component.ts:190-200` | `institutional-kpis-write.integration-spec.ts` "R-KPI-007: an objective of another year is 400", "R-KPI-007 AC.2 / year isolation: editing or moving the 2027 year leaves 2026 untouched"; `kpi-editor.component.spec.ts` "lists only the objectives linked…", "no indicator: … disabled", "keeps a stored objective that is not linked, with a suffix", "changing the indicator clears…", "preselects the only linked objective", "shows the move message…"; `kpi-editor.util.spec.ts` | Amendment 2026-12-07 implemented as written |
| R-KPI-008 | PASS | T-06, T-07, T-16 | `RS:181-208` membership/inactive only when set; required metadata `RS:210-235`; bounds/decimals by metadata `RS:364-382`; rules read only `listKey/isActive/metadata` (`RS:7-18`) | `kpi-rules.service.spec.ts` validate/resolve run twice: "original labels" + "renamed labels and changed codes" (scenario *Renamed value still validates*), bound rows incl. accept 100/0 (AND IT MUST); client mirror `KS/kpi-rules.spec.ts` + checksum `KS/kpi-rules.cases.spec.ts`; editor spec "keeps the stored deactivated value, marked inactive" | — |
| R-KPI-009 | PASS | T-06, T-07, T-16 | availability `RS:311-313`; reject set / coerce stored `RS:238-256`; server sum `RS:285-301`; client mirror + target section confirm `KS/components/kpi-target-section/kpi-target-section.component.ts:52-77` | `institutional-kpis-write.integration-spec.ts` "R-KPI-009 AC.2: BY_UNIT stores the server sum (12), ignoring a client target of 99" (scenario KPI-017), "BY_UNIT with a percentage unit is 400; by-unit kept in storage coerces when units drop to one" (scenario *Percentage* AND IT MUST 400); `kpi-editor.component.spec.ts` "offers Targets by unit only when…" | Owner amendments 2026-12-07 (no sum while a unit target is invalid; blur-raise to min) recorded in execution "Rework after T-16" |
| R-KPI-010 | PASS | T-06, T-07, T-16 | reject/coerce SMT `RS:258-270`; cap 409 `W:1025-1048`; portfolio lock serialises `W:1076`; editor hint/warning `kpi-editor.component.html:355,367`, remaining text `kpi-editor.component.ts:363` | `institutional-kpis-write.integration-spec.ts` "R-KPI-010 AC.2: two concurrent SMT updates … exactly one gets 409", "scenario Third SMT KPI: other years and other indicators are not counted" (BUT clause), "AC.1: SMT Yes with a Tactical level is 400; changing … to Tactical resets it to No"; editor spec "resets SMT to No when the level changes Strategic -> Tactical", "leaves an unset SMT unset" | — |
| R-KPI-011 | PASS | T-07, T-16 | `W:956-990` duplicate 400, only new carnets must be active; replace `W:1266-1288`; inactive chip `ods-admin/staff-picker/staff-picker.component.html:65`; legacy hint `kpi-editor.component.ts:245` | `institutional-kpis-write.integration-spec.ts` "R-KPI-011/012 AC.1: people and units are stored, replaced and reordered; bad carnets and units are 400"; `institutional-kpis-read.integration-spec.ts` "K2: … an inactive person are flagged" | — |
| R-KPI-012 | PASS | T-07, T-09, T-17 | `W:992-1022` only new units checked; joint-reporting seam 409 `W:316-326`; struck chip `KS/components/kpi-unit-picker/kpi-unit-picker.component.html:26`; Browse `selectionMode="multiple"` `unit-browse-dialog.component.html:49` | write integ "R-KPI-012: a stored unit outside the year structure is kept on save; a new one is rejected"; delete-CF integ "R-KPI-012 AC.2: joint reporting off is 409 while the seam reports 2 … allowed at 0"; `unit-browse-dialog.component.spec.ts`, `kpi-unit-picker.component.spec.ts` (T-17) | — |
| R-KPI-013 | PASS | T-08, T-17 | `W:387-446`: lock, version, seam 409 `W:413-419`, snapshot log first `W:427-440`, physical delete `W:441`; UI blocked text `kpi-editor.component.ts:407` | delete-CF integ "scenario Delete in one year: 2027 is removed … 2026 and the identity stay unchanged" (AND IT MUST), "the delete snapshot holds every field, the people, the units and their targets", "AC.2: a seam provider reporting N=2 blocks the delete with 409", "when the snapshot log insert fails the delete fails with it", "AC.1: delete then carry forward into the emptied year recreates it…" | "Past years remain editable and deletable (Q-7)" is superseded by R-KRY-004 (recorded in `changes/kpi-reporting-year/requirements.md:9`); no back-pointer in this R-KPI-013 (advisory A7) |
| R-KPI-014 | PASS | T-07, T-08, T-09, T-17 | one log row per write `W:349-362`; no-op returns early `W:339-347`; K8 keyed by portfolio/year/kpi `RD:311-364`; display labels; History dialog `KS/components/kpi-history-dialog/*` | write integ "R-KPI-014 AC.1: a no-op update keeps row_version and writes no log row"; read integ "K8: the year History keeps a KPI deleted in the year with its snapshot, the deadline row …, filtered by KPI", "K8: the Created entry names every id"; list spec "reads every KPI of the year, so a KPI deleted in it is listed" | — |
| R-KPI-015 | PASS | T-07, T-16 | version check `W:291-293,410-412`; `UPDATE … WHERE row_version = :version` `W:1231-1236`; message `W:1050-1074`; client Reload `kpi-editor.component.ts:709`, browser-formatted time `KS/kpi-editor.util.ts:211` | write integ "R-KPI-015 AC.1: a stale version is 409 naming the user and time; nothing is saved"; delete-CF "stale version is 409 and nothing is deleted" | — |
| R-KPI-016 | PASS | T-08, T-17 | `W:452-582`: last year 400 `W:459-467`, empty source 400, no IOB 409 `W:502-505`, Y+1 has KPIs 409 `W:507-511`, INSERT…SELECT with `OBJECTIVE_BY_CODE` `W:156`, target NULL + previous target; toast `KS/kpi-setup.component.ts:152-156` | delete-CF integ "scenario Next year objectives missing: 409 … NOT ONE 2027 row" (BUT clause), "2027 already holding one KPI year is 409", "the portfolio last year and a year without KPIs are 400", "scenario Copy / AC.2: … objective mapped by CODE with one unmatched, 2026 untouched" (AND IT MUST), "a failure after the copy was written leaves no 2027 row"; list spec carry-forward block | — |
| R-KPI-017 | PASS | T-08, T-14 | `W:655-711` (≤200, clear, audited with `kpi_id NULL`); blur/Enter `KS/kpi-setup.component.html:98-114` | delete-CF integ "R-KPI-017 AC.1: save, clear and read per portfolio-year; another year is unaffected; every change is audited without a KPI"; read integ "K8 … the deadline row" | Past-year deadline lock is the amendment (R-KRY-004) |
| R-KPI-018 | **WARN** | T-09, T-14, T-15 | cards over whole year `RD:147-180`; context/defaultYear `RD:201-241` (RY default = amendment R-KRY-003, noted in-line in R-KPI-018); table `KS/components/kpi-table/kpi-table.component.html` (badges :49-57, `pSortableColumn`×7, paginator, resizable); export `KS/kpi-setup.component.ts:95-118` | read integ "K1: … cards … sorted", "cards count the whole year, not a page (30 rows)"; `kpi-setup-list.component.spec.ts` (filters alone/AND/Clear, persistence round trip, states, export filtered+sorted, aria-sort, 10/25/50/100) | States clause says *"loading skeleton"*; code renders a loading **bar** (spec test "shows the loading bar while the year is read"). Raised as owner item in execution T-15 advisory and `visual-review-2026-12-02.md` §C; no owner decision recorded. Cosmetic, low risk |
| R-KPI-019 | PASS | T-16, T-17 | editor `KS/components/kpi-editor/*`: statement-first text `…html:423`, Save disabled text `…ts:404`, all-complete `…ts:355`, last updated `…ts:397`, unsaved prompt `guardDiscard` `…ts:25`, segmented `kpi-segmented` (aria-pressed) | `kpi-editor.component.spec.ts` "header, banner and Save (R-KPI-005, 006, 019 AC.1)" block, options block, KZ-015 transitions (level, target mode, units) | Selectors hidden in editor view — see design D2 |
| R-KPI-020 | PASS | T-10 | `usage/kpi-framework-usage.provider.ts:18-57` (own `parent_id` roll-up), `usage/kpi-control-list-usage.provider.ts:44-70` (guarded register), `usage/kpi-org-unit-usage.provider.ts` | `institutional-kpis-usage.integration-spec.ts` "rolls KPI years up … by summing", "refuses to delete an indicator with KPIs with a 409 naming KPIs", "…an IOB with KPIs…", "…a used unit of measure with a 409 proposing deactivation", "counts the Control Lists provider once after the module initialises twice", "names KPI setup in the usage breakdown and blocks the delete of a unit" | — |
| R-KPI-021 | PASS | T-08, T-09, T-12 | K11 `C:183-206` (no `@Roles`), `RD:284-294`; registry dedup by `consumerName` `kpi-report-count.registry.ts:27-30` | read integ "K11: returns every KPI year … with the seam counts, and [] for a year with none"; seed integ "K11 readYear(2, 2026) returns the 72 seeded KPI years"; `kpi-report-count.registry.spec.ts`; delete-CF seam N=2 tests (AC.2) | AC.1 reached at service layer, not HTTP (recorded) |
| R-KPI-022 | **WARN** | T-12 | `src/db/seeds/institutional-kpis.seed.ts`, data `seed-data/institutional-kpis.data.ts` (72 `code: 'KPI-'` rows), migration `1795100000005-seedKpisAsOf20261203.ts`; sha256 recorded execution.md:546 | seed integ "holds the migrated data: 72 KPIs, 72 years, 94 units, 72 logs and the deadline", "(a) a second run … inserts nothing", "(b) an unknown indicator code rejects naming the KPI and writes nothing"; `institutional-kpis.data.spec.ts`; dist check execution T-12 (71,143 bytes) | (1) AC.1 still reads "every KPI year references an existing indicator **and IOB** of 2026", but KPI-035/036/037 are seeded with `objectiveCode: null` (3 rows, owner decision recorded execution.md:569,584) — the requirement text was not amended. (2) T-12 Done criteria "Dev pre-check result recorded" — execution.md:654 "Still owed before Dev: the owner's read-only Dev pre-check" and no result is recorded later; de-facto mitigated (T-18 saw 72 seeded KPIs live on Dev) |
| R-KPI-023 | PASS | T-11, T-14 | `C:104` class `RolesGuard`; `@Roles(ODS_ADMIN, SYSTEM_ADMIN)` on K0–K10 (`C:124,148,171,229,258,283,315,349,376,402,437`); `HumanCredentialGuard` on K4,K5,K6,K7,K9 (`C:284,316,350,403,438`); K11 no roles `C:183-197`; client `app.routes.ts:397-399` `canMatch: [odsAdminGuard]` | `institutional-kpis.controller.spec.ts` "roles over HTTP, per handler" (real guard, 5 roles), "there are five writes … machine credentials", "K11 … stays open"; `app.routes.spec.ts:213`; `alliance-sidebar.component.spec.ts:655-779` | — |
| R-KPI-024 | PASS | T-14 | `shared/components/alliance-sidebar/alliance-sidebar.component.ts:137-147` (after *Institutional Objectives*, `pi-sliders-h`) | `alliance-sidebar.component.spec.ts` expanded + flyout + per-role absence | — |
| NFR-KPI-001 | **WARN** | T-09, T-15, T-18 | one SQL per table, no N+1 (`RD` header comment) | `institutional-kpis-read-timing.integration-spec.ts` "K1 of 300 KPI years: p95 <= 500 ms, three runs with a spread under 30 %" (local scratch DB); client filter benchmark 3.87/3.89/3.85 ms (execution T-15); Dev K1 466/434/382 ms (execution T-18) | Target is "300 KPI years … on Dev (p95)". Dev measured at **72** rows, 3 runs, no p95 — T-18 open gap 1. 300-row p95 exists only locally |
| NFR-KPI-002 | **WARN** | T-07, T-08, T-04, T-12 | every write in `dataSource.transaction` (`W:184,279,398,456,670`); value+metadata `control-lists.service.ts:472-483`; seeds on dedicated runner | injected-failure tests exist for carry forward ("a failure after the copy was written…"), delete ("when the snapshot log insert fails…"), value+metadata ("a failing metadata insert leaves NO value row"), seed ("(b) … writes nothing") | Verification method "integration tests with an injected failure" is **missing for create/update with people, units and audit** (no failing-insert test in `institutional-kpis-write.integration-spec.ts`; only a `forValueIds` spy at :312). Atomicity holds structurally (single transaction) but is not proven by test |
| NFR-KPI-003 | PASS | T-11 | see R-KPI-023; rules server-side in `RS` | controller role matrix + rules tables + client mirror on the same case table | — |
| NFR-KPI-004 | **WARN** | T-15, T-16, T-17, T-18 | `p-dialog [modal] [closeOnEscape] [focusTrap]` `kpi-history-dialog.component.html:4-9`, `unit-browse-dialog.component.html:3-8`; aria-pressed segmented; Data column text cue | list spec "closes on Esc … gives focus back"; keyboard pass table (execution T-18) | "every control keyboard reachable **with visible focus**" — T-18 records "Not checked: the selects' visible focus ring (computed outline `none`)" (open gap 2) |
| NFR-KPI-005 | PASS | T-02, T-11 | K0–K11: `@ApiTags/@ApiBearerAuth` `C:102-103`, `@ApiOperation` + per-param `@ApiQuery/@ApiParam/@ApiBody` on all 12; CL1–CL4 `CLC:345-450` with `@ApiOperation/@ApiParam/@ApiBody`; CL5 `metadata` `@ApiPropertyOptional` `dto/create-control-list-value.dto.ts:116-129` | `institutional-kpis.swagger.spec.ts` "documents exactly K0-K11, unversioned…", "declares its per-param query, path and body on every handler"; `control-lists.controller.spec.ts:165-176` CL1–CL4 decorator presence | CL1–CL4 declare no response types (`@ApiOkResponse`/`@ApiConflictResponse`), consistent with the module's older routes |

### 2. Design conformance (§2–§8, D-KPI-1…17)

| Item | Verdict | Evidence | Note |
| --- | --- | --- | --- |
| §2.1 composition | WARN (doc) | providers live in `institutional-kpis/usage/`, design says `providers/`; extra files `kpi-exception.filter.ts` (design §4 *Lock conflicts*, amended T-11), `kpi-diff.util.ts`, `kpi-reporting-year.resolver.ts` (amending spec) | Migration list omits `1795100000003-addPeriodToKpiLevelHints` (added by rework A10, recorded execution "Batch 3") |
| §2.2 client composition | PASS | all listed components present; extra `kpi-segmented` (rework A1, recorded) | `kpi-table`, `kpi-filters`, `kpi-summary-cards`, `kpi-target-section` have no co-located spec (covered via `kpi-setup-list` / `kpi-editor` specs) — advisory |
| §3.1 tables, FKs | PASS | migration `1795100000001` RESTRICT everywhere, CASCADE on people/units (:117,:136); all entities extend `AuditableEntity` | — |
| §3.2 CL tables | PASS | `1795100000000`, entities extend `AuditableEntity` | — |
| §3.3 invariants 1–7 | PASS | inv 2 `W:214-221`; inv 3 `RS:285-291`; inv 4 `RS:241-256`; inv 5 `W:1025-1048` + lock; inv 6 `W:732-760`; inv 7 `W:339-347,1231-1236` | — |
| §3.4 seeds | PASS | dedicated runner + `WHERE NOT EXISTS`; values by id | Dev pre-check result not recorded (R-KPI-022 note) |
| §4 K0–K11, route order | PASS | `C` literal routes before `:kpiYearId` (`C:365`); controller spec route-order block; e2e `institutional-kpis.app-boot.e2e-spec.ts` | 12 handlers = 12 endpoints |
| §4 CL1–CL6 | PASS | `CLC:345-450`, by-key `:459` | — |
| §5.1 write pipeline | PASS | `W:183-385`, reject-vs-coerce `RS:143-304`, coercions logged `W:350-353` | — |
| §5.2–§5.7 | PASS | completeness, delete order, carry-forward order, providers, seam, metadata reads as designed | — |
| §6.1 nav/guard | PASS | route + sidebar | — |
| §6.2 page layout | **WARN** | selectors are inside `@if (state.view() === 'list')` `KS/kpi-setup.component.html:122-178`; design says the editor keeps "header, selectors and deadline visible" | Requirement R-KPI-018 places selectors "inside the list card", so req and design disagree; raised as owner item (execution.md:445, visual-review §C) with no recorded decision |
| §6.3–§6.7 | PASS | own p-table, aria-sort via `pSortableColumn`, export util, segmented aria-pressed, 409 Reload, unit picker modal tree, Metadata fields button, tokens (hex only in SCSS comments) | — |
| §8 security | PASS | roles/guards as table above; K11 email per P-33 | — |
| §9 observability | **WARN** | design: "`warn` on version conflicts"; `W` has a single `logger._log` (`W:577`, carry forward) and no `_warn` anywhere in the module except `kpi-reporting-year.resolver.ts:33` | Unrecorded drift, low risk |
| §11 rollout | WARN (doc) | "down of the four migrations" — this spec owns five (`…0000`, `…0001`, `…0002`, `…0003`, `…0005`) | see figure check |
| D-KPI-1…17 | PASS | D-4 physical delete `W:441`; D-5 1/0; D-6 explicit version `W:1231`; D-9 own p-table; D-11 K10 projection; D-12 `staff-picker` moved with `inputId` (`ods-admin/staff-picker/staff-picker.component.ts:47,65-66`, used as `kpiOwnerPicker`/`kpiCustodianPicker`); D-13 `OBJECTIVE_BY_CODE`; D-14 `api.service.ts:360`; D-15 existing lists; D-16 K0; D-17 portfolio lock on K4–K7 and K9 | — |

### 3. Cross-document figure check

| Figure | requirements | design | tasks | execution / code | Verdict |
| --- | --- | --- | --- | --- | --- |
| Endpoints | 12 named in §8 | K0–K11 (12) | "Swagger shows K0–K11" | 12 handlers; spec "covers all twelve operations K0-K11" | consistent |
| KPI tables | "six tables" | 5 KPI + 1 settings | "six tables" (T-05) | migration `…0001` six tables | consistent |
| CL tables | 2 | 2 | 2 | 2 | consistent |
| System attrs / value rows | 9 / 48 | 9 / 48 | 9 / 48 | integ "9 attributes and 48 rows" | consistent |
| Seeded KPIs | C-11 "67" (UNVERIFIED); R-KPI-016 scenarios "67"; R-KPI-022 "72 of 134" | P-23 "≈67" (UNVERIFIED, owned by T-12) | 72 | data file 72; integ 72 | C-11/P-23 left stale after settlement (scenarios are illustrative) — doc WARN |
| KPI-017/018 | marked units, no target | §3.4 no unit targets **but §10 "KPI-017/018 sums"** | no target | no target | design §10 stale — doc WARN |
| Seed objective | AC.1 "every KPI year references … IOB of 2026" | — | — | 3 seeded with no objective (KPI-035/036/037) | contradiction — WARN (R-KPI-022) |
| Migrations | — | §2.1 lists 0000,0001,0002,0005; §11 "four migrations" | Done definition "`17951…0000`–`0003`" | five owned: 0000,0001,0002,0003,0005 (0004 = amending spec) | contradictions — doc WARN |
| Tasks | — | §14 "18" | "18 tasks" | 18 done | consistent |
| tasks.md status | — | — | header **"Status: not-started"**, "Last updated 2026-12-01"; RB-1…RB-3 "open" | all T-01…T-18 done; RB-1/RB-2 settled in T-12 | stale header — doc WARN |
| Seeded units | — | — | — | 94 units (integ) | n/a |

### 4. Quality

| Check | Verdict | Evidence |
| --- | --- | --- |
| `@Roles(ODS_ADMIN, SYSTEM_ADMIN)` on every KPI write | PASS | `C:283,315,349,402,437` + `HumanCredentialGuard` `C:284,316,350,403,438`; class `RolesGuard` `C:104` |
| Admin reads roles | PASS | K0,K1,K2,K3,K8,K10 `@Roles`; K11 intentionally open |
| CL1–CL4 roles | PASS | `@Roles(SYSTEM_ADMIN, TECHNICAL_SUPPORT)` `CLC:354,378,412,442` (C-7 unchanged) |
| `ServerResponseDto` envelope | PASS | every handler `ResponseUtils.format`; errors via `KpiExceptionFilter` delegating to `GlobalExceptions` (`kpi-exception.filter.ts:61-65`) |
| Swagger K0–K11, CL1–CL4 | PASS | see NFR-KPI-005 |
| Audit fields | PASS | all 8 new entities extend `AuditableEntity`; `created_by/updated_by` from `CurrentUserUtil` (`W:188,1232`); controller spec "the write service behind K5 sees the request user" |
| Unversioned routes | PASS | no `@Version`; e2e "a /api/v1 path is not mounted" |
| Client standalone, no NgModule | PASS | 14 `@Component` in kpi-setup, no `NgModule` / `standalone: false` |
| ApiService only (no HttpClient) | PASS | `grep HttpClient` over kpi-setup, staff-picker, control-lists components → 0 |
| No hex literals | PASS | only occurrences are in SCSS comments (`kpi-unit-type.scss:3-5`, `kpi-segmented.component.scss:1-3`, `unit-browse-dialog.component.scss:28`) |
| Suites | PASS (as recorded) | execution T-18: server unit 6860, client 10218, all KPI/CL integration + KPI e2e green; foreign suites fail on environment |

### 5. 4R advisory (non-gating, max 8)

1. **Readability** — `kpi-write.service.ts` (1,330 lines) and `kpi-read.service.ts` (1,052) carry create/update/delete/carry-forward/deadline and every read; a split (carry-forward + deadline out of the write service; history display out of the read service) would ease child 5's integration.
2. **Reliability** — the delete and joint-reporting seam reads run on the provider's own connection (committed data only, `W:376-385` comment). When child 5 registers, a report committed between the seam read and the delete commit is not blocked; child 5 should take the portfolio lock or the design should state the window.
3. **Resilience/observability** — no `warn` log on version conflicts (design §9); add one in `versionConflict` (`W:1050`).
4. **Risk** — seed `down` (`1795100000005`) deletes every KPI with a `seed` log row, including KPIs edited since (accepted advisory 4 in T-12). Dev now holds real edits (Manuel, 2026-12-09, seen in T-18): a revert would destroy them. Worth a rollout note.
5. **Risk** — non-system attribute min/max tightening or choice removal leaves stored values invalid (T-02 advisory, still open); the KPI rules then reject only on *set*, so stale invalid metadata surfaces late.
6. **Readability (docs)** — R-KPI-013 ("Past years remain editable and deletable") and R-KPI-017 carry no back-pointer to `changes/kpi-reporting-year` (R-KPI-018 does); add the same one-line amendment note at archive.
7. **Reliability (tests)** — `kpi-table`, `kpi-filters`, `kpi-summary-cards`, `kpi-target-section` have no co-located spec; client convention is a co-located `*.spec.ts`. Behaviour is covered through the parent specs.
8. **Risk (docs)** — tasks.md header (`Status: not-started`), RB-1…RB-3 `open`, design §10/§11 and tasks §5 migration ranges are stale; fix before archive so the archived record is self-consistent.
