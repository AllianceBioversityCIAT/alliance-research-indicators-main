# Requirements — Results / PRMS Auto-Sync on Approval and Save

- **Module:** results (PRMS sync)
- **Spec id:** 2026-12-prms-auto-sync
- **Spec path:** `changes/prms-auto-sync`
- **Status:** draft
- **Type:** Change · **Deliverable:** software · **Depth:** Standard
- **Approval Mode:** gated
- **Owner:** David Casañas (ARI)
- **Linked PRD section:** [`docs/prd.md`](../../../prd.md) §3.5 (PRMS as downstream consumer)
- **Linked tickets:** Jira **AC-1829** (related AC-1441, AC-1675, AC-1799)
- **Extends:** `bilateral/prms-sync/sync-engine`, `changes/prms-pending-review-lock` (archived 2026-11-19, on `dev`)
- **Branch base:** `dev` merged into the AC-1829 branch at `b2f541386` (owner decision 2026-12-03)
- **Last updated:** 2026-12-03

---

## 1. Executive Summary

STAR sends a result to PRMS **automatically, in the background**, when one of two things happens: approval creates the result's **version**, or the **CGIAR Portfolio Contribution** section is saved complete on that version. **Every push goes out from the version row and never from the live row.** That rule holds on every path. The manual **Sync** button stays only for Center Admins and System Admins, as a retry. A result rejected by PRMS is fixed through the existing Update → re-approval flow, and re-approval triggers the automatic push (owner decision 2026-12-03).

## 2. Glossary

| Term | Meaning |
|---|---|
| **Version** | The `results` row with `is_snapshot = TRUE` for one official code + year. `SP_versioning` creates it on approval. PRMS data such as the phase is stored only here. |
| **Live row** | The `results` row with `is_snapshot = FALSE`. It is never pushed. |
| **PRMS push status** | The year's status derived from PRMS push history: `never_pushed`, `pending_review`, `approved` or `rejected` (from `changes/prms-pending-review-lock`). |
| **Eligible** | The PRMS push status is `never_pushed` or `rejected` (i.e. resubmittable) **and** the version has `is_synced_to_prms = FALSE`. |
| **Section complete** | The `pool_funding_alignment` green check is on (`pool_funding_alignment_validation`) **and** the alignment answers *contributes* (`has_contribution = TRUE`). |
| **Auto-push** | A push started by the server without a user clicking Sync. |
| **Trigger flag** | The `prms_sync_triggered` boolean that tells the client whether a push was started. |

## 3. System Context & Scope

**Today**
- Pushing to PRMS needs a click on **PRMS SYNC** in the result sidebar (`result-sidebar.component.ts` → `onPrmsSync`, `POST results/:code/prms-sync`).
- The server allows `CONTRIBUTOR`, `CENTER_ADMIN`, `SYSTEM_ADMIN` + result owner (`result-prms-sync.controller.ts` → `sync()` `@Roles`).
- The server pushes whatever row `ResultsUtil` resolved: the version when the request has `reportYear`, the live row otherwise (`results.util.ts` → `setup`). No gate entry checks `is_snapshot` (`eligibility/sync-gate.ts` → `SYNC_GATE_ENTRIES`).
- Every client approval, including a PI submitting their own result straight to Approved, runs through `POST results/status/workflow/change-status/:code/to-status/6`. The `createSnapshot` workflow function runs inside that transaction (`result-status-workflow.service.ts` → `changeStatus`; migrations `1768337872380`, `1768594523277` → `function_name: createSnapshot`). The response carries no data (`data: result` where `changeStatus` resolves `undefined`).
- After a push PRMS accepted, `is_synced_to_prms` stays TRUE on that version. The section becomes read-only and saving it returns 409 (`bilateral.service.ts` → `updateAlignment` `ConflictException('Result is already synced to PRMS')`). Re-approval re-creates the version with `is_synced_to_prms = 0` (archived `prms-pending-review-lock` requirements §context, citing `SP_versioning`'s column list).
- After an approval from the review modal, the client navigates to the newest version (`submit-result-content.component.ts:383-390`). The sidebar **Approve** action does not (`result-sidebar.component.ts:689-706`), so a later save there resolves the live row. This spec closes that gap (R-PAS-003, design DD-8).
- Two server-only approval paths also create versions and are **not** auto-pushed: legacy `PATCH results/green-checks/change/status` and bulk `ResultsService.customStatus`. No STAR client screen calls them (design P-16).

**In scope:** server trigger at approval and at section save, a version-only gate entry, narrowed Sync roles, the trigger flag on two responses; client button visibility, confirmation copy and a status refresh after an auto-push.

**Not changing:** payload builders, homologations, the Normalizer client, the decision webhook, version creation (`SP_versioning` / `SP_delete_result_version`), the TIP sync push. Bulk/legacy approvals (`green-checks/change/status`, `customStatus`) keep working and are not auto-pushed.

## 4. Stakeholders / Personas

| Persona | Interest |
|---|---|
| PI / PI delegate | Approving a ready result sends it to PRMS with no extra click |
| Contributor | Completing the section on an approved result sends it; loses the manual button |
| Center Admin / System Admin | Keeps Sync as the retry after a connection or service error |
| PRMS / Science Program reviewers | Receive results without waiting on a manual step |

## 5. Functional Requirements

### R-PAS-001 — Every PRMS push goes out from the version

The system SHALL push a STAR result to PRMS only from its version row, on every trigger (auto at approval, auto at save, manual Sync).

#### Scenario: Manual sync on the live row is refused
- GIVEN an Approved STAR result whose year version exists
- WHEN `POST results/:code/prms-sync` is called **without** `reportYear` (the request resolves the live row)
- THEN the response is `409` with a description saying only the result version can be sent to PRMS
- AND no `result_prms_sync_log` row is written
- BUT it must NOT call the PRMS Normalizer

#### Scenario: Auto-push resolves the version itself
- GIVEN an approval or a save that triggers a push
- WHEN the server starts the push
- THEN it resolves the row by official code + year + `is_snapshot = TRUE` + `is_active = TRUE` + platform STAR
- AND IT MUST NOT use the request's resolved row id
- BUT if no such version exists, no push starts and the trigger flag is `false`

#### Scenario: TIP sync is not affected
- GIVEN the TIP sync pushing a TIP result (`origin = TIP_SYNC`, platform TIP)
- WHEN it calls the sync engine
- THEN the version-only rule does not refuse it (TIP keeps its current behaviour)

### R-PAS-002 — Auto-push after approval

The system SHALL start a background push from the new version after an approval commits, when the version is eligible and its section is complete.

#### Scenario: Approval with the section complete (incl. PI direct approval)
- GIVEN a STAR result whose Pool Funding was filled (and green, contributing) before approval
- WHEN a PI or PI delegate approves it, or a PI submits their own result straight to Approved (`to-status/6`)
- THEN the status change commits and the version is created as today
- AND after the commit a push starts from that version
- AND the response data carries `prms_sync_triggered: true`
- AND IT MUST start the push only after the transaction that created the version has committed

#### Scenario: Approval with the section incomplete
- GIVEN the section is not green, or `has_contribution` is not TRUE
- WHEN the result is approved
- THEN no push starts, no sync log row is written, and `prms_sync_triggered: false`

#### Scenario: Approval of a result not eligible
- GIVEN the year's PRMS push status is `pending_review` or `approved`, or the result year is not the configured reporting year, or the PRMS sync feature flag is off
- WHEN the result is approved
- THEN no push starts and `prms_sync_triggered: false`
- BUT the approval still succeeds

#### Scenario: Re-approval of a result PRMS rejected
- GIVEN the year's PRMS push status is `rejected`
- WHEN the result is updated and approved again (version re-created with `is_synced_to_prms = 0`)
- THEN a push starts from the re-created version, exactly as for a first approval

### R-PAS-003 — Auto-push after saving the section on the version

The system SHALL start a background push when the CGIAR Portfolio Contribution section is saved on an Approved, eligible version and the section is complete after the save.

#### Scenario: Complete save on the version
- GIVEN an Approved STAR result's version, eligible, section incomplete
- WHEN the user saves the section on the version and the save makes it complete
- THEN the save succeeds as today
- AND after the save commits a push starts from that version
- AND the response data carries `prms_sync_triggered: true`

#### Scenario: Incomplete save
- GIVEN the same version
- WHEN the user saves and the section is still not complete
- THEN no push starts, no sync log row is written, and `prms_sync_triggered: false`

#### Scenario: Save on a live row
- GIVEN a save that resolves a live row (`is_snapshot = FALSE`)
- WHEN it succeeds
- THEN no push starts and `prms_sync_triggered: false`

#### Scenario: Sidebar Approve lands on the version
- GIVEN a user approves from the result sidebar **Approve** action
- WHEN the approval succeeds
- THEN the client navigates to the result's newest version (`?version=<year>`), as the review modal already does
- AND IT MUST make a later section save on that screen resolve the version, not the live row

#### Scenario: Save on a result that is not Approved
- GIVEN a version or live row whose status is not Approved
- WHEN the section is saved complete
- THEN no push starts and `prms_sync_triggered: false`

### R-PAS-004 — The push never affects the triggering action

The system SHALL run the auto-push in the background so it never blocks, delays, fails or rolls back the approval or the save.

#### Scenario: PRMS or transport failure
- GIVEN a triggered push whose Normalizer call fails (timeout, 5xx, transport error) or that the engine refuses
- WHEN the failure happens
- THEN the approval or save response is unaffected (same status, data, description as without the push)
- AND the attempt is recorded by the existing engine (outcome in `result_prms_sync_log`)
- AND the failure is logged with the result official code, year and the reason (`LoggerUtil`)
- BUT it must NOT surface as an unhandled promise rejection

#### Scenario: Response time
- GIVEN a triggered push
- WHEN the approval/save responds
- THEN the response does not wait for the Normalizer call

### R-PAS-005 — Manual Sync is admin-only

The system SHALL let only Center Admins and System Admins trigger a manual PRMS push.

#### Scenario: Admin retries
- GIVEN a Center Admin or System Admin on an Approved, eligible version
- WHEN they click **Sync**
- THEN the push runs as today

#### Scenario: Non-admin calls the endpoint
- GIVEN a user with only `CONTRIBUTOR` (PI, delegate, contributor)
- WHEN they call `POST results/:code/prms-sync`
- THEN the response is `403`
- AND no sync log row is written

#### Scenario: Button visibility
- GIVEN any user who is not a Center Admin or System Admin
- WHEN they open an approved result
- THEN the Sync button is not rendered
- AND for an admin it renders with today's enable rules (approved, green, contributing, not already synced) **plus a new one: the version is being viewed**

#### Scenario: Admin on the live row
- GIVEN a Center Admin viewing an approved result without `?version` (live row)
- WHEN the sidebar renders
- THEN the Sync button is disabled with the tooltip *"Open the approved version of this result to sync it to PRMS."*
- BUT it must NOT stay enabled and then fail with the `must_be_version` 409

#### Scenario: Push in progress (amended 2026-12-03, owner-approved after HITL)
- GIVEN an action that returned `prms_sync_triggered: true`, or a status whose last attempt is a **live** `IN_FLIGHT` (younger than the server's in-flight live window, `PRMS_IN_FLIGHT_LIVE_WINDOW_MS`, plus the client's clock tolerance between the DB host and the browser; amended 2026-12-03 after the T-08b review: an orphaned `IN_FLIGHT` that never settles must not lock Sync, because the admin's click is what expires it)
- WHEN the sidebar renders for an admin
- THEN the Sync button is disabled with the tooltip *"This result is being sent to PRMS."*
- AND the PRMS area shows a "Sending to PRMS…" state until the attempt settles or the refresh window ends
- AND a live `IN_FLIGHT` read without a trigger (a reload, or a second admin) starts the same bounded refresh, so the state clears when the attempt settles without another reload
- BUT it must NOT offer a second push while the first is in flight
- BUT it must NOT lock Sync for an `IN_FLIGHT` attempt older than the live window (the admin retry is the recovery path)

### R-PAS-006 — Confirmation messages

The client SHALL tell the user when an action sent the result to CGIAR, based only on the trigger flag.

#### Scenario: Approval that triggered a push
- GIVEN an approval whose response has `prms_sync_triggered: true`
- WHEN the confirmation shows (review modal global alert **and** sidebar Approve toast)
- THEN the title is **RESULT APPROVED** and the message is *"The result was approved successfully and its information was sent to CGIAR."*

#### Scenario: Approval with no push
- GIVEN `prms_sync_triggered` is `false` or absent
- WHEN the confirmation shows
- THEN today's title and message are kept: **RESULT APPROVED** / *"The result was approved successfully."* (review modal); `Result approved` / *"The result has been approved successfully."* (sidebar toast)

#### Scenario: Save that triggered a push
- GIVEN a section save whose response has `prms_sync_triggered: true`
- WHEN the success toast shows
- THEN its message is *"Your changes were saved and the information was sent to CGIAR."*
- AND in any other case the save keeps its current message

### R-PAS-007 — Status visible after an auto-push

The client SHALL refresh the result's PRMS sync status after an auto-push so the user sees it move without reloading.

#### Scenario: Status moves to Pending review
- GIVEN an action that returned `prms_sync_triggered: true`
- WHEN PRMS accepts the push
- THEN within the refresh window the sidebar PRMS card shows **Pending review**
- AND if PRMS rejects or the transport fails, the card shows the outcome the history records (rejection reason, or not synchronized)
- AND the refresh window covers the Normalizer's 30 s transport ceiling (every 5 s, up to 40 s)
- BUT it must NOT poll indefinitely: refresh stops after the window or once a new history entry appears

### R-PAS-008 — A failed push is visible (added 2026-12-04, owner-approved after HITL)

The client SHALL tell the user when the last PRMS push for the result did not go through, with a message that depends on the failure kind and on whether the user can retry with Sync.

Failure kinds, from `last_attempt.outcome` in `GET prms-sync`:
- **Technical** (a retry may work): `TRANSPORT_FAILED`, `RETRYABLE`, `UNKNOWN`, `AUTH_FAILED`, and an `IN_FLIGHT` attempt older than the live window (R-PAS-005 "Push in progress"; the server stopped mid-push).
- **Data** (a retry will fail the same way): `REJECTED_BY_PRMS`, `REFUSED_BY_STAR`.

#### Scenario: Admin, technical failure
- GIVEN the last attempt failed for a technical reason
- WHEN the sidebar renders for an admin
- THEN the PRMS area shows *"This result couldn't be sent to PRMS. Please try again later with Sync. If the problem continues, contact support."*

#### Scenario: Admin, data failure
- GIVEN the last attempt failed for a data reason
- WHEN the sidebar renders for an admin
- THEN the PRMS area shows *"PRMS didn't accept this result, so trying again won't help. Please contact support."*

#### Scenario: Non-admin, any failure
- GIVEN the last attempt failed for any reason
- WHEN the sidebar renders for a user who cannot see the Sync button
- THEN the PRMS area shows *"This result couldn't be sent to PRMS. Please contact support."*

#### Scenario: The notice clears
- GIVEN a failure notice is shown
- WHEN a later attempt is `ACCEPTED`, or a push is in progress
- THEN the notice is not shown ("Sending to PRMS…" wins while a push is live)
- AND when the bounded refresh observes the failure, the notice appears without a reload
- BUT it must NOT show for a result with no attempt, or whose last attempt is `ACCEPTED`
- BUT it must NOT use a new colour: existing error tokens and a PrimeNG icon only, and the text is exposed to assistive tech (not tooltip-only)
- BUT it must NOT show the raw `failure_reason` returned for a refused push: it can be very technical, and the attempt log keeps it for support (owner decision 2026-12-04; narrows AC-1829 criterion 5 "the rejection reason returned by PRMS is shown" to PRMS review decisions, which the PRMS card already shows)

## 6. Non-Functional Requirements

| ID | Category | Target | How verified |
|---|---|---|---|
| NFR-PAS-001 | reliability | A push failure never changes the approval/save HTTP status or body | Unit: trigger rejects → controller response identical |
| NFR-PAS-002 | performance | Approval/save latency does not include the Normalizer call | Unit: trigger is not awaited (stub never resolves → response still returns) |
| NFR-PAS-003 | observability | Every auto-push attempt or skip with a reason is logged via `LoggerUtil` with official code + year | Unit on the trigger |
| NFR-PAS-004 | security | Non-admin `POST prms-sync` → 403 (allowed + denied cases, KZ-017: assert on the guard metadata **and** a denied request) | Controller spec + e2e/denied |
| NFR-PAS-005 | a11y | New copy keeps WCAG 2.1 AA; status change announced via the existing card | Review at HITL |

## 7. Defect Classes → Gates

| Defect class | Gate |
|---|---|
| Live row pushed | Gate-entry unit test (live row → refused) **and** trigger unit test asserting the resolved id is the version id |
| Push fires before the version commits | Unit test where the trigger is invoked only after the transaction promise resolves (ordering asserted on real call order with a deferred transaction) |
| Push fires for an incomplete/ineligible result | Trigger unit tests per skip reason; assert `sync()` not called and no log insert |
| Failure leaks into the approval/save | Controller/service test with a rejecting trigger → same response |
| Non-admin can push | Controller metadata + denied request test |
| Wrong confirmation copy | Client component specs on both approval surfaces and the save toast, true/false/absent flag |
| Type mismatch on the new response field | `npm run build` (both packages) + `tsc -p tsconfig.spec.json` on touched client specs |
| Real background behaviour on a real DB/PRMS TEST | **No automated gate** — HITL on Dev: approve a ready result, check the sync log row + PRMS card |

## 8. Requirement ID Index

| ID | Title |
|---|---|
| R-PAS-001 | Every PRMS push goes out from the version |
| R-PAS-002 | Auto-push after approval |
| R-PAS-003 | Auto-push after saving the section on the version |
| R-PAS-004 | The push never affects the triggering action |
| R-PAS-005 | Manual Sync is admin-only |
| R-PAS-006 | Confirmation messages |
| R-PAS-007 | Status visible after an auto-push |
| R-PAS-008 | A failed push is visible (added 2026-12-04) |
| NFR-PAS-001…005 | Reliability, performance, observability, security, a11y |

## 9. Assumptions, Dependencies, Risks

- Depends on `changes/prms-pending-review-lock` (`prms_resubmittable`, `PrmsPushStatus`), now in this branch via the `dev` merge.
- Rejected results: Update + re-approval (owner decision 2026-12-03). The synced version stays read-only. No unlock.
- Only the configured reporting year is auto-pushed (existing `reporting_year` gate kept).
- Risk: the confirmation says "sent", not "accepted". The PRMS card carries the real outcome (R-PAS-007).

## 10. Open Questions

| # | Question | Owner | Target |
|---|---|---|---|
| OQ-1 | ~~Refresh window for R-PAS-007~~ — resolved: every 5 s for up to 40 s (Judgment Day F-7) | D. Casañas | closed 2026-12-03 |

## 11. Sign-off

- [ ] Engineering lead — D. Casañas
- [ ] MEL / product owner — M. Almanzar (AC-1829 reporter)
