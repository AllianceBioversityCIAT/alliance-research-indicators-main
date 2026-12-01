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
