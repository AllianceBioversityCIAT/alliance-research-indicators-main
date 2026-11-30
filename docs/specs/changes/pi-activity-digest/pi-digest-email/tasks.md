# Tasks — PI Delegates / PI digest email content

- **Module:** pi-digest · **Spec id:** 2026-11-pi-digest-email
- **Spec path:** `docs/specs/changes/pi-activity-digest/pi-digest-email/`
- **Parent Spec:** [`changes/pi-activity-digest`](../family.md) (row 2)
- **Type:** Change · **Deliverable:** software · **Depth:** Standard · **Approval Mode:** gated
- **Status:** not-started · **Owner:** David Casañas / ARI · **Last updated:** 2026-11-30
- **Linked:** [`requirements.md`](requirements.md) · [`design.md`](design.md) · [`judgment.md`](judgment.md) (APPROVED)
- **Branch:** `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications`
- **Budget (design §14):** 5 tasks · ≈ 1,900 LOC · ≈ 10 review rounds. **Re-estimated 2026-11-30 by the owner, at the T-03 tripwire: ≈ 2,600 LOC.** `/akili-execute` stops and escalates when actuals exceed it.

All paths below are relative to `server/researchindicators/`. Module root `M` = `src/domain/entities/pi-digest/`. Template dir `TPL` = `src/domain/shared/auxiliar/template/`.

---

## 1. Dependency graph

```mermaid
graph TD
  T01["T-01 View builder (pure)<br/>+ unit tests incl. TZ runs"] --> T03["T-03 Renderer + named errors<br/>+ real-template tests"]
  T02["T-02 Template HTML + seed migration<br/>+ mirror spec + scratch up/down"] --> T03
  T03 --> T04["T-04 Preview format=html<br/>+ controller spec + e2e"]
  T04 --> T05["T-05 Dev HITL + timing<br/>+ full gates"]
```

T-01 and T-02 do not depend on each other, but both live in the server package, so they **run one after the other** (root `CLAUDE.md` §4.3). Order: T-01 → T-02 → T-03 → T-04 → T-05.

**OQ-E1 (AC-1186 shared layout) must be answered by the owner before T-02 starts.** If the answer is "no shared layout", T-02 uses plain HTML. If one exists, T-02 wraps it, and the approach does not change.

---

## 2. Tasks

### T-01 — Pure view builder

- **Status:** [x] done · **Size:** L · **Dependencies:** none
- **Requirements covered:**
  - R-PDE-001: all four label formats, both scenarios, the AND IT MUST (`end − 1 ms`), the BUT (no timezone shift) and the unparsable-date scenario (error thrown here, mapped in T-03)
  - R-PDE-003: the scenario, its AND IT MUST (zero shown) and its BUT (no `delegates_per_project` / `results_submitted_reporting_year`)
  - R-PDE-004: table rows, group order, numeric-aware sort, STAR/TIP interleaving, the scenario (four lines, both link targets) and its BUT (lines, not counts)
  - R-PDE-005: blocks 1–4, distinct labels and joiners, the Merge-and-sort scenario and its AND IT MUST (order-independent), both OICR scenarios, the Unknown-event scenario
  - R-PDE-006: line format, numeric-aware sort, no link
  - R-PDE-007: view-level `countsOnly` and the section flags (rendered text is asserted in T-03)
  - R-PDE-008: host normalization, both link shapes, the BUT (no prefix rebuild) and the AND IT MUST NOT (no `undefined` link)
  - R-PDE-012: every row of the table and its scenario
- **Design refs:** §5.1, §5.2, D-PDE-3, 4, 7, 8, 9, 13, 15; info items I-3, I-4, I-6
- **Scope:**
  1. `M/email/pi-digest-email.errors.ts`: the three exception classes (design §2.1), messages naming the template or setting.
  2. `M/email/pi-digest-email.view.ts`, which exports:
     - `resolveClientHost(raw)`: trim, strip trailing `/`; empty or unset → `PiDigestEmailConfigException` (I-4).
     - `buildPiDigestEmailView(payload, clientHost)`: takes the **already normalized** host (I-4) and returns the view model of design §5.1.
     - Every line object carries `text`, `linkLabel` and `url`, using `''` when absent (design §5.1).
     - Short indicator = the **first non-blank** indicator in a group (I-6), with the trailing `(X)` → `X` rule.
  3. Fixed English month array; UTC getters only; one `Intl.Collator('en', { numeric: true })`; a date comparator that puts invalid or blank dates last.
- **Tests:** `M/email/pi-digest-email.view.spec.ts`. One `describe` per rule. Shared fixtures vary every discriminating field per unit (KZ-004).
  - Period: `[2026-11-01T00:00Z, 2026-11-16T00:00Z)` → `1-15 November 2026`; `[2026-11-25, 2026-12-09)` → `25 November - 8 December 2026`; `[2026-12-25, 2027-01-08)` → `25 December 2026 - 7 January 2027`; `[2026-11-01T00:00Z, 2026-11-02T00:00Z)` → `1 November 2026`; `[2026-11-18T10:00Z, 2026-11-25T10:00Z)` → `18-25 November 2026`; `start = 'x'` → `PiDigestRenderException`.
  - TZ boundary: `end = 2027-01-01T00:00:00.000Z` → last day `31 December 2026`.
  - Overview: `8,5,[3],12,4,2` → six lines in order; a zero line is present; the view has no delegates-per-project key.
  - Action Required: pending `STAR-10` and `STAR-9` in one project → `STAR-9` first; bilateral STAR `P2/STAR-3` and TIP `P1/TIP-7` → TIP line first (interleaved by project, not by source); a no-delegate project → `Manage Delegates` and `<host>/my-pi-delegates`.
  - Activity: the Merge-and-sort fixture given in **shuffled** order → `STAR-10` line `Approved and Synchronized to PRMS` first; three labels → `Submitted in TIP, Approved and Synchronized to PRMS`; OICR name `Outcome Impact Case Report (OICR)` with `oicr_approved` → `OICR Approved | View OICR`, placed after delegate and new-project lines; `approved` + `oicr_approved` → one `Approved`; `oicr_approved` + `synced_to_prms` → `OICR Approved and Synchronized to PRMS`; event `rejected` → `PiDigestRenderException`.
  - Blank fields: `indicator ''` → `Project X | Approved | View Result` (no double space); first event blank indicator, second `Policy Change` → `Policy Change`; blank `at` among valid dates in blocks 1 and 2 → last; blank delegate name → email; both blank → `A delegate`; blank actor → no ` by`; blank `project_title` → no suffix.
  - Host: `https://star.example/` + `TIP-5501` → `https://star.example/result/TIP-5501/general-information`; `'  https://x//  '` → `https://x`; `''` and `undefined` → `PiDigestEmailConfigException`.
  - Counts-only: `no_activity = true` → `countsOnly`, all three `show.*` false, even with non-empty lists.
- **Falsifier** (each mutation is hand-applied, the red is observed and quoted, then reverted; K-004):
  1. `getUTCDate` → `getDate` → the TZ boundary test is red under `TZ=Pacific/Kiritimati`.
  2. Last day from `end` instead of `end − 1 ms` → `1-16 November 2026`.
  3. Collator without `numeric` → `STAR-10` before `STAR-9`.
  4. Drop the distinct-label step → `Approved and Approved`.
  5. Sort events in payload order → the shuffled fixture is red.
  6. Invalid-date comparator uses a `+∞` sentinel in a descending sort → the blank-`at` line comes first.
  7. Short indicator from the first event instead of the first non-blank → missing `Policy Change`.
  8. Skip trailing-`/` stripping → `//result`.
- **Red run:** `predicted — greenfield artifact (observed in T-01)`. T-01 quotes each of the eight reds verbatim in `execution.md` before closing.
- **Disqualifier:**
  - A TZ test that sets `process.env.TZ` inside the spec after `Date` has initialised. It must run as `TZ=Pacific/Kiritimati npx jest <file>` and `TZ=America/Bogota npx jest <file>`, prefix before Jest starts (I-3).
  - A fixture whose events are already in date order, which cannot see mutation 5.
  - Expected strings derived from the implementation instead of from requirements R-PDE-001…012.
- **Consumers:** none (new symbols).
- **Review:** `full` (the logic-heavy core of the spec; every rule of the email lives here).
- **Done when:**
  - [x] All eight falsifier reds are observed and quoted in `execution.md`.
  - [x] `npx jest src/domain/entities/pi-digest/email --silent` is green.
  - [x] The same run is green under `TZ=Pacific/Kiritimati` and under `TZ=America/Bogota`.
  - [x] `npm run build` is green.
  - [x] `npx eslint src/domain/entities/pi-digest/email` is clean (bare eslint, not `npm run lint`; K-001).
- **Skills:** `nestjs-expert`, `tdd`, `error-handling-patterns`

---

### T-02 — Template HTML, idempotent seed migration, mirror guard

- **Status:** [x] done · **Size:** M · **Dependencies:** none (OQ-E1 answered by the owner before starting)
- **Requirements covered:**
  - R-PDE-002: the fixed copy, items 1, 2, 4, 5 and 6 verbatim, and the item-5 edits
  - R-PDE-002: the "no Announcements" clause
  - R-PDE-002: section order and `{{#if}}` guards in the markup (rendered behaviour asserted in T-03)
  - R-PDE-007: the no-changes line and the counts-only branch in the markup
  - R-PDE-009: no `{{{` in the template
  - R-PDE-010: the first scenario (run twice → one row) and the seeded name
  - Requirements §6: under 65,535 bytes, no code point above U+FFFF
- **Design refs:** §2.1 (migration, mirror, mirror spec, enum), §3, D-PDE-12; P-6, P-7, P-12
- **Scope:**
  1. `TPL/enum/template.enum.ts`: add `PI_ACTIVITY_DIGEST = 'pi-activity-digest'`.
  2. `src/db/migrations/<ts>-insertPiActivityDigestTemplate.ts`:
     - exports `PI_ACTIVITY_DIGEST_TEMPLATE_HTML`;
     - `up` = `INSERT INTO sec_template (name, template, description) SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM sec_template WHERE name = ?)`;
     - `down` = `DELETE FROM sec_template WHERE name = ?`;
     - parameters only, no interpolation.
  3. Markup: plain inline-styled HTML. Do **not** copy CapDev's markup, which uses `{{{starLink}}}` (P-6).
     - Every value uses `{{ }}`.
     - Links are guarded with `{{#if url}}`.
     - The keys used must match the view model exactly; strict mode in T-03 will catch any drift.
  4. `TPL/template/pi-activity-digest.html`: byte-identical mirror of the constant.
  5. `TPL/template/pi-activity-digest.template.spec.ts`. It imports the constant from the migration and asserts:
     - byte identity with the mirror;
     - `Buffer.byteLength < 65535`;
     - no code point above `0xFFFF`;
     - no `{{{`;
     - each fixed copy string of R-PDE-002 and R-PDE-007 is present verbatim;
     - `Announcements` is absent.
     - Keep it out of `src/db/migrations/` (`src/CLAUDE.md` FP: a spec inside the migrations glob crashes the runner).
- **Tests:** the mirror spec above, plus the scratch migration run (DC-6):
  - `npm run migration:test:execute` → count of `name = 'pi-activity-digest'` = 1;
  - `npm run migration:test:revert` → 0;
  - `npm run migration:test:execute` → 1;
  - then the `up` SQL run once more by hand → still 1 (idempotent).
  - Precondition: the scratch container was bootstrapped once with `migration:test:bootstrap` (FP-49). Do not run bootstrap again on a migrated container.
- **First step (settles premise status):** `grep -rn 'TemplateEnum' src test` and confirm no exhaustive consumer (P-10, already confirmed by both judges; re-run because the enum changes here).
- **Falsifier:**
  1. Edit one character in the mirror → byte-identity red.
  2. Add `{{{x}}}` to the constant → the no-triple-stash assertion is red.
  3. Add `😀` → the BMP assertion is red.
  4. Replace the `WHERE NOT EXISTS` guard with a plain `VALUES` insert → the hand re-run of `up` gives count 2.
- **Red run:** `predicted — greenfield artifact (observed in T-02)`. All four reds are quoted in `execution.md`.
- **Disqualifier:**
  - A row count read from anything other than the scratch schema (`ARI_TEST_MYSQL_*`, host `127.0.0.1`, name contains `scratch`).
  - Any write to the shared Dev DB (`ARI_MYSQL_*`) is **forbidden** (memory rule: the owner applies migrations).
  - A copy string asserted by a regex that also matches a paraphrase.
- **Consumers:** `TemplateEnum`: member access only (P-10). The grep result must be quoted.
- **Review:** `full` (a migration plus the copy the reporting team signs off).
- **Done when:**
  - [x] All four falsifier reds are quoted.
  - [x] The scratch up/revert/up/re-up counts are quoted as 1/0/1/1.
  - [x] `npx jest src/domain/shared/auxiliar/template --silent` is green.
  - [x] `npm run build` is green.
  - [x] `ls dist/db/migrations/ | grep insertPiActivityDigestTemplate` returns one hit (DC-10, K-017).
  - [x] `npx eslint` on the touched files is clean.
- **Skills:** `nestjs-expert`, `tdd`

---

### T-03 — Stateless renderer with named errors, tested on the real template

- **Status:** [x] done · **Size:** M · **Dependencies:** T-01, T-02
- **Requirements covered:**
  - R-PDE-002: the Empty-sections scenario and its BUT (no empty heading or list), and the Fixed-copy scenario, on rendered HTML
  - R-PDE-007: its scenario and its BUT, on rendered HTML; the same subject for both bodies
  - R-PDE-009: the scenario (`R&amp;D &lt;script&gt;`, no `<script>` element)
  - R-PDE-010: the missing-row scenario, the strict-mode scenario and the highest-id rule
  - NFR-PDE-001: the only I/O is the template read
  - NFR-PDE-002: read counts
- **Design refs:** §5.3, D-PDE-2, 6, 10, 11, 12, 14; I-4
- **Scope:**
  1. `M/email/pi-digest-email.renderer.ts`, an injectable with no instance fields beyond `DataSource`, `AppConfig` and the logger:
     - `render(payload)`: `resolveClientHost`, load, compile `{ strict: true }`, build, render.
     - `renderMany(payloads)`: `resolveClientHost` **once** (an unset host throws for the batch), load and compile once, then return `{ carnet, ok, email | error }` per payload.
     - Load: `findOne({ where: { name, is_active: true }, order: { sec_template_id: 'DESC' } })`. Null → `PiDigestTemplateMissingException` plus one `_error` log.
     - Compile or render errors → `PiDigestRenderException` carrying the cause message.
  2. `M/pi-digest.module.ts`: add the provider and **export** it.
- **Tests:** `M/email/pi-digest-email.renderer.spec.ts`.
  - The template comes from the **imported migration constant**, served by a stubbed `findOne`. The template itself is never mocked (KZ-001).
  - A full fixture renders. Assert every section heading in order, **full line text** for one line of each kind, `Open STAR` with `href` = host, and the closing sentence.
  - Empty `pending` → no `Action Required`.
  - Counts-only → only Overview plus the no-changes line.
  - The escaping fixture.
  - A link-less line kind (delegate, new project, no-results) renders without error under strict mode.
  - Missing row → `PiDigestTemplateMissingException`.
  - A template string with `{{unknownField}}` → `PiDigestRenderException`.
  - Two `render` calls → `findOne` called twice.
  - `renderMany` of 3 → called once.
  - `renderMany` with one payload holding event `rejected` → two `ok: true` and one `ok: false`.
  - `renderMany` with host unset → throws `PiDigestEmailConfigException` once.
- **Falsifier:**
  1. Compile without `strict` → the `{{unknownField}}` test is red.
  2. Cache the compiled delegate on `this` → the "two renders → two reads" test is red.
  3. Let one payload's error escape the loop in `renderMany` → the isolation test is red.
  4. Change one `{{title}}` to `{{{title}}}` in a **local copy** of the constant → the escaping test is red (proves the test can see triple-stash).
- **Red run:** `predicted — greenfield artifact (observed in T-03)`. All four reds are quoted.
- **Disqualifier:**
  - A test that stubs `TemplateService`, or that hand-writes HTML instead of importing the constant.
  - A heading-only assertion presented as proof of line content.
- **Consumers:** `PiDigestModule` exports gain one provider. `grep -rn 'PiDigestModule' src test` must be quoted to show which modules import it (today `entities.module.ts:209`); none of them breaks on a new export.
- **Review:** `full`.
- **Done when:**
  - [x] All four reds are quoted.
  - [x] `npx jest src/domain/entities/pi-digest --silent` is green.
  - [x] `npm run build` is green.
  - [x] `npx eslint src/domain/entities/pi-digest` is clean.
- **Skills:** `nestjs-expert`, `tdd`, `error-handling-patterns`

---

### T-04 — Preview `format=html`: DTO, controller, Swagger, e2e

- **Status:** [~] in progress (parked 2026-11-30) · **Size:** M · **Dependencies:** T-03
- **Requirements covered:**
  - R-PDE-011: all six scenarios (200 html, 403, 400 `format=xml`, 503 missing template, 503 unset host, 500 render failure) and its BUT (no send, no write)
  - R-PDE-011: JSON byte-for-byte unchanged
  - Requirements §7: the API delta and Swagger
- **Design refs:** §4, D-PDE-5, D-PDE-11; P-9, P-14; I-5
- **Scope:**
  1. `M/dto/pi-digest-preview.query.dto.ts`: `format?: 'json' | 'html'`, `@IsOptional() @IsIn(['json','html'])`, `@ApiPropertyOptional`.
  2. `M/dto/pi-digest-email.dto.ts`: `{ subject, html }` with `@ApiProperty`.
  3. `M/pi-digest.controller.ts`:
     - `@ApiQuery({ name: 'format' })`;
     - when `format === 'html'`, call `renderer.render(payload)` and return the envelope with description `PI digest email preview`;
     - otherwise the existing code path, untouched;
     - `@ApiOkResponse` documents both shapes.
  4. `M/pi-digest.controller.spec.ts`:
     - providers gain the renderer;
     - JSON case: deep-equal to today's expected `data` and `description`;
     - html case: `{ subject, html }`;
     - unset host → 503 class passthrough; render failure → 500 (I-5).
  5. `test/pi-digest.e2e-spec.ts`:
     - set `process.env.ARI_CLIENT_HOST = 'https://star.example'` before boot;
     - stub the renderer's template read with the real migration constant (P-14);
     - cases: 200 html (assert `data.subject` starts `STAR Portfolio Digest |`, `data.html` contains `https://star.example/result/`), 403 non-admin, 400 `format=xml`, 503 with no template (`res.body.errors` names `pi-activity-digest`, asserted on `errors`, not `description`).
- **First step (observes the baseline red, because the target exists):** run `npm run test:e2e -- pi-digest` (or the repo's e2e invocation for this file) with a new case `format=html` **before** changing the DTO, and quote the 400 that `forbidNonWhitelisted` returns today (P-9). If the scratch DB is not running, record that the baseline red is not observable, and observe it through the controller spec's `ValidationPipe` instead.
- **Falsifier:**
  1. Remove `format` from the DTO → the e2e 200 case is red (400).
  2. Route JSON through the renderer → the JSON deep-equal case is red.
  3. Catch `PiDigestTemplateMissingException` and return 200 → the 503 case is red.
- **Red run:** see the first step (baseline 400). The three falsifier reds are quoted in `execution.md`.
- **Disqualifier:**
  - An e2e that runs against anything other than the scratch schema (the spec's own guard, `e2e-spec.ts:27-33`, must stay).
  - A 503 assertion on `description`, which carries the class name, not the template name.
- **Consumers (P-10 preview grep):** `pi-digest.controller.ts`, `pi-digest.module.ts`, `pi-digest.controller.spec.ts`, `dto/pi-digest-preview.query.dto.ts`, `test/pi-digest.e2e-spec.ts`. All five are in scope. Client: 0 hits.
- **Review:** `checklist` (thin HTTP edge over T-03; the risk is the envelope and the JSON path, both pinned by tests).
- **Done when:**
  - [ ] The baseline red and the three falsifier reds are quoted.
  - [ ] `npx jest src/domain/entities/pi-digest --silent` is green.
  - [ ] `npm run test:e2e -- pi-digest` is green on scratch.
  - [ ] `npm run build` is green.
  - [ ] `npx eslint` on the touched files is clean.
  - [ ] The `format` query shows in `/swagger`, quoted from the generated document or a screenshot.
- **Skills:** `nestjs-expert`, `api-design-principles`, `tdd`

---

### T-05 — Dev HITL, timing, full gates

- **Status:** [ ] todo · **Size:** M · **Dependencies:** T-04
- **Requirements covered:**
  - R-PDE-008: the AND IT MUST (a TIP link opens on Dev; OQ-E3, P-16, I-2)
  - DC-4: human click-through
  - DC-9: visual check in a browser, with Outlook an accepted risk
  - NFR-PDE-002: the timing target
  - P-15: live indicator names
  - I-1: the OICR link outcome for a non-admin
  - R-1: longest-body measurement
- **Design refs:** §10 HITL row, §11; requirements §9, §10
- **Scope:**
  1. **Owner action, recorded rather than performed by the agent:** the owner applies the migration on Dev, or confirms the Dev pipeline did. The agent reads `npm run typeorm migration:show -- -d ./src/db/config/mysql/orm.config.ts`, strips ANSI codes, and checks the raw output for errors before counting (K-014).
  2. Read-only on Dev:
     - `SELECT indicator_id, name FROM indicators` → settles P-15 (quote rows);
     - `SELECT COUNT(*) FROM sec_template WHERE name='pi-activity-digest' AND is_active=1` → 1.
  3. The owner opens `GET /api/pi-digest/preview?carnet=<known PI>&format=html` (the same PI as child 1 T-05). In a browser, the owner then:
     - compares lines against My PI Delegates and the Results Center;
     - clicks one STAR result link, one TIP result link and one OICR link **as a non-admin** (I-1).
     - The owner's words are quoted verbatim, with what they covered (KZ-002).
  4. Timing: a script or Jest-free runner calls `aggregateAll` plus `renderMany` for the full batch three times. Report each render-only duration, the spread, and the longest `html` byte length (R-1).
  5. Full gates, run by the Leader after any worker reports (concurrency rule):
     - `npm test -- --silent`;
     - `npm run test:e2e -- pi-digest`;
     - `npm run build`;
     - `npx eslint src/domain/entities/pi-digest src/domain/shared/auxiliar/template`.
- **Falsifier:**
  - For timing: if the three runs spread by more than 50% of the median, the number is not evidence. Report the spread instead of a pass.
  - For the click-through: the TIP link must open the result page. Landing on home or results-center is a FAIL for OQ-E3, not a pass.
- **Red run:** n/a (evidence collection, no code).
- **Disqualifier:**
  - An owner quote that covers the page rendering but not the link targets: the link criterion stays open (KZ-002).
  - Timing measured while a worker is running (concurrency rule).
  - Any write to the shared Dev DB by the agent.
- **Consumers:** none.
- **Review:** `checklist` (evidence task; numbers re-run by the Leader).
- **Done when:**
  - [ ] P-15 and P-16 are settled (rows quoted) and the design §15 rows are updated.
  - [ ] The owner's click-through is quoted. I-1 is accepted or raised by the owner.
  - [ ] Three timings and the spread are quoted, each ≤ 2 s, or the tripwire is escalated.
  - [ ] All full gates are green, with the summaries quoted.
  - [ ] OQ-E2's copy list has been handed to the owner for the reporting team.
- **Skills:** `systematic-debugging`

---

## 3. Coverage map (scenario and clause level)

| Requirement / clause | Owner task |
|---|---|
| R-PDE-001 formats, both scenarios, AND IT MUST, BUT (TZ), unparsable date | T-01 (view), T-03 (mapped error) |
| R-PDE-002 order and visibility in markup; fixed copy text | T-02 |
| R-PDE-002 Empty-sections scenario and BUT, Fixed-copy scenario, on rendered HTML | T-03 |
| R-PDE-003 scenario, AND IT MUST, BUT | T-01 |
| R-PDE-004 table, sort, interleave, scenario, BUT | T-01 |
| R-PDE-005 blocks 1–4, Merge-and-sort + AND IT MUST, OICR scenarios, Unknown event | T-01; HTTP 500 of Unknown event → T-04 |
| R-PDE-006 | T-01 |
| R-PDE-007 view flags | T-01 |
| R-PDE-007 rendered scenario + BUT, same subject | T-03 |
| R-PDE-008 host, links, BUT, AND IT MUST NOT | T-01 |
| R-PDE-008 AND IT MUST (TIP opens on Dev) | T-05 |
| R-PDE-009 scenario | T-02 (no `{{{`), T-03 (rendered escaping) |
| R-PDE-010 idempotent seed scenario | T-02 |
| R-PDE-010 missing row, strict mode, highest id | T-03 |
| R-PDE-011 six scenarios + BUT | T-04 |
| R-PDE-012 table + scenario | T-01 |
| NFR-PDE-001 | T-03 |
| NFR-PDE-002 read count | T-03 |
| NFR-PDE-002 timing | T-05 |
| Requirements §6 size/BMP | T-02 |
| DC-1 | T-03 · DC-2 T-01 · DC-3 T-02 · DC-4 T-01 + T-05 · DC-5 T-02 + T-03 · DC-6 T-02 (+ T-05 Dev) · DC-7 every task · DC-8 T-04 · DC-9 T-05 · DC-10 T-02 · DC-11 T-01 · DC-12 T-01 |
| Info I-1, I-2 | T-05 · I-3, I-6 T-01 · I-4 T-01 + T-03 · I-5 T-04 |

No `skip-eligible` task.

## 4. Risks & blockers log

| # | Date | Risk / Blocker | Mitigation | Owner | Status |
|---|---|---|---|---|---|
| RB-1 | 2026-11-30 | OQ-E1 (AC-1186 shared layout) unanswered | T-02 does not start until the owner answers | David Casañas | closed 2026-11-30: no shared layout; plain HTML |
| RB-2 | 2026-11-30 | The local scratch container must be up and bootstrapped for T-02 and T-04 | Check `ARI_TEST_MYSQL_*` reachability at each task's first step; FP-49 for bootstrap | Leader | open |
| RB-3 | 2026-11-30 | OQ-E2 copy sign-off by the reporting team | Does not block execution; it blocks release (AC-1827 §5) | Owner | open |

## 5. Done definition

The spec is complete when T-01…T-05 are `[x]` with Reviewer PASS (or a recorded `REVIEW_SKIPPED`/`REVIEW_WAIVED`) in `execution.md`, the full gates are green and quoted, and the family manifest row 2 is set to `done` after `/akili-test`.
