# Requirements — PI Delegates / PI digest email content

- **Module:** pi-digest (extends the module created by child 1)
- **Spec id:** 2026-11-pi-digest-email
- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-email/`
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 2)
- **Type:** Change · **Deliverable:** software · **Depth:** Standard
- **Approval Mode:** gated
- **Proposal decisions:** D-1 (keep `projects_without_delegate` and `new_projects`), D-2 (`format=html` preview), D-3 ("Hello," greeting). Taken as recommended when the owner ran `/akili-specify` after the proposal (2026-11-30); confirmed at the Phase 1 gate ("Continue").
- **Judgment Day (2026-11-30):** **APPROVED** after two fix rounds. Round 1: the owner chose to fix both severes (S-1, S-2) and the 15 two-judge warnings (W-1…W-15), with the OICR label taken from the trailing parenthesised abbreviation. Round 2 fixed the re-judgment 1 findings. See [`judgment.md`](./judgment.md).
- **Status:** done (validated 2026-12-02, archived 2026-12-03)
- **Owner:** David Casañas / ARI
- **Linked PRD section:** [`docs/prd.md`](../../../../prd.md) (notifications, PI Delegates)
- **Linked tickets:** AC-1827 (epic AC-1825, idea PARI-261)
- **Extends:** child 1 `pi-digest-aggregation`, archived at [`archive/2026-11-27-changes--pi-activity-digest--pi-digest-aggregation`](../../../archive/2026-11-27-changes--pi-activity-digest--pi-digest-aggregation/)
- **Visual source:** [`../mockup/star-email-digest-draft-2026-10-16.png`](../mockup/star-email-digest-draft-2026-10-16.png), the **layout and copy authority** (owner, OQ-7, 2026-11-30)
- **Last updated:** 2026-11-30

---

## Executive Summary

Given one PI digest payload (child 1), the server produces one **email subject** and one **HTML body**. The body follows the reporting team's draft:

1. **Portfolio Overview** (always shown)
2. **Action Required**
3. **Activity Since Last Digest**
4. **Projects with No Results Reported**

Sections 2 to 4 are hidden when empty. A PI flagged `no_activity` gets a **counts-only** body. Every result line links to the result in STAR. The copy lives in a seeded email template. A SYSTEM_ADMIN can preview the rendered email on Dev. **Nothing is sent here.** Child 3 sends it.

---

## 1. Context

- **What:** the content half of the PI Activity Digest (AC-1827). It renders the payload child 1 already builds.
- **Why now:** child 1 is archived. Child 3 (schedule and send) needs a body to send.
- **Who asked:** the reporting team (draft, 2026-10-16) and the owner (OQ-7 ruling, 2026-11-30: the draft wins over the 3-section story).

**Current behavior (cited or marked):**
- The payload contract is `PiDigestPayloadDto` (`server/…/pi-digest/dto/pi-digest-payload.dto.ts:195-213`). Its only consumer is `GET /api/pi-digest/preview`, which is SYSTEM_ADMIN only and returns JSON (`pi-digest.controller.ts:34,40,77`).
- STAR emails are Handlebars templates in the `sec_template` table, fetched by name with `is_active = true` (`template.entity.ts:11`; `template.service.ts:11-26`), and seeded by migration (precedent: `1786045516418-insertCapdevBulkSummaryTemplate.ts`). `sec_template.name` has no unique key. `template` is a `text` column (64 KB) on a `utf8mb3` table (`baseline.sql:4365-4380`).
- In the payload, `result_code` is already `<PLATFORM>-<official_code>`, with a NULL platform read as `STAR` (`pi-digest.repository.ts:86-87`).
- Result deep links follow `<client host>/result/<PLATFORM>-<code>/general-information` (`result-status-workflow.repository.ts:262`; the OICR link uses the same route, `result-oicr.repository.ts:55`). Whether a `TIP-` code opens on that route: **verified 2026-12-02** by the owner's Dev click-through (design §15 P-16; OQ-E3 closed).
- `ARI_CLIENT_HOST` is returned raw from `process.env` (`app-config.util.ts:291-293`), so it can be unset or end with `/`.
- Indicator names come from `indicators.name` (`pi-digest.repository.ts:322`). The latest rename sets OICR to **`Outcome Impact Case Report (OICR)`** (`1759265784578-updateIndicatorsOicr.ts:7`). The other names the draft uses (*Innovation Use, Innovation Development, Knowledge Product*) have no parentheses. Live values on Dev: **verified 2026-11-30** at T-05; only id 5 (`Outcome Impact Case Report (OICR)`) ends in parentheses (design §15 P-15).
- Child 1 turns NULL text into `''` (`pi-digest.assembler.ts:340-349`), so `indicator`, titles, names and `at` can be blank.
- `result_events` arrive in first-seen order, not by date (child-1 validation A-5).

**Surface that renders this (KZ-002):** no STAR client screen. The rendered surfaces are the HTML email body in the recipient's mail client and the preview response. Nothing in `client/` changes.

**Not changing:** child 1's SQL, payload shape and rules, including `no_activity` (DD-11); sending, recipients, the cron and the delivery log (child 3); any STAR client screen; the shared `TemplateService`.

---

## 2. Glossary

| Term | Meaning |
|---|---|
| Payload | One `PiDigestPayloadDto` from child 1 |
| Line | One bullet in a section |
| Full body | The email for a PI with `no_activity = false` |
| Counts-only body | The email for a PI with `no_activity = true` |
| Period label | The human date range of the period. The payload period is half-open `[start, end)` in UTC (child 1 DD-5). The label therefore ends on the UTC date of **`end − 1 ms`**, which is the day before `end` when `end` is at midnight |
| Short indicator | The indicator name, or the text inside its trailing parentheses when it has them: `Outcome Impact Case Report (OICR)` → `OICR` |
| Client host | `ARI_CLIENT_HOST`, trimmed, with trailing `/` removed |
| Result link | `<client host>/result/<result_code>/general-information` |
| Draft | The reporting team's email draft, which is the layout and copy authority |

---

## 3. Personas

| Persona | Need |
|---|---|
| PI (To) | See what needs action and what happened, in under a minute |
| Reporting delegate (CC, child 3) | Same email; acts on the result links |
| Reporting team | Reviews and approves the copy. Edits reach production through a developer: a migration, or SQL on `sec_template` |
| SYSTEM_ADMIN | Checks the rendered email for a real PI on Dev before anything is sent |

---

## 4. Functional Requirements

### R-PDE-001 — Subject line and period label

The system SHALL build the subject as `STAR Portfolio Digest | <period label>`. Month names are fixed English names, with no leading zero on days.

| Case | Label |
|---|---|
| Same month | `1-15 November 2026` (no spaces around the dash, as in the draft) |
| Same year, different months | `25 November - 8 December 2026` |
| Different years | `25 December 2026 - 7 January 2027` |
| First day = last day | `1 November 2026` |

All dates are UTC. Every code sort in this spec (`project_code`, `result_code`) is numeric-aware (`STAR-9` before `STAR-10`).

#### Scenario: Same month
- GIVEN a period `[2026-11-01T00:00Z, 2026-11-16T00:00Z)`
- WHEN the email is rendered
- THEN the subject is `STAR Portfolio Digest | 1-15 November 2026`
- AND IT MUST use the UTC date of `end − 1 ms` as the last day (half-open period). This equals the day before `end` when `end` is at midnight (design D-PDE-3)
- BUT it must NOT shift a date because of the server's local timezone

#### Scenario: Mid-day end
- GIVEN `[2026-11-18T10:00Z, 2026-11-25T10:00Z)` (the weekly default ends at *now*)
- THEN the label is `18-25 November 2026`

#### Scenario: Unparsable date
- GIVEN `period.start` that does not parse as a date
- THEN rendering fails with a named render error. It must never produce `NaN`

### R-PDE-002 — Full body: section order, visibility and fixed copy

The full body SHALL contain, in this order:

1. `Hello,`
2. `This digest summarizes relevant reporting activity across the portfolio of projects under your responsibility since the previous update.`
3. **Portfolio Overview**, **Action Required**, **Activity Since Last Digest**, **Projects with No Results Reported**
4. The bold `View Additional Details in STAR -` followed by the link text `Open STAR` (R-PDE-008)
5. `This digest is shared with the Project PI and all reporting delegates to provide a consolidated view of reporting activity, approvals, delegate management changes, and synchronization status across the project portfolio.`
6. `Kind regards,` / `STAR Reporting Team`

Item 5 is the draft's sentence with two edits: `, and relevant announcements` is removed, and `and ` is inserted before `synchronization status`. Announcements is out of scope. Both edits are listed in OQ-E2.

Hiding empty sections comes from AC-1827 §1, not from the draft. In the draft, only Announcements carries "[If any]". The owner confirmed AC-1827 §1 by approving the proposal.

#### Scenario: Empty sections are hidden
- GIVEN a payload with an empty `pending` and a non-empty `updates`
- WHEN the email is rendered
- THEN there is no "Action Required" heading in the HTML
- AND the remaining sections keep their order
- BUT it must NOT render an empty heading or an empty list for sections 2–4

#### Scenario: Fixed copy
- GIVEN any full payload
- THEN items 1, 2, 4, 5 and 6 above appear verbatim
- AND "Portfolio Overview" is always present
- AND there is no "Announcements and Support" section (owner, 2026-11-30)

### R-PDE-003 — Portfolio Overview

Six lines, in the draft's wording and order:

| Line | Value from the payload |
|---|---|
| Projects covered | `statistics.projects_covered` |
| Projects with reporting activity | `statistics.projects_with_activity` |
| Projects with no results reported | number of entries in `statistics.projects_without_results` |
| New results reported | `statistics.new_results_in_period` |
| Results synchronized to PRMS | `statistics.results_synced_to_prms_in_period` |
| Delegate changes | `statistics.delegate_changes_in_period` |

#### Scenario
- GIVEN statistics `8, 5, [3 projects], 12, 4, 2`
- THEN the six lines read `Projects covered: 8` … `Delegate changes: 2`
- AND IT MUST show a zero as `0`, never hide the line
- BUT it must NOT render `delegates_per_project` or `results_submitted_reporting_year` (the draft wins; the payload keeps both)

### R-PDE-004 — Action Required

One line per pending item, in three groups, in this order: results pending approval, then bilateral results not synchronized, then projects without a delegate. Inside each group, lines are sorted by `project_code`, then `result_code`, using numeric-aware ordering (`STAR-9` before `STAR-10`). STAR and TIP items in the bilateral group are interleaved by that order, not split by source.

| Payload entry | Line |
|---|---|
| `results_pending_approval[]` | `Project <project_code> \| <short indicator> Awaiting Delegate Approval \| View Result` |
| `bilateral_not_synced[]`, `source = STAR` | `Project <project_code> \| <short indicator> Awaiting PRMS Synchronization \| View Result` |
| `bilateral_not_synced[]`, `source = TIP` | `Project <project_code> \| <short indicator> Submitted in TIP Awaiting PRMS Synchronization \| View Result` |
| `projects_without_delegate[]` (D-1) | `Project <project_code> \| No Reporting Delegate Assigned \| Manage Delegates` |

#### Scenario
- GIVEN one pending-approval item, two bilateral items (one STAR, one TIP) and one project without a delegate
- THEN Action Required has four lines, in the table's group order
- AND "View Result" links to that `result_code`'s result link (R-PDE-008)
- AND "Manage Delegates" links to `<client host>/my-pi-delegates`
- BUT it must NOT show per-project counts instead of lines (the draft overrides AC-1827 §4)

### R-PDE-005 — Activity Since Last Digest

Lines in four blocks, in this order. The draft puts the OICR line after the delegate changes, and so does this order.

1. **Result events** of results with no `oicr_approved` event. Events with the same `result_code` merge into one line: `Project <project_code> | <short indicator> <labels> | View Result`.
   - Labels: `completed_in_tip → Submitted in TIP`, `approved → Approved`, `synced_to_prms → Synchronized to PRMS`.
   - Labels are **distinct** and ordered Submitted in TIP, Approved, Synchronized to PRMS. They are joined with ` and ` when there are two. With three, the first two are joined with `, ` and the last with ` and `.
   - Lines are sorted by their latest valid event `at`, newest first. Ties are broken by `result_code`, numeric-aware.
2. **Delegate changes**: `Project <project_code> | <delegate> Added as Reporting Delegate by <actor>` (or `Removed`), sorted by `at`, newest first.
3. **New projects** (D-1): `Project <project_code> | New Project Assigned: <project_title>`, sorted by `project_code` (numeric-aware).
4. **OICR approvals**: one line per `result_code` that has an `oicr_approved` event, `Project <project_code> | <short indicator> <labels> | View OICR`. The labels follow block 1's rules, and `approved` and `oicr_approved` both give the single label `Approved`. Any other event on the same result keeps its label, so nothing is dropped: for example `OICR Approved and Synchronized to PRMS`. Lines are sorted like block 1.

An event value outside the four known values fails rendering with a named render error. It is never dropped silently.

#### Scenario: Merge and sort
- GIVEN events `(STAR-10, approved, 3 Nov)`, `(STAR-10, synced_to_prms, 5 Nov)` and `(STAR-11, approved, 4 Nov)`, listed in any order
- THEN the first block-1 line is STAR-10, `… | <indicator> Approved and Synchronized to PRMS | View Result`
- AND the second is STAR-11
- AND IT MUST NOT depend on the order the payload lists the events in (child-1 A-5)

#### Scenario: OICR
- GIVEN indicator `Outcome Impact Case Report (OICR)` with an `oicr_approved` event, plus one delegate change
- THEN the line `Project <code> | OICR Approved | View OICR` comes **after** the delegate-change line
- AND a group holding both `approved` and `oicr_approved` gives exactly one `Approved`
- AND a group holding `oicr_approved` and `synced_to_prms` reads `OICR Approved and Synchronized to PRMS | View OICR`

#### Scenario: Unknown event
- GIVEN an event value `rejected` → THEN rendering fails with the named render error (HTTP 500 on the preview)

### R-PDE-006 — Projects with No Results Reported

One line per entry in `statistics.projects_without_results`: `Project <project_code> — <project_title>`, sorted by `project_code` (numeric-aware), with no link. The title goes beyond the draft and is listed in OQ-E2.

### R-PDE-007 — Counts-only body

When `no_activity = true`, the body SHALL contain only the opening (R-PDE-002 items 1–2), **Portfolio Overview**, the line `There were no changes or pending tasks in your projects during this period.`, and the closing (items 4–6).

#### Scenario
- GIVEN `no_activity = true` and a non-empty `statistics.projects_without_results`
- THEN the HTML has Portfolio Overview and the no-changes line
- BUT it must NOT contain Action Required, Activity Since Last Digest or Projects with No Results Reported
- AND the subject is the same as for a full body (R-PDE-001)

### R-PDE-008 — Links and client host

- Result link: `<client host>/result/<result_code>/general-information`, with `result_code` used exactly as the payload gives it.
- `Open STAR`: `<client host>`. `Manage Delegates`: `<client host>/my-pi-delegates`.
- Client host = `ARI_CLIENT_HOST` trimmed, with trailing `/` removed. When it is unset or empty, rendering fails with a named configuration error.

#### Scenario
- GIVEN `ARI_CLIENT_HOST = https://star.example/` and `result_code = TIP-5501`
- THEN the link is `https://star.example/result/TIP-5501/general-information`, with no `//result`
- BUT it must NOT rebuild the platform prefix from another field (KZ-012; the payload already applied the NULL → STAR rule)
- AND IT MUST NOT emit a link that starts with `undefined`
- AND IT MUST be confirmed on Dev that a TIP link opens the result (OQ-E3)

### R-PDE-009 — User text is escaped

Project titles, result titles, delegate names and actor names SHALL be HTML-escaped in the body.

#### Scenario
- GIVEN the project title `R&D <script>alert(1)</script>`
- THEN the HTML contains `R&amp;D &lt;script&gt;…` and no `<script>` element

### R-PDE-010 — Copy is a seeded template; failures are named

The body markup and fixed copy SHALL live in a `sec_template` row named `pi-activity-digest`, seeded by an **idempotent** migration that inserts only when no row with that name exists. The payload-to-line rules (R-PDE-003…008, 012) stay in code.

- When more than one active row has the name, the one with the highest id is used.
- A missing or inactive row fails with a named "template missing" error.
- A template that references a field the renderer does not provide fails with a named render error. It never renders a blank.

#### Scenarios
- GIVEN the migration has run twice → THEN exactly one row named `pi-activity-digest` exists
- GIVEN no active row → THEN the "template missing" error names `pi-activity-digest`, and the body is never empty
- GIVEN a template containing `{{unknownField}}` → THEN rendering fails with the named render error

### R-PDE-011 — HTML preview for SYSTEM_ADMIN (D-2)

`GET /api/pi-digest/preview` SHALL accept `format=html`. With it, the response `data` is `{ subject, html }` for the same PI and period as the JSON preview. Without it, the response is byte-for-byte unchanged.

#### Scenarios
- GIVEN a SYSTEM_ADMIN and a known carnet → THEN `200` with `data.subject` and `data.html`
- GIVEN a non-admin → THEN `403`, as today
- GIVEN `format=xml` → THEN `400`
- GIVEN no active template → THEN `503`. The envelope's `errors` names `pi-activity-digest`, and `description` is the exception class name (`GlobalExceptions`, `global.exception.ts:30-35`)
- GIVEN `ARI_CLIENT_HOST` unset → THEN `503`. `errors` names `ARI_CLIENT_HOST`
- GIVEN a render failure (unknown event, unparsable date, strict-mode miss) → THEN `500`. `errors` carries the render error message
- BUT it must NOT send any email or write to the database

### R-PDE-012 — Blank fields

| Blank field | Rendering |
|---|---|
| `indicator` | The indicator segment is left out: `Project X \| Approved \| View Result` |
| `project_title` | The ` — <title>` / `: <title>` suffix is left out |
| delegate `name` | The delegate's `email` is used. If both are blank, the line is still rendered with `A delegate` |
| actor `name` | ` by <actor>` is left out |
| `at` blank or unparsable | The line sorts **after** every line with a valid date, then by code |

#### Scenario
- GIVEN an event with `indicator = ''` → THEN the line has no double space and no leading space before the label

---

## 5. Non-Functional Requirements

### NFR-PDE-001 — Rendering sends and writes nothing
- **Category:** reliability · **Target:** the renderer's only I/O is the template read · **How verified:** code review plus a unit test where the only stub is the template read

### NFR-PDE-002 — Renders a whole batch fast
- **Category:** performance · **Target:** rendering every payload of one batch (304 PIs measured on Dev, child 1 T-05) takes ≤ 2 s, with the template read and compiled **once per batch** · **How verified:** a unit test counting the reads; three timing runs on Dev at the HITL, with the spread reported

---

## 6. Data requirements

- No schema change.
- One idempotent seed migration (`<timestamp>-insertPiActivityDigestTemplate.ts`). The template constant must be under 65,535 bytes and contain no character above U+FFFF (`text` on `utf8mb3`). It is applied on the shared Dev DB **by the owner** (root `CLAUDE.md` §4.3; the Dev pipeline also runs `migration:execute`).

## 7. API surface delta

| Method + URL | Change | Roles | DTO |
|---|---|---|---|
| `GET /api/pi-digest/preview` | + optional query `format` (`json` default, `html`); + `503` for the named template and configuration errors; + `500` for a named render error | `SYSTEM_ADMIN` (unchanged) | `pi-digest-preview.query.dto.ts` + `format` |

Swagger: `@ApiQuery` for `format`; both response shapes documented.

## 8. Cross-system impact

- **STAR client:** none. Links target the existing routes `result/:id` and `my-pi-delegates` (`client/…/app.routes.ts:94,233`).
- **RabbitMQ / message microservice:** none (child 3).

## 9. Defect classes and their gates

| # | Defect class | Gate | Blind spot |
|---|---|---|---|
| DC-1 | Template does not compile, or names a field the view model does not provide | Renderer compiles with Handlebars **strict mode**, so a missing field throws. A unit test compiles the **real seeded constant** over a fixture that fills every field, asserts full line text (not only headings), and runs a falsifier template with `{{unknownField}}` that must go red (KZ-001) | — |
| DC-2 | Wrong line text, order, merge, block placement or section visibility | View-model unit tests, one fixture per rule, each with a hand-applied mutation whose red is recorded in `execution.md` (K-004) | — |
| DC-3 | Disk mirror and seeded constant drift apart | Byte-identity spec, plus size < 65,535 bytes and no code point above U+FFFF | Edits made by SQL directly on Dev: the mirror is a **seed snapshot**, not the live truth |
| DC-4 | Wrong link route (dead link in STAR) | Unit test of the link format and host normalization; **human click-through at the Dev HITL** for one STAR and one TIP result | Unit tests cannot prove the route opens in the client |
| DC-5 | User text breaks or injects HTML | Unit test with `&`, `<`, `>`, `<script>` on the compiled real template; assert the constant contains no `{{{` | — |
| DC-6 | Migration wrong, not idempotent, or not applied | `npm run migration:test:execute` on the local scratch schema, then `migration:test:revert`, then `migration:test:execute` again, with a row count by name after each step (K-006). Whether the owner applied it on Dev is checked at the HITL | — |
| DC-7 | Type errors the test runner erases | `npm run build` | — |
| DC-8 | Preview role leak, broken route, wrong error status | `test/pi-digest.e2e-spec.ts`: 200 / 403 / 400 / 503 (assert on `errors`, not `description`), with `ARI_CLIENT_HOST` set in the spec and the template read stubbed with the real constant | — |
| DC-9 | Looks wrong in a real mail client (Outlook) | **No automated gate.** Substitute: the owner views the preview HTML in a browser at the HITL. Outlook rendering is an **accepted risk** until child 3 sends to a test inbox | Mail-client CSS support |
| DC-10 | Migration missing from the build output (K-017) | `npm run build`, then check that the migration exists in `dist/db/migrations/` | — |
| DC-11 | Bad client host gives broken links | Unit tests: trailing slash, whitespace, unset → named error | — |
| DC-12 | A date shifts with the server timezone | The period-label spec also runs under `TZ=Pacific/Kiritimati` (UTC+14) and `TZ=America/Bogota` (UTC−5), with a boundary fixture (`end = 2027-01-01T00:00:00.000Z` → last day `31 December 2026`). The red is recorded by mutating to local-date getters | — |

## 10. Assumptions, dependencies, risks

| # | Item | Mitigation |
|---|---|---|
| A-1 | Child 1 payload is stable (archived, validated) | Read only; no change |
| R-1 | Long portfolios give long emails; the draft has no cap | No cap in v1; measure the longest body during the NFR-PDE-002 run and report it |
| R-2 | "Awaiting PRMS Synchronization" also covers results PRMS **rejected** (the payload does not tell them apart) | Accepted for v1; noted for the reporting team (OQ-E2) |
| R-3 | "Awaiting Delegate Approval" is the draft's wording, although the PI can also approve (child 1 OQ-9) | Kept (the draft wins); flagged to the reporting team (OQ-E2) |
| R-4 | An `oicr_approved` event on a result whose name has no parentheses would print the full name | Accepted. The catalog has one OICR row (`1759265784578-updateIndicatorsOicr.ts:7`) |
| R-5 | The weekly default ends mid-day, so its label spans 8 calendar dates | Child 3's delivery-log resolver sets real periods; noted at the HITL |
| D-1 | Depends on child 1: **done** | — |

## 11. Open questions

| ID | Question | Owner | Target |
|---|---|---|---|
| OQ-E1 | Does AC-1186 define a shared email layout (header, logo, footer) to reuse? It is not in the repo | Owner | Before the template task |
| OQ-E2 | Reporting team sign-off on copy added or changed beyond the draft: the no-changes line; "No Reporting Delegate Assigned"; "New Project Assigned"; the project title on no-results lines; the cross-month and single-day period formats; the closing sentence (`, and relevant announcements` removed, `and ` added before `synchronization status`); OICR lines that also carry other labels; R-2 and R-3 | Reporting team (via owner) | Before release (AC-1827 §5); does not block execution |
| OQ-E3 | Does `/result/TIP-<code>/general-information` open a TIP result? | Settled at the Dev HITL task | HITL |

## 12. Requirement ID Index

| ID | Title |
|---|---|
| R-PDE-001 | Subject line and period label |
| R-PDE-002 | Full body: section order, visibility and fixed copy |
| R-PDE-003 | Portfolio Overview |
| R-PDE-004 | Action Required |
| R-PDE-005 | Activity Since Last Digest |
| R-PDE-006 | Projects with No Results Reported |
| R-PDE-007 | Counts-only body |
| R-PDE-008 | Links and client host |
| R-PDE-009 | User text is escaped |
| R-PDE-010 | Copy is a seeded template; failures are named |
| R-PDE-011 | HTML preview for SYSTEM_ADMIN |
| R-PDE-012 | Blank fields |
| NFR-PDE-001 | Rendering sends and writes nothing |
| NFR-PDE-002 | Renders a whole batch fast |

## 13. Sign-off

- [ ] Engineering lead: David Casañas
- [ ] MEL / product owner: reporting team (copy, OQ-E2)
- [ ] Security review: n/a (no auth or secrets change; the preview stays SYSTEM_ADMIN)
- [ ] DevOps: n/a
