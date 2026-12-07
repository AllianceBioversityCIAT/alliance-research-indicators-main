# Proposal — PI digest schedule and delivery (AC-1828)

> **Answer first.** Add a server job that checks every 15 minutes whether a digest run is due, according to four STAR Parameters (enabled, frequency, day, time). When one is due, it sends one email per PI (To: PI, CC: the delegates of the PI's projects) and writes one append-only log row per PI. That log also gives each PI's next period start. The feature ships **off**. Outside Prod, every email goes to a configured test address.

---

## 1. Document Control

| Field | Value |
|---|---|
| Spec Path | `changes/pi-activity-digest/pi-digest-schedule` |
| Parent Spec | `changes/pi-activity-digest` (`family.md` row 3, child 3 of 3) |
| Type | Change |
| Deliverable | software |
| Approval Mode | gated |
| Requirement source | Jira [AC-1828](https://cgiarmel.atlassian.net/browse/AC-1828), read 2026-12-03 via the Atlassian MCP (no comments, no attachments) |
| Visual source | None: the email body is child 2's template. The four parameters use the existing STAR Parameters page |
| Depends on | `pi-activity-digest/pi-digest-aggregation` (done), `pi-activity-digest/pi-digest-email` (done) |
| Parallel-safe | no (same `pi-digest` module and same branch as children 1–2) |
| Branch | `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications` |
| Owner | David Casañas |
| Date | 2026-12-03 |

---

## 2. Intent

PIs and their delegates should receive the PI Activity Digest on a regular cadence without anyone sending it by hand. A System Admin must be able to change the cadence or pause the digest without a deploy.

## 3. Problem / Current Behavior

- The digest can be built and rendered, but **nothing sends it**. It is only reachable through the SYSTEM_ADMIN preview `GET /api/pi-digest/preview?…&format=html` (child 2 `archive-summary.md` §1).
- Child 1 takes the period as an **input**. Its log table and period resolver were deferred to this child (`family.md` §1, "Cycle resolved by design").
- Every existing cron is a **static** `@Cron` decorator with a hard-coded expression: `tip.cron.ts:19,29`, `agresso.cron.ts:8`, `clarisa.cron.ts:9`, `sync-process-log.cron.ts:16`. None reads its schedule from configuration.
- `MessageMicroservice.sendEmail` **emits** to the broker and returns. It never waits for a delivery result (`message.microservice.ts:45`). The `environment` it forwards is `ARI_MIS_ENV` (`:28`).
- Non-Prod redirect: `AppConfig.SET_SAFE_EMAIL(email, alternative)` exists, but **no caller uses it** (`app-config.util.ts:379`; repo grep 2026-12-03 found only its definition). Whether the message microservice already redirects non-Prod mail by `environment` (AC-1396) is `UNVERIFIED — confirm at source before relying on it`.
- Platform timezone: the `app_config` row `date-format` holds `json_value.timezone.iana = 'Europe/Paris'` (`1772567839059-insertDateConfig.ts:12-14`). Whether AC-1526 means this row is `UNVERIFIED — confirm at source before relying on it`.
- STAR Parameters page (AC-1612): `/administration/configuration/variables` is a **generic** editor for `simple_value` / `json_value`. It is open to **Admin and Technical Support** (`roles.service.ts:45-51`), not System Admin only. It has no typed controls such as a switch, a single-select or a time picker.
- `EnvAppConfigUtil` reads `app_config` from the database on every call with no cache (`env-app-config.util.ts:40`). K-016's TTL window therefore does not apply to the new keys.
- There is **no per-event delegate email** to retire: `pi-delegates.service.ts` never calls `sendEmail` or `MessageMicroservice` (grep 2026-12-03, 0 hits). The epic's "instead of per-event" does not ask this child to remove anything.

## 4. Proposed Outcome

1. A System Admin sets **Digest enabled / frequency / send day / send time** in STAR Parameters. The digest defaults to **off**.
2. When enabled, at the configured slot (in the platform timezone), STAR sends **one email per PI**:
   - **To:** the PI.
   - **CC:** every delegate of any of the PI's projects.
   - PIs with no activity get the counts-only version.
3. Each PI's period runs from the `period_end` of their **last Sent** digest to the run time. A PI's first digest covers the last 7 or 14 days.
4. One PI's failure never stops the run. Every attempt, Sent or Failed, becomes a log row with the payload snapshot. The digest process never updates or deletes those rows.
5. Outside Prod, To and CC are replaced by a configured test address.

## 5. Scope

| In | Detail |
|---|---|
| Parameters | 4 `app_config` rows seeded by migration (enabled = off), validated server-side when read |
| Scheduler | One `@Cron` tick that checks whether a slot is due. Idempotent per slot, so a restart or a second instance does not send twice |
| Period resolver | Reads the last Sent `period_end` per PI from the log; falls back to 7 or 14 days |
| Batch | Calls child 1's aggregation for all PIs, renders with child 2's renderer, sends through `MessageMicroservice` |
| Recipients | PI email plus the de-duplicated emails of the delegates of the PI's projects, read from `pi_delegates` (KZ-002: enumerate the real table, not a proxy) |
| Safety | Non-Prod redirect to a test address taken from config; per-PI failure isolation |
| Delivery log | New append-only table with every field AC-1828 §5 lists, including the JSON content snapshot |
| Carried follow-ups (child 1 archive §9) | #1 EXPLAIN on Dev before scheduling; #2 use the app DataSource (`utf8mb4_0900_ai_ci`); #3 bound the pool usage of `Promise.all` |

## 6. Non-Goals

- PI-level frequency preferences or muting, one-off announcements, admin preview of a send (AC-1828 "Out of scope").
- Email content or copy: that is child 2, and the OQ-E2 sign-off is still owed.
- A redesign of the STAR Parameters page (see OQ-3).
- Retries or a resend button for Failed rows.
- Confirming actual delivery: the broker is fire-and-forget (§3).

## 7. Affected Users, Systems, And Specs

| Affected | How |
|---|---|
| PIs and delegates | Start receiving email once the digest is enabled |
| System Admin | Owns the 4 parameters |
| `server/…/domain/entities/pi-digest/` | New scheduler service, period resolver, recipients builder, log entity and repository |
| `server/…/domain/tools/cron-jobs/` | New cron registration (or the cron lives in the pi-digest module; decided at specify) |
| `server/…/db/migrations/` | Log table, 4 config rows, test-address row |
| `MessageMicroservice` | New caller, unchanged |
| Children 1 and 2 | Consumed as they are; no change expected |
| Client | None, unless OQ-3 chooses typed controls |

## 8. Visual Reference

- Source: None
- Location: n/a. The family's mockup `changes/pi-activity-digest/mockup/star-email-digest-draft-2026-10-16.png` covers the email body, which child 2 already delivered
- Notes: backend scheduling and delivery. The parameters use the existing STAR Parameters page

## 9. Requirement Delta Preview

### ADDED
- 4 digest parameters, off by default, with read-time validation. Invalid or missing values mean "do not send", logged.
- A slot-due scheduler running weekly or biweekly on a weekday at HH:mm in the platform timezone.
- A per-PI period resolver based on the delivery log.
- Recipients: To PI, CC the de-duplicated delegates of all the PI's projects.
- Non-Prod To/CC redirect to a configured test address.
- An append-only delivery log (PI, period start/end, sent at, subject, To, CC, status, error, payload snapshot).
- Per-PI failure isolation.

### MODIFIED
- None. Children 1 and 2 are consumed unchanged.

### REMOVED
- None. No per-event delegate email exists today (§3).

## 10. Approach Options

| Option | How | For | Against |
|---|---|---|---|
| **A. Tick and check whether a slot is due** | A static `@Cron('*/15 * * * *')` reads the config, computes the latest slot due in the platform timezone, and runs it only if no run is recorded for that slot | Fits the existing static-cron pattern. Config changes apply on the next tick with no restart. Biweekly is simple date arithmetic. A unique slot key makes it idempotent across restarts and instances | Up to 15 minutes of lateness; needs a small run record (or a unique slot column) to act as the lock |
| B. Dynamic `CronJob` in `SchedulerRegistry` | Rebuild the job whenever the config changes | Fires on the exact minute | Nothing notifies the server of a config change, because the page writes `app_config` directly. Cron cannot express "every other week". Each instance schedules its own job, so a second instance sends twice |
| C. External scheduler (EventBridge to an endpoint) | Infrastructure triggers STAR | Exact timing; one trigger | An infrastructure change that the CI/CD pipeline and Dev on-prem do not cover. Out of scope for an app spec |

## 11. Recommended Approach

**Option A.** It is the smallest safe path: the cron pattern already exists, there is no infrastructure change, and the idempotence key also protects against double sends. Within the run:
- PIs are processed sequentially, or in bounded chunks (follow-up #3).
- Each PI is a try/catch that writes one log row.
- The run reads the config once at start, so a toggle mid-run does not split the batch.

"Sent" means **accepted by the broker**. The log records exactly that.

## 12. Risks, Dependencies, And Open Questions

| ID | Item | Proposed default |
|---|---|---|
| OQ-1 | **Non-Prod redirect (AC-1396):** does the message microservice already redirect by `environment`, or must STAR do it? | STAR redirects anyway with `SET_SAFE_EMAIL` plus a new test-address key: belt and braces, and it can be shown in tests |
| OQ-2 | **Biweekly anchor:** which weeks count as "on"? | The week of the last run recorded; the first run happens at the first matching slot after the digest is enabled |
| OQ-3 | **"Only System Admin can view and edit"**, but the generic page allows Technical Support too, and it has no typed controls | Accept the generic page. The server validates values and ignores invalid ones with a log. Typed controls and role narrowing become a follow-up. Alternative: add a SYSTEM_ADMIN-only digest settings form (adds client scope) |
| OQ-4 | **Platform timezone:** is it `date-format.timezone.iana` (Europe/Paris)? | Use it. Fall back to UTC with a log if it is missing |
| OQ-5 | Do PIs with no STAR account or no email get a Failed log row, or are they skipped silently? | A Failed row with a reason, so nothing disappears silently |
| OQ-6 | Bcc `INTERNAL_EMAIL_LIST`, as the status-workflow emails do (`function-handler.service.ts:63`)? | No. The log replaces it; 300 emails per run would flood the list |
| R-1 | **Release gate:** child 2's OQ-E2 copy sign-off is still owed. The digest must not be enabled on Prod before it | The default-off parameter is the gate |
| R-2 | Run cost: child 1 measured about 6 s for 304 PIs (read-only, Dev); the full-scan EXPLAIN is still owed (follow-up #1) | Run the EXPLAIN in the first task |
| R-3 | Snapshot size: 304 JSON payloads per run in the log, growing forever (append-only) | Measure the payload size at specify; a retention policy is a later decision |
| R-4 | **KZ-001:** a mocked `MessageMicroservice` makes the send path green without proving anything. The redirect and recipients must be asserted on the actual `EmailBody` built, and the log on real rows (scratch MySQL) | Design requirement |
| R-5 | PI-change limit R-1 from child 1 (a PI change on an existing contract is not detected) also limits who gets the digest | Accepted limit, carried forward |

## 13. Success Criteria

- With the digest disabled, a due slot sends nothing and logs that it was skipped.
- With the digest enabled, one due slot produces exactly one email and one log row per PI. Two ticks or two instances on the same slot send nothing extra.
- A PI's second digest starts exactly at the first one's `period_end`. A first digest covers 7 or 14 days.
- One PI failing (a thrown render or send) leaves every other PI Sent, and a Failed row with the error.
- Outside Prod, no real PI or delegate address appears in To or CC.
- Each log row contains the payload that was rendered.

## 14. Next Step

```text
/akili-specify changes/pi-activity-digest/pi-digest-schedule
```
