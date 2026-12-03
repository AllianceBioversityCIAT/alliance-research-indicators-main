# Execution Log — PI Delegates / PI digest email content

## Document Control

- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-email/` (AC-1827, family row 2)
- **Branch:** `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications`
- **Approval mode:** `gated` in tasks.md; owner standing rule (memory: execute autonomously until FATAL_FAIL / HALT / Pivot / tripwire) treats routine continue gates as pre-approved.
- **Leader:** Claude Opus 5.5 (T1), this session.
- **Routing (owner standing rule):** Implementer = Grok via Orca `/orchestration` (Cursor CLI, `grok-4.7-high`), one fresh worker per task, kept alive until Reviewer PASS. Reviewer = Claude `akili-reviewer` wrapper (fresh context, different weights). author ≠ auditor on both axes.
- **Budget (design §14):** 5 tasks · ≈ 1,900 LOC · ≈ 10 review rounds.
- **Started:** 2026-11-30

## Pre-execution decisions

- **2026-11-30 — OQ-E1 answered by the owner** (RB-1): *"existe una tabla donde se guardan los templates de correos pero si no exite nada de lo que me pides"*. There is no AC-1186 shared email layout. The table the owner means is `sec_template`, which the design already uses. T-02 writes plain, inline-styled HTML. RB-1 is closed at T-02.

---

## Task Execution History

### T-01 — Pure view builder

**Status:** PASS (attempt 2) · **Date:** 2026-11-30 · **Skills:** `nestjs-expert`, `tdd`, `error-handling-patterns` (task defaults, no deviation) · **Effort:** high

#### Attempt 1

- **Implementer:** Orca dispatch `ctx_8bea26ec4735` (Cursor, `grok-4.7-high`)
- **Files changed:** `server/researchindicators/src/domain/entities/pi-digest/email/pi-digest-email.errors.ts` (23), `pi-digest-email.view.ts` (517), `pi-digest-email.view.spec.ts` (846). All three are new files.
- **Implementer verification:** jest 39/39 under default TZ, `TZ=Pacific/Kiritimati` and `TZ=America/Bogota`. Build exit 0. eslint exit 0.
- **Eight falsifier reds, quoted from the Implementer report:**
  1. TZ=Pacific/Kiritimati, getUTCDate→getDate. `period label › keeps 2027-01-01T00:00:00.000Z on 31 December 2026`: Expected "25-31 December 2026" / Received "25-1 December 2026".
  2. Last day taken from `end`. `period label › formats a same-month half-open period as 1-15 November 2026`: Expected "1-15 November 2026" / Received "1-16 November 2026".
  3. Collator without `numeric`. `Action Required › sorts pending results STAR-9 before STAR-10`: the STAR-10 URL came first.
  4. Distinct-label step dropped. `Activity Since Last Digest › collapses approved and oicr_approved into one Approved`: Received "Project P | OICR Approved and Approved | View OICR".
  5. Sort left in payload order. `Activity Since Last Digest › merges a shuffled result …`: STAR-11 came before STAR-10.
  6. +∞ sentinel in a descending sort. `blank fields › sorts a blank at after valid dates in blocks 1 and 2`: the blank lines came first in both blocks.
  7. Short indicator taken from the first event. `blank fields › uses the first non-blank indicator in the group`: Expected "Project X | Policy Change Approved and Synchronized to PRMS | View Result" / Received "Project X | Approved and Synchronized to PRMS | View Result".
  8. Trailing-slash stripping skipped. `client host › links TIP-5501 without a double slash`: Received "https://star.example//result/TIP-5501/general-information".
- **Not Done / Assumptions (verbatim):** "line.text is the full requirement line, including the link words (| View Result, | View OICR, | Manage Delegates); linkLabel repeats those words and url is the href. A line with no link has linkLabel and url ''. Overview items are {label, value} pairs, not a single "Projects covered: 8" string. Exception messages are "Template missing: pi-activity-digest", "Missing email configuration: ARI_CLIENT_HOST", "Unparsable period date", and "Unknown digest event: <value>"." This is assumptions only, with no owed item, so it is not a continuation. The first assumption was given to the Reviewer as a named check.
- **Evidence re-run (Leader inline, non-author):** `VERIFIED`.
  - jest: 39/39 under all three TZ settings.
  - `npx eslint src/domain/entities/pi-digest/email`: exit 0.
  - `npm run build`: exit 0.
- **Reviewer (`akili-reviewer`, Claude) verdict:** `FAIL`.
  - **Summary:** I audited T-01 against tasks.md T-01, R-PDE-001/003–008/012, design §2.1, §5.1–5.2 and §12, and judgment items I-3/I-4/I-6, in lens-checklist mode.
    - Almost everything conforms: the period label (UTC getters, `end − 1 ms`), the overview pairs, group order, the numeric collator, labels in a fixed order with no repeats, the four blocks, the first-non-blank indicator (I-6), host normalization (I-4), countsOnly and the show flags, the blank-field fallbacks, the comparator that sorts invalid dates last, and the three named exceptions.
    - Seven of the eight falsifier reds can be reached by an assertion as written; I checked each one against the fixtures.
    - The shuffled fixture really is out of date order (4 Nov, 3 Nov, 5 Nov), and it catches payload-order, ascending-date and earliest-instant mutations.
    - Two issues block the task.
  1. **Discovered Issue:** `line.text` includes the link words (`… | View Result`, `| View OICR`, `| Manage Delegates`), and `linkLabel` repeats them. Under D-PDE-1 the template has no logic beyond `if`/`each`, so it cannot cut that suffix off. That leaves T-02 three options:
     - `{{text}} <a>{{linkLabel}}</a>` prints the words twice (`… | View Result View Result`).
     - Rendering only `{{text}}` drops the anchor, which breaks R-PDE-004's "View Result links to…".
     - Wrapping the whole line in `<a>` leaves `linkLabel` unused, so the line has a field nothing can consume.

     Because of this, T-03's "full line text" assertions cannot match R-PDE-004/005 with a link on "View Result" alone.
     - **Violated Rule:** design.md §5.1, where each line is `{ text, linkLabel, url }` and links are guarded by `{{#if url}}` (`linkLabel` exists to be the anchor text), read with design §12 D-PDE-1 and requirements R-PDE-004 ("AND 'View Result' links to that result_code's result link") and R-PDE-005 block 4 (`| View OICR`).
     - **Remediation Suggestion:** `text` should stop before the link segment, for example `Project G232 | Knowledge product Awaiting Delegate Approval`. Leave `linkLabel` and `url` as they are; link-less lines are unchanged. T-02 then renders `{{text}}{{#if url}} | <a href="{{url}}">{{linkLabel}}</a>{{/if}}`. In the specs, keep the requirement strings as the expected values by asserting `` `${text} | ${linkLabel}` `` equals the R-PDE-004/005 line, so the expected values still come from the requirements and not from the implementation. Update falsifier quotes 4 and 7 to match.
  2. **Discovered Issue:** Nothing tests the block-2 sort or the merge of added and removed delegates.
     - In "sorts delegate changes newest first", the code order (`NEW` < `OLD`) matches the date order. In the blank-`at` fixture, the valid delegate's code `A` also sorts before the blank one's `B`. A mutation that sorts delegates by `project_code` only and ignores `at` stays green.
     - No fixture mixes `delegates_added` and `delegates_removed`, so "all added, then all removed" without a merged sort also stays green.
     - **Violated Rule:** R-PDE-005 block 2 ("sorted by at, newest first"); design §5.2 item 3 ("Added and removed delegates are merged and sorted by at"); tasks.md T-01 Tests ("Shared fixtures vary every discriminating field per unit (KZ-004)").
     - **Remediation Suggestion:** Give the newer change the larger code (for example `OLD` → `A`, `NEW` → `Z`). Add one removed change dated between two added changes and assert the interleaved order. Observe the code-only-sort red and record it in `execution.md` along with the other reds.
  - **Named checks:**
    - **Exception messages:** these conform to design §2.1. "Template missing: pi-activity-digest" and "Missing email configuration: ARI_CLIENT_HOST" name the template and the setting. With `GlobalExceptions` putting the message in `errors` (design §4), the R-PDE-011 checks that `errors` names `pi-activity-digest` and `ARI_CLIENT_HOST` can be met. "Unknown digest event: rejected" carries the value.
    - **Overview as `{label, value}` pairs:** this is the shape design §5.1 specifies, so it conforms.
  - **ADVISORY:**
    - Reliability: the block-4 sort and the no-delegate group sort have no test with two or more items. Both reuse code that is tested elsewhere (`sortGroups` and the collator), so the gap is low risk. Adding one two-item fixture to each would close it.
    - Readability: "Unparsable period date" does not say whether `start` or `end` failed, or what the raw value was. Naming the field would make a 500 on the preview easier to diagnose. R-PDE-011 is satisfied either way.
    - Readability: `uniqueInFixedOrder` removes duplicates and orders the labels in one step, so "drop the distinct step" (falsifier 4) is not a well-defined single mutation. The recorded red (`Approved and Approved`) can still be reached by `collapses approved and oicr_approved`.
- **Leader adjudication:** both issues are in scope for T-01. This is not a spec gap: design §5.1 already gives `linkLabel` a separate field, and §5.2 item 3 already requires the merged sort. Attempt 1 is consumed. The rework goes to the same retained worker (owner rule: the worker stays alive until PASS). The effort bump is given in the brief, because the retained worker's model cannot change mid-session: `grok-4.7-high`, instructed to work at xhigh depth.
- **spawns:** implementer (cursor/grok-4.7-high) not reported by host, ended complete; reviewer (akili-reviewer) not reported by host, ended fail.

#### Attempt 2

- **Implementer:** the same retained worker, follow-up dispatch `ctx_1d7ed75e55e8` (`grok-4.7-high`, told to work at xhigh depth).
- **Files changed:** the same three files. Their total is now ≈ 1,442 lines (diff size).
- **What changed:**
  - `line.text` now stops before the link segment, and `linkLabel` is the anchor text.
  - Specs assert `` `${text} | ${linkLabel}` `` against the requirement strings.
  - The delegate fixtures now separate code order from date order. Removed M (5 Nov) sits between added Z (10 Nov) and added A (1 Nov).
- **Reds, quoted from the Implementer report.** The eight originals were re-observed. Reds 4 and 7 are now asserted through `${text} | ${linkLabel}`, with the same Received strings as attempt 1. The other six are unchanged in substance. Two reds are new:
  9. Delegates sorted by `project_code` only. `Activity Since Last Digest › sorts delegate changes newest first, not by project code`: Received "Project A | Older Added as Reporting Delegate by Alan Turing" before "Project Z | Newer Added as Reporting Delegate by Alan Turing".
  10. Added and removed lists sorted separately, then concatenated. `Activity Since Last Digest › merges added and removed delegates into one date order`: Received Z Added, A Added, M Removed, instead of Z Added, M Removed, A Added.
- **Evidence re-run (Leader inline, non-author):** `VERIFIED`.
  - jest: 40/40 under default TZ, `TZ=Pacific/Kiritimati` and `TZ=America/Bogota`.
  - eslint: exit 0.
  - `npm run build`: exit 0.
- **Reviewer (`akili-reviewer`, Claude) verdict:** `PASS`. Both attempt-1 issues are closed.
  - Every line kind follows design §5.1: all three keys are present, with `''` when there is no link.
  - Expected values come from the requirement strings.
  - All 10 reds were traced by hand and are reachable by an assertion as written (KZ-014).
  - I-3, I-4 and I-6 hold, the exceptions match §2.1, and nothing regressed.
- **ADVISORY (recorded, not gating):**
  - Doc drift: design §5.2 item 6 said "first event", against I-6's "first non-blank". **Fixed by the Leader**; see the decisions below.
  - The block-4 OICR group and the no-delegate group have no test that sorts two or more lines. Both reuse tested code, so the risk is low.
  - "Unparsable period date" does not name the failing field or its raw value.
  - `uniqueInFixedOrder` merges the dedupe and the ordering, so falsifier 4 has to be applied as a rewrite rather than a single deletion.
- **Decisions made: execute-time spec edits.** Neither edit changes an approved meaning, and both are carried to the T-02 and T-03 Reviewer briefs as named conformance checks.
  - `design.md` §5.2 item 6 now reads "first event with a **non-blank** indicator". This aligns it with judgment I-6, which tasks.md T-01 already carried.
  - `design.md` §5.1, "Every key is always present": `text` stops before the link segment; the visible line is `text | linkLabel`; the template form is `{{text}}{{#if url}} | <a href="{{url}}">{{linkLabel}}</a>{{/if}}`. This was clarified from the attempt-1 FAIL; the field set is unchanged.
- **Requirements covered:** R-PDE-001 (view, plus the error thrown), 003, 004, 005, 006, 007 (view flags), 008 (the "AND IT MUST" about Dev is left to T-05), and 012. DC-2, DC-4 (unit), DC-11 and DC-12 are covered.
- **spawns:** implementer (cursor/grok-4.7-high) not reported by host, ended complete; reviewer (akili-reviewer) not reported by host, ended pass.
- **Running totals vs budget (design §14):**
  - Tasks: 1 of 5.
  - LOC: ≈ 1,442 of ≈ 1,900.
  - Review rounds: 2 of ≈ 10.
  - No overrun yet. T-01 alone came to ≈ 1,442 LOC against its ≈ 930 estimate (view ~330 + spec ~600), so the LOC total is likely to pass 1,900 during T-03. The tripwire will stop the run at that gate.
- **Final verification:** green, as in the evidence re-run above.

---

### T-02 — Template HTML, idempotent seed migration, mirror guard

**Status:** PASS (attempt 1) · **Date:** 2026-11-30 · **Skills:** `nestjs-expert`, `tdd` (task defaults) · **Effort:** medium

#### Attempt 1

- **Implementer:** fresh Orca worker, dispatch `ctx_c85fb7949434` (Cursor, `grok-4.7-high`).
- **Files changed** (all under `server/researchindicators/`):
  - `src/domain/shared/auxiliar/template/enum/template.enum.ts`: adds `PI_ACTIVITY_DIGEST`.
  - `src/db/migrations/1796050481943-insertPiActivityDigestTemplate.ts`: new.
  - `src/domain/shared/auxiliar/template/template/pi-activity-digest.html`: new.
  - `src/domain/shared/auxiliar/template/template/pi-activity-digest.template.spec.ts`: new.
  - The diff is 231 lines.
- **OQ-E1 applied:** the template is plain inline-styled HTML, and RB-1 is closed.
- **P-10 consumer grep** (`grep -rn 'TemplateEnum' src test`): 126 hits outside the enum file.
  - The hits are member access, imports and five typed fields: `template.service.ts`, `config-workflow.ts`, `green-checks.service.ts`, `result-status.enum.ts` and `reporting-feedback.service.ts`.
  - There is no `switch`, no `Object.values/keys/entries`, no `Record<TemplateEnum` and no `keyof typeof`. No consumer is exhaustive.
- **Falsifier reds, quoted from the Implementer report** (each was observed, then reverted):
  1. Mirror `Hello,` → `Hell0,`: byte identity `toBe` fails at spec:22 (`- <p …>Hello,</p>` / `+ <p …>Hell0,</p>`); `Tests: 1 failed, 5 passed`.
  2. `{{{x}}}` added to the constant: `expect(received).not.toContain(expected)` with `Expected substring: not "{{{"` at :36. Byte identity also failed.
  3. `😀` added to the constant: `Expected: <= 65535 / Received: 128512` at :31.
  4. `up` changed to a plain `INSERT … VALUES (?,?,?)` and re-run by hand on scratch: count 2. The guard was restored and the duplicate row (highest `sec_template_id`) deleted, which brought the count back to 1.
- **Scratch migration counts.** All ran on 127.0.0.1:3307 `ari_scratch_test` via `ARI_TEST_MYSQL_*`; no connection was made to Dev. Result: **1 / 0 / 1 / 1**.
  1. `migration:test:execute` → 1.
  2. `migration:test:revert` (reverted `InsertPiActivityDigestTemplate1796050481943`) → 0.
  3. `migration:test:execute` → 1.
  4. Hand re-run of the guarded `up` → `affectedRows 0`, count 1.
- **Evidence re-run (Leader inline, non-author):** `VERIFIED`.
  - `npx jest src/domain/shared/auxiliar/template --silent`: 4 suites, 12 tests pass.
  - eslint on the 3 touched `.ts` files: exit 0.
  - `npm run build`: exit 0.
  - `ls dist/db/migrations | grep insertPiActivityDigestTemplate`: `.d.ts`, `.js` and `.js.map` (DC-10).
  - Leader read-only scratch count: 1.
- **Reviewer (`akili-reviewer`, Claude) verdict:** `PASS`.
  - Every template key exists on `PiDigestEmailView`, at the top level and inside each `#each`, so strict mode in T-03 is safe.
  - Lines follow amended design §5.1 exactly.
  - R-PDE-002 copy matches character for character, including the item-5 edits.
  - Section order and the `show.*` guards are correct, and there is no Announcements section.
  - The R-PDE-007 counts-only branch is correct, and there is no `{{{`.
  - `up` and `down` are parameterised exactly as specified.
  - The mirror spec checks copy with exact `toContain` literals.
  - The timestamp is newer than every other migration.
  - The amended §5.1 and §5.2 named checks were confirmed.
- **ADVISORY (recorded, not gating):**
  - RISK: `down` deletes every row named `pi-activity-digest`, including one that existed before `up` ran (for example a hand-applied copy edit, which design §3 allows). The spec names this `down` exactly. A revert therefore removes any row with this name; owner awareness only.
  - RELIABILITY: the `{{#if openStarUrl}}` guard can never be false at runtime, because `resolveClientHost` throws first. It is harmless.
  - READABILITY: the mirror spec does not check section order. **Forward pointer to T-03:** assert heading order on the rendered HTML, not just that each heading is present. T-03's test list already says "every section heading in order".
  - RISK (DC-9, accepted): inline hex colours are fine for email. Outlook rendering is unverified until child 3.
- **Requirements covered:**
  - R-PDE-002: copy, order and guards in the markup.
  - R-PDE-007: markup.
  - R-PDE-009: no `{{{`.
  - R-PDE-010: idempotent seed and seeded name.
  - Requirements §6: size and BMP.
  - DC-3, DC-5 (constant), DC-6 (scratch) and DC-10.
- **spawns:** implementer (cursor/grok-4.7-high) not reported by host, ended complete; reviewer (akili-reviewer) not reported by host, ended pass.
- **Running totals vs budget (design §14):** tasks 2 of 5 · LOC ≈ 1,673 (1,442 + 231) of ≈ 1,900 · review rounds 3 of ≈ 10. There is no overrun yet. T-03 (estimated ~450) will cross the LOC tripwire, and the run will stop at T-03's gate if it does.
- **Final verification:** green.

---

### T-03 — Stateless renderer with named errors, tested on the real template

**Status:** PASS (attempt 2) · **Date:** 2026-11-30 · **Skills:** `nestjs-expert`, `tdd`, `error-handling-patterns` (task defaults) · **Effort:** high

#### Attempt 1

- **Implementer:** fresh Orca worker, dispatch `ctx_91e7a1e77131` (Cursor, `grok-4.7-high`).
- **Files changed:**
  - `server/researchindicators/src/domain/entities/pi-digest/pi-digest.module.ts`: provider and export.
  - `…/email/pi-digest-email.renderer.ts`: new.
  - `…/email/pi-digest-email.renderer.spec.ts`: new.
  - The diff is 611 lines.
- **Consumer grep** (`grep -rn 'PiDigestModule' src test`):
  - `main.routes.ts:80,459` and `entities.module.ts:105,209` reference the class only.
  - The `test/pi-digest.e2e-spec.ts:4` hit is a comment.
  - The controller spec lists its providers explicitly and does not import the module. Nothing breaks.
- **Reds, quoted from the Implementer report** (each was seen, then reverted):
  1. Compile without `strict`: `names a strict-mode miss on {{unknownField}}` gives "Received promise resolved instead of rejected … {"html": "Hello ", "subject": "STAR Portfolio Digest | 1-15 November 2026"}".
  2. Compiled delegate cached on `this`: `reads the template once per render call` gives "Expected number of calls: 2 / Received number of calls: 1".
  3. Error escapes the `renderMany` loop: `keeps a rejected event inside one batch result` gives "PiDigestRenderException: Unknown digest event: rejected at PiDigestEmailRenderer.renderMany (pi-digest-email.renderer.ts:67:16)".
  4. `{{text}}` changed to `{{{text}}}` in a local copy served by `findOne`: `escapes a project title that contains R&D <script>` gives "Expected substring: "R&amp;D &lt;script&gt;" / Received string contained: Project G100 | New Project Assigned: R&D <script>alert(1)</script>".
- **Evidence re-run (Leader inline, non-author):** `VERIFIED`.
  - `npx jest src/domain/entities/pi-digest --silent`: 6 suites, 77 tests pass.
  - eslint: exit 0.
  - `npm run build`: exit 0.
- **Reviewer (`akili-reviewer`, Claude) verdict:** `FAIL`.
  - **Summary:**
    - The renderer code matches the spec: design §5.3, D-PDE-2/6/10/11/12/14, the AppConfig rule, NFR-PDE-001, and the module export.
    - The four reds are reachable as written. Red 4 is reachable only as a hand edit of the test, which Falsifier 4 allows.
    - The FAIL is two test gaps for requirement clauses that T-03 says it covers on rendered HTML. Both fixes touch the test file only.
  1. **Discovered Issue:** The counts-only test (`renders only the overview and the no-changes line…`) reads only `html`. Nothing in the T-03 suite checks that a counts-only body has the same subject as a full body.
     - **Violated Rule:** tasks.md T-03 "R-PDE-007: its scenario and its BUT, on rendered HTML; **the same subject for both bodies**"; requirements.md R-PDE-007 Scenario "AND the subject is the same as for a full body (R-PDE-001)".
     - **Remediation Suggestion:** Take `subject` from both `render(fullPayload())` and `render(countsOnlyPayload())`. Assert they are equal and also equal to `'STAR Portfolio Digest | 1-15 November 2026'`.
  2. **Discovered Issue:** The empty-`pending` test only checks that the "Action Required" heading is absent. It never checks for an empty `<ul>`. In the template, the `<ul>` sits inside the same `{{#if show.actionRequired}}` guard as the heading (constant, lines 36–43). If that guard were narrowed to the heading alone, the output would contain an empty `<ul …></ul>` and every test would still pass. Counts-only does not catch this either, because its lists are not empty.
     - **Violated Rule:** tasks.md T-03 "R-PDE-002: the Empty-sections scenario **and its BUT (no empty heading or list)** … on rendered HTML"; requirements.md R-PDE-002 "BUT it must NOT render an empty heading or an empty list for sections 2–4".
     - **Remediation Suggestion:** In the empty-pending test, assert `html` does not match `/<ul[^>]*>\s*<\/ul>/`. Also assert that the number of `<ul` equals the number of `<h2` (3 here). Record the red from narrowing the guard to the heading only.
  - **ADVISORY (recorded, not gating):**
    - Single-payload `render` does not log a render failure, although §9 says one log per failed payload. Confirm that `GlobalExceptions` covers this on the preview path.
    - A template that fails to compile is not logged in either method.
    - Commit Falsifier 4 as a permanent test, so the rendered-escaping assertion is proven by the suite and not only by a hand edit.
    - The highest-id rule is checked only through the `findOne` arguments (KZ-017). This is acceptable at unit level and will be proven on a real database at T-05.
    - The counts-only test does not check the fixed-copy items 1–2 and 4–6.
    - The full fixture has no bilateral STAR or TIP line. These lines share the shape of the pending-approval line, so the risk is low.
- **Leader adjudication:** both issues are in scope; they are clauses T-03 explicitly owns. This is not a spec gap. Attempt 1 is consumed. The rework goes to the same retained worker, with xhigh depth requested in the brief.
- **spawns:**
  - implementer (cursor/grok-4.7-high): not reported by host; ended complete.
  - reviewer (akili-reviewer): not reported by host; ended fail.

#### Attempt 2

- **Implementer:** the same retained worker, follow-up dispatch `ctx_a983d494c65e` (`grok-4.7-high`, xhigh depth requested).
- **Files changed:** `…/email/pi-digest-email.renderer.spec.ts` only. The renderer and the module are unchanged from attempt 1. The total diff is 618 lines.
- **New reds, quoted from the Implementer report** (each seen, then reverted):
  1. Counts-only period shifted to December. `renders only the overview and the no-changes line when there is no activity`: Expected "STAR Portfolio Digest | 1-15 November 2026" / Received "STAR Portfolio Digest | 1-15 December 2026" at spec:143 `expect(subject).toBe(full.subject)`.
  2. A local copy where `{{#if show.actionRequired}}` wraps only the heading, served by `findOne`. `hides Action Required when pending is empty`: `expect(received).not.toMatch(/<ul[^>]*>\s*<\/ul>/)`, received `<ul style="margin:0 0 16px;padding-left:20px;">\n</ul>`. The migration constant was not edited.
- **Evidence re-run (Leader inline, non-author):** `VERIFIED`.
  - jest `src/domain/entities/pi-digest`: 6 suites, 77 tests pass.
  - build: exit 0.
  - eslint: exit 0.
- **Reviewer (`akili-reviewer`, Claude) verdict:** `PASS`.
  - Both attempt-1 issues are closed.
  - The subject is checked for equality between both bodies and also pinned to the literal value.
  - An empty `<ul>` is rejected, and the `<ul>` count is checked against the `<h2>` count.
  - Both reds are reachable (KZ-014), and nothing regressed.
- **ADVISORY (recorded, not gating):**
  - spec:145 duplicates the subject literal already pinned at spec:82. This is harmless.
  - The `<ul>` = `<h2>` count assumes one list per section. A future template that splits a section into two lists would go red without a real defect.
- **Requirements covered:**
  - R-PDE-002: Empty-sections scenario, its BUT, and the Fixed-copy scenario, on rendered HTML.
  - R-PDE-007: scenario, BUT, and same subject for both bodies.
  - R-PDE-009: rendered escaping.
  - R-PDE-010: missing row, strict mode, and highest id (at the `findOne`-argument level; KZ-017 scope, proven on a real database at T-05).
  - NFR-PDE-001 and the NFR-PDE-002 read counts.
  - DC-1 and DC-5.
- **spawns:**
  - implementer (cursor/grok-4.7-high): not reported by host; ended complete.
  - reviewer (akili-reviewer): not reported by host; ended pass.
- **Running totals vs budget (design §14):**
  - Tasks: 3 of 5.
  - LOC: ≈ 2,291 (1,442 + 231 + 618) against ≈ 1,900. **This exceeds the budget.**
  - Review rounds: 5 of ≈ 10.
- **Final verification:** green.

## Budget tripwire: after T-03 (2026-11-30)

> No mandate widens pre-approval: an owner brief that says "never stop" or "treat every gate as approved" pre-approves routine gates only. The exceptions in `/akili-propose` Step 1 *Approval Mode* (HALT, Pivot, budget tripwire, `FATAL_FAIL`, `PRODUCT_BUG`, destructive actions) still stop, and the stop message quotes this sentence.

- **Delta:** the LOC estimate was ≈ 1,900 (src + tests). After three of five tasks the actual is ≈ 2,291, which is about +391 (+21%). T-04 is estimated at ~240 and T-05 at ~50–100 (a timing script), so the projected final is ≈ 2,600, about +37%. Review rounds are within budget: 5 used of ≈ 10, with 2–4 still expected.
- **Cause:** the excess is almost entirely in **tests** in T-01.
  - T-01 came to ≈ 1,442 lines against an estimate of ≈ 930: an 846-line spec against ~600, and a 517-line view against ~330.
  - The view needed explicit comparators, a first-non-blank indicator and per-block line builders, and the spec needed one fixture per rule across 10 falsifiers. The original estimate did not price this.
  - T-02 (231 against ~280) and T-03 (618 against ~450) were close to estimate.
  - Nothing was added beyond the approved scope. Both FAILs were requirement clauses the spec already owned.
- **Decision required:** the owner decides whether to continue to T-04 and T-05 with the budget re-estimated to ≈ 2,600 LOC, or to stop here. This entry is not `auto-approved`.
- **Owner decision (2026-11-30):** *"Continue, re-estimate ≈2,600 (Recommended)"*. The budget is re-estimated to ≈ 2,600 LOC; tasks (5) and review rounds (≈ 10) are unchanged. The tripwire compares future tasks against the new figure.

---

### T-04 — Preview `format=html`: DTO, controller, Swagger, e2e

**Status:** PASS (attempt 1; parked once at the owner's pause and resumed) · **Date:** 2026-11-30 · **Skills:** `nestjs-expert`, `api-design-principles`, `tdd` (task defaults) · **Effort:** medium

- **Attempt 1, in flight at the pause:** a fresh Orca worker, dispatch `ctx_716bf4ee1374` (Cursor, `grok-4.7-high`), terminal `term_c0681868-493d-48c6-9b59-82b915f41089`, run `run_5595416db0c0`. The brief is at the session scratchpad `t04-brief.md`; it is not durable, so rebuild it from tasks.md T-04 if needed.
- The worker was left running and its `worker_done` will land in the Orca inbox. To resume:
  1. Run `orca orchestration inbox --terminal run:run_5595416db0c0 --limit 50` and read the T-04 report.
  2. Re-run the evidence (unit + e2e on scratch + build + eslint).
  3. Spawn the Reviewer (override (b): response shape).
- If the report is lost, the working tree holds whatever uncommitted T-04 edits exist (expected files: `pi-digest.controller.ts`, its spec, `dto/pi-digest-preview.query.dto.ts`, the new `dto/pi-digest-email.dto.ts`, and `test/pi-digest.e2e-spec.ts`). A fresh worker audits that partial diff and continues (runtime ladder rung 4).
- Nothing about T-04 has been reviewed or committed yet.

#### Attempt 1: resumed and closed

- **Runtime events:** network death ×1 (the worker's Cursor session logged `Connection failed`, 11 times, during the final verification; the session was alive and its context had survived, 65%). **Recovered at rung 3, resume-by-message** (`msg_6b19a1b6194d`). Delivery was verified at the target terminal. No attempt was consumed.
- **Files changed** (≈ 234 added LOC):
  - `server/researchindicators/src/domain/entities/pi-digest/dto/pi-digest-preview.query.dto.ts` (+11)
  - `…/dto/pi-digest-email.dto.ts` (new, 22)
  - `…/pi-digest.controller.ts` (+36/−2)
  - `…/pi-digest.controller.spec.ts` (+80/−2)
  - `server/researchindicators/test/pi-digest.e2e-spec.ts` (+78/−3)
- **Consumer grep** (`grep -rn "pi-digest/preview\|PiDigestPreviewQueryDto" src test ../../client/research-indicators/src`): hits only in the query DTO, the email DTO, the controller and the e2e spec. The client has 0 hits.
- **Baseline red** (e2e `format=html`, run before the DTO change): `{"status":400,"body":{"description":"BadRequestException","status":400,"errors":["property format should not exist"],…,"path":"/api/pi-digest/preview?carnet=C12345&format=html"}}`.
- **Falsifier reds.** All three were seen before the network drop and reverted:
  1. `format` removed from the DTO. Under the stock ts-jest config the suite fails to compile: TS2339 "Property 'format' does not exist on type 'PiDigestPreviewQueryDto'". With diagnostics off, the 200 case returns 400 "property format should not exist".
  2. JSON routed through the renderer. The deep-equal fails: it expected `data.pi.carnet` "C12345" and received `data.subject` "STAR Portfolio Digest | 18-25 November 2026" and `data.html`.
  3. `PiDigestTemplateMissingException` caught and returned as 200: "Expected 503, Received 200" in "a missing template is 503 and errors names pi-activity-digest".
- **Swagger:** `SwaggerModule.createDocument` on the controller test app produced `{"name":"format","required":false,"in":"query",…,"schema":{"enum":["json","html"],"type":"string"}}`. An assertion locks its name, `in`, `required` and `enum`.
- **Fixture change:** the e2e `findStatusEvents` spy now returns one approved STAR-100 row on P-1, so the seeded template emits a result URL.
- **Evidence re-run (Leader inline, non-author, scratch DB):** `VERIFIED`.
  - Unit: 6 suites, 81 tests pass.
  - `npx jest --config ./test/jest-e2e.json pi-digest`: 8 pass.
  - Build: exit 0.
  - eslint on the 5 files: exit 0.
- **Reviewer (`akili-reviewer`, Claude) verdict:** `PASS`. T-04 conforms to R-PDE-011, design §4, D-PDE-5, D-PDE-11, I-5 and DC-8.
  - The JSON path is unchanged, and its unit and e2e assertions are untouched. The STAR-100 row weakens no JSON assertion.
  - 503 is asserted on `errors`, not `description`.
  - The HTML goes out inside the JSON envelope; the e2e checks `content-type` is `application/json`.
  - All six scenarios are covered: e2e covers 200, 403, 400 (`xml`) and 503 (template); the controller spec covers 503 (host) and 500 (render).
  - There is no send or write path, and the scratch guard is intact.
  - Red 1 counts as seen: a compile failure turns the committed suite red, and the runtime 400 was also observed.
- **ADVISORY (recorded, not gating):**
  1. The unit tests for the unset host and the render failure assert Nest's default body, because the controller-spec app has no `GlobalExceptions` filter. So "`errors` names `ARI_CLIENT_HOST`" is inferred from the same mapping the 503 e2e proves, not asserted directly.
  2. No test asserts the no-send/no-write BUT; it holds by code review.
  3. If someone loosens `@IsIn`, the e2e `format=xml → 400` case is the only guard.
  4. Pre-existing: the e2e `if (!repo) return;` at line 105 would skip the template spy. It is unreachable while the module is registered.
- **Requirements covered:** R-PDE-011 (all six scenarios plus the BUT), requirements §7, DC-8, and R-PDE-005's Unknown event → HTTP 500 (traceability row).
- **spawns:** implementer (cursor/grok-4.7-high), not reported by host, ended died (network) → resumed → complete · reviewer (akili-reviewer), not reported by host, ended pass.
- **Running totals vs budget** (design §14, re-estimated by the owner at the T-03 tripwire): tasks 4/5 · LOC ≈ 2,525 of ≈ 2,600 · review rounds 6 of ≈ 10. Within budget.
- **Final verification:** green.

---

### T-05 — Dev HITL, timing, full gates

**Status:** in progress · **Date:** 2026-11-30

- **Full gates (Leader; no worker active; server package):**
  - `npm test -- --silent`: `Test Suites: 470 passed, 470 total` · `Tests: 4978 passed, 4978 total`.
  - `npx jest --config ./test/jest-e2e.json pi-digest` (scratch): `Test Suites: 1 passed` · `Tests: 8 passed`.
  - `npm run build`: exit 0.
  - `npx eslint src/domain/entities/pi-digest src/domain/shared/auxiliar/template`: exit 0.
  - **Scope (KZ-017):** the e2e run covers only `pi-digest`. The other e2e and integration configs were not run here.
- **Dev read-only probe:** a P-15 `indicators` query on `ARI_MYSQL_*` returned `connect ETIMEDOUT` after the owner changed networks. Waiting for the owner to reconnect (VPN).
- **Pending owner actions:**
  - apply migration `1796050481943` on Dev;
  - HITL click-through: preview `format=html`, then STAR, TIP and OICR links as a non-admin;
  - authorize the read-only timing run on Dev.
- **Dev read-only probe (owner on VPN, 2026-11-30):**
  - **P-15 is settled.** `SELECT indicator_id, name FROM indicators` returned:
    - 1 Capacity Sharing for Development
    - 2 Innovation Development
    - 3 Knowledge Product
    - 4 Policy Change
    - 5 Outcome Impact Case Report (OICR)
    - 6 Innovation Use

    Only id 5 ends in `(X)`, so the short label is `OICR`. Every other indicator prints its full name (D-PDE-8).
  - **Before the owner applied the migration:**
    - `sec_template` `pi-activity-digest` active count: 0.
    - `migration:show` (ANSI stripped): no errors. Exactly one pending migration, `[ ] InsertPiActivityDigestTemplate1796050481943`.
- **Migration applied on Dev by the owner** (*"ya la apliqué, verifica"*). The agent wrote nothing.
  - `migration:show` after the apply: `[X] 413 InsertPiActivityDigestTemplate1796050481943`, with 0 pending. The single `error` grep hit is the migration name `AddedErrorMessageAiReport`, not an error.
  - Row in `sec_template`: `sec_template_id 22`, `name pi-activity-digest`, `is_active 1`, `description "PI Activity Digest email (AC-1827)"`, `LENGTH(template) 2747`.
  - The template byte length matches the compiled constant (`Buffer.byteLength` = 2747).
- **HITL candidates (Leader, read-only on Dev).** The compiled `PiDigestRepository` queries were run with `SET SESSION TRANSACTION READ ONLY` and charset `utf8mb4_0900_ai_ci`. These were handed to the owner:
  - **`13238` (JONATHAN YAW MOCKSHELL, 7 projects), `[2026-10-06T00:00:00Z, 2026-11-14T00:00:00Z)`.** This is the only PI with both OICR and TIP links.
    - S231 `TIP-28727` (Knowledge Product) synced to PRMS on 10-28.
    - `STAR-554` OICR approved on 10-06, and `STAR-704` OICR approved on 11-13.
    - Bilateral pending `TIP-18463` (A1585).
  - **`BIO101871` (Bartholomeus PANIS, 7 projects), `[2026-10-19T00:00:00Z, 2026-11-25T00:00:00Z)`.**
    - A1080: 5 STAR approvals.
    - `STAR-698` approved and synced, so it should merge into one line.
    - 3 OICR approvals: STAR-634, STAR-635, STAR-713.
    - Bilateral pending `STAR-640`.
- **Timing (NFR-PDE-002 / R-1), owner authorized 2026-11-30:** *"si, corre la medición de tiempos"*.
  - **Grok worker:** dispatch `ctx_3ecdd3d7a3be` died from a provider limit (`You're out of usage`) before writing anything. The tree was clean and the terminal was closed. Runtime ladder: the owner chose a different transport, so this is not an attempt.
  - **Owner choice:** a Claude Sonnet subagent (`akili-implementer` wrapper).
  - **Script** (scratchpad, uncommitted): `timing/digest-email-timing.js`, which extends child-1's `aggregate-all-timing.js`.
    - It registers the real compiled `Template` entity, so the renderer's real loader runs (no stub).
    - Host comes from `.env` `ARI_CLIENT_HOST`. Period is `[2026-11-20T00:00:00Z, 2026-11-27T00:00:00Z)`. Reporting-year stub is 2026.
  - **Read-only proof:** `transaction_read_only = 1`. The `INSERT` probe fails with errno `1792` `ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION`.
  - **Implementer runs, render-only:**
    - 46.17 / 56.73 / 69.91 ms; mean 57.60 ms; spread 41.85%.
    - aggregate ≈ 6.0–6.2 s.
    - 304 PIs per run, 304 ok, 0 failed.
    - Longest HTML: carnet `06214`, 27,920 bytes.
  - **Leader re-run 1:** 50.65 / 68.95 / **421.6** ms; spread 538%. **Not evidence** under the >50% falsifier. One render leg spiked; that leg includes a template read over the VPN.
  - **Leader re-run 2:** 48.33 / 53.01 / 44.81 ms; mean 48.72 ms; median 48.33; spread 16.97%; 304/304 ok; longest HTML `06214` 27,920 bytes. **VERIFIED** against the Implementer's numbers.
    - Every valid run is far below the ≤ 2 s render-only target.
    - R-1: the longest body, 27,920 bytes, is far below the column's 65,535 limit, which applies to the template, not the output.
  - **KZ-017 scope:** these runs cannot reach production load, real SMTP, or the real reporting-year resolver.
  - **Observation:** one of six render legs spiked to about 420 ms. Render-only is not immune to the network, because each run reads the template once.
- **Pending owner action:** the HITL click-through (preview HTML, then STAR / TIP / OICR links as a non-admin), and OQ-E2's copy hand-off.
- **Owner HITL click-through, 2026-12-02 (verbatim):** *"ya hice el click-through, todo funciona bien"* ("I did the click-through, everything works").
  - **What was asked of the owner** (the Leader's request, so the quote can be read against it): open the `format=html` preview for `13238` and `BIO101871` with a **non-admin** user; click the TIP link (`TIP-28727`), one *View OICR* link and one STAR result link; compare the lines with My PI Delegates and the Results Center.
  - **KZ-002 coverage:** the quote affirms the whole click-through but does not itemize it. It is recorded as covering the four steps above because that is what "the click-through" named in this conversation. It does **not** name which PI was used.
  - **OQ-E3 / P-16:** settled — the TIP link opens the result page (a landing on home or results-center would have been reported as not working).
  - **I-1:** the owner accepts the *View OICR* behaviour for a non-admin as is ("todo funciona bien"); the existing OICR email shares it. No follow-up raised.
  - **DC-9:** browser rendering accepted by the owner; Outlook remains an accepted risk (not checked).
- **OQ-E2 copy list handed to the owner, 2026-12-02**, for the reporting team (release blocker RB-3, not an execution blocker):
  1. Counts-only line: "There were no changes or pending tasks in your projects during this period."
  2. "Project <code> | No Reporting Delegate Assigned | Manage Delegates".
  3. "Project <code> | New Project Assigned: <title>". *(Corrected 2026-12-02 at validation, X-1: the list first handed to the owner said "— <title>"; the code, R-PDE-005 and design §5.2 use ": <title>".)*
  4. The project title on "Projects with No Results Reported" lines.
  5. Period formats beyond the draft: cross-month ("25 November - 8 December 2026"), cross-year, and single-day ("1 November 2026").
  6. Closing sentence: ", and relevant announcements" removed; "and " added before "synchronization status".
  7. OICR lines that carry other labels ("OICR Approved and Synchronized to PRMS").
  8. R-2: "Awaiting PRMS Synchronization" also covers results PRMS rejected.
  9. R-3: "Awaiting Delegate Approval" kept although the PI can also approve.

## REVIEW: T-05 — checklist

- **Mode:** `checklist` (tasks.md T-05 *Review*): evidence task, no code; every number re-run by the Leader.
- [x] P-15 and P-16 settled, rows quoted; design §15 rows updated (count 16/16 verified).
- [x] Owner click-through quoted verbatim with coverage; I-1 accepted by the owner.
- [x] Three timings and spread quoted (Leader re-run 2: 48.33 / 53.01 / 44.81 ms, spread 16.97%), each ≤ 2 s; matches the Implementer run.
- [x] Full gates green, summaries quoted (470 suites / 4978 tests; e2e 8/8; build exit 0; eslint exit 0).
- [x] OQ-E2 copy list handed to the owner.
- [x] No agent write to the shared Dev DB (migration applied by the owner; all queries read-only).
- **Verdict:** PASS (checklist). T-05 closed.


## Validation remediation V-01 — 2026-12-03

- **Owner choice (validation):** fix remediation items 1 (D-2) and 3 (R-PDE-011 envelope), then archive.
- **Grok worker `ctx_107e7c6959c5`:** provider-limit death (`You're out of usage`) before any edit; tree clean, terminal closed, dispatch stopped. Not an attempt. The owner chose a Claude Sonnet subagent (`akili-implementer` wrapper) with the same brief.
- **Change:**
  - `pi-digest-email.renderer.ts` +2: `Handlebars.parse(row.template)` inside the existing load `try`, so a malformed template becomes one `PiDigestRenderException` at load.
  - `pi-digest-email.renderer.spec.ts` +32: `renderMany` rejects once; `render` rejects.
  - `test/pi-digest.e2e-spec.ts` +51:
    - The template-missing case now also asserts `description`.
    - New envelope cases: 503 unset host, 500 strict-mode miss, 500 unparsable template.
- **Falsifier reds (Implementer, quoted):**
  - Parse line removed → `renderMany rejects once…` red: `expect(received).toBeUndefined()`, received per-PI `PiDigestRenderException: Parse error`; 1 failed, 12 passed.
  - Expected description set to `WrongClass` → e2e red: `Expected: "WrongClass" Received: "PiDigestEmailConfigException"`; 1 failed, 10 passed.
- **Evidence re-run (Leader, non-author): VERIFIED.**
  - `npx jest src/domain/entities/pi-digest`: 6 suites / 83 tests passed.
  - e2e `pi-digest`: 11/11 passed.
  - eslint: exit 0.
  - build: exit 0.
  - Full `npm test`: 470 suites / 4980 tests passed.
- **Review (Leader, Opus ≠ Sonnet author): PASS.**
  - The diff is in scope, and the e2e asserts properties on the rendered envelope (KZ-017).
  - Advisory: the 500 cases leave `digestTemplate` mutated. They are last in the file, so nothing breaks today, but a later case added below them would inherit the bad template.
