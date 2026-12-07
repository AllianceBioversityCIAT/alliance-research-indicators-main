# Design — PI Delegates / PI digest schedule and delivery

- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-schedule/`
- **Requirements:** [`requirements.md`](./requirements.md) (R-PDS-001 … 011, NFR-PDS-001 … 004)
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 3)
- **Depth:** Full · **Approval Mode:** gated
- **Judgment Day:** round 1 FAIL (both judges). Round-1 fix applied: C-1 … C-7, S-1 … S-12. Re-judgment 1: B PASS, A FAIL (R-A-1). Round-2 fix applied: R-A-1 … R-A-5, R-B-1 … R-B-5. See [`judgment.md`](./judgment.md)
- **Status:** draft. Judgment APPROVED (round 2); the post-judgment adjustment F-1 … F-6 was applied at the owner's request (2026-12-03), fixed but not re-judged
- **Last updated:** 2026-12-03

---

## Executive Summary

A new `PiDigestCron` is registered in the existing `CronModule`. Every 15 minutes it asks `PiDigestScheduler` (in `PiDigestModule`) whether a slot is due. A pure **slot resolver** answers, applying the weekly or biweekly cycle guard.

If a slot is due, the scheduler **claims** it by inserting a row into the new `pi_digest_runs` table. The table is unique on `(slot_at, environment)`, so only one claimer per environment wins. The winner runs `PiDigestDeliveryService`:
1. It reads the parameters once.
2. It works out each PI's period start from the new append-only `pi_digest_delivery_log`, counting only rows from the same environment.
3. It builds the payloads with child 1 and renders them with child 2.
4. It builds the recipients, redirecting outside Prod.
5. It sends PI by PI through an **awaited** emit. Each attempt writes one log row.

**What changes outside the new files:**
- `PiDigestModule` (child 1) gets new providers and exports.
- `MessageMicroservice` gets one additive method.
- `EnvAppConfigUtil` gets new public read methods, one per digest key.
- `AppConfigSubcategory` and `AppConfigField` get new members.
- Child 1's and child 2's logic, SQL and template are **not changed**.

---

## 1. Goals & non-goals

| Goals | Non-goals |
|---|---|
| R-PDS-001 … 011, NFR-PDS-001 … 004 | Retry or resend of Failed rows |
| At most one run per slot, environment and cycle | Typed parameter controls or narrower roles (OQ-3) |
| No change to child 1 or child 2 logic | Log retention |
| | Proof of inbox delivery (a broker that accepts and then drops a message is invisible) |

---

## 2. Architecture

```mermaid
flowchart TD
  T["PiDigestCron (CronModule)<br/>@Cron */15 · onApplicationBootstrap"] --> SCH["PiDigestScheduler (PiDigestModule)"]
  SCH --> C["config read (in PiDigestScheduler)<br/>5 params + timezone → pure parser"]
  C -->|disabled / invalid| X[stop: invalid logs an error]
  C --> S["resolveDueSlot (pure)"]
  S -->|none| X
  S --> G["cycle guard: runs.existsStartedSince(slot − 6d or 13d, env)"]
  G -->|run exists| X
  G --> CL["runs.claim(slot, env)<br/>INSERT, UNIQUE(slot_at, environment)"]
  CL -->|duplicate key| X
  CL --> D["PiDigestDeliveryService.run(run, config)"]
  D --> P["log.lastSentEndByCarnet(env)"]
  D --> A["PiDigestService (child 1)"]
  D --> R["PiDigestEmailRenderer.renderMany (child 2)"]
  D --> RC["recipientsRepo + buildRecipients (pure)"]
  D --> M["MessageMicroservice.sendEmailConfirmed (awaited)"]
  D --> L["log.insert one row per PI"]
  D --> CR["runs.close"]
```

### 2.1 Module wiring (judgment C-1, DD-12)

| Module | Change |
|---|---|
| `PiDigestModule` (`pi-digest.module.ts`, child 1's file) | **Adds providers:** `PiDigestScheduler`, `PiDigestDeliveryService`, `PiDigestRunRepository`, `PiDigestDeliveryLogRepository`, `PiDigestRecipientsRepository`, `MessageMicroservice` (provided per module, as in 5 other modules). **Adds export:** `PiDigestScheduler`. The existing providers and the controller are unchanged |
| `CronModule` | Imports `PiDigestModule`; adds the provider `PiDigestCron` |
| Global | `AppConfig` and `EnvAppConfigUtil` come from the `@Global` `GlobalUtilsModule`; nothing to import |

`PiDigestModule` is also loaded in the microservice context through `EntitiesModule` (P-16). That is harmless, because nothing in it is a `@Cron` or a startup hook; those live only in `PiDigestCron`, inside `CronModule` (P-1). The one cost is an extra broker client in that process, as with the other modules that provide `MessageMicroservice`.

---

## 3. Data model

### 3.1 `pi_digest_runs` (new; one row per claimed slot and environment)

| Column | Type | Notes |
|---|---|---|
| `pi_digest_run_id` | bigint PK auto | |
| `slot_at` | DATETIME(3) | The slot instant, **UTC** (DD-4) |
| `environment` | varchar(8) | `PROD` or `TEST`, from `ARI_IS_PRODUCTION` at claim time (DD-15) |
| `frequency` | varchar(16) | `weekly` / `biweekly`, as read at run start |
| `timezone` | varchar(64) | The IANA zone used |
| `started_at` | DATETIME(3) UTC | The run instant, which is every PI's `period_end` |
| `finished_at` | DATETIME(3) UTC, null | |
| `status` | varchar(16) | `RUNNING`, `COMPLETED`, `FAILED` or `INTERRUPTED` |
| `error_message` | text, null | |
| `pi_count`, `sent_count`, `failed_count` | int, null | |
| audit columns | `AuditableEntity` | `created_by` is null (no request user) |

- `UNIQUE KEY uq_pi_digest_runs_slot_env (slot_at, environment)`
- `KEY idx_pi_digest_runs_env_started (environment, started_at)`

### 3.2 `pi_digest_delivery_log` (new, append-only)

| Column | Type | Notes |
|---|---|---|
| `pi_digest_delivery_log_id` | bigint PK auto | |
| `pi_digest_run_id` | bigint FK to `pi_digest_runs` | |
| `environment` | varchar(8) | Copied from the run, so the period lookup needs no join |
| `carnet` | varchar(64) | |
| `sec_user_id` | bigint, null | |
| `period_start`, `period_end` | DATETIME(3) UTC | The PI's own R-PDS-005 period |
| `sent_at` | DATETIME(3) UTC | When the broker accepted it, or when it failed |
| `subject` | varchar(512), null | Null when rendering failed or never happened |
| `to_emails`, `cc_emails` | json | The addresses actually used: `[]` when no send was attempted; **the attempted addresses when the send was rejected or timed out** (amended at T-04, 2026-12-04: the DD-14 residual means such a message can still arrive, so the row records where it may have gone) |
| `intended_to_emails`, `intended_cc_emails` | json | The Prod recipients (`[]` when they could not be computed) |
| `status` | varchar(16) | `SENT` / `FAILED` |
| `error_message` | text, null | |
| `content_snapshot` | json, **null** | The payload for the PI's own period. **Null** when that payload could not be built: `aggregateForPi` threw, or the PI has a blank email and was not rebuilt (judgment C-5) |
| audit columns | `AuditableEntity` | |

- `KEY idx_pi_digest_delivery_log_env_carnet (environment, carnet, status, period_end)`
- `KEY idx_pi_digest_delivery_log_run (pi_digest_run_id)`

**Charset and collation:** `utf8mb4` / `utf8mb4_0900_ai_ci`, the same as the connection (P-14). No SQL joins these tables to legacy tables. **Corrected at T-03 (2026-12-04):** the legacy tables the recipients query joins (`sec_users`, `agresso_contracts`, `pi_delegates`) are themselves `utf8mb4_0900_ai_ci` on Dev and on scratch (P-8, probed), so no collation clash can arise today.

### 3.3 `app_config` rows (migration)

| Key | `simple_value` | category / subcategory / field |
|---|---|---|
| `EMAIL.PI_DIGEST.ENABLED` | `false` | `EMAIL` / `PI_DIGEST` / `ENABLED` |
| `EMAIL.PI_DIGEST.FREQUENCY` | `weekly` | … / `FREQUENCY` |
| `EMAIL.PI_DIGEST.SEND_DAY` | `MONDAY` | … / `SEND_DAY` |
| `EMAIL.PI_DIGEST.SEND_TIME` | `08:00` | … / `SEND_TIME` |
| `EMAIL.PI_DIGEST.TEST_TO_EMAIL` | `''` | … / `TEST_TO_EMAIL` |

- **Descriptions:** each `description` states the allowed values (send time in quarter hours) and that, outside Prod, the test address receives everything.
- **Inserts:** **parameterised** (`?` placeholders), as in migration `1786044600000`, because `orm.config` sets `namedPlaceholders` and the descriptions contain `:` text (judgment S-9, P-17).
- **Literal strings:** the migration writes literal strings, not enum imports (DD-8).

---

## 4. API surface

**Amendment 2026-12-07 (R-PDS-012):** one new endpoint on the existing `PiDigestController` (class-level `@Roles(SYSTEM_ADMIN)` + `RolesGuard`, unversioned):

```
POST /api/pi-digest/send
Body: { "carnet": "C12345" }          // PiDigestManualSendDto: trimmed, then @IsString @IsNotEmpty (whitespace-only = blank → 400), whitelist + forbidNonWhitelisted
200 → ServerResponseDto<{
  carnet, environment: 'PROD'|'TEST', frequency: 'weekly'|'biweekly',
  period: { start, end },             // ISO UTC
  subject, to: string[], cc: string[] // actual recipients (after the TEST redirect)
}>
400 blank carnet · invalid FREQUENCY   404 not a PI   422 PI without email   502 send not confirmed   (TEST-without-address 422 removed, T-08)
500 a render failure (e.g. missing template) passes through unchanged; nothing is sent (accepted at T-07 review, 2026-12-07)
```

Swagger: `@ApiOperation`, `@ApiBody`, `@ApiOkResponse` (root `CLAUDE.md` §4.1).

---

## 5. Workflows & business rules

### 5.1 Configuration (read by `PiDigestScheduler` through the pure `parsePiDigestConfig`, judgment S-4, S-7)

> **Amended at T-05 (2026-12-04):** there is no separate `PiDigestConfigReader` provider. The scheduler reads the raw values through `EnvAppConfigUtil` and calls the pure parser (T-02); the task scope in `tasks.md` T-05 never listed the reader.

**Reading the rows:**
- New **public** methods on `EnvAppConfigUtil`, one per key, built on the private `tryGetConfig`. That method never throws and never logs (`env-app-config.util.ts:79-99`).
- A missing row and an `is_active = 0` row both read as **missing**.

**Validation**, after a trim and a case-insensitive comparison:

| Parameter | Valid values |
|---|---|
| enabled | `true` / `false` |
| frequency | `weekly` / `biweekly` |
| day | `MONDAY`…`FRIDAY` |
| time | `^([01]\d\|2[0-3]):(00\|15\|30\|45)$` |
| test address | comma-separated, each part trimmed; blanks dropped. Validation of its format is not required |

**Outcomes:**

| State | Behavior |
|---|---|
| enabled `false` | Not running. No log line |
| enabled missing or invalid | Not running. **One error log per tick** naming the key and the value (R-PDS-001) |
| enabled `true` and any other value missing or invalid | Not running. One error per tick naming each key and value |

**Timezone:** read from the `date-format` row, `json_value.timezone.iana`, and checked by `Intl.DateTimeFormat`. When it is missing or invalid, the reader uses UTC and logs a warning once per tick.

### 5.2 Tick (`PiDigestCron.tick` → `PiDigestScheduler.tick(now)`)

1. **Config:** `config = parsePiDigestConfig(<the raw reads>)`, read inside the scheduler (§5.1). If it is not ok, stop.
2. **Slot:** `slot = resolveDueSlot(now, config)`. This is pure:
   - Take today's date and ISO weekday in the zone. If the weekday ≠ the send day, return none.
   - Otherwise `slot = fromZonedTime('<date>T<HH:mm>:00', zone)`. Due iff `now + 1 s ≥ slot`. The 1-second tolerance lets a tick that fires a few milliseconds early still count; the weekday and date are taken from that same adjusted instant (F-1).
   - Send times are quarter hours, so the tick at `HH:mm` **is** the slot's first chance (S-1). The late window, the same calendar day, holds by construction.
3. **Cycle guard (C-2, R-A-1):** `runs.existsStartedSince(slot − N days, env)`, where `slot − N days` is computed in **calendar days in the zone** (same local time, N dates earlier, then converted to UTC), never as a fixed number of hours (F-5), with N = 6 for weekly and 13 for biweekly. The window is open-ended: **any run of `env` that started at or after `slot − N days`, including after the slot itself**, of any status, blocks. So moving the send time earlier on a day that already ran sends nothing. If one exists, stop.
4. **Claim:** `runs.claim(slot, env, config, now)` → INSERT a `RUNNING` row. A duplicate key → stop silently.
5. **Run:** `delivery.run(run, config)`, awaited inside the tick.

### 5.3 Startup (`PiDigestCron.onApplicationBootstrap` → `PiDigestScheduler.onStartup(now)`)

1. **Interrupted runs (S-8):** close every `RUNNING` row of this environment with `started_at` older than **4 hours** → `INTERRUPTED`, `finished_at = now`, with `WHERE status = 'RUNNING'`. This is the run row's closing-field update, which is allowed. Log rows are untouched. The worst legitimate run is a full broker outage: 304 PIs × the 30 s send timeout ≈ 2 h 32 min, below the 4 h threshold (F-2).
2. **Missed slot (C-7, DD-9):** compute the most recent past slot for the current config. Warn **once per startup**, naming the slot, only if **all** of these hold. It is a heuristic: a restart repeats the line, and a send day or time changed after the slot can produce a false line. Both are accepted (R-B-4):
   - the slot is outside its late window;
   - it has no run row;
   - the cycle guard would have let it run;
   - the enabled row's `updated_at` is before the slot.

### 5.4 Run (`PiDigestDeliveryService.run`)

The whole body is inside **one run-level try/catch**. Any throw that escapes a per-PI catch closes the run as `FAILED` with the error, logs it, and stops (C-3, R-PDS-009). That includes steps 1–5 and a failure in `runs.close`, which is then logged only. **Every** `runs.close` (COMPLETED or FAILED) updates `WHERE status = 'RUNNING'` (F-4).

1. **`end`** = `run.started_at`; `env` = `run.environment`.
2. **Starts:**
   - `lastSent = log.lastSentEndByCarnet(env)` (max `period_end` among `SENT` rows of `env`).
   - `defaultStart = defaultPeriod(frequency, end).start` (child 1).
   - **`baseStart`** (C-6, DD-2) = the `started_at` of the most recent run of `env` that wrote at least one `SENT` row; `defaultStart` if there is none. In steady state that is every returning PI's own start.
3. **Aggregate:**
   - `all = aggregateAll({ start: baseStart, end })`.
   - For each PI in `all`, its own start is `lastSent[carnet] ?? defaultStart`.
   - When the own start differs from `baseStart`:
     - **Blank `pi.email`** in the `all` payload → no rebuild. A FAILED row is written in step 6 with snapshot null (bounds the permanent-failure path).
     - Otherwise → `aggregateForPi(carnet, { start: own, end })`, sequentially. A throw → FAILED row with that error and a null snapshot.
4. **Render:** `renderMany(payloads)`. If it throws (missing template) → the run-level catch.
5. **Recipients:**
   - `recipientsRepo.activeDelegateEmailsByCarnet(carnets)`: one query joining `pi_delegates.is_active = 1`, `agresso_contracts.is_active = 1` with `projectLeadId IN (carnets)`, and `sec_users.is_active = 1` (DD-10).
   - `buildRecipients(pi.email, delegates, env, testAddresses)` (pure): normalized de-duplication; blanks dropped; PI removed from CC; returns `{ intended, actual }`. With `env = TEST`, `actual = { to: testAddresses, cc: [] }`.
6. **Per PI, in carnet order**, each inside its own try/catch:

   | Condition | Row |
   |---|---|
   | Aggregation failed (step 3) | FAILED, that error |
   | Render `ok: false` | FAILED, render error |
   | `pi.email` blank | FAILED, *PI has no email address* |
   | `TEST` and no test address | ~~FAILED, *no test address configured*~~ → sent to the real recipients, intercepted by the non-Prod mediator (T-08, DD-5 amended) |
   | Otherwise: `await sendEmailConfirmed(...)`, with no Bcc (OQ-6) | SENT; a rejection **or a timeout (30 s)** → FAILED with the error |

   The row is inserted **after** the outcome. A failed insert is logged as an error naming the carnet and the outcome, and the run continues (DD-7). That leaves the accepted overlap risk (C-4, requirements R-PDS-005 note).
7. **Close:** `runs.close(run, COMPLETED, counts)` with `WHERE status = 'RUNNING'`, then the summary log line. If the close affects zero rows (the run was swept as interrupted), log a warning and keep the `INTERRUPTED` status (R-B-1).

---

### 5.5 Manual send (`PiDigestManualSendService.send(carnet, now)`, R-PDS-012)

1. Read `FREQUENCY` and `TEST_TO_EMAIL` through `EnvAppConfigUtil`. A new pure `parsePiDigestManualConfig` in `config/pi-digest-config.parser.ts` validates `FREQUENCY` with the same normalization as R-PDS-001 and reuses `splitTestAddresses`. It ignores `ENABLED`, `SEND_DAY` and `SEND_TIME` (DD-17). Invalid → `BadRequestException` naming the key and value.
2. Environment: the same rule as the scheduler (DD-15). Extract it to `delivery/pi-digest-environment.ts` and use it from both, so the rule cannot drift.
3. Period = `defaultPeriod(frequency, now)` (DD-18).
4. `PiDigestService.aggregateForPi(carnet, period)`; its `NotFoundException` passes through as 404.
5. Blank PI email → 422 before any delegate lookup or send.
6. ~~Non-Prod with no test address → 422~~ Removed at T-08: non-Prod with no test address sends to the real recipients and the mediator intercepts it (DD-5 amended).
7. `activeDelegateEmailsByCarnet([carnet])` → `buildRecipients` → `renderer.render(payload)` → `MessageMicroservice.sendEmailConfirmed`. A rejection or timeout → 502 (`BadGatewayException`).
8. No write to `pi_digest_runs` or `pi_digest_delivery_log` (DD-19). One application log line, `pi-digest manual send carnet=<c> env=<e> outcome=<sent|failed> reason=<code>`, with no address and no body (NFR-PDS-003).

---

## 6. Frontend impact

None.

## 7. Integration impact

| System | Impact |
|---|---|
| Message microservice | About 300 awaited emits per Prod run, sequential. The new `sendEmailConfirmed` emits **the same message data** as `sendEmail` (pattern `send`), wrapped in an `RmqRecord` whose options carry `timeout: 30000`, and awaits `firstValueFrom(client.emit(...))` (DD-14). The RMQ client resolves only in the `sendToQueue` callback, which waits for a reconnect during an outage (P-19). The record's `timeout` makes `ChannelWrapper` **drop** the still-queued message and reject (P-20), so a timed-out send is not published later (F-3). `emitToPattern` is not reused, because it `JSON.stringify`s the message (P-18) |
| CI/CD | The Dev pipeline runs `migration:execute` on deploy (root `CLAUDE.md` K-015 correction). The digest is seeded off |

## 8. Security & authorization

- **Parameters:** editing remains SYSTEM_ADMIN + TECHNICAL_SUPPORT (OQ-3).
- **Manual send (amendment 2026-12-07):** `POST /api/pi-digest/send` is SYSTEM_ADMIN only, through the controller's class-level guard. It returns the actual recipients to that admin; it never logs them. Outside Prod it reaches the test address when one is configured, otherwise the real recipients through the non-Prod mediator (R-PDS-008 as amended at T-08).
- **Log contents:** the log holds addresses and payloads, and no endpoint exposes it.
- **Environment decision:** `AppConfig.ARI_IS_PRODUCTION === true` → `PROD`; anything else → `TEST` (fail-safe). The value is stored on the run, and `TEST` runs never consume a Prod slot or move a Prod period (DD-15, S-3).
- **Shared Dev database:** every developer's native server is `TEST` and competes for the same Dev slot. Whichever wins sends to the shared test address. At the HITL, the owner keeps only one server running with the digest enabled, or accepts that the winner may be a local process (P-9).

## 9. Observability

- **Run summary line:** `pi-digest run env=<e> slot=<iso> pis=<n> sent=<n> failed=<n> ms=<n>`.
- **Errors:** a run-level error; a per-PI failure as `carnet=<c> reason=<code>`, with no addresses and no body (NFR-PDS-003).
- **Config:** a config error per tick; a timezone fallback warning per tick.
- **Startup:** the missed-slot warning; one line per startup giving the count and environment of the runs closed as interrupted (written only when at least one run was closed). **Amended at T-05 (2026-12-04):** the earlier text asked for one line per run. Each swept run is recoverable from `pi_digest_runs` (`status = INTERRUPTED`, `finished_at` = the startup instant), so per-run lines add no evidence, and they would need T-03's `sweepInterrupted` to return ids.

## 10. Testing strategy

| Level | What | Requirements |
|---|---|---|
| Unit (pure) | Config parsing, including invalid or missing ENABLED and `08:10`. `resolveDueSlot` in Europe/Paris and UTC, with the **Monday** slots on each side of the DST changes (2026-03-23 vs 2026-03-30, 2026-10-19 vs 2026-10-26) (S-10), and a tick that fires 5 ms early at 23:45, which must be due (R-A-5, F-1). The cycle-guard boundary in calendar days across the DST weeks (F-5). Cycle-guard window arithmetic, including a run that started **after** the new slot (R-A-1). `buildRecipients` | R-PDS-001, 002, 006, 008 |
| Unit (service, fakes) | Run flow asserting the actual `EmailBody` objects (KZ-001). Failure isolation. A delegate-query throw → run FAILED (C-3). Rejected emit → FAILED and no SENT (S-2). Missing template → run FAILED. `baseStart` selection and the exception path. Blank email → no rebuild | R-PDS-004, 005, 007, 008, 009, 011 |
| Unit (broker) | `sendEmailConfirmed`: same message object as `sendEmail`; rejects when the client's emit observable errors; passes `timeout: 30000` in the record options (assert the argument handed to the client, KZ-001) | R-PDS-009 |
| Integration (scratch MySQL) | Two concurrent claims → one row. Same slot, two environments → two rows. Cycle guard across statuses and for a run started after the slot. `runs.close` after a sweep affects zero rows. `lastSentEndByCarnet` ignores FAILED and other environments. The delegate query (revoked, inactive user, two projects, inactive contract). Append-only across two runs. DATETIME UTC round-trip under a non-UTC `TZ`. Interrupted sweep | R-PDS-003, 005, 006, 010, 011 |
| Migration | Run on scratch; `SHOW CREATE TABLE` shows the unique key, the collation and the nullable snapshot | R-PDS-003, 010 |
| Dev (HITL, owner) | EXPLAIN of child 1's queries (first step of T-01, read-only). 3 timed full runs plus 3 timed `aggregateForPi` calls. Pool usage during the run (`SHOW PROCESSLIST` count). `MAX(LENGTH(content_snapshot))`. Inbox check. P-9 and P-10 | NFR-PDS-001, 002, 004; R-PDS-008 |

## 11. Rollout

1. Merge to `dev`. The pipeline applies the migration, with the digest off.
2. On Dev, the owner sets the test address, a send day and a quarter-hour time just ahead, and enabled = `true`, then checks the inbox and both tables.
3. **Prod:** only after child 2's OQ-E2 sign-off. The owner applies the migration there.
4. **Rollback:** set enabled = `false`.

---

## 12. Design decisions log

| DD | Decision | Rejected alternative | Requirement |
|---|---|---|---|
| DD-1 | A static `@Cron('*/15 * * * *')` that computes the due slot | `SchedulerRegistry` dynamic job: no config-change hook; cannot express biweekly | R-PDS-002 |
| DD-2 | **Base-start grouping:** one `aggregateAll` from the start of the last run that sent anything, then `aggregateForPi` only for PIs whose own start differs (new, previously failed, or after a crash), except PIs with a blank email. The worst case is measured at the HITL | One `aggregateForPi` per PI (about 304 calls, each running the full-scan `load`); a carnet-list scope in child 1 (changes archived SQL) | R-PDS-005, NFR-PDS-002 |
| DD-3 | The claim is an INSERT on `UNIQUE(slot_at, environment)` | `GET_LOCK` (session-bound); in-memory flag | R-PDS-003 |
| DD-4 | Every **explicit** DATETIME column of the two new tables holds UTC, written and read by the repository as explicit UTC strings. The `AuditableEntity` timestamp columns are left to TypeORM and never used for logic (S-11) | TypeORM `Date` round-trip (`local`, P-4) | R-PDS-005, 010 |
| DD-5 | Outside Prod, STAR replaces To and empties CC itself **when a test address is configured**, and always stores the intended recipients. **Amended 2026-12-07 (T-08):** with no test address it sends to the real recipients and relies on the non-Prod mediator. The owner confirmed that the mediator delivers every non-Prod email to the owner; this settles P-10 | Fail every PI when the address is empty (original DD-5). The owner removed it because the mediator already covers non-Prod | R-PDS-008 |
| DD-20 | The HTML body travels as `message.socketFile: Buffer.from(html)` with `text` unset, like every `MessageMicroservice` caller (`capdev-bulk-notification.service.ts:510-513`). Found at the Dev HITL: `message.text` arrived empty | `message.text` (T-04 and T-07 as shipped) | R-PDS-008, R-PDS-012 |
| DD-6 | A missed slot is never sent on a later day | Catch-up: a stale and surprising email | R-PDS-002 |
| DD-7 | A failed log insert does not stop the run; it is logged with the carnet and the outcome. The overlap it can cause is an accepted risk (C-4) | A PENDING row before the emit, closed afterwards: breaks append-only for log rows and still leaves a window between emit and update | R-PDS-009 |
| DD-8 | The migration uses string literals; the runtime uses the new enum members | Enum imports in the migration | R-PDS-001 |
| DD-9 | The missed-slot warning is logged once at startup, only for a slot that would have run (C-7) | A periodic check | R-PDS-002 |
| DD-10 | CC excludes delegates with an inactive STAR account | Include them | R-PDS-006 |
| DD-11 | Sends are sequential. The only parallelism is child 1's 7-query `Promise.all`, so a run holds at most **7 pool connections**, plus 1 for the run's own queries between aggregations. Measured at the HITL | Parallel sends | NFR-PDS-001 |
| DD-12 | The delivery providers live in `PiDigestModule` (child 1's module file gains providers and one export). The cron and the startup hook live in `PiDigestCron` inside `CronModule` (C-1) | Exporting `PiDigestService` and building delivery in `CronModule`: scatters the feature across two modules | — |
| DD-13 | The cycle guard (any run of the environment started since `slot − 6` or `− 13` days, of any status, including after the slot) is checked **before** the claim (C-2, R-A-1) | Per-slot only: a config change could send twice in one week | R-PDS-002, 003 |
| DD-14 | A new `MessageMicroservice.sendEmailConfirmed` awaits the emit with a **30-second timeout carried as the RMQ record option**, so `ChannelWrapper` drops the queued message and rejects. A rejected or timed-out emit is FAILED, does not move the period, and is not delivered later. `sendEmail` and its 21 callers are unchanged (S-2, R-A-2, F-3). **Residual (accepted, joins C-4):** a message already written to the broker but not yet confirmed when the timeout fires is removed from tracking, not unpublished, so it can still arrive under a FAILED row | An RxJS `timeout` alone: it only unsubscribes, and the queued message is published on reconnect under a FAILED row (F-3) |
| DD-15 | `environment` on run and log rows; the claim key, cycle guard and period lookup are all scoped by it (S-3) | Environment-blind state: a non-Prod process on the Prod DB would steal the Prod slot and move real PIs' periods | R-PDS-003, 005, 008 |
| DD-16 | Quarter-hour send times, matching the `*/15` tick (S-1) | Any minute plus a "last tick catches up" rule | R-PDS-001 |
| DD-17 | The manual send works with `ENABLED=false` and validates only `FREQUENCY` (owner, 2026-12-07) | Require `ENABLED=true`: blocks testing before the cron is armed | R-PDS-012 |
| DD-18 | The manual period is the fixed `defaultPeriod(frequency, now)`, not the PI's R-PDS-005 period | Since the PI's last Sent row: unpredictable for a test, and empty for every PI right after a run | R-PDS-012 |
| DD-19 | The manual send writes no run row and no log row (owner, 2026-12-07) | A run row would trip the 6/13-day cycle guard and block the slot for every PI; a Sent log row would move the PI's next scheduled period; a `MANUAL` trigger column needs a migration | R-PDS-012 |

**Reversion challenge (Step 2.3):** no DD removes, disables or inverts shipped behavior. `sendEmailConfirmed` is added beside `sendEmail`. `PiDigestModule` gains providers and loses none.

## 13. Budget (tripwire)

| Measure | Estimate |
|---|---|
| Tasks | 5 (re-counted at Phase 3: **6**, because the services and the wiring were split into T-04 and T-05; same LOC, +1 review round) |
| LOC | ≈ 2,800: about 950 production + migration, about 1,850 tests (round 1 adds the environment scope, the cycle guard, the startup sweep and the awaited emit) |
| Review rounds | ≈ 9 |
| **Amendment 2026-12-07 (T-07)** | +1 task, ≈ +450 LOC (≈ 130 production, ≈ 320 tests), +1–2 rounds. Running budget after T-05 was 5,118 of ≈ 5,200 approved, so T-07 needs a re-estimate to **≈ 5,650 LOC / 12 rounds** (owner approval at the T-07 tripwire). |

## 14. Premise Ledger

**Count:** 20 rows; 16 verified, 4 `UNVERIFIED` (0 High, 4 Low).
**Blast-radius triggers:**
- `shared-state` fires: new members in a shared enum, and `PiDigestModule` loaded in two app contexts → P-13, P-16.
- `consumer` fires: `MessageMicroservice` and `PiDigestModule` change; child 1/2 symbols consumed → P-15, P-18.
- `live-path` fires: "the slot time passes" → P-1.

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
|---|---|---|---|---|---|---|
| P-1 | A `@Cron` runs only in the HTTP app. Chain: `main.ts` `NestFactory.create(AppModule)` → `app.module.ts:55` imports `CronModule` → `cron.module.ts:13` `ScheduleModule.forRoot`. `AppMicroserviceModule` imports neither | live-path | `grep -n "CronModule\|ScheduleModule" -r src --include='*.module.ts'` → `app.module.ts:33,55`, `cron.module.ts:2,13,19`; `grep -n "Cron\|Schedule" src/app-microservice.module.ts` → 0 hits (both judges confirmed) | 570833488 | The cron fires twice, or never (High → T-05) | — |
| P-2 | The server has no reader of `date-format` today | existence | `grep -rn "date-format" server/researchindicators/src --include='*.ts' \| grep -v "spec\|migrations"` → 0 hits | 570833488 | Reuse it (Low) | — |
| P-3 | `date-format.json_value.timezone.iana` is `Europe/Paris` on Dev and Prod | data-env | Seed `1772567839059-insertDateConfig.ts:12-14` only | — | Slots at another hour; UTC fallback (Low) | **UNVERIFIED — confirm at source before relying on it.** T-01 first step: read-only Dev query |
| P-4 | The app DataSource sets no `timezone` (TypeORM `local`) | data-env | `orm.config.ts:42-62`, no `timezone` key (both judges) | 570833488 | DD-4 still holds (Low) | — |
| P-5 | `aggregateAll` takes one period; `aggregateForPi` throws `NotFoundException` for a non-PI | location | `pi-digest.service.ts:29-60` (throw at :40-42) | 570833488 | DD-2 changes (Low) | — |
| P-6 | `renderMany` isolates per-payload failures; a missing template throws first | location | `pi-digest-email.renderer.ts:57-77,87-94` | 570833488 | The run wraps the renders itself (Low) | — |
| P-7 | `sendEmail` calls `this.client.emit('send', object)` without awaiting it | location | `message.microservice.ts:24-47`, emit at :45 | 570833488 | Already awaited → DD-14 is unnecessary (Low) | — |
| P-8 | `pi_delegates(project_id = agreement_id, delegate_user_id, is_active)`; `sec_users(email NOT NULL, is_active)`. **Corrected at T-03 (2026-12-04):** the `utf8mb3` collation claim was stale; `information_schema.TABLES` on Dev (read-only) shows `sec_users`, `agresso_contracts` and `pi_delegates` all `utf8mb4_0900_ai_ci`, and the T-03 recipients query ran clean on Dev | location | `pi-delegates.repository.ts:358-363`; `pi-digest.repository.ts:214-217`; `baseline.sql:4472,4476,4484`; Dev `information_schema` probe (T-03 execution.md) | 570833488 | The T-03 query changes (Low) | — |
| P-9 | How many Prod and Dev server processes run against each database | data-env | `docs/infrastructure.md:276` (OI-1 open) | — | Any number is safe by DD-3/DD-15; on Dev it decides who sends (Low) | **UNVERIFIED — confirm at source before relying on it.** Owner, at the T-05 HITL |
| P-10 | Whether the message microservice redirects non-Prod mail by `environment` | data-env | `message.microservice.ts:28` forwards `ARI_MIS_ENV`; the behavior is outside the repo | — | Irrelevant to correctness (DD-5) (Low) | **UNVERIFIED — confirm at source before relying on it.** Owner, at the T-05 HITL |
| P-11 | The largest payload is small enough that per-run growth does not matter | data-env | Not measured | — | Trim the snapshot (Low) | **UNVERIFIED — confirm at source before relying on it.** T-05 HITL: `MAX(LENGTH(content_snapshot))` |
| P-12 | `date-fns-tz` 3.2.0 is installed and used | other | `package-lock.json:7232-7233`; used in `green-checks.repository.ts:13`, `reporting-feedback.service.ts:7` | 570833488 | Add the dependency (Low) | — |
| P-13 | `AppConfigSubcategory` and `AppConfigField` are read by `EnvAppConfigUtil` and one migration; nothing iterates over their values | shared-state | `grep -rln "AppConfigSubcategory\|AppConfigField" server client --include='*.ts'` → 3 files; `grep -rn "Object.values(AppConfig\|keys(AppConfig" src` → 0 | 570833488 | Check the iterator (Low) | — |
| P-14 | The connection charset is `utf8mb4_0900_ai_ci` | data-env | `orm.config.ts:60` | 570833488 | Only a join would care (Low) | — |
| P-15 | `PiDigestModule` provides `PiDigestService`, `PiDigestRepository` and `PiDigestEmailRenderer`, and exports only the renderer. The new providers placed **inside** it inject them without an export change. Its other consumers are `EntitiesModule` and the controller | consumer | `pi-digest.module.ts:12-16` (re-read in round 1; both judges); codegraph callers of `PiDigestService`: controller, module, specs; `PiDigestModule` is also referenced by `main.routes.ts:80,459` (RouterModule, Judge A re-judgment) | 570833488 | DD-12 changes (Low) | — |
| P-16 | `PiDigestModule` is loaded in the microservice context too, through `EntitiesModule` | shared-state | `app-microservice.module.ts:19-28` imports `EntitiesModule` (Judge A, round 1); `entities.module.ts` registers `PiDigestModule` (child 1 archive §6) | 570833488 | No effect: no cron or hook lives in `PiDigestModule` (Low) | — |
| P-17 | `orm.config` sets `namedPlaceholders`; the existing app_config seed uses `?` parameters. **Corrected at T-01 (2026-12-04):** a `:` inside a quoted literal does **not** trigger the named-placeholder conversion: mysql2 `_resolveNamedPlaceholders` returns early for array values, and `named-placeholders` skips quoted strings. The parameterised inserts stay (convention, and they are safe), but the `Named query contains placeholders` throw is not reachable from quoted description text; T-01's migration spec guards the convention instead | data-env | `orm.config.ts:59` (Judge B); `1786044600000-insertCapdevBulkNotificationConfig.ts:24-33`; `node_modules/mysql2/lib/base/connection.js:541-555` (T-01) | 570833488 | No constraint on literals (Low) | — |
| P-18 | `emitToPattern` awaits with `firstValueFrom` but `JSON.stringify`s the message, so it cannot carry `sendEmail`'s object payload unchanged. `client` is `protected` in `BrokerConnectionBase` | consumer | `broker-base.connection.ts:12,28-42` (re-read in round 1) | 570833488 | Reuse `emitToPattern` (Low) | — |
| P-19 | The RMQ client's `dispatchEvent` returns a Promise that settles only in the `sendToQueue` callback, so during a connection outage an awaited emit waits rather than rejecting | location | `node_modules/@nestjs/microservices/client/client-rmq.js:176-184` (`@nestjs/microservices` 10.4.15), re-read in round 2 | 68ab6edc7 | If it rejected promptly, the timeout would be redundant but harmless (Low) | — |
| P-20 | `amqp-connection-manager`'s `ChannelWrapper.sendToQueue` takes a per-message `timeout` option; when it fires, the message is removed from the pending queue (or from the unconfirmed list) and the promise rejects with `timeout`. Nest's `RmqRecordSerializer` passes `record.options` through to `sendToQueue` | location | `node_modules/amqp-connection-manager/dist/cjs/ChannelWrapper.js:172-204` (4.1.14); `node_modules/@nestjs/microservices/serializers/rmq-record.serializer.js:15`; `client-rmq.js:177-183` spreads the options | bd45eb81d | Without it, a timed-out message is published later (F-3): the FAILED row would sit on a delivered email (Low) | — |

Hand-off: P-3 (T-01), and P-9, P-10 and P-11 (T-05 HITL), are each settled as the first step of their task. The consumers in P-15, P-16 and P-18 go into the `Consumers` fields of T-01 (`PiDigestModule` wiring) and T-04 (`MessageMicroservice`).
