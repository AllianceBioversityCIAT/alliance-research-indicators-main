# Design — Institutional Performance / KPI reporting year

- **Spec id:** changes/kpi-reporting-year · **Depth:** Standard · **Status:** approved 2026-12-03 (Phase 2 gate, David; Judgment Day APPROVED after round 1 [`judgment.md`](judgment.md))
- **Requirements:** [`requirements.md`](requirements.md) (R-KRY-001…006, NFR-KRY-001…003) — approved 2026-12-02 (Phase 1 gate, David)
- **Base:** `institutional-kpis` @ `23761aaf6`; extends child-4 design ([`institutional-indicators/design.md`](../2026-12-09-institutional-performance--institutional-indicators/design.md)) §4 K0, §5.1–5.4, §6.2
- **Last updated:** 2026-12-03

## 1. Executive summary

One new `app_config` key, read by a small KPI-owned resolver (no cache, null when unset). The read service adds `reportingYear` and a `phase` per year to the K0 context and picks the default year from it. The write service calls one guard in each write, after the portfolio lock and the existing year-range check (§6.1). The client keeps a `yearPhase` signal in the existing state service; the page renders a chip and banner in the deadline card, hides write controls, and opens the editor read-only for `past` (`form.disable()` plus a disabled `fieldset` around the sections).

## 2. Architecture overview

| Layer | Piece | Change | Req |
| --- | --- | --- | --- |
| Config | `app_config` row `KPI.REPORTING_YEAR` (`simple_value` `2026`, category `ODS`, subcategory `KPI`) | new, seeded by migration (`INSERT IGNORE`) | R-KRY-001 |
| Server | `AppConfigKey.KPI_REPORTING_YEAR` | new enum member | R-KRY-001 |
| Server | `KpiReportingYearResolver` (institutional-kpis module) | new singleton: `resolve(): Promise<number \| null>`; DataSource only; reads the active row each call; value trimmed, valid = `^\d{4}$` and 2000–2100; unset/invalid → warn + `null`; **a failed query throws** (500, D-KRY-8) | R-KRY-001, NFR-KRY-002 |
| Server | `kpi-year-phase.util.ts` | new pure function `yearPhase(year, ry)` → `past \| reporting \| planning \| null` | R-KRY-002, NFR-KRY-001 |
| Server | `KpiReadService.getContext` (K0) | adds `reportingYear`, `years[].phase`; `defaultYear` = RY when in range, else today's rule | R-KRY-002, 003 |
| Server | `KpiWriteService` | private `assertYearWritable(year)` called in create, update, delete, carry forward (target), deadline | R-KRY-004 |
| Server | `kpi-errors.ts` | `yearReadOnly(year, ry)` → `409` with the requirement's message and `{ rule: 'year_read_only', year, reportingYear }` | R-KRY-004 |
| Client | `KpiContext` interface | adds `reportingYear: number \| null`, `years[].phase` | R-KRY-002 |
| Client | `KpiSetupStateService` | `reportingYear`, `yearPhase` (computed from the selected year's row), `readOnly` (= phase `past`) | R-KRY-005, 006 |
| Client | `kpi-setup.component` | phase strip (chip + banner/note) inside the deadline card; write controls gated on `readOnly`; deadline input read-only | R-KRY-005, 006 |
| Client | `kpi-editor.component` | read-only mode: `form.disable()`, sections inside a disabled `fieldset`, the two ngModel selects bound to `readOnly`, Save/Delete hidden, Cancel → *Close*, no unsaved prompt | R-KRY-006 |

## 3. Directory structure (delta)

```
server/researchindicators/src/
├── db/migrations/<ts>-seedKpiReportingYear.ts                       (new; <ts> > 1795100000003)
├── db/migration-specs/<ts>-seedKpiReportingYear.spec.ts            (new; convention of 1791488432640-seedPrmsSyncReportingYear.spec.ts)
├── domain/entities/app-config/enum/app-config-key.enum.ts           (+1 member)
└── domain/entities/institutional-kpis/
    ├── kpi-reporting-year.resolver.ts (+ .spec)                     (new)
    ├── kpi-year-phase.util.ts (+ .spec)                             (new)
    ├── kpi-errors.ts, kpi-read.service.ts, kpi-read.types.ts,
    │   kpi-write.service.ts, dto/kpi-swagger.dto.ts,
    │   institutional-kpis.module.ts                                 (modified)
    ├── kpi-read.service.spec.ts, kpi-write.service.spec.ts,
    │   institutional-kpis.controller.spec.ts,
    │   institutional-kpis.module.spec.ts                            (modified: positional constructors gain the resolver; module providers/exports)
server/researchindicators/test/institutional-kpis-*.integration-spec.ts   (extended)
client/research-indicators/src/app/
├── shared/interfaces/institutional-kpis.interface.ts                (modified)
└── pages/…/ods-admin/kpi-setup/
    ├── kpi-setup-state.service.ts (+ .spec), kpi-setup.component.{html,scss,ts} (+ .spec)
    ├── kpi-setup-list.component.spec.ts                               (fixtures: new KpiContext fields)
    ├── components/kpi-editor/kpi-editor.component.{html,scss,ts} (+ .spec) (modified)
    └── components/kpi-target-section/kpi-target-section.component.{html,ts} (6th select, new `readOnly` input)
```

## 4. Data model

No schema change. One `app_config` row: `key = 'KPI.REPORTING_YEAR'`, `simple_value = '2026'`, `description` = *"KPI reporting year. KPI setup opens on this year; earlier years are read-only, later years are planning. Report KPIs will report on it."*, `category = 'ODS'`, `subcategory = 'KPI'`. `down` deletes the row. Key naming follows `OICR.REPORTING_YEAR` (P-6).

## 5. API design

| Endpoint | Change |
| --- | --- |
| `GET …/institutional-kpis/context?portfolioId` (K0) | Response adds `reportingYear: number \| null` and `years[i].phase: 'past' \| 'reporting' \| 'planning' \| null`. `defaultYear` rule changes (R-KRY-003). `currentYear` kept (additive change) |
| `POST /`, `PATCH /:kpiYearId`, `DELETE /:kpiYearId`, `POST /carry-forward`, `PUT /deadline` | May now return `409` `{ description: "<Y> is read-only: years before the reporting year (<RY>) cannot be changed.", rule: "year_read_only", year, reportingYear }` |

Swagger: `KpiContextDto` documents both new fields; each write's `@ApiResponse(409)` description mentions the read-only year.

## 6. Backend module design

### 6.1 Guard placement (R-KRY-004)

Each write: lock portfolio → **`assertYearWritable(year)`** → existing checks. The year checked:

| Write | Year | Where it is known |
| --- | --- | --- |
| create | `dto.year` | after `assertYearInRange` (`kpi-write.service.ts:177`) |
| update | stored `row.year` | after the `FOR UPDATE` row read, **before** the version check, so a stale editor in a past year gets the read-only message, not a version conflict |
| delete | stored `row.year` | same position as update |
| carry forward | `fromYear + 1` | after the range/last-year checks (`:446-455`), before the no-KPIs / IOB / empty-target checks |
| deadline | `year` | after `assertYearInRange` (`:659`). The text-length check (`:648-656`) runs earlier, outside the transaction, so a too-long text in a past year still gets `400`; that order is kept and tested |

RY is resolved **inside** each write call (one query, no cache). `phase(year, RY) === 'past'` → throw. RY `null` (unset/invalid) → no-op. A failed query propagates (500) from writes **and** from the K0 read, so no write passes without a known year (D-KRY-8). A failed query is not "unset" in the R-KRY-001 sense (missing, inactive or invalid row). `notFound` on update/delete stays before the guard (the row must exist to know its year).

### 6.2 Context (R-KRY-002, 003)

`getContext` resolves RY once, maps `years[]` with `yearPhase`, and sets `defaultYear = RY` when `start ≤ RY ≤ end`, else the existing expression (`kpi-read.service.ts:211-214`).

### 6.3 Observability

`LoggerUtil._warn` on an unusable value (key + raw value), as `ReportingYearResolver` does (P-4). No log on a rejected write beyond the existing exception filter.

## 7. Frontend design

### 7.1 State

`KpiSetupStateService` already holds the context response (`kpi-setup-state.service.ts:277-294`). Add: `reportingYear = signal<number|null>`, `yearPhase = computed(...)` reading the selected year's `phase`, `readOnly = computed(() => yearPhase() === 'past')`. No year comparison in the client (NFR-KRY-001).

Freshness: the context loads once per portfolio (`loadPortfolio`), so after a System Admin changes the key the phases stay stale until the page reloads. The server `409` covers writes (R-KRY-006 last scenario). On a `409` with `rule: 'year_read_only'` the caller calls a new **`state.refreshContext()`**, so the chip and read-only mode catch up without a reload:

| Rule | Detail |
| --- | --- |
| What it does | Re-reads only K0 (`GET_InstitutionalKpiContext`) and sets `years` and `reportingYear` |
| What it must not touch | `loading`, `loadToken`, `rows`, `cards`, `deadline`, `deadlineDraft` (the existing loaders `loadPortfolio`/`loadDeadline`/`reloadYear` overwrite these, so they are not reused) |
| On failure | Silent; the alert from the original `409` already tells the user |
| Call sites | editor save and delete (`kpi-editor.component.ts:608,614,700`), page carry forward (`kpi-setup.component.ts:124`), `saveDeadline` (`kpi-setup-state.service.ts:259`) |
| Effect on an open editor | `readOnly()` flips, the editor effect disables the form, the user's typed values stay on screen and the alert stays; this is the R-KRY-006 last scenario |

### 7.2 Page (R-KRY-005, R-KRY-006 list)

- The deadline card (`kpi-setup__deadline-row`, committed in `23761aaf6`) becomes a two-row card: **phase strip** on top (chip + banner/note), deadline row below. Strip is absent when `yearPhase()` is null. The card renders only when the framework context loaded (`@if (state.frameworkContext() && state.year() !== null)`); if that load fails the page already shows its framework error and no list, so no write control is reachable, and the strip is not moved out.
- Chip: `<Y>` bold + label pill; banner: lock-open icon (`pi pi-lock-open`, `aria-hidden`) + text. Tokens: reporting → STAR green success tokens (existing `--ac-*` success bg/fg pair used by the KPI SMT badge); planning → neutral grey pill; past → grey pill + grey note. Exact token names chosen by the implementer from `src/styles` and reviewed; no hex (NFR-KRY-003).
- `readOnly()` hides `add-kpi-header` and `empty-add-kpi`. Deadline input gets `[readOnly]="state.deadlineSaving() || state.readOnly()"`.
- There are two carry-forward buttons with different targets:

  | Button | Carries | Target | Hidden when |
  | --- | --- | --- | --- |
  | `carry-forward-button` (header) | selected year → `nextYear()` | `nextYear()` | existing `carryForwardBlock()`, or the phase of `nextYear()` in `years[]` is `past` |
  | `empty-carry-forward` (empty state) | previous year → selected year | selected year | existing `carrying()` rule, or `readOnly()` |

  Phases are read from `years[]`, never computed (NFR-KRY-001).

### 7.3 Editor (R-KRY-006 editor)

Two layers, because neither covers everything alone:

| Layer | Covers | Why it is needed |
| --- | --- | --- |
| `form.disable()` when `readOnly()` (an `effect` on the signal; `form.reset()` in `fill()` keeps the disabled state, so order does not matter; the `enable()` branch runs only on a true → false change) | the 4 `formControlName` p-selects (`html:60,85,137,217`) and every reactive input/textarea | A `[disabled]` input on a `formControlName` control is overwritten: Forms calls `setDisabledState(false)` during `setUpControl`, after inputs are set (P-11). Only the control's own state disables it |
| `<fieldset [disabled]="state.readOnly()">` around the `<section>` blocks only (Definition … Comments) | native buttons and inputs in child components: segmented, staff-picker add/remove/reorder, unit-picker chips and Browse, target-section inputs | No new inputs on shared components (staff-picker is shared with Framework) |
| explicit `[disabled]="… \|\| state.readOnly()"` | the 2 `ngModel` p-selects: editor `html:179` and `kpi-target-section.component.html:50` (target section gets a new `readOnly = input(false)` fed by the editor; it stays state-free like its other inputs; it has no spec, so the editor spec owns the assertion) | ngModel selects are not in the form group; a p-select is a `div role=combobox` a fieldset cannot reach (P-8) |

- **Fieldset boundary.** The top bar (`editor-back`, `html:29-39`) and the footer (History, Cancel/Close, Save, Delete) stay **outside** the fieldset, so Close, History and back keep working (P-12). The fieldset gets a CSS reset (`border: 0; padding: 0; margin: 0; min-inline-size: 0`) so `kpi-editor__grid` does not shift.
- **p-autoComplete** (unit picker `:43`, staff picker `:15`): its input is native, so the fieldset disables it. Its dropdown trigger and the unit browse dialog are asserted closed in the editor spec. If either still opens, the implementer binds it explicitly and records it.
- **First step of the editor task (red first):** a spec mounts the real editor with `readOnly() = true`, clicks each of the 6 selects, the autocompletes and Browse, and asserts nothing opens and no form value changes. It must be seen failing with the old `[disabled]`-only approach before the fix.
- Leaving read-only (switching to a non-past year) calls `form.enable()` and re-applies the existing per-control disabled rules, if any.
- Footer: Save and Delete `@if (!state.readOnly())`; Cancel label → *Close*. When `readOnly()`, `leave()` (`kpi-editor.component.ts:560`) calls `state.closeEditor()` directly, skipping `guardDiscard` (an early `return` would make Close, back and Cancel dead). `save()` returns early when `readOnly()`, because Enter still fires `(ngSubmit)` on a disabled form.
- Mid-edit flip to `past` (only via `refreshContext()` after a refused save): the typed values are discarded without a prompt when the user closes. Accepted, because the server already refused them and the alert says why.
- A `409` with `rule: 'year_read_only'` shows in the existing alert; editor stays open (existing error path, P-9).

## 8. Shared contracts

`KpiContext` (server type + Swagger DTO + client interface) gains two fields; additive. Child 5 will call `KpiReportingYearResolver` (exported from the module) rather than reading `app_config` itself.

## 9. Design decisions

| ID | Decision | Why / rejected |
| --- | --- | --- |
| D-KRY-1 | New KPI-owned resolver returning `null` when unset | `ReportingYearResolver` is hard-wired to `ARI_PRMS_SYNC` and falls back to `2026` (P-4) — a fallback year would lock years silently. Parameterising the shared resolver was rejected: it is on the PRMS sync path (P-5), wider blast radius |
| D-KRY-2 | Phase computed on the server, sent per year | NFR-KRY-001; the client never compares years |
| D-KRY-3 | Guard before the version check on update/delete | A stale editor in a now-past year should read "read-only", not "someone else changed it" |
| D-KRY-4 | Carry forward checks the target only | Source is read; R-KRY-004 table |
| D-KRY-5 | Read-only editor via `form.disable()` + disabled `fieldset` (sections only) + explicit binds on the 2 ngModel selects, not `inert` | `inert` removes the content from the accessibility tree; disabled controls stay visible and announced. `[disabled]` on `formControlName` selects rejected: Forms overwrites it (P-11, judgment J-1). Per-component `readonly` inputs rejected: touches shared staff-picker. **Trade-off accepted:** disabled controls leave the tab order and a disabled textarea cannot be selected to copy; Export covers copying |
| D-KRY-6 | Key `KPI.REPORTING_YEAR`, `INSERT IGNORE` | Mirrors `OICR.REPORTING_YEAR` and the PRMS seed (keep admin edits on re-run) |
| D-KRY-7 | Reverts child-4 R-KPI-018 default (calendar year) | **Reversion challenge** (Step 2.3), "what does removing this break?": with RY unset or out of range the old rule still applies, so no portfolio loses a default; tests pinning `defaultYear = currentYear` (`kpi-read.service.spec.ts`, `institutional-kpis-read.integration-spec.ts:157-171` whole-context `toEqual`, `kpi-setup-state.service.spec.ts`) must be updated, not deleted. Updated by the task that changes the shape (server context task, client state task), never by a later task |
| D-KRY-8 | Resolver query failure throws (500); unset/invalid → `null` | A lock that opens when the DB read fails would let past-year writes through. Fail-closed costs nothing: with the DB down the write fails anyway. Decided by David 2026-12-03 (judgment contradiction X-1) |

## 10. Budget (tripwire for `/akili-execute`)

| Expected tasks | Expected LOC (prod + tests) | Expected review rounds |
| --- | --- | --- |
| 5 | ~550 (server ~250, client ~300; includes spec constructor and fixture updates, J-5) | 7 (one per task + 2 margin) |

Depth check: matches Standard.

## 11. Premise Ledger

Count: 12 verified · 0 `UNVERIFIED`. P-8 settled at source by both judges; P-11 and P-12 added after judgment day (reactive-forms class had no row).
Blast-radius triggers: **live-path** (user saves / deletes / carries forward / edits deadline in a past year) · **consumer** (K0 response shape) · **shared-state** (new signals in `KpiSetupStateService`, read by page and editor).

| # | Claim | Class | Citation (as run) | Verified at | If false | Settled by |
| --- | --- | --- | --- | --- | --- | --- |
| P-1 | Default year today = calendar year in range, else start year | location | `kpi-read.service.ts:205-214` | `23761aaf6` | R-KRY-003 wording; Low | — |
| P-2 | Every KPI write passes through `KpiWriteService.create/update/delete/carryForward/setReportingDeadline`, reached from controller `@Post()` :269, `@Post('carry-forward')` :298, `@Put('deadline')` :332, `@Patch(':kpiYearId')` :386, `@Delete(':kpiYearId')` :416 | live-path | `grep -n "@\(Get\|Post\|Patch\|Put\|Delete\)(" institutional-kpis.controller.ts`; `grep -n "async \(create\|update\|delete\|carryForward\)" kpi-write.service.ts` → 174, 260, 376, 440; deadline :642 | `23761aaf6` | A missed path = an unlocked write; High → guard list in 6.1 | — |
| P-3 | Year-range checks sit at `kpi-write.service.ts:177,446,659`; update/delete read the row `FOR UPDATE` then check `row_version` | location | `grep -n "assertYearInRange(" kpi-write.service.ts` → 177, 446, 659, 1082 (def); update :276-283, delete :391-398 | `23761aaf6` | Guard positions in 6.1; Low | — |
| P-4 | `ReportingYearResolver` reads only `ARI_PRMS_SYNC` and falls back to `2026` | existence | `reporting-year.resolver.ts:7,31,40-60` | `23761aaf6` | D-KRY-1 (could reuse it); Low | — |
| P-5 | `ReportingYearResolver` is used by PRMS/TIP/bilateral code | consumer | `grep -rln ReportingYearResolver server/researchindicators/src --exclude='*.spec.ts'` → 9 files (24 with specs) (tip-integration, tip.cron, clarisa-projects, global-utils.module, resolver, bilateral.service, pool-funding-mapping-apply, result-prms-sync-log.repository, sync-gate) | `23761aaf6` | D-KRY-1 rejection reason; Low | — |
| P-6 | Module year keys exist as `ARI_PRMS_SYNC` and `OICR.REPORTING_YEAR`; no KPI key yet | data-env | `app-config-key.enum.ts:4,8`; `grep -rn "KPI.REPORTING\|KPI_REPORTING" server/researchindicators/src/domain/entities/app-config` → 0 | `23761aaf6` | D-KRY-6 naming; Low | — |
| P-7 | Readers of `KpiContext` / its `defaultYear`: server `kpi-read.service.ts`, `kpi-read.types.ts`, `dto/kpi-swagger.dto.ts`, `institutional-kpis.swagger.spec.ts`, `kpi-read.service.spec.ts`, `test/institutional-kpis-read.integration-spec.ts`; client `institutional-kpis.interface.ts`, `api.service.ts`, `kpi-setup-state.service.ts` (+spec), `kpi-setup.component.spec.ts`, `kpi-setup-list.component.spec.ts`. The `defaultYear` hits under `strategy-framework/` and `institutional-objectives/` are a different contract (framework context), not affected | consumer | `grep -rln "KpiContext\b\|defaultYear" server/researchindicators/src server/researchindicators/test client/research-indicators/src` → 18 files (listed) | `23761aaf6` | Missed consumer = broken spec/build; Low (additive) | — |
| P-8 | PrimeNG 19 `p-select` ignores a disabled ancestor `fieldset` (opens on click) | data-env | `primeng-select.mjs:1973-1974` (`onContainerClick` returns early only for `disabled \|\| readonly \|\| loading`); focus target is a `div role=combobox` (both judges, 2026-12-03) | `23761aaf6` | Selects stay open in read-only; **High** → §7.3 layers | — |
| P-11 | `[disabled]` on a `formControlName` control is overwritten by Forms | data-env | `@angular/forms` 19.1.6 `forms.mjs:4856-4858` (`FormControlName` `disabled` input only warns), `:3123,3146` (`setDisabledStateDefault='always'` → `setUpControl` calls `setDisabledState(false)`); `primeng-select.mjs:1968-1971` (`setDisabledState(val){this.disabled=val}`); editor selects `html:60,85,137,217` use `formControlName`, `:179` uses `ngModel` | `23761aaf6` | 4 of 5 editor selects stay clickable; High → `form.disable()` | editor task first step (red first) |
| P-12 | The editor `<form>` (html `27-479`) also contains the back button (`29-39`), History (`424-430`) and Cancel (`451-457`); the sections run `51-403` | location | `kpi-editor.component.html` lines as cited (both judges) | `23761aaf6` | A fieldset around the whole form disables Close/History; High → fieldset around sections only | — |
| P-9 | The editor already shows server errors in an alert and stays open on a failed save | location | `kpi-editor.component.ts:664` (`this.formError.set(saveErrorOf(response?.errorDetail))`) rendered at `kpi-editor.component.html:406` (`role="alert" data-testid="editor-form-error"`) — `grep -n "role=\"alert\"\|saveError" kpi-editor.component.{html,ts}` | `23761aaf6` | R-KRY-006 last scenario needs new UI; Low | — |
| P-10 | `KpiSetupStateService` is the single holder of context/year, injected by page and editor | shared-state | `kpi-setup-state.service.ts:277,291-294`; editor `kpi-editor.component.ts:92,148,372` (`inject(KpiSetupStateService)`, `state.year()`); page `kpi-setup.component.ts:66` (`carryForwardBlock`) | `23761aaf6` | Signals must live elsewhere; Low | — |
