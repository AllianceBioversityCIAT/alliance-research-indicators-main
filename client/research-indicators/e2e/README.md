# STAR client e2e (Playwright)

Local-only. Runs against the **native stack**: client on `http://localhost:4200` and server on `:3000`
(started by you in your own consoles). Not wired into CI. Override the URL with `E2E_BASE_URL`.

## P-24 decision (auth)

Option 1: one **manual SSO sign-in** is saved as a Playwright `storageState` in `e2e/.auth/user.json`
(gitignored). No credentials are typed or stored by any script. Limit: the saved session expires with
the SSO/Cognito tokens; when tests land on the login page, re-run the sign-in. `page.route` stubs are
not built.

## Run

```
npm run e2e:auth   # headed; sign in by hand; waits up to 5 min; saves e2e/.auth/user.json
npm run e2e        # smoke tests at 1024x800 and 1440x900
npx playwright test --list
```

Projects: `setup` (sign-in), `desktop-1024`, `desktop-1440`. `@axe-core/playwright` is installed for
accessibility checks in later tasks. Jest ignores `e2e/`; the Angular build ignores it.

## KPI reporting suite (spec `institutional-performance/kpi-reporting`, T-16)

Specs: `us01-home`, `us02-save-draft`, `us03-submit`, `us04-reopen`, `us06-unit-target`, `us08-follow`, `us09-admin-edit`
(US-07 belongs to I4; US-05 is `us05-*` below), `live-readonly`, `a11y-layout` (axe + rendered geometry at 1024 and 1440 px), `perf` (NFR-RPT-001).
Every spec imports `test` / `expect` from `fixtures.ts`.

- **`app.open(path)`** navigates, waits for the fonts and asserts `document.fonts.status === 'loaded'`, and asserts the URL did not
  redirect to the login. A measurement taken before the fonts load is not evidence.
- **Read-only against the shared Dev database (non-negotiable).** The local server points at the shared Dev MySQL. The auto fixture
  `writeGuard` aborts every non-GET request and fails the test when one aimed at `/api/` was attempted without a stub. Stories that save,
  submit or reopen use `ReportingFake` (`reporting-fake.ts`), which fulfils `/api/kpi-reporting*` through `page.route`, so no write leaves the
  browser. The real server answers GETs only (`live-readonly`, axe/geometry on real data, `perf`).
- **What a stubbed story cannot show (KZ-017).** It proves what the CLIENT sends and renders; it does not prove the server accepts the
  body, recomputes the totals or enforces locks. Those are the server's Jest/integration suites. R-RPT-007 AC.2 "totals include the value"
  is therefore shown on the fake's totals only.
- **Persona.** The stored session is an ODS editor with no unit, so unit-member stories use the fake (`myUnitIds`); the fake stays in step
  with `docs/specs/.../source` §5.9 seed names (KPI-003, KPI-017, KPI-002, KPI-039).
- **Session.** If the suite lands on the login page the stored session expired: re-run `npm run e2e:auth` by hand (needs SSO). The specs
  never read or print `e2e/.auth/user.json`.
- **Port.** The client built from `environment.dev.ts` calls `http://localhost:3001/api`, not `:3000` as an earlier note said.

### I2 additions (T-20, US-05)

`us05-shared-contributions` (KPI-039: two entries, read-only sum, own unit never offered, body without `value`, remove all -> typeable),
`us05-shared-with-me` (KPI-127: _Shared with Africa_, Draft chip, sub-unit entry, reciprocal warning on save and on submit) and `a11y-shared`
(axe + geometry of the I2 sections). `reporting-fake.ts` gains `seedJointKpis()`, `jointReporting`, `structure[]`, `sharedContributions[]`,
`sharedWithMe[]` and `warnings[]`, shaped after `kpi-reporting.types.ts`. KZ-017: the fake MIRRORS the server's sum, `400` and reciprocal rules, so
these specs prove what the client renders and sends, not that the server derives the sum or finds the reciprocal entry. `a11y-helpers.ts` holds the
shared axe/geometry code and the printed KNOWN-DEFECT lists. `p-button` hosts carrying a test id can be wider than the button (centre not clickable):
click such buttons by role.

### I3 — evidence links (T-24, US-03)

`us03-evidence-links` (KPI-003, via `ReportingFake`, whole-list `links` replace): add a link, add and remove a second, save and check the stored
anchor (`href`, `target=_blank`, `rel="noopener noreferrer"`), remove the stored link (sends `links: []`), submit without a link
(_"at least one link"_) and submit with one. KZ-017: it proves what the client sends and renders, not that the server validates or stores the list.

Hand-over note (after I3 deploys):

- **Opening rule (D-14).** The reporting switch (`KPI.REPORTING_OPEN`) is **not turned on in Prod before I3 is deployed there**; I3 may then turn it on.
  A submitted report must keep at least one link.
- **Pre-I3 Submitted reports (D-14 tension, owner decision 2026-12-15).** An ODS edit of a pre-I3 Submitted report that has no evidence must add a
  link in the same edit; otherwise it gets `400 {missing:['evidence']}`. It affects no real data (0 submitted reports on Dev; the Prod switch stays off until I3).
- **Evidence is links only** (URL + optional label), stored as one list. Kept links keep their stored order, new links go at the end, and a pure
  reorder saves nothing.
- **File upload / SharePoint is parked** (T-21, Héctor 2026-12-15).
- `docs/infrastructure.md` is unchanged.

### Perf (NFR-RPT-001) runs separately

`perf.spec` is excluded from `npm run e2e` (the `desktop-*` projects ignore it). It runs only via `npm run e2e:perf` (projects `perf-1024`, `perf-1440`).
Readings against the local server are not representative: it reaches Dev MySQL over the developer's VPN. The real measurement is on the
deployed Dev environment: `E2E_BASE_URL=<dev url> npm run e2e:perf`. Limit, not solved here: `e2e/.auth/user.json` was saved from a
sign-in on the local client, so a deployed host needs its own signed-in storageState, and there is no script for that yet.

### Hand-over note (after I1 deploys)

- After the I1 migration **every 2026 KPI-year is Draft**. ODS must publish them (the _Publish_ action in KPI setup) before any unit sees
  a KPI on the Report KPIs home.
- The reporting switch (`KPI.REPORTING_OPEN`) **stays off** in every environment except a local or Dev test window. Turning it on in Prod is a
  decision for after I3 (evidence), not for I1.
- Applying the migrations out of band, and on Prod, remains a human step (see root `CLAUDE.md` K-015).
- Owner HITL on Dev still to do: keyboard pass, contrast over the progress bar and tinted chips, wording pass (NFR-RPT-004, NFR-RPT-005).
