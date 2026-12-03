# Judgment Day — changes/prms-auto-sync (design)

- **Target:** `design.md` + `requirements.md` (+ `proposal.md`) at commit `06da5563a`
- **Mode:** blind dual review, 2 read-only judges (Sonnet; author = Opus 5.5), identical brief
- **Round:** 1 of 2
- **Date:** 2026-12-03
- **Skill resolution:** `judgment-day` (reference files not packaged; contract from SKILL.md)

## Premise Ledger attack

| Row | Judge A | Judge B | Settled |
|---|---|---|---|
| P-1 | confirmed (client), overstated | contradicted as worded (server legacy + bulk paths) | **Reword** to "client approvals"; legacy/bulk excluded (F-6) |
| P-2…P-10, P-12 | confirmed | confirmed | — |
| P-11 | confirmed | **not reproducible** (grep as written → ~100 files) | Architect re-run: the cited pattern returns **109** files; the 8-file list came from an anchored pattern ``/prms-sync`\|/prms-sync'``. **Citation misquotes its pattern → severe (rule b)** |
| P-13 | closable (2 surfaces only) | not refuted | Close as verified: `submit-result-content:454`, `result-sidebar:701`; PI direct approval uses the modal's `showReviewConfirmation` |

## Findings ledger

| ID | Sev | A | B | Finding | Status |
|---|---|---|---|---|---|
| F-1 | **severe** | J2-1 | — | Injecting the trigger into `BilateralService` makes it REQUEST-scoped. That breaks its documented singleton constraint (`bilateral.service.ts:147-155`), and it has non-request consumers (webhook, OpenSearch, TIP…). The hook must live in `BilateralController` | suspect (one judge) → **confirmed by architect at source** |
| F-2 | **severe** | — | J2-1 | P-11 citation does not reproduce as written | suspect (one judge) → **confirmed by architect re-run (109 vs 8)** |
| F-3 | warning | J2-4 | J2-3 | The admin Sync button has no version rule on the client. On the live row it stays enabled and now returns 409. R-PAS-005 says "today's rules (version…)", which is false | both |
| F-4 | warning | J2-2 | J2-4 | No row and no test for the request-scoped `CurrentUserUtil` read inside the background `sync()` | both |
| F-5 | warning | J2-3 | J2-6 | "After approval the user works on the version" has no ledger row. Sidebar `approveResult` does not navigate to `?version`, so a save there hits the live row and silently skips | both |
| F-6 | warning | J2-10 | J2-2 | Server approval paths `green-checks/change/status` and `ResultsService.customStatus` (bulk) create versions with no trigger. Non-goal, but no row says so | both |
| F-7 | warning | J2-5 | J2-7 | Refresh 3×5 s = 15 s < Normalizer ceiling 30 s (`result-prms-sync.constants.ts:3`). PENDING_REVIEW is written only after ACCEPTED | both |
| F-8 | warning | J2-7 | J2-11 | Sidebar approval is a toast titled 'Result approved', not **RESULT APPROVED**. The design says only "same rule". The a11y mechanism is unstated | both |
| F-9 | warning | J2-8 | J2-9a | `is_snapshot` fact: absent behaviour unstated (JD-12 "absent passes") | both |
| F-10 | suggestion | J2-9 | J2-8 | `proposal.md` is stale: flow C "no re-approval", R-1 says dev absent, "three call sites" | both |
| F-11 | warning | — | J2-5 | TIP exemption "platform TIP" is wider than `isTipSyncPush`: it lets the HTTP route push a live TIP row | suspect |
| F-12 | warning | J2-6 | — | Version lookup `platform_code = 'STAR'` skips NULL-platform STAR rows (codebase treats NULL as STAR) | suspect |
| F-13 | suggestion | — | J2-9b | `mutationRoles` in the controller spec is shared with GET handlers; it must be split | suspect |
| F-14 | suggestion | — | J2-10 | Adding the field to the shared `buildAlignment` breaks PATCH ≡ GET (R-BIL-096); set it only on PATCH | suspect |
| F-15 | suggestion | J2-11 | — | `data` shape for non-approval transitions unspecified | suspect |
| F-16 | suggestion | J2-12 | — | Double trigger: flag `true` while the background call hits claim collision | suspect |
| F-17 | suggestion | — | (count) | requirements says UNVERIFIED settled by T-05; design says T-06 | suspect |

## Tally

Confirmed by both judges: 0 severe · 7 warning · 1 suggestion. Single-judge: 2 severe (both then confirmed by the architect at source) · 2 warning · 5 suggestion. No contradiction left open after the P-11 re-run.

## Round 1 correction

Owner chose **Fix and Re-judge**. Fix delta `06da5563a..32ea89236` applied F-1…F-17. The severe items F-1 and F-2 were each raised by one judge and confirmed by the architect at source.

## Scoped re-judgment (round 1)

| Judge | F-1…F-17 | New severe | New warning | New suggestion |
|---|---|---|---|---|
| A | all resolved (F-16 accepted) | 0 | 0 | 3 (N-1 ledger cites "judge A"; N-2 modal cache resets; N-3 history has no failure row) |
| B | all resolved (F-16 accepted) | 0 | 1 (P-15 `:921` → `:926`) | 2 (restamp verified-at; controller test for `?reportYear` → `savedRowIsVersion`) |

Ledger re-run by both judges at `32ea89236`: 19/19 confirmed, count line matches.

**Info items applied after approval and not re-judged.** These are non-severe doc-accuracy edits:
- P-15 citation corrected to `:926`.
- Verified-at restamped to `32ea89236`.
- P-6 and P-18 re-cited with reproducible sources (N-1).
- The sidebar Approve uses a shared post-approval helper with the cache resets (N-2).
- The refresh also reads `GET prms-sync` status, so failures stop the poll (N-3).
- The controller `?reportYear` test is carried into tasks.

## Terminal receipt

Round 1 of 2 · confirmed severe after fixes: 0 · suspect: 0 · contradictions: 0 · INFO: 6

JUDGMENT: APPROVED ✅
