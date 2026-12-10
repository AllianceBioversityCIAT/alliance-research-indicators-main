# Judgment Day — `kpi-reporting/design.md`

| Item | Value |
| --- | --- |
| Target | `docs/specs/institutional-performance/kpi-reporting/design.md` (Phase 2 draft), against `requirements.md` and `proposal.md` |
| Moment | `/akili-specify` Step 2.5, before the Phase 2 gate |
| Requested | Owner, 2026-12-07 ("aplica las revisiones del diseño") |
| Judges | A and B, blind, read-only, in parallel; model `sonnet` (the design's author is `opus`: author ≠ auditor) |
| Skills given to both | none beyond the brief; same scope, same criteria |
| Round 1 fixes | Authorized by the owner's request above |

## Frozen ledger (round 1)

**Severe, confirmed by both judges**

| ID | Judges | Finding | Fix (round 1) |
| --- | --- | --- | --- |
| JD-C1 | A-2, B-2 | A write on a Draft KPI-year returned `404`; R-RPT-003 requires `409` for writes | §5.1 gate: not found → 404; Draft → 409 on writes. R2 keeps 404 for reads |
| JD-C2 | A-4, B-3 | R7 uploaded evidence before a report row existed, but `report_id` is a required FK; no unattached state, orphans, no cap | R7 attaches at once and creates the Draft report when none exists; takes `rowVersion`; same gates as R3. R3 uses `keepEvidenceIds` as a replace set. A failed transaction after upload deletes the new drive item |

**Severe, one judge — settled by the architect with one re-run** (both confirmed at the source, so fixed)

| ID | Judge | Finding | Re-run | Fix |
| --- | --- | --- | --- | --- |
| JD-S3 | A-1 | User FKs declared `int`; `sec_users.sec_user_id` is `bigint` | `sec-user.entity.ts:16-18` → `type: 'bigint'` (confirmed) | All user columns `bigint`; ledger P-22 |
| JD-S4 | A-3 | The Submitted lock named R3 only: R4 (submit with changes) bypassed it; R5 on a non-Submitted report undefined | Logic, from §5.1 gates and R-RPT-008 AC.1 (confirmed) | Gate covers R3, R4 and R7; R5 on a non-Submitted report → 409 |
| JD-S5 | B-1 | Publish/unpublish write change-log actions the closed MySQL enum does not have | `1795100000001-createInstitutionalKpis.ts:148`, `institutional-kpis.types.ts:1-8` (confirmed) | New migration `1795200000001 extendKpiChangeLogActions`; later migrations renumbered; ledger P-23 |

**Corroborated warnings (both judges)** — recorded as info; not auto-fixed by protocol

| ID | Judges | Finding | Status |
| --- | --- | --- | --- |
| JD-W1 | A-14, B-17 | Ledger count said 3 `UNVERIFIED`; only P-18 and P-19 are; rows out of order | Corrected with the JD-S3/S5 ledger edit |
| JD-W2 | A-10, B-16 | The unique-key note says the loser of two first saves hits the key; step 0 serialises them, so the version check fires | Open |
| JD-W3 | A-15, B-18 | Depended-on premises with no ledger row (child 4 lock order, `request.user` shape and request scope, portfolio selection, deadline source, controller lock-error filter, `StreamableFile` pass-through) | Open |
| JD-W4 | A-8, B-13, B-14 | R7/R8/R9 gates and download: Draft KPI-year on R8/R9, machine tokens on R8, `StreamableFile` + blob download through `ApiService`, folder-name sanitising | R7 gates fixed by JD-C2; the rest open |
| JD-W5 | A-5, B-12 | §3.3 looks values up by code; child 4 deliberately uses fixed value ids; the seeded names in §3.3 do not match the seed | Open |

**Single-judge warnings and suggestions** — info: A-6, A-7, A-9, A-11, A-12, A-13, A-16, A-17, A-18; B-4 (`findActiveChildren` semantics), B-5, B-6, B-7, B-8, B-9, B-10, B-11, B-15, B-19 to B-23. Each is open for the owner:

| ID | Finding (short) |
| --- | --- |
| A-6 | `is_range` (Maintain within range) is ignored by the calculator; say so |
| A-7 | Value rules run before the entry sum is computed; validate the sum too |
| A-9 | History `created_at datetime(3)` collides with `AuditableEntity.created_at` |
| A-11 | R0 portfolio: no error or tie-break when no or several portfolios contain the year |
| A-12 | Magic bytes cannot tell docx/xlsx/pptx from any zip, and csv has none; no virus scan stated |
| A-13 | §14 cites child 4 "actuals" that are a re-estimate |
| A-16 | §12 re-run note should mention that child 4's *joint off* block first fires at I2 |
| A-17 | New status tokens: say why `--ac-state-*` is not reused |
| A-18 | STAR link is `result/:id`; cite its resolver |
| B-4 | `findActiveChildren` is not "children active in a year"; *Shared with* and the warning need a year-covering walk |
| B-5 | History lacks the carnet that R-RPT-009 asks for |
| B-6 | §4 gives `warnings[]` to R3 only; R4 must return it too |
| B-7 | No rule refuses entries on a non-joint KPI; entry values and unit ids not validated |
| B-8 | Value null with a target: % must be null, and the KPI excluded from "reaching target" |
| B-9 | Q-20 is only in the design; add it to R-RPT-010 and the §0 table |
| B-10 | No client design for the KPI setup changes (status column/filter, Publish/Back to draft, STAR source) |
| B-11 | Values added after the seed get no `aggregation`/`lower_is_better`; backfill and default SUM/false |
| B-15 | The new controller needs the child 4 lock-error filter (1213/1205 → retryable 409) |
| B-19 | Idempotence guard on `getConsumerNames()` is redundant |
| B-20 | `DashboardKpi[]` shape and R6 portfolio source undefined |
| B-21 | Evidence replace-set semantics (resolved in round 1 by `keepEvidenceIds`) |
| B-22 | Service-level role check must test SYSTEM_ADMIN explicitly; unit test only |
| B-23 | Migration count per increment (resolved in round 1) |

**Outside the target (stale text):** `proposal.md` L91 and L128 still describe Q-11 and Q-8 as open; proposal fact 3.10 (multipart upload in `ai-roar-mining.app.ts`) is contradicted by a grep (B); `family.md` does not record that child 6 reads only Published KPI-years, which design §12 claims (B).

## Round 1 → scoped re-judgment

Fix delta: the diff of round 1 (JD-C1, JD-C2, JD-S3, JD-S4, JD-S5, JD-W1). Re-judgment sees only this ledger and the delta.

## Round 1 — scoped re-judgment result

| ID | Judge A | Judge B |
| --- | --- | --- |
| JD-C1 | RESOLVED | RESOLVED |
| JD-C2 | RESOLVED | RESOLVED |
| JD-S3 | RESOLVED (P-22 re-read) | RESOLVED (P-22 re-read) |
| JD-S4 | RESOLVED | RESOLVED |
| JD-S5 | RESOLVED (P-23 re-read) | RESOLVED (P-23 re-read) |
| JD-W1 | RESOLVED | RESOLVED |

**Fix-caused warnings** (no severe; info, open for the owner):

| ID | Judges | Finding |
| --- | --- | --- |
| JD-N1 | A, B | R7 order of gates, upload and lock is not stated. Uploading inside the KPI-year `FOR UPDATE` lock can block that KPI's writes (and child 4 K5/K12/K13) for up to 30 s; uploading before the gates lets a refused caller push a file. Best-effort delete and a crash between upload and commit can leave an orphan file, so "nothing needs a sweep" is overstated. Suggested: gates read-only → upload → lock, re-check, attach, commit; plus a reconciliation by `folder_path` |
| JD-N2 | A, B | History action for R7 on an existing Draft (or `ADMIN_EDIT` on Submitted) and the `changes` shape for one added file are not defined; whether an upload counts as a change is not stated |
| JD-N3 | B | The client must adopt `report.rowVersion` returned by R7 before the next R3/R4, or multi-file uploads and the open form hit 409 |
| JD-N4 | B | R4 inherits `keepEvidenceIds`, so a submit can delete drive items; the evidence check on submit must run on the post-detach set |
| JD-N5 | A | The new migration and `KpiChangeAction`/label change are not placed in a task; §14 still says 26 tasks |

## Terminal state

No severe finding remains after round 1 (both judges). Warnings, suggestions and the fix-caused warnings above stay open as information for the owner at the Phase 2 gate.

JUDGMENT: APPROVED ✅

## Note after the terminal state (2026-12-07, not re-judged)

The design's migrations were renumbered from `17952000000NN` to `17965000000NN`, after the newest migration on `origin/dev` (`1796400219042`). JD-S5's `1795200000001 extendKpiChangeLogActions` is now `1796500000001`. Ledger row P-8 was rewritten to cover every remote branch. Content and order of the migrations are unchanged.

The outside-the-target stale text listed in the frozen ledger was fixed the same day, outside this review: `proposal.md` §5.1 (Q-11) and §5.4 (Q-8) now cite the answers; fact 3.10 is corrected (no HTTP upload endpoint exists in STAR; the AI ROAR broker only types a `Multer.File` argument); `family.md` child 6 now reads only Published KPI-years.

## Note after the terminal state (2026-12-10, not re-judged)

At the Phase 2 gate the design was adjusted without re-judgment (*Adjust and continue*): the migrations were renumbered again, from `17965000000NN` to `17970000000NN`, after `1796915981034` landed on `dev`, `staging` and `main`; JD-S5's migration is now `1797000000001`. Every open warning above (JD-W2…W5, JD-N1…N5, A-6…A-18, B-4…B-23) now has a decision or an owning task in design §17. P-24 (Playwright sign-in) was added as a new `UNVERIFIED` premise.
