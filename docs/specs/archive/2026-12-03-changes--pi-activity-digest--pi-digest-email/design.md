# Design — PI Delegates / PI digest email content

- **Module:** pi-digest (server)
- **Spec id:** 2026-11-pi-digest-email
- **Status:** done (Judgment Day APPROVED 2026-11-30 after 2 fix rounds; validated 2026-12-02; archived 2026-12-03)
- **Owner:** David Casañas / ARI
- **Linked requirements:** [./requirements.md](./requirements.md)
- **Linked detailed design:** [`docs/trd/trd.md`](../../../../trd/trd.md) (email templates, cron jobs)
- **Approval Mode:** gated
- **Verified at:** `c26481d61`
- **Judgment:** [./judgment.md](./judgment.md). Round 1 fixed S-1, S-2 and W-1…W-15 (owner choice); round 2 fixed the re-judgment 1 findings; re-judgment 2 found 0 severe. **APPROVED**. Info items I-1…I-6 are carried to `tasks.md`
- **Last updated:** 2026-11-30

---

## Executive Summary

The design has three parts. Only the template read touches I/O.

1. A **pure view-model builder** turns a payload plus the client host into flat, pre-formatted fields: the period label, line lists and section flags. It owns every rule in R-PDE-001…008 and R-PDE-012.
2. **One Handlebars template** in `sec_template`, seeded by an idempotent migration and mirrored on disk. It holds the markup and fixed copy, has no logic beyond `{{#if}}` and `{{#each}}`, escapes by default (R-PDE-009) and is compiled in **strict** mode (DC-1).
3. A **stateless renderer**. `render` reads and compiles on every call. `renderMany` reads and compiles once per batch. Failures are named HTTP exceptions.

The preview endpoint gains `format=html`. Nothing sends email; child 3 calls the renderer.

---

## 1. Goals & non-goals

**Goals**
- `render(payload) → { subject, html }` following the draft (R-PDE-001…009, 012).
- Copy held in `sec_template` (R-PDE-010).
- One template read and one compile per batch (NFR-PDE-002).
- An HTML preview for SYSTEM_ADMIN (R-PDE-011).

**Non-goals:** sending, recipients and scheduling (child 3); changes to the payload or to child 1's SQL; Announcements; any change to the shared `TemplateService` (narrow blast radius); a UI for editing templates.

---

## 2. Architecture

```mermaid
graph LR
  P[PiDigestService.aggregateForPi / aggregateAll<br/>child 1] -->|PiDigestPayloadDto| R[PiDigestEmailRenderer]
  R -->|per render / once per renderMany| L[read sec_template<br/>name = pi-activity-digest, active, highest id]
  L --> CMP[Handlebars.compile strict]
  R --> VM[buildPiDigestEmailView, pure]
  VM -->|view fields| CMP
  CMP --> O["{ subject, html }"]
  C[PiDigestController preview?format=html] --> P
  C --> R
  CH3[child 3 cron, later] -.-> R
```

### 2.1 Composition

All paths are under `server/researchindicators/src/`.

| Path | New / changed | Responsibility | Req |
|---|---|---|---|
| `domain/entities/pi-digest/email/pi-digest-email.view.ts` | new | Pure. `(payload, clientHost) → view model`: period label, subject, the four sections' lines, section flags, the counts-only switch, short indicator, blank-field fallbacks, host normalization | R-PDE-001…008, 012 |
| `domain/entities/pi-digest/email/pi-digest-email.view.spec.ts` | new | One fixture per rule, each with a hand-applied mutation whose red is recorded (K-004). The event order in the payload is shuffled | DC-2, DC-11 |
| `domain/entities/pi-digest/email/pi-digest-email.renderer.ts` | new | Injectable and **stateless** (no instance fields beyond injected deps). `render(payload)`, `renderMany(payloads)` | R-PDE-010, NFR-PDE-001/002 |
| `domain/entities/pi-digest/email/pi-digest-email.renderer.spec.ts` | new | Compiles the **real seeded constant**, imported from the migration, over fixture payloads. Covers full line text, escaping, `{{{` absence, the strict-mode falsifier, the missing row, and read counts (two `render` calls → 2 reads; `renderMany` of 3 → 1 read) | DC-1, DC-5, NFR-PDE-002 |
| `domain/entities/pi-digest/email/pi-digest-email.errors.ts` | new | `PiDigestTemplateMissingException` (extends `ServiceUnavailableException`), `PiDigestEmailConfigException` (extends `ServiceUnavailableException`), `PiDigestRenderException` (extends `InternalServerErrorException`). Messages name the template or setting | R-PDE-008, 010, 011 |
| `db/migrations/<ts>-insertPiActivityDigestTemplate.ts` | new | Exports `PI_ACTIVITY_DIGEST_TEMPLATE_HTML`. `up` is `INSERT … SELECT … WHERE NOT EXISTS (name)` with `?` parameters; `down` deletes by name | R-PDE-010 |
| `domain/shared/auxiliar/template/template/pi-activity-digest.html` | new | On-disk mirror (a seed snapshot) | DC-3 |
| `domain/shared/auxiliar/template/template/pi-activity-digest.template.spec.ts` | new | Byte identity; byte length < 65,535; no code point > U+FFFF | DC-3 |
| `domain/shared/auxiliar/template/enum/template.enum.ts` | changed | + `PI_ACTIVITY_DIGEST = 'pi-activity-digest'` | R-PDE-010 |
| `domain/entities/pi-digest/dto/pi-digest-preview.query.dto.ts` | changed | + optional `format` (`json` \| `html`, default `json`), `@IsIn` | R-PDE-011 |
| `domain/entities/pi-digest/dto/pi-digest-email.dto.ts` | new | Swagger `{ subject, html }` | R-PDE-011 |
| `domain/entities/pi-digest/pi-digest.controller.ts` (+ spec) | changed | Branches on `format`; adds `@ApiQuery` for `format`; the spec's constructor providers gain the renderer | R-PDE-011 |
| `domain/entities/pi-digest/pi-digest.module.ts` | changed | + `PiDigestEmailRenderer` provider, **exported** for child 3 | — |
| `test/pi-digest.e2e-spec.ts` | changed | Sets `ARI_CLIENT_HOST`. Stubs the template read with the real constant. Covers 200 html / 403 / 400 `format=xml` / 503 missing template | DC-8 |

### 2.2 Reuse

| Reused | How |
|---|---|
| `Template` entity (`sec_template`) | `DataSource.getRepository(Template)`. The entity is in the ORM glob (`orm.config.ts:22`); `DataSource` is already injected in this module (`pi-digest.repository.ts:192`) |
| `handlebars@^4.7.8` | Same engine as `TemplateService`. `{{ }}` escaping covers R-PDE-009, including inside `href="…"` |
| `AppConfig.ARI_CLIENT_HOST` (`app-config.util.ts:291-293`) | The only host accessor, normalized in the view builder. `AppConfig` is global (`global-utils.module.ts:11-25`). `COMPLETE_CLIENT_HOST` is **not** used because it concatenates without normalizing |
| `result_code` from the payload | Used as given (KZ-012, P-4) |
| CapDev seed + mirror + byte spec | The same three-file pattern (P-6). Its markup is **not** copied, because it uses `{{{starLink}}}` (P-6 note) |

**`TemplateService._getTemplate` is not reused.** It compiles on each call and throws a raw TypeError on a missing row (P-2). Changing it would affect every caller. See D-PDE-2.

---

## 3. Data model

There is no schema change. The migration adds one row to `sec_template`: `name = 'pi-activity-digest'`, `template = PI_ACTIVITY_DIGEST_TEMPLATE_HTML`, `description = 'PI Activity Digest email (AC-1827)'`. `is_active` takes its column default, `1` (P-7).

- **Idempotent:** the migration inserts only when no row with that name exists (P-12: `name` has no unique key).
- **Limits:** the column is `text` (64 KB) on `utf8mb3`. The mirror spec guards both the size and the absence of non-BMP characters (P-12).
- **Live truth:** the DB row is authoritative at runtime. The mirror and the constant are the seed snapshot. A copy edit goes out as a new migration (or SQL on `sec_template` run by a developer), and that change also updates the mirror.

---

## 4. API surface

### GET /api/pi-digest/preview *(unversioned, as today: root `CLAUDE.md` §4.1)*

| Query | Rule |
|---|---|
| `carnet`, `start`, `end` | Unchanged |
| `format` | Optional, `json` (default) or `html`. Any other value → 400 through the existing pipe (`forbidNonWhitelisted`, `pi-digest.controller.ts:70-76`) plus `@IsIn` |

| Outcome | Status | `data` | `description` / `errors` |
|---|---|---|---|
| `format` json / absent | 200 | `PiDigestPayloadDto`, **byte-for-byte as today** | `PI digest payload` |
| `format=html` | 200 | `PiDigestEmailDto { subject, html }` | `PI digest email preview` |
| no active template | 503 | — | class name; `errors` names `pi-activity-digest` |
| `ARI_CLIENT_HOST` unset or empty | 503 | — | class name; `errors` names `ARI_CLIENT_HOST` |
| render failure (strict-mode miss, bad date, unknown event) | 500 | — | class name; `errors` carries the `PiDigestRenderException` message |

Roles: `SYSTEM_ADMIN` (class level, unchanged). The HTML goes inside the standard envelope, never as raw `text/html` (D-PDE-5). Status codes come from the exception classes through `GlobalExceptions`, which puts the class name in `description` and the message in `errors` (`global.exception.ts:30-35`; the existing e2e asserts `res.body.errors`, `test/pi-digest.e2e-spec.ts:166`).

---

## 5. Workflows & business rules

### 5.1 View model (pure)

`build(payload, rawHost)` returns:

| Field | Rule | Req |
|---|---|---|
| `clientHost` | `rawHost?.trim()` with trailing `/` removed; empty → `PiDigestEmailConfigException` | 008 |
| `periodLabel` | First day = UTC date of `start`. Last day = UTC date of **`end − 1 ms`** (D-PDE-3). Formats per R-PDE-001's table: a single day prints once; same month uses `d-d Month yyyy` with no spaces; otherwise ` - ` with spaces. Fixed English month array (not `Intl`). Unparsable date → `PiDigestRenderException` | 001 |
| `subject` | `STAR Portfolio Digest \| ` + `periodLabel` | 001 |
| `countsOnly` | `= payload.no_activity` | 007 |
| `overview[]` | The six `{label, value}` pairs of R-PDE-003, in order | 003 |
| `actionRequired[]` | R-PDE-004 groups and sort; each line `{ text, linkLabel, url }`, all always present | 004 |
| `activity[]` | The four blocks of R-PDE-005 (§5.2) | 005 |
| `noResults[]` | R-PDE-006 | 006 |
| `show.actionRequired / activity / noResults` | `!countsOnly && list.length > 0` | 002, 007 |
| `openStarUrl`, `manageDelegatesUrl` | `clientHost`, `clientHost + '/my-pi-delegates'` | 008 |

Common helpers, each with its own test:

- **Short indicator.** A name ending in `(X)` → `X`; otherwise the trimmed name; blank → no segment (S-1, R-PDE-012).
- **Line join.** Segments are joined with ` | `, and empty segments are dropped, so there are no double spaces.
- **Ordering.** One collator, `Intl.Collator('en', { numeric: true })`, with a fixed locale. It gives a numeric-aware order (W-15).
- **Date sort key.** Epoch milliseconds parsed from `at`. A comparator, not a sentinel value: a blank or invalid date always sorts **after** every valid date, whatever the direction, then by code (R-PDE-012).
- **Every key is always present.** Each line object always carries `text`, `linkLabel` and `url`. `text` stops **before** the link segment; the visible line is `text` + ` | ` + the anchor `linkLabel` (clarified 2026-11-30 at T-01 review, so the template renders `{{text}}{{#if url}} | <a href="{{url}}">{{linkLabel}}</a>{{/if}}`). A line without a link has `''` for the last two, never a missing key, and the template guards links with `{{#if url}}`. Strict mode then cannot throw on a link-less line, which the renderer spec checks with delegate, new-project and no-results lines.
- **Text is raw.** Escaping is the template's job only, so nothing is escaped twice (D-PDE-4).

### 5.2 Activity blocks

1. Group `result_events` by `result_code`. A group containing `oicr_approved` goes to **block 4**; every other group goes to **block 1**.
2. **Block 1.** Distinct labels in the fixed order `Submitted in TIP → Approved → Synchronized to PRMS`. Two labels are joined with ` and `; three with `, ` and then ` and `. The line is sorted by its maximum valid `at`, descending, then by `result_code`. The link label is `View Result`.
3. **Block 2.** Added and removed delegates are merged and sorted by `at`, descending, then by `project_code`. The delegate falls back from name to email to `A delegate`. The actor clause is dropped when the actor is blank.
4. **Block 3.** New projects, sorted by `project_code`. The `: <title>` part is dropped when the title is blank.
5. **Block 4.** OICR approvals. The labels follow block 1's rules (distinct, fixed order, same joiners), with `approved` and `oicr_approved` both giving `Approved`. No event is dropped (e.g. `OICR Approved and Synchronized to PRMS`). The link label is `View OICR` and the sort is the same as block 1.
6. The short indicator is taken from the group's first event with a **non-blank** indicator (judgment I-6; aligned 2026-11-30 at T-01). Every event of one `result_code` belongs to one result.
7. An event value outside the four-value enum → `PiDigestRenderException` (D-PDE-7).

### 5.3 Renderer (stateless)

| Method | Behaviour |
|---|---|
| `render(payload)` | Load the row, compile in strict mode, build the view and render. All of it uses **local variables only**, with one read per call (K-016: a copy edit takes effect on the next call) |
| `renderMany(payloads)` | Resolve and validate the client host **once**; an unset host throws `PiDigestEmailConfigException` for the whole batch, not N per-PI failures. Load and compile **once**. Then, for each payload, build and render into `{ carnet, ok: true, email } \| { carnet, ok: false, error }`. One bad payload does not abort the batch, which matches child 3's per-PI isolation |
| load | `findOne({ where: { name, is_active: true }, order: { sec_template_id: 'DESC' } })`. Null → `PiDigestTemplateMissingException`, logged once through `LoggerUtil` |
| compile | `Handlebars.compile(html, { strict: true })`. A compile or render error → `PiDigestRenderException` carrying the cause message |

No instance state, so a preview and a batch cannot race (W-1).

---

## 6. Frontend impact

None. The links target the existing client routes `result/:id` and `my-pi-delegates` (`client/…/app.routes.ts:94,233`).

## 7. Integration impact

None. Sending through `MessageMicroservice` belongs to child 3.

## 8. Security & authorization

- The preview stays SYSTEM_ADMIN. The HTML carries the same names and emails as the JSON preview.
- User text is escaped by `{{ }}`. The template MUST NOT contain `{{{`, and the renderer spec asserts this on the constant (DC-5).
- `href` values are built from the normalized host plus the DB-sourced `result_code`. Quotes inside them are escaped (P-3).

## 9. Observability

One `_error` log for a missing template (naming the template). For a render error, one log line per failed payload, naming the carnet. No logging on success.

*Validation note (D-1, 2026-12-02):* the per-payload log line is written by `renderMany` only. The single `render` used by the preview does not log; `GlobalExceptions` logs the error on that path. A malformed template is now rejected once at load (V-01, D-2), so it is not a per-payload failure.

## 10. Testing strategy

| Layer | What | Defect class |
|---|---|---|
| Unit: view builder | Each rule in §5.1 and §5.2 on its own fixture; shuffled event order; blank fields (blank `at` among valid dates in blocks 1 and 2); host normalization; period edge cases, also under `TZ=Pacific/Kiritimati` and `TZ=America/Bogota` (DC-12). Each rule has a hand-applied mutation with its red recorded in `execution.md` | DC-2, DC-11 |
| Unit: renderer | Compile the real constant; full-line assertions; counts-only; escaping; no `{{{`; a strict falsifier (`{{unknownField}}` → `PiDigestRenderException`); missing row → `PiDigestTemplateMissingException`; read counts; `renderMany` isolates one bad payload | DC-1, DC-5, NFR-PDE-002 |
| Unit: mirror | Byte identity, size and BMP checks | DC-3 |
| Unit: controller | `format` branch; JSON path unchanged; exception status passthrough | R-PDE-011 |
| Migration (scratch) | `migration:test:execute` → count = 1 → `migration:test:revert` → count = 0 → `migration:test:execute` → count = 1. Plus an idempotency check: the `up` SQL re-run by hand keeps the count at 1 | DC-6 |
| E2E | 200 / 403 / 400 / 503, with `ARI_CLIENT_HOST` set and the template read stubbed | DC-8 |
| Build | `npm run build` + `ls dist/db/migrations/*insertPiActivityDigestTemplate*` | DC-7, DC-10 |
| HITL (Dev) | Preview HTML for one known PI. Click one STAR link and one TIP link. Compare against My PI Delegates and the Results Center. Three timing runs of `renderMany` over the batch | DC-4, DC-9, OQ-E3, NFR-PDE-002 |

The scratch migration run requires the local scratch container to have been bootstrapped once with `migration:test:bootstrap` (FP-49: not idempotent, run once per fresh container).

## 11. Rollout

- The owner applies the migration on Dev. The Dev pipeline also runs `migration:execute` on deploy (root `CLAUDE.md` §4.3).
- No flag is needed, because nothing sends until child 3.
- Backout: revert the code and run the migration's `down`.
- Comms: the reporting team reviews the copy (OQ-E2) through the preview.

## 12. Design decisions log

| # | Date | Decision | Rationale |
|---|---|---|---|
| D-PDE-1 | 2026-11-30 | Rules live in a pure view builder; the template holds only markup, copy and `if`/`each` | The rules can be unit-tested without Handlebars, and copy edits stay template-only. **Rejected:** Handlebars helpers for sorting and merging |
| D-PDE-2 | 2026-11-30 | The renderer has its own loader; `TemplateService` is untouched | P-2 (per-call compile, TypeError on null); narrow blast radius |
| D-PDE-3 | 2026-11-30 | Last day of the label = UTC date of `end − 1 ms` | `defaultPeriod` ends at *now* (P-8). Correct for both midnight and mid-day ends |
| D-PDE-4 | 2026-11-30 | The builder emits raw text; only the template escapes | One escaping point: no double escape and no unescaped path |
| D-PDE-5 | 2026-11-30 | The HTML preview goes inside the envelope | Envelope rule. **Rejected:** a raw `text/html` response |
| D-PDE-6 | 2026-11-30 | Stateless renderer: `render` reads per call, `renderMany` reads once per batch, no instance cache | K-016 (a saved edit is in effect on the next call) and no race between preview and batch (W-1) |
| D-PDE-7 | 2026-11-30 | An unknown event value is a named render error | The enum is closed (P-5); a silent drop would understate activity |
| D-PDE-8 | 2026-11-30 | Short indicator = the trailing parenthesised abbreviation | The OICR name is `Outcome Impact Case Report (OICR)` (P-11). The payload carries no `indicator_id`, and child 1 stays closed (owner choice, S-1) |
| D-PDE-9 | 2026-11-30 | OICR approvals are their own trailing Activity block | The draft (layout authority) lists the OICR line after the delegate changes (W-3) |
| D-PDE-10 | 2026-11-30 | Handlebars strict mode | Non-strict mode renders a missing field as blank, so DC-1 could never fail (W-5) |
| D-PDE-11 | 2026-11-30 | Named errors extend Nest HTTP exceptions (503 for template/config, 500 for render) | No raw Error on the HTTP path (`src/CLAUDE.md` §6); child 3 catches by class (W-8) |
| D-PDE-12 | 2026-11-30 | Idempotent insert; the loader takes the highest active id | `name` is not unique (P-12) (W-12) |
| D-PDE-13 | 2026-11-30 | Numeric-aware collator with a fixed `en` locale | `STAR-9` sorts before `STAR-10`, and the order is deterministic (W-15) |
| D-PDE-14 | 2026-11-30 | `renderMany` returns a result per payload; the host is validated once per batch | One bad payload must not abort the batch (judge A suspect U-2). A global configuration fault is one error, not N (re-judgment N-4) |
| D-PDE-15 | 2026-11-30 | OICR lines keep every label of their result | A silent drop would understate activity, which is D-PDE-7's own rule (re-judgment NF-4 / N-3) |

**Step 2.3 reversion challenge:** n/a. No decision removes or inverts delivered behavior. The JSON preview stays byte-identical, which the controller spec asserts.

## 13. Open questions

See [requirements §11](./requirements.md#11-open-questions): OQ-E1 (AC-1186 layout), OQ-E2 (copy sign-off, expanded), OQ-E3 (TIP route, settled at the HITL task).

## 14. Budget (tripwire)

| Measure | Estimate |
|---|---|
| Tasks | 5 |
| LOC (src + tests) | ≈ 1,900. View builder ~330 + spec ~600. Template + migration + mirror spec ~280. Renderer + errors ~150 + spec ~300. Controller/DTO/e2e ~240 |
| Review rounds | ≈ 10 |

*Re-estimated 2026-11-30 by the owner at the T-03 tripwire:* ≈ 2,600 LOC (T-01's tests drove the overrun). Actual after T-04 ≈ 2,525, plus V-01's +85.

## 15. Premise Ledger

**Count:** 16 premises · 16 verified · 0 `UNVERIFIED` (P-15 and P-16 settled at T-05).
**Blast-radius triggers:**
- `live-path` fires: the design names a user action, `GET /api/pi-digest/preview?format=html`.
- `consumer` fires: the design changes the preview's query contract and adds a `TemplateEnum` member.
- `shared-state`: none apply. No shared service, base class or lifecycle hook changes, `TemplateService` is untouched (D-PDE-2), and `sec_template` gains a row without changing existing rows.

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
|---|---|---|---|---|---|---|
| P-1 | Email templates live in `sec_template` (`name`, `description`, `template`, plus the audit columns from `AuditableEntity`) | location | `src/domain/shared/auxiliar/template/entities/template.entity.ts:11-43` (`@Entity('sec_template')`) | c26481d61 | The migration targets the wrong table (**High**) | — |
| P-2 | `TemplateService._getTemplate` reads, compiles when `data` is given, and throws on a missing row | location | `template.service.ts:11-26`: `.then(({ template }) => template)` destructures a `null` `findOne` result; it compiles at `:22-23` | c26481d61 | D-PDE-2 unnecessary (**Low**) | — |
| P-3 | Handlebars `{{ }}` escapes by default; the repo pins `^4.7.8` | other | `server/researchindicators/package.json:75`; `template.service.ts:23` compiles with no `noEscape` | c26481d61 | R-PDE-009 needs its own escaper (**Low**) | — |
| P-4 | Payload `result_code` = `CONCAT(COALESCE(platform_code,'STAR'),'-',result_official_code)` | location | Definition `pi-digest.repository.ts:86-87` (`resultCodeSql`); uses at `:320, :367, :419, :505` (corrected from `:408`, judge finding S-2) | c26481d61 | Links need rebuilding (**High**) | — |
| P-5 | The event enum is closed at 4 values | location | `pi-digest/enum/pi-digest-event.enum.ts:2-7` | c26481d61 | D-PDE-7's mapping is incomplete (**Low**) | — |
| P-6 | Seed + mirror + byte-spec pattern; the CapDev markup uses triple-stash | other | `1786045516418-insertCapdevBulkSummaryTemplate.ts:48-66` (`INSERT INTO sec_template (name, template, description) VALUES (?,?,?)`, `DELETE … WHERE name = ?`); `{{{starLink}}}` at `:36`; `template/capdev-bulk-summary.template.spec.ts:19-27` | c26481d61 | The pattern is invented here (**Low**) | — |
| P-7 | `is_active` defaults to 1 on insert | data-env | `src/domain/shared/global-dto/auditable.entity.ts:34-41` (`default: true`); `src/db/baseline/baseline.sql:4370` (`is_active tinyint NOT NULL DEFAULT '1'`). Confirmed by both judges | c26481d61 | The seeded row is invisible (**Low**) | — |
| P-8 | `defaultPeriod` ends at *now* | location | `pi-digest/period/pi-digest-period.ts:16-25` (`end: now`) | c26481d61 | D-PDE-3 reduces to "the day before `end`" (**Low**) | — |
| P-9 | **live-path:** `GET /api/pi-digest/preview` reaches `PiDigestController.preview` | live-path | `main.routes.ts:458-459` (`path: 'pi-digest'`); `entities.module.ts:209` imports `PiDigestModule`; controller `:34` `@Roles(SYSTEM_ADMIN)`, `:35` `RolesGuard`, `:36` `@Controller()`, `:40` `@Get('preview')`. The branch point is the method pipe at `:70-76` (`forbidNonWhitelisted`), which rejects an unknown `format` today | c26481d61 | The new branch is unreachable (**High**) | — |
| P-10 | **consumer:** readers of the preview contract and of `TemplateEnum` | consumer | `grep -rln 'pi-digest/preview\|PiDigestPreviewQueryDto\|PiDigestController' src test` (from `server/researchindicators`) → 5 files: `pi-digest.controller.ts`, `pi-digest.module.ts`, `pi-digest.controller.spec.ts`, `dto/pi-digest-preview.query.dto.ts`, `test/pi-digest.e2e-spec.ts`. `grep -rln 'pi-digest' client/research-indicators/src` → 0. Every `TemplateEnum` use under `src`/`test` is member access or a typed field. There is no `switch`, `Record<TemplateEnum,…>`, mapped type or `Object.values(TemplateEnum)` (both judges) | c26481d61 | An exhaustive consumer breaks the build (**Low**) | — |
| P-11 | The OICR indicator name is `Outcome Impact Case Report (OICR)`; the other draft indicators have no parentheses | data-env | `src/db/migrations/1759265784578-updateIndicatorsOicr.ts:7` (the latest rename by timestamp; earlier values in `1745526238580`, `1759251711763`); `1727208057174-InsertIndicators.ts:10` seeds the rest without parentheses; *Innovation Use* comes from `1729174028390-addedDescriptionColumnIndicators.ts:14`; `UPDATE indicators SET name = 'Innovation Development'` is in the migrations | c26481d61 | D-PDE-8 yields the wrong label (**High**) | — |
| P-12 | `sec_template.name` has no unique key; `template` is `text` on `utf8mb3` | data-env | `src/db/baseline/baseline.sql:4365-4380` (primary key and parent FK only; `text NOT NULL`; `DEFAULT CHARSET=utf8mb3`) | c26481d61 | D-PDE-12 and the size/BMP guards are unnecessary (**Low**) | — |
| P-13 | `ARI_CLIENT_HOST` is read raw from `process.env`; `AppConfig` is global | location | `app-config.util.ts:291-293` (getter) and `:295-297` (`COMPLETE_CLIENT_HOST` concatenates); `global-utils.module.ts:11-25` (`@Global`, exports `AppConfig`) | c26481d61 | Host normalization is unnecessary (**Low**) | — |
| P-14 | The e2e boots on the scratch schema, mocks the digest repository but not template reads, and does not set `ARI_CLIENT_HOST` | other | `test/pi-digest.e2e-spec.ts:27-53` (scratch guard, SINK list without `ARI_CLIENT_HOST`) and the repository spy at `:101-126` (both judges) | c26481d61 | The e2e needs a seeded row instead of a stub (**Low**) | — |
| P-15 | Live Dev indicator names match the migrations | data-env | **Verified 2026-11-30** (read-only `SELECT indicator_id, name FROM indicators` on Dev): 1 Capacity Sharing for Development · 2 Innovation Development · 3 Knowledge Product · 4 Policy Change · 5 Outcome Impact Case Report (OICR) · 6 Innovation Use. Only id 5 ends in `(X)` → short label `OICR` | cba9fcb31 | D-PDE-8 gives a different label on Dev (**Low**; the HITL shows it) | T-05 (`execution.md`) |
| P-16 | The STAR client opens a TIP result at `/result/TIP-<code>/general-information` | live-path | **Verified 2026-12-02** by the owner's Dev click-through (*"ya hice el click-through, todo funciona bien"*), covering the STAR, TIP and OICR links as a non-admin | 2026-12-02 (owner HITL) | TIP lines need another target or no link (**Low**; OQ-E3) | T-05 (`execution.md`); OQ-E3 closed |

