# Execution Log — PI Delegates / PI digest schedule and delivery

## Document Control

- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-schedule/` (AC-1828, family row 3)
- **Branch:** `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications`
- **Started:** 2026-12-04
- **Approval Mode:** `gated` in the spec; the owner's standing rule runs `/akili-execute` back to back and stops only on FATAL_FAIL, HALT, Pivot or the budget tripwire. Routine gates are logged `auto-approved (owner standing rule)`.
- **Routing (owner standing rule):** Implementer = Grok via Orca `/orchestration` (Cursor CLI, `grok-4.7-high`), one fresh worker per task, kept alive until Reviewer PASS. Reviewer = Claude `akili-reviewer` wrapper (fresh context, different weights). author ≠ auditor on both axes.
- **Budget (design §13 / tasks.md):** 6 tasks · ≈ 2,800 LOC · ≈ 10 review rounds.
- **Environment pre-check (2026-12-04):** scratch MySQL container `research_indicators_server_test_mysql` up, `127.0.0.1:3307` reachable.

## Task Execution History

### T-01 — Schema, seed and config reads — PASS (2026-12-04)

- **Runtime event, attempt 1 (2026-12-04):** the Grok worker (Orca dispatch `ctx_7e9baaa6685a`, Cursor `grok-4.7-high`) never started the task. Its terminal showed *"You're out of usage. Switch to Auto, or ask your admin to increase your limit to continue."* No edits reached the tree (`git status` showed only the spec files). This was a provider-limit death. A retry on the same rung cannot recover from an exhausted quota, so the Leader moved the run to the Claude `akili-implementer` wrapper (Sonnet, T2), the same fallback used on 2026-12-03. The attempt counter is unchanged.
- **Reviewer routing after the switch:** the `akili-reviewer` wrapper runs on Opus (T3), so author ≠ auditor still holds on the model axis.
- **Attempt 1 (after the runtime switch), implementer `akili-implementer` (Sonnet), effort high, skills `nestjs-expert` + `tdd`:**
  - **Files changed** (under `server/researchindicators/`):
    - `src/db/migrations/1796400219042-createPiDigestDelivery.ts` (new)
    - `src/db/migration-specs/1796400219042-createPiDigestDelivery.spec.ts` (new)
    - `src/domain/entities/pi-digest/delivery/entities/pi-digest-run.entity.ts` (new)
    - `src/domain/entities/pi-digest/delivery/entities/pi-digest-delivery-log.entity.ts` (new)
    - `src/domain/entities/pi-digest/delivery/enum/pi-digest-delivery.enum.ts` (new)
    - `src/domain/entities/app-config/enum/app-config-catergory.enum.ts`
    - `src/domain/shared/utils/env-app-config.util.ts` and its `.spec.ts`
  - **Implementer verification:** `npm test -- --silent` gave Test Suites 471/471 and Tests 5008/5008. `npm run build` exit 0. `npx eslint <changed paths>` exit 0.
  - **Evidence re-run (Leader, inline):** **VERIFIED.** The same commands gave identical results: 471/471, 5008/5008, build exit 0, eslint exit 0.
  - **Reviewer (`akili-reviewer`, Opus):** **PASS.** The diff matches design §3.1–§3.3 and §5.1 "Reading the rows" column by column. All six reads go through `tryGetConfig`, so none of them throws or logs. The scratch round trip satisfies K-006.
- **First steps:**
  - **Who ran them.** The implementer's sandbox could not reach Dev (`ETIMEDOUT`). The Leader probed with `nc -vz -G 5 192.168.20.210 3306` → `succeeded`, so the blocker belonged to the sandbox, not the environment. The Leader then ran the implementer's read-only script inline (SELECT/EXPLAIN only) on `192.168.20.210:3306 db=alliancereportingdb`.
  - **P-3:** `"timezone":{"iana":"Europe/Paris","displayName":"CET","abbreviationMode":"AUTO"}`. **Settled.**
  - **NFR-PDS-001 EXPLAIN** (scope `all`, connection charset `utf8mb4_0900_ai_ci`).
    - The first run used the default charset, and `findPrmsAccepted` failed with `Illegal mix of collations (utf8mb4_0900_ai_ci,IMPLICIT) and (utf8mb4_bin,NONE)`. Re-run with the app's charset (`orm.config.ts:60`), it is clean.
    - The `ALL` scans flagged:
      - `findPortfolio`: `<derived3>` 2 rows; `su` (sec_users) 2,680
      - `findDelegateHistory`: `h` 14; `<derived2>` 2; `su` 2,680
      - `findStatusEvents`: `<derived3>` 123; `rc_inner` 12,314
      - `findTipCompletions`: `<derived3>` 123; `rc_inner` 12,314
      - `findPrmsAccepted`: `<derived2>` 2; `<derived4>` 123; `rc_inner` 12,314
      - `findResultCounters`: `<derived3>` 123; `rc_inner` 12,314
      - `findPending`: `<derived4>` 123; `h` 192; `rc_inner` 12,314; `base` 20,789
    - Every other access is `eq_ref` or `ref`. This is consistent with child 1's measured ≈ 6 s full run. The pool measurement is T-06.
  - **P-13:** the grep returned 3 files (`1786044600000-insertCapdevBulkNotificationConfig.ts`, `env-app-config.util.ts`, `app-config-catergory.enum.ts`). The iterator grep `Object.values(AppConfig|keys(AppConfig` returned 0 hits. **Holds.**
- **Scratch round trip** (resolved `127.0.0.1:3307 db=ari_scratch_test`):
  1. **Execute.** `Migration CreatePiDigestDelivery1796400219042 has been executed successfully`. The seeds were logged as `INSERT INTO app_config (...) VALUES (?, ?, ?, ?, ?, ?); -- PARAMETERS: [...]`.
     - `SHOW CREATE TABLE pi_digest_runs` contains ``UNIQUE KEY `uq_pi_digest_runs_slot_env` (`slot_at`,`environment`)`` and ``KEY `idx_pi_digest_runs_env_started` (`environment`,`started_at`)``, with `COLLATE=utf8mb4_0900_ai_ci`. That is falsifier (a).
     - `pi_digest_delivery_log` has both `idx_` keys, ``CONSTRAINT `FK_pi_digest_delivery_log_run` FOREIGN KEY (`pi_digest_run_id`) REFERENCES `pi_digest_runs` (`pi_digest_run_id`)``, and `content_snapshot json DEFAULT NULL`.
  2. **Seeds:** ENABLED=`false`, FREQUENCY=`weekly`, SEND_DAY=`MONDAY`, SEND_TIME=`08:00`, TEST_TO_EMAIL=`` (empty).
  3. **Revert.** `Migration CreatePiDigestDelivery1796400219042 has been reverted successfully`: five `DELETE ... WHERE key = ?`, then both `DROP TABLE`. Afterwards, `SHOW TABLES LIKE 'pi_digest%'` returned 0 rows and the key query returned 0 rows.
  4. **Execute again:** succeeded. Scratch is left with the migration applied.
- **Reds:**
  - **(c), observed.** With `PI_DIGEST_ENABLED()` on `getConfig`, two cases failed: `✕ missing row: {value: null, found: false}, no throw, no error log` and `✕ inactive row (is_active = 0): found false even though a value is stored`, with `Rejected to value: [InternalServerErrorException: The configuration with the given parameters was not found]`. Reverted.
  - **(b), not reproducible as written. This is a falsifier-text deviation.**
    - Four unparameterised variants with a `:` inside a quoted description all executed successfully.
    - The Leader verified the cause in mysql2 `base/connection.js` `_resolveNamedPlaceholders`: it returns early when the values are an array, and `named-placeholders` does not tokenize a `:` inside quoted literals (`src/CLAUDE.md` §7 already says this).
    - **Substitute red:** one unparameterised insert was added, and the migration spec failed 3 tests (`every app_config insert is parameterised`, `creates the two tables ... then seeds five rows`, `seeds exactly the five design §3.3 keys`) with `{"params": undefined, ...}`. Restored. The Reviewer judged the substitute adequate.
- **Decisions made:**
  - **Runtime switch** from Grok to Sonnet (above).
  - **Leader ran the Dev first steps inline**, after a probe disproved the implementer's "unreachable" claim.
  - **Implementer assumptions, all accepted by the Reviewer:**
    1. The four email JSON columns are NOT NULL (§3.2 says `[]`).
    2. A `ManyToOne run` relation carries the FK.
    3. The seed description wording is the implementer's own.
  - **Execute-time spec edit:** `design.md` §14 P-17. The wording was corrected: the parameterised inserts stay, but a `:` inside a quoted literal does not trigger mysql2's named-placeholder conversion. No requirement changes meaning. Carry this as a named conformance check into the T-02 Reviewer brief.
- **Forward pointers:**
  - **To T-03 (Reviewer RISK advisory):** repositories must write `[]`, never `null`, into the four NOT NULL email columns. T-03's integration test inserts a FAILED row with all four set to `[]`.
  - **To T-03/T-06 (RELIABILITY advisory):** a `migration:generate` dry run against scratch is expected to give an empty diff. Entity `timestamp` vs DDL `timestamp(6)` may drift. Advisory only.
- **ADVISORY** (4R, final verdict; recorded, not gating):
  - **Reliability:** the entity metadata could drift from the hand-written DDL (audit column precision, the boolean/tinyint mapping).
  - **Risk:** nothing stops a later task from writing null into the NOT NULL email columns, and DD-7 would swallow the failed insert.
  - **Resilience:** the FK has no explicit `ON DELETE`, so it defaults to RESTRICT, which suits an append-only log.
  - **Readability:** a shared `PiDigestRawRead` type would serve T-02.
  - **Risk (scope):** the migration spec is mocked and cannot see the driver; the scratch run covers that.
- **Requirements covered:** R-PDS-001 (table and seeds), R-PDS-003 (DB unique key), R-PDS-010 (columns), R-PDS-011 (run columns), §6, plus NFR-PDS-001 (EXPLAIN).
- **spawns:**
  - implementer, Orca cursor/grok-4.7-high: not reported by host; ended died (provider limit).
  - implementer, akili-implementer: 42 calls, 180,700 tokens; ended partial (Not Done: Dev first steps, red (b)). The owed items were closed by the Leader inline and by the substitute red.
  - reviewer, akili-reviewer: not reported by host; ended pass.
- **Running totals (budget tripwire):** tasks 1/6. LOC ≈ 700 (diff lines incl. tests) of ≈ 2,800. Review rounds 1 of ≈ 10. Within budget.
- **Gate:** auto-approved (owner standing rule).

### T-02 — Pure logic: config parsing, due slot, cycle window, recipients — PASS (2026-12-04)

- **Attempts:** 1. Implementer `akili-implementer` (Sonnet; Grok still out of usage), effort **xhigh** (the DST/scheduling algorithm), skills `nestjs-expert` + `tdd`.
- **Files changed** (under `server/researchindicators/`):
  - `src/domain/entities/pi-digest/delivery/config/pi-digest-config.parser.ts` and its `.spec.ts`
  - `src/domain/entities/pi-digest/delivery/schedule/pi-digest-slot.ts` and its `.spec.ts`
  - `src/domain/entities/pi-digest/delivery/recipients/pi-digest-recipients.ts` and its `.spec.ts`
  - `package.json`: the script `test:pi-digest-tz` runs the three specs under `TZ=America/Bogota`, then `TZ=UTC`, with `PI_DIGEST_EXPECT_TZ` set to the same zone each time.
- **Implementer verification:**
  - `npm run test:pi-digest-tz`: Bogota 3 suites / 96 tests pass; UTC 3 / 96 pass. The guard asserts the Intl zone and `getTimezoneOffset`. Its red was observed: `Expected: "America/Bogota"  Received: "UTC"`.
  - `npm test -- --silent`: 474/474 suites, 5104/5104 tests.
  - build exit 0, eslint exit 0.
- **Evidence re-run (Leader, inline):** **VERIFIED**, identical (96/96 ×2, 474/5104, 0, 0).
- **Reds** (each mutation applied to production code, then reverted):
  - **(a)** `adjusted>=slot` changed to `now>=slot` → `07:59:59.995 is due: a tick 5 ms early counts (F-1)`: `Expected: "2026-03-23T07:00:00.000Z"  Received: undefined`. The 23:45 case also went red.
  - **(b)** `slot − N×24 h` → `the DST week: 30 Mar 2026 weekly gives 24 Mar 08:00 CET (calendar days, not 144 h)`: `Expected: "2026-03-24T07:00:00.000Z"  Received: "2026-03-24T06:00:00.000Z"`. The autumn case also went red.
  - **(c)** `adjusted.getDay()||7` under `TZ=America/Bogota` → `00:15 Paris Monday is due although it is still Sunday in UTC and in Bogota`: `Expected: "2026-12-06T23:15:00.000Z"  Received: undefined`. The 05:00 Paris case goes red only under Bogota.
  - **(d)** Dropped `key === piKey` → `removes the PI from CC, ignoring case and spaces`: `+ "PI@Example.org"`.
  - **(e)** `isProd = environment !== PROD` → 7 red, including `Prod › To is the PI and CC the delegates; actual equals intended`.
- **Reviewers.** Parallel lens mode, because the effort was xhigh. Both ran on the `akili-reviewer` wrapper (Opus):
  - Reliability + Risk: **PASS**.
  - Resilience + Readability: **PASS**.
  - Named check carried from T-01: §14 P-17 amended. Both found no contradiction; the diff has no SQL.
- **Implementer judgment calls (Not Done / Assumptions, assumptions only, nothing owed).** Both reviewers accepted all of these:
  - **Config result shape:** `{ok:true,config} | {ok:false,disabled:true,errors:[]} | {ok:false,disabled:false,errors}`. When ENABLED is missing or invalid, only that error is reported.
  - **Timezone:** `config.timezone` plus the flag `timezoneFallback`.
  - **Test addresses:** `testAddresses: string[]`; a missing row gives `[]`.
  - **`wouldHaveRun`:** `wouldHaveRun(slot, enabledSince: Date, runsSince: boolean)`, with a strict `<`.
  - **Extra exports:** `isOutsideLateWindow` (for T-05, §5.3 step 2, condition 1) and `TICK_TOLERANCE_MS`.
  - **Redirect:** every environment other than `PROD` is redirected (fail-safe).
  - **Duplicates:** the first spelling of a duplicate address is kept.
  - **DST gaps:** local times that fall in a DST gap are not special-cased.
- **Forward pointers (copy each into that task's brief):**
  - **To T-04 (RISK advisory):** in Prod, `buildRecipients('  ', ['d@x.org'], PROD, [])` returns `actual = {to: [], cc: ['d@x.org']}`. T-04 must prove with a test that a blank-email PI **with delegates** is never sent (R-PDS-006 BUT). The design §5.4 step 6 check is the only guard.
  - **To T-04 (RESILIENCE advisory):** the run summary or log line should print `config.timezone`, because `isValidTimezone` accepts non-canonical aliases (`utc`, `EST`).
  - **To T-05 (RESILIENCE advisory):** `wouldHaveRun` needs a `Date` for `enabledSince`. T-05 must decide what a null `updated_at` on the enabled row means. The likely answer is no warning.
  - **To T-06 (RELIABILITY advisory):** add `npm run test:pi-digest-tz` to the full gates. Plain `npm test` runs the TZ guard as a no-op, so falsifier (c) can only go red under that script.
- **Known limit (RELIABILITY advisory; recorded, no code):** zones that change clocks at local midnight on a weekday, such as Africa/Cairo, can make a `00:xx` slot nonexistent. The slot still runs once: the deterministic slot key plus the claim and cycle guard ensure it. But its local date can shift by a day. The zone is the owner-controlled `date-format` row (Europe/Paris), so this is not reachable with the current seed.
- **ADVISORY (4R, recorded, not gating):**
  - **Resilience / KZ-001:** the `latestPastSlot` test "uses the zone date, not the host date" does not discriminate. A fixture that would: `now = 2026-12-06T23:30Z` with `paris('00:15')` → `2026-12-06T23:15:00.000Z`. Not covered by any T-02 falsifier.
  - **Readability:** the `normalize()` doc comment says "Trim, then lower-case", but the function only trims.
  - **Readability:** the `date` column in the DST `it.each` is decorative.
- **Requirements covered:** R-PDS-001 (invalid value, normalization, enabled invalid or missing), R-PDS-002 (late window, before-slot, UTC fallback, the scenarios listed in tasks.md T-02), R-PDS-006 (de-dup, PI not copied, no email, no delegates), R-PDS-008 (redirect rule, Prod).
- **spawns:**
  - implementer akili-implementer: 26 calls, 162,218 tokens; ended complete.
  - reviewer akili-reviewer (reliability+risk): not reported by host; ended pass.
  - reviewer akili-reviewer (resilience+readability): 14 calls, 77,534 tokens; ended pass.
- **Running totals (budget tripwire):**
  - tasks: 2 of 6
  - LOC (diff lines incl. tests): ≈ 1,870 (T-01 709 + T-02 1,162) of ≈ 2,800
  - review rounds: 3 (one T-01 verdict + two T-02 lens verdicts) of ≈ 10
  - **Watch:** two of six tasks have used 67 % of the LOC budget. The tripwire has not fired yet; the projection is checked at T-03.
- **Gate:** auto-approved (owner standing rule).

### T-03 — Repositories (runs, delivery log, recipients) — PASS on attempt 2 (2026-12-04)

- **Attempt 1 — FAIL (2026-12-04).** Implementer: `akili-implementer` (Sonnet), effort xhigh, skills `nestjs-expert` + `tdd`.
  - **Files:**
    - `src/domain/entities/pi-digest/delivery/repositories/{pi-digest-utc.ts, pi-digest-run.repository.ts, pi-digest-delivery-log.repository.ts, pi-digest-recipients.repository.ts}`
    - `test/pi-digest-delivery.integration-spec.ts` (34 cases)
    - **Out of scope:** `repositories/pi-digest-slot.ts` and `repositories/pi-digest-recipients.ts`, byte-identical copies of the T-02 files.
  - **Implementer verification:**
    - Integration green 3× (+1) on `127.0.0.1:3307`, 34/34.
    - Unit tests 474 suites / 5104 tests.
    - Build 0, eslint 0.
    - Six reds observed on production-code mutations:
      - (a) `close` without the status filter: Expected 0, Received 1.
      - (b) guard with an upper bound: Expected true, Received false.
      - (c) `lastSentEndByCarnet` without the environment: Expected `"2090-01-17T08:00:00.000Z"`, Received `"2090-01-31T08:00:00.000Z"`.
      - (d) writing `Date` objects instead of UTC strings: `slot_at` Received `"2090-01-04 02:00:00.123000"`.
      - (e) without `su.is_active`: +1 address.
      - (f) swallowing every error: `Received promise resolved instead of rejected` for the closed `DataSource` and for `ER_DATA_TOO_LONG`.
  - **Evidence re-run (Leader, inline):** **VERIFIED.** Integration ×1 gave 34/34 on `127.0.0.1:3307`; unit tests 474/5104; build 0; eslint 0.
  - **Leader probe (read-only, Dev `192.168.20.210:3306`):**
    - `information_schema.TABLES`: `sec_users`, `agresso_contracts` and `pi_delegates` are all `utf8mb4_0900_ai_ci`. **P-8's utf8mb3 claim is stale.**
    - `activeDelegateEmailsByCarnet` ran with the app's charset on 3 real carnets: no error; 3 PIs, with `[1,3,1]` emails.
    - So the "no 1267" Delegates case is **moot** on both scratch and Dev. Judged accepted by both Reviewers.
  - **Reviewer, Resilience + Readability (`akili-reviewer`, Opus): FAIL.**
    - **Issue 1, discovered:** the diff adds `repositories/pi-digest-slot.ts` and `repositories/pi-digest-recipients.ts`. They are unimported copies of the T-02 files (same exports), with 0 % coverage. That creates an auto-import drift risk for T-04/T-05.
      - **Violated:** tasks.md T-03 Scope (three repositories plus the UTC helper); reviewer.md §2; `src/CLAUDE.md` §9.
      - **Remediation:** delete both, then re-run the tests, build and eslint.
    - **Leader confirmed it inline:** `diff -q` against `schedule/` and `recipients/` reports them identical, and the importer grep finds only the T-02 specs, which import the originals.
  - **Reviewer, Reliability + Risk (`akili-reviewer`, Opus): FAIL.** The SQL semantics all hold: DD-3, DD-13 (no upper bound, no status filter), F-4, DD-4, DD-15 and DD-10, plus the forward pointer from T-01 and P-17.
    - **Issue 1, discovered:** the KZ-017 paragraph in the header of `test/pi-digest-delivery.integration-spec.ts` claims a 1267 "cannot arise on this host" because Dev's legacy tables are utf8mb3. That is false per the probe, and the protection the comment cites does not cover the recipients join.
      - **Violated:** root `CLAUDE.md` §4.3 K-004/KZ-014 ("not in a code comment").
      - **Remediation:** rewrite the comment to state the observed fact: all three legacy tables are `utf8mb4_0900_ai_ci` on scratch and Dev (probed 2026-12-04). The Leader amends P-8 and §3.2 as doc reconciliation.
  - **Leader adjudication:** both issues are in scope for T-03 and are not a spec gap. Attempt 1 is consumed. The rework goes to the same retained Implementer (owner rule). **Effort ceiling: held xhigh.** T-02 was already at the T2 ceiling, and the fix is mechanical, so the Leader is not escalating the tier. The Reviewer pair is unchanged (Opus ≠ Sonnet).
  - **ADVISORY (both Reviewers; recorded only — these never become scope):**
    - No null-case test for `lastSentRunStart`.
    - `olderThan` reads like a duration; `startedBefore` would be clearer.
    - `lastSentRunStart` hard-codes `'SENT'` instead of binding the enum.
    - `Number(insertId)` can produce NaN silently.
    - The closed-connection case asserts only `rejects.toBeDefined()`.
    - The `ER_DATA_TOO_LONG` case depends on strict `sql_mode` and bypasses the id-recording helper.
    - The tasks.md Delegates row (utf8mb3) is stale.
- **Attempt 2 — PASS (2026-12-04).** The same retained Implementer (Sonnet) received both FAIL reports verbatim, plus a one-line attempt history. Effort was held at xhigh.
  - **Files:** deleted `repositories/pi-digest-slot.ts` and `repositories/pi-digest-recipients.ts` (`diff -q` against the T-02 originals was empty beforehand). Rewrote the KZ-017 header comment in `test/pi-digest-delivery.integration-spec.ts`, lines 24–32. It now states that the three legacy tables are `utf8mb4_0900_ai_ci` on scratch and Dev (probed 2026-12-04), and that no test can guard against future drift.
  - **Implementer verification:**
    - `repositories/` holds only the four intended files.
    - Integration: 34/34 on `127.0.0.1:3307`.
    - Unit tests: 474/5104.
    - Build 0, eslint 0.
  - **Evidence re-run (Leader, inline):** **VERIFIED**, identical.
  - **Reviewer:** narrow re-review by `akili-reviewer` (Opus) → **PASS**.
    - Both attempt-1 issues are resolved.
    - No `utf8mb3` assertion remains in the diff.
    - Code and comment agree with the four doc reconciliations.
    - The hunk line counts show the rework added nothing else. The Reviewer's stated limit: it compared line counts, not bytes.
    - One rework Reviewer instead of two lenses: the rework touched only the two FAIL sites. That is override (e) satisfied by a scoped review.
- **Execute-time spec edits (made at attempt 2; meaning unchanged; recorded when made):**
  - `design.md` §3.2 "Charset and collation": corrected. The joined legacy tables are `utf8mb4_0900_ai_ci`.
  - `design.md` §10 integration row: "utf8mb3 tables" removed.
  - `design.md` §14 P-8: the stale `utf8mb3` claim corrected, and the Dev probe cited.
  - `tasks.md` T-03 Tests table, Delegates row: the "utf8mb3, so no 1267" case marked moot.
  - **Carry into the T-04 Reviewer brief** as named conformance checks (§3.2, P-8).
- **Implementer judgment calls (accepted by both lens Reviewers):**
  - Synthetic environment tags in tests.
  - The `pi-digest-utc.ts` helper (`toUtcSql`, `fromUtcSql`, `utcColumnSql` via `DATE_FORMAT`).
  - `claim(slot, env, {frequency, timezone}, now)` returns the record without re-reading it.
  - `close(runId, status, counts|null, error|null, finishedAt = new Date())`.
  - `sweepInterrupted(env, olderThan, now)`, where `olderThan` is a cutoff instant.
  - `insert` returns the new id.
  - `lastSentEndByCarnet` returns `Map<string, Date>`.
- **Forward pointers:**
  - **To T-05:** `sweepInterrupted` takes a cutoff **instant**. T-05 passes `now − 4 h`, not a duration (both Reviewers, advisory).
  - **To T-04:** `lastSentRunStart(env)` returns `null` on the first run, and T-04 must then use `defaultStart`. The null path has no integration case (advisory), so T-04's service spec covers the first-run case with a fake.
- **Requirements covered:**
  - R-PDS-002: cycle guard query.
  - R-PDS-003: two ticks, two instances (the DB key), not retried, non-Prod on the Prod DB.
  - R-PDS-005: consecutive digests; a failed digest does not move the start; environment scoping.
  - R-PDS-006: two projects, revoked, inactive account.
  - R-PDS-010: append-only.
  - R-PDS-011: sweep and conditional close.
- **spawns:**
  - implementer akili-implementer (attempt 1): 32 calls, 197,414 tokens, ended complete.
  - reviewer akili-reviewer (resilience+readability): 8 calls, 89,978 tokens, ended fail.
  - reviewer akili-reviewer (reliability+risk): 10 calls, 99,527 tokens, ended fail.
  - implementer (attempt 2, resumed): 2 calls (host total 202,600 tokens cumulative), ended complete.
  - reviewer akili-reviewer (re-review): 10 calls, 47,269 tokens, ended pass.
- **Running totals.** Measured with `git diff --numstat 42f05998b` on `server/researchindicators`, insertions:

  | Measure | Actual | Budget |
  |---|---|---|
  | Tasks | 3 of 6 | 6 |
  | LOC | **2,984** (production 1,113 · tests 1,871) | ≈ 2,800 |
  | Review rounds | 6 (T-01 ×1, T-02 ×2, T-03 ×3) | ≈ 10 |

  The per-task split is T-01 + T-02 = 1,759 and T-03 = 1,225.

## Budget tripwire: after T-03 (2026-12-04)

- **Trigger:** actual LOC is 2,984 against the ≈ 2,800 budget (+7 %), with 3 of 6 tasks done.
- **Cause:**
  - The tests run ≈ 1.7× the production code. The design assumed ≈ 1.9 : 1 (950 production : 1,850 tests) for the **whole** spec.
  - T-01 to T-03 alone already carry 1,871 test lines: the 96-case TZ matrix, and the 34-case scratch integration suite with its fixtures.
  - Production code is on plan: 1,113 against ≈ 950 for the whole spec, with T-04/T-05 still to add the service, the broker method and the scheduler.
- **Projection (Leader estimate, not a measurement):**
  - T-04 ≈ 1,300–1,500: the broker method plus the delivery service, and two specs with ≈ 17 listed cases plus the snapshot re-render.
  - T-05 ≈ 500–700: the scheduler, the cron and the wiring, plus four spec files.
  - T-06 ≈ 0–50: docs only.
  - **Projected total ≈ 4,800–5,200 LOC; review rounds ≈ 11–12.**
- **Stop:** per `/akili-execute` §2.4. "No mandate widens pre-approval: an owner brief that says 'never stop' or 'treat every gate as approved' pre-approves routine gates only." The tripwire is not logged auto-approved. **Waiting for the owner's decision** on whether to continue with a re-estimate.
- **Owner decision (2026-12-04, at the tripwire stop):** "Continue at ≈5,200 (Recommended)". The re-estimate is ≈ 5,200 LOC and ≈ 12 review rounds. Scope and quality bar unchanged. T-04 proceeds.

### T-04 — `sendEmailConfirmed` and the delivery run — PASS (2026-12-04)

- **Attempts:** 1.
  - Implementer: `akili-implementer` (Sonnet), effort xhigh.
  - Skills: `nestjs-expert`, `tdd`, `error-handling-patterns`.
- **Files changed** (under `server/researchindicators/src/domain/`):
  - `tools/broker/message.microservice.ts`: private `buildEmailMessage` shared by both methods; `sendEmailConfirmed`.
  - `tools/broker/message.microservice.spec.ts` (new, 4 tests).
  - `tools/broker/__snapshots__/message.microservice.spec.ts.snap`: captured against the **unmodified** `sendEmail` before the refactor, and still matching afterwards.
  - `entities/pi-digest/delivery/pi-digest-delivery.service.ts` (new; not wired, T-05).
  - `entities/pi-digest/delivery/pi-digest-delivery.service.spec.ts` (new, 27 tests).
- **Implementer verification:**
  - Unit tests: 476 suites / 5135 tests / 2 snapshots.
  - `test:pi-digest-tz`: 123 tests ×2.
  - The six consumer unit specs: 351 tests.
  - Build 0; eslint 0 (gate proven red on an unused variable).
- **Evidence re-run (Leader, inline):** **VERIFIED**, identical (476/5135/2 snapshots, 123 ×2, 351, 0, 0).
  - The seventh consumer e2e was **not re-run** by the Leader: it boots the `AppModule` on the shared Dev DB, and the implementer had already run it twice.
- **Reds** (production-code mutations, reverted):
  - **(a)** `sendEmail` used in the service → "3 PIs, the 2nd send rejects": `expect(messages.sendEmail).not.toHaveBeenCalled()` got 3 calls. The spec's predicted FAILED-row assertion is also red: 13 tests failed under the mutation.
  - **(b)** PROD passed instead of `env` → "TEST with test addresses": the real `pi1@example.org` appeared in `to`, with CC delegates.
  - **(c)** Delegate lookup outside the run catch → `Received promise rejected instead of resolved … [Error: lookup exploded]`.
  - **(d)** Blank-email guard removed → `expect(digest.aggregateForPi).not.toHaveBeenCalled()` got 1 call, `"C2"`.
  - **(e)** `timeout` dropped → `- Object { "timeout": 30000 } + Object {}`.
  - **Extra reds:** an uncopied config gave `late@example.org`; an address in the logs failed `not "@"`.
- **Seventh consumer — pre-existing failure, not caused by T-04.**
  - **Result:** `npm run test:e2e -- results-ai-formalize-bulk` → 2 passed, 1 failed. AC.2: `expect(sendEmailSpy).toHaveBeenCalledTimes(1)`, received 0.
  - **Evidence it predates T-04:**
    - The implementer restored `message.microservice.ts` to HEAD and got the identical failure (AC.2 red, AC.1/AC.4 green).
    - Both Reviewers confirmed the suite replaces `MessageMicroservice` wholesale (`.overrideProvider(MessageMicroservice)`, ~line 145) and that `PiDigestDeliveryService` is wired into no module yet. T-04 code is therefore unreachable from that suite.
  - **Status:** the "seven consumer suites green" item is **not literally met**. It is recorded as a pre-existing deviation outside this spec, to hand to the owner as a separate fix. It does not block T-04.
- **Reviewers.** Parallel lens mode (xhigh), both on `akili-reviewer` (Opus):
  - Reliability + Risk: **PASS**. Traced the DD-14 drop path through `node_modules`: `RmqRecordSerializer`, then `ClientRMQ.dispatchEvent`, then `ChannelWrapper.sendToQueue` timeout, which removes the message and rejects. `sendEmail` is unchanged for its 21 callers.
  - Resilience + Readability: **PASS**. Per-PI and run-level isolation hold; the fakes match the real signatures; KZ-001 is met.
  - All four forward pointers were honored.
  - Named checks: §3.2 / P-8 (no SQL, no contradiction). **The edit-carry ends here.**
- **Implementer judgment calls (both Reviewers accepted all of them):**
  1. A send-rejected or timed-out FAILED row stores the **attempted** to/cc; pre-send failures store `[]`; intended is always stored.
  2. A blank-email PI whose own start equals the batch start is rendered, then FAILED, with subject and snapshot.
  3. A run-level failure writes one error line and closes with null counts.
  4. Per-PI reason codes: `aggregation_failed`, `render_failed`, `no_pi_email`, `no_test_address`, `send_failed`, `unexpected`, `log_insert_failed`.
  5. Carnet order is a plain string comparison.
  6. `RmqRecordOptions & {timeout:number}`.
- **Execute-time spec edit:** `design.md` §3.2, the `to_emails` / `cc_emails` row, amended for judgment call 1. Meaning: it refines "addresses actually used" (R-PDS-010) and does not change it. Both Reviewers asked for the amendment. Carry it into the T-05 Reviewer brief as a named check.
- **ADVISORY** (4R; recorded, not gating):
  - **KZ-014 / test quality:** the snapshot re-render case cannot go red. It re-renders the same in-memory object, with no JSON round trip, for a non-rebuilt PI. R-PDS-010 "Snapshot is what was rendered" is therefore evidenced only indirectly: through the mixed-starts subject check and the row-field assertions. Recorded for `/akili-validate`.
  - **Risk:** the 30 s timeout starts inside `sendToQueue`. A first-ever emit while the broker host is black-holed can wait longer in `connect()`. The drop guarantee still holds, but the F-2 run-length bound weakens. An RxJS `timeout` before `firstValueFrom` could also bound it.
  - **Reliability / readability:** `failRun` hard-codes `pis=0 sent=0 failed=0`.
  - **Readability:** the `sent` flag on the row helpers is misleading; `log_insert_failed` is missing from the `FailureReason` union.
  - **Resilience:** `renderMany([])` still loads the template.
  - **Test gap:** no case for a close that throws on the FAILED path.
  - **Risk (NFR-PDS-003):** the raw error text in `failRun` and in render errors is unfiltered. No address-bearing input could be constructed.
- **Requirements covered:**
  - R-PDS-004: switched off mid-run.
  - R-PDS-005: `end`, first digest, very old start, `baseStart`.
  - R-PDS-006: PI without an email (BUT).
  - R-PDS-007.
  - R-PDS-008: Dev run, empty test address, Prod.
  - R-PDS-009.
  - R-PDS-010: row content.
  - R-PDS-011: summary line.
  - NFR-PDS-003.
- **spawns:**
  - implementer akili-implementer: 52 calls, 262,093 tokens, ended partial. The `Not Done` field reported the pre-existing e2e failure plus judgment calls; nothing was owed by T-04.
  - reviewer (reliability+risk): 19 calls, 121,520 tokens, ended pass.
  - reviewer (resilience+readability): 12 calls, 114,908 tokens, ended pass.
- **Running totals** (insertions since 42f05998b, `git diff --numstat`):

  | Measure | Actual | Budget (re-estimate) |
  |---|---|---|
  | Tasks | 4 of 6 | 6 |
  | LOC | **4,424** (T-04: production 411 · tests 1,029) | ≈ 5,200 |
  | Review rounds | 8 | ≈ 12 |

  Within the re-estimate.
- **Gate:** auto-approved (owner standing rule).

### T-05 — Scheduler, `PiDigestCron`, module wiring, startup — PASS on attempt 2 (2026-12-04)

- **Attempt 1 — FAIL (2026-12-04).**
  - **Implementer:** `akili-implementer` (Sonnet), effort high, skills `nestjs-expert` + `tdd`.
  - **Files** (under `server/researchindicators/src/domain/`):
    - New: `entities/pi-digest/delivery/pi-digest-scheduler.service.ts` + `.spec.ts`; `tools/cron-jobs/pi-digest.cron.ts` + `.spec.ts`; `tools/cron-jobs/cron.module.spec.ts`; `entities/pi-digest/pi-digest.module.spec.ts`.
    - Edited: `entities/pi-digest/pi-digest.module.ts`, `tools/cron-jobs/cron.module.ts`, `shared/utils/env-app-config.util.ts` + `.spec.ts` (new `PI_DIGEST_ENABLED_UPDATED_AT()`).
  - **Implementer verification:**
    - `npm run test:e2e -- pi-digest`: 1 suite, 11/11.
    - `test:pi-digest-tz`: 142 ×2.
    - Unit: 480 suites / 5171 tests.
    - Build 0; eslint 0.
  - **Evidence re-run (Leader, inline): VERIFIED**, identical.
    - The e2e target resolved from `.env`: `ARI_TEST_MYSQL_HOST=127.0.0.1`, `PORT=3307`, `NAME=ari_scratch_test` (scratch, not Dev).
  - **Reds** (production mutations, reverted):
    - **(a)** `PiDigestCron` moved into `PiDigestModule` → `✕ provides PiDigestCron` (Received `[SelfApp, TipCron, SyncProcessLogCron]`) and `✕ PiDigestModule does not register the cron itself`.
    - **(b)** Claim before the guard → `expect(calls).toEqual(['guard','claim','run'])`, received `["claim","guard","run"]`.
    - **(c)** `onApplicationBootstrap` try/catch removed → `Rejected to value: [Error: sweep failed]`.
    - **(d)** 2 h threshold → Expected `2026-12-08T06:00:00.000Z`, Received `2026-12-08T08:00:00.000Z`.
  - **Reviewer:** `akili-reviewer` (Opus), lens checklist → **FAIL**. The code conforms; there is one design-vs-code gap.
    - **Discovered Issue:** `onStartup` writes one aggregate line (`pi-digest closed N run(s) as INTERRUPTED env=…`), but design §9 says "one line per run closed as interrupted".
    - **Violated:** design.md §9, line 251.
    - **Remediation:** amend §9 (one line per startup with the count and environment). Swept runs are recoverable from `pi_digest_runs`, and per-run lines would need T-03's repository to change. Alternatively, return ids from `sweepInterrupted`.
  - **Judgment calls adjudicated:**
    - Accepted: the `PI_DIGEST_ENABLED_UPDATED_AT` read (null means no warning); no separate reader class (the tasks.md scope already omits it); the order sweep → config; the `'config' in result` narrowing.
    - The Reviewer asked for §2, §2.1 and §5.1 to be amended so the design stops naming `PiDigestConfigReader`.
  - **Forward pointers 1–3:** all honored. The named check §3.2 (T-04 amendment) is uncontradicted.
  - **ADVISORY:**
    - **Reliability:** a sweep throw at boot skips that startup's missed-slot check (the error is logged).
    - **Resilience:** for biweekly, `latestPastSlot` looks back only 7 days, so a missed on-week slot 8–13 days old gives no warning. This is inside R-B-4's accepted heuristic.
- **Leader adjudication:** this is a **spec tension, not an implementation defect.**
  - `requirements.md` R-PDS-011 (line 377) requires only that a stale running run is closed as interrupted at the next startup. It says nothing about log granularity.
  - The per-run line is design-level observability detail, so amending the design changes no approved requirement's meaning. That makes it an execute-time spec edit, not a Pivot.
  - Changing T-03's already-reviewed repository to return ids would be the wider change.
  - Attempt 1 is consumed. **Attempt 2 is a Leader doc amendment with no code change**, followed by a fresh re-review (override e).
- **Execute-time spec edits** (made at attempt 2; `design.md` only; 5 lines removed, each intended):
  - **§2 diagram:** the `PiDigestConfigReader` node becomes "config read (in PiDigestScheduler) → pure parser".
  - **§2.1:** `PiDigestConfigReader` removed from the provider list.
  - **§5.1:** the heading is re-titled, plus an amendment note: no separate reader, the scheduler reads and calls `parsePiDigestConfig`.
  - **§5.2 step 1:** `reader.read()` becomes `parsePiDigestConfig(<the raw reads>)` inside the scheduler.
  - **§9 Startup:** "one line per startup giving the count and environment of the runs closed as interrupted", with the reason.
  - **Backward sweep:** a grep of the family for `ConfigReader`, `reader.read` and `one line per run` finds only the amendment notes.
- **Attempt 2 — PASS (2026-12-04).**
  - **Fix:** a doc amendment only (above); no code change.
  - **Evidence:** unchanged from attempt 1 (Leader VERIFIED).
  - **Reviewer:** a narrow re-review by `akili-reviewer` (Opus) → **PASS**.
    - §9 now matches the code's single line (count + environment).
    - §2, §2.1, §5.1 and §5.2 describe `readConfig()` → `parsePiDigestConfig`.
    - No approved requirement changes meaning: R-PDS-011 is silent on log granularity.
  - **ADVISORY, applied by the Leader** (wording only): §9 now adds "(written only when at least one run was closed)", because the code logs only when `swept > 0`.
- **Implementer judgment calls (accepted):**
  - `EnvAppConfigUtil.PI_DIGEST_ENABLED_UPDATED_AT(): Promise<Date|null>`, read-only on `tryGetConfig`. A null or missing enabled row means no missed-slot warning (forward pointer 2's answer).
  - No reader class.
  - `onStartup` sweeps first, then reads the config.
  - The `'config' in result` narrowing (strictNullChecks is off).
- **Forward pointers to T-06:**
  - Add `npm run test:pi-digest-tz` to the full gates (from T-02).
  - P-1 (does the cron fire in the real app?) is proven only by T-06's live run (T-05 Disqualifier).
  - The pre-existing `results-ai-formalize-bulk` e2e AC.2 failure (from T-04) will show in `npm run test:e2e` if run broadly. T-06's gate is `npm run test:e2e -- pi-digest`.
- **Requirements covered:**
  - R-PDS-001: seeded state at tick level; invalid or missing enabled logs one error.
  - R-PDS-002: the 15-minute tick; the startup warning with both BUTs; a weekday that has already passed.
  - R-PDS-003: guard before claim; not retried.
  - R-PDS-004: Off.
  - R-PDS-011: interrupted at startup.
- **spawns:**
  - implementer akili-implementer: 36 calls, 183,769 tokens, ended complete.
  - reviewer (attempt 1): 10 calls, 80,230 tokens, ended fail.
  - reviewer (attempt 2): 5 calls, 46,623 tokens, ended pass.
- **Running totals:**
  - Tasks: 5 of 6.
  - LOC: **5,118** (T-05: production 234 · tests 460), against the re-estimate of ≈ 5,200.
  - Review rounds: 10, against the re-estimate of ≈ 12.
  - Within the re-estimate.
- **Gate:** auto-approved (owner standing rule).

### T-06 — Dev HITL: a live run, measurements, full gates — waiting on the owner (2026-12-04)

- **Dependency check** (Leader, read-only on Dev `192.168.20.210:3306`):
  - `SELECT name FROM migrations WHERE name LIKE '%PiDigestDelivery%'` → `[]`.
  - `SHOW TABLES LIKE 'pi_digest%'` → `[]`.
  - `app_config` `EMAIL.PI_DIGEST.%` → `[]`.
  - **Migration `1796400219042-createPiDigestDelivery` is not applied on Dev.** T-06 cannot start. The owner applies the migration (standing rule: the agent never applies migrations to a shared DB).
- **Not started; status left `[ ]`.** Handed to the owner with the HITL steps.
- **Owner applied the migration on Dev (2026-12-04).** Owner: "ya apliqué la migración en Dev".
  - Leader read-only check: `migrations` holds `CreatePiDigestDelivery1796400219042`.
  - Tables `pi_digest_runs` and `pi_digest_delivery_log` exist.
  - Seeds: ENABLED=`false`, FREQUENCY=`weekly`, SEND_DAY=`MONDAY`, SEND_TIME=`08:00`, TEST_TO_EMAIL=`''`.
  - T-06 is now `[~]`, waiting on the owner's live-run setup.

## T-07 — Manual send for one PI (amendment 2026-12-07)

- **Amendment:** owner request 2026-12-07. R-PDS-012 + design §4/§5.5 + DD-17..DD-19 + T-07 committed in ed791ca97. Owner rulings: no run or log row; works with ENABLED=false; tracked as T-07 in this child.
- **Budget tripwire:** 5,118 of ≈ 5,200 used before T-07. T-07 is ≈ +450 LOC. The owner approved the re-estimate to **≈ 5,650 LOC / 12 rounds**. Owner: "si dale" (2026-12-07).
- **Order:** T-07 runs before T-06.
- **Attempt 1:** Implementer = Grok (Cursor `grok-4.7-high`) via Orca, effort medium; skills `nestjs-expert`, `tdd`, `api-design-principles`, `error-handling-patterns`.
- **Runtime event, attempt 1 (2026-12-07):** the owner reports Grok is out of usage, so the Leader stopped the worker (dispatch `ctx_8d17082450b6`). No code had reached the tree; `git status` showed only `execution.md`. This was a provider-limit death, so the attempt counter is unchanged. Fallback (same as 2026-12-03/04): Claude `akili-implementer` (Sonnet, T2), effort medium. The Reviewer stays `akili-reviewer` (Opus), which keeps author ≠ auditor.

### T-07 Implementer evidence (attempt 2, Claude `akili-implementer`, effort medium, 2026-12-07)

- **Files:** new `delivery/pi-digest-environment.ts`, `delivery/pi-digest-manual-send.service.ts` (+ spec), `dto/pi-digest-manual-send.dto.ts`; edited parser (+ spec), scheduler (delegates to `piDigestEnvironment`), controller (+ spec provider), module (+ spec), `test/pi-digest.e2e-spec.ts`.
- **Falsifier reds (each observed, then the service restored byte-identical):**
  - (a) `defaultPeriod` replaced by a fixed other start: `biweekly is exactly [now - 14d, now)` red: `- "start": 2026-11-23T10:30:00.000Z` / `+ "start": 2026-12-02T10:30:00.000Z`; also the weekly case and the TEST response case. 3 failed, 9 passed.
  - (b) TEST redirect dropped (PROD recipients always): `TEST redirects to the test address with an empty CC` red: `- "cc": Array []` / `+ "cc": ["delegate@example.org"]`, `- "qa@example.org"` / `+ "pi@example.org"`. 1 failed, 11 passed.
  - (c) routed through `parsePiDigestConfig` (reads ENABLED): `ENABLED=false does not stop the send (DD-17)` red, and every send case with it, because the fakes hold ENABLED=false: `Received: [BadRequestException: ENABLED is 'false'; it must be 'weekly' or 'biweekly']`.
  - (d) `sendEmail` instead of `sendEmailConfirmed`: `a rejected send (R-PDS-009) › is 502...` red: `Received promise resolved instead of rejected`; the two recipient cases also red (`Expected` the EmailBody array, `Received Array []`).
- **Gates (from `server/researchindicators`):** `npm test -- --silent` -> `Test Suites: 481 passed, 481 total / Tests: 5190 passed, 5190 total`. e2e `npx jest --config test/jest-e2e.json test/pi-digest.e2e-spec.ts` -> 15 passed (4 new: empty body 400, blank carnet 400, extra field 400, non-admin 403), booted against the local scratch `ari_scratch_test` on 127.0.0.1:3307 (the suite's own guard aborts otherwise; the container had to be started with `docker start research_indicators_server_test_mysql`). No email sent, Dev DB untouched. `npm run build` exit 0. `npx eslint <12 changed files>` exit 0.
- **Structural check (DD-19):** the service spec's Nest testing module registers neither `PiDigestRunRepository` nor `PiDigestDeliveryLogRepository` and compiles.
- **Reviewer attempt 1 (akili-reviewer, Opus): FAIL.** Checks 1–12 hold: DD-17/18/19, the redirect, 502, status codes, logs, Swagger, KZ-001, scheduler parity, and DD-17 isolated by `PI_DIGEST_ENABLED not.toHaveBeenCalled` (spec:182).
  - Issue 1: no 200 path at the HTTP layer. T-07 requires it, and the disqualifier exemption does not apply because the suite boots on local scratch.
  - Issue 2: a whitespace-only carnet reaches `aggregateForPi` and returns 404, against R-PDS-012's blank → 400.
  - Advisories:
    - the log test filters lines before checking;
    - the 403 test does not prove that nothing ran;
    - the blank-email test is missing the `sendEmail` assertion;
    - a render throw surfaces as 500.
  - Leader: the 500 is accepted and recorded in design §4, together with the trimmed DTO line. Rework goes to the same implementer at effort high (attempt 2).

### T-07 rework (Reviewer FAIL, attempt 2, effort high)

- Added: 200 e2e (spies on `EnvAppConfigUtil.PI_DIGEST_FREQUENCY`/`TEST_TO_EMAIL` and `MessageMicroservice.sendEmailConfirmed`; asserts envelope, `to=['qa@example.org']`, `cc=[]`, `environment=TEST`, and that the EmailBody never contains `ada@example.org`); whitespace-only carnet 400 (DTO `@Transform` trim); 403 e2e now asserts `PiDigestManualSendService.send` never called; log test checks `@`/`<html` over all logged lines; blank-email unit test asserts `sendEmail` not called.
- Falsifier (i), trim `@Transform` removed: `✕ a whitespace-only carnet is 400` (`Expected: 400 / Received: 404`) and the 200 e2e (`Expected: 200 / Received: 404`, carnet ' C12345 ' untrimmed). 2 failed, 15 passed.
- Falsifier (ii-a), description changed: `✕ SYSTEM_ADMIN receives 200 ...` `Expected: "PI digest sent" / Received: "sent"`. (ii-b), controller passes `'OTHER'`: same test `Expected: 200 / Received: 404`. Both restored.
- e2e: 17 passed on local scratch.
- **Reviewer attempt 2 (akili-reviewer, Opus): PASS.** Both issues are fixed in the files: the 200 e2e at `test/pi-digest.e2e-spec.ts:361-398`, and the trimmed DTO with the whitespace → 400 e2e. Advisories 3–5 are applied, with no regression or scope creep. Its advisory 1 (a stale e2e comment) was fixed by the Leader as a comment-only edit.
- **Leader re-measure (2026-12-07, no agent active):**
  - `npm test -- --silent`: `Test Suites: 481 passed, 481 total` / `Tests: 5190 passed, 5190 total`.
  - `npm run build`: exit 0.
  - `npx eslint src/domain/entities/pi-digest test/pi-digest.e2e-spec.ts`: exit 0.
  - e2e `test/pi-digest.e2e-spec.ts` (scratch): `Tests: 17 passed, 17 total`.
- **The T-07 HITL folds into T-06:** the owner calls `POST /api/pi-digest/send` on Dev for one PI and confirms the inbox.
- **T-07 DONE**, attempts 2 (1 FAIL, 1 PASS). The scratch MySQL container was started by the Implementer and is still running.

## T-08 — Fix: HTML body in socketFile, test address optional (2026-12-07)

- **Dev HITL finding (owner screenshot):** a manual send to d.casanas arrived with subject "STAR Portfolio Digest | 30 November - 7 December 2026" and an **empty body**.
- **Root cause:** both services put the HTML in `message.text`. The microservice reads the HTML from `message.socketFile` (a Buffer), which is how every other caller sends it (`capdev-bulk-notification.service.ts:510-513`). The T-04 and T-07 specs pinned the wrong field, so the tests were green against a wrong contract. This is a Leader brief and design defect.
- **Owner ruling, same message:** remove the test-address validation. The non-Prod environment has a mediator that delivers every email to the owner. Leader choice, within that ruling: the test address stays as an optional override (redirect when set, real recipients when empty), which keeps the existing redirect tests valid.
- **Budget:** T-07 added ≈ 735 diff lines, so the run is ≈ 5,850 against the approved ≈ 5,650. T-08 is ≈ +150. The overrun is reported to the owner and was not re-approved before dispatch, because this is a defect fix the owner asked for directly.
- **Attempt 1:** fresh `akili-implementer` (Sonnet; Grok is out of usage), effort medium.

### T-08 attempt 1 — Implementer evidence

- Changed: both services now send `message: { socketFile: Buffer.from(html) }` (no `text`); `no_test_address` path, constant and reason codes removed from both; the manual 422 for it removed (the 422 for a blank PI email stays); `buildRecipients` returns `actual = copy of intended` for non-Prod with no test address; controller Swagger text updated.
- Specs/e2e: body assertions (`Buffer.isBuffer`, `toString()` equals rendered HTML, `text` undefined) in both services' specs; old "TEST no address -> all FAILED" and "-> 422" cases replaced by SENT-to-real-recipients cases; `buildRecipients` empty-address case now `actual` deep-equals `intended`; e2e asserts the Buffer body and adds a no-test-address 200 case.
- Falsifier (a), HTML back in `text` in both services: `Tests: 9 failed, 32 passed, 41 total` (body, redirect, PROD, 3-PI isolation and snapshot cases red in both specs). Restored.
- Falsifier (b), no-test-address failure re-added in both services: `Tests: 2 failed, 39 passed, 41 total`. Reds: delivery "TEST with no test address: SENT to the real recipients, intended = actual", manual "TEST without a test address sends to the real To and CC". Restored.
- Gates: `npm test -- --silent` 481 suites / 5192 tests passed; pi-digest e2e (local scratch container, 127.0.0.1:3307) 18 passed; `npm run build` ok; `npx eslint src/domain/entities/pi-digest test/pi-digest.e2e-spec.ts` clean (exit 0; first run caught an unused import, fixed).
- **Reviewer attempt 1 (akili-reviewer, Opus): PASS.** All 7 checks hold.
  - Doc advisories fixed by the Leader in the same commit: design §5.4 table, §5.5 step 6, §8, the R-PDS-012 bullet, and the T-06 step-2 recipient check (now conditional on whether a test address is configured).
  - The optional e2e advisory (cc and Buffer on the no-address case) was not taken; the unit tests cover it.
- **Leader re-measure:**
  - `Test Suites: 481 passed, 481 total` / `Tests: 5192 passed, 5192 total`
  - build exit 0
  - eslint exit 0
- **T-08 stays `[~]`** until the owner sees a non-empty body in the inbox.
- **Owner HITL (2026-12-07):** a manual send on Dev arrived with a non-empty body. Owner: "ya llegó el correo con contenido". **T-08 DONE.** This also closes the T-07 inbox check: the manual send reached the inbox through the mediator.
