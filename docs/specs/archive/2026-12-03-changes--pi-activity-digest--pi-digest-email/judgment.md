# Judgment Day — pi-digest-email design

- **Target:** `requirements.md` + `design.md` (intent: `proposal.md`), working tree on `c26481d61`, 2026-11-30
- **Mode:** `/akili-specify` Step 2.5, Review Design
- **Judges:** A and B, blind, read-only (`akili-reviewer`, model `sonnet` ≠ author `opus`). Both delivered.
- **Round:** 1 (frozen ledger below)

## Severe: confirmed by both judges

| ID | Judges | Finding | Evidence (verified by the architect) |
|---|---|---|---|
| S-1 | JA-1, JB-1 | The OICR copy rests on a false premise with no row. `indicators.name` for OICR is `Outcome Impact Case Report (OICR)`, so "OICR Approved \| View OICR" would render with the long name, and so would every OICR line | `db/migrations/1759265784578-updateIndicatorsOicr.ts:7` (re-read 2026-11-30); `pi-digest.repository.ts:322` projects `i.name` |
| S-2 | JB-2, JA P-4 row / JA-22 | P-4's citation does not reproduce: `:408` is not a `resultCodeSql` use, and `:505` is missing. The claim itself holds | `pi-digest.repository.ts:86-87, 320, 367, 419, 505` |

## Warnings: reported by both judges (info; not auto-fixed)

| ID | Judges | Finding |
|---|---|---|
| W-1 | JA-3, JB-3 | Design §5.3 contradicts itself on caching (field cache vs re-read per call). A singleton field races, and a process cache breaks K-016 |
| W-2 | JA-2, JB-4 | R-PDE-004 "one item in each list → four lines": there are 3 lists. STAR vs TIP order inside the bilateral group is not stated |
| W-3 | JA-5, JB-6 | The mockup puts the OICR line after the delegate changes; the spec puts it in the result block. Unrecorded deviation |
| W-4 | JA-6, JB-7, JB-15 | Copy not pinned. The no-results title is added beyond the draft. The anchor text ("Open STAR") is undefined. The intro and closing paragraphs are not quoted. The closing paragraph mentions "announcements", which are out of scope |
| W-5 | JA-10, JB-8 | DC-1 cannot fail: non-strict Handlebars renders a missing field as empty |
| W-6 | JA-11, JA-12, JB-10 | The migration is never executed (K-006). The e2e `format=html` needs the scratch row and `ARI_CLIENT_HOST`. Neither is stated |
| W-7 | JA-13, JB-9 | `ARI_CLIENT_HOST` is read raw: unset gives `undefined/…`, a trailing slash gives `//`. The proposal says `COMPLETE_CLIENT_HOST`, the design says `ARI_CLIENT_HOST` |
| W-8 | JA-14, JB-11 | The named errors have no HTTP mapping, so the preview would return a raw-Error 500 (`src/CLAUDE.md` §6) |
| W-9 | JA-15, JB-17 | Blank fields (`indicator`, titles, delegate name, `at`) have no rendering or sort rule |
| W-10 | JA-16, JB-5 | OICR link and label rule is ambiguous (event vs indicator; mixed group; "Approved and Approved") |
| W-11 | JA-8, JB-16 | Period edge cases: single day, mid-day default end (8 dates), separator spacing, bad date |
| W-12 | JA-11, JB-13 | `sec_template.name` is not unique. The insert is not idempotent, and `findOne` is arbitrary with duplicates |
| W-13 | JA-20, JB-12 | `sec_template.template` is `text` (64 KB) on `utf8mb3`. No size or charset guard |
| W-14 | JA-21, JB-14 | Stale: the family row 2 text, and proposal §11 "reuses `TemplateService`" |
| W-15 | JA-18, JB-18 | Code-point sort puts `STAR-10` before `STAR-9` |

## Suspect: one judge only (recorded, not auto-fixed)

| ID | Judge | Finding |
|---|---|---|
| U-1 | JA-9 | No gate for the "must NOT shift by server timezone" clause; it needs a non-UTC `TZ` run |
| U-2 | JA-4 | "Unknown event throws" is not in the requirements, and it aborts `renderMany` for the whole batch (child 3 needs per-PI isolation) |
| U-3 | JA-7 | "Hidden when empty" comes from AC-1827 §1 and the owner, not from the draft's "[If any]" |
| U-4 | JA-17 | Three merged labels: use a comma |
| U-5 | JA-19 | "Named mutation" is undefined: it should be hand-applied, with the red recorded |
| U-6 | JB-13b | Nothing in the repo edits `sec_template` (empty controller). "The reporting team edits without a developer" needs direct DB access, and the mirror drifts |
| U-7 | JB-19 | The ledger line "0 High" should say "among UNVERIFIED rows" |

## Premise Ledger outcome

P-1, P-2, P-3, P-5, P-6, P-8, P-9: confirmed by both. **P-7 and P-10: confirmed by both** (UNVERIFIED rows closed: `auditable.entity.ts:34-41` has `default: true`; no exhaustive `TemplateEnum` consumer). **P-4:** citation refuted (S-2). Missing rows found: OICR name (S-1, refuted), `ARI_CLIENT_HOST` shape (W-7), e2e seed/env (W-6). `AppConfig` and `Template` reachability were confirmed (`global-utils.module.ts:11-25` `@Global`; `orm.config.ts:22` glob).

## Counts

Severe confirmed 2 · warnings (both judges) 15 · suspect 7 · contradictions 0.

## Round 1 correction

The owner chose to fix S-1, S-2 and W-1…W-15, with the OICR label taken from the trailing parenthesised abbreviation (2026-11-30). Fix actor: the architect (spec documents only).

## Re-judgment 1 (scoped: frozen ledger + fix delta)

| Judge | Verdict on the ledger | New from the fix delta |
|---|---|---|
| A | 15 FIXED, W-7 and W-9 PARTIAL | NF-1 sort sign (warning), NF-2 `proposal.md:67` (warning), NF-3…NF-6 (suggestions) |
| B | 15 FIXED, W-7 and W-9 PARTIAL | N-1 envelope `description` vs `errors` (warning), N-2 sort sign (warning), N-3 OICR events dropped (warning), N-4…N-10 (suggestions) |

No severe findings. Both judges report: the sort sign (NF-1/N-2), `proposal.md:67` (NF-2/W-7), OICR labels dropped (NF-4/N-3), optional keys under strict mode (NF-3/N-8), and the unknown-event rule missing from the requirements (NF-6/N-5). Single-judge findings: N-1, which the architect verified at `global.exception.ts:30-35` (`description = exception.name`; the message goes to `errors`), plus NF-5, N-4, N-6, N-7, N-9 and N-10.

## Round 2 correction (final allowed round)

Applied all of the above. The sort uses an explicit "invalid dates last" comparator. The proposal host line is fixed. OICR lines keep every label (D-PDE-15). Every view key is always present. The unknown-event rule and the 500 status are added to the requirements. The envelope wording now uses `errors`. The timezone clause is restored, with DC-12. The host is validated once per batch. The closing-sentence edit is quoted exactly. Code sorts are numeric-aware everywhere. P-16 (TIP route) is added, giving 16 · 14 · 2. P-11 citation completed.

## Re-judgment 2 (final)

| Judge | Ledger and round-2 items | New |
|---|---|---|
| A | All FIXED | NN-1 stale design header (warning, bookkeeping); NN-2, NN-3 (suggestions) |
| B | All FIXED (14 items) | NR-1 OICR link outcome (warning, **pre-existing**, outside the delta); NR-2…NR-5 (suggestions; NR-5 = stale headers, same as NN-1) |

0 severe. The stale headers (NN-1/NR-5) are corrected as bookkeeping, with no design content changed. The fix rounds are exhausted, so the remaining items are **info** and carried to `tasks.md`:

| Info | Source | Carried to |
|---|---|---|
| I-1 | NR-1: "View OICR" lands on the OICR edit-request modal for a non-admin, not on the result page (`client/…/result-exists.resolver.ts:70-83`, `current-result.service.ts:53-56`); the existing OICR email shares this behaviour | HITL task: click one OICR link as a non-admin; owner decides whether to accept it |
| I-2 | NR-2: the resolver parses `TIP-<n>` (`result-exists.resolver.ts:28-39`); whether `canOpen` holds for TIP is still unread | HITL task (P-16) |
| I-3 | NR-3: how DC-12 sets `TZ` (CLI prefix before Jest starts) | View-builder task verification |
| I-4 | NR-4: one `resolveClientHost(raw)` helper, called once per `render` or per batch; the builder takes the normalized host | View-builder and renderer tasks |
| I-5 | NN-2: the unset-host 503 and the render 500 are gated by controller unit specs | Controller task |
| I-6 | NN-3: short indicator = first **non-blank** indicator in the group | View-builder task |

Budget re-check (NR-5): round 2 adds DC-12 (two `TZ` runs), the batch-host rule and P-16, roughly +100 LOC of tests. That is inside the ≈1,900 estimate's margin, so the tripwire stays at 5 tasks · ≈1,900 LOC · ≈10 rounds.

## Terminal

JUDGMENT: APPROVED ✅ (2026-11-30, two fix rounds, 0 open severe)
