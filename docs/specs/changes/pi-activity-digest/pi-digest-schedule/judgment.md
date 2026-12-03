# Judgment Day — pi-digest-schedule design

- **Target:** `requirements.md` + `design.md` at commit `570833488`
- **Mode:** blind dual review, read-only judges. Judge A: `akili-reviewer` on Opus. Judge B: `akili-reviewer` on Sonnet. The author was Opus
- **Round:** 1 · **Date:** 2026-12-03
- **Verdicts:** A FAIL · B FAIL

## Frozen ledger (round 1)

### Confirmed by both judges

| ID | Severity | Finding | A | B | Orchestrator check |
|---|---|---|---|---|---|
| C-1 | **severe** | **P-15 is refuted at source.** `PiDigestModule` exports only `PiDigestEmailRenderer`, so `PiDigestService` cannot be injected from `CronModule`. The design never says which module hosts the delivery providers or `MessageMicroservice`, which is provided per module and is not global. The claim "children not changed" is false | J-A-1 (severe) | J-B-5 (warning; P-15 "not confirmed") | `pi-digest.module.ts:14-15` re-read: `exports: [PiDigestEmailRenderer]` |
| C-2 | **severity disputed** | Changing SEND_TIME, SEND_DAY or the timezone after a run produces a new `slot_at`, so the same day or week can send a **second** digest to real PIs | J-A-13 (suggestion) | J-B-1 (severe) | Reasoning confirmed |
| C-3 | warning | The run-level catch covers only steps 2–4. A throw in step 5 (delegate query) or in `runs.close` leaves the run `RUNNING` with no error, against R-PDS-009 and R-PDS-011 | J-A-3 | J-B-2 | — |
| C-4 | warning | A crash or failed insert between emit and the log insert means an email was sent with no SENT row, so the next period overlaps. §5.3's "nothing is lost" omits the duplicate | J-A-4 | J-B-8 | — |
| C-5 | warning | The §3.2 claim that "the snapshot is never null" contradicts the `aggregateForPi`-throws path, where the PI has no payload for its own period | J-A-9 | J-B-3 | — |
| C-6 | warning | The DD-2 `modeStart` definition is ambiguous (set union vs per-PI vote, former PIs counted). The cost of the exception path (permanent failures, a mid-run crash) is not bounded against NFR-PDS-002 | J-A-8 | J-B-4 | — |
| C-7 | warning | The DD-9 startup warning fires falsely for the biweekly off-week (and, B adds, when the digest was enabled mid-week) | J-A-7 | J-B-7 | — |

### Reported by one judge (suspect, not auto-fixed)

| ID | Severity | Judge | Finding | Orchestrator check |
|---|---|---|---|---|
| S-1 | severe | A (J-A-2) | **SEND_TIME 23:46–23:59 can never be due** with a `*/15` tick and a slot computed only for today. The digest silently never sends. DD-9's premise "missed only if no tick ran" is refuted | Reasoning confirmed: the last tick of the day is 23:45 |
| S-2 | warning | A (J-A-5) | `sendEmail` is fire-and-forget (`emit` not awaited), so a broker outage writes SENT for everyone and advances every period. `emitToPattern` already awaits with `firstValueFrom` | `broker-base.connection.ts:28-42` re-read: confirmed |
| S-3 | warning | A (J-A-6) | Prod vs non-Prod comes from the process env, but the claim and the period state live in the shared DB. A non-Prod process on the same DB writes SENT rows for real PIs after redirecting. On Dev, any developer's native run can win the claim | — |
| S-4 | warning | A (J-A-10) | An invalid or missing ENABLED value is not handled explicitly (R-PDS-001 requires the error log) | — |
| S-5 | warning | A (J-A-11) | The NFR-PDS-001 pool measurement is missing; the NFR-PDS-004 snapshot measurement is deferred; the EXPLAIN placement is inconsistent with proposal R-2 | — |
| S-6 | warning | A (J-A-12) | The requirements' biweekly scenario says "Monday 1/8/15 December", but 1 Dec 2026 is a **Tuesday** | `python3` → `Tuesday` |
| S-7 | warning | B (J-B-6) | The config reads must use the private `tryGetConfig` (`getConfig` throws and logs). It is not said whether an `is_active = 0` row counts as missing | — |
| S-8 | suggestion | B (J-B-9) | No sweep or labelling for a stale `RUNNING` row | — |
| S-9 | suggestion | B (J-B-10) | Seed descriptions with `:` text need parameterised inserts (`namedPlaceholders`) | — |
| S-10 | suggestion | B (J-B-11) | The DST test dates are Sundays; the Monday on each side should be tested | `python3` → 2026-03-29 `Sunday` |
| S-11 | suggestion | B (J-B-12) | DD-4 should be scoped to the explicit columns (the audit `timestamp` columns go through the driver) | — |
| S-12 | suggestion | A (J-A-14) | Index naming per `src/CLAUDE.md` §7; the DD-9 hook must be hosted in `CronModule`, because `PiDigestModule` also loads in the microservice context | — |

### Premise Ledger outcome

- **Confirmed by both:** P-1, P-2, P-4, P-5, P-6, P-7, P-8, P-12, P-13, P-14.
- **Not re-run (live data, external):** P-3, P-9, P-10, P-11.
- **Refuted:** P-15 (C-1).
- **Rows missing:** module wiring and exports (C-1), config read semantics (S-7), same-day double send (C-2), which processes share each DB (S-3), emit not awaited (S-2).

## Counts

Confirmed severe: 1 (C-1) · disputed severity: 1 (C-2) · confirmed warnings: 5 · suspect: 12 (1 severe) · contradictions in substance: 0.

## Round 1 correction

The owner chose (2026-12-03): **broad fix**; C-2 → block within the cycle (weekly 6 days, biweekly 13); S-1 → quarter-hour send times. Applied by the orchestrator in `68ab6edc7`: C-1 … C-7, S-1 … S-12.

## Re-judgment 1 (scoped: ledger + delta `570833488..68ab6edc7`)

- **Verdicts:** A **FAIL** · B **PASS**.
- **Ledger:** both judges mark every ID resolved, except C-2, which Judge A marks **partial**.

**Fix-caused findings:**

| ID | Severity | Judges | Finding | Orchestrator check |
|---|---|---|---|---|
| R-A-1 | **severe** | A | The cycle-guard window `[slot − N, slot)` misses a run that started **after** the new slot. Moving the send time earlier on a day that already ran sends a second digest | Reasoning confirmed |
| R-A-2 / R-B-1 | warning | A, B | `runs.close` and the interrupted sweep are not conditional on `RUNNING`. A sweep can be overwritten (both judges). A: the awaited emit has no timeout and stalls during an outage | `client-rmq.js:176-184` (10.4.15) re-read: the promise settles only in the `sendToQueue` callback |
| R-A-3 / R-B-2 | warning | A, B | requirements §1 "Not changing" still lists `MessageMicroservice`; the design's change list omits `EnvAppConfigUtil` | Confirmed |
| R-B-3 | warning | B | The glossary "Due slot" names only the biweekly rule | Confirmed |
| R-A-4 / R-B-5 | suggestion | A, B | "10 other modules" should be 5 | Confirmed |
| R-B-4 | suggestion | B | The startup warning repeats per restart and can be false after a config change | Accepted as a heuristic |
| R-A-5 | suggestion | A | A tick firing early at 23:45 misses the slot | Confirmed |

## Round 2 correction (final bounded round)

The re-judgment failed before round two, so the parent launched the final round. Applied: R-A-1 (open-ended guard window "started since `slot − N`", with a new scenario and tests); R-A-2 (30 s send timeout, conditional close and sweep, premise P-19); R-A-3; R-B-3; R-A-4; R-B-4 (requirement relaxed to "at startup", heuristic noted); R-A-5 (minute-floor comparison, an early-fire test).

## Re-judgment 2 (final; scoped: delta `68ab6edc7..bd45eb81d`)

- **Verdicts:** A **PASS** · B **PASS**. No severe finding remains, and none was caused by the fix.
- **Ledger:**
  - Resolved: R-A-1, R-A-3/R-B-2, R-B-3, R-A-4/R-B-5, R-B-4.
  - Partial: R-A-2/R-B-1. The conditional close and sweep are fixed; the timeout claim is not (F-2).
  - **Not resolved:** R-A-5 (F-1).
- **P-19:** confirmed by both. Judge A also traced `amqp-connection-manager` 4.1.14, `ChannelWrapper.js:172-205`.
- **Guard arithmetic** (weekly, biweekly, late prior run, first run, DST weeks): checked by both, with no false block or false pass under the calendar-day reading.

**Remaining findings (INFO; the protocol allows no further fix round):**

| ID | Severity | Judges | Finding |
|---|---|---|---|
| F-1 | warning | A, B | The minute **floor** is backwards: `floor(now) ≥ slot` is never looser than `now ≥ slot`, so a tick firing 5 ms early at 23:45 still misses the slot, and the planned test would be red. Fix: allow a tolerance (`now + 1 s ≥ slot`) or round to the nearest minute |
| F-2 | warning | A, B | 304 × 30 s = 9,120 s ≈ 2 h 32 min, which is **above** the 2 h sweep threshold, not "well below" it. Fix: a sweep threshold above the worst case, or a shorter timeout, or abort after K consecutive timeouts |
| F-3 | warning | A, B | An RxJS `timeout` only unsubscribes. The message stays queued in `ChannelWrapper` and is published on reconnect, so a FAILED row can sit on a delivered email (a systematic form of the C-4 overlap). Fix: pass the RMQ record option `timeout` so the wrapper drops the message, or accept the overlap |
| F-4 | suggestion | A | The run-level FAILED close should also be `WHERE status = 'RUNNING'` |
| F-5 | suggestion | A | State that `slot − N days` is computed in calendar days in the zone, not as fixed hours (DST edge) |
| F-6 | suggestion | A | The "Send time changed" scenario's "at least 6 days after 08:00" boundary disagrees with the guard on seconds |

## Terminal receipt

- Rounds: 2 fix rounds, 2 scoped re-judgments (exhausted).
- Round 1: 1 confirmed severe, 1 disputed, 5 confirmed warnings, 12 suspect.
- Round 2: 1 fix-caused severe (R-A-1), fixed.
- Final: 0 severe; 3 two-judge warnings and 3 suggestions recorded as INFO.
- Artifacts: commits `570833488` (target), `68ab6edc7` (round 1), `bd45eb81d` (round 2); this file.

**JUDGMENT: APPROVED ✅**

## Post-judgment adjustment (owner, 2026-12-03)

The owner chose "Adjust first". Applied F-1 … F-6 to `design.md` and `requirements.md`:
- F-1: `now + 1 s ≥ slot`.
- F-2: 4 h sweep threshold.
- F-3: RMQ record `timeout` option, new premise P-20, the residual folded into C-4 / R-5.
- F-4: every close is conditional.
- F-5: calendar-day arithmetic in the zone.
- F-6: scenario boundary wording.

**Annotation: fixed, not re-judged (F-1, F-2, F-3, F-4, F-5, F-6).** The terminal verdict above stands for the target as re-judged at `bd45eb81d`.
