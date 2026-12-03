# Design — PI Delegates / PI digest schedule and delivery

- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-schedule/`
- **Requirements:** [`requirements.md`](./requirements.md) (R-PDS-001 … 011, NFR-PDS-001 … 004)
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 3)
- **Depth:** Full · **Approval Mode:** gated
- **Status:** draft
- **Last updated:** 2026-12-03

---

## Executive Summary

A new `PiDigestCron` is registered in the existing `CronModule`. Every 15 minutes it asks a pure **slot resolver** whether a slot is due. If one is, it **claims** the slot by inserting a row into the new `pi_digest_runs` table; a unique key on the slot means only one claimer wins.

The winner runs `PiDigestDeliveryService`:
1. It reads the parameters once.
2. It works out each PI's period start from the new `pi_digest_delivery_log`.
3. It builds the payloads with child 1, grouped so that PIs sharing a start share one call.
4. It renders them with child 2's `renderMany`.
5. It builds recipients, redirecting outside Prod.
6. It sends PI by PI. Each attempt writes one log row, and nothing is ever updated except the run row's closing fields.

Children 1 and 2, `MessageMicroservice` and the STAR Parameters page are **not changed**.

---

## 1. Goals & non-goals

| Goals | Non-goals |
|---|---|
| R-PDS-001 … 011, NFR-PDS-001 … 004 | Retry or resend of Failed rows |
| No double send under any number of instances | Typed parameter controls or narrower roles (OQ-3) |
| No change to children 1 and 2 | Retention of the log |
| | Delivery confirmation (the broker gives none) |

---

## 2. Architecture

```mermaid
flowchart TD
  T["PiDigestCron @Cron every 15 min<br/>(CronModule)"] --> C["PiDigestConfigReader<br/>read + validate 5 params + timezone"]
  C -->|disabled / invalid| X[log, stop]
  C --> S["resolveDueSlot (pure)<br/>date-fns-tz"]
  S -->|none| X
  S --> B["biweekly check<br/>runs.lastStartedBefore(slot)"]
  B --> CL["runs.claim(slot)<br/>INSERT, unique slot_at"]
  CL -->|duplicate key| X
  CL --> D["PiDigestDeliveryService.run(run, config)"]
  D --> P["log.lastSentEnd per carnet"]
  D --> A["PiDigestService (child 1)<br/>aggregateAll / aggregateForPi"]
  D --> R["PiDigestEmailRenderer.renderMany (child 2)"]
  D --> RC["recipients: delegates query + buildRecipients (pure)"]
  D --> M["MessageMicroservice.sendEmail"]
  D --> L["log.insert one row per PI"]
  D --> CR["runs.close(counts, outcome)"]
```

**Where the cron lives (P-1):** `ScheduleModule.forRoot` is registered only in `CronModule`, and `AppMicroserviceModule` does not import it. So the cron class goes into `CronModule.providers`, and `CronModule` imports `PiDigestModule`. This follows `SyncProcessLogCron`, which imports `SyncProcessLogModule`.

---

## 3. Data model

### 3.1 `pi_digest_runs` (new, one row per claimed slot)

| Column | Type | Notes |
|---|---|---|
| `pi_digest_run_id` | bigint PK auto | |
| `slot_at` | DATETIME(3), **UNIQUE** | The slot instant, **UTC** (DD-4) |
| `frequency` | varchar(16) | `weekly` / `biweekly`, as read at run start |
| `timezone` | varchar(64) | The IANA zone used |
| `started_at` | DATETIME(3) UTC | The run instant, which is every PI's `period_end` |
| `finished_at` | DATETIME(3) UTC, null | Null while running, or if the process died |
| `status` | varchar(16) | `RUNNING`, `COMPLETED` or `FAILED` |
| `error_message` | text, null | Run-level failure (R-PDS-009) |
| `pi_count`, `sent_count`, `failed_count` | int, null | Written when the run closes |
| audit columns | `AuditableEntity` | `created_by` is null (no request user) |

### 3.2 `pi_digest_delivery_log` (new, append-only)

| Column | Type | Notes |
|---|---|---|
| `pi_digest_delivery_log_id` | bigint PK auto | |
| `pi_digest_run_id` | bigint FK to `pi_digest_runs` | |
| `carnet` | varchar(64) | |
| `sec_user_id` | bigint, null | From the payload |
| `period_start`, `period_end` | DATETIME(3) UTC | R-PDS-005 |
| `sent_at` | DATETIME(3) UTC | When it was handed to the broker, or when it failed |
| `subject` | varchar(512), null | |
| `to_emails`, `cc_emails` | json | The addresses actually used |
| `intended_to_emails`, `intended_cc_emails` | json | The Prod recipients |
| `status` | varchar(16) | `SENT` / `FAILED` |
| `error_message` | text, null | |
| `content_snapshot` | json, null | The child-1 payload. Null only when the PI never had one, which does not happen here (every row comes from a payload) |
| audit columns | `AuditableEntity` | |

- **Index:** `(carnet, status, period_end)` serves the last-Sent lookup.
- **Charset and collation:** `utf8mb4` / `utf8mb4_0900_ai_ci`, the same as the connection (P-14).
- **No joins to legacy tables:** SQL never joins these tables to legacy tables, so collations cannot clash (child 1 archive §9 #2).

### 3.3 `app_config` rows (migration)

| Key | `simple_value` | category / subcategory / field |
|---|---|---|
| `EMAIL.PI_DIGEST.ENABLED` | `false` | `EMAIL` / `PI_DIGEST` / `ENABLED` |
| `EMAIL.PI_DIGEST.FREQUENCY` | `weekly` | … / `FREQUENCY` |
| `EMAIL.PI_DIGEST.SEND_DAY` | `MONDAY` | … / `SEND_DAY` |
| `EMAIL.PI_DIGEST.SEND_TIME` | `08:00` | … / `SEND_TIME` |
| `EMAIL.PI_DIGEST.TEST_TO_EMAIL` | `''` | … / `TEST_TO_EMAIL` |

Each `description` says the allowed values and that **outside Prod** the test address receives everything. The migration writes **literal strings**, not enum imports (DD-8).

---

## 4. API surface

No new endpoint. The parameters are edited with the existing `PATCH /api/configuration/:key`.

---

## 5. Workflows & business rules

### 5.1 Tick (`PiDigestCron.tick`, `@Cron('*/15 * * * *')`)

1. **Read the config** (`PiDigestConfigReader.read()`).
   - It returns either `{ ok: false, reasons[] }` or `{ ok: true, config }`.
   - Normalization, the same for every key: trim, then compare ignoring case.
   - Accepted values:
     - **enabled:** `true` / `false`
     - **frequency:** `weekly` / `biweekly`
     - **day:** `MONDAY`…`FRIDAY`
     - **time:** `^([01]\d|2[0-3]):[0-5]\d$`
   - Any other value is invalid, and so is a missing row.
   - The timezone comes from `date-format.json_value.timezone.iana`. If it is missing or invalid, use UTC and log a warning (R-PDS-001, R-PDS-002).
2. **Disabled or invalid:**
   - Disabled → stop, with no log line at all; it runs every 15 minutes.
   - Invalid **and** enabled → log one error that names the key and the value, then stop.
3. **`resolveDueSlot(now, config)`** is a pure function:
   - Take today's date and ISO weekday in the zone. If the weekday is not the send day, there is no slot.
   - Otherwise `slot = fromZonedTime('<date>T<HH:mm>:00', zone)`.
   - Due only if `now ≥ slot`. Because the slot is built from **today's** date in the zone, the late window (same calendar day) holds by construction.
   - A slot missed for the whole day is never computed on another day. The "skipped" log line comes from step 5.
4. **Biweekly:** call `runs.existsStartedBetween(slot − 13 days, slot)`. If a run exists, stop.
5. **Missed-slot log (R-PDS-002, DD-9):** a slot is missed for its whole day only if no tick ran that day, which means the server was down. So the skip can only be observed at the next startup. On module init:
   - compute the most recent past slot;
   - if it is outside its late window, has no run row, and the digest is enabled, log one warning that names the slot.
6. **Claim:** `runs.claim(slot, config, now)` inserts a `RUNNING` row. A duplicate key → return without error (another tick or instance won). This **is** the R-PDS-003 guarantee.
7. **Run:** call `delivery.run(run, config)` and wait for it inside the tick. An overlapping tick on the same slot loses at the claim.

### 5.2 Run (`PiDigestDeliveryService.run`)

1. **`end` = `run.started_at`.**
2. **Starts:**
   - `lastSent = log.lastSentEndByCarnet()`, a map of carnet → max `period_end` where `status = 'SENT'`.
   - `defaultStart = end − 7 or 14 days`. That is child 1's `defaultPeriod(frequency, end)`, reused.
3. **Aggregate (DD-2):**
   - `all = aggregateAll({ start: modeStart, end })`, where `modeStart` is the most common start among `lastSent` values ∪ `defaultStart`. In steady state that is the previous run instant; on the first run, `defaultStart`.
   - For each PI in `all` whose own start (`lastSent[carnet] ?? defaultStart`) differs from `modeStart`, replace the payload with `aggregateForPi(carnet, { start: ownStart, end })`, **sequentially**.
   - A throw there is that PI's Failed row (R-PDS-009); every other PI is unaffected.
4. **Render:** `renderMany(payloads)`.
5. **Recipients:**
   - `delegates = recipientsRepo.activeDelegateEmailsByCarnet(carnets)`: one query over all carnets, `pi_delegates.is_active = 1` joined to an active `agresso_contracts` row whose `projectLeadId` is the carnet, and to a `sec_users` row with `is_active = 1`.
   - `buildRecipients(pi.email, delegates, env)` is pure:
     - It trims and lower-cases for comparison, de-duplicates, drops blanks, and removes the PI from CC.
     - It returns `{ intended: {to, cc}, actual: {to, cc} }`. Outside Prod, `actual` is `{ to: testAddresses, cc: [] }`.
6. **Per PI, in carnet order** (each step in its own try/catch):

   | Condition | Row |
   |---|---|
   | Render `ok: false` | FAILED, render error |
   | `pi.email` blank | FAILED, *PI has no email address* |
   | Outside Prod and no test address | FAILED, *no test address configured* |
   | Otherwise: `sendEmail({ subject, to, cc, message: { socketFile: Buffer.from(html) } })`, with no Bcc (OQ-6) | SENT; a throw → FAILED with the error |

   The row is inserted after the outcome is known. **A failed insert is logged and the run continues** (DD-7).
7. **Close the run:** `runs.close(run, COMPLETED, counts)`.
8. **Run-level failure:** if step 2, 3 (`aggregateAll`) or 4 (the template is missing, so `renderMany` throws) throws, then `runs.close(run, FAILED, error)`, log an error, and send nothing.

### 5.3 Process death mid-run

The run row stays `RUNNING` with a null `finished_at`, and the slot is **not** retried (R-PDS-003). PIs that already have a SENT row keep it. The others have no row, so their next period starts at their last Sent end (R-PDS-005), and nothing is lost.

---

## 6. Frontend impact

None. The new keys appear on the existing STAR Parameters page under category `EMAIL`.

---

## 7. Integration impact

| System | Impact |
|---|---|
| Message microservice | About 300 emits per run (a measured 304 PIs on Dev), sequential |
| CI/CD | The Dev pipeline runs `migration:execute` on deploy (root `CLAUDE.md` K-015 correction), so merging creates the tables and rows on Dev. The digest is seeded **off** |

---

## 8. Security & authorization

- **No new endpoint.** Editing the parameters remains SYSTEM_ADMIN + TECHNICAL_SUPPORT (OQ-3, accepted).
- **Data in the log:** the log holds email addresses and payloads, and no endpoint exposes it. It is readable only in the database.
- **Non-Prod guard:** the decision is `AppConfig.ARI_IS_PRODUCTION === true`. Anything else counts as non-Prod (fail-safe).

## 9. Observability

- **Run summary line:** one `LoggerUtil` line per run: `pi-digest run slot=<iso> pis=<n> sent=<n> failed=<n> ms=<n>`.
- **Errors:** a run-level error; a per-PI failure as `carnet=<c> reason=<code>`, with no email addresses and no body (NFR-PDS-003).
- **Durable record:** the run and log tables.

## 10. Testing strategy

| Level | What | Requirements |
|---|---|---|
| Unit (pure) | `PiDigestConfigReader` parsing; `resolveDueSlot` with fixed instants in Europe/Paris and UTC, across the 2026-03-29 and 2026-10-25 DST changes; `buildRecipients` | R-PDS-001, 002, 006, 008 |
| Unit (service, fakes) | Run flow: assert the actual `EmailBody` objects (KZ-001), failure isolation, run-level failure, disabled path, mode-start grouping | R-PDS-004, 005, 007, 008, 009, 011 |
| Integration (scratch MySQL, `test/*.integration-spec.ts`) | Two concurrent `claim` calls → exactly one row; `lastSentEndByCarnet` ignores FAILED; the delegate query (revoked, inactive user, two projects, inactive contract); append-only across two runs; DATETIME UTC round-trip | R-PDS-003, 005, 006, 010 |
| Migration | Run on scratch; `SHOW CREATE TABLE` shows the unique key and the collation | R-PDS-003, 010 |
| Dev (HITL, owner) | EXPLAIN of child 1's queries; 3 timed runs with the test address; inbox check; snapshot size | NFR-PDS-001, 002, 004; R-PDS-008 |

## 11. Rollout

1. Merge to `dev`. The pipeline applies the migration, with the digest off.
2. On Dev, the owner sets the test address, the send day and time to the next slot, and enabled = `true`, then checks the inbox and the tables.
3. **Prod:** only after child 2's OQ-E2 sign-off; the owner applies the migration there.
4. **Rollback:** set enabled = `false`. The tables stay.

---

## 12. Design decisions log

| DD | Decision | Rejected alternative | Requirement |
|---|---|---|---|
| DD-1 | A static `@Cron` every 15 min that computes the due slot (proposal option A) | `SchedulerRegistry` dynamic job: no config-change hook, and it cannot express biweekly | R-PDS-002 |
| DD-2 | **Mode-start grouping:** one `aggregateAll` for the most common start, plus `aggregateForPi` for the exceptions | One `aggregateForPi` per PI: about 304 calls, each with 7 queries. Adding a carnet-list scope to child 1 would change an archived spec's SQL | R-PDS-005, NFR-PDS-002 |
| DD-3 | The slot claim is an INSERT on a UNIQUE `slot_at` | Advisory `GET_LOCK` (session-bound and lost on reconnect); in-memory flag (fails with two instances) | R-PDS-003 |
| DD-4 | Every DATETIME in the two new tables holds **UTC**, written and read by the repository as explicit UTC strings, with no reliance on the driver timezone | TypeORM `Date` round-trip: it is `local`, because `orm.config` sets no `timezone` (P-4), so the value depends on the server's `TZ` | R-PDS-005, 010 |
| DD-5 | Outside Prod, STAR replaces To and empties CC itself, and stores the intended recipients | Rely on the microservice redirect (UNVERIFIED, P-10) | R-PDS-008 |
| DD-6 | A missed slot is never sent on a later day | Catch-up on the next day: a stale and surprising email | R-PDS-002 (OQ-7) |
| DD-7 | A failed log insert does not stop the run; it is logged as an error | Abort the run: one DB hiccup would stop every remaining PI | R-PDS-009 |
| DD-8 | The migration uses string literals; the runtime uses the new enum values `AppConfigSubcategory.PI_DIGEST` and `AppConfigField.{FREQUENCY,SEND_DAY,SEND_TIME,TEST_TO_EMAIL}` | Importing the enum into the migration: a later enum rename would change what an applied migration means | R-PDS-001 |
| DD-9 | The missed-slot warning is logged once at module init. That is when "down all day" becomes observable | A periodic check: noise every 15 minutes | R-PDS-002 |
| DD-10 | CC excludes delegates whose STAR account is inactive (`sec_users.is_active = 0`) | Include them: they cannot sign in to act on anything the digest lists | R-PDS-006 (rule added to requirements) |
| DD-11 | Sends are sequential, and the only parallelism is child 1's 7-query `Promise.all` inside one aggregation call. So a run holds at most **7 pool connections** at a time | Parallel sends: no gain, because emit is fast | NFR-PDS-001 |

**Reversion challenge (Step 2.3):** no DD removes, disables or inverts shipped behavior. Every change is additive, so the challenge does not apply.

## 13. Budget (tripwire)

| Measure | Estimate |
|---|---|
| Tasks | 5 |
| LOC | ≈ 2,400: about 800 production + migration, about 1,600 tests (unit + scratch integration) |
| Review rounds | ≈ 8 (1–2 per task; T-03 and T-04 are the likely second rounds) |

The depth check: Full matches. Children 1 and 2 ran at 4,720 and 2,610 LOC.

## 14. Premise Ledger

**Count:** 15 rows; 11 verified, 4 `UNVERIFIED` (0 High, 4 Low).
**Blast-radius triggers:** `shared-state` fires (a new value in a shared enum: `AppConfigSubcategory` / `AppConfigField`) → P-13. `consumer` fires (new `EnvAppConfigUtil` reads, child 1/2 symbols consumed as they are) → P-15. `live-path` fires (the user action is "the slot time passes") → P-1.

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
|---|---|---|---|---|---|---|
| P-1 | A `@Cron` runs only in the HTTP app: `ScheduleModule.forRoot` is imported only by `CronModule`, which `AppModule` imports. The microservice module imports neither. Chain: process start → `AppModule` (`app.module.ts:55`) → `CronModule` (`cron.module.ts:13-16`) → providers' `@Cron` | live-path | `grep -n "CronModule\|ScheduleModule" -r src --include='*.module.ts'` → `app.module.ts:33,55`, `cron.module.ts:2,13,19`; `grep -n "Cron\|Schedule" src/app-microservice.module.ts` → 0 hits | f5de05633 | Cron in the wrong module → never fires, or fires twice (High → T-05 wiring) | — |
| P-2 | The server has no reader of the `date-format` row today; only the client reads it | existence | `grep -rn "date-format" server/researchindicators/src --include='*.ts' \| grep -v "spec\|migrations"` → 0 hits; client `application-configuration-keys.ts:2` | f5de05633 | A reader exists → reuse it instead of a new one (Low, T-02) | — |
| P-3 | The `date-format` row's `json_value.timezone.iana` is `Europe/Paris` on Dev and Prod | data-env | Seed `1772567839059-insertDateConfig.ts:12-14` (seed value, not live) | — | A different or missing zone → slots fire at another hour; UTC fallback (Low) | **UNVERIFIED — confirm at source before relying on it.** T-01 first step: a read-only Dev query of `app_config` key `date-format` |
| P-4 | The app DataSource sets no `timezone`, so TypeORM uses `local` | data-env | `orm.config.ts:42-60`: options block with `extra.charset` and no `timezone` key | f5de05633 | A UTC timezone is set → DD-4 still holds (explicit UTC is harmless) (Low) | — |
| P-5 | `aggregateAll` takes one period for every PI; `aggregateForPi` takes one carnet and throws `NotFoundException` when the carnet leads no contract | location | `pi-digest.service.ts:29-60` | f5de05633 | A per-PI batch exists → DD-2 simplifies (Low) | — |
| P-6 | `renderMany` isolates a per-payload failure as `{ ok:false }`; a missing template throws before any payload | location | `pi-digest-email.renderer.ts:57-77,87-94` | f5de05633 | No isolation → the run wraps each render itself (Low, T-04) | — |
| P-7 | `sendEmail` emits to the broker and resolves with no delivery result | location | `message.microservice.ts:24-47` (`this.client.emit('send', …)` at :45) | f5de05633 | Acks exist → "Sent" could mean delivered (Low) | — |
| P-8 | Delegates: `pi_delegates(project_id = agreement_id, delegate_user_id, is_active)`; `sec_users(email NOT NULL, is_active)` | location | `pi-delegates.repository.ts:358-363`; `pi-digest.repository.ts:214-217`; `baseline.sql:4472,4476` | f5de05633 | Different columns → the T-03 query changes (Low) | — |
| P-9 | The number of Prod server instances | data-env | `docs/infrastructure.md` OI-1 (hosting not confirmed) | — | Any number is safe because of DD-3; it only matters for log volume (Low) | **UNVERIFIED — confirm at source before relying on it.** Owner, at the T-05 HITL |
| P-10 | The message microservice does or does not redirect non-Prod mail by `environment` (AC-1396) | data-env | `message.microservice.ts:28` forwards `ARI_MIS_ENV`; the microservice's behavior is outside this repo | — | Either way DD-5 redirects first (Low) | **UNVERIFIED — confirm at source before relying on it.** Not needed for correctness (DD-5). Owner: David Casañas, at the T-05 HITL, by reading the microservice config |
| P-11 | The largest Dev payload fits comfortably in a MySQL `json` column, and per-run growth is small (about 300 rows a week) | data-env | Not measured | — | A huge payload → compress or trim the snapshot (Low) | **UNVERIFIED — confirm at source before relying on it.** T-05 Dev timing run measures `MAX(LENGTH(content_snapshot))` |
| P-12 | `date-fns-tz` 3.2.0 is installed and already used in server code | other | `package-lock.json:7232-7233`; used in `green-checks.repository.ts`, `reporting-feedback.service.ts` (`grep -rln "date-fns-tz" src`) | f5de05633 | Missing → add the dependency (Low) | — |
| P-13 | `AppConfigSubcategory` and `AppConfigField` are read only by `EnvAppConfigUtil` and one migration; nothing iterates over their values, so adding members is safe | shared-state | `grep -rln "AppConfigSubcategory\|AppConfigField" server client --include='*.ts'` → `env-app-config.util.ts`, `1786044600000-insertCapdevBulkNotificationConfig.ts`, the enum file; `grep -rn "Object.values(AppConfig\|keys(AppConfig" src` → 0 | f5de05633 | An iterator exists → check what it does with new members (Low, T-01) | — |
| P-14 | The connection charset is `utf8mb4_0900_ai_ci`, so new tables created with that collation compare without error 1267 | data-env | `orm.config.ts:60`; child 1 archive §9 #2 | f5de05633 | A mismatch only matters for a join, and §3.2 avoids one (Low) | — |
| P-15 | Consumers: the new code consumes `PiDigestService.aggregateAll/aggregateForPi`, `PiDigestEmailRenderer.renderMany`, `defaultPeriod`, `MessageMicroservice.sendEmail` and `EnvAppConfigUtil` **unchanged**; the new tables have no reader outside this module | consumer | codegraph callers of `PiDigestService` (controller, module, specs), `PiDigestEmailRenderer` (controller, module, specs); new tables: none exist yet | f5de05633 | A signature change would be needed → it is a change to an archived child; stop and Pivot (Low) | — |

Hand-off: the `UNVERIFIED` rows P-3 (T-01), and P-9, P-10 and P-11 (T-05), are settled as the first step of their owning task. The P-15 consumers go into the `Consumers` field of T-04.
