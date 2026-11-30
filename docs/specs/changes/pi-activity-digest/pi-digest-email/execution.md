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
