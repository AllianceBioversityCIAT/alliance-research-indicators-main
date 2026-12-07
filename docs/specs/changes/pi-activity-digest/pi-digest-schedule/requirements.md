# Requirements — PI Delegates / PI digest schedule and delivery

- **Module:** pi-digest (extends the module created by children 1 and 2)
- **Spec id:** 2026-12-pi-digest-schedule
- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-schedule/`
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 3, the last child)
- **Type:** Change · **Deliverable:** software · **Depth:** Full (new table, a scheduled job, and real email to real people)
- **Approval Mode:** gated
- **Proposal decisions:** OQ-1 … OQ-6 taken with the defaults the proposal recommended. The owner approved the proposal with *"sigamos"* (2026-12-03), and §11 restates each one so it can be overruled at this gate.
- **Status:** specified (ready for `/akili-execute`)
- **Owner:** David Casañas / ARI
- **Linked PRD section:** [`docs/prd.md`](../../../../prd.md) (notifications, PI Delegates)
- **Linked tickets:** AC-1828 (epic AC-1825, idea PARI-261). Related: AC-1612, AC-1186, AC-1526, AC-1396
- **Depends on:** child 1 `pi-digest-aggregation` (archived 2026-11-27) and child 2 `pi-digest-email` (archived 2026-12-03), both `done`
- **Visual source:** none. The email body is child 2's template, and the parameters use the existing STAR Parameters page
- **Last updated:** 2026-12-03

---

## Executive Summary

A System Admin sets four parameters: **enabled, frequency, send day, send time**. The digest ships **off**.

When it is enabled, STAR sends one digest **run** per scheduled slot, in the platform timezone. In that run, every PI gets **one email**:
- **To:** the PI.
- **CC:** every delegate of any of the PI's projects.
- The period runs from the end of the PI's last **sent** digest to the run time.

Each email, whether sent or failed, becomes one **append-only log row** that holds the payload it was built from. A failure for one PI never stops the others. Outside Prod, every email goes to a configured test address instead of real people. A slot runs **at most once**, even across restarts or a second server instance.

---

## 1. Context

- **What:** the delivery half of the PI Activity Digest (AC-1828). Children 1 and 2 already build and render it.
- **Why now:** children 1 and 2 are archived. Nothing sends the digest yet.
- **Who asked:** AC-1828, written by the reporting team.

**Current behavior (cited or marked):**
- Child 1 builds one payload per PI for **one** period: `aggregateAll(period)` and `aggregateForPi(carnet, period)` (`pi-digest.service.ts:29,46`). `defaultPeriod('weekly'|'biweekly', now)` returns `[now-7d, now)` or `[now-14d, now)` (`pi-digest-period.ts:16-25`). The period is half-open, compared in whole epoch seconds (`pi-digest.repository.ts:80-81,575-580`).
- The payload carries `pi.carnet`, `pi.sec_user_id`, `pi.name` and `pi.email` (`pi-digest-payload.dto.ts:5-…`). The PI email is the staff email `TRIM(alliance_user_staff.email)` for the contract's `projectLeadId` (`pi-digest.repository.ts:206-231`).
- Child 2 renders one payload to `{ subject, html }` (`pi-digest-email.renderer.ts:47-55`). `renderMany` renders a batch and turns one payload's failure into `{ ok: false, error }` for that carnet without stopping the batch (`:57-77`). A missing template throws before any payload is rendered (`:87-94`).
- Delegates are `pi_delegates` rows keyed by `project_id = agresso_contracts.agreement_id`, with `delegate_user_id` and `is_active` (`pi-digest.repository.ts:214-217`; `agresso-contract.repository.ts:441-446`).
- Email goes out through `MessageMicroservice.sendEmail`. It emits to the broker and does not wait for a delivery result (`message.microservice.ts:24-47`).
- Every existing cron is a static `@Cron` expression (`tip.cron.ts:19,29`; `agresso.cron.ts:8`; `clarisa.cron.ts:9`; `sync-process-log.cron.ts:16`).
- `app_config` rows are read from the database on every call, with no cache (`env-app-config.util.ts:40`). So K-016's TTL window does not apply.
- Editing `app_config` (`PATCH /api/configuration/:key`) is allowed for **SYSTEM_ADMIN and TECHNICAL_SUPPORT** (`app-config.controller.ts:146,156`). The client page allows the same two roles (`roles.service.ts:45-51`). `GET /api/configuration/:key` needs no authentication at all (root `CLAUDE.md` §4.1, Auth).
- The platform timezone is assumed to live in `app_config` key `date-format`, in `json_value.timezone.iana`, seeded as `Europe/Paris` (`1772567839059-insertDateConfig.ts:12-14`). Whether that row is what AC-1526 means is `UNVERIFIED — confirm at source before relying on it`.
- Production is `AppConfig.ARI_IS_PRODUCTION` (`app-config.util.ts:39-40`). `SET_SAFE_EMAIL(email, alternative)` exists, but nothing calls it (`app-config.util.ts:379`). Whether the message microservice redirects non-Prod mail by itself (AC-1396) is `UNVERIFIED — confirm at source before relying on it`.
- How many server instances run in Prod is `UNVERIFIED — confirm at source before relying on it` (`docs/infrastructure.md` OI-1 leaves the hosting open).

**Surface:** no STAR client screen changes. The four parameters and the test address are `app_config` rows on the existing STAR Parameters page (`/administration/configuration/variables`).

**Not changing:** child 1's SQL, payload and rules; child 2's template, copy and renderer; the existing `MessageMicroservice.sendEmail` (an awaited sibling method is **added**, design DD-14); the STAR Parameters page; the SYSTEM_ADMIN preview endpoint. Additive only: child 1's `PiDigestModule` gains providers and one export, and `EnvAppConfigUtil` gains read methods.

---

## 2. Glossary

| Term | Meaning |
|---|---|
| Platform timezone | The IANA zone that the send day and send time are read in (R-PDS-002) |
| Slot | One scheduled send instant: the configured weekday and time, in the platform timezone, on a given date |
| Due slot | The most recent slot at or before *now* that has not been run, is still inside its late window, and passes the cycle guard: no run in the same environment started since 6 days (weekly) or 13 days (biweekly) before it (R-PDS-002) |
| Run | One execution of the digest for one slot. It covers every PI |
| Run instant | The moment a run starts. It is the `period_end` of every digest in that run |
| Delivery log row | One row per PI per run, either **Sent** or **Failed** |
| Sent | The message microservice accepted the email (the broker emit returned). It does **not** prove that the email reached an inbox |
| Test address | The configured address or addresses that receive every digest outside Prod |
| Counts-only digest | Child 2's body for a payload with `no_activity = true` |

---

## 3. Personas

| Persona | Need |
|---|---|
| PI | Gets one regular summary of all their projects |
| PI Delegate | Gets a copy (CC) of the full digest of every PI they support |
| System Admin | Turns the digest on or off and sets its cadence without a deploy; can find out what each PI was sent |
| Developer / QA on Dev | Sees real digests arrive at the test address, never at a real PI's inbox |

---

## 4. Functional Requirements

### R-PDS-001 — Digest parameters

The system SHALL read four digest parameters from `app_config`. A migration seeds them.

| Parameter | Values | Seeded value |
|---|---|---|
| Digest enabled | `true` / `false` | `false` |
| Digest frequency | `weekly` / `biweekly` | `weekly` |
| Send day | `MONDAY` … `FRIDAY` | `MONDAY` |
| Send time | `HH:mm`, 24-hour clock, **quarter hours only** (`:00`, `:15`, `:30`, `:45`), `00:00`–`23:45` (judgment S-1: a minute between two ticks could never be reached) | `08:00` |

A **fifth** parameter, the **test address** (one address, or several comma-separated), is seeded **empty**. It is used outside Prod (R-PDS-008).

#### Scenario: Seeded state sends nothing
- GIVEN the migration has just run
- WHEN a scheduler tick happens
- THEN no run starts and no email is sent
- AND no delivery log row is written

#### Scenario: Invalid value
- GIVEN Digest enabled is `true` and Send time is `8am`
- WHEN a scheduler tick happens
- THEN no run starts
- AND the application log names the key and the rejected value
- BUT it must NOT fall back to a guessed time
- AND IT MUST apply the same rule to a missing row, an unknown frequency or day, and an enabled value other than `true`/`false`

#### Scenario: One normalization rule for every parameter
- GIVEN Send day is `monday` (lower case) or ` MONDAY ` (with spaces)
- THEN it is accepted as `MONDAY`, because every parameter value is trimmed and compared ignoring case
- BUT it must NOT accept anything else loosely: `Mon`, `8:00` (one-digit hour), `08:10` (not a quarter hour) and `yes` are invalid

#### Scenario: Enabled flag invalid or missing
- GIVEN the Digest enabled row is missing, inactive, or holds `yes`
- WHEN a tick happens
- THEN no run starts
- AND the application log names the key and the value (or *missing*) as an error
- BUT it must NOT treat the digest as enabled

> **Who can edit (OQ-3, accepted deviation from AC-1828):** AC-1828 says *only System Admin can view and edit*. The existing page and endpoint also allow Technical Support, and reading a single key needs no authentication (§1). This spec **accepts** that. Narrowing the roles or adding typed controls is a follow-up.

### R-PDS-002 — When a slot is due

The system SHALL check for a due slot at least every **15 minutes**. All dates and times are evaluated in the **platform timezone** (`date-format.timezone.iana`). If that zone is missing or invalid, the check uses **UTC** and logs a warning.

| Rule | Behavior |
|---|---|
| Slot | Send day + send time, on each calendar week |
| Late window | A slot can only be run on the **same calendar date** (platform timezone) as the slot. A slot missed for the whole day is **skipped**, with an application log line, and never sent late |
| Weekly | A slot is due only if **no run** started since 6 days before it, **including a run that started after the slot time** (judgment C-2, R-A-1: a send time or day changed after a run must not send a second digest in the same week) |
| Biweekly | A slot is due only if **no run** started since 13 days before it (including after the slot time). So the first slot after the digest is enabled runs, and from then on every other week runs |
| Before the slot | Nothing runs before the slot time |

#### Scenario: Weekly on time
- GIVEN weekly, MONDAY, 08:00, Europe/Paris, digest enabled, and no run for today's slot
- WHEN the tick at 08:00–08:14 Paris time on a Monday happens
- THEN exactly one run starts for the slot Monday 08:00 Paris

#### Scenario: Server down at slot time, back the same day
- GIVEN the same settings and the server was down from 07:50 to 11:30 on Monday
- WHEN the first tick after 11:30 happens
- THEN the Monday 08:00 slot runs once

#### Scenario: Server down the whole day
- GIVEN the server was down all of Monday, and Monday's slot would have been due (enabled before it, weekly/biweekly rule met)
- WHEN it comes back on Tuesday
- THEN no run happens for Monday's slot
- AND the application log records the skipped slot at startup (a heuristic: a later restart may repeat the line)
- BUT it must NOT log a skip for a biweekly off-week or for a slot that passed before the digest was enabled
- BUT it must NOT send Monday's digest on Tuesday

#### Scenario: Biweekly
- GIVEN biweekly, and the last run started on Monday 7 December 2026
- WHEN Monday 14 December 2026 08:00 comes
- THEN no run starts
- AND on Monday 21 December 2026 08:00 a run starts

#### Scenario: Send time changed after the week's run
- GIVEN weekly, a run started on Monday 7 December 2026 at 08:00
- WHEN the admin changes Send time to 10:00 the same day, or Send day to WEDNESDAY
- THEN no run starts on Monday 10:00 or on Wednesday 9 December
- AND the next run is the first slot that matches the new settings and whose date is at least 6 calendar days after the run's start time, compared at that slot's local time (so Sunday 13 December 08:00 would be blocked by the run that started at 08:00:05 on 7 December; Monday 14 December 08:00 runs)

#### Scenario: Send time moved earlier on a day that already ran
- GIVEN weekly, MONDAY, the Monday 7 December 2026 run started at 10:00
- WHEN at 11:00 the admin sets Send time to 08:00
- THEN no run starts that day, although 08:00 is now in the past
- BUT it must NOT send a second digest for the period `[10:00, 11:00)`

#### Scenario: Timezone and daylight saving
- GIVEN Send time 08:00 in Europe/Paris
- WHEN the clocks change between two slots
- THEN both slots fire at 08:00 local time (06:00 or 07:00 UTC)
- AND IT MUST NOT depend on the server's own `TZ`

#### Scenario: Day set for a weekday that already passed
- GIVEN the digest is enabled on a Wednesday with Send day MONDAY
- WHEN ticks happen on Wednesday
- THEN no run starts (Monday's slot is outside its late window)
- AND the first run is the next Monday

### R-PDS-003 — A slot runs at most once

The system SHALL start **at most one run per slot and environment** (Prod or non-Prod, R-PDS-008), whatever the number of ticks, restarts or server instances. Together with the weekly and biweekly rules of R-PDS-002, that also means at most one run per cycle.

#### Scenario: Two ticks on the same slot
- GIVEN a run for Monday 08:00 has started (finished or not)
- WHEN a later tick on Monday happens
- THEN no second run starts and no email is sent again

#### Scenario: Two instances on the same tick
- GIVEN two server instances check the same due slot at the same moment
- THEN exactly one of them starts the run
- AND IT MUST be guaranteed by the database (a unique key on the slot and environment), not by timing or an in-memory flag

#### Scenario: A run that failed to start is not retried
- GIVEN a run for a slot started and then failed as a whole (R-PDS-009)
- WHEN later ticks happen on the same day
- THEN the slot is not run again

#### Scenario: A non-Prod process on the Prod database
- GIVEN a process whose `ARI_IS_PRODUCTION` is not `true` points at the Prod database
- THEN its runs are recorded as non-Prod, redirected (R-PDS-008), and do not consume the Prod slot
- AND IT MUST NOT move any PI's period for the Prod digest (R-PDS-005)

### R-PDS-004 — Disabled sends nothing

#### Scenario: Off
- GIVEN Digest enabled is `false`
- WHEN a slot time passes
- THEN no run starts, no payload is built, no email is sent, and no delivery log row is written

#### Scenario: Switched off during a run
- GIVEN a run has started
- WHEN Digest enabled is set to `false` during the run
- THEN that run finishes for every PI
- AND IT MUST read the parameters once, at run start, and use those values for the whole run

### R-PDS-005 — Period per PI

For every PI in a run, the system SHALL use the period `[start, end)`:

| Bound | Value |
|---|---|
| `end` | The run instant (the same for every PI in the run) |
| `start` | The `period_end` of that PI's most recent **Sent** delivery log row **written in the same environment** (Prod or non-Prod) |
| `start`, first digest | `end` minus 7 days (weekly) or 14 days (biweekly), using the frequency of **this** run |

#### Scenario: Consecutive digests leave no gap and no overlap
- GIVEN PI P has a Sent row with `period_end = T1`
- WHEN the next run at T2 builds P's digest
- THEN P's period is exactly `[T1, T2)`

> **Accepted limit (judgment C-4):** if the process dies, or the log insert fails, after the broker accepted an email, that email has no Sent row. The PI's next digest then repeats that period. The design reports the failed insert in the log; it does not prevent the repeat.

#### Scenario: A failed digest does not move the start
- GIVEN P's last row is Failed, and the Sent row before it ended at T0
- WHEN the next run at T2 happens
- THEN P's period is `[T0, T2)`

#### Scenario: First digest
- GIVEN P has no Sent row and the frequency is biweekly
- WHEN a run at T happens
- THEN P's period is `[T − 14 days, T)`

#### Scenario: Very old start
- GIVEN P's last Sent row ended 90 days ago
- THEN the period is still `[that period_end, T)`
- BUT it must NOT be shortened silently

### R-PDS-006 — Recipients

| Field | Who |
|---|---|
| To | The PI's email from the payload (`pi.email`) |
| CC | The email of every user who is an **active** delegate of **any** active project of that PI |

Rules:
- **De-duplication:** CC is de-duplicated ignoring case and surrounding spaces.
- **PI not copied:** the PI's own address is removed from CC.
- **No email:** a delegate with no email address is left out of CC.
- **Inactive account:** a delegate whose STAR account is inactive is left out of CC (design DD-10, added at Phase 2).
- **Full digest:** a delegate receives the PI's full digest, including projects they do not support (AC-1828 §3).

#### Scenario: Delegate on two projects of the same PI
- GIVEN delegate D is active on projects A and B, both led by P
- THEN D appears **once** in CC of P's email

#### Scenario: Revoked delegate
- GIVEN D was revoked from P's only project (`is_active = 0`)
- THEN D is not in CC

#### Scenario: PI without an email
- GIVEN P's payload has a blank `pi.email`
- THEN no email is sent for P
- AND a **Failed** row is written for P with the reason *PI has no email address* (OQ-5)
- BUT it must NOT send the digest to the delegates alone

#### Scenario: PI with no delegates
- GIVEN no active delegate on any of P's projects
- THEN the email goes To P with an empty CC

### R-PDS-007 — Every PI gets a digest

Every PI that child 1 returns for the run SHALL get exactly one attempt, which produces one delivery log row. A PI flagged `no_activity` gets the counts-only digest, which child 2 renders unchanged.

#### Scenario: No-activity PI
- GIVEN P's payload has `no_activity = true`
- THEN P receives the counts-only digest
- AND a Sent row is written for P

### R-PDS-008 — Never email real people outside Prod

When `ARI_IS_PRODUCTION` is not `true`:
- **Amended 2026-12-07 (owner, T-08):** the non-Prod mail environment already has a mediator that delivers every message to the owner. The test address is therefore an **optional override**, not a precondition.
- With a test address configured, To is replaced by the test address or addresses, and CC is emptied.
- With no test address, the email keeps its real To and CC, and the non-Prod mediator intercepts it.
- The subject is unchanged.
- The intended To and CC (the Prod recipients) are still computed and stored in the log row (R-PDS-010), so QA can check them.

#### Scenario: Dev run
- GIVEN Dev, test address `qa@example.org`, and P with two delegates
- WHEN P's digest is sent
- THEN the email goes To `qa@example.org` with no CC
- AND the log row stores the sent To/CC **and** the intended To/CC

#### Scenario: Test address empty outside Prod (amended 2026-12-07, T-08)
- GIVEN Dev and an empty test address
- WHEN a slot is due
- THEN each PI's digest is sent with its real To and CC, which the non-Prod mediator intercepts
- AND the log row's sent To/CC equal the intended To/CC
- *(Superseded: "the run sends no email; every PI Failed with no test address configured".)*

#### Scenario: Prod
- GIVEN `ARI_IS_PRODUCTION = true`
- THEN To and CC are the real recipients and the test address is ignored

### R-PDS-009 — Failure isolation

#### Scenario: One PI fails
- GIVEN 3 PIs and the send for the second one throws
- THEN the first and third get Sent rows
- AND the second gets a Failed row with the error message
- AND the run continues after the failure

#### Scenario: Rendering fails for one PI
- GIVEN child 2's renderer returns `ok: false` for one payload
- THEN that PI gets a Failed row with the render error and no email

#### Scenario: The run cannot start
- GIVEN the aggregation throws, the template is missing, the delegate lookup throws, or any other step outside a single PI's send throws
- THEN no email is sent
- AND the application log records the run failure and its error
- AND the slot is recorded as attempted, so it is not retried (R-PDS-003)
- AND IT MUST record the run's failure in the database, so that the run is visible without the application log

### R-PDS-010 — Delivery log

Every attempt SHALL write one row with:

| Field | Content |
|---|---|
| PI | Carnet, plus `sec_user_id` when the PI has a STAR account |
| Period start, period end | The R-PDS-005 bounds |
| Sent at | When the email was handed to the broker, or when the failure happened |
| Subject | The rendered subject. Empty when rendering failed |
| To, CC | The addresses actually used |
| Intended To, intended CC | The Prod recipients (equal to To/CC in Prod) |
| Status | `SENT` or `FAILED` |
| Error message | When Failed |
| Content snapshot | The child-1 payload, as JSON, that the email was built from. Empty only when no payload for the PI's own period could be built (its aggregation threw, or the PI has no email address so it was not rebuilt) |
| Environment | Prod or non-Prod, the deciding flag at run time |
| Run | The run it belongs to |

#### Scenario: Append-only
- GIVEN rows exist from earlier runs
- WHEN any later run happens
- THEN no existing row is updated or deleted by the digest process
- AND IT MUST be shown by a test that runs two runs and compares the first run's rows before and after

#### Scenario: Snapshot is what was rendered
- GIVEN a Sent row
- WHEN its snapshot is rendered again with child 2's renderer and the same template
- THEN it produces the same subject

### R-PDS-011 — Run is observable

Each run SHALL be recorded with:
- its slot
- its start time and end time
- its environment (Prod or non-Prod)
- its outcome: completed, or failed, with the error. A run still marked running long after it started (the process died) is closed as **interrupted** at the next startup
- its Sent and Failed counts

The application log carries one summary line per run, with the slot, the PI count, Sent, Failed and the duration.

### R-PDS-012 — Manual send for one PI (amendment 2026-12-07, owner request)

A SYSTEM_ADMIN SHALL be able to send the digest of **one** PI, named by carnet, on demand, without waiting for the slot. It exists to test the digest and to re-send one PI's digest when needed.

- The period is `[now − 7 days, now)` for `weekly` or `[now − 14 days, now)` for `biweekly`, taken from the configured `FREQUENCY` at the moment of the request. It is **not** the PI's R-PDS-005 period.
- Recipients and the non-Prod redirect follow R-PDS-006 and R-PDS-008 exactly: To the PI, CC the active delegates; outside Prod, To = the test address and CC empty **when a test address is configured**; otherwise the real recipients, intercepted by the non-Prod mediator (T-08).
- It works whether `ENABLED` is `true` or `false`. `SEND_DAY` and `SEND_TIME` play no part.
- It writes **nothing** to the run table or the delivery log, so the scheduled digest (its slot, cycle guard and every PI's period) is unaffected. The outcome is returned in the response and written as one application log line.

#### Scenario: Biweekly manual send
- GIVEN `FREQUENCY` is `biweekly` and `ENABLED` is `false`
- WHEN the admin sends the digest for PI P
- THEN P's digest for the last 14 days is rendered and sent, and the response gives the subject, the period and the actual To and CC
- AND no row is added to `pi_digest_runs` or `pi_digest_delivery_log`

#### Scenario: The scheduled digest is unaffected
- GIVEN the admin sent P's digest manually today
- WHEN the next slot runs
- THEN P's period is still computed by R-PDS-005 from P's last scheduled Sent row, and the slot is not blocked by the manual send

#### Scenario: Dev manual send
- GIVEN a non-Prod process with a test address configured
- WHEN the admin sends P's digest
- THEN the email goes only to the test address with an empty CC
- With no test address configured, the email keeps its real To and CC, and the non-Prod mediator intercepts it (amended 2026-12-07, T-08; the former 422 is removed)

#### Scenario: Email body (T-08)
- GIVEN any digest email, scheduled or manual
- WHEN it is handed to the message microservice
- THEN the rendered HTML travels as `message.socketFile` (a Buffer), and `message.text` is unset, as with every other STAR email
- *(Defect found at the Dev HITL 2026-12-07: `message.text` arrived as an empty body.)*

#### Scenario: Rejected requests
- GIVEN the carnet is missing or blank → 400 and nothing is read or sent
- GIVEN `FREQUENCY` is missing or invalid → 400 naming the key and the value, nothing sent
- GIVEN the carnet is not a PI → 404, nothing sent
- GIVEN the PI has no email → 422, nothing sent, never to the delegates alone
- *(The "TEST without test address → 422" case is removed, T-08.)*
- GIVEN the broker rejects or times out → 502, and the response says it was not confirmed

#### Scenario: Not an admin
- GIVEN a user without SYSTEM_ADMIN
- WHEN they call the endpoint
- THEN 403, and nothing is read or sent

---

## 5. Non-Functional Requirements

### NFR-PDS-001 — Database load
A run SHALL hold no more connections from the pool than the design states, and that number is measured at the Dev HITL. It uses the application DataSource, so the `utf8mb4_0900_ai_ci` collation applies (child 1, archive §9 #2–#3). Child 1's full-scan queries get an EXPLAIN on Dev before the job is enabled (archive §9 #1).

### NFR-PDS-002 — Run duration
A run for all PIs on Dev (304 PIs, as measured by child 1) SHALL finish in **under 10 minutes**, measured three times. The cost of one per-PI aggregation is also measured, so the worst case of the per-PI path is known (judgment C-6). This is well under the 15-minute tick, so a run never overlaps the next tick of the same slot. R-PDS-003 makes overlap harmless anyway.

### NFR-PDS-003 — No secrets in logs
Application logs name PIs by carnet. They SHALL NOT contain email bodies or tokens. Addresses appear only in the delivery log table.

### NFR-PDS-004 — Snapshot size
The largest Dev payload SHALL be measured **before the digest is enabled** (at the Dev HITL; deviation from "in the design", judgment S-5, because measuring needs the running app). A MySQL `json` column holds up to 1 GB, so the measurement checks growth, not fit. Retention is out of scope.

---

## 6. Data requirements

- **New:** a run table (one row per slot and environment, unique on both) and a delivery log table (one row per PI per run). Both are append-only for the digest process, apart from the run row's closing fields.
- **New `app_config` rows:** the four parameters and the test address.
- **Read only:** `pi_delegates`, `sec_users`, the `date-format` row, and child 1's tables.

## 7. API surface delta

- The parameters are edited with the existing `PATCH /api/configuration/:key`.
- **Amendment 2026-12-07:** `POST /api/pi-digest/send` (R-PDS-012), SYSTEM_ADMIN only. Unversioned, like the existing `GET /api/pi-digest/preview`.

## 8. Cross-system impact

- **Message microservice:** about 300 emails per run in Prod, at most once a week.
- **Recipients' mail:** a new recurring email. The reporting team's copy sign-off (child 2's OQ-E2) is still owed and **blocks enabling the digest in Prod** (§10, R-1).

---

## 9. Defect classes and their gates

| Defect class | Gate |
|---|---|
| Wrong slot or timezone math (DST, late window, biweekly) | Unit tests on a pure slot function with fixed instants in two zones and across the DST change. A falsifier names the input that goes red |
| Double send (ticks, restarts, two instances, a config change inside the cycle) | An integration test against scratch MySQL: two concurrent claims on one slot, exactly one wins (KZ-001: a mocked repository cannot show a unique key) |
| Period gap or overlap | An integration test with scratch MySQL: Sent, then Failed, then a run; assert the start |
| Real people emailed outside Prod | A unit test on the actual `EmailBody` passed to `sendEmail` (KZ-001: assert the argument, not that the mock was called) **plus** the HITL on Dev, where the owner checks the test inbox and that no PI got mail |
| Wrong CC (duplicates, revoked, missing) | An integration test with scratch MySQL fixtures for each R-PDS-006 rule (KZ-002: read the real `pi_delegates` table) |
| Emit failure recorded as Sent | A unit test with a broker client whose emit errors: the row is FAILED and the period does not move |
| One failure stops the batch | A unit test: throw on the second of three; assert 3 rows and 2 sends |
| A log row is mutated | An integration test: two runs, compare the first run's rows |
| Migration defect (types, collation, unique key) | Migration run on scratch, then `SHOW CREATE TABLE`. The owner applies it on Dev (never the agent) |
| Compile-only defect | `npm run build` and `tsc` |
| Load and duration on real data | Three timed runs on Dev at the HITL, test address only; the spread is reported, and a spread wider than the margin is not evidence |
| The email never actually arrives (broker drop) | **No automated gate.** Accepted risk: "Sent" means accepted by the broker. Checked once by hand at the HITL |

---

## 10. Assumptions, dependencies, risks

| ID | Item |
|---|---|
| R-1 | **Release gate:** child 2's OQ-E2 copy sign-off is still owed. The digest ships disabled, and it must not be enabled in Prod before that sign-off |
| R-2 | Child 1's limits carry forward: a PI change on an existing contract is not detected; TIP results without a primary contract are excluded; a carnet without a staff row produces no payload, and therefore no email |
| R-3 | "Sent" is not delivered (§2) |
| R-4 | Anyone can read `GET /api/configuration/:key` without logging in, so the test address is readable. That is acceptable for a QA mailbox |
| A-1 | The platform timezone is the `date-format` row (§1, UNVERIFIED; owned by the design's Premise Ledger) |
| R-5 | **Emit is now awaited with a 30 s timeout** (design DD-14). A broker that rejects or does not answer gives a Failed row, and the message is dropped, not sent later. Residual, joining the C-4 limit: a message already written to the broker when the timeout fires can still arrive under a Failed row. A broker that accepts and then drops a message is still invisible (R-3) |
| A-2 | Child 1's batch takes **one** period for all PIs (`pi-digest.service.ts:46`). Per-PI periods (R-PDS-005) therefore need either one aggregation call per PI or grouping PIs by start. The design chooses one and measures it (NFR-PDS-002) |

## 11. Open questions — resolved at proposal approval (2026-12-03)

| ID | Decision | Where |
|---|---|---|
| OQ-1 | STAR redirects outside Prod itself, whatever the microservice does | R-PDS-008 |
| OQ-2 | Biweekly: the first slot after enabling runs; then a slot runs only if no run started since 13 days before it, including after the slot time | R-PDS-002 |
| OQ-3 | Keep the generic page and the existing roles; validate values on read | R-PDS-001 |
| OQ-4 | Platform timezone = `date-format.timezone.iana`, falling back to UTC with a warning | R-PDS-002 |
| OQ-5 | A PI without an email gets a Failed row | R-PDS-006 |
| OQ-6 | Do not Bcc `INTERNAL_EMAIL_LIST` | R-PDS-006 (CC rules) |
| C-2 (judgment) | Weekly also needs no run started since 6 days before the slot (including after the slot time, R-A-1); a config change waits for the next cycle (owner, 2026-12-03) | R-PDS-002, R-PDS-003 |
| S-1 (judgment) | Send time in quarter hours only (owner, 2026-12-03) | R-PDS-001 |
| OQ-7 (new) | **Late window = the same calendar day.** A slot missed for the whole day is skipped, not sent late. Proposed here; the owner can change it at this gate | R-PDS-002 |

## 12. Requirement ID Index

| ID | Title |
|---|---|
| R-PDS-001 | Digest parameters |
| R-PDS-002 | When a slot is due |
| R-PDS-003 | A slot runs at most once |
| R-PDS-004 | Disabled sends nothing |
| R-PDS-005 | Period per PI |
| R-PDS-006 | Recipients |
| R-PDS-007 | Every PI gets a digest |
| R-PDS-008 | Never email real people outside Prod |
| R-PDS-009 | Failure isolation |
| R-PDS-010 | Delivery log |
| R-PDS-011 | Run is observable |
| NFR-PDS-001 | Database load |
| NFR-PDS-002 | Run duration |
| NFR-PDS-003 | No secrets in logs |
| NFR-PDS-004 | Snapshot size |

## 13. Sign-off

| Gate | Status |
|---|---|
| Phase 1 (requirements) | approved by the owner, 2026-12-03 ("Continue"; OQ-7 same-day late window accepted with it) |
| Phase 2 (design) | Judgment Day APPROVED (round 2), plus the owner's post-judgment adjustment F-1…F-6, 2026-12-03 |
| Phase 3 (tasks) | 6 tasks; final verification checklist passed, 2026-12-03 |
