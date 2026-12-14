# Execution Log — Institutional Performance / Institutional Indicators (KPI setup)

## 1. Document Control

| Field | Value |
| --- | --- |
| Spec path | `docs/specs/institutional-performance/institutional-indicators/` |
| Branch | `institutional-kpis` |
| Execution started | 2026-12-01 |
| Approval mode | `gated` in the spec; the owner's standing direction is to run autonomously until `FATAL_FAIL` (routine gates auto-pass; HALT, Pivot, budget tripwire, `FATAL_FAIL` and destructive actions still stop) |
| Leader | Claude Code, `claude-opus-5-5` (T1) |
| Implementer | **Planned:** Grok (`grok-4.7-medium`) via Orca/Cursor, the owner's standing route. **Actual from T-01:** Claude `akili-implementer` wrapper (`sonnet`, T2) — see §1.1 |
| Reviewer | Claude `akili-reviewer` wrapper (`opus`, T3, read-only) — author ≠ auditor holds (sonnet ≠ opus) |
| Local test DB | `ARI_TEST_MYSQL_*` = 127.0.0.1:3307 `ari_scratch_test`; pre-check 2026-12-01: reachable, migrations through `1795000000003` applied (`migration:show` on `orm.test.config.ts`, ANSI stripped) |
| Budget (design §14) | 18 tasks · ≈ 6,500 LOC (server ≈ 3,600 · client ≈ 2,900) · ≈ 27 review rounds · tripwire check after T-07 |

### 1.1 Implementer route change (2026-12-01)

- **Runtime event:** the T-01 Grok worker (Orca dispatch `ctx_d9f14f69dc34`, `cursor-agent --model grok-4.7-medium`) started but Cursor answered *"You're out of usage. Switch to Auto, or ask your admin to increase your limit to continue."* No work was done and the tree was unchanged. The Leader closed the terminal.
- **Decision (owner, 2026-12-01):** asked to choose between the Claude Sonnet worker, Cursor on Auto, or waiting for the Grok quota, the owner chose **Claude Sonnet worker**. From T-01 onward the Implementer is the `akili-implementer` wrapper (`sonnet`).
- **P-17 first step (run by Leader before the dispatch):** after `git fetch`, newest migration on `origin/dev` = `1795000000003-seedStrategyFramework.ts`, on `origin/staging` = `1792764939185-mergeTipHandleDuplicates.ts` → no renumber, `17951…` stands.

### 1.2 Resume point (2026-12-01, session end — read this first)

- **State:** 12 / 18 done — T-01…T-11 and T-13, all committed on `institutional-kpis` (last code commit `9eb6fb268`), **nothing pushed** (owner pushes). Working tree clean. Server lane complete except T-12.
- **Next eligible:** **T-14** (staff picker move, route, sidebar item, page shell — client) → then T-15 and T-16 (both depend only on T-14; same package, so one at a time) → T-17 (after T-16) → T-18 (after T-12, T-13, T-15, T-17).
- **T-12 (seed 2026 KPIs) is blocked on the owner:** needs `2026_Strategic-Objectives-Tracking-Tool.xlsx` and a Dev read-only pre-check. It must also assert K11 returns the seeded 2026 year (R-KPI-021 AC.1 seeded half — no other task owns it).
- **Process in force:** Leader orchestrates only (all code to a fresh `akili-implementer` per task, kept alive through FAIL/rework, released after PASS); Reviewer `akili-reviewer` (opus); evidence re-run by the Leader; full server/client suite re-run after each worker. Client UI is committed only after the owner sees it (owner may ask the Leader to check it in Chrome — the Claude-in-Chrome extension works; the owner logs in via SSO, the Leader never enters credentials). Never apply migrations to Dev — the owner does (`npm run migration:execute`); the Control Lists screen worked on Dev on 2026-12-01, so `1795100000000` and `…0002` are applied there; confirm `…0001` (KPI tables) is applied before the owner checks T-14 against Dev. Commit automatically, never push, no Co-Authored-By trailer.
- **Mockups for the KPI screens:** `mockup/kpi-setup-list.png`, `mockup/kpi-setup-editor.png` (real images). The family `.dc.html` mockups render as unfilled templates (structure only).
- **Forward pointers for the client tasks (consolidated from the entries below):**
  - **T-14:** API is `/api/institutional-kpis/...` unversioned (K0–K11, design §4); roles ODS Admin + System Admin.
  - **T-14/T-17:** carry-forward toast "<m> without a matching objective" = source objectives with no same-code objective in Y+1 (D-1); K7 returns `{copied, withoutObjective}` (200).
  - **T-16:** client rules mirror of `kpi-rules.cases.ts` with a checksum test; assert `count === orgUnitIds.length`; Yes/No targets travel as 1/0 on reads AND writes, shown via the unit's `value_type` (D-KPI-5 amended); request fields `owners`/`custodians` (carnet lists) and `units` (`{orgUnitId, unitTarget?}[]`); targets JSON numbers, ≤ 4 decimals; the 409 version-conflict time is formatted in the browser from ISO `changedAt`.
  - **T-16/T-17:** two kinds of 409 — version conflict (user + time, Reload dialog) vs lock conflict (`errors.retryable: true`, "try again", no Reload) — design §4 *Lock conflicts*; a cleared deadline arrives as `null` (K1 and K9).
  - **T-17:** K8 history passes `changes` through untouched — render `coercions`, `code`, `carry_forward` entries and the delete snapshot.
- **Open items for the owner (not blocking):** pre-existing `strategy-framework.controller.ts:85` `SetUpInterceptor` → `?portfolioId=abc` likely 500 with raw SQL text (reasoned, not observed on that route); child 5 contract notes (T-08/T-11 entries).
- **Budget:** design §14 re-estimated ≈ 21,500 LOC (server ≈ 17,000 — essentially reached; client ≈ 4,500 — T-13 only so far); review rounds used ≈ 22 of ≈ 27 — expect the client tasks to push past the round estimate; check at T-16.
- **To resume:** `/akili-resume institutional-performance/institutional-indicators` or `/akili-execute institutional-performance/institutional-indicators` (starts at T-14).

## 2. Task Execution History

### T-01 — Attribute tables, entities and migration — PASS (attempt 2)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort medium
- runtime events: provider-limit (Grok/Cursor out of usage, dispatch `ctx_d9f14f69dc34`) ×1 → route changed by owner decision (§1.1); no work lost
- continuations: 1 (Disqualifier owed: `migration:generate` showed FK/index lines for the two tables; Leader ruled `@Index`/`@JoinColumn` declarations in scope per child-3 entities)
- files changed: `src/db/migrations/1795100000000-createControlListAttributes.ts` (new); `domain/entities/control-lists/entities/control-list-attribute.entity.ts` (new); `…/control-list-value-attribute.entity.ts` (new); `…/control-list-attribute.entity.spec.ts` (new); `domain/entities/control-lists/control-lists.module.ts`
- Implementer verification: up/down/up on test DB quoted; falsifier 1 red `Tests: 1 failed, 7 passed, 8 total` (metadata `@Index` removed); falsifier 2 red `ERROR 1062 … for key 'control_list_attributes.uq_cla_list_key'` with index vs `dup_rows = 2` without; generate (test config) 162 lines, `grep -c -E "control_list_attributes|control_list_value_attributes"` → `0`
- evidence re-run (Leader, inline): **VERIFIED** — `npx jest src/domain/entities/control-lists --silent` → 17 suites / 290 tests passed; `npx eslint` 5 files exit 0; `npm run build` exit 0
- Reviewer (`akili-reviewer`, opus): **FAIL** — verbatim issue:
  > 1. Discovered Issue: The `down()` non-system-attribute guard (`SELECT COUNT(*) … WHERE is_system = 0` → throw) was never executed — the Implementer reports it "not exercised"; the only `down` run was the happy path on empty tables. Yet the migration docstring asserts it ("It fails naming the count when a non-system attribute exists… so a revert never silently discards data"), an unobserved claim. Violated Rule: `design.md` §11 Rollout; root `CLAUDE.md` §4.3 KZ-014/K-004; reviewer contract §5 / K-006. Remediation: on the test DB insert one `is_system = 0` attribute, run the revert, expect `Cannot drop control_list_attributes: 1 non-system attribute(s) exist`, confirm both tables still exist, delete the row, revert again (success), re-apply; quote the observed error; fix the guard if it does not fire.
- ADVISORY (recorded, non-gating): entity docstrings still say "No relation is declared" (stale after continuation 1); migration docstring "the `max_value` apply to NUMBER attributes only" is garbled; the migration-text index assertion is brittle beside the metadata one; P-17 remote check — already run by the Leader before dispatch (§1.1); the generate grep substitute cannot see an index on another table referencing these two (none exists today); `AuditableEntity` on the value table follows task text + proposal §5.3.1
- spawns: implementer 53 calls (25 + 28), 134,993 tokens, ended complete; reviewer not reported by host

**Attempt 2** (2026-12-01) — same Implementer (kept alive through the FAIL, owner rule), effort high
- files changed: migration docstring; both entity docstrings (comments only — SQL, decorators and spec byte-identical to attempt 1, per Reviewer)
- Implementer verification — `down()` guard observed on the test DB: `is_system=0` row inserted → `npm run migration:test:revert` exit 1: `Error: Cannot drop control_list_attributes: 1 non-system attribute(s) exist … 1795100000000-createControlListAttributes.ts:84:13`; both tables and the `migrations` row survived; row deleted → revert "has been reverted successfully." exit 0; re-applied "has been executed successfully." exit 0; DB ends applied, no probe row. Self-reported side defect: the attempt-1 falsifier `sed '/uq_cla_list_key/d'` had also deleted a docstring sentence; restored
- evidence re-run (Leader, inline): **VERIFIED** — control-lists jest 17 suites / 290 passed; eslint on the 5 files exit 0 (a first `exit 2` was the Leader's own unquoted `$F` under zsh — re-run with explicit paths, exit 0); `npm run build` exit 0
- Reviewer (`akili-reviewer`, opus): **PASS** — FAIL issue 1 resolved by an observed guard red (stack line `:84:13` matches the current file); interdiff comments-only; everything accepted in attempt 1 still holds
- ADVISORY (non-gating): P-17 remote evidence requested — already in §1.1 (Leader, after `git fetch`, before dispatch) and re-run by the Implementer in attempt 1; migration-text index assertion duplicates the metadata one (kept deliberately: cheap, and it guards the DDL the entity metadata cannot see)
- spawns: implementer 8 calls, 142,714 tokens (cumulative), ended complete; reviewer 2 calls, 61,535 tokens (cumulative), ended complete

**T-01 closing record**
- Final status: **PASS** · attempts: 2 · review rounds: 2 · continuations: 1
- Requirements covered: R-KPI-001 (attribute storage), R-KPI-002 (value-metadata storage), requirements §7 (Control Lists tables); design §3.2, §11 (backout guard)
- Decisions: `@Index`/`@JoinColumn` declared on the entities per child-3 precedent (Reviewer-confirmed in scope); Disqualifier evaluated as a table-scoped grep over the generated file because pre-existing drift on other tables makes the literal "No changes" quote unreachable repo-wide (Reviewer accepted the substitute and named its blind spot); `AuditableEntity` on both tables per task text
- Running totals vs budget: tasks 1/18 · LOC 380 (server) vs ≈ 3,600 server · review rounds 2 vs ≈ 27 — within budget
- Constitution impact: none (no module created; `ControlListsModule` public surface unchanged)

### T-02 — Metadata service, attribute CRUD, value writes with metadata — PASS (attempt 1)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort high; skills `nestjs-expert`, `api-design-principles`, `error-handling-patterns`, `tdd` (as tasks.md)
- files changed (17; +2,365 / −5, incl. tests): new `control-list-metadata.service.ts` (+ spec), `dto/create-control-list-attribute.dto.ts`, `dto/update-control-list-attribute.dto.ts`, `dto/control-list-attribute.dto.spec.ts`, `test/control-lists-metadata.integration-spec.ts`; modified `control-lists.controller.ts` (+ spec), `control-lists.service.ts` (+ spec), `control-lists.module.ts` (exports the new service), `control-lists.types.ts`, `dto/create-control-list-value.dto.ts`, `dto/update-control-list-value.dto.ts`, `control-lists.validation.spec.ts`, `control-lists.global-exceptions.spec.ts`, `test/support/control-lists-providers.ts`
- Implementer verification: unit `npm test -- --silent src/domain/entities/control-lists` (default config, `rootDir: src`) → 19 suites / 379 passed; integration `npm run test:integration` (`test/jest-integration.json`) `test/control-lists…` → 8 suites / 131 passed; eslint red once (unused var) then clean; build green; Swagger by decorator presence (UI not rendered)
- Falsifiers (executed on finished code, restored, `diff` → `RESTORED`): (a) unit `rejects an undeclared key (allow_unit_targets) … Expected constructor: BadRequestException, Received constructor: Array` (2 failed, 51 passed) + integration `400 for undeclared key and the value is NOT created` red; (b) `if (false && dto.dataType …` → `refuses type change with 409 and writes nothing … Received promise resolved instead of rejected` + integration `PATCH changing type -> 409; nothing changes` red; (c) value save outside the transaction → `a failing metadata insert leaves NO value row … Expected: 0, Received: 1`
- Not Done / Assumptions (verbatim gist, no owed item → no continuation): not test-first in order — reds come from falsifiers on finished code; first (c) run hung on `connectionLimit: 1` and was discarded (a timeout is not a red); leftovers of a killed run (`__t02_meta__` rows) deleted, recount 0; judgment calls — key/type change on a non-system attribute `400`, on system `409`; omitted attribute on create takes its default; PATCH `metadata: null` → `400`; TEXT trimmed, empty → `null`, max 500; making an attribute required runs the add-attribute check; atomicity status observed `500` (no `GlobalExceptions` in that suite). Not covered: removing an in-use CHOICE option / tightening NUMBER bounds under stored values on non-system attributes
- evidence re-run (Leader, inline): **VERIFIED** — unit control-lists 19 suites / 379 passed; `npx jest --config ./test/jest-integration.json test/control-lists` 8 suites / 131 passed; `npx eslint` on the 17 changed `.ts` files (list checked non-empty) exit 0; `npm run build` exit 0
- Reviewer (`akili-reviewer`, opus, fresh context): **PASS** — R-KPI-001/002 Details, design §2.1/§3.2/§4 CL1–CL5, P-7, P-32 met; atomicity proven at DB level (KZ-001); real `RolesGuard` in the integration role matrix; judgment calls conform; "Not covered" items not required by R-KPI-001/002
- ADVISORY (non-gating): **(spec tension → owner, see below)** `is_required` is in neither the editable nor the locked list for system attributes, and `PATCH {isRequired:false}` on a system attribute returns `200` (constructed, not executed), which would contradict R-KPI-008 rev 3 ("`value_type` and `allows_smt` are required"); reachable data-integrity risk — tightening min/max or removing an in-use choice on a non-system attribute leaves stored values invalid; `min`/`max` DTO unbounded → `decimal(18,4)` overflow is a `500` not `400`; attribute list / value count read outside the write transaction (race, concurrent admin writes only); `resolveValueMetadata` docstring implies aggregated errors (it throws on the first); inactive list → `404` on CL1/CL2 (note for T-13)
- spawns: implementer 36 calls, 236,751 tokens, ended partial (Not Done / Assumptions present, no owed item); reviewer 13 calls, 103,178 tokens, ended complete
- Requirements covered: R-KPI-001 (server: Details, scenarios *Declare an attribute*, *System attribute protected*, AC.1–AC.3), R-KPI-002 (server: Details, scenario *Invalid metadata*, AC.1)
- Running totals vs budget: tasks 2/18 · LOC server 2,745 (T-01 380 + T-02 2,365, incl. tests) vs ≈ 3,600 server for 12 server tasks · review rounds 3 vs ≈ 27. Not over yet, but the server projection exceeds the estimate — raised with the owner at this gate
- Constitution impact: `ControlListsModule` public surface gained an export (`ControlListMetadataService`, planned in design §2.1 / P-32) and four routes CL1–CL4 — recorded for `/akili-archive` TRD sync; no child guide needed

#### T-02 gate decisions (owner, 2026-12-01)
- **Spec tension → amendment (owner chose "Lock it (409)"):** R-KPI-001 Details now lock a system attribute's **required flag** together with min/max. Execute-time spec edits: `requirements.md` R-KPI-001 Details (line 97); `design.md` §4 CL3 and §6.6 (system rows: required read-only); `tasks.md` T-02 Requirements/Tests, T-13 Requirements, §3 coverage row R-KPI-001. Correction closure: forward grep for `min/max locked`, `min and max read-only`, `key/type/min/max read-only` over the spec folder (excluding the proposal, judgment and this log, which are point-in-time records) → no stale site. Carry these sections as named conformance checks into the T-02 amendment review and the next task's Reviewer brief (T-03), and into T-13. T-02 reopened for the amendment (same Implementer, context kept).
- **Tightening on non-system attributes (owner chose "Accept, record it"):** tightening min/max below stored values, or removing a choice that stored values use, on a **non-system** attribute saves (`200`); those values stay invalid until an Admin edits them, and the value write then rejects them (`400`). Known behavior, no scope change.
- **Budget (owner chose "Continue, check at T-07"):** keep executing; real numbers and a re-estimate at the T-07 tripwire.

**T-02 amendment** (2026-12-01) — same Implementer, effort medium — **PASS**
- files changed: `control-list-metadata.service.ts` (`updateAttribute`: system attribute with `isRequired` ≠ stored → `409` via `throwSystemConflict`, "required flag is locked"; same value is a no-op; `resolveValueMetadata` docstring reworded — first failure throws, no aggregation), `control-list-metadata.service.spec.ts` (+1 case), `test/control-lists-metadata.integration-spec.ts` (+1 case)
- Falsifier (check removed): unit `locks the required flag … Expected constructor: ConflictException, Received constructor: Object` (1 failed, 53 passed); integration `PATCH {isRequired:false} on a required system attribute -> 409; is_required unchanged in the DB` (1 failed, 26 passed); restored (`diff` → RESTORED)
- evidence re-run (Leader, inline): **VERIFIED** — unit control-lists 19 suites / 380 passed; `test/jest-integration.json` `test/control-lists` 8 suites / 132 passed; `npx eslint src/domain/entities/control-lists test/control-lists-metadata.integration-spec.ts` exit 0; build exit 0
- Reviewer (`akili-reviewer`, opus): **PASS** — named conformance checks requirements.md:97 (amended), design §4 CL3 / §6.6, tasks T-02 Tests met; lock is two-directional (matches "locked"); refusal runs before any write; DB-level assertion
- ADVISORY: AC.2 (`requirements.md:116`) did not list min/max or the required flag — **Leader correction-closure miss (backward direction), fixed in this commit**: AC.2 now reads "delete / key change / type change / min-max change / required-flag change → `409`"; no failing case constructible for a required system attribute without default (unlocking impossible); tightening advisory closed by the owner's decision
- spawns: implementer 3 calls, 243,260 tokens (cumulative), ended complete; reviewer 3 calls, 114,234 tokens (cumulative), ended complete
- Running totals: tasks 2/18 · LOC server ≈ 2,850 (incl. tests) · review rounds 4
- Carry forward: requirements.md R-KPI-001 Details line 97 + AC.2 line 116 (amended 2026-12-01) as a named conformance check in the T-03 Reviewer brief and in T-13

### T-03 — Typed `metadata` on reads, service export, client by-key param — PASS (attempt 1)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort medium; skills `nestjs-expert`, `api-design-principles`, `angular-developer`
- P-5 settling check: `grep -rln "by-key\|GET_ControlListValuesByKey\|getValuesByKey\|ControlListValueResponse" server/researchindicators/{src,test} client/research-indicators/src` → 21 files (11 server, 10 client), total checked before reading; added beyond Consumers: server `control-lists.validation.spec.ts`, `control-lists.global-exceptions.spec.ts`; client `control-lists.interface.ts`, `control-lists.component.spec.ts`; `org-unit-form.component.ts` caller needs no change
- files changed (14; +1,022 / −426, incl. tests and ~300 lines of Prettier reflow in client files): server new `control-list-value.mapper.ts`, `test/control-lists-metadata-reads.integration-spec.ts`; modified `control-list-metadata.service.ts` (`getValuesByKey`, `forValueIds`, `loadMetadata`; by-key read moved here per design §5.7), `control-lists.service.ts` (delegates; `getValues`/`createValue`/`updateValue` carry `metadata`), `control-lists.types.ts`, `test/support/control-lists-providers.ts`, 4 server specs; client `api.service.ts` (+ spec), `control-lists.interface.ts`, `control-lists.component.spec.ts`
- Implementer verification: server unit control-lists 19 / 381; full `npm test` 516 suites / 5,996 passed; integration `test/control-lists` 9 / 136; eslint, prettier, `tsc --noEmit`, build clean; client `npm test` 414 / 9,449 passed, lint clean, `tsc -p tsconfig.spec.json` no errors in touched files
- Falsifiers: F1 (`toTyped` bypassed) → unit 3 failed / 59 passed; integration `- "decimals": 0 / + "decimals": "0"`, `- "flag": true / + "flag": "true"`; F2 (metadata omitted when empty, cast needed past tsc) → integration `org.level` contract `- "metadata",`, unit 2 failed / 379 passed; restored
- Not Done / Assumptions (no owed item): full integration run had 7 failing suites (see re-run); declared attribute with no stored row reads `null`; client `ControlListValue.metadata` required; no client falsifier for the optional param
- evidence re-run (Leader, inline): **VERIFIED** — server unit control-lists 19 / 381; integration `test/control-lists` + `test/org-structure-consumers` 10 / 160; eslint exit 0; build exit 0; client full `npm test` 414 / 9,449; client lint clean. **Baseline of the 7 failing integration suites** (pooled-funding-monitor, tip-versioning, org-structure-lifecycle, bilateral-primary-contributing-sp, result-prms-sync-claim-concurrency, pi-delegates-auth-sql, result-prms-sync-log-outcome): run at `7f27ea253` in a temporary worktree (node_modules symlinked, removed after) → same 7 suites fail, 58 failed tests; current tree also 58 → pre-existing scratch-DB state, not T-03
- Reviewer (`akili-reviewer`, opus, fresh): **PASS** — moved by-key body matches the removed code line for line (404s, portfolio check, Brackets, order, in-use, appliesTo); singleton preserved (P-32); `forValueIds` one query; literal expected JSON; field-by-field `org.level` contract; `null` for unset conforms to R-KPI-003; T-02 amendment not regressed (named check)
- ADVISORY (non-gating): `forValueIds` has no `ORDER BY` → `metadata` key order unspecified (**forward pointer → T-13**: build the Metadata column from the list's attributes in `display_order`, never from `Object.entries(metadata)`); stale JSDoc copied into the new integration spec + misplaced `let`; ~300 lines of Prettier reflow in client files; no direct spec for `control-list-value.mapper.ts`; no client falsifier for `portfolioId`
- spawns: implementer 51 calls, 197,045 tokens, ended partial (assumptions only); reviewer not reported by host
- Requirements covered: R-KPI-003 (Details, scenario *Typed metadata*, AC.1), R-KPI-002 AC.2 server half, D-KPI-14
- Running totals vs budget: tasks 3/18 · LOC ≈ 3,870 changed lines so far (server ≈ 3,450 incl. tests + client ≈ 420 incl. reflow) vs ≈ 6,500 · review rounds 5 vs ≈ 27 — tripwire check at T-07 (owner decision)
- Constitution impact: `ControlListMetadataService` gains `getValuesByKey`/`forValueIds` (planned seam, design §5.7); client `GET_ControlListValuesByKey` signature gains optional `portfolioId` — for `/akili-archive` TRD sync

### T-04 — Seed metadata onto the existing KPI lists — PASS (attempt 1)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort high; skills `nestjs-expert`; ran in parallel with T-13 (client), editing only
- files changed (4 new, +779): `src/db/seeds/kpi-list-attributes.seed.ts`, `src/db/seeds/kpi-list-attributes.seed.spec.ts`, `src/db/migrations/1795100000002-seedKpiListAttributes.ts` (dedicated runner + transaction), `test/kpi-list-attributes-seed.integration-spec.ts` (mutating cases in a rolled-back transaction)
- Implementer verification (test DB, test config only): before — lists 1–6, values 1–17 in lists 1×7 / 2×3 / 3×4 / 4×3, `control_lists`/`control_list_values` 6/23, attributes 0; `migration:test:execute` → executed successfully, `{"attrs":9,"vrows":48,"lists":6,"vals":23}`; second committed seed call → `{"attributes":0,"valueRows":0}`, counts unchanged; revert → `{"attrs":0,"vrows":0,"lists":6,"vals":23}`; re-execute → 9/48/6/23 (DB ends through `1795100000002`); unit `src/db/seeds` 3 / 27; integration `control-lists-seed` + new suite 2 / 15; eslint clean; build ok
- Falsifiers: (1) UOM values by `code` → `1 failed, 3 passed` on "still seeds Count when its code was renamed", `QueryFailedError: Column 'value_id' cannot be null`; (2) value-row insert without `NOT EXISTS` → `Duplicate entry '1-184' for key 'control_list_value_attributes.PRIMARY'` + unit "guards every insert with WHERE NOT EXISTS" red (1 failed, 16 passed); restored
- Not Done / Assumptions (no owed item): `npm run migration:scan` cannot run — `scripts/scan-migration-placeholders.js` is absent (pre-existing; `src/CLAUDE.md` §7 records the scanner as withdrawn under K-006, so the task text is stale) → replaced by a unit assertion over every emitted statement + the real run on the `namedPlaceholders` datasource; judgment calls — only `value_type`/`allows_smt` required; `decimals` default '0'; `allows_unit_targets`/`is_range` default 'false'; unbounded min/max cells stored as NULL-value rows (counted in the 48); hint texts from `source/KPI-Setup-Specification.md:181`
- evidence re-run (Leader, inline, after both parallel workers had reported): **VERIFIED** — `npx jest src/db/seeds` 3 / 27; integration `control-lists-seed` + `kpi-list-attributes-seed` + `test/control-lists` 10 / 140; eslint exit 0; build exit 0; `ls scripts` → only `load-baseline.js`
- Reviewer (`akili-reviewer`, opus): **PASS** — the 48 values match the R-KPI-004 table cell for cell; NULL-value rows are what L177's 48 counts; additive only; `down` limited to `is_system = 1` seeded attributes (design §11); required flags stored on `value_type`/`allows_smt` (named check R-KPI-001 L97 / AC.2 L116); both falsifiers discriminate
- ADVISORY (non-gating): if `0000` and `0002` reached a DB in **separate** deploys with Admin activity between, an admin-created non-system attribute with a seeded key would be adopted silently (not reachable under the plan: tasks.md PR 1 carries `0000`–`0002` together and the Dev pipeline applies all pending migrations in one deploy — keep them in one PR); integration test drives the seed function, not the migration class (class path proven by the real up/down run); `KPI_LISTS.find(...)!.id` ×3
- spawns: implementer 28 calls, 140,671 tokens, ended partial (assumptions only); reviewer not reported by host
- Requirements covered: R-KPI-004 (Details, scenario *Lists kept*, AC.1), R-KPI-008 rev 3 required metadata (data half)
- Running totals vs budget: tasks 4/18 · server LOC ≈ 4,230 incl. tests (T-01 380, T-02 ≈ 2,470, T-03 ≈ 600 server share, T-04 779) vs ≈ 3,600 server estimate — **server estimate now exceeded** with 8 server tasks left; owner decided 2026-12-01 to re-estimate at the T-07 tripwire, reported again at this gate · review rounds 6 vs ≈ 27
- Constitution impact: none

#### Budget tripwire after T-04 (2026-12-01)
- Trigger: server actuals ≈ 4,230 lines (incl. tests) after T-01…T-04 > the ≈ 3,600 server estimate for all 12 server tasks (8 remain). Cause: test-heavy tasks (T-02 ≈ 2,470, about two thirds tests) and the by-key read relocation in T-03; no defect drove it. Execution stopped (T-05 not started) and the owner was asked.
- Owner decision: **"Continue, re-estimate."** design.md §14 LOC re-estimated to ≈ 16,500 (server ≈ 12,000 · client ≈ 4,500); the T-07 check stays. Not logged auto-approved.

### T-13 — Control Lists screen: metadata fields and value metadata — PASS (attempt 2 + visual rework; see the closing entry below)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort medium; skills `angular-developer`, `ui-ux-pro-max`; parallel with T-04 (server), editing only
- files changed (7; +1,099 / −24): `shared/interfaces/control-lists.interface.ts`, `shared/services/api.service.ts` (CL1–CL4), `shared/components/data-table/data-table.component.ts/.html` (opt-in `ellipsis`), `configuration/control-lists/control-lists.component.ts/.html/.spec.ts` (+13 tests)
- Implementer verification: control-lists + data-table specs 2 / 115; full `npm test` 413/414 suites (1 runner-flaky, 0 failed tests, passed on re-run), 9,460 tests; lint clean; `ng build` exit 0; tsc clean on touched files except pre-existing `api.service.spec.ts`
- Falsifiers: sort by `id` → 3 failed incl. "renders one control per attribute in display_order, not id order"; NUMBER as `String(raw)` → 2 failed incl. "sends metadata typed" (`- "decimals": 2.5, + "decimals": "2.5"`); restored byte-identical
- Not Done / Assumptions: Metadata column only for lists with attributes; header button instead of a list-row action; attributes modal reuses `controlListForm` in an `attributes` mode; unchecked BOOLEAN sent as `false`; native inputs/selects; not checked in a browser
- evidence re-run (Leader, inline, after both parallel workers reported): **VERIFIED** — client full `npm test` 414 / 9,463; lint exit 0; `ng build` exit 0; tsc touched-file errors only `api.service.spec.ts` 70, 71, 2279, 2294 → `git blame` `c0645b58ee` (2026-07-22), pre-existing
- Reviewer (`akili-reviewer`, opus): **FAIL** — verbatim issue:
  > 1. Discovered Issue: Editing a value before CL1 (metadata fields) resolves silently overwrites its stored metadata. `selectList()` fires `loadValues` and `loadAttributes` in parallel; if CL1 lands after the values, the edit button is live, `startEditValue()` builds `metadataForm` from an empty `sortedAttributes()` → `{}`; when CL1 arrives the controls render empty, and on save `buildMetadataPayload(true)` sends `null` for every optional attribute (clears it) and `false` for every BOOLEAN (`raw === true` on `undefined`) — a stored `allows_unit_targets: true` becomes `false`, server answers 200. Only required non-BOOLEAN fields block the save. Reachable: yes — CL1 slower than the values read, open Edit in that window (constructed from code, not executed). Same window on create replaces a BOOLEAN default of `true` with `false`. Violated Rule: requirements.md line 126 (R-KPI-002): "On update, omitted attributes keep their stored value; `null` clears a non-required attribute" — the client sends a clear/`false` for values the user never saw. Remediation: (a) in `buildMetadataPayload`, on edit send only keys present in `metadataForm()` (and on create skip never-set keys so the server applies the default), AND (b) disable Add value / row edit while `attributesLoading()` is true, or re-seed `metadataForm` when attributes arrive while a value modal is open. Add a test: pending CL1 promise → edit → resolve → save → PATCH carries no `false`/`null` for untouched keys (red on current code).
- ADVISORY (non-gating): cleared required TEXT stores `''` → wrong error text ("outside the allowed range"); non-numeric NUMBER default on edit → `defaultValue: null` clears the stored default silently; TEXT/CHOICE lack `required`/`aria-required`, asterisk `aria-hidden`, error `<p>` not linked by `aria-describedby`; new `<select>`s use `bg-white` (not a token) — dark mode unverified; design §6.6 "list row action" vs header button → **recorded as a design decision** (design.md §6.6 edited 2026-12-01); `data-table` change safe for its 4 other consumers (KZ-002 checked); jsdom cannot verify truncation, tooltip, asterisk colour, dark mode, modal width → owner HITL
- spawns: implementer 28 calls, 194,632 tokens, ended partial (assumptions only); reviewer 12 calls, 85,428 tokens, ended complete

**T-13 attempt 2** (2026-12-01) — same Implementer (kept alive through the FAIL), effort high
- Red run on the attempt-1 code, before any fix (control-lists folder: 4 failed, 97 passed); a first red was invalid (`TypeError … reading '1'` — required `decimals` blocked the save) and was replaced by a fixture with only non-required attributes: `editing before CL1 resolves never sends a clear or false for metadata keys the admin was never shown — Expected value: not false — Received array: [null, false, null]`; the loading-gate test and two advisory tests were red too
- files changed: `control-lists.component.ts/.html/.spec.ts` — `buildMetadataPayload` sends only keys `metadataForm` was seeded with at modal open (`undefined` when none); Add value (header + empty state) and row Edit disabled while `attributesLoading()`; cleared required TEXT stored as `null` (`setMetadataText`, `metadataFieldMissing()` → "is required."); non-numeric NUMBER default blocks Save ("The default value must be a number."); `aria-required` on TEXT/NUMBER/CHOICE, `aria-describedby` → `metadata-err-<key>` while invalid; new `<select>`s `bg-[var(--ac-white-1)]`
- Implementer verification: control-lists + data-table 119 passed; lint clean; tsc clean on touched files; `ng build` 0; full suite 1 runner-flaky suite (0 failed tests), passed on re-run
- evidence re-run (Leader, inline, after T-05's worker reported): **VERIFIED** — control-lists + data-table 2 / 119; full client `npm test` 414 / 9,467; lint exit 0; `ng build` exit 0
- Reviewer (`akili-reviewer`, opus, same context): **PASS** — FAIL issue 1 resolved in both halves (payload scoping + loading gate, flag set synchronously, cleared in `finally`); new tests discriminate (red quoted on attempt-1 code); attempt-1 advisories addressed; no regression; design §6.6 edit (named check) matches the code
- ADVISORY (non-gating): dark theme `--ac-white-1` = `#e5e5e5` → light-grey selects on a dark modal (owner visual check); disabled Add/Edit while CL1 loads has no explanatory hint; a late BOOLEAN shown unchecked is only reachable by a direct `startEditValue` call (no UI path); jsdom cannot verify truncation, tooltip, native control look in light/dark, 880 px modal width → owner visual check
- spawns: implementer 7 calls, 207,131 tokens (cumulative), ended complete; reviewer not reported by host (cumulative)
- **Status: Reviewer PASS — NOT committed, NOT marked done.** Owner rule: a UI change is committed only after the owner sees it working. Waiting on the owner's visual check
- Requirements covered: R-KPI-001 (admin UI incl. amended required lock), R-KPI-002 (value form, Metadata column, AC.2)

### T-05 — KPI tables, entities, repositories, module shell and route registration — PASS (attempt 1)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort medium; skills `nestjs-expert`; ran in parallel with T-13 attempt 2 (client), editing only
- files changed (20; +1,026): new `src/db/migrations/1795100000001-createInstitutionalKpis.ts`; `domain/entities/institutional-kpis/` — module, `institutional-kpis.types.ts`, module wiring spec, six entities + entities spec, six repositories + repositories spec; edited `domain/entities/entities.module.ts`, `domain/routes/main.routes.ts` (`institutional-kpis`)
- Implementer verification: specs (institutional-kpis + routes + entities.module) 5 suites / 28 passed; up "CreateInstitutionalKpis1795100000001 has been executed successfully"; `migration:show` (ANSI stripped) `[X] 420 …0000`, `[X] 423 …0001`, `[X] 422 …0002`; down → six `DROP TABLE`, reverted; up again (id 424); generate (test config) 162-line file, `grep -c -E "institutional_kpi"` → 0, deleted; eslint clean; build 0
- Falsifier: `InstitutionalKpisModule` removed from `EntitiesModule` imports → wiring spec 1 failed / 2 passed ("is listed in the EntitiesModule imports metadata"); restored. Spec asserts both registrations (KZ-017)
- Not Done / Assumptions (no owed item): RESTRICT FKs on `portfolio_id` of kpis / kpi_years / settings, none on the change log; extra indexes `idx_ikpip_staff`, `idx_ikpiu_org_unit` (mirrored); `utf8mb4_0900_ai_ci`; no e2e boot (T-11)
- evidence re-run (Leader, inline, after both parallel workers reported): **VERIFIED** — same spec set 5 / 28; `npx eslint` on all 21 changed/new server `.ts` files exit 0; build exit 0; no stray migration process; no `zz*` file left
- Reviewer (`akili-reviewer`, opus, fresh): **PASS** — §3.1 matched cell by cell; additions consistent with "All FKs ON DELETE RESTRICT"; wiring spec reads the real route tree and `Reflect.getMetadata('imports', EntitiesModule)`; reachability deferred to T-11 acceptable (no controller yet)
- ADVISORY (non-gating): `0001` applies after the already-applied `0002` (TypeORM accepts it; harmless — `0002` does not depend on `0001`; on Dev all pending migrations apply in one deploy); RESTRICT on `kpi_id` relies on "identity rows are never deleted" (**forward pointer → T-07/T-08**: no KPI-identity delete path); `KpiChangeAction` literals repeated inline in the entity enum; entity spec asserts decorators, DDL fidelity rests on the generate check
- **Forward pointer → T-11:** the e2e/boot check must issue a real request to `/api/institutional-kpis/...` and assert it is not `404` (KZ-017)
- runtime events: the worker kept re-sending its completion report while a background job of its own was still running → stopped by the Leader after its report had been received (no work lost; rework would go to a fresh worker carrying the Reviewer report verbatim)
- spawns: implementer 58 calls, ≈ 190,779 tokens, ended complete; reviewer 10 calls, 91,734 tokens, ended complete
- Requirements covered: requirements §7 (KPI data), R-KPI-005 (identity storage), R-KPI-013 (CASCADE children), R-KPI-014 (change-log table), R-KPI-017 (settings table)
- Running totals vs re-estimated budget: tasks 5/18 (T-13 PASS pending owner visual) · server LOC ≈ 5,260 vs ≈ 12,000 · review rounds 9 vs ≈ 27
- Constitution impact: **new module** `domain/entities/institutional-kpis/` registered in `entities.module.ts` and `main.routes.ts` — for `/akili-archive`: TRD module list + `server/researchindicators/src/CLAUDE.md` module index (if it lists modules), CodeGraph re-index pending. No child guide needed yet

### T-06 — `KpiRulesService` and the shared case table — PASS (attempt 1)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort high; skills `tdd` (lead), `nestjs-expert`
- files changed (3 new, +1,449): `domain/entities/institutional-kpis/kpi-rules.service.ts` (`resolve`, `validate`, `isByUnitAvailable`, `completeness`; no repository), `kpi-rules.cases.ts` (`KPI_RULE_CASES`, literal expectations, JSON-serializable), `kpi-rules.service.spec.ts`
- Snapshot contract for T-07: `KpiRulesSnapshot = { stored: KpiRulesState | null (null = create), values: Record<valueId, { listKey, isActive, metadata, label?, code? }> }` (label/code never read); `resolve` → `{ errors: {field, rule, message}[], state, coercions }`; `completeness` → `{key, orgUnitId?}[]` in spec order
- TDD red against a typed stub: `Tests: 138 failed, 83 passed, 221 total` (e.g. `[bound] pct-105` expected `[{"field":"target","rule":"above_max"}]`, received `[]`; the 83 green are accept/empty rows by construction); after: 221/221; module folder 4 / 236
- Falsifiers: (1) max keyed on the label with metadata dropped → renamed pass `3 failed` (pct-105, pct-100.1, score-101) — a first attempt with a metadata fallback stayed green and was discarded as not a falsifier; (2) `>` → `>=` on max → `4 failed` (pct-100, score-100, both passes); (3) unit targets by `=== undefined` → `3 failed`; restored (diff clean)
- Case rows per clause: completeness 32, bound 23, decimals 11, yesno 5, membership/deactivated 11, required metadata 4, mode validation 5, mode availability 17, sum 5, SMT 10, coercion/set-vs-stored 11; validation and resolve rows run twice (original + renamed labels and codes)
- Not Done / Assumptions (10 judgment calls; Reviewer classified 1, 3 as spec gaps and 5 as a minor gap → owner, below; 2, 4, 6–10 conform)
- evidence re-run (Leader, inline): **VERIFIED** — `npx jest src/domain/entities/institutional-kpis` 4 / 236; eslint exit 0; build exit 0
- Reviewer (`akili-reviewer`, opus, fresh): **PASS** — R-KPI-006/008/009/010 clauses in T-06 scope and inv. 3–5 met; no read of label/code/value; case table plain data with a JSON round-trip test; literal expectations
- ADVISORY (non-gating): boolean `targetValue` reaches `raw.trim()` → TypeError/500 at service level; no-unit targets unchecked and unbounded units accept `1e15` → `decimal(18,4)` overflow 500; `String(1e21)` / `String(1e-7)` read as `not_a_number` (**forward pointer → T-07**: the DTO types `targetValue`/`unitTarget` as a finite number within `decimal(18,4)` and returns `400`, never `500`); `kpi-rules.cases.ts` imports types from the service (**forward pointer → T-16**: client copy needs a matching types module or the checksum excludes the import line); coercion fires on any save that leaves the stored state invalid, not only when the request changes level/unit/units (→ owner)
- **Forward pointer → T-07:** register `KpiRulesService` in `institutional-kpis.module.ts` providers
- spawns: implementer 18 calls, 151,723 tokens, ended partial (assumptions only); reviewer not reported by host
- Requirements covered: R-KPI-006 (rules half, AC.2), R-KPI-008 (AC.1, scenarios *Percentage above 100*, *Renamed value still validates*), R-KPI-009 (AC.1 server half), R-KPI-010 (rules half), D-KPI-3, D-KPI-8
- Running totals vs re-estimated budget: tasks 6/18 (+ T-13 PASS awaiting owner visual) · server LOC ≈ 6,710 vs ≈ 12,000 · review rounds 10 vs ≈ 27 · T-07 tripwire next

#### T-06 gate decisions (owner, 2026-12-01)
- **Completeness unit targets → "1 item 'N unit(s)'":** in By-unit mode one counted item when any unit lacks a target. Execute-time spec edits: `requirements.md` R-KPI-006 line 218 and AC.2 line 229; `tasks.md` T-06 Requirements line 157. T-06 reopened for the change (same Implementer). Missing-unit items stay one per unit.
- **Required metadata → "Only when set":** a stored value lacking required metadata keeps saving; rejected only when the request sets it. Edit: `requirements.md` R-KPI-008 rev 3 line 258; `tasks.md` line 157. T-06 change.
- **Coercion scope → "Coerce on any save":** kept as built; `design.md` §5.1 step 4 (line 177) amended to say so, and that the coercion is recorded in the change-log row (carry to T-07).
- **Sum kept → "Sum of remaining":** kept as built; `design.md` §5.1 step 4 says "keeping the sum of the unit targets still selected".
- Correction closure: grep of `one item per unit without a target`, `keeping the sum.`, `per-unit`, `rejected on save` over the spec folder (excluding proposal, judgment, source and this log) → only amended sites remain. These sections are named conformance checks for the T-06 amendment review, T-07, T-15 (cards) and T-16 (client mirror).

**T-06 amendment** (2026-12-01) — same Implementer, effort medium — **PASS**
- files changed: `kpi-rules.service.ts` (By-unit completeness → one `{key:'unit_target', count, orgUnitIds}` when any unit lacks a target; `missing_metadata` only when `isSet(field)`), `kpi-rules.cases.ts` (rows for 1/2/3 units missing → count 1/2/3; stored-without-metadata keeps saving / re-sent unchanged / newly set rejected, for unit and level)
- Falsifiers: (a) per-unit items again → `Tests: 4 failed, 226 passed`; (b) required rule on stored values → `Tests: 6 failed, 224 passed`; restored
- evidence re-run (Leader, inline): **VERIFIED** — `npx jest src/domain/entities/institutional-kpis` 4 / 245; eslint exit 0; build exit 0
- Reviewer (`akili-reviewer`, opus, same context): **PASS** — named checks requirements 218 / 229 / 258, design 177, tasks 157 all conform; case table still plain JSON with literal expectations
- ADVISORY (non-gating): `count` duplicates `orgUnitIds.length` (**forward pointer → T-16**: mirror asserts `count === orgUnitIds.length` or derives it); a stored unit without `value_type` now keeps saving, so its target is unchecked — joins the earlier storage-range advisory (**forward pointer → T-07**: reject non-numeric and out-of-`decimal(18,4)` targets/unit targets with `400` whatever the unit metadata says); "coercion recorded in the change-log row" belongs to T-07 (**forward pointer → T-07**)
- spawns: implementer 3 calls, 161,484 tokens (cumulative), ended complete; reviewer not reported by host
- Rows: completeness 33, required metadata 8, others unchanged

### T-07 — Create and update: identity, lock, people, units, audit, version — PASS (attempt 2)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort xhigh; skills `nestjs-expert`, `error-handling-patterns`, `tdd`
- files changed (18; +3,172 / −2): new `kpi-write.service.ts`, `kpi-fields.types.ts`, `kpi-diff.util.ts`, `kpi-errors.ts`, `kpi-code.util.ts`, `kpi-report-count.registry.ts`, `dto/create-kpi.dto.ts`, `dto/update-kpi.dto.ts`, `dto/kpi-fields.dto.ts`, `dto/kpi-unit.dto.ts`, `dto/kpi-target-number.decorator.ts`, 5 unit specs, `test/institutional-kpis-write.integration-spec.ts`; modified `institutional-kpis.module.ts` (provides `KpiRulesService`, `KpiReportCountRegistry`, `KpiWriteService`)
- Implementer verification: unit module 9 / 336; integration `institutional-kpis-write` 14 / 14 (scratch DB clean after); eslint, prettier, build clean
- Falsifiers: (a) no `FOR UPDATE` on `portfolios` → `Duplicate entry '198-1' for key 'institutional_kpis.uq_ikpi_portfolio_number'` + SMT `Expected length: 1, Received length: 2`; (b) number = count + 1 → `Expected: "KPI-136" Received: "KPI-001"`; (c) client target in BY_UNIT → `Expected: 12 Received: 99`; (d) no no-op early return → `changed` `Expected: false Received: true`
- Overlap evidence: barrier on `forValueIds` inside the transaction after the lock; the first arrival polls `performance_schema.data_lock_waits` for a waiter on a `portfolios` lock; asserts `maxWaiters >= 1`
- Not Done / Assumptions (12; classified by the Reviewers): (1) `FrameworkReadService`/`ControlListValueLookupService` replaced by raw SQL on the transaction manager; `forValueIds`/`resolve` read on another connection — spec gap vs design §5.1 step 2 "in the transaction"; (2) request uses `owners`/`custodians` instead of design K4/K5 `people` — spec gap; (3) returns `KpiWriteResult`, not `KpiYearDetail` — spec gap, owned by T-11; (4)–(8), (11) conform; (9) range enforced, scale not → issue 2; (10) inactive carnet / deactivated unit only unit-covered — accepted gap; (12) n/a
- evidence re-run (Leader, inline): **VERIFIED** — module 9 / 336; integration 1 / 14; eslint exit 0; build exit 0; **full server `npm test` 526 suites / 6,349 passed**
- Reviewers (parallel lens mode — effort xhigh, data-integrity surface):
  - **spec-conformance lens** (`akili-reviewer`, opus): **PASS** — every listed clause holds; assumptions 2 and 3 are spec gaps; forward pointers → T-11: K4/K5 must return `KpiYearDetail` (incl. a no-op), and K4/K5 need `new ValidationPipe({whitelist:true, forbidNonWhitelisted:true, transform:true})` because `main.ts` installs no global pipe — without it no DTO rule (incl. "Id in body 400") runs; → T-09/T-17: K8 renders `coercions` and `code` as non-field entries; → T-16: Yes/No sent as 1/0. ADVISORY: version-409 time uses the server's local zone (owner question); re-sent stored indicator re-runs the level check
  - **concurrency & data-integrity lens** (`akili-reviewer`, opus): **FAIL** — verbatim issues:
    > 1. Discovered Issue: explicit `null` on a non-nullable field passes the DTO (`@IsOptional` skips null; `inputFromDto` copies anything not `undefined`). Reachable: (a) `PATCH {rowVersion:1, targetMode:null}` → diff `'ORGANIZATION'→null`, UPDATE writes NULL into NOT NULL enum `target_mode` → strict mode MySQL error `500` (non-strict silently `''`); same on `POST`; (b) `PATCH {rowVersion:1, owners:null}` (and `custodians`) → `checkPeople` reads `null.length` → TypeError `500`; (c) `PATCH {rowVersion:1, units:null}` → `dto.units.map` → TypeError `500`. No spec covers them. Violated Rule: design §4 K4/K5 errors "400 per rule" / "400 · 404 · 409"; §3.1 `target_mode` not nullable; T-07 forward pointer "400 never 500". Remediation: reject null on `targetMode`, `owners`, `custodians`, `units` via `@ValidateIf((_, v) => v !== undefined)` as `statement` does (and `jointReporting` for consistency); DTO spec cases for each.
    > 2. Discovered Issue: a target with more decimals than the storage scale makes a phantom change. `KpiRulesService.validateNumber` returns early with no unit of measure (or a unit lacking a valid `value_type`), so no decimal check runs. Reachable: KPI with `unitValueId` null, stored target 12, `PATCH {rowVersion:1, targetValue:12.00001}` → `diffFields` sees 12 vs 12.00001 as changed, `decimal()` writes `"12.0000"` (unchanged), but `row_version` → 2 and the log records `targetValue {old:12,new:12.00001}`, a value never stored; create logs the same false `new`; same for `unitTarget` under a stored unit without `value_type`, and any unit with `decimals` metadata > 4. Violated Rule: design §3.3 inv. 7 ("increments on every update that changes at least one field"); R-KPI-014. Remediation: reject > 4 decimals regardless of unit (in `isKpiTargetNumber` or the rules service), or normalise to 4 decimals before the diff; cap `allowed` at 4 in `checkNumber`; integration case on the no-unit path.
  - ADVISORY (integrity lens, non-gating): `forValueIds` / `OrgStructureReadService.resolve` / report-count providers take a second pool connection while holding the portfolio lock → with ≈ 10 concurrent writes to one portfolio the pool (mysql2 default 10) can stall until `innodb_lock_wait_timeout`; seam counted outside the transaction (no provider yet); `sum` ×10⁴ exceeds 2⁵³ above ≈ 9×10¹¹; the `row_version`-stays-1 assertion never seen red; `lockWaiters` not filtered by the test's portfolio id
  - Leader adjudication: both FAIL issues are in scope (T-07 owns the write path, the forward pointer "400 never 500", inv. 7) → attempt consumed
- spawns: implementer 61 calls, 273,371 tokens, ended partial (assumptions only); conformance lens 25 calls, 147,502 tokens; integrity lens not reported by host
- **effort ceiling: held xhigh** (T2 already at `xhigh`; no stronger distinct auditor model available in-host beyond the T3 `opus` already reviewing)

#### T-07 gate decisions (owner, 2026-12-01)
- **Request shape → "Amend design":** design §4 K4/K5 now names `owners`/`custodians` (carnet lists in position order) and `units` (`{orgUnitId, unitTarget?}[]`); explicit `null` on a non-nullable field is `400`; targets are JSON numbers, |x| < 1e14, ≤ 4 decimals. Carry to T-11 and T-16.
- **409 time zone → "Client formats it":** design §6.4 — the editor shows the time from the response's ISO `changedAt` in the browser zone; the server `hh:mm` is a fallback. Carry to T-16.
- **Budget at the planned T-07 check → "Continue, re-estimate":** design §14 ≈ 21,500 (server ≈ 17,000 · client ≈ 4,500); server actuals after T-07 ≈ 9,880 incl. tests. Not logged auto-approved.

**Attempt 2** (2026-12-01) — same Implementer (kept alive through the FAIL), effort xhigh (held at ceiling)
- files changed: `dto/kpi-fields.dto.ts` (`@ValidateIf((_, v) => v !== undefined)` on `targetMode`, `jointReporting`, `owners`, `custodians`, `units`), `dto/kpi-target-number.decorator.ts` (≤ 4 decimals), `kpi-rules.service.ts` (`allowed = Math.min(meta.decimals, STORAGE_SCALE)`), `kpi-rules.cases.ts` (fixture value 27, `decimals: 6`, rows `six-decimals-unit-1.00001` / `-1.0001`), `dto/kpi-write.dto.spec.ts`, `test/institutional-kpis-write.integration-spec.ts` (+2 tests through the real `ValidationPipe`; `lockWaiters` filtered by portfolio id; DB assertions before `changed`)
- Reds on the pre-fix code: DTO null cases ×10 `Received promise resolved instead of rejected`; integration `Expected constructor: BadRequestException Received constructor: QueryFailedError`; no-unit 12 → 12.00001 `Received promise resolved instead of rejected`; `isKpiTargetNumber 12.00001 / -0.00001 / 1e-7 -> false` `Expected: false Received: true`; rules `six-decimals-unit-1.00001` `Expected - 6 / Received + 1`; falsifier (d) re-run → `row_version` `Expected: 1 Received: 2` (K-004 for that assertion)
- evidence re-run (Leader, inline): **VERIFIED** — module 9 / 356; integration `institutional-kpis-write` 1 / 16; eslint exit 0; build exit 0
- Reviewer (integrity lens, `akili-reviewer` opus, same context): **PASS** — both issues resolved with observed reds; residual (a direct service call with > 4 decimals) acceptable because the only production caller is the T-11 controller and stored values are always `toFixed(4)`; matches the amended design §4
- ADVISORY (non-gating): optional service-level inv. 7 guard (`Number(decimal(x)) !== x`) against a future internal caller (**forward pointer → T-08**: carry forward must not feed unvalidated targets into the update pipeline); second pool connection under the portfolio lock and the seam read outside the transaction (carried)
- **Forward pointer → T-11 (condition from the integrity lens, KZ-017):** at least one test through the HTTP edge observing `PATCH {rowVersion, targetValue: 12.00001}` → 400, `{owners: null}` → 400, an `id` in the body → 400 — a grep for the `ValidationPipe` decorator is not enough
- spawns: implementer 7 calls, 289,890 tokens (cumulative), ended complete; integrity lens 24 calls, 119,185 tokens (cumulative, attempt 1)

**T-07 closing record**
- Final status: **PASS** · attempts: 2 · review rounds: 3 (2 lenses on attempt 1, 1 on attempt 2)
- Requirements covered: R-KPI-005, 006, 007, 008 (AC.2 server), 009 (AC.2), 010 (AC.1 server, AC.2 incl. concurrency), 011, 012, 014 (create/update/move), 015
- Decisions: assumptions 1–3 recorded as spec gaps (1: raw SQL on the transaction manager instead of `FrameworkReadService`/`ControlListValueLookupService`; `forValueIds` and `resolve` read on their own connection — accepted; 2 and 3 resolved by the owner / forwarded to T-11)
- Running totals vs re-estimated budget: tasks 7/18 (+ T-13 awaiting owner visual) · server LOC ≈ 9,950 vs ≈ 17,000 · review rounds 13 vs ≈ 27

### T-08 — Delete, carry forward, reporting deadline, report-count seam — PASS (attempt 2)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort xhigh; skills `nestjs-expert`, `tdd`
- files changed (7; +1,593/−18): `kpi-write.service.ts` (delete, carryForward, setReportingDeadline, getReportingDeadline), `kpi-diff.util.ts` (`snapshotChanges`), `kpi-fields.types.ts`, unit specs, new `test/institutional-kpis-delete-carry-forward.integration-spec.ts` (15 tests)
- Implementer verification: unit 9 / 370; integration (`test/jest-integration.json`) 2 suites / 31; eslint, build clean; fixture cleanup 0 rows. TDD red 14 failed / 1 passed (the pass = pre-existing T-07 joint-reporting behaviour)
- Falsifiers: (a1)/(c1) as literally worded GREEN — one transaction makes statement order immaterial (task-text gap, both reviewers agree); stronger variants RED: (a2) check after commit `Expected: 0 / Received: 1`; (b) by position `objective_id` `Received: "1111"`; (c2) swallowed log failure `resolved instead of rejected`; (c3) snapshot read after delete `owners` `[]`
- evidence re-run (Leader, non-author): **VERIFIED** — unit 9 / 370; integration 2 / 31; eslint exit 0; build exit 0; full server `npm test` 526 suites / 6,383 passed
- Reviewer lens conformance (`akili-reviewer`, opus, xhigh): **PASS** — all clauses of R-KPI-013/014/016/017/021 mapped; assumptions 1–9 conform
- Reviewer lens integrity (`akili-reviewer`, opus, xhigh): **FAIL** — the `carry_forward` change-log entry is not asserted in full (per-row people/units filter and mapped `objectiveId` unproven; requirements §10 "Tests asserting exact entries for … carry forward"); entry omits `readiness`/`legacyOwnerText`
- Leader decision: `readiness`/`legacyOwnerText` belong in the carry_forward entry when non-null (R-KPI-014, consistent with the delete snapshot)
- Rework also carries: Y+1 IOB count `FOR SHARE` + `withoutObjective` from rows written (IOB delete race vs child 3); exact-decimal copy test; second DEL-ATOMIC injection at the delete; CF-HAS-KPI message match; raw deadline SELECT; empty-field snapshot integration case; error field `fromYear`
- Forward pointers: **T-09** owns the deadline read (singleton read service, child 5 injects it); **T-11** maps MySQL 1213 and provider errors to the envelope, K9 DTO requires `text`, maps K6/K9 return shapes to design §4; **child 5** report table RESTRICT FK to `institutional_kpi_years.id`, provider counts every FK-visible row with plain non-locking reads; **T-14/T-17** toast "<m> without a matching objective" counts only source objectives with no same-code match (D-1)

**Attempt 2** (2026-12-01) — same Implementer (kept alive through FAIL), effort xhigh (tier ceiling, no bump)
- files changed since attempt 1: `kpi-write.service.ts`, `kpi-write.service.spec.ts`, integration spec (now 18 tests); totals vs `716425677`: 7 files, +1,829/−21
- fixes: CF-COPY `toEqual` on the full `changes` of all four carry_forward entries (incl. `readiness`/`legacyOwnerText` when non-null; unmatched entry without `objectiveId`); Y+1 IOB read `SELECT id, statement … FOR SHARE` (a `COUNT(*) … FOR SHARE` locked only secondary-index entries — observed red); `withoutObjective` from the rows written; new CF-IOB-LOCK test (child-3 IOB `FOR UPDATE` → errno 1205 during the copy, acquirable after commit); exact-decimal copy; second DEL-ATOMIC injection at the year delete; CF-HAS-KPI `/already has KPIs/`; raw deadline SELECT; minimal-KPI snapshot integration case; carry-forward range error field `fromYear`
- falsifiers (all RED then restored, `RESTORED_IDENTICAL`): m1 drop people per-row filter `+ Received + 13`; m1b units filter; m2 drop readiness/legacy `- Expected - 8`; m3 plain IOB read `Expected: 1205 / Received: "acquired"`; m6 drop source condition `withoutObjective` 1 → 2; m4 DOUBLE cast `Received: "12345678901234.5680"`; m5 snapshot on a separate connection `+ Received + 124`; m7 field default `Received: "year"`. Not mutated: CF-HAS-KPI regex, raw deadline check, minimal-KPI snapshot
- evidence re-run (Leader, non-author): **VERIFIED** — unit 9 / 370; integration (`test/jest-integration.json`) 2 / 34; eslint exit 0; build exit 0
- Reviewer lens integrity (same reviewer, re-review): **PASS** — attempt-1 issue fixed; FOR SHARE lock shape and written-rows count query confirmed correct; no new defect
- ADVISORY (non-gating, carried as forward pointers): **T-11** map MySQL 1213 (lock-order cycle with child-3 `updateObjective`: IOB → portfolio vs portfolio → IOB) and raw provider errors to the envelope or a retry; K9 DTO requires `text`; **child 5** RESTRICT FK + FK-visible counting + non-locking provider reads
- spawns: implementer 48 calls across 2 attempts; reviewers 2 (conformance PASS attempt 1, integrity FAIL → PASS)
- Requirements covered: R-KPI-013, R-KPI-014 (delete snapshot, carry-forward entries), R-KPI-016, R-KPI-017, R-KPI-021

### T-09 — Read service: context, list, detail, history, units, consumer read — PASS (attempt 2)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort high; skills `nestjs-expert`
- files changed (10; +2,818/−23): new `kpi-read.service.ts` (singleton: K0, K1, K2, K3, K8, K10, K11, deadline read), `kpi-read.types.ts`, `kpi-read.service.spec.ts`, `test/institutional-kpis-read.integration-spec.ts`, `test/institutional-kpis-read-timing.integration-spec.ts`, `test/support/kpi-read-fixtures.ts`; edited module (+spec), `kpi-write.service.ts` (deadline read moved out per the T-08 pointer), delete-carry-forward spec
- P-33 settling check: A1 has no `@Roles`; `FrameworkResponsibleView` exposes `email` → email kept in K11/K2 people
- Implementer verification: unit 10 / 394; integration (`test/jest-integration.json`) 4 / 49; eslint (K-004 probe seen red), build clean; fixtures 0. No-N+1: K1 sends 10 statements for 3 rows and for 300 (DataSource logger)
- Falsifiers: cards from the page → unit `count 30 → 10`, integration `Expected: 30 Received: 10`; history JOIN on live years → the deleted KPI's delete/deadline/update entries missing (integration, real delete)
- Timing: p95 ≈ 10–11.5 ms vs 500 ms; median spread 1.5–5.1 %, p95 spread 6–23.6 %
- evidence re-run (Leader, non-author): **VERIFIED** — unit 10 / 394; integration 4 / 49; eslint exit 0; build exit 0; full server `npm test` 527 suites / 6,407 passed
- Reviewer (`akili-reviewer`, opus, checklist): **FAIL** — (1) Yes/No targets returned as 1/0 against design §3.1 "the read maps them back through the unit's `value_type`"; (2) the timing INCONCLUSIVE gate was moved from p95 spread to median spread after a 23 % p95 spread was seen (T-09 disqualifier, NFR-KPI-001 p95)
- Owner decision (2026-12-01): **Yes/No read stays 1/0; the browser shows Yes/No** → execute-time spec edit: design §3.1 line 110 and D-KPI-5 row amended (correction closure: grep for "maps them back" / boolean-read wording across requirements/design/tasks → no other occurrence)
- Rework carries: p95-spread gate with ~100 calls per run; `lastUpdated.by` / K8 `by` asserted on real rows; 30-row literal card assertions
- Forward pointers: **T-12** asserts K11 returns the seeded 2026 year (R-KPI-021 AC.1 seeded half — no task owned it); **T-11** K11 DTO/Swagger must not widen staff email exposure beyond P-33; **T-16** Yes/No shown from 1/0 via `value_type` (now on reads too); ADVISORY: K0 `currentYear` is UTC (≈ 5 h skew around 1 January in UTC−5)

**Attempt 2** (2026-12-01) — same Implementer (kept alive through FAIL), effort high
- changes: `kpi-read.types.ts` comments cite the amended §3.1 / D-KPI-5; timing spec 100 timed calls per run (20 warm-up), INCONCLUSIVE on p95 spread AND median spread > 30 %; `writerName()` asserts K2 `lastUpdated.by` and every K8 `by` on real rows; 30-row test asserts the full cards object against hand-derived literals (fixture SMT rule `n%7=0 AND n%3<>0` so `indicatorsWithKpisNoneSelected` = 1 discriminates)
- timing (3 run sets × 3 runs × 100 calls, 300 rows): p95 9.98–11.17 ms; p95 spread 5.52 / 11.91 / 0.52 %; median spread 2.59 / 1.35 / 1.39 % → pass, not inconclusive
- falsifiers: `sec_users` join on `-1` → K2 `Expected: "<name>" Received: null`, K8 `Expected: true Received: false`; cards from page → literals red (`count 30 → 10`, `indicatorsWithoutKpis 1 → 3`, `kpisToSmt count 3 → 0`, `itemCount 30 → 10`)
- evidence re-run (Leader, non-author): **VERIFIED** — unit 10 / 394; integration 4 / 49 (no INCONCLUSIVE); eslint exit 0; build exit 0
- Reviewer (same reviewer, re-review): **PASS** — both issues resolved (issue 1 by the owner's spec amendment); advisories covered on real rows
- ADVISORY carried: T-12 must assert K11 returns the seeded 2026 year; T-11 must not widen K11 email exposure
- Requirements covered: R-KPI-011 (people view), R-KPI-012 (units of a year), R-KPI-014 (K8, AC.2), R-KPI-018 (data half), R-KPI-019 (data), R-KPI-021 (consumer read; empty year — seeded half → T-12), NFR-KPI-001

### T-10 — Usage providers into Framework, Control Lists and Org units — PASS (attempt 1)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort medium; skills `nestjs-expert`
- files changed (6; +862/−2): new `institutional-kpis/usage/kpi-framework-usage.provider.ts` (consumer `KPIs`; elements roll up through `framework_elements.parent_id` with own queries, no `resolve` 200-id cap; objectives per `objective_id`), `kpi-control-list-usage.provider.ts` (`KPI setup`; four `kpi.*` keys; guard as `org-level-usage.provider.ts:38-44`), `kpi-org-unit-usage.provider.ts` (`KPI setup`; DISTINCT KPI years per unit), `kpi-usage.providers.spec.ts` (9), `test/institutional-kpis-usage.integration-spec.ts` (7); module registers the three providers
- consumers: framework provider via `FrameworkReadService` (editor rows; `deleteElement`/`deleteObjective` blockers inside their transactions); Control Lists via `removeValue` (no transaction), `getInUseCounts`, `usedBy`; org unit via `assertNoLinkedRecords` (inside the delete transaction) and `getLinkedData`. All plain non-locking reads on live rows (never the change log)
- Implementer verification: unit (institutional-kpis, strategy-framework, control-lists, organizational-structure) 59 / 1,488; integration (`test/jest-integration.json`) 11 / 124; eslint, build clean; fixtures 0. No pre-provider red observed (tests written after) — the falsifier reds stand in
- Falsifiers: Control Lists provider without the guard, init twice → `Expected length: 1 / Received length: 3` (boot + 2 manual); direct ids only → area `"4290": 7 expected, 0 received`, both dimensions 0. Disqualifier honoured: dimension with indicators 2 + 1 → 3 (max would give 2), area 7
- evidence re-run (Leader, non-author): **VERIFIED** — same unit set 59 / 1,488; integration (all `test/institutional-kpis*` + strategy-framework-crud, -module-wiring, control-lists-usage, -values, -module-wiring, org-structure-consumers, -module-wiring) 12 / 126; eslint exit 0; build exit 0; full server `npm test` 528 suites / 6,416 passed
- Reviewer (`akili-reviewer`, opus, checklist): **PASS** — roll-up walks every ancestor level, terminates, filters to requested ids; guard matches the exemplar; assumptions 1–3 conform
- ADVISORY (non-gating): `countByElementIds` reads KPI years across all portfolios (design §5.5 says "for the portfolio"; no wrong count reachable, cost only — inside the framework delete transaction); `KPI_LIST_KEYS` exported mutable array (make `readonly`); Control Lists provider issues four queries per call (`UNION ALL` would do one)
- Requirements covered: R-KPI-020 (AC.1, AC.2, AC.3); src R-IND-2, R-LIST-5

### T-11 — Controller, guards, Swagger, route order and role matrix — PASS (attempt 2)

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort xhigh; skills `nestjs-expert`, `api-design-principles`, `error-handling-patterns`
- files changed (10; +2,368/−1): new `institutional-kpis.controller.ts` (12 handlers K0–K11; `RolesGuard` class level, `@Roles(ODS_ADMIN, SYSTEM_ADMIN)` per admin method, `HumanCredentialGuard` on K4–K7/K9, K11 open; `ValidationPipe({whitelist, forbidNonWhitelisted, transform})` on every handler; literal routes before `:kpiYearId`), `dto/kpi-query.dto.ts`, `dto/kpi-swagger.dto.ts`, `kpi-exception.filter.ts` (module-scoped: 1213 → retryable 409, other raw errors → fixed-message 500, `GlobalExceptions` unchanged), controller / swagger / filter specs, `test/institutional-kpis.app-boot.e2e-spec.ts`; module declares the controller
- Implementer verification: module unit 13 / 529 + filter 10; e2e (`test/jest-e2e.json`) 5 / 5; integration 5 / 56; eslint (K-004 probe red), build clean
- Falsifiers: `:kpiYearId` before `context` → 21 failed (K0 `Expected: 200 Received: 400`); `HumanCredentialGuard` dropped from K6 → `Expected: 403 Received: 200`; controller removed → e2e 4/5 red
- Pointers met: HTTP-edge `targetValue: 12.00001` / `{owners:null}` / `id` in body → 400 through real pipes + `GlobalExceptions`; K4/K5 return `getDetail` (incl. no-op); K6 `{id}`, K7 `{copied, withoutObjective}`, K9 `{text}`; K9 `text` required; K11 people `carnet, name, email, isActive`; e2e unversioned `/api/institutional-kpis/context` ≠ 404 on the real `AppModule` (loopback scratch DB; "results empty" guard dropped — both lenses judge it safe: no write on boot, microservice not started); audit user reaches the request-scoped write service
- evidence re-run (Leader, non-author): **VERIFIED** — full server `npm test` 531 suites / 6,552 passed; e2e 5 / 5; integration 5 / 56; eslint exit 0; build exit 0
- Reviewer lens access control (`akili-reviewer`, opus, xhigh): **PASS** — real guards, machine token rejected on every write, K11 open, P-33 holds, shapes/statuses match §4; RISK R1 predicted (`SetUpInterceptor` before the pipe → `NaN` SQL → 500)
- Reviewer lens errors / test safety (`akili-reviewer`, opus, xhigh): **FAIL** — the same R1: `SetUpInterceptor` → `PortfolioUtil.setup()` runs `Number(query.portfolioId)` before the `ValidationPipe`; `?portfolioId=abc` predicted `Unknown column 'NaN'` → 500 on K0/K1/K3/K8/K11 vs §4 400/404 (measured on the sibling control-lists A5); the unit 400 test is green only because the interceptor is overridden (KZ-017)
- Leader decisions (spec gaps): cleared deadline is `null` everywhere — design §4 K9 amended; K7 status `200` recorded in §4; MySQL 1205 joins 1213 as a retryable 409
- Rework carries: observe the `abc` e2e red, remove `SetUpInterceptor` from this controller (shared `PortfolioUtil` untouched); no-user test truly undefined; filter `toEqual([KpiExceptionFilter])`; route-order `not.toContain('kpiYearId')`; e2e header wording; `CarryForwardKpiDto` strict; Swagger `sameShape` claim observed red or dropped
- Forward pointers: **child 5** — K4 reads the detail after the commit, so a throwing report-count provider turns a committed create into a 500 (a retry would duplicate the KPI): providers must not throw on reads, or the K4 contract changes; **T-16/T-17** cleared deadline arrives as `null`; deadline max 200 defined three times (DTO, service, entity) — advisory

**Attempt 2** (2026-12-01) — same Implementer (kept alive through FAIL), effort xhigh (ceiling)
- changes: `@UseInterceptors(SetUpInterceptor)` removed from the controller (and every `overrideInterceptor` in specs; shared `PortfolioUtil` untouched); K9 returns `{ text: null }` once cleared; filter `isLockConflict` = 1213 + 1205 → retryable 409; `CarryForwardKpiDto` standalone and strict; Swagger `sameShape` made able to fail; no-user test with `req.user` undefined; filter `toEqual([KpiExceptionFilter])`; e2e route-order `not.toContain('kpiYearId')`; e2e header corrected
- reds observed: e2e `context?portfolioId=abc` and `read?portfolioId=abc&year=2026` → `Expected: 400 Received: 500` with the interceptor present (the predicted R1 now measured), green after removal; K9 null round-trip; 1205 on K5/K6/K7 (3 of 6 red) + filter spec `TS2305`; K7 `"2"` / `true` body; `sameShape` `TS2322` on a renamed DTO field (restored byte-identical). Not observed red: no-user test (needs a shared `RolesGuard` change), `toEqual` filter, `not.toContain`; `reportYear=abc` was green with the interceptor too (kept as a pin)
- evidence re-run (Leader, non-author): **VERIFIED** — full server `npm test` 531 suites / 6,565 passed; e2e (`test/jest-e2e.json`) 8 / 8; integration 5 / 56; eslint exit 0; build exit 0
- Reviewer lens errors / test safety (same reviewer, re-review): **PASS** — issue fixed and measured; assumptions 1–6 conform/resolved; e2e isolation unchanged and lighter
- Execute-time spec edit (Leader): design §4 gains a **Lock conflicts** paragraph (1213/1205 → `409` `errors.retryable: true`, distinct from the §6.4 version conflict; other errors → fixed-message `500`) — K7 `(200)` and K9 `null` amendments already recorded in attempt 1
- ADVISORY / forward pointers: **T-16/T-17** tell the retryable 409 (`errors.retryable`) from the version-conflict 409 (no Reload dialog for the former); **pre-existing, outside this spec:** `strategy-framework.controller.ts:85` still applies `SetUpInterceptor` to `portfolioId` query handlers — `?portfolioId=abc` reaches the same `NaN` SQL path and `GlobalExceptions` would return the raw "Unknown column 'NaN'" text (reasoned, measured on the KPI route only) → owner backlog; `Mutual` cannot see nullability under `strictNullChecks: false`
- spawns: implementer 54 calls across 2 attempts; reviewers 2 (access control PASS attempt 1; errors/test-safety FAIL → PASS)
- Requirements covered: R-KPI-023 (AC.1), R-KPI-005 (Id in body 400), NFR-KPI-002, NFR-KPI-003, NFR-KPI-005

### T-13 — closing: owner visual check and style rework (2026-12-01)
- Owner visual check: "lo veo bien", and asked the Leader to check it in Chrome against the mockup. The mockup `docs/specs/institutional-performance/mockup/ControlledLists.dc.html` renders as an unfilled template (`{{cur.name}}`) and predates metadata, so it gives structure only; checked against design §6.6
- Leader Chrome check (Dev data, migrations applied by the owner): functional all as §6.6 (Metadata fields button beside Edit list; system rows lock, no delete; key/type/required really `disabled`; Metadata column ellipsis + `title` tooltip). Two visual findings: (1) metadata controls in the value modal styled unlike the existing fields (grey border, grey label, native `<select>` vs PrimeNG, navy label, blue border); (2) locked Key/Type in the attribute form looked editable
- Owner decision: "Igualar estilo, luego commit"
- Rework (fresh `akili-implementer`, sonnet, medium; skills `angular-developer`, `ui-ux-pro-max`): metadata TEXT/NUMBER → `pInputText`, CHOICE → `p-select`, `.label` labels; attribute form → `pInputText` / `p-select`, PrimeNG disabled look, `pi-lock` beside locked labels; scoped `.label .pi { font-family: primeicons }` in the component scss (global `.label *` rule forced the label font → tofu, found in the Leader's second Chrome pass); removed a redundant `?? []` (NG8102). Spec selectors updated only where a control became `p-select`
- Implementer verification: control-lists + data-table 2 / 119; full client `npm test` 9,420 / 9,420 (one known 0-failed-tests runner flake, re-run green); lint clean; `ng build` no budget errors. Falsifiers re-run: id order → 3 failed; numbers as strings → 2 failed; restored (`diff` clean). Implementer restored once from a wrong backup mid-falsifier and repaired at once (Leader confirmed: component 1,402 lines, T-13 symbols present)
- Leader re-run (non-author): **VERIFIED** — control-lists + data-table 2 / 119; `npm run lint -- --quiet` "All files pass linting."; `npx ng build` exit 0; second Chrome pass: value-modal fields match Code/Value, locked fields grey, lock glyphs render
- No second Reviewer on the style rework: markup/styling only, behaviour and tests unchanged except selectors; owner-approved visually
- **Status: done — committed after the owner's visual approval**

### T-14 — Staff picker move, route, sidebar item, page shell — Reviewer PASS (attempt 1), awaiting owner visual check

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort medium; skills `angular-developer`, `ui-ux-pro-max`; exemplar `ods-admin/institutional-objectives/`
- files changed: `staff-picker.component.{ts,html,scss,spec.ts}` moved (`git mv`) from `ods-admin/framework/components/staff-picker/` to `ods-admin/staff-picker/` (`inputId` input, default `staffPickerInput`; label/hint ids `<inputId>Label`/`<inputId>Hint`; `aria-describedby` via `afterRenderEffect`); `element-panel.component.ts` (import path); `ods-field-focus.spec.ts` (scss path); new `ods-admin/kpi-setup/kpi-setup.component.{ts,html,scss,spec.ts}`, `kpi-setup-state.service.{ts,spec.ts}`; new `shared/interfaces/institutional-kpis.interface.ts`; `api.service.ts` (`GET_InstitutionalKpiContext` K0, `GET_InstitutionalKpiYear` K1, `PUT_InstitutionalKpiDeadline` K9); `app.routes.ts` + `app.routes.spec.ts` (`administration/ods-admin/kpi-setup`, `canMatch: [odsAdminGuard]`); `alliance-sidebar.component.ts` + spec (third ODS Admin item `KPI setup`, `pi-sliders-h`)
- Implementer verification: targeted (ods-admin, alliance-sidebar, app.routes.spec, shared/guards) 31 / 324; full `npm test` 416 / 9,502; lint "All files pass linting."; `ng build` deliberate red `ERROR Could not resolve "./kpi-setup-state.service-BROKEN"` exit 1 → restored (`diff` silent) → exit 0; tsc spec touched-file matches only `alliance-sidebar.component.spec.ts` 586–626 and `api.service.spec.ts` 70–71/2279/2294 (unchanged lines)
- Red run (behavioral, observed): two-instance test on the hard-coded ids → `- Array [] + Array ["staffPickerLabel","staffPickerInput","staffPickerHint"]`; item before *Institutional Objectives* → 8 failed (href order diff); restored, `diff` silent. Side finding: `aria-describedby` was `null` on first render with plain `effect` (pre-existing) → `afterRenderEffect`
- Not Done / Assumptions (verbatim gist, no owed item → no continuation): selectors + deadline in a bar under the header (list card is T-15); History button rendered disabled; Carry forward / Add KPI / Export not rendered (T-15–T-17); subtitle text authored by the Implementer; year label singular "1 KPI" (as child 3); default year from K0 `defaultYear`, default portfolio from child-3 context; deadline read from K1; guard redirects to `/home` (existing `odsAdminGuard`); default picker ids now `staffPickerInputLabel`/`staffPickerInputHint` (no other refs); both pickers still labelled "Responsibles" (label input → T-16); state service `providedIn: 'root'`; lock 409 shows the server text, no Reload; nothing checked in a browser
- evidence re-run (Leader, inline): **VERIFIED** — targeted 31 / 324; full client `npm test` 416 / 9,502; `npm run lint -- --quiet` clean; `npx ng build` exit 0, 0 `ERROR` lines
- Reviewer (`akili-reviewer`, opus, fresh): **PASS** — R-KPI-023 AC.2, R-KPI-024 AC.1 (expanded + collapsed, 4 roles arranged before `createComponent`), T-14 slice of R-KPI-018/017, D-KPI-12, §6.1 met; every assumption conforms (singular label as child 3 `objective-view.util.ts:23`; `/home` redirect per §6.1/P-16; root service fits §2.2 "kept for the session"); tsc claim structurally confirmed (lines outside the diff)
- ADVISORY (non-gating): **spec tension → owner** — R-KPI-017 puts the deadline "under the year selector", R-KPI-018 / design §6.2 put it in a row above the cards with the selectors on the list card's find row below the cards; year switch while a deadline save is in flight keeps `deadlineSaving` true until the old request returns (benign, self-recovering; its error dropped silently); `selectPortfolio` nulls `year` before load → title briefly "… Institutional Objectives " with no year; jsdom checks no layout or mockup fidelity → owner visual check / T-18
- **Forward pointer → T-15:** move the Portfolio · Year selectors onto the list card's find row (R-KPI-018 line 437, design §6.2, child-3 B-10) — T-14's header bar is interim, not the final layout
- spawns: implementer 49 calls, 211,087 tokens, ended partial (assumptions only); reviewer 15 calls, 104,523 tokens, ended complete
- Requirements covered: R-KPI-023 (client), R-KPI-024, R-KPI-018 (header, selectors, labels — interim placement), R-KPI-017 (client save), D-KPI-12
- Running totals vs budget: tasks 13/18 (T-14 PASS awaiting owner visual) · client LOC ≈ 2,800 (T-03 client ≈ 420 + T-13 ≈ 1,100 + T-14 diff 1,314 lines incl. tests and moved files) vs ≈ 4,500 re-estimate — within budget · review rounds ≈ 23 vs ≈ 27
- Constitution impact: `staff-picker` moved to `ods-admin/staff-picker/` (shared within ODS Admin); new page `ods-admin/kpi-setup/` and route — for `/akili-archive` (client child guide page list if it lists pages; CodeGraph re-index pending)
- **Status: Reviewer PASS — NOT committed, NOT marked done** (owner rule: UI committed after the owner sees it)

#### T-14 gate decisions (owner, 2026-12-01)
- **Spec tension → amendment (owner chose "Row above cards"):** the reporting deadline sits in its own row above the cards, as R-KPI-018 / design §6.2 and the mockup say. Execute-time spec edit: `requirements.md` R-KPI-017 Details (line 423) "under the year selector" → "in the deadline row above the cards (for the selected portfolio and year …)". Correction closure: forward grep `year selector` over requirements/design/tasks → no stale placement claim (design.md:75, requirements.md:529, tasks.md:288 name the selector, not the deadline's position); backward: R-KPI-017 AC.1 and the tasks.md coverage row are placement-free. Carry R-KPI-017 line 423 (amended 2026-12-01) as a named conformance check into the T-15 Reviewer brief.
- **Visual check:** the owner checks T-14 locally; T-15 starts on top of the uncommitted T-14 tree. If T-14 is approved before T-15 lands, T-14 is committed alone; otherwise the two are committed in task order after approval.

### T-15 — List: cards, filters, table, export, year History entry — in progress

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort high; skills `angular-developer`, `ui-ux-pro-max`; built on the uncommitted T-14 tree
- files changed: new `kpi-setup/kpi-list.util.ts` (+spec), `kpi-setup/kpi-setup-list.component.spec.ts`, `kpi-setup/components/{kpi-summary-cards,kpi-filters,kpi-table}/*`, `src/app/testing/kpi-list.fixtures.ts`; shared with T-14: `institutional-kpis.interface.ts` (row/cards types; `KpiYearView` + `rows`, `cards`, `indicatorSmt`), `kpi-setup-state.service.ts` (+spec; filters/sort/view/editor/history signals; `GET_StrategyFramework` load), `kpi-setup.component.{ts,html,scss,spec.ts}` (Portfolio · Year on the find row, deadline row above the cards, History hook enabled)
- Implementer verification: kpi-setup 4 / 79; full 418 / 9,558; lint red mid-task then clean; `ng build` ok; spec tsc 0 lines for kpi files; benchmark (pure filter + 2 sorts, 300 rows) 3.87 / 3.89 / 3.85 ms and 4.24 / 4.22 / 4.10 ms
- Falsifiers (observed, restored, diff identical): `localeCompare` → 3 red incl. `orders by indicator code then KPI Id naturally: 1.2 before 1.10, KPI-9 before KPI-10`; export `rows()` → 2 red; OR branch → 2 red incl. `combines filters with AND, not OR`
- Bug found and fixed in-task: p-table `customSort` re-emit → NG0103 loop; `setSort` ignores an equal sort (state test)
- Not Done / Assumptions (gist): Carry forward button + empty-year offer not built; editor stub; History sets `yearHistoryRequest` only; export order = list order + custodian / Target mode / Target by unit; Target-by-unit lists units with targets; SMT "No" = not true; bar priority missing > SMT > complete; filters reset on portfolio/year change; progress bar instead of skeleton
- evidence re-run (Leader, inline): **VERIFIED** — kpi-setup 4 / 79; full suite first run `2 failed, 416 passed` suites, 0 failed tests (known runner flake) → re-run 418 / 9,558; lint clean; `ng build` exit 0
- Reviewer (`akili-reviewer`, opus, fresh): **FAIL** — verbatim issues:
  > 1. Discovered Issue: Export omits most tracking-tool columns and invents the order. `KPI_EXPORT_COLUMNS` (`kpi-list.util.ts`) writes the list's own fields + custodian / Target mode / Target by unit — no Calculation Method, Baseline, Direction, Measurement Frequency, Data Source, Evidence, Comments, KPI readiness or per-department columns. The code comment claims the tracking-tool order "is not written down in the spec"; it is: source spec §4.2 (`source/KPI-Setup-Specification.md:115-141`) gives the Excel column for every field, IMP-1 (line 322) says "the header row as in §4.2", EXP-1 (line 331) "same columns and order as the tracking tool". Violated Rule: `requirements.md:443` ("tracking-tool column order first, then KPI custodian, Target mode, Target by unit") and AC.3 `:448` ("Export columns, order and filtered rows"). Remediation: K1 rows don't carry these fields, but the server read already selects them (`kpi-read.service.ts:412-418`, used by K11 `GET /read?portfolioId&year`, authenticated-any). At export time read K11 via a new `ApiService` method and join by id onto `state.sortedRows()` (preserving its order); emit columns in §4.2 Excel order, then custodian, Target mode, Target by unit; pin the full header list in the test. If the Leader prefers to defer, R-KPI-018 line 443 needs a recorded amendment with owner sign-off — it cannot pass as written.
  > 2. Discovered Issue: stray `client/research-indicators/src/app/pages/platform/pages/administration/ods-admin/kpi-setup/components/kpi-table/kpi-table.component.html-E` — a macOS `sed -i -E` backup, untracked, would be committed with the folder; stale (references an `ariaSort()` method that does not exist). Violated Rule: `.agents/reviewer.md` §2 Stability & Integrity. Remediation: delete it.
- Reviewer judgments: 8 filters = search + 7 selects → conforms; Carry forward / empty-year offer → T-17 (R-KPI-016); SMT "No" includes unset → acceptable, record; NG0103 guard sound (one header click cannot return to the default natural order — not required)
- ADVISORY (non-gating): `GET_StrategyFramework` failure fails the whole page though options fall back to rows; progress bar vs "loading skeleton" (line 442) → HITL; bar priority → HITL; `nextYear` comment cites R-KPI-020 (should be R-KPI-016); table resets to page 1 on sort change; benchmark excludes rendering; dark mode unchecked
- **Forward pointer → T-17:** R-KPI-018 header **Carry forward** button (line 436) and the **empty-year offer** (line 442) have no owner in T-15/T-16 — T-17 builds them with R-KPI-016
- spawns: implementer 49 calls, 252,369 tokens, ended partial (assumptions only); reviewer not reported by host

**Attempt 2** — same Implementer (kept alive through the FAIL), effort xhigh (bumped)
- files changed: deleted `kpi-table.component.html-E`; `api.service.ts` (`GET_InstitutionalKpiRead`, K11 `institutional-kpis/read`); `institutional-kpis.interface.ts` (`KpiYearDetail`); `kpi-list.util.ts` (`kpiExportColumns(year)`, `toKpiExportRow(row, detail)`); `kpi-setup.component.ts` (`exportRows()` reads K11 at click time, joins by id onto `sortedRows()`; failed read → "The file could not be created. Try again.", no file); `kpi-setup-state.service.ts` (advisories: `nextYear` comment → R-KPI-016; framework read failure degrades to row options); 3 specs
- Implementer verification: full 418 / 9,563; lint clean; `ng build` exit 0; spec tsc 0 lines for kpi files. Falsifiers: drop Evidence → `pins the tracking-tool header list: source spec 4.2 Excel columns in order, then custodian, Target mode, Target by unit` red; swap Baseline / Unit of Measure → 2 red; restored
- Not Done / Assumptions (gist): the 14 per-department "X" columns (§4.2 Contributing units) not written — no fixed department list; attempt-1 "Departments and units" column removed; EXP-1 "Year decision" / "Version" not written; Indicators = "<code> <name>", Objective = code
- evidence re-run (Leader, inline): **VERIFIED** — kpi-setup 4 / 84; full suite runs 1–2 runner flake (failed suites, 0 failed tests), run 3 418 / 9,563; lint clean; `ng build` exit 0, 0 `ERROR` (the "Error occurs in the template of …" lines are context of pre-existing warnings in AssignPiDelegate / PoolFundingAlignment / CreateOicrForm)
- Reviewer (same context): **FAIL** — attempt-1 issue 2 resolved, issue 1 mostly resolved (K11 shape, join order, §4.2 header order pinned, by-unit sum, "—" columns omitted). Verbatim new issue:
  > 1. Discovered Issue: Export now carries NO contributing units at all. Attempt 1 had a "Departments and units" column; attempt 2 removed it and wrote nothing in its place, so a required field (§4.2 "Contributing units … **yes**") vanished from the file. The tracking-tool group for it is "ADG Research … Europe (one column per department, X)", positioned between "Joint reporting between units" and "Comments" in §4.2 order. The stated reason is half-true: K10 `GET institutional-kpis/units?year` does return the year's org units; what no spec defines is which units are the 14 tracking-tool columns. Violated Rule: `requirements.md` R-KPI-018 line 443 ("tracking-tool column order first") and AC.3 line 448; source `KPI-Setup-Specification.md` §4.2 "Contributing units" row and EXP-1. Remediation: restore the units at the department slot (between "Joint reporting between units" and "Comments"). Preferred: one column per unit that appears in the year's rows (from `row.units`, header = unit name), `X` for KPIs with that unit — keeps the "column per unit, X" shape with no server change. Minimum: a single "Contributing units" column (names joined `; `) in that position. Pin either form in the header test.
- Reviewer judgments: the fixed 14 columns are a departure from line 443 the implementer cannot settle — their identity depends on the workbook headers (same file T-12 waits on) → owner open item; "Year decision" / "Version" omission conforms (line 443 rewrote EXP-1's trailing list; no year decisions, F-4); no regressions
- ADVISORY (non-gating): `loadPortfolio` `Promise.all` still fails the page if `GET_StrategyFramework` *rejects* (vs `successfulRequest: false`) — `Promise.allSettled` would close it; K1/K11 size mismatch exports silently empty cells; carried HITL items (progress bar vs skeleton, bar priority, SMT "No" includes unset)
- spawns: implementer 12 calls, 277,693 tokens (cumulative), ended partial; reviewer (cumulative) not reported by host

**Attempt 3** — same Implementer (owner rule: keep the worker through rework), effort ceiling: held xhigh (T2 already at xhigh in attempt 2; no in-host Reviewer model stronger than and distinct from opus, so no escalation rung; the fresh-spawn half of the hold rule is overridden by the owner's keep-the-worker rule)
- Leader decision: Reviewer's preferred form — one column per unit in use in the year's rows, header = unit name, `X` marks, at the §4.2 department slot. The fixed 14 workbook columns → **owner open item** (with T-12's workbook); amendment of R-KPI-018 line 443 to "units in use" form proposed to the owner at the gate
- files changed: `kpi-list.util.ts` (`kpiExportUnits(yearRows)` — units of the year's K1 rows, deduped by `orgUnitId`, ordered by name (natural) then id; unit columns `unit:<id>`, header = unit name, between "Joint reporting between units" and "Comments"; `X` / empty cells); `kpi-setup.component.ts` (`exportRows()` builds units from `state.rows()` — filter-independent column set); `kpi-setup-state.service.ts` (`[advisory-grade]` `Promise.allSettled` in `loadPortfolio`); `kpi-list.util.spec.ts`, `kpi-setup-list.component.spec.ts`
- Implementer verification: kpi-setup 87 / 87; full 418 / 9,566; lint clean; `ng build` exit 0; spec tsc 0 kpi lines; no stray backups
- Falsifiers (observed, restored, diff identical): unit block removed → pinned-header test red; sort by id → 2 red (`orders the unit columns by unit name, not by id, and lists each unit of the year once` + pinned header)
- evidence re-run (Leader, inline): **VERIFIED** — kpi-setup 4 / 87; full suite run 1 runner flake (2 failed suites, 0 failed tests), run 2 418 / 9,566; lint clean; `ng build` exit 0, 0 `ERROR`
- Reviewer (same context): **PASS** — attempt-2 issue resolved (units back at the §4.2 slot, filter-independent column set, exported rows filtered + sorted per line 443 / AC.3); `unit:<id>` keys cannot collide; `allSettled` sound; no regression vs `t15b.diff`
- ADVISORY (non-gating): `KpiExportRow` index signature widens `keyof` → a typo'd named `field` compiles (only the pinned-header test catches it); duplicate unit names → identical headers; K1/K11 mismatch → silent empty cells
- spawns: implementer 4 calls, 286,849 tokens (cumulative), ended partial (assumptions only); reviewer (cumulative) not reported by host

**T-15 closing record**
- Final status: **Reviewer PASS (attempt 3)** · attempts 3 · review rounds 3 · effort ceiling: held xhigh (attempt 3)
- Requirements covered: R-KPI-018 (cards, 8 filters AND, persistence, table, default natural sort, page sizes, row click → editor stub, Add KPI, states, export AC.3 with the open item below), R-KPI-014 (year History hook), R-KPI-010 (data), NFR-KPI-001 (pure filter + sort ≈ 4 ms / 300 rows, 3 runs, spread < 10 %), NFR-KPI-004 (Data column cue, `aria-sort`)
- **Open items:** (owner) the workbook's 14 fixed department columns are not reproduced — the export carries one `X` column per unit in use that year; confirm or keep R-KPI-018 line 443 as is pending T-12's workbook headers · (T-17) header Carry forward + empty-year offer · (HITL T-18) progress bar vs "loading skeleton"; row-bar priority missing > SMT > complete; SMT "No" includes unset
- Running totals vs budget: tasks 14/18 incl. T-14/T-15 awaiting owner visual · client LOC ≈ 4,900 (T-03 ≈ 420 + T-13 ≈ 1,100 + T-14/T-15 combined kpi-setup diff ≈ 3,350) vs ≈ 4,500 re-estimate → **over** · review rounds ≈ 26 vs ≈ 27 → T-16 (full review) will cross it → **budget tripwire: stop and escalate before T-16**
- Constitution impact: new `kpi-setup/components/*`; `src/app/testing/kpi-list.fixtures.ts` — none beyond T-14's note
- **Status: Reviewer PASS — NOT committed, NOT marked done** (owner visual check, together with T-14)

#### T-15 gate decisions (owner, 2026-12-01)
- **Budget tripwire (owner chose "Continue to T-16/T-17"):** client ≈ 4,900 LOC vs ≈ 4,500 and review rounds ≈ 26 vs ≈ 27 at T-15 close. Re-estimate for the rest: ≈ +3,000 client LOC, ≈ +6 review rounds; re-check after T-17.
- **Export department columns → amendment (owner chose "Accept units-in-use"):** `requirements.md` R-KPI-018 line 443 now states the per-department "X" group is one column per org unit used in the selected year's KPIs, header = unit name, ordered by name. Correction closure: forward grep `per department` / `department column` over requirements/design/tasks → no other site; AC.3 (line 448) is placement-free. The open owner item from the T-15 closing record is closed. Carry R-KPI-018 line 443 (amended 2026-12-01) as a named conformance check into the T-16 Reviewer brief.

### T-16 — Editor form, client rules mirror, target section — Reviewer PASS (attempt 1), awaiting owner visual check

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort high; skills `angular-developer`, `ui-ux-pro-max`, `tdd`; built on the uncommitted T-14/T-15 tree
- files changed: new `kpi-setup/kpi-rules.ts` (`resolveKpiRules`, `validateKpiRules`, `isByUnitAvailable`, `kpiCompleteness`, `sumUnitTargets`), `kpi-rules.types.ts`, `kpi-rules.cases.ts` (server copy, import line → `./kpi-rules.types`), `kpi-rules.spec.ts` (233), `kpi-rules.cases.spec.ts` (checksum: pinned constant + server-file match), `kpi-editor.util.ts`, `components/kpi-editor/*` (37 tests), `components/kpi-target-section/*`, `src/app/testing/kpi-editor.fixtures.ts`; edited `kpi-setup.component.{ts,html}` (stub → `<app-kpi-editor />`), `kpi-setup-list.component.spec.ts`, `kpi-list.util.spec.ts` (fixture type), `institutional-kpis.interface.ts` (`KpiYearDetail` widened to K2; payload / conflict types), `api.service.ts` (K2, K3, K10, K4 POST, K5 PATCH), `staff-picker.component.{ts,html,spec.ts}` (`label` input, default "Responsibles")
- Implementer verification: kpi-setup 7 / 360; full 421 / 9,840; lint clean; `ng build` green; tsc touched files clean after one fixed red
- Red runs (observed): TDD stub → `147 of 233 failed` (`[bound] pct-105` expected `[{field:'target', rule:'above_max'}]`, received `[]`) → 233 / 233; falsifier 1 label-based `levelAllowsSmt` → 3 red (`[smt] smt-yes-strategic-create`, `[smt] smt-set-yes-inactive-strategic-is-still-strategic`, `[coercion] keep-smt-yes-when-level-still-allows`); falsifier 2 SMT reset removed → transition test red in both passes (`Expected "true"`, `Received "false"`); falsifier 3 `pct-105`→104 in the copy → pinned checksum red (`1885b3ac…d56` vs `8f950bbb…efb`) + server-match red; restored, `diff` proven
- Not Done / Assumptions (gist, no owed item): no Delete / History in the footer (T-17); SMT "n available" = 2 − SMT KPIs of the indicator excluding this KPI's stored Yes; Save also disabled on mirror rule errors; indicator label `code name — parent`; objectives flat list (linked first) from `GET_StrategyFrameworkObjectives`; unit selection stand-in `p-multiselect` over K10 (+ stored units not in the structure, marked) until T-17; layout / focus / keyboard not verified (jsdom)
- evidence re-run (Leader, inline): **VERIFIED** — ods-admin 28 / 523; full 421 / 9,840 (first run green); lint clean; `ng build` exit 0, 0 `ERROR`; Leader observations: build WARNING `kpi-editor.component.scss … 4.17 kB` (> 4 kB warning, < 8 kB error); `kpi-rules.cases.spec.ts` reads the server file via `process.cwd()` (client CI runs on a full checkout; the Docker `test` stage runs no tests)
- Reviewer (`akili-reviewer`, opus, fresh): **PASS** — mirror ≡ server step for step; renamed pass discriminates (value 15 "Strategic" can only go red in the renamed pass); KZ-015 transitions after render; 409 two kinds + SMT cap per §4 / §6.4; R-KPI-008 options; payload = DTOs (BY_UNIT omits `targetValue`, Yes/No 1/0, ≤ 4 decimals pre-save); named checks R-KPI-017 line 423 and R-KPI-018 line 443 hold; scss budget and cross-package read acceptable
- ADVISORY (non-gating): (1) Save does nothing with no indicator chosen (Add KPI without indicator filter) — silent early return; (2) header **Add KPI** while the editor is open does not re-init the editor and has no unsaved prompt; and the Portfolio · Year selectors are inside the list card, so they are hidden in editor view while design §6.2 says the editor keeps "header, selectors and deadline visible" → **owner, at the visual check**; (3) after "Keep my edits" the stale `rowVersion` 409s every save until Reload; (4) SMT remaining count ignores the current form choice — the cap shows only as a server 409; (5) stored BY_UNIT KPI whose unit no longer allows it is not adjusted on load (server corrects on save); (6) K10 / objectives load errors swallowed; (7) 400 messages joined at form level, not per field; (8) checksum path from `process.cwd()` (fails red elsewhere, not green) and whitespace stripped inside strings; (9) scss 171 B over the warning — trim before T-17 adds more
- spawns: implementer 57 calls, 287,606 tokens, ended partial (assumptions only); reviewer not reported by host
- Requirements covered: R-KPI-005 (client), R-KPI-006 (live), R-KPI-007 (AC.2 client), R-KPI-008 (client), R-KPI-009 (AC.1 client), R-KPI-010 (AC.1 client), R-KPI-011, R-KPI-015, R-KPI-019 (AC.1, AC.2), NFR-KPI-004 (pressed state, labels), D-KPI-3, D-KPI-8
- Running totals vs re-estimate (owner, T-15 gate: ≈ +3,000 client LOC, ≈ +6 rounds after T-15): T-16 ≈ 2,700 client LOC (new files ≈ 2,500 + edits) · review rounds 27 → remaining for T-17 ≈ 300 LOC / 5 rounds — T-17 will likely pass the LOC re-estimate; re-check at T-17 close as agreed
- Constitution impact: `staff-picker` gains a `label` input (ODS Admin shared component); new `kpi-rules.ts` client mirror coupled to the server case table by a checksum test — for `/akili-archive` (client child guide: mention the cross-package checksum)
- **Status: Reviewer PASS — NOT committed, NOT marked done** (owner visual check with T-14 / T-15)

### T-17 — Unit picker, Browse dialog, History dialog, delete and carry forward actions — Reviewer PASS (attempt 1), awaiting owner visual check

**Attempt 1** (2026-12-01) — Implementer `akili-implementer` (sonnet), effort medium; skills `angular-developer`, `ui-ux-pro-max`; built on the uncommitted T-14–T-16 tree
- files changed: new `kpi-setup/kpi-unit.util.ts` (+spec; type-ahead, three-level tree, `applyTreeSelection`), `kpi-setup/kpi-history.util.ts`, `components/{kpi-unit-picker,unit-browse-dialog,kpi-history-dialog}/*`, `src/app/testing/kpi-units.fixtures.ts`; edited `api.service.ts` (K6 `DELETE_InstitutionalKpi`, K7 `POST_InstitutionalKpiCarryForward`, K8 `GET_InstitutionalKpiHistory`), `institutional-kpis.interface.ts` (delete / carry-forward / change-entry types), `kpi-setup-state.service.ts` (+spec; `previousYear`, `closeYearHistory`), `kpi-setup.component.{ts,html}` (header Carry forward, empty-year offer, year History dialog), `kpi-editor.component.{ts,html,spec.ts}` (unit picker replaces the stand-in multiselect; footer History + Delete KPI; escaped confirm; `jointError`), `kpi-editor.util.ts` (`escapeHtml`), `kpi-setup-list.component.spec.ts`
- Implementer verification: kpi-setup 428; full 425 / 9,908 (one own-spec red fixed first); lint clean; `ng build` green, no new budget warning (`kpi-editor.component.scss` unchanged 4.17 kB); tsc touched files clean
- Red runs (observed, restored with `cmp`): `selectionMode="checkbox"` → 6 failed / 13 passed, first `selecting a parent leaves its children and grandchildren unselected (three levels)` (`Array [20, + 30, + 31]`); History filtered to `state.rows()` → `reads every KPI of the year, so a KPI deleted in it is listed…` red (`- "KPI-099"`)
- Not Done / Assumptions (gist, no owed item): focus-trap geometry, strike look, layout unverified (jsdom); history shows raw ids (`unit 20: 4`, carnets, list-value ids); carry forward has no confirm dialog; page stays on Y after carry forward; chips below the input (mockup: inside the box)
- evidence re-run (Leader, inline): **VERIFIED** — kpi-setup 11 / 428; full 425 / 9,908 (first run green); lint clean; `ng build` exit 0, 0 `ERROR`, only the known `kpi-editor.component.scss` warning among kpi files; no stray backups
- Reviewer (`akili-reviewer`, opus, fresh): **PASS** — R-KPI-012 (parent ≠ children, three-level fixture, missing unit kept and struck with text reason, joint-reporting 409 by `field`), R-KPI-013 (seam-disabled delete, escaped confirm, reports 409 → form error, version 409 → Reload, K6 `?rowVersion=`), R-KPI-014 (per KPI + per year with `kpiId = null`, deleted KPIs from the server, newest first, delete snapshot), R-KPI-016 (availability, toast text line 400, server 409 texts), R-KPI-018 lines 436/442; line 443 unchanged
- ADVISORY (non-gating): **owner call** — R-KPI-014 "readable before/after lists" vs raw ids in history (gap shared by spec and server — resolve client-side or store labels server-side); Carry forward stays enabled when Y+1 already has KPIs (server 409 keeps it safe); history dialog opener focus if re-requested while open (not reachable via current UI); toast "1 KPI copied" singular vs literal "<n> KPIs"; HITL: chips position, page stays on Y
- spawns: implementer 89 calls (above the 60-call checkpoint bound; no checkpoint reported), 320,978 tokens, ended partial (assumptions only); reviewer not reported by host
- Requirements covered: R-KPI-012, R-KPI-013 (client), R-KPI-014 (client), R-KPI-016 (client), R-KPI-018 (lines 436, 442), NFR-KPI-004 (dialogs)
- Running totals vs re-estimate: client LOC ≈ 9,800 (T-03 ≈ 420 · T-13 ≈ 1,100 · T-14/T-15 ≈ 3,350 · T-16 ≈ 2,700 · T-17 ≈ 2,200) vs ≈ 7,500 (owner re-estimate at the T-15 gate) → **over by ≈ 2,300 — budget tripwire, escalated to the owner at this gate** · review rounds ≈ 28 vs ≈ 33 — within
- **Status: Reviewer PASS — NOT committed, NOT marked done** (owner visual check of T-14…T-17)

### 1.3 Resume point (2026-12-01, after T-17)
- **State:** T-01…T-11, T-13 committed; **T-14, T-15, T-16, T-17 Reviewer PASS, uncommitted** in the working tree (one combined client change on `kpi-setup/`), waiting for the owner's visual check; then commit in task order (shared files make per-task commits impractical — one commit per task where files allow, otherwise one combined commit naming T-14…T-17) and flip `[x]`.
- **Blocked:** T-12 (owner's `2026_Strategic-Objectives-Tracking-Tool.xlsx` + Dev read-only pre-check) → T-18 depends on T-12.
- **Owner items for the visual check:** selectors hidden in editor view (design §6.2 "keeping header, selectors and deadline visible"); Save no-op with no indicator; header Add KPI while editing; history raw ids (R-KPI-014 "readable"); progress bar vs skeleton; row-bar priority; SMT "No" includes unset; chips below the input; Dev needs migration `1795100000001` applied.

### 1.4 Resume point (2026-12-02, after the Leader's visual review)
- **State unchanged:** T-14…T-17 Reviewer PASS, **uncommitted**, not `[x]`; T-12/T-18 blocked on the xlsx.
- **New:** the owner asked the Leader to compare dev vs mock in Chrome. Candidate findings (19 + earlier owner items) are in [`visual-review-2026-12-02.md`](visual-review-2026-12-02.md) — **not yet validated**.
- **Next session (owner's instruction, 2026-12-02):** (1) re-validate every item in that file against the **interactive mock** https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg (Institutional indicators → ODS Admin › KPI setup), including the table and the editor of an existing KPI; (2) classify each as real error / spec-decided drift / not an issue, and show the owner the list; (3) fix the confirmed ones via `akili-implementer` + `akili-reviewer` (rework on T-14…T-17); (4) owner visual approval → commit T-14…T-17, flip `[x]`.
- Do not save test KPIs in the shared Dev DB without asking (a saved KPI consumes a `KPI-###` id before the T-12 seed).

### Visual rework after the 2026-12-02 mock validation (T-14…T-17)
Findings, classification and owner decisions: [`visual-review-2026-12-02.md`](visual-review-2026-12-02.md) §F. Split into three batches: (1) editor, client; (2) list and table, client; (3) A10 level-hint seed and migration, server.

#### Batch 3 — A10 seed + migration `1795100000003` — PASS (attempt 1, after evidence)
- Implementer (`akili-implementer`, sonnet): `kpi-list-attributes.seed.ts` hints 15/16/17 end with a period; seed unit spec + `test/kpi-list-attributes-seed.integration-spec.ts` updated; new append-only migration `1795100000003-addPeriodToKpiLevelHints.ts` (UPDATE…JOIN by `list_key` + `attr_key` + explicit `value_id`, matching the current text, so it never overwrites an Admin-edited hint). Unit 17/17, integration 4/4, eslint clean.
- Reviewer (`akili-reviewer`, opus): all 7 code checks conforming; **FAIL only for missing run evidence (K-006)** — the Leader's brief had not passed on the Implementer's run.
- Evidence observed by the Leader on the local scratch DB `127.0.0.1:3307/ari_scratch_test` (never `ARI_MYSQL_*`), values read through mysql2:
  - before: 3 hints with the period, last migration `AddPeriodToKpiLevelHints1795100000003`;
  - `npm run migration:test:revert` → "reverted successfully"; hints without the period;
  - `npm run migration:test:execute` → "executed successfully"; hints with the period;
  - second `migration:test:execute` → "No migrations are pending".
- Advisory accepted: on a DB where 0002 ran after this change, 0003 up is a no-op and its down removes the periods (harmless).
- Owner applies on Dev: `npm run migration:dev:execute` from `server/researchindicators` (or the Jenkins Dev deploy on merge).

#### Batch 1 — editor — implemented, in review
- Implementer report: new `kpi-segmented` control (A1); amber on the control only (A2); staff-picker opt-in inputs for the KPI labels/hints/icon (A3), Framework defaults proven unchanged in the staff-picker spec; unit picker chips inside the box, type colours, count on the label row (A4); 2px navy card (A5); grey target panel (A6); `&ngsp;` after `*` (A7); placeholders (A8); `kpi-select-panel` overlay width (A9); SMT hint period (A10 client); Browse tree checkboxes/badges/counts (A11); Joint hint switch (N1). Jest ods-admin + sidebar + routes 35 suites / 712 tests green; eslint clean; `ng build` OK, no new budget warnings. Not seen in a browser yet.
- Reviewer attempt 1: **FAIL**.
  - Blocking issues:
    - the no-indicator SMT hint branch has no final period (`kpi-editor.component.ts:317`);
    - 3 texts drift from the mock: "Organization target", the "…" in the unit placeholder, "Select an objective…".
  - Advisories the Leader accepted into the rework:
    - dark-mode segmented labels are invisible (white-1 = grey-900 = #e5e5e5 in dark);
    - an empty staff-picker loses its focus indication;
    - KZ-015 transition tests (A2, A1 target mode, A11 aria-selected);
    - the duplicated region label;
    - cosmetic gaps (14px/600, pill chips, Baseline/Target placeholders, history icon, amber SMT hint, Direction spanning 2 columns);
    - the unscoped `.staff-picker__box` wrapper.
  - Rework sent to the same Implementer (attempt 2).
- jsdom-unverifiable claims, to be checked in the owner's visual pass before commit (KZ-017):
  - A1 look (44px, joined, navy);
  - A2 amber colour;
  - A4 chips inside the box and type colours;
  - A5 2px border;
  - A9 overlay width (on code reading: bounded between the field width and 40rem, anchored at the field);
  - A11 visual state;
  - dark mode.

#### Batch 2 — list and table — implemented, in review
- Implementer report:
  - A12: list-card Add KPI removed; header Add KPI and Export disabled in the editor; Export disabled at 0 KPIs.
  - A13: magnifier via a scoped `::ng-deep` in kpi-filters.
  - A14: single-row deadline.
  - E1: level tones (Tactical vs Operational by label: no metadata distinguishes them).
  - E2: area dot (root order mod 4 → `--ac-framework-accent-*`).
  - E3: "Obj. <n>" from the code's trailing digits; sorting by code (natural).
  - E4: "Yes"/"—".
  - E5: "%" from `metadata.value_type === 'percent'`.
  - N2: 3 chips + "+N" / "None".
  - N3: amber Joint badge.
  - N4: 2-line clamp.
- Export values unchanged ("No", plain number), pinned by tests.
- Verification: ods-admin jest 33 suites / 636 tests green; eslint clean; `ng build` OK.
- Flagged: `--ac-primary-blue-600` text is near-invisible in dark mode.
- Reviewer attempt 1: **FAIL**, one blocking issue. In dark mode the SMT "Yes" text and the Tactical badge use `--ac-primary-blue-600`, which is #0e1620 in dark. That gives about 1.06:1 for "Yes" on the table surface, so a "Yes" row reads blank, and about 1.6:1 for the Tactical badge text. Fix: switch to `--ac-pfm-accent-navy` and the `--ac-pfm-info-bg/fg` pair.
  - Advisories accepted:
    - A-1: test the "other label → tactical" fallback.
    - A-3: the list-card copy still points at the removed button.
    - A-4: add an sr-only "No" for the SMT "—".
    - A-5: strengthen the Add KPI removal test, the accent wrap/order test and the Objective sort test.
    - A-2 inside kpi-setup only: `--ac-warning-fg` and `--ac-green-600` text on dark surfaces.
  - Deferred as a follow-up (shared, outside scope): the dark-mode contrast of `ods-code-pill` and other ods-admin elements.
  - The batch 2 rework is queued until the batch 1 rework finishes, because two tasks may not edit one package at the same time.
- Batch 2 Reviewer attempt 2: **PASS**.
  - Every new colour pair passes AA in light.
  - The dark ratios were computed against an assumed `#191919` surface. See the finding below: that surface does not exist.
- Batch 1 Reviewer attempt 2: **FAIL**.
  - Blocking issue (a): the dark amber SMT hint is `#e69f00` on the dark card `#e5e5e5`, which gives 1.79:1. The rule was introduced by the attempt 2 rework.
  - Blocking issue (b): the light-mode focus ring on a pressed segmented button is navy on navy, which gives 1.30:1 (WCAG 2.4.7).
- **Leader finding (2026-12-02, measured in Chrome): STAR has no reachable dark mode.**
  - `DarkModeService.loadThemePreference()` / `toggleDarkMode()` are never called from the app (grep: only the service file). The PrimeNG `darkModeSelector` is `.dark-mode`, and nothing applies it.
  - When `data-theme="dark"` is forced by hand, the page breaks everywhere: the body stays `#f5f5f5`, the cards turn `#e5e5e5` with `#c2c2c2` headings, and the h1 keeps the light `#112f5c`.
  - Consequence 1: the first batch 2 FAIL (dark navy text) was judged against an unreachable state.
  - Consequence 2: the `:host-context([data-theme='dark'])` overrides added in both batches are dead code. They would also be wrong on the only surface dark mode produces today.
  - Rework attempt 3 removes both overrides and fixes the focus ring. The `pfm-*` token swaps stay, because they are equivalent in light.
  - Doc drift to reconcile: the root CLAUDE.md §4.2 says "Light + dark via PrimeNG Aura". Dark mode is not wired in the app.
- Batch 1 rework attempt 3 removed the dead `:host-context([data-theme='dark'])` blocks from the editor and the table, and added a white inset focus ring on pressed segmented buttons (light mode, about 11:1).
- Batch 1 Reviewer attempt 3: **PASS**.

#### Leader re-measure after all three batches (2026-12-02, no worker active)
- Client `npm test -- --silent`: Test Suites 2 failed / 424 passed; Tests **9915 passed, 0 failed**.
  - The 2 failed suites (`xlsx-export.util.spec.ts`, `validate-cache.service.spec.ts`) were "Test suite failed to run" with zero failed tests. Re-run in isolation: 2 suites / 51 tests passed. This is the known runner flake, and neither file is touched by this spec.
- Client `npx ng build`: bundle complete, `kpi-setup-component` chunk 190 kB. No budget warning for any kpi-setup, staff-picker or unit-browse file.
  - The budget warnings listed (alliance-sidebar, framework, my-projects …) are pre-existing; neither scss is modified on this branch.
  - The "Error occurs in the template of component AssignPiDelegate / PoolFundingAlignment / CreateOicrForm" lines are build diagnostics from other modules, not this spec.
- Server `kpi-list-attributes.seed.spec.ts`: 17/17 passed.
- **Next:** the owner's visual pass in light mode. Checks: A1, A2, A4, A5, A9, A11, the deadline row, the table badges and dot, the 2-line clamp, the magnifier, the pressed focus ring, and the footer banner margin. Then commit T-14…T-17, flip `[x]`, and the owner applies migration `1795100000003` on Dev.
- **Owner approval (2026-12-02):** the owner looked at the reworked screens, judged them good, and asked for the commit. They will move it to test themselves and will keep reviewing details there. T-14…T-17 are committed and marked `done`. Remaining: T-12 (waits on the owner's xlsx) and T-18. The owner applies migration `1795100000003` on Dev.

### T-12 — Seed the 2026 KPIs: source and owner decisions (2026-12-03, before implementation)

**Source (P-23 settled):**
- File: `/Users/pelitos/Downloads/2026_Strategic-Objectives-Tracking-Tool(Institutional Objectives 2026).csv`
- It is the owner's CSV export of the sheet *Institutional Objectives 2026*. The owner provided it as the approved source instead of the .xlsx.
- Dated 2026-12-03 15:18. sha256 `3b956b1a96aec5c93e6b815496d40956f0db709f91ab3611b8d64d9996b3dd8d`.
- Size: 165 physical lines, which parse to 2 header rows and 134 data rows of 42 cells each.

**Local DB (P-24 settled):** read-only scout against `ari_scratch_test`.
- `SeedStrategyFramework1795000000003` is applied, and so is every `179510000000x` migration up to `…0004`.
- Lists 1–4 and values 1–17 are present. There are 117 org units.
- Portfolio 2 has 48 framework elements and 28 IOBs for 2026 (IOB-1…IOB-28).
- The KPI tables are empty.
- The scout scripts were throw-away and are kept in the session scratchpad. Each mapping line below names how it was established (KZ-008).

**Scout findings:**
- **Ids:** 134 Ids, KPI-001…KPI-134, with no duplicates. **62 rows hold only the Id** and the carried-down area, dimension and indicator, with no statement. 72 rows have data.
- **Indicators:** 31 codes, of which 28 resolve. Sheet `4.1.2` and `4.1.3` do not exist in the framework, and sheet `4.4.1` resolves by code to a *different* indicator. By name they are framework `4.4.1`, `4.4.2` and `4.5.1`.
- **KPI-017/018:** no target in the CSV. Regions (all), Africa, Americas and Asia are marked; Europe is not.
- **Values that fit no control-list entry:** frequency `Bi-annual` (008–010) and `Once` (036, 037, 039, 051, 055, 085, 086); `NA` across KPI-068.
- **Text targets:**
  - 010 "na"
  - 044 "YES"
  - 053 a list by country
  - 068 "NA"
  - 073 a list by region
  - 098, 099, 107, 128, 131 "Build the baseline…"
- **Baseline too long:** KPI-015's baseline is 187 characters; the column holds 100.
- **No objective:** KPI-035, 036 and 037. Their indicator 1.3.2 has no framework link.
- **Department columns:** `PISA` and `Regions (all)` match no org unit by acronym. The other columns map as ADG Research→2, OPD→17, BOF→64, Ethics→51, Legal→50, POD→53, SPEC→75, DT→82, Africa→89, Americas→103, Asia→96, Europe→112. This was checked against the `org-structure.seed.ts` ids and the local DB.
- **src §12 is out of date:**
  - OPD's KPIs are 002, 005, 006 and 019 (not 017, 130, 131).
  - KPI-135 does not exist.
  - KPI-029 is a blank row.
  - IOB-3 and IOB-28 exist but no KPI uses them.

**Owner decisions (David, 2026-12-03, AskUserQuestion):**
1. **Blank rows:** the 62 Id-only rows are **skipped**. The 72 KPIs with data keep their official Ids. The next-code sequence continues after the highest seeded Id (KPI-131), so the next code issued is **KPI-132**. KPI-132…134 were Id-only rows and are reused. Skipped Ids below 131 are never reused. This is the option text the owner chose: "New KPIs continue from KPI-132". The wording was corrected 2026-12-03 after the T-12 review.
2. **Indicators:** the **framework wins**. Sheet 4.1.2 becomes 4.4.1, 4.1.3 becomes 4.4.2, and 4.4.1 becomes 4.5.1, resolved by name. This affects KPI-111…118 and 131…134 (only the seeded ones). Each remap is recorded in the generator output.
3. **KPI-017/018:** seeded with their marked contributing units and **no target**. ODS sets the targets in STAR. **This amends R-KPI-022 Details and AC.1**: the 4/3/3/2 and 10/6/5/4 unit targets are not seeded, because they are not in the source.
4. **Bad values:** the field is left **empty** and the original text is **appended to the KPI's comments**. `Bi-annual` maps to Semi-annual (value 13). **(Amended below: Bi-annual → empty + comment.)** `Once`, `NA`, the text targets and the over-long baseline go to comments.
5. **Org units:** PISA maps to unit #12 ("Policy, Inclusion and Socio-Economic Analyses for Impact and Learning"). Regions (all) maps to #88 "Regional".
6. **Defaults accepted:**
   - KPI-035, 036 and 037 are seeded with no objective (`objective_id` is nullable).
   - Empty unit, direction, frequency and level stay NULL (KPI-047, 055, 087, 088).
   - KPI-007 and 055 have no contributing unit.
   - KPI-035 keeps "Percentage" as in the sheet; ODS fixes it in STAR.
   - Yes/No targets `YES` and `1` become 1. Thousands separators are parsed. Whitespace is trimmed.
   - Incomplete KPIs show as incomplete (R-KPI-006).
7. **Migration name:** `1795100000005-seedKpisAsOf20261203.ts`, as the owner asked ("kpi + current date"). `…0003` is taken by `addPeriodToKpiLevelHints`. **This amends tasks.md T-12 and design.md §11**, which named `1795100000003-seedInstitutionalKpis`.

**Dev pre-check (owner, before the deploy):** the seed is idempotent by `uq_ikpi_portfolio_code`. If testers have already created KPIs on Dev with codes like `KPI-001`, those codes would be **silently skipped**. Before merging to `dev`, run on Dev (read-only):
- `SELECT COUNT(*) FROM institutional_kpis WHERE portfolio_id = 2;`
- the reporting-deadline row for 2026

**Amendments after the T-12 review (2026-12-03):**
- **Decision 4 amended (owner, AskUserQuestion):** `Bi-annual` on KPI-008, 009 and 010 is **no longer mapped to Semi-annual**. The frequency is left empty and `[Source sheet] Measurement Frequency: Bi-annual` is appended to comments, the same as `Once`.
  - Why: the data reviewer found that the sheet itself means *every two years*. KPI-009's comment reads "Survey will be bi-annual (every 2 years)", and KPI-010's reads "No survey in 2026". The list has no "every 2 years" value.
- **Default recorded:** KPI-037's blank joint-reporting cell is seeded `false`, the column default. KPI-044's baseline "YES" is seeded as 1, the same rule as Yes/No targets.
- **Attempt 1, review result:**
  - Reviewer A (data mapping, opus): **PASS**. About 30 of 72 KPIs were checked field by field, with no mismatch.
  - Reviewer B (seed mechanics, opus): **FAIL**.
    - Issue 1: `down` deletes by code, not by origin. A pre-existing hand-made KPI with a seeded code would be deleted with its history. This violates design §11.
    - Issue 2: decision 1 wording. This was the Leader's record and is fixed above.
    - Issue 3: post-build dist check. The Leader's re-run closes it: `dist/db/seeds/seed-data/institutional-kpis.data.js` is 70,990 bytes after `npm run build`.
  - Attempt 2 goes to the same implementer with effort bumped.

#### T-12 — Seed the 2026 KPIs — **PASS on attempt 2** (2026-12-03), uncommitted pending the owner's look

- **Implementer:** Claude `akili-implementer` (sonnet). The same worker did both attempts and the continuation.
- **Spawns:**
  - implementer: attempt 1, 43 calls, 208,044 tokens; continuation, 51 calls; attempt 2, 8 calls; ended complete
  - scout (general-purpose): 35 calls, 159,322 tokens
  - reviewers (opus): A data mapping, B seed mechanics, C attempt-2 re-review
- **Continuation (owed items from the task):**
  - Committed integration spec `test/institutional-kpis-seed.integration-spec.ts`.
  - The forward pointer "T-12 asserts K11 returns the seeded 2026 year" (R-KPI-021 AC.1): `readYear(2,2026)` returns 72 details, and `readYear(2,2027)` returns `[]`. This reaches the service layer, not HTTP.
  - Reds observed:
    - Validating inside the loop: `kpis 72→73`.
    - Wrong year: `Expected length 72 Received 0`.
- **Attempt 1:**
  - Reviewer A: **PASS**.
  - Reviewer B: **FAIL** on issue 1, `down` deleting by code rather than by origin (recorded above).
- **Attempt 2:**
  - `down` now selects the KPI ids that carry a `seed` change-log row, then deletes years, KPIs and logs by those ids. The deadline is deleted only while it still holds the seeded text. An empty id list sends no KPI delete.
  - Data file regenerated with gen.js for the Bi-annual decision. The header now states that KPI-132 is the next code.
  - R-KPI-022 amended to name the CSV source and the 62 skipped rows.
  - Red with the old by-code delete restored: `Tests: 2 failed, 9 passed, 11 total`, including "deletes no KPI, year or log when no KPI carries a seed log row… `- Expected - 0 + Received + 3`".
- **Evidence re-run (Leader inline): VERIFIED**
  - Full `npm test -- --silent`: 6854 / 6855 tests. The one failure was `strategy-framework.controller.spec.ts` "A1 roles [1] true" (`Expected 200 Received 404`). T-12 did not touch that module, and `git diff --stat HEAD -- src/domain/entities/strategy-framework` is empty. Re-run alone 3×: 103/103 each time. It is classed as a flake.
  - `npm run test:integration -- institutional-kpis`: 6 suites / 69 tests
  - eslint on the 6 files: exit 0
  - `npm run build`: exit 0, and `dist/db/seeds/seed-data/institutional-kpis.data.js` is 71,143 bytes
- **Re-review C: PASS.**
  - The delete order is safe: the change log has no foreign key to the KPI table.
  - An empty id list sends no `IN ()`.
  - The `seed` literal is quoted, and every `?` is bound.
  - The Bi-annual rows and the header are correct. R-KPI-022 is amended.
- **ADVISORY (recorded):**
  1. The integration survives-case was argued to discriminate against the old delete, but its red was **not observed**. The unit test is the observed red.
  2. Decision 4's inline wording was fixed by the Leader.
  3. `removeInstitutionalKpisSeed([])` would send `IN ()`. There is no caller with an empty list.
  4. `down` also deletes a seeded KPI that testers edited later (origin = seed). This was accepted.
  5. Reviewer B's attempt-1 advisories:
     - a carried-forward seeded KPI makes `down` fail on a raw foreign-key error (safe, but the message is opaque);
     - the seed should log skipped codes by name.
  6. Reviewer A's advisories, the ones not acted on:
     - KPI-037 joint reporting defaults to false (recorded);
     - KPI-044 baseline YES becomes 1 (recorded).
- **Scratch DB:**
  - The migration is left applied: 72 KPIs / 72 years / 94 units / 72 logs / 1 deadline.
  - KPI-008/009/010 frequency is null, with the comment suffix.
  - The cross-check covers all 72 rows: 0 mismatches.
- **Still owed before Dev:** the owner's read-only Dev pre-check.
- **Gate:** the owner looks at it locally, then the Leader commits. T-12 stays `[~]` until the commit.

#### Rework after T-16 — unit-target sum and table layout (2026-12-07), uncommitted pending the owner's look
- **Trigger:** a QA finding: with unit targets 4 and −3, the −3 shows "Must be at least 0", yet the sum and the 2026 target showed 1. The QA asked whether the mock did this. It does not: the mock (`project/Report KPIs.dc.html`, `sumOf` = `parseFloat(...) || 0`) has no per-unit validation and would also show 1. The gap is ours. The owner added a second finding: unit inputs sat at different heights when a label wrapped.
- **Owner decisions:**
  1. Any invalid unit target means no sum: the sum shows "—" and the 2026 target stays empty until the value is corrected.
  2. Adopt the mock's table layout: Unit | target, with a footer "Organization target (sum)".
- **Implementer** (Claude Sonnet wrapper), attempt 1. Changed `kpi-editor.component.ts/.spec.ts` and `kpi-target-section.component.html/.scss`; +158/−54 LOC.
  - Observed red: `Expected: "—"  Received: "1"`.
  - Then green: kpi-setup 12 suites / 520 tests; full client 10185/10185, with one zero-failure runner flake that passed when re-run alone. Lint, touched-file tsc and `ng build` were clean.
- **Leader non-author re-run:** kpi-setup jest 520/520; eslint on the touched folders exit 0.
- **Leader browser check** at localhost:4200, editor with Count and OPD + DT:
  - 4 and −3 gives "Must be at least 0", sum "—" and an empty 2026 target;
  - 4 and 3 gives sum 7;
  - the inputs line up in one column.
  - Not covered: dark theme and narrow widths.
- **Reviewer** (opus): **PASS**. Advisories:
  1. Doc drift. Fixed: R-KPI requirements Details now record both decisions.
  2. The confirm text still reads "Keep the current sum" when there is no sum. Open; offered to the owner.
  3. Dark-theme contrast of the table background has not been measured. STAR has no reachable dark mode.
  4. Layout is proven only visually.
- **Owner correction (2026-12-07):** the table layout was a misread. The owner wants the original cards kept, with only the inputs aligned at the same height when a label wraps. I re-briefed the Implementer (attempt 2, effort high): revert to the cards and align the inputs with CSS subgrid rows. Fix 1 (no sum) stays as it is.
- **Attempt 2:** the Implementer restored the cards from HEAD and added subgrid rows (label `align-self:end`, input, messages); Fix 1 is unchanged. Results: kpi-setup 520/520, full client 10190/10190, lint, touched-file tsc and `ng build` clean. Leader re-run: kpi-setup jest and eslint green. Leader browser check: the wrapped OPD label and the one-line DT label have their inputs on the same line, the sum line sits under the cards, and 4 / −3 gives "Must be at least 0" with sum "—". Waiting for the owner's look before the commit.
- **Attempt 3** (owner): unit labels now start on the same top line (`.kpi-target__label` set to `align-self: start`); the subgrid still keeps the inputs on one line. Implementer: kpi-setup 520/520, eslint and `ng build` clean. Leader browser check: the OPD (two-line) and DT labels share a top line, the inputs share a line, and 4 / −3 still gives sum "—".
- **Attempt 4** (owner request): a unit target below the unit's `min` is clamped to `min` on blur or Enter, never on keystroke. The change is limited to the per-unit inputs; boolean units, read-only mode and units without a `min` are untouched. Implementer: observed red `Expected: "0"  Received: "-3"`; 5 new tests; kpi-setup 525/525; full client green apart from one zero-failure runner flake, which passed when re-run alone; lint, touched-file tsc and `ng build` clean. Leader re-run: kpi-setup jest green. Leader browser check: 4 and −3 while typing shows "Must be at least 0" with sum "—"; after Tab, DT shows 0, the error clears and the sum and 2026 target read 4.

#### Rework R-KPI-014 — readable History (2026-12-07), uncommitted pending the owner's look
- **Trigger (QA):** "The history displays information with internal IDs and it is not easily understood." The "Created KPI-001" entry showed raw ids for units, objective, unit of measure, level, direction, frequency and indicator; repeated the KPI Id; and listed fields in random order. This is a gap against R-KPI-014 ("readable before/after lists").
- **Leader decision:** the server resolves names in `KpiReadService.getHistory`, as an additive `display` map per entry. `changes` and the stored log stay untouched, so old rows render too. One query per reference type; a missing reference reads `#<id> (removed)`. The client prefers `display`, keeps editor field order, hides `rowVersion` and a `code` that repeats the badge, and never drops unknown keys.
- **Implementer** (Claude Sonnet wrapper), attempt 1. Server: `kpi-read.service.ts/.spec.ts`, `kpi-read.types.ts`, `dto/kpi-swagger.dto.ts`, `test/institutional-kpis-read.integration-spec.ts`. Client: `kpi-history.util.ts`, `kpi-history.util.spec.ts` (new), the history dialog spec, the shared interface. +487/−11, plus the new spec.
  - Reds observed: server, e.g. expected `"1.1.1 · Ind A"`, got `{}`; client, `Expected "Count" Received "1"`, hidden fields shown, wrong order.
  - Green: server full 6860, integration 6 suites / 70 tests, eslint, build; client full 10201, lint, tsc, `ng build`.
  - The new integration test was never observed red (advisory).
  - The implementer started Docker and the scratch MySQL container, then stopped it.
- **Leader non-author re-run:** server institutional-kpis jest 625/625, eslint 0; client kpi-setup jest 531/531.
- **Leader browser check** (owner's local app; the year History dialog): the QA's own "Created KPI-001" entry now reads "Indicator: 1.1.1 · Process efficiency", "Objective: IOB-1 · …", "Unit of measure: Percentage (%)", "Frequency: Annual", "Direction: Increase", "KPI level: Tactical" and "Contributing units: ADG Research · …, OPD · Office for Program Delivery (OPD)", in editor order, with no repeated KPI Id.
- **Reviewer** (opus): **PASS**. Advisories:
  1. The integration test was never observed red.
  2. Duplicate label SQL in `loadValueLabels`.
  3. A carnet missing from staff reads "(removed)", a wording question.
- **Asked the owner:**
  1. Shorten the long objective text?
  2. Seeded entries show "Unknown user"; label them "System (initial load)"?

#### Rework R-KPI-016 — the blocked carry forward reads as a rule, not an error (2026-12-07)
- **Trigger (QA):** "the carry forward to 2027 is not working".
- **Leader diagnosis** (read-only Dev queries, plus a reproduction in the owner's local app against Dev): this is not a defect. Dev has 72 KPIs and 28 Institutional Objectives in 2026, and none in 2027. The server returns 409 "Add the 2027 Institutional Objectives first (ODS Admin › Institutional Objectives)." before any write, by design (Manuel, 2026-12-01). Re-checked after the click: still 0 KPI years in 2027. The UX was the problem: a red "Carry forward blocked" toast reads as a failure.
- **Owner decision:** a rule is not an error. Show the 409 as an amber warning, "Carry forward not available yet", with the rule text; real failures stay red.
- **Implementer**, attempt 1. Files: `kpi-setup.component.ts`, `kpi-setup-list.component.spec.ts`, `shared/interfaces/toast-message.interface.ts`.
  - `'warn'` is added to the severity union. PrimeNG 19 styles only `warn`; the existing `'warning'` callers likely render unstyled today and were not touched.
  - An optional `life` is added; this toast stays 8 s.
  - Observed red: 4 failed, Expected `warn` / "Carry forward not available yet", Received `error` / "Carry forward blocked".
  - Green: full client 10202; lint, touched-file tsc and `ng build` clean.
- **Leader re-run:** kpi-setup jest green.
- **Leader browser check:** the click shows the amber toast "Carry forward not available yet" with the rule text; nothing was written on Dev.
- Review: the change is a small, single-purpose UI change, verified by the non-author re-run and the browser check; no Reviewer was spawned. Waiting for the owner's look.

#### Amendment R-KPI-007 — the objective picker shows only the indicator's linked objectives (2026-12-07)
- **Trigger:** the product owner (Manuel, relayed by the owner): the objectives list must be filtered to the objectives related to the indicator. Before, the picker showed linked objectives first and then all the others.
- **Leader decisions:**
  - With no indicator, the picker is disabled ("Select an indicator first").
  - With no links: "No objectives linked to <code>".
  - A single link is still preselected.
  - A stored objective that is not linked stays visible as "(not linked to <code>)". Real cases: seeded KPI-111 → IOB-25 and KPI-131 → IOB-24.
  - A user-driven indicator change clears a choice the new indicator does not link.
  - Server unchanged.
- **Implementer**, attempt 1. Files: `kpi-editor.util.ts`, `kpi-editor.util.spec.ts` (new), `kpi-editor.component.ts/.html/.spec.ts`; +125/−26 plus the new spec.
  - Observed red: 13 failed (e.g. a transition test Received 501 where it expected the choice cleared).
  - Green: full client 10218; lint, touched-file tsc and `ng build` clean.
- **Leader re-run:** kpi-setup jest green.
- **Leader browser check:**
  - KPI-111 (indicator 4.4.1) lists only IOB-28, plus its stored IOB-25 marked "(not linked to 4.4.1)".
  - A new KPI shows the picker disabled with "Select an indicator first".
- requirements.md R-KPI-007 Details amended. A small, single-purpose UI change: no Reviewer spawned. Waiting for the owner's look.

### T-18 — Baseline docs, Dev checks and the owner's visual pass — in progress (2026-12-09)

- **Trigger:** the owner reported on 2026-12-09 that QA and the product side gave the green light to archive all the KPI work. The owner asked that everything still owed be validated before the archive, so T-18 is being closed in full first.
- **Owner/QA human pass:** QA approved on 2026-12-09, relayed by the owner. The QA sign-off quote and what was shown on screen are still to be recorded here (Disqualifier: a "looks good" covers only what was on screen).

#### Docs half — PASS (attempt 1)

- **Implementer:** `akili-implementer` (sonnet), effort medium, docs only, no commands run.
- **Files:**
  - `docs/ux-ui/design.md` (+9): two 2026-12-09 decisions-log entries, KPI setup page and Control Lists metadata form.
  - `docs/trd/trd.md` (+20): §4.1 Institutional KPIs module plus Control Lists metadata block; §4.2 ODS Admin client row.
- **Deliberately left out:**
  - the KPI reporting year (separate spec `changes/kpi-reporting-year`)
  - migration `1795100000004`
- **Evidence re-run (Leader inline): VERIFIED.**
  - `git diff --stat` shows the 2 docs files only.
  - The KPI controller has no `@Version` decorator (the single grep hit is a comment at line 66).
  - `main.routes.ts:290` reads `path: 'institutional-kpis'`.
- **Reviewer:** `akili-reviewer` (opus), **PASS**. Every claim was checked against code; the format matches the neighbouring entries; no `/v1`; no reporting-year content.
- **ADVISORY (recorded, not applied):**
  1. The TRD concurrency row omits that `PUT deadline` also locks the `portfolios` row.
  2. The design.md entry cites R-KPI-014 in a bullet but not in its heading.
  3. The by-key read answers 404 for an unknown portfolio; the write side answers 400. The doc is correct; the difference is only noted.
- **spawns:**
  - implementer: 19 calls, 121,997 tokens, ended complete
  - reviewer: not reported by host, ended complete

#### Full suites (Leader, 2026-12-09, no worker active)

| Suite | Result |
| --- | --- |
| Server `npm test` | 542 suites / 6860 tests passed |
| Client `npm test` | 430 suites / 10218 tests passed |
| Server `npm run test:integration` | 520 failed — **environmental**: the local scratch DB `127.0.0.1:3307` was down (`CannotExecuteNotConnectedError`; `nc -z 127.0.0.1 3307` failed before the run) |
| Server `npm run test:e2e` | 27 failed — same cause (`ECONNREFUSED 127.0.0.1:3307`) |

The integration and e2e suites are inconclusive, not red. They will be re-run once the scratch DB is up.

#### Rendered and timing checks (Leader, Chrome, 2026-12-09, no worker active)

**Environment.** The owner's local client `http://localhost:4200/administration/ods-admin/kpi-setup` was served by the owner's local server `localhost:3001`. The owner reported it running against Dev and had the SSO session open; the Leader entered no credentials. The data was live: Portfolio 2, 2026, 72 seeded KPIs, and an edit by Manuel dated 2026-12-09 was visible in History.

**K1 timing (NFR-KPI-001).**
- Method: `GET /api/institutional-kpis?portfolioId=2&year=2026`, triggered 3 times by switching Year 2027 → 2026. Durations come from Resource Timing.
- 2026 (72 KPIs): **466 / 434 / 382 ms**. The spread is 22 %, under 30 %, so the result is conclusive. Each run includes the network, so the server read alone was at most these figures.
- Against the target (≤ 500 ms server read, ≤ 2 s page): **pass**.
- For reference, the empty year 2027 took 150 / 243 / 202 ms.
- **Not covered:** a 300-row year (only 72 exist), and a p95 (3 runs give no p95).

**Width 1 — 1728 px** (the window is maximized and the extension could not resize it):
- header, reporting-year strip, deadline row, 3 cards, filters and table fit with no page overflow (`scrollWidth = innerWidth`).

**Width 2 — 1024 px** (the same page loaded in a 1024 px same-origin iframe):
- the header actions wrap under the title and the 3 cards stack vertically.
- the table (960 px) scrolls horizontally inside its own `p-datatable-table-container` (`overflow-x: auto`, container 866 px); the page itself does not overflow.
- Target values wrap ("90 / %") and the "n missing" text in the Data column sits partly off the scrolled edge.
- The global top bar's avatar overflows at this width; that is shared layout, not this spec.
- **Gap noted:** no mock exists at 1024 px, so this is an observation, not a defect.

**Keyboard pass (NFR-KPI-004):**

| Area | Result |
| --- | --- |
| List | Tab order: Search → Portfolio → Year → 7 filter selects → 7 sortable headers → rows. Rows show a 2 px outline; headers a 1 px outline. **Not checked:** the selects' visible focus ring (they focus the inner span, and its computed outline is `none`). |
| History dialog | Enter on the focused History button opens it. `role=dialog`, `aria-modal=true`, label "History · 2026". Focus lands on Close and stays inside after 15 Tabs. Esc closes and returns focus to History. |
| Editor | Enter on the focused KPI-001 row opens the editor. Every input and combobox has a label. The 10 segmented buttons expose `aria-pressed`, in 4 labelled groups: "Direction", "KPI level", "To present to SMT", "Joint reporting between units". |
| Browse dialog | Opens with Enter, label "Alliance structure". Focus is trapped (20 Tabs). Esc closes and returns focus to Browse. |
| Data column | Carries text ("n missing"), so colour is not the only cue. |

The editor was left with Cancel and nothing was saved. The tab was closed.

#### Integration and e2e re-run (Leader, 2026-12-09, scratch DB container `research_indicators_server_test_mysql` started; no worker active)

| Suite | Result |
| --- | --- |
| `npm run test:integration` | 31 suites passed, 10 failed: 415 tests passed, 105 failed |
| `npm run test:e2e` | 5 suites passed, 4 failed: 47 tests passed, 32 failed |

**This spec's suites all pass:**
- KPI integration suites:
  - `institutional-kpis-write`
  - `institutional-kpis-read`
  - `institutional-kpis-read-timing`
  - `institutional-kpis-delete-carry-forward`
  - `institutional-kpis-usage`
  - `institutional-kpis-seed`
  - `kpi-list-attributes-seed`
- the 9 `control-lists-*` suites
- the 9 `strategy-framework-*` suites (child 3, consumer)
- e2e `institutional-kpis.app-boot`

**The failing suites belong to other modules:**
- integration: bilateral-primary-contributing-sp, org-structure-lifecycle/save, pi-delegates-auth-sql, pool-funding-contributor-year, pooled-funding-monitor, reporting-year-sql, result-prms-sync-claim-concurrency/log-outcome, tip-versioning
- e2e: pooled-funding-monitor (×2), prms-sync, results-ai-formalize-bulk

**Their causes are environmental:**
- `PID_MYSQL_PASSWORD is not set` (the suite refuses to run without it)
- scratch-schema drift: `Unknown column 'result_id'`
- connection-less fixtures: `Cannot read properties of undefined (reading 'query')`

The branch changes nothing under `server/researchindicators/test` relative to the merge base with `origin/dev` (`git diff --name-only` is empty).

**What this cannot reach (KZ-017):** whether those foreign suites pass in a fully provisioned environment. Their state is pre-existing and not owned by this spec.

#### Human pass (owner/QA)

- The owner relayed on 2026-12-09: *"nos dieron luz verde para comenzar el proceso de archivar el spec de kpi"* and *"hasta ahora todo lo de kpi esta en luz verde para archivar"*.
- No direct QA quote or screenshot was provided. The approval is recorded as relayed by the owner.
- Coverage of this relay (Disqualifier): it is an approval of the KPI work QA tested on Dev; it does not say which screens were shown. The Leader's own rendered and keyboard checks above cover the list, the editor, History and Browse.

#### T-18 — closing: **PASS**

- **Docs half:** Reviewer PASS (above).
- **Measurements, keyboard pass and suites:** recorded above, with what each one cannot reach.
- **Open gaps:**
  1. NFR-KPI-001 is not measured at 300 rows and has no p95.
  2. Not checked: the filter selects' visible focus ring.
  3. Layout at 1024 px: Target values wrap and the Data column needs horizontal scroll (no mock exists at that width).
  4. Foreign integration and e2e suites fail on environment (listed above).
  5. Docs ADVISORY 1–3.
- **Budget:** no code in T-18; docs +29 lines; review rounds +1.
