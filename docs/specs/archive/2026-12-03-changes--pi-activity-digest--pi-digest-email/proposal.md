# Proposal — PI digest email content (AC-1827)

> **In one line:** a server-side renderer that turns one `PiDigestPayload` (child 1) into an email **subject + HTML body**, laid out as the reporting team's draft (4 of its 5 sections; Announcements is out). Nothing is sent here. Child 3 sends it. Child 2 of 3 in the PI Activity Digest family.

---

## 1. Document Control

| Field | Value |
|---|---|
| Spec Path | `changes/pi-activity-digest/pi-digest-email` |
| Parent Spec | [`changes/pi-activity-digest`](../family.md) (row 2) |
| Type | Change |
| Deliverable | software |
| Approval Mode | gated |
| Requirement source | Jira [AC-1827](https://cgiarmel.atlassian.net/browse/AC-1827) (epic AC-1825), read 2026-11-30 via Jira MCP; **overridden on layout** by the owner decisions below |
| Visual source | Reporting team email draft, 2026-10-16: [`../mockup/star-email-digest-draft-2026-10-16.png`](../mockup/star-email-digest-draft-2026-10-16.png) |
| Owner decisions (2026-11-30, chat) | **OQ-7:** the draft wins: its sections, order and wording. AC-1827 is to be updated to match. **Announcements and Support:** out of scope (no data source), follow-up spec. **`no_activity`:** unchanged from child 1 (DD-11); the counts-only email stays for the rare case |
| Depends on | `changes/pi-activity-digest/pi-digest-aggregation`: **satisfied**, archived 2026-11-27 ([archive](../../../archive/2026-11-27-changes--pi-activity-digest--pi-digest-aggregation/)) |
| Parallel-safe | no (same module and branch as child 3) |
| Branch | `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications` |
| Date | 2026-11-30 |

---

## 2. Intent

Turn the payload into an email that a PI and their delegates can read in under a minute. It should say what needs action, what happened and how the portfolio looks, and every line should link to the STAR screen where the reader can act. Keeping the renderer separate from delivery means child 3 only has to schedule and send.

## 3. Problem / Current Behavior

- The payload exists: `PiDigestPayloadDto` with `pi`, `period`, `no_activity`, `updates`, `statistics` and `pending` (`domain/entities/pi-digest/dto/pi-digest-payload.dto.ts:195-213`). Nothing renders it. The only consumer is the SYSTEM_ADMIN JSON endpoint `GET /api/pi-digest/preview` (`pi-digest.controller.ts:34,40,77`).
- Email bodies in STAR are **Handlebars templates stored in the `sec_template` table**. They are looked up by name with `is_active = true` and compiled with the data (`shared/auxiliar/template/template.service.ts:11-26`). Names are listed in `TemplateEnum` (`template.enum.ts:1-16`).
- New templates are seeded by migration. The latest precedent is `1786045516418-insertCapdevBulkSummaryTemplate.ts:1-25`: an exported HTML constant, mirrored on disk for review, and a spec asserting the two are byte-identical (KZ-001 guard).
- Sending goes through `MessageMicroservice.sendEmail({ to, cc, bcc, subject, message: { socketFile } })` (`tools/broker/message.microservice.ts:24-47`). That belongs to child 3.
- Result deep links follow the pattern `${ARI_CLIENT_HOST}/result/<PLATFORM>-<code>/general-information` (`result-status-workflow.repository.ts:262`). The payload's `result_code` is already `<PLATFORM>-<official_code>` (`pi-digest.repository.ts:87`), so a link needs nothing beyond the payload. Whether the STAR client opens a `TIP-` code on that route: `UNVERIFIED — confirm at source before relying on it` (`resultExistsResolver`, `app.routes.ts:94-97`).
- Client routes available for the other links: `my-pi-delegates` (`app.routes.ts:233`), `cgiar-portfolio-contribution-monitor` (`:243`, guarded by `pooledFundingMonitorGuard`), `project-detail/:id` (`:207`), `results-center` (`:193`).
- AC-1827 asks for "the standard STAR email template from the centralized email architecture (AC-1186)". The repo does not mention AC-1186 anywhere (grep over `docs/`, `server/…/src` and `client/…/src`, 2026-11-30, only the family manifest matches). Existing templates are standalone HTML documents. `UNVERIFIED — confirm at source before relying on it`: whether AC-1186 defines a shared layout that must be reused (OQ-E1).
- `result_events` come out of child 1 in first-seen order, not chronological order (child-1 archive note #5, validation A-5).
- On Dev, 304 of 304 PIs measured `no_activity = false`, because a project with no delegate counts as activity (child 1 DD-11). The counts-only email will almost never fire (child-1 archive note #4). The owner confirmed on 2026-11-30 that this is intended.

## 4. Proposed Outcome

A pure `PiDigestEmailRenderer` in the existing `pi-digest` module: `render(payload) → { subject, html }`.

Layout (draft order and wording). A section with no lines is **hidden** (AC-1827 §1, draft "[If any]"):

| # | Section (draft wording) | Lines come from | Line format |
|---|---|---|---|
| — | Subject | `period` | `STAR Portfolio Digest \| 1-15 November 2026` |
| — | Opening | — | "Hello," + "This digest summarizes relevant reporting activity across the portfolio of projects under your responsibility since the previous update." |
| 1 | **Portfolio Overview** | `statistics` | Projects covered · with reporting activity · with no results reported (count) · New results reported · Results synchronized to PRMS · Delegate changes |
| 2 | **Action Required** | `pending` | `Project \| <Indicator> Awaiting Delegate Approval \| View Result` · `Project \| <Indicator> Awaiting PRMS Synchronization \| View Result` · *proposed:* `Project \| No Reporting Delegate Assigned \| Manage Delegates` (D-1) |
| 3 | **Activity Since Last Digest** | `updates` | Result events (`<Indicator> Approved`, `… Synchronized to PRMS`, `… Submitted in TIP`, `OICR Approved \| View OICR`); `<Name> Added/Removed as Reporting Delegate by <Actor>`; *proposed:* `New Project Assigned` (D-1). Sorted by date, newest first (archive note #5) |
| 4 | **Projects with No Results Reported** | `statistics.projects_without_results` | `Project <code> — <title>` |
| ~~5~~ | ~~Announcements and Support~~ | — | **Out** (owner, 2026-11-30) |
| — | Closing | — | "View Additional Details in STAR — [Open STAR]" + the draft's closing paragraph + "Kind regards, STAR Reporting Team" |

**Counts-only version** (`no_activity = true`): Portfolio Overview only, plus one line saying there were no changes or pending tasks in the period (AC-1827 §5).

The template is seeded in `sec_template` under a new `TemplateEnum.PI_ACTIVITY_DIGEST`. The HTML constant is mirrored on disk and guarded byte-for-byte, as in the CapDev precedent. Copy edits by the reporting team then need only a migration, not a code change.

## 5. Scope

- `PiDigestEmailRenderer` (pure) and a view-model builder that maps payload to template fields. It owns: sort order, merging of same-result events, labels, links, section visibility and date formatting.
- New `TemplateEnum` value plus a seed migration with the HTML. The HTML is mirrored on disk with a byte-identity spec.
- Link building from `AppConfig.ARI_CLIENT_HOST`, normalized in the view builder (*specify: `COMPLETE_CLIENT_HOST` is not used, design §2.2*).
- **Verification seam (D-2):** `GET /api/pi-digest/preview?format=html` (SYSTEM_ADMIN) returns the rendered HTML for one PI on Dev. It sends nothing.
- Unit specs, plus one test that compiles the **real seeded template** with Handlebars against fixture payloads (KZ-001: no mocked template).

## 6. Non-Goals

- Sending, recipients (To PI / CC delegates), the cron, STAR Parameters, the non-Prod redirect and the delivery log. All of that is child 3 (AC-1828).
- Announcements and Support, and any content admin for it.
- Changing child 1's SQL or rules. That includes `no_activity` (DD-11).
- Any STAR client (Angular) change.
- Rendering `delegates_per_project` and `results_submitted_reporting_year`. They are in the story but not in the draft. The payload keeps them and the email does not show them (owner: the draft wins).
- Updating Jira AC-1827 from this command. The text is proposed in §12; posting it is a separate, confirmed step.

## 7. Affected Users, Systems, And Specs

| Area | Impact |
|---|---|
| `domain/entities/pi-digest/` | + renderer, view-model, specs; controller gains `format=html` (D-2) |
| `shared/auxiliar/template/enum/template.enum.ts` | + `PI_ACTIVITY_DIGEST` |
| `db/migrations/` | + one seed migration (`sec_template` row). **Migration on the shared Dev DB: the owner applies it** |
| `sec_template` table | one new row; no schema change |
| Readers | PIs and delegates (via child 3); the reporting team, for copy approval (AC-1827 §5) |
| Related specs | child 1 (archived, payload contract) · child 3 (consumer) · `results/capdev-bulk-upload-notification` (template pattern) |

## 8. Visual Reference

- Source: reporting team email draft (an image of an Outlook email), 2026-10-16
- Location: [`docs/specs/changes/pi-activity-digest/mockup/star-email-digest-draft-2026-10-16.png`](../mockup/star-email-digest-draft-2026-10-16.png)
- Notes: the draft is plain text with bullets and bold headings, so it gives no visual design. Styling (colors, logo, header) depends on OQ-E1 (AC-1186). If there is no shared layout, the email follows the CapDev template's plain HTML. No mockup was generated; the draft is enough to specify against.

## 9. Requirement Delta Preview

### ADDED Requirements

- One subject + HTML body per payload, in the section order of §4. Empty sections are hidden.
- Each result line links to `/result/<result_code>/general-information`. OICR lines say "View OICR".
- Two events of the same result in the period merge into one line ("Approved and Synchronized to PRMS"), as in the draft.
- Activity lines are sorted by date, newest first.
- Counts-only body when `no_activity = true`.
- Dates are rendered in UTC. The subject range is inclusive (`start` … UTC date of `end − 1 ms`), because the payload period is half-open (child 1 DD-5).
- A SYSTEM_ADMIN HTML preview of the rendered email (D-2).

### MODIFIED Requirements

- AC-1827 §1 layout "PI updates · Project statistics · Pending tasks" becomes the draft's sections (owner, OQ-7).
- AC-1827 §1 "Header with the PI's name" becomes the draft's "Hello,", because delegates are CC'd on the same email (AC-1828). **D-3** asks to confirm.
- AC-1827 §4 "count per project" becomes one line per result (draft).

### REMOVED Requirements

- None in code. From the story, `delegates_per_project` and `results_submitted_reporting_year` are no longer rendered.

## 10. Approach Options

| Option | How | Pro | Con |
|---|---|---|---|
| **A. DB Handlebars template + pure view-model** | Seed `sec_template` row; renderer builds flat, pre-formatted fields and compiles once (specify: own loader, not `TemplateService._getTemplate`, design D-PDE-2) | Same pattern as every STAR email; copy edits are a migration; view-model is unit-testable without Handlebars logic | Template logic limited to `{{#if}}`/`{{#each}}`; needs the byte-identity guard |
| B. HTML built in TypeScript | String building in the renderer | No migration; fully typed | Diverges from every other STAR email; reporting-team copy changes need a code release |
| C. Template engine with layout partials (MJML, shared base) | New infra | Nicer styling, reusable | Builds AC-1186 inside this child without knowing what AC-1186 is; far bigger scope |

## 11. Recommended Approach

**Option A.** It reuses the CapDev seeding pattern (seed + mirror + byte spec), so the main new code is a pure view-model. *(Specify: the renderer has its own small loader instead of `TemplateService._getTemplate`; see design D-PDE-2.)* That is where all the rules live (sorting, merging, labels, links, visibility), and it can be tested exhaustively without a database. If OQ-E1 shows AC-1186 defines a shared layout, A takes it by wrapping the template, with no redesign.

**Decisions for approval:**

| ID | Decision | Recommendation | Why |
|---|---|---|---|
| D-1 | Keep `projects_without_delegate` (in Action Required) and `new_projects` (in Activity), which the story has and the draft does not | **Keep both** | Child 1 counts a delegate-less project as activity (DD-11). Without that line, a PI whose only pending item is a missing delegate gets an email with nothing to act on |
| D-2 | `format=html` on the existing preview endpoint, SYSTEM_ADMIN, nothing sent | **Add** | It is the only way to check the real rendering on Dev before child 3 sends anything. Child 1 DD-9 left the email preview out because there was no renderer yet |
| D-3 | Greeting "Hello," (draft) instead of the PI's name (story) | **"Hello,"** | The same email goes to the PI and the CC'd delegates |

## 12. Risks, Dependencies, And Open Questions

| ID | Item | Owner |
|---|---|---|
| OQ-E1 | **AC-1186 "standard STAR email template"**: is there a shared layout (header, logo, footer) to reuse? It is not in the repo. If it exists elsewhere (Jira or the message microservice), it changes the HTML but not the approach | Owner |
| OQ-E2 | **Copy sign-off:** AC-1827 §5 needs the reporting team to approve the copy before release. Their draft is the copy; any wording I add (counts-only line, "No Reporting Delegate Assigned", "New Project Assigned") needs their OK | Reporting team |
| OQ-E3 | Does `/result/TIP-<code>/general-information` open a TIP result in STAR? If not, TIP lines need another target (or no link) | Verify at specify (live check on Dev) |
| OQ-E4 | Link targets for "Awaiting PRMS Synchronization" (result page or the CGIAR Portfolio Contribution Monitor) and for "Manage Delegates" (`/my-pi-delegates`). The monitor is behind `pooledFundingMonitorGuard`, so a delegate may not have access | Specify |
| R-1 | Volume: a large portfolio could produce a very long email. The draft has no cap. Proposal: no cap in v1, and measure the longest body on Dev through D-2 | Specify |
| R-2 | Indicator labels come from `indicators.name` in the payload (string). The draft uses short names ("Innovation Use"). If the catalog names differ, a label map is needed | Specify (check the catalog) |
| R-3 | **KZ-001:** a test that mocks `TemplateService` would pass over a broken template. The spec must compile the real seeded HTML | Specify |
| R-4 | **KZ-012:** `platform_code` is nullable. Child 1 already applies `COALESCE(platform_code,'STAR')` to `result_code` (`pi-digest.repository.ts:87`), so links inherit that rule. Nothing new here, but do not rebuild the code in the renderer | — |
| R-5 | The seed migration must be applied by the owner on Dev. The Dev pipeline also runs `migration:execute` on deploy (root `CLAUDE.md` §4.3) | Owner |
| Jira | AC-1827 still describes the 3-section layout. Proposed edit for §1: *"Sections, in this order: Portfolio Overview, Action Required, Activity Since Last Digest, Projects with No Results Reported (reporting team draft 2026-10-16). Announcements and Support is out of scope."* I post it only with your OK | Owner |

## 13. Success Criteria

- For a fixture payload covering every line type, the rendered HTML contains each section in order, each line in the draft's format, and working links. This is asserted on the **compiled real template**, not on a mock.
- A payload with an empty `pending` has no "Action Required" heading in the HTML.
- `no_activity = true` gives Portfolio Overview plus the no-changes line, and nothing else.
- On Dev, `GET /api/pi-digest/preview?carnet=<known PI>&format=html` renders a body that the owner checks against My PI Delegates and the Results Center (the same HITL as child 1 T-05).
- The subject shows the inclusive date range of the period.

## 14. Next Step

```text
/akili-specify changes/pi-activity-digest/pi-digest-email
```
