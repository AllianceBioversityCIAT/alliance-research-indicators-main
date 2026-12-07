# Tasks — PI Delegates / PI digest schedule and delivery

- **Module:** pi-digest · **Spec id:** 2026-12-pi-digest-schedule
- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-schedule/`
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 3)
- **Type:** Change · **Deliverable:** software · **Depth:** Full · **Approval Mode:** gated
- **Status:** not-started · **Owner:** David Casañas / ARI · **Last updated:** 2026-12-03
- **Linked:** [`requirements.md`](requirements.md) · [`design.md`](design.md) · [`judgment.md`](judgment.md) (APPROVED, plus a post-judgment adjustment F-1…F-6 that was fixed but not re-judged)
- **Branch:** `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications`
- **Budget (design §13):** 6 tasks, **+ T-07 (amendment 2026-12-07, ≈ +450 LOC, re-estimate to ≈ 5,650 LOC / 12 rounds pending owner approval)**. Originally 6 tasks · ≈ 2,800 LOC · ≈ 10 review rounds. The design estimated 5 tasks; decomposition split the services from the wiring (T-04 / T-05), so this is +1 task and +1 round at the same LOC. `/akili-execute` stops and escalates when actuals exceed the budget.

All paths are relative to `server/researchindicators/`, with these shorthands:

| Shorthand | Path |
|---|---|
| `M` | `src/domain/entities/pi-digest/` (module root) |
| `D` | `M/delivery/` (new folder for this child) |

Every DB test runs on the **scratch** schema (`ARI_TEST_MYSQL_*`), never on `ARI_MYSQL_*`.

---

## 1. Dependency graph

```mermaid
graph TD
  T01["T-01 Schema, seed, entities,<br/>config reads (+ Dev premise checks)"] --> T03["T-03 Repositories<br/>(scratch integration)"]
  T02["T-02 Pure logic: config parse,<br/>slot, cycle window, recipients"] --> T04
  T03 --> T04["T-04 sendEmailConfirmed +<br/>PiDigestDeliveryService.run"]
  T04 --> T05["T-05 Scheduler, PiDigestCron,<br/>module wiring, startup"]
  T05 --> T07["T-07 Manual send for one PI<br/>POST /pi-digest/send"]
  T07 --> T08["T-08 Fix body socketFile,<br/>test address optional"]
  T08 --> T06["T-06 Dev HITL: run, timing,<br/>pool, size, inbox + full gates"]
```

**Order:** T-01 → T-02 → T-03 → T-04 → T-05 → T-07 → T-06 (T-07 added 2026-12-07 and run before the HITL, so the HITL can also exercise it). All seven tasks are in the server package, so they run one after another (root `CLAUDE.md` §4.3). T-02 does not depend on T-01, but it is still sequential.

---

## 2. Tasks

### T-01 — Schema, seed and config reads

- **Status:** [x] done · **Size:** M · **Dependencies:** none
- **Requirements covered:**
  - R-PDS-001: the parameter table (five keys, seeded values) and the scenario "Seeded state sends nothing" (the seed half; the tick half is T-05)
  - R-PDS-003: "Two instances": the AND IT MUST (the database guarantees it) — the `UNIQUE(slot_at, environment)` key exists
  - R-PDS-010: every field in the table exists as a column, with `content_snapshot` nullable
  - R-PDS-011: the run row columns (slot, environment, start/end, outcome, counts)
  - §6 data requirements
- **Design refs:** §3.1–3.3, §5.1 "Reading the rows", DD-4, DD-8, DD-15; P-3, P-13, P-14, P-17
- **First steps (each settles a premise; record each result in `execution.md` before coding):**
  1. **P-3:** read-only query on Dev, `SELECT json_value FROM app_config WHERE \`key\` = 'date-format'`. Quote `timezone.iana`. If it is not `Europe/Paris`, record the value. The design is unaffected unless it is missing; if missing, report it as a pivot candidate.
  2. **NFR-PDS-001 (EXPLAIN):** run `EXPLAIN` read-only on Dev for child 1's seven queries with `scope all`. Quote the `type`/`rows` columns, and flag every `ALL` scan.
  3. **P-13:** re-run `grep -rln "AppConfigSubcategory\|AppConfigField" src test client` and `grep -rn "Object.values(AppConfig\|keys(AppConfig" src`. Quote both results.
- **Scope:**
  - Migration `src/db/migrations/<ts>-createPiDigestDelivery.ts` (via `npm run migration:empty`):
    - `pi_digest_runs` and `pi_digest_delivery_log`, exactly as design §3.1/§3.2: `utf8mb4_0900_ai_ci`; the `uq_`/`idx_` names; FK from log to run; the `AuditableEntity` columns.
    - The five `app_config` rows, as **parameterised** inserts with literal strings (DD-8, P-17).
    - `down` drops both tables and deletes exactly those five keys.
  - Entities:
    - `D/entities/pi-digest-run.entity.ts` and `D/entities/pi-digest-delivery-log.entity.ts`.
    - Both extend `AuditableEntity`, with explicit column types as in the design.
    - The DATETIME columns are mapped but are written and read by the T-03 repositories through raw UTC strings (DD-4).
  - Enums:
    - `AppConfigSubcategory.PI_DIGEST`.
    - `AppConfigField.FREQUENCY`, `SEND_DAY`, `SEND_TIME`, `TEST_TO_EMAIL` (`ENABLED` exists).
    - `D/enum/pi-digest-delivery.enum.ts`: run status (`RUNNING`, `COMPLETED`, `FAILED`, `INTERRUPTED`), log status (`SENT`, `FAILED`), environment (`PROD`, `TEST`).
  - `EnvAppConfigUtil`:
    - Five new public methods, `PI_DIGEST_ENABLED()` … `PI_DIGEST_TEST_TO_EMAIL()`, built on `tryGetConfig`, each returning `{ value: string | null, found: boolean }` (raw; T-02 parses).
    - One `DATE_FORMAT_TIMEZONE()` returning the raw `json_value.timezone.iana` or `null`.
    - None of them throws, and none logs.
  - Migration spec in `src/db/migration-specs/` (never in `migrations/`): asserts that the `up` SQL passes parameters for every app_config insert, and that `down` deletes the same five keys.
- **Tests:**
  - `src/domain/shared/utils/env-app-config.util.spec.ts`: extended, one case per new method for a present row, a missing row and an inactive row (`found: false`).
  - The migration spec.
  - Scratch run:
    1. `npm run migration:test:execute`, then `SHOW CREATE TABLE` for both tables, quoted.
    2. `SELECT \`key\`, simple_value FROM app_config WHERE \`key\` LIKE 'EMAIL.PI_DIGEST.%'`, quoted.
    3. `npm run migration:test:revert`, then the tables are gone and the keys are deleted (quoted).
    4. Execute again.
- **Falsifier:**
  - (a) Remove `UNIQUE` from `slot_at, environment` in the migration → the T-03 concurrency test (run later) goes red. In this task, `SHOW CREATE TABLE` must show `UNIQUE KEY \`uq_pi_digest_runs_slot_env\``.
  - (b) Write one seed insert without parameters, with a `:` in its description → `migration:test:execute` throws `Named query contains placeholders`.
  - (c) Make `PI_DIGEST_ENABLED()` use `getConfig` → the missing-row spec case goes red (it throws).
- **Red run:** `predicted — greenfield artifact (observed in T-01)`. T-01 quotes the reds for (b) and (c) verbatim in `execution.md`.
- **Disqualifier:**
  - A `SHOW CREATE TABLE` taken from any host other than the scratch container (verify the resolved host and port, `docs/infrastructure.md` scratch note) is not evidence.
  - A migration run that reports "No migrations are pending" without this migration in the list is not evidence.
- **Consumers:**
  - `AppConfigSubcategory` / `AppConfigField`: `env-app-config.util.ts`, `1786044600000-insertCapdevBulkNotificationConfig.ts` (member access only, P-13).
  - `EnvAppConfigUtil`: additive methods only; 5 spec files inject it, unaffected.
- **Review:** `full` (a migration on a shared DB lineage plus a shared util).
- **Done when:**
  - [ ] The first-step results are quoted (P-3, EXPLAIN, P-13).
  - [ ] Both scratch round trips (execute, revert, execute) are quoted.
  - [ ] The falsifier (b) and (c) reds are quoted.
  - [ ] `npm test -- --silent` green; `npm run build` and `npx eslint <changed paths>` exit 0.
  - [ ] **Not applied to Dev by the agent** (owner applies; the Dev pipeline applies it on merge).
- **Skills:** `nestjs-expert`, `tdd`

---

### T-02 — Pure logic: config parsing, due slot, cycle window, recipients

- **Status:** [x] done · **Size:** L · **Dependencies:** none (sequential after T-01)
- **Requirements covered:**
  - R-PDS-001:
    - the scenario "Invalid value", its BUT (no guessed time) and its AND IT MUST (missing row, unknown frequency or day, bad enabled value);
    - "One normalization rule", with its BUT (`Mon`, `8:00`, `08:10`, `yes` invalid);
    - "Enabled flag invalid or missing", with its BUT (never treated as enabled).
  - R-PDS-002:
    - the late window and before-the-slot rules;
    - the scenarios "Weekly on time", "Server down … back the same day", "Server down the whole day" (the pure `wouldHaveRun` predicate behind the startup warning, with both BUTs), "Biweekly", "Send time changed after the week's run" (the window arithmetic), "Send time moved earlier" (window arithmetic; the BUT), "Timezone and daylight saving" (with the AND IT MUST: independent of `TZ`), and "Day set for a weekday that already passed";
    - the UTC fallback.
  - R-PDS-006: the de-duplication, PI-not-copied and no-email rules; the scenarios "Delegate on two projects" (the de-dup half) and "PI with no delegates".
  - R-PDS-008: the redirect rule (`actual = test addresses, cc = []`, `intended` kept) and the scenario "Prod" (no redirect).
- **Design refs:** §5.1, §5.2 steps 2–3, §5.3 step 2, §5.4 step 5 (`buildRecipients`), DD-6, DD-13, DD-16, F-1, F-5
- **Scope:** pure functions only, with no Nest and no DB:
  - `D/config/pi-digest-config.parser.ts`: turns the raw T-01 reads into `{ ok: true, config }` or `{ ok: false, errors: [{ key, value }] }`, with the trim and case-insensitive rule. The regex for time is quarter hours only. Test addresses are split, trimmed, blanks dropped. The timezone is validated with `Intl.DateTimeFormat`, falling back to UTC with a warning flag.
  - `D/schedule/pi-digest-slot.ts`:
    - `resolveDueSlot(now, config)` → slot instant or `null` (due iff `now + 1 s ≥ slot`, with the weekday and date taken from the adjusted instant).
    - `cycleWindowStart(slot, frequency, zone)` → the same local time N calendar dates earlier, as UTC (F-5).
    - `latestPastSlot(now, config)` and `wouldHaveRun(slot, enabledSince, runsSince)` for the startup warning.
    - Uses `date-fns-tz` (`fromZonedTime`, `formatInTimeZone`).
  - `D/recipients/pi-digest-recipients.ts`: `buildRecipients(piEmail, delegateEmails, environment, testAddresses)` → `{ intended: {to, cc}, actual: {to, cc} }`.
- **Tests:** a sibling `*.spec.ts` for each file. Fixtures use fixed instants. The suite runs once under the default `TZ` and once with `TZ=America/Bogota` (a script `test:pi-digest-tz` or an inline `process.env.TZ` guard proving the zone took effect — F-3 of child 2's archive: a TZ red that only shows under a non-UTC `TZ` needs a committed way to run it). Cases:

  | Area | Cases |
  |---|---|
  | Config | Every valid value. `Mon`, `8:00`, `08:10`, `24:00`, `yes`, missing, inactive (`found: false`). ` monday ` accepted. A missing timezone → UTC plus a flag |
  | Slot | Monday 08:00 Paris on 2026-03-23 and 2026-03-30 (07:00Z vs 06:00Z), and on 2026-10-19 and 2026-10-26. A tick at 08:00:00, 08:14, 07:59:59.995 (due, F-1), 07:59:58 (not due). 23:45 with the tick 5 ms early (due). Tuesday → `null`. A Wednesday for a MONDAY config → `null` |
  | Cycle window | The weekly slot 14 Dec 2026 → window start 8 Dec 08:00 Paris. Biweekly 21 Dec → 8 Dec. The DST week: 30 Mar 2026 weekly → 24 Mar 08:00 **CET** (calendar days, not 144 h) |
  | Missed-slot predicate | False for the biweekly off-week; false for a slot before `enabledSince`; true for a down-all-day Monday |
  | Recipients | D on two projects → once. Case and space duplicates → once. The PI in the delegate list → removed. A blank delegate → dropped. No delegates → `cc: []`. `TEST` → `to = test addresses, cc = []`, `intended` unchanged. `PROD` → `actual = intended` |

- **Falsifier** (hand-applied, the red observed and quoted, then reverted; K-004):
  - (a) `now ≥ slot` instead of `now + 1 s ≥ slot` → the 07:59:59.995 case red.
  - (b) `slot − 6 × 24 h` instead of calendar days → the 30 Mar DST window case red.
  - (c) Weekday taken from `now.getDay()` (host TZ) → a red under `TZ=America/Bogota` for a 00:15 Paris slot.
  - (d) Drop the PI-removal line → the "PI in delegate list" case red.
  - (e) `env === 'TEST'` replaced by `!isProd` with an inverted default → the `PROD` case red.
- **Red run:** `predicted — greenfield artifact (observed in T-02)`. All five reds are quoted in `execution.md`.
- **Disqualifier:** a TZ test that never asserts the active zone (for example `new Date().getTimezoneOffset() !== 0` under Bogota) is not evidence for (c); report it as not run.
- **Consumers:** none (new symbols).
- **Review:** `full` (the scheduling correctness core).
- **Done when:**
  - [ ] All five falsifier reds are quoted.
  - [ ] Both TZ runs are green, with the active zone asserted.
  - [ ] `npm test -- --silent` green; build and `npx eslint` exit 0.
- **Skills:** `nestjs-expert`, `tdd`

---

### T-03 — Repositories (runs, delivery log, recipients), proven on scratch MySQL

- **Status:** [x] done · **Size:** L · **Dependencies:** T-01
- **Requirements covered:**
  - R-PDS-002: the cycle guard query (the "Biweekly", "Send time changed" and "Send time moved earlier" scenarios at the DB level, including a run that started **after** the slot)
  - R-PDS-003: the scenarios "Two ticks on the same slot", "Two instances" (with its AND IT MUST, the DB key) and "A run that failed to start is not retried" (any status blocks); "A non-Prod process on the Prod database" (environment-scoped claim, guard and lookup)
  - R-PDS-005: the scenarios "Consecutive digests" (last Sent end) and "A failed digest does not move the start"; environment scoping
  - R-PDS-006: "Delegate on two projects" (one row per delegate per PI), "Revoked delegate", and the inactive-account rule (DD-10)
  - R-PDS-010: the scenario "Append-only", with its AND IT MUST (two runs, the first run's rows compared)
  - R-PDS-011: the INTERRUPTED sweep (conditional), and the conditional close (F-4)
- **Design refs:** §3, §5.2 steps 3–4, §5.3 step 1, §5.4 steps 2, 5, 7, DD-3, DD-4, DD-10, DD-13, DD-15; P-8, P-14
- **Scope:**
  - `D/repositories/pi-digest-run.repository.ts`:
    - `claim(slot, env, config, now)` → the run, or `null` on duplicate key (`ER_DUP_ENTRY` only; anything else rethrows)
    - `existsStartedSince(windowStart, env)`
    - `close(runId, status, counts, error)` → the number of rows affected, `WHERE status = 'RUNNING'`
    - `sweepInterrupted(env, olderThan, now)`
    - `lastSentRunStart(env)` (for `baseStart`)
  - `D/repositories/pi-digest-delivery-log.repository.ts`: `insert(row)` and `lastSentEndByCarnet(env)` → `Map`.
  - `D/repositories/pi-digest-recipients.repository.ts`: `activeDelegateEmailsByCarnet(carnets)` → `Map<carnet, string[]>`. It joins `pi_delegates.is_active = 1`, `agresso_contracts.is_active = 1`, `sec_users.is_active = 1`, with `IN (?)` over the carnets and an empty-array guard.
  - Every DATETIME is written as an explicit UTC string and read back as UTC (DD-4). These repositories never join the new tables to legacy tables.
- **Tests:** `test/pi-digest-delivery.integration-spec.ts` (`npm run test:integration`, scratch). Pattern: `test/result-prms-sync-claim-concurrency.integration-spec.ts`. The `TZ` is forced non-UTC in the file, and that is asserted. Cases:

  | Area | Cases |
  |---|---|
  | Claims | Two concurrent `claim` on one slot → exactly one row and one `null`. Same slot, `PROD` and `TEST` → two rows |
  | Cycle guard | `existsStartedSince` true for RUNNING, COMPLETED, FAILED and INTERRUPTED; true for a run started after the slot; false for the other environment |
  | Last Sent | `lastSentEndByCarnet` ignores FAILED rows and other-environment rows, and picks the max |
  | Round trip | The UTC value written equals the value read, to the millisecond |
  | Close and sweep | Sweep then close → `close` returns 0 and the status stays INTERRUPTED. Sweep leaves a 1-hour-old RUNNING row alone |
  | Append-only | Two runs; the first run's rows are identical before and after (deep equality on every column) |
  | Delegates | Revoked; inactive `sec_users`; two projects of one PI → one email; inactive contract excluded. (The original "utf8mb3, so no 1267" case is moot: Dev and scratch are both `utf8mb4_0900_ai_ci`, probed at T-03; see design P-8) |

- **Falsifier:**
  - (a) Drop `WHERE status = 'RUNNING'` from `close` → the sweep-then-close case red.
  - (b) Filter `existsStartedSince` with `< slot` as an upper bound → the run-after-slot case red.
  - (c) Remove `environment` from `lastSentEndByCarnet` → the other-environment case red.
  - (d) Write `Date` objects through TypeORM instead of UTC strings → the round-trip case red under the forced `TZ`.
  - (e) Remove `su.is_active = 1` → the inactive-user case red.
  - (f) Swallow every error in `claim` (not only `ER_DUP_ENTRY`) → a case that drops the table mid-test expects a rethrow, red. **Do not use DDL while other suites run** (`src/CLAUDE.md` FP-51): use a session `TEMPORARY` table or a closed connection to force the error instead.
- **Red run:** `predicted — greenfield artifact (observed in T-03)`. All six reds are quoted.
- **Disqualifier:**
  - A concurrency case that awaits the two claims sequentially is not a concurrency test.
  - A run against a host that is not the scratch container is void.
- **Consumers:** none (new tables; P-15).
- **Review:** `full` (the at-most-once guarantee and the period state live here).
- **Done when:**
  - [ ] Six reds are quoted.
  - [ ] `npm run test:integration -- pi-digest-delivery` green **3 times in a row**, quoted.
  - [ ] `npm test -- --silent` green; build and eslint exit 0.
- **Skills:** `nestjs-expert`, `tdd`

---

### T-04 — `sendEmailConfirmed` and the delivery run

- **Status:** [x] done · **Size:** L · **Dependencies:** T-02, T-03
- **Requirements covered:**
  - R-PDS-004: the scenario "Switched off during a run" and its AND IT MUST (the parameters are read once; the run takes a config snapshot)
  - R-PDS-005: the `end` = run instant rule; the scenarios "First digest" and "Very old start" (with its BUT, not shortened); `baseStart` grouping (DD-2)
  - R-PDS-006: the scenario "PI without an email", with its BUT (never to the delegates alone)
  - R-PDS-007: every PI gets exactly one row; the scenario "No-activity PI"
  - R-PDS-008: the scenario "Dev run" (on the actual `EmailBody`); "Test address empty outside Prod", with its BUT (no fallback); "Prod"
  - R-PDS-009: the scenarios "One PI fails", "Rendering fails for one PI" and "The run cannot start" (each named cause: aggregation, template, delegate lookup, other), with its AND IT MUST (FAILED recorded in the DB)
  - R-PDS-010: every field filled per the outcome; null-snapshot cases; the scenario "Snapshot is what was rendered"
  - R-PDS-011: the summary log line
  - NFR-PDS-003: no address and no body in the application logs
- **Design refs:** §5.4, §7, DD-2, DD-5, DD-7, DD-11, DD-14; P-5, P-6, P-7, P-18, P-19, P-20
- **Scope:**
  - `src/domain/tools/broker/message.microservice.ts`: add `sendEmailConfirmed(message: EmailBody): Promise<void>`.
    - It builds the **same** `ConfigMessageSocketDto` as `sendEmail`, through a private helper shared by both methods.
    - It wraps the DTO with `RmqRecordBuilder(...).setOptions({ timeout: 30000 })` and awaits `firstValueFrom(this.client.emit('send', record))`.
    - `sendEmail` keeps its behavior byte for byte (same emitted object, still not awaited).
  - `D/pi-digest-delivery.service.ts`: `run(run, config)`, exactly as design §5.4, with one run-level try/catch, the per-PI catches, sequential sends, and no Bcc.
- **Tests:**
  - **`src/domain/tools/broker/message.microservice.spec.ts`** (new):
    - `sendEmail` emits the identical object as before (a snapshot of the argument taken pre-change and committed in this task).
    - `sendEmailConfirmed` emits an `RmqRecord` whose `data` equals that object and whose `options.timeout === 30000`.
    - It rejects when the emit observable errors.
  - **`D/pi-digest-delivery.service.spec.ts`**: fakes for `PiDigestService`, the renderer, the repos and `MessageMicroservice`. Assertions are on **the arguments** (`EmailBody`, the inserted rows), never only on call counts (KZ-001). Cases:
    - 3 PIs, the 2nd send rejects → 2 SENT and 1 FAILED, 3 rows, and the 3rd was sent.
    - Render `ok: false`.
    - Blank PI email → FAILED, no send, no `aggregateForPi` call.
    - TEST with test addresses → `to` = the test addresses, `cc: []`, `intended` = the real ones.
    - TEST with none → every PI FAILED, zero sends.
    - PROD → real recipients.
    - `aggregateAll` throws, template missing, delegate lookup throws → run FAILED, zero sends, zero rows.
    - `aggregateForPi` throws for one PI → FAILED with a null snapshot, the others SENT.
    - Mixed starts → one `aggregateAll` with `baseStart` and one `aggregateForPi` per exception.
    - First run → `defaultStart` by frequency.
    - A 90-day-old start is passed through.
    - `no_activity` PI → SENT.
    - A config mutation after run start → no effect.
    - A log insert that throws → logged, and the run continues.
    - The summary line.
    - The logger spy contains no `@` and no `<html`.
  - The snapshot re-render case: render `content_snapshot` of a SENT row again through the real renderer and child 2's real template file mirror → the same subject.
- **Falsifier:**
  - (a) Use `sendEmail` instead of `sendEmailConfirmed` → the "2nd send rejects" case red: no FAILED row, because nothing awaited the rejection.
  - (b) Drop the `TEST` redirect → the TEST case red (real address in `to`).
  - (c) Remove the run-level catch around the delegate lookup → the run-FAILED case red: the run stays RUNNING and the error escapes.
  - (d) Re-aggregate blank-email PIs → the "no `aggregateForPi` call" assertion red.
  - (e) Drop `timeout` from the record options → the message.microservice spec red.
- **Red run:** (a), (b), (c) and (d) `predicted — greenfield artifact (observed in T-04)`. (e) likewise. All five are quoted in `execution.md`.
- **Disqualifier:** a test that asserts `sendEmail` was "called" without inspecting its argument proves nothing for R-PDS-008 (KZ-001); it does not count.
- **Consumers:**
  - `MessageMicroservice`: 21 callers of `sendEmail`, unchanged. The suites that pin it are `capdev-bulk-notification.service.spec.ts`, `green-checks.service.spec.ts`, `reporting-feedback.service.spec.ts`, `result-oicr.service.spec.ts`, `function-handler.service.spec.ts`, `results.service.spec.ts`, and `test/results-ai-formalize-bulk.e2e-spec.ts`. All of them must stay green (they are part of this task's verification).
  - Child 1: `PiDigestService.aggregateAll/aggregateForPi`, `defaultPeriod`. Child 2: `PiDigestEmailRenderer.renderMany`. Consumed unchanged (P-15).
- **Review:** `full` (the email-sending path to real people).
- **Done when:**
  - [ ] Five reds are quoted.
  - [ ] The seven consumer suites listed above are green, quoted.
  - [ ] `npm test -- --silent` green; build and eslint exit 0.
- **Skills:** `nestjs-expert`, `tdd`, `error-handling-patterns`

---

### T-05 — Scheduler, `PiDigestCron`, module wiring, startup

- **Status:** [x] done · **Size:** M · **Dependencies:** T-04
- **Requirements covered:**
  - R-PDS-001: the scenario "Seeded state sends nothing" (the tick half: seeded config → no claim); "Enabled flag invalid or missing" (one error log per tick)
  - R-PDS-002: the 15-minute tick; the scenarios "Server down the whole day" (the startup warning, once, with both BUTs) and "Day set for a weekday that already passed" (tick level)
  - R-PDS-003: the guard runs before the claim (DD-13); "A run that failed to start is not retried" (tick level)
  - R-PDS-004: the scenario "Off" (no run, no payload, no email, no rows)
  - R-PDS-011: INTERRUPTED at startup (the sweep is invoked, 4 h, F-2)
- **Design refs:** §2, §2.1, §5.2, §5.3, DD-1, DD-9, DD-12; P-1, P-15, P-16
- **Scope:**
  - `D/pi-digest-scheduler.service.ts`: `tick(now)` and `onStartup(now)`, as design §5.2 and §5.3.
  - `src/domain/tools/cron-jobs/pi-digest.cron.ts`:
    - `@Cron('*/15 * * * *')` → `scheduler.tick(new Date())`.
    - `onApplicationBootstrap` → `scheduler.onStartup(new Date())`.
    - Both are wrapped so that an error is logged, never thrown (a failed startup check must not stop the app).
  - Wiring:
    - `M/pi-digest.module.ts`: add providers (the scheduler, the delivery service, the three repositories, `MessageMicroservice`) and `exports: [PiDigestEmailRenderer, PiDigestScheduler]`.
    - `cron.module.ts`: imports `PiDigestModule`; provider `PiDigestCron`.
- **Tests:**
  - **`D/pi-digest-scheduler.service.spec.ts`**: fakes. Cases:
    - Seeded config → no claim.
    - Invalid ENABLED → one error naming the key, no claim.
    - Enabled with a due slot → guard, then claim, then run, in that order.
    - Guard true → no claim.
    - Claim `null` → no run.
    - A Wednesday tick for MONDAY → nothing.
    - `onStartup`: the sweep is called with 4 h; the warning is logged once for a down-all-day slot, and not for an off-week or a pre-enable slot.
  - **`pi-digest.cron.spec.ts`**: a scheduler error is caught and logged.
  - **Module graph:**
    - `src/domain/tools/cron-jobs/cron.module.spec.ts` (new) asserts `Reflect.getMetadata('imports', CronModule)` contains `PiDigestModule` and that its providers contain `PiDigestCron`.
    - A `PiDigestModule` metadata assertion that its exports contain `PiDigestScheduler` (`src/CLAUDE.md` §4, KZ-017 shape).
  - **Boot:** `test/pi-digest.e2e-spec.ts` still passes (it boots the real module; P-15 consumer), quoted.
- **Falsifier:**
  - (a) Register `PiDigestCron` in `PiDigestModule` instead of `CronModule` → `cron.module.spec` red.
  - (b) Claim before the guard → the order assertion red.
  - (c) Let `onStartup` throw → the cron spec red.
  - (d) A sweep threshold of 2 h → the `onStartup` assertion red.
- **Red run:** `predicted — greenfield artifact (observed in T-05)`. Four reds are quoted.
- **Disqualifier:** green unit specs do not prove the cron fires in the real app; that is T-06's live run, which is the only evidence for P-1.
- **Consumers:**
  - `PiDigestModule`: `entities.module.ts:209`, `main.routes.ts:80,459`, `test/pi-digest.e2e-spec.ts`, and the microservice context through `EntitiesModule` (P-16).
  - `CronModule`: `app.module.ts:55`.
  - All must stay green; the e2e result is quoted.
- **Review:** `checklist` (wiring plus a thin orchestrator; the logic is in T-02 to T-04).
- **Done when:**
  - [ ] Four reds are quoted.
  - [ ] `npm run test:e2e -- pi-digest` green, quoted.
  - [ ] `npm test -- --silent` green; build and eslint exit 0.
- **Skills:** `nestjs-expert`, `tdd`

---

### T-07 — Manual send for one PI (amendment 2026-12-07)

- **Status:** [x] done · **Size:** M · **Dependencies:** T-05
- **Requirements covered:** R-PDS-012, every scenario; R-PDS-006 and R-PDS-008 on the manual path; NFR-PDS-003 on its log line
- **Design refs:** §4, §5.5, §8, DD-15, DD-17, DD-18, DD-19
- **Scope:**
  - `D/config/pi-digest-config.parser.ts`: add pure `parsePiDigestManualConfig({ frequency, testToEmail })` → `{ ok: true, frequency, testAddresses } | { ok: false, error: PiDigestConfigError }`. Same normalization as `parsePiDigestConfig`; `ENABLED` is not read.
  - `D/pi-digest-environment.ts` (new): `piDigestEnvironment(appConfig)`. `PiDigestScheduler.environment()` delegates to it; its behavior is unchanged.
  - `D/pi-digest-manual-send.service.ts` (new): `send(carnet, now)` exactly as design §5.5. It must not inject `PiDigestRunRepository` or `PiDigestDeliveryLogRepository`.
  - `M/dto/pi-digest-manual-send.dto.ts` (new) and the response shape in design §4.
  - `M/pi-digest.controller.ts`: `POST send`, its own `ValidationPipe({ whitelist, forbidNonWhitelisted })`, full Swagger.
  - `M/pi-digest.module.ts`: register the service.
- **Tests:**
  - Parser unit: `biweekly` / ` WEEKLY ` accepted; missing, blank and `monthly` rejected, naming `FREQUENCY` and the value; `ENABLED=false` not consulted.
  - `pi-digest-manual-send.service.spec.ts` with fakes. Assert on **arguments** (KZ-001):
    - the period passed to `aggregateForPi` is exactly `[now − 14d, now)` for biweekly and `[now − 7d, now)` for weekly;
    - the actual `EmailBody` in TEST (To = test addresses, CC `[]`) and in PROD (To = PI, CC = delegates);
    - TEST without a test address → 422 and zero sends;
    - blank PI email → 422, zero sends, no delegate lookup;
    - not a PI → 404 passes through; invalid FREQUENCY → 400;
    - send rejects → 502;
    - the logger spy has no `@` and no `<html`.
  - The service's constructor takes no run or delivery-log repository. This is a structural check, so also assert that the Nest testing module compiles with neither provider registered.
  - Controller e2e (`test/pi-digest*.e2e-spec.ts`, the existing preview suite's harness): 200 envelope; 400 on an empty body and on an extra field; 403 for a non-admin.
  - `pi-digest-scheduler.service.spec.ts` stays green after the environment extraction.
- **Falsifier:**
  - (a) Use `lastSentEndByCarnet` / the R-PDS-005 period instead of `defaultPeriod` → the exact-period assertion goes red.
  - (b) Drop the TEST redirect → the TEST `EmailBody` case goes red.
  - (c) Route through `parsePiDigestConfig` (which returns `disabled` when `ENABLED=false`) → the "ENABLED=false still sends" case goes red.
  - (d) Use `sendEmail` instead of `sendEmailConfirmed` → the 502 case goes red.
- **Red run:** (a)–(d) `predicted — greenfield artifact (observed in T-07)`, each quoted in `execution.md`.
- **Disqualifier:** a test that only checks that `sendEmailConfirmed` "was called" does not count for R-PDS-008 (KZ-001). The e2e suite boots against the DB named by its own config. If that is the shared Dev DB, it may run only the 400 and 403 paths, which write nothing. The 200 path stays at the unit level and in the T-06 HITL.
- **Consumers:** `PiDigestScheduler` (environment extraction, behavior unchanged); `PiDigestController` (`GET preview` unchanged).
- **Review:** `full` (it sends email to real people in Prod).
- **Done when:**
  - [x] Four reds are quoted.
  - [x] `npm test -- --silent` is green; the build and `npx eslint` exit 0.
  - [x] The e2e paths listed above are green.
  - [x] HITL: the owner calls the endpoint on Dev for one PI and confirms the inbox (it can fold into T-06). **Folded into T-06** (still owed there).
- **Skills:** `nestjs-expert`, `tdd`, `api-design-principles`, `error-handling-patterns`

---

### T-08 — Fix: HTML body in `socketFile`, test address optional (2026-12-07, Dev HITL finding)

- **Status:** [~] code done, waiting owner inbox check · **Size:** S · **Dependencies:** T-07
- **Requirements covered:** R-PDS-008 (amended), its "Test address empty outside Prod" scenario (amended), R-PDS-012 "Dev manual send" and "Email body"; DD-5 (amended), DD-20
- **Scope:**
  - `D/pi-digest-delivery.service.ts` and `D/pi-digest-manual-send.service.ts`: build `message: { socketFile: Buffer.from(html) }` with no `text`.
  - Remove the `no_test_address` failure path from both.
  - `D/recipients/pi-digest-recipients.ts` `buildRecipients`: non-Prod with ≥ 1 test address keeps today's behavior (redirect, empty CC); non-Prod with none returns `actual = intended`; Prod is unchanged.
  - Specs and e2e updated to match.
- **Tests:**
  - Assert the actual `EmailBody`. `message.socketFile` is a Buffer whose `toString()` equals the rendered HTML, and `message.text` is undefined, in both services (KZ-001).
  - `buildRecipients`: TEST with addresses → redirect; TEST with none → `actual` deep-equals `intended`; PROD → real.
  - Delivery: TEST with no address → SENT rows to the real recipients; the old "every PI FAILED" case is replaced.
  - Manual: TEST with no address → 200 with the real To and CC; the 422 case is removed.
- **Falsifier:**
  - (a) Put the HTML back in `text` → the body assertions go red in both specs.
  - (b) Restore the `no_test_address` failure → the empty-address cases go red.
- **Review:** `full`.
- **Done when:**
  - [x] Both reds are quoted.
  - [x] `npm test -- --silent`, the pi-digest e2e, the build and `npx eslint` are green.
  - [ ] The owner sees a non-empty body in the inbox (manual send on Dev).
- **Skills:** `nestjs-expert`, `tdd`

---

### T-06 — Dev HITL: a live run, measurements, full gates

- **Status:** [~] in progress · **Size:** M · **Dependencies:** T-05, and the owner has applied the T-01 migration on Dev (or the `dev` merge pipeline did)
- **Requirements covered:**
  - NFR-PDS-001: the pool connections measured during a live run (`SHOW PROCESSLIST` sampled every second; report the max), compared with DD-11 (≤ 8)
  - NFR-PDS-002: 3 timed full runs plus 3 timed `aggregateForPi` calls; report the spread
  - NFR-PDS-004: `MAX(LENGTH(content_snapshot))` and the total per run
  - R-PDS-008 live: the owner's inbox check, and no real PI address in `to_emails`/`cc_emails` (SQL quoted)
  - The P-1 live path (the cron actually fires), plus P-9, P-10 and P-11 settled
  - R-PDS-003 live: the second tick after the run → no new run row
- **Design refs:** §10 Dev row, §11 rollout
- **Steps** (the owner drives the Dev config; the agent only reads):
  1. The owner sets `TEST_TO_EMAIL`, the send day = today and the time = the next quarter hour, then enabled = `true`. Only one server with the digest enabled is running (§8).
  2. After the slot passes, take read-only queries:
     - `pi_digest_runs` (1 row, COMPLETED)
     - log counts by status
     - **With a test address configured:** `SELECT COUNT(*) FROM pi_digest_delivery_log WHERE JSON_SEARCH(to_emails, 'one', '%@cgiar.org') IS NOT NULL AND environment = 'TEST'`, expected **0** unless the test address itself is a CGIAR mailbox; if it is, compare to that exact address instead.
     - **With no test address (allowed since T-08):** the check becomes `to_emails = intended_to_emails` and `cc_emails = intended_cc_emails` for every SENT row, and the owner confirms that the mediator caught the emails.
  3. The owner checks the inbox: subjects, a sample body, no CC.
  4. Measurements as listed under *Requirements covered*.
  5. To repeat the timing runs: the owner moves the send time to the next quarter hour on another weekday, or the agent runs `PiDigestDeliveryService.run` through a one-off script against Dev **with the TEST redirect active**. That is an owner decision at the HITL.
  6. The owner sets enabled = `false` at the end.
  7. Full gates: `npm test -- --silent`, `npm run test:integration`, `npm run test:e2e -- pi-digest`, `npm run build`, `npx eslint src test`.
- **Falsifier:**
  - The step-2 recipient query is only evidence if the same query returns ≥ 1 when its pattern is aimed at `intended_to_emails` (proving the query can see a real address).
  - The timing is evidence only if the spread across the 3 runs is smaller than the gap to the 10-minute budget.
- **Red run:** the `intended_to_emails` count ≥ 1, quoted (it shows the query can go red).
- **Disqualifier:**
  - Timing taken while any delegated agent or another measurement is running (root `CLAUDE.md` §4.3) is void.
  - An inbox check quoted without the subjects it covered is not evidence (KZ-002).
- **Consumers:** n/a.
- **Review:** `checklist`.
- **Done when:**
  - [ ] Every measurement is quoted.
  - [ ] The owner's inbox confirmation is quoted verbatim.
  - [ ] P-9, P-10 and P-11 are settled in `design.md` §14.
  - [ ] All gates are green.
  - [ ] Digest enabled is back to `false`.
- **Skills:** `systematic-debugging` (only if something deviates)

---

## 3. Coverage closure (scenario and clause level)

| Requirement | Clause / scenario | Owner |
|---|---|---|
| R-PDS-001 | Parameter table and seeds | T-01 |
| R-PDS-001 | Seeded state sends nothing | T-01 (seed), T-05 (tick) |
| R-PDS-001 | Invalid value · BUT · AND IT MUST | T-02 |
| R-PDS-001 | Normalization · BUT | T-02 |
| R-PDS-001 | Enabled invalid or missing · BUT | T-02 (parse), T-05 (log, no claim) |
| R-PDS-002 | 15-min tick | T-05 |
| R-PDS-002 | Late window, before-slot, UTC fallback | T-02 |
| R-PDS-002 | Weekly on time · Down then back same day · DST (AND IT MUST) | T-02 |
| R-PDS-002 | Down whole day · both BUTs | T-02 (predicate), T-05 (startup) |
| R-PDS-002 | Biweekly · Send time changed · Moved earlier (BUT) | T-02 (window), T-03 (query) |
| R-PDS-002 | Weekday already passed | T-02, T-05 |
| R-PDS-003 | Two ticks · Two instances (AND IT MUST) · Not retried | T-03, T-05 |
| R-PDS-003 | Non-Prod on Prod DB (AND IT MUST) | T-03 |
| R-PDS-004 | Off | T-05 |
| R-PDS-004 | Switched off mid-run (AND IT MUST) | T-04 |
| R-PDS-005 | Consecutive · Failed doesn't move | T-03 (lookup), T-04 (use) |
| R-PDS-005 | First digest · Very old (BUT) · `end` = run instant | T-04 |
| R-PDS-006 | De-dup · PI not copied · no email · No delegates | T-02 |
| R-PDS-006 | Two projects | T-02 (de-dup), T-03 (query) |
| R-PDS-006 | Revoked · Inactive account | T-03 |
| R-PDS-006 | PI without email (BUT) | T-04 |
| R-PDS-007 | One row per PI · No-activity | T-04 |
| R-PDS-008 | Redirect rule · Prod | T-02, T-04 |
| R-PDS-008 | Dev run | T-04 (EmailBody), T-06 (live) |
| R-PDS-008 | Empty test address (BUT) | T-04 |
| R-PDS-009 | One PI fails · Render fails · Cannot start (AND IT MUST) | T-04 |
| R-PDS-010 | Columns | T-01 |
| R-PDS-010 | Row content · Snapshot re-render | T-04 |
| R-PDS-010 | Append-only (AND IT MUST) | T-03 |
| R-PDS-011 | Run columns | T-01 |
| R-PDS-011 | Conditional close · sweep | T-03 |
| R-PDS-011 | Startup interrupted | T-05 |
| R-PDS-011 | Summary log | T-04 |
| NFR-PDS-001 | EXPLAIN | T-01 |
| NFR-PDS-001 | Pool measured | T-06 |
| NFR-PDS-002 · 004 | | T-06 |
| NFR-PDS-003 | | T-04 |
| R-PDS-012 | Biweekly manual send · Scheduled unaffected · Dev manual send (BUT) · Rejected requests · Not an admin | T-07 |
| NFR-PDS-003 | Manual log line | T-07 |

**`skip-eligible` tasks:** none.

## 4. PR strategy

One branch for the whole epic (family decision, 2026-11-24). At about 2,800 LOC, the reviewer of the eventual PR should read in task order:
1. T-01 (schema)
2. T-02 (pure logic)
3. T-03 (repositories)
4. T-04 (sending)
5. T-05 (wiring)

The commits are per task, so the review can follow them one at a time.
