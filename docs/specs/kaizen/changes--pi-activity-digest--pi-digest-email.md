# Kaizen Entry — changes/pi-activity-digest/pi-digest-email

## Document Control

| Field | Value |
|---|---|
| Spec Path | `changes/pi-activity-digest/pi-digest-email` |
| Date | 2026-12-03 |
| Branch | AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications |
| Branch Context | spec (no `Default Branch:` / `Integration Branch:` pin; `origin/HEAD` → `main`) |
| Archive Run | 1 |
| Approval Mode | gated (spec branch, so record-only) |

## Metrics

| Signal | Value | Source |
|---|---|---|
| Tasks executed | 5 (+ V-01 remediation) | tasks.md, execution.md |
| Reviewer FAIL rework attempts | 2 (T-01: `text` repeated the link words and the delegate sort was untested; T-03: same-subject and empty-`<ul>` checks were missing) | execution.md — T-01, T-03 |
| HALTs / FATAL_FAILs | 0 / 0 | execution.md |
| Pivots | 0 | execution.md |
| Budget tripwires | 1 (≈1,900 → ≈2,600 LOC, owner-approved) | execution.md — tripwire after T-03 |
| Runtime events | 3 Grok provider-limit or network deaths (T-04 resumed by message; timing and V-01 moved to a Sonnet transport) | execution.md |
| PRODUCT_BUGs | 0 (no test-report) | — |
| Validation FAIL / WARN | 0 / 15 clause WARNs + 6 drift WARNs | validation-report.md |
| Tasks closed under `REVIEW_WAIVED` / `REVIEW_SKIPPED` | 0 / 0 (T-05 closed by checklist) | execution.md |
| Escaped defects | 2 found at validation: D-2 (dead catch, so a malformed template fails N times) and X-1 (wrong copy handed to a human) | validation-report.md |

## Lessons

- **KZ-changes--pi-activity-digest--pi-digest-email-1 — An error-mapping `try/catch` around a third-party call is an unverified claim about *when* that library throws, until a test drives the error through it.** (Product + Methodology, Medium)
  - Root cause: design §5.3 said a compile error becomes `PiDigestRenderException` at load, and the renderer wrapped `Handlebars.compile` in a `try/catch`. `compile` is lazy and parses on first call, so the catch was dead. In `renderMany`, a malformed active template became one failure per PI, against D-PDE-14. The T-03 review accepted the catch because no test fed it a malformed template, and the falsifier list had no mutation for it.
  - Evidence: validation-report.md §Design Conformance D-2 (Leader probe: `compile('{{#if x}}open')` does not throw; the first call throws `Parse error`); execution.md V-01 (red: `renderMany` resolved with per-PI `Parse error` entries).
  - Standardization: → P1 (local), P2 (upstream).
- **KZ-changes--pi-activity-digest--pi-digest-email-2 — Copy handed to a human for sign-off must be extracted from the shipped source, never retyped.** (Product, Medium)
  - Root cause: the Leader wrote the OQ-E2 list from memory of the design and typed `— <title>`. The code, R-PDE-005 and design §5.2 all use `: <title>`. The list left the session for the reporting team before validation caught it. A sign-off on the wrong text signs off nothing.
  - Evidence: validation-report.md X-1; execution.md T-05 OQ-E2 item 3 (corrected at validation).
  - Standardization: → P3.

## Noted, not a lesson

- The R-PDE-011 envelope (503 unset host, 500 render) was asserted only in a controller spec with no `GlobalExceptions`, and the highest-id/inactive-row rules only as `findOne` arguments. This recurs as **KZ-001 / KZ-017** (a property in generated output asserted on the call sequence) → P4 (digest-update), not a new lesson.
- Grok hit its provider quota three times, with no warning before dispatch. It was handled by the runtime ladder (rung 3, then a transport change). It is operational, not a spec root cause; a quota probe before `worker-start` would save one dead dispatch each time.
- The owner's HITL quote was not itemized ("todo funciona bien"). Coverage was recorded as inferred from the steps requested (KZ-002). It held here; next time, ask for one line per link.
- The TZ-boundary red appears only under a non-UTC `TZ`, and no committed script runs that way. This is a follow-up (archive-summary F-3), not a lesson.

## Pending Items

### P1

| Field | Value |
|---|---|
| Kind | standardization |
| Target | `docs/specs/general-setup/task.md` (falsifier guidance) |
| Edit | "Every `try/catch` that maps a third-party error gets a test that drives that error through it, observed red with the catch removed. A catch no test reaches is a claim about the library's error timing, not a behaviour." |
| Severity | Medium |
| Status | pending |

### P2

| Field | Value |
|---|---|
| Kind | upstream |
| Target | methodology |
| Edit | `/akili-specify` design template, error-handling section: "When a design says a library call 'throws X at Y', cite the probe that showed it throws at Y (eager vs lazy) or mark it UNVERIFIED in the Premise Ledger." |
| Severity | Medium |
| Status | pending |

### P3

| Field | Value |
|---|---|
| Kind | standardization |
| Target | `.agents/leader.md` (HITL hand-off rules) |
| Edit | "Copy handed to a human for sign-off is extracted from the shipped source (grep or rendered output) and quoted with its file:line, never retyped from the design." |
| Severity | Medium |
| Status | pending |

### P4

| Field | Value |
|---|---|
| Kind | digest-update |
| Target | KZ-001 (staging lineage) |
| Edit | Add source `changes/pi-activity-digest/pi-digest-email`, recurrence +1: "R-PDE-011 error envelope asserted in a controller spec with no `GlobalExceptions`; the `sec_template` highest-id/inactive rule asserted only as `findOne` arguments. Fixed in V-01 for the envelope with real-AppModule e2e." Severity stays Critical. |
| Severity | High |
| Status | pending |

### P5

| Field | Value |
|---|---|
| Kind | guide-sync |
| Target | `docs/trd/trd.md` §6 API Surface & Contracts |
| Edit | Extend the `GET /api/pi-digest/preview` line (child 1 P5): "`&format=json\|html` (default `json`); `html` returns `{subject, html}` rendered from `sec_template` `pi-activity-digest` (spec archive `2026-12-03-changes--pi-activity-digest--pi-digest-email`)." |
| Severity | Low |
| Status | pending |
