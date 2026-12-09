# Requirements — Institutional Performance / KPI reporting year

- **Module:** institutional-kpis (server) + KPI setup page (client)
- **Spec id:** changes/kpi-reporting-year
- **Status:** approved 2026-12-02 (Phase 1 gate, David)
- **Depth:** **Standard** — one config row, one read, one write guard, one context field, page labels and a read-only mode. No new tables
- **Type:** Change · **Deliverable:** software · **Approval Mode:** `gated`
- **Proposal:** [`proposal.md`](proposal.md) — approved 2026-12-02 (David), defaults §12 accepted: Q-1 System Admin edits it in *Configuration variables*; Q-2 one global value; Q-3 label *Read-only*; Q-4 out-of-range reporting year → today's default rule
- **Amends:** [`institutional-performance/institutional-indicators`](../2026-12-09-institutional-performance--institutional-indicators/requirements.md) — R-KPI-013 (delete), R-KPI-017 (deadline), R-KPI-018 (default year), carry forward (design §5.4); exception to family **F-4** ("no lifecycle statuses") for KPI setup
- **Requested by:** Manuel (2026-12-02, "un parámetro con el año en el que estamos reportando, parecido a la sincronización de PRMS"); rule by David the same day
- **Last updated:** 2026-12-02

## 1. Executive summary

One admin-set **KPI reporting year** decides how KPI setup treats every year:

| Year compared with the reporting year (RY) | Phase | Editable | Shown as |
| --- | --- | --- | --- |
| Before RY | `past` | **No** — read-only, enforced by the server | chip *Read-only* + grey note |
| Equal to RY | `reporting` | Yes | chip *Reporting year* + the mock's green banner |
| After RY | `planning` | Yes | chip *Planning* |

KPI setup opens on RY. Changing the value takes effect on the next request. A missing or invalid value changes nothing: the page behaves exactly as today.

## 2. Glossary

| Term | Meaning |
| --- | --- |
| **Reporting year (RY)** | The year departments report on. One global value, set by a System Admin in *System admin › Configuration variables* |
| **Year phase** | `past`, `reporting` or `planning`, derived only from comparing a year with RY |
| **Write** | Any KPI setup request that changes data: create KPI, update KPI year, delete KPI year, save deadline, carry forward |
| **Unset RY** | The configuration row is missing, inactive, or its value is not a whole year between 2000 and 2100 |

## 3. System context and scope

Current behaviour (each line cited, as run 2026-12-02 on `institutional-kpis` @ `23761aaf6`):

- Default year = calendar year (UTC) when in the portfolio range, else the portfolio start year — `server/researchindicators/src/domain/entities/institutional-kpis/kpi-read.service.ts:205-214`.
- No write checks the year against anything but the portfolio range and carry forward's own rules — controller handlers at `institutional-kpis.controller.ts:269,298,332,386,416`; carry forward `design.md` §5.4 of child 4.
- PRMS reads its year from `app_config` `ARI_PRMS_SYNC` with no cache and a logged fallback — `domain/shared/utils/reporting-year.resolver.ts:16-18,25-60`. `app_config` is edited at `/administration/configuration/variables` behind `appConfigurationGuard` — `client/research-indicators/src/app/app.routes.ts:424-431`.

**In scope:** the RY configuration value and its seed; RY and per-year phase in the KPI setup context read; the write guard; default year; chip, banners and read-only mode on KPI setup.

**Out of scope:** cycle statuses or transitions, year decisions, approvals (child-4 §6 stays); a control to change RY inside KPI setup; *Report KPIs* (child 5 will read the same value); `ARI_PRMS_SYNC` and the OICR year; the one-time seed (T-12), which writes outside the API.

## 4. Stakeholders

| Persona | Need |
| --- | --- |
| ODS Admin, System Admin on KPI setup | See which year is being reported; cannot change closed years by mistake; plan next years freely |
| System Admin / Technical Support (`appConfigurationGuard`) | Move RY once a year, like the PRMS year |
| Child 5 (*Report KPIs*), later | One shared answer to "which year do departments report" |

## 5. Functional requirements

### R-KRY-001 — Reporting year configuration value

The system SHALL hold one global KPI reporting year as a configuration variable, seeded with `2026`, editable in *System admin › Configuration variables* with a description that says what it controls.

#### Scenario: Seeded value
- GIVEN a database where the seed has run
- WHEN a System Admin opens *Configuration variables*
- THEN a KPI reporting year row shows `2026` and a description naming KPI setup and the read-only rule
- AND IT MUST NOT overwrite a value an admin already changed when the seed runs again

#### Scenario: Change takes effect on the next request
- GIVEN RY = 2026 and KPI setup open on 2026
- WHEN a System Admin saves RY = 2027
- THEN the next KPI setup request treats 2026 as `past` and 2027 as `reporting`
- BUT it must NOT require a restart or wait for a cache to expire (K-016)

#### Scenario: Unset RY
- GIVEN the row is missing, inactive, or holds `abc`, `26` or `2026.5`
- WHEN KPI setup loads or a write arrives
- THEN the behaviour is exactly today's: calendar-year default, no phase chips or banners, no year lock
- AND a warning is logged naming the key and the raw value

### R-KRY-002 — Year phase in the KPI setup context

The KPI setup context read SHALL return RY (or null when unset) and, for every year of the portfolio, its phase.

#### Scenario: Phases relative to RY
- GIVEN Portfolio 2 (2026–2030) and RY = 2027
- WHEN the context is read
- THEN 2026 is `past`, 2027 is `reporting`, 2028–2030 are `planning`

#### Scenario: RY outside the portfolio range
- GIVEN Portfolio 2 (2026–2030) and RY = 2031
- WHEN the context is read
- THEN every year is `past`, no year is `reporting`
- AND with RY = 2025 every year is `planning`

#### Scenario: Unset RY
- GIVEN RY unset
- THEN RY is null and no year carries a phase
- AND IT MUST NOT guess a phase from the calendar year

### R-KRY-003 — Default year

*Modifies R-KPI-018 (child 4): "default current year when in range, else the first".*

KPI setup SHALL open on RY when RY is inside the selected portfolio's range; otherwise on today's rule (calendar year when in range, else the first year).

#### Scenario: Opens on RY
- GIVEN RY = 2027, calendar year 2026, Portfolio 2
- WHEN an ODS Admin opens KPI setup
- THEN the Year selector shows 2027

#### Scenario: RY out of range or unset
- GIVEN RY = 2031 (or unset), calendar year 2026, Portfolio 2
- THEN the Year selector shows 2026

### R-KRY-004 — Server lock on past years

Every write SHALL be rejected with `409` when its year is `past`, with the message *"<Y> is read-only: years before the reporting year (<RY>) cannot be changed."* The check SHALL use RY as read during that request.

| Write | Year checked |
| --- | --- |
| Create KPI | the KPI year being created |
| Update KPI year | the stored year of that KPI year |
| Delete KPI year | the stored year of that KPI year |
| Save reporting deadline | the deadline's year |
| Carry forward from Y | the **target** year Y+1 (the source is only read) |

#### Scenario: Update in a past year
- GIVEN RY = 2027 and a 2026 KPI year
- WHEN any client sends an update for it
- THEN the response is `409` with the message above
- AND nothing is written: no row changed, no change-log row, version unchanged

#### Scenario: Carry forward into RY from a past year
- GIVEN RY = 2027, 2026 has KPIs, 2027 has Institutional Objectives and no KPIs
- WHEN carry forward runs from 2026
- THEN it succeeds (target 2027 is `reporting`)

#### Scenario: Carry forward into a past year
- GIVEN RY = 2028 and carry forward from 2026 (target 2027)
- THEN `409` with the message for 2027
- AND the existing carry-forward checks (IOBs, empty target year) are not reached

#### Scenario: Reporting and planning years stay writable
- GIVEN RY = 2026
- WHEN any write targets 2026 or 2027
- THEN it behaves exactly as today
- BUT a System Admin gets no exception to the lock (no role bypass)

#### Scenario: Reads stay available on past years
- GIVEN RY = 2027
- WHEN the 2026 list, a 2026 KPI year, the 2026 History or the 2026 export is requested
- THEN each returns as today

### R-KRY-005 — Year phase on the page

KPI setup SHALL show the selected year's phase in the white card that holds the reporting deadline, above the deadline row, in both list and editor views (mock layout: year chip, banner, deadline in one card).

| Phase | Chip | Note under the chip |
| --- | --- | --- |
| `reporting` | *<Y> · Reporting year* (STAR green tone) | green banner: *"<Y> is the reporting year: departments report against these definitions and targets. Earlier years are read-only."* |
| `planning` | *<Y> · Planning* (neutral tone) | none |
| `past` | *<Y> · Read-only* (grey tone) | grey note: *"<Y> is before the reporting year (<RY>). Its KPIs can be viewed and exported, not changed."* |
| none (unset RY) | none | none |

#### Scenario: Reporting year
- GIVEN RY = 2026 and year 2026 selected
- THEN the chip and green banner show as in the table, with the lock-open icon of the mock

#### Scenario: Switching years
- GIVEN RY = 2026
- WHEN the user switches the Year selector from 2026 to 2027
- THEN the chip changes to *2027 · Planning* and the banner disappears without a page reload

### R-KRY-006 — Read-only mode for past years

When the selected year is `past`, KPI setup SHALL let the user view everything and change nothing.

#### Scenario: List in a past year
- GIVEN RY = 2027 and year 2026 selected
- THEN *Add KPI* (header and empty state) and *Carry forward to 2027* — when 2027 is `past` too — are not shown
- AND *History* and *Export .xlsx* work
- AND the deadline field is read-only

#### Scenario: Editor in a past year
- GIVEN RY = 2027 and a 2026 KPI opened from the list
- THEN every field is read-only, *Save KPI* and *Delete* are not shown, and the leave button reads *Close*
- AND IT MUST NOT show the unsaved-changes prompt on close

#### Scenario: RY moves while the editor is open
- GIVEN a 2026 KPI open in the editor with RY = 2026
- WHEN a System Admin sets RY = 2027 and the user presses *Save KPI*
- THEN the server `409` message shows in the editor's existing alert and the editor stays open with the user's input on screen

## 6. Non-functional requirements

### NFR-KRY-001 — One rule, one place
The phase SHALL be computed only on the server and sent to the client; the client renders the phase it receives and never compares years itself.

### NFR-KRY-002 — No cache
The RY read SHALL hit the database on each request that needs it (K-016; same choice as `ReportingYearResolver`).

### NFR-KRY-003 — Accessibility and tokens
Chips and banners use `var(--ac-*)` tokens only; phase is conveyed by text, not colour alone; the banner icon is `aria-hidden`.

## 7. Defect classes and gates

| Defect class | Gate |
| --- | --- |
| A write path without the lock (or locking the wrong year, e.g. carry-forward source) | server unit + integration tests per write path at the RY boundary (RY-1 / RY / RY+1), each observed red with the guard removed (K-004) |
| Phase or default computed wrongly at the range edges, or with unset RY | server unit tests (table-driven, incl. 2031 / 2025 / null / `abc`) |
| Stale value (cache) | integration test: change the row, next call reflects it |
| Seed overwrites an admin edit, or `down` breaks | migration revert / execute / execute on the local scratch DB only (`ARI_TEST_MYSQL_*`) |
| Client renders a phase it did not receive, or shows write controls in `past` | client unit tests on the component state; `npm run build` for the typed context contract (compile gate) |
| Chip / banner look and placement vs the mock | **no automated check** — human visual check at the HITL pause (screenshot vs mock) |

## 8. Assumptions, dependencies, risks

- Depends on child 4 T-01…T-17 (committed on `institutional-kpis`).
- R-1: a valid but wrong RY (e.g. `2030`) locks 2026–2029 at once; mitigated by the visible chip/banner and the config description, not by code.
- R-2: child 5 must read the same value; recorded here so it is not reinvented.
- Family F-4 gains a KPI-setup exception (informational phase + past-year lock, no transitions); `family.md` is amended at archive.

## 9. Requirement ID index

| ID | Title |
| --- | --- |
| R-KRY-001 | Reporting year configuration value |
| R-KRY-002 | Year phase in the context |
| R-KRY-003 | Default year (modifies R-KPI-018) |
| R-KRY-004 | Server lock on past years |
| R-KRY-005 | Year phase on the page |
| R-KRY-006 | Read-only mode for past years |
| NFR-KRY-001…003 | One rule, no cache, tokens/a11y |
