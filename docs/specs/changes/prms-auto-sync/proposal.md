# Proposal — PRMS Auto-Sync on Approval and Save (AC-1829)

> **Answer first.** STAR pushes a result to PRMS **by itself**, in the background, at two moments: right after approval creates the result's version, and when the CGIAR Portfolio Contribution section is saved complete on that version. The push **always goes out from the version, never from the live row**. The manual Sync button becomes an admin-only retry. No new sync engine: the existing `ResultPrmsSyncService.sync()` is reused behind a server-side trigger that resolves the version itself.

> **Superseded in part (2026-12-03, Judgment Day F-10).** `requirements.md` and `design.md` are the source of truth. Corrections:
> - **Flow C is wrong.** A result rejected by PRMS is resent through **Update + re-approval**, not by saving the synced version (owner decision 2026-12-03; the synced version stays read-only).
> - **R-1 is resolved.** `dev` was merged into this branch at `b2f541386`, so `prms_resubmittable` / `PrmsPushStatus` are present.
> - **Call sites:** there is **one** approval hook (workflow `changeStatus`, which covers both client approval transitions) plus **one** save hook in `BilateralController`, not "both approval sites" / "three call sites".

## 1. Document Control

| Field | Value |
|---|---|
| Spec Path | `changes/prms-auto-sync` |
| Slug | `prms-auto-sync` — derived from free-text argument (AC-1829 brief) |
| Type | Change |
| Deliverable | software |
| Approval Mode | gated |
| Date | 2026-12-03 |
| Requirement source | Jira **AC-1829** (reporter M. Almanzar, assignee D. Casañas), read via Atlassian MCP 2026-12-03 + owner clarifications in chat 2026-12-03 |
| Related | AC-1441 (push), AC-1675 (bilateral status sync), AC-1799 (rename to CGIAR Portfolio); family `bilateral/prms-sync` (not a manifest child — see §12 R-6) |
| Depends on | `changes/prms-pending-review-lock` (on `dev`, **not** in this branch — see §12 R-1) |
| Parallel-safe | no — touches the same sync service/gate and client sidebar as the prms-sync family |

## 2. Intent

Results that are ready for PRMS should reach PRMS without anyone clicking a button. Users asked to remove the extra step because ready results stay unsynchronized when nobody clicks Sync. Admins keep a manual retry for connection/service failures.

## 3. Problem / Current Behavior

| # | Today | Evidence |
|---|---|---|
| 1 | A user must click **PRMS SYNC** in the result sidebar; nothing pushes on its own. | `result-sidebar.component.ts:263` `onPrmsSync()` → `POST_PrmsSync` |
| 2 | The button is enabled for any role that sees it when the result is Approved, the Pool Funding green check is on and `has_contribution === true`. No role rule on the client. | `result-sidebar.component.ts:140-151` `canSyncPrms` |
| 3 | Server accepts the sync from `CONTRIBUTOR`, `CENTER_ADMIN`, `SYSTEM_ADMIN` + result owner. | `result-prms-sync.controller.ts` `@Roles(...)` on `sync()` |
| 4 | **The server does not enforce "version only".** The endpoint pushes whatever row `ResultsUtil` resolved: the version when the request carries `reportYear`, the live row otherwise. No gate entry checks `is_snapshot`. Only the client convention (button used on a version) keeps the live row out. | `results.util.ts:41-50`; `eligibility/sync-gate.ts` `SYNC_GATE_ENTRIES` (no snapshot entry) |
| 5 | Approval creates the version: delete the year's version if it exists, then `SP_versioning`. Two call sites. | `green-checks.service.ts` `otherFunctions` → `green-checks.repository.ts` `createSnapshot`; `result-status-workflow/function-handler.service.ts` `createSnapshot` |
| 6 | Approval modal says *"The result was approved successfully."*; section save toast says *"Saved"*. | `submit-result-content.component.ts:454`; `pool-funding-alignment.component.ts` save toast |
| 7 | Once approved, the client hides the live version and shows the version; Pool Funding filled after approval is filled on the version. | Owner statement 2026-12-03 — `UNVERIFIED — confirm at source before relying on it` (owner: D. Casañas; check at specify) |
| 8 | The "pending review / approved blocks resubmission, rejected allows it" rule exists as gate entry `prms_resubmittable` + `PrmsPushStatus` (`never_pushed | pending_review | approved | rejected`). | `git show dev:…/eligibility/prms-push-status.ts`, commit `95c9c89dc` — **on `dev`, absent from this branch** |

## 4. Proposed Outcome

**Binding rule (omnipresent):** every PRMS push uses the result's **version** row (`is_snapshot = TRUE`) for the result's year. PRMS's response (e.g. the phase) is stored only on the version. Never the live row.

| Flow | Trigger | What happens |
|---|---|---|
| **A** Pool Funding filled on live, then approved (incl. PI submitting their own result straight to Approved) | Approval commits and the version exists | If the version is eligible and its section is green → background push from the version. Modal: **RESULT APPROVED** / *"The result was approved successfully and its information was sent to CGIAR."* |
| **B** Section incomplete at approval | Save of the section **on the version** with green check | Background push from that version. Toast: *"Your changes were saved and the information was sent to CGIAR."* At approval time: no push, current message kept. |
| **C** Rejected by PRMS | User fixes the section on the version and saves | Same as B — resent from the same version, no re-approval. |
| **D** Connection/service failure | — | Stays *Not synchronized*; Center Admin / System Admin retries with the **Sync** button (still version-only). |

Eligible = PRMS push status `never_pushed` (incl. last attempt failed) or `rejected`. `pending_review` and `approved` are never auto-pushed. Every attempt, refusal, error and rejection keeps being logged by the existing engine (`result_prms_sync_log`, history keyed by official code + year).

## 5. Scope

**Server**
- A trigger service (e.g. `PrmsAutoSyncTrigger`) that takes `(official_code, year)`, resolves the active version row server-side, checks eligibility + green check, and calls the existing `ResultPrmsSyncService.sync()` **fire-and-forget after commit**, with `.catch` + `LoggerUtil` (never rejects into the caller).
- Hook it at both approval sites (after `createSnapshot` commits) and in the Pool Funding alignment save (`bilateral.service.updateAlignment`) when the saved row is a version.
- New gate entry **`must_be_version`** (`is_snapshot = TRUE`), so no path — auto, button, future — can push a live row.
- Response flag so the client knows a push was triggered (e.g. `prms_sync_triggered: boolean`) on the approval and save responses.
- `@Roles` on `POST …/prms-sync` narrowed to `CENTER_ADMIN` (+ `SYSTEM_ADMIN` bypass).

**Client**
- Sync button rendered only for Center Admin / System Admin (`RolesService.isAdmin()`), still enabled only on a version.
- Approval modal and section save toast read the trigger flag to pick the message.
- Sidebar sync card refreshes its status after a triggered push (status goes to *Pending review* as soon as it is sent).

## 6. Non-Goals

- No change to payload builders, homologations, the Normalizer client or the decision webhook.
- No retry cron / queue; failure recovery is the admin button.
- No change to how versions are created, deleted or copied (`SP_versioning`, `SP_delete_result_version`).
- No push from the live row, ever — including for TIP (the TIP sync push stays as-is).
- No change to the bulk / TIP sync paths.

## 7. Affected Users, Systems, And Specs

| Who / what | Impact |
|---|---|
| PI / PI delegate | Approval may now send to PRMS; new modal copy |
| Contributors | Lose the Sync button; saves on an approved version may send to PRMS |
| Center Admin / System Admin | Keep Sync as retry |
| `result-prms-sync` (service, gate, controller) | New gate entry, narrowed roles, reused `sync()` |
| `green-checks`, `result-status-workflow` | Post-commit hook after `createSnapshot` |
| `bilateral` (alignment save) | Post-save hook on versions |
| Client `result-sidebar`, `submit-result-content`, `pool-funding-alignment` | Button visibility, messages, refresh |
| Specs | `bilateral/prms-sync/*` (sync-engine, sync-button-ux, center-admin-resync), `changes/prms-pending-review-lock` |

## 8. Visual Reference

- Source: Jira reference — the current **Result Approved** modal (screenshot mentioned in AC-1829, not attached).
- Location: none in repo.
- Notes: no new screens; only copy changes and hiding a button. No mockup needed.

## 9. Requirement Delta Preview

### ADDED
- Automatic background push after approval creates the version, when the version is eligible and the section is green (AC-1829 §3).
- Automatic background push when the section is saved complete on an approved, eligible version (AC-1829 §2).
- Server gate: push refused unless the row is a version (`must_be_version`).
- New approval-modal and save-toast messages when a push was triggered (AC-1829 §6).

### MODIFIED
- Manual Sync: visible and allowed only for Center Admin / System Admin (AC-1829 §4), client and server.
- Sync status moves to *Pending review* as soon as the push is sent (AC-1829 §5) — already true for an accepted ingest; confirm at specify.

### REMOVED
- Contributors' ability to trigger a PRMS push manually.

## 10. Approach Options

| Option | Description | Trade-off |
|---|---|---|
| **A (recommended)** Server-side trigger, post-commit, fire-and-forget | Approval/save services call a trigger that resolves the version and runs the existing `sync()` in background | Single source of truth; works for every client and for PI-direct approval; no new infra. Background errors need logging, not UI |
| B Client chains `POST prms-sync` after approve/save | Client fires the existing endpoint after success | Smallest diff, but depends on the browser staying open, cannot be guaranteed for every approval path, and the role narrowing would block it for PIs |
| C Queue (RabbitMQ `ARI_QUEUE`) message per push | Publish an event, microservice consumes and syncs | Durable retries, but new event contract + consumer for a feature whose recovery is already a human retry |

## 11. Recommended Approach

**Option A.** It is the only option that honours "push from the version" server-side for every trigger, keeps the PI-direct-approval path covered, and lets the Sync button be narrowed to admins without breaking the automatic path. It reuses the engine as-is; the new code is one trigger, one gate entry and hooks at three call sites.

## 12. Risks, Dependencies, And Open Questions

| ID | Item | Handling |
|---|---|---|
| R-1 | **Eligibility rule lives on `dev`** (`prms_resubmittable`, `PrmsPushStatus`, commit `95c9c89dc`); this branch does not contain `dev`. | Owner decides before specify: bring `dev` into this branch, or branch again from `dev`. |
| R-2 | Rejected resend vs `not_already_synced`: that gate refuses `is_synced_to_prms = TRUE`. Whether a PRMS REJECT leaves that flag TRUE on the version — which would block flow C — is `UNVERIFIED — confirm at source before relying on it` (owner: specify phase). | Specify pins it; if TRUE, the gate order/condition is adjusted so `rejected` passes. |
| R-3 | Post-commit timing: the approval runs inside a transaction (`function-handler` uses an `EntityManager`); a push fired before commit would read no version. | Fire only after commit; test with the version absent before commit (KZ-001: assert on the real order, not a mock sequence). |
| R-4 | Background work outlives the HTTP request: request-scoped providers (`CurrentUserUtil`, `ResultsUtil`) may be gone. The engine reads `currentUser.user_id` for the log row. | Pass the user id explicitly into the trigger/`sync()`; no request-scoped reads inside the background call. |
| R-5 | Approval UX says "sent to CGIAR" before PRMS answers. | Copy says *sent*, not *accepted* (matches AC-1829); status shows *Pending review* (K-016: pair latency with a visible state). |
| R-6 | Family manifest is a closed set; this spec is not a child of `bilateral/prms-sync`. | Kept under `changes/`; owner may ask to add it as family child 8 (manifest edit + HITL). |
| R-7 | Concurrent double-trigger (approve + immediate save). | Existing `claimAttempt` collision returns 409 → logged, not surfaced. |
| R-8 | `reporting_year` gate stays: only the configured reporting year's version is auto-pushed. | Owner-assumed 2026-12-03; confirm at specify. |
| OQ-1 | Should the auto-trigger also cover an admin "Edit all" save on Approved that is not the Pool Funding section? | Default: no — only the CGIAR Portfolio Contribution save (AC-1829 §2). |

Kaizen: **KZ-001** (staging lineage) — assert the post-commit order and the version resolution on real behaviour, not on a mocked call sequence; **KZ-017** — state what the trigger tests cannot reach (background execution after the response).

## 13. Success Criteria

- Approving an eligible result with a green section produces exactly one push, from the **version** row, without a click; the modal shows the new copy.
- Saving the section complete on an approved eligible version produces one push from that version; incomplete save produces none.
- A Rejected result is resent from its version after a complete save; `pending_review` / `approved` are never auto-pushed.
- No request path can push a live row (gate test: live row → refused).
- Contributors no longer see the Sync button and get 403 from the endpoint; Center/System Admin can still retry.
- Save and approval never fail or roll back because of a PRMS error.

## 14. Next Step

```text
/akili-specify changes/prms-auto-sync
```
