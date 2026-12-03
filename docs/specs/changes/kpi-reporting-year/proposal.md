# Proposal — KPI reporting year

> **Answer first.** Add one configurable **KPI reporting year** (an `app_config` row, edited like the PRMS sync year). KPI setup opens on that year and labels every year by where it sits relative to it: **earlier years are read-only**, the **reporting year** is editable and flagged (with the mock's green banner), **later years** are editable and labelled **Planning**. The server enforces the lock. The same value is what *Report KPIs* (child 5) will read later.

## 1. Document Control

| Field | Value |
| --- | --- |
| Spec Path | `changes/kpi-reporting-year` |
| Slug | `kpi-reporting-year` — derived from the free-text argument |
| Type | Change |
| Deliverable | software |
| Approval Mode | gated |
| Date | 2026-12-02 |
| Requested by | Manuel (team, reply to the visual-review question, 2026-12-02): *"más allá de los estados, sí debemos tener en un parámetro el año en el que estamos reportando. Algo parecido a lo que tenemos para la sincronización de PRMS"*. Rule proposed by the developer (David) the same day; defaults in §12 agreed with him in chat |
| Amends | `institutional-performance/institutional-indicators` (child 4, not archived; T-01…T-17 committed on `institutional-kpis`, merged to `dev` locally) — proposal §8 "no *Open · reporting* badge or open-year banner, because there are no statuses" |
| Family | `institutional-performance/family.md` — this change is an **exception to F-4** ("no lifecycle statuses") for KPI setup only. Not a new child (same pattern as `changes/control-lists-global-scope`) |
| Depends on | `institutional-performance/institutional-indicators` (T-01…T-17) |
| Parallel-safe | no — same module and page as child 4 |
| Source questions | Requirement source: chat (Manuel's reply relayed by David). Visual source: the child-4 mock (below) |

## 2. Intent

Make "which year are we reporting" an explicit, admin-set value, so KPI setup protects closed years, marks the year being reported, and separates it from years still being planned.

## 3. Problem / Current Behavior

| # | Fact | Evidence |
| --- | --- | --- |
| 3.1 | KPI setup's default year is the **calendar year** (UTC) when it falls in the portfolio range, else the portfolio's start year. Nothing configurable. | `server/…/institutional-kpis/kpi-read.service.ts:205-214` |
| 3.2 | Every year in the portfolio range is fully editable: create, update, delete, deadline and carry forward have no year condition beyond carry forward's own (`fromYear < end_year`, Y+1 has IOBs and no KPIs). | controller `institutional-kpis.controller.ts:269,298,332,386,416`; `design.md` §5.4 |
| 3.3 | There is no "open / reporting / planning" notion on the page; the mock's *KPI YEAR · Open · reporting* bar and green banner were dropped on purpose. | child-4 `proposal.md` §8; `requirements.md:15` |
| 3.4 | PRMS sync already reads its reporting year from `app_config` key `ARI_PRMS_SYNC` (seeded `2026`), through `ReportingYearResolver` — **no cache**, so a save is visible on the next request; unreadable value → warn and fall back to `2026`. | `domain/shared/utils/reporting-year.resolver.ts:7,16-18,25-60`; migration `1791488432640-seedPrmsSyncReportingYear.ts` |
| 3.5 | `app_config` rows are edited in *System admin › Configuration variables* (`/administration/configuration/variables`), behind `appConfigurationGuard`. | `client/…/app.routes.ts:424-431` |
| 3.6 | OICR has its own year key (`OICR.REPORTING_YEAR`), so one key per module is the existing pattern. | `app-config-key.enum.ts:8`; migration `1790686350000-seedOicrReportingYear.ts` |

## 4. Proposed Outcome

Reporting year = **2026** in every row below.

| Given | When | Then |
| --- | --- | --- |
| An ODS Admin opens KPI setup | — | the page opens on **2026** (the reporting year), not on the calendar year |
| Year 2026 selected | — | next to the year: **Reporting year** flag; below it the green banner *"2026 is the reporting year: departments report against these definitions and targets. Earlier years are read-only."*; everything editable as today |
| Year 2027 selected | — | **Planning** label; editable as today |
| Year 2025 selected (if in the portfolio range) | — | **Read-only** label; the list and each KPI open read-only; no *Add KPI*, *Delete*, *Save*; deadline field read-only; *Export* and *History* still work |
| Any client calls create / update / delete / deadline for 2025 | — | `409` *"2025 is read-only: years before the reporting year (2026) cannot be changed."* — UI hiding is not the lock |
| Carry forward from 2025 into 2026 (or 2026 into 2027) | — | allowed (target is not before the reporting year; source is only read) |
| Carry forward into a year before 2026 | — | `409`, same rule |
| A System Admin changes the key to `2027` | the next request | 2026 becomes read-only, 2027 is the reporting year, 2028+ is Planning — no restart (no cache, like 3.4) |
| The key is missing or not a year | — | warn in the log and fall back to the calendar year (today's behaviour), so nothing locks by accident |

## 5. Scope

- **Server:** new `app_config` key (e.g. `KPI_REPORTING_YEAR`) + append-only seed migration (`INSERT IGNORE`, value `2026`, like 3.4); a read of it with no cache; `GET /context` returns the reporting year (and the default year becomes it); one guard in the write service rejecting writes to years before it (create, update, delete, deadline, carry-forward target). Each year in the context carries its phase (`past | reporting | planning`) so the client never re-derives the rule.
- **Client (KPI setup only):** flag / label next to the year selector; the green banner for the reporting year; read-only list + editor for past years (buttons hidden or disabled, deadline read-only); the server `409` shown as the existing alert.
- **Docs:** child-4 `requirements.md` / `design.md` amended where they contradict this (R-KPI-018 default year, §8 drift note); family F-4 exception noted.
- **Tests:** server unit + integration (guard per write path, boundary year, key change without restart, bad key fallback); client unit (labels per phase, read-only state).

## 6. Non-Goals

- Cycle statuses with transitions (Draft → Open → Closed), year decisions, definition windows, approvals — still out (child-4 §6).
- A screen inside KPI setup to change the reporting year (it lives in *Configuration variables*, see Q-1).
- *Report KPIs* itself (child 5); it will only read this key.
- Changing `ARI_PRMS_SYNC` or the OICR year.
- The seed (T-12) — it writes through the seed path, not the API, and targets 2026 (the reporting year).

## 7. Affected Users, Systems, And Specs

| Who / what | Effect |
| --- | --- |
| ODS Admin, System Admin on KPI setup | default year, labels, past years read-only (no role exception, §12) |
| System Admin / Technical Support (`appConfigurationGuard`) | new row in *Configuration variables* |
| `institutional-indicators` (child 4) | amended: R-KPI-018 default year; proposal §8 drift; write paths gain the year guard |
| `kpi-reporting` (child 5, not proposed) | consumer of the same key |
| Shared DB | one `app_config` row via migration (applied by the Dev pipeline on deploy; never by an agent) |

## 8. Visual Reference

- **Source:** generated mockup (Claude Design) v89, *ODS Admin › KPI setup* — https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg; child-4 `mockup/kpi-setup-list.png`.
- **Notes:** reuse the mock's year chip and green banner (*"2026 is the open year: departments report against these definitions and targets. Closed years become read-only."*), reworded from "open" to "reporting year". The year chip sits beside the existing Portfolio · Year selectors; the deadline card stays as committed (`23761aaf6`). The *Planning* and *Read-only* labels have no mock — same chip style, neutral and grey tones. The mock's *Prepare 2027 KPIs* stays *Carry forward to 2027*.

## 9. Requirement Delta Preview

### ADDED
- KPI reporting year read from `app_config`, no cache, safe fallback.
- Year phase per year (`past | reporting | planning`), shown as a flag / label; green banner on the reporting year.
- Server lock: no create / update / delete / deadline / carry-forward target in a past year (`409`).
- Read-only list and editor for past years.

### MODIFIED
- R-KPI-018: default year = the reporting year (was: calendar year).
- Child-4 proposal §8: the open-year banner returns, as a *reporting year* banner (no statuses).
- Carry forward: also blocked when the target year is past.

### REMOVED
- None.

## 10. Approach Options

| # | Option | Trade-off |
| --- | --- | --- |
| A | **New `app_config` key, own resolver (no cache), phase computed on the server** | What Manuel asked for ("like PRMS"); one key per module is the existing pattern (3.6); edited where admins already edit years |
| B | Reuse `ARI_PRMS_SYNC` | Zero new config, but ties KPI reporting to PRMS sync — moving one moves the other |
| C | Per-portfolio column in the KPI settings table, edited in KPI setup by ODS | ODS controls it, per portfolio; but it is not "like PRMS", and it adds a page control that F-4 would also have to allow |

## 11. Recommended Approach

**A.** Smallest safe path: one row, one read, one guard in the write service, the phase in the existing context response. The rule lives once on the server; the client only renders the phase.

## 12. Risks, Dependencies, And Open Questions

**Defaults agreed in chat (David, 2026-12-02):** carry forward allowed only into a non-past target; System Admin gets no exception; Export and History stay available on past years; child 5 reads the same key.

| ID | Question / risk | Proposed default |
| --- | --- | --- |
| Q-1 | Who changes the reporting year: System Admin in *Configuration variables* (like PRMS), or ODS Admin? | Configuration variables (Manuel: "like PRMS") — ODS asks a System Admin |
| Q-2 | One value for all portfolios, or per portfolio? | One global value (only Portfolio 2 has KPIs) |
| Q-3 | Label for earlier years | *Read-only* (not *Closed*, which implies a status) |
| Q-4 | Reporting year outside the selected portfolio's range | Default year falls back to today's rule; no year is flagged |
| R-1 | A value set by mistake (e.g. `2030`) makes 2026–2029 read-only at once | Fallback only covers an unreadable value; a wrong but valid year is a human error — the Configuration screen shows the description, and the banner makes the active year visible |
| R-2 | Editor open while the key changes | The server guard returns `409`; the editor shows the alert and stays (no data loss on screen) |
| R-3 | Amends a not-yet-archived spec | Specify as a delta on child 4's docs, with its own tasks; does not reopen T-01…T-17 |
| R-4 | K-016 (config behind a cache) | No cache by design; verification steps state "visible on the next request" |
| Dep | Requester sign-off | Hector approved "no statuses" (child-4 §8). This is an informational phase, not a status workflow, but it reverses that line — confirm with Hector/Manuel when sharing this proposal |

## 13. Success Criteria

- With the key at 2026, the page opens on 2026, shows *Reporting year* + banner; 2027 shows *Planning*; an earlier year is read-only.
- Every write path to a past year returns `409` (server tests, observed red first per K-004).
- Changing the key to 2027 takes effect on the next request without restart.
- A missing or invalid key behaves exactly as today.

## 14. Next Step

```text
/akili-specify changes/kpi-reporting-year
```
