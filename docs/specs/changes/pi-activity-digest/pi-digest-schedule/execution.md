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
