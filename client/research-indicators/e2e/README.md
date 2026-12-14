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
