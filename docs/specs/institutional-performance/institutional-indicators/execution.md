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
