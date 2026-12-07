# Judgment Day — pi-digest-aggregation design

- **Target:** `design.md` (draft 2026-11-25) against `requirements.md` and `proposal.md`, at commit `88587601e` plus uncommitted spec docs
- **Mode:** judgment_day · two blind read-only judges (`akili-reviewer` on `sonnet`; author on `opus`)
- **Round:** 1 of max 2
- **State:** approved (round 2)

## Verdicts

| Judge | Verdict | Severe | Warnings | Suggestions |
|---|---|---|---|---|
| A | FAIL | 3 (A-1, A-2, A-3) | 11 | 4 |
| B | FAIL | 1 (B-1) | 9 | 2 |

## Merged ledger

### Confirmed by both judges (severe on at least one side)

| ID | Finding | A | B | Status |
|---|---|---|---|---|
| J-1 | `SP_versioning` copies every active `submission_history` row onto each new version row with the same `created_at`, so one approval exists on the live row **and** on every version. Q3 must read only rows of the live result (`sh.result_id = live.result_id`, `sh.is_active = 1`), and counts must be distinct per result | P-12 settlement + A-14 (warning) | B-1 (**severe**) | confirmed |
| J-2 | Event date: `submission_history.custom_date` is user-editable ("change status date"), and Results Center shows `COALESCE(custom_date, created_at)`. The design is silent | A-3 (**severe**) | B-2 (warning) | confirmed |
| J-3 | Depended-on premises with no ledger row: requirements A-1 (PI chain is the same for every project type), TIP results' primary contract in `result_contracts`, TIP `results.created_at` origin, OICR approval = `to_status_id 10`, `platform_code` NULL = STAR | A-2 (**severe**) | B-6, B-7, B-9 (warnings) | confirmed |

### Suspect (one judge): architect check

| ID | Finding | Judge | Architect re-read |
|---|---|---|---|
| J-4 | A project with no delegate is not in the activity set, so it is dropped from `pending` and the PI can be flagged `no_activity = true` | A-1 (**severe**) | **Confirmed by re-reading design §5 assembler rule 1.** `projects_without_delegate` comes from Q1 and is not listed as an activity signal. It contradicts R-PDG-006/007 |

### Warnings agreed by both

| ID | Finding | A | B |
|---|---|---|---|
| W-1 | UTC `[start,end)` needs a mechanism: `UNIX_TIMESTAMP(col)` with epoch params, as the monitor does. The pool has no timezone setting | A-6 | B-2 |
| W-2 | Pending is "state at `end`" (requirements) vs "state now" (design). They differ for a past `end` on the preview endpoint | A-5 | B-5 |
| W-3 | Q7(b) must copy the monitor's exact PRMS history sub-select (`CORRELATED`, `duplicate_of_id IS NULL`, latest verdict) and the `is_synced` EXISTS across versions | A-8 | B-3 |
| W-4 | `results_submitted_reporting_year` set: REVISED / REJECTED / REQUESTED are counted. Deleted is redundant | A-12 | B-8 |
| W-5 | Staff duplicates: resolve the staff row deterministically inside Q1. Email join case/trim | A-7 | B-10 |
| W-6 | Reuse `prmsExternalReferenceSql` (prms-external-reference.ts:86-92). P-13 settled true | A-15 | P-13 |
| W-7 | `ReportingYearResolver` is global; drop "provide locally" | A-16 | B-11 |
| W-8 | Q5: filter `l.is_active = 1`; several ACCEPTED rows per result → distinct counts | A-14 | B-4 |

### Warnings / suggestions from one judge (info)

A-4 NULL `platform_code` in live-row joins · A-9 TIP completion time · A-10 `submitted_in_tip` (proposal) vs `completed_in_tip` (design) · A-11 restrict Q7(b) to STAR/TIP · A-13 two primary contracts fan-out · A-17 P-4 writer list wrong (config-workflow lines are declarations; SP copy path missing) · A-18 `pi_delegate_history.project_id` collation · B-12 bulk Agresso re-insert floods `new_projects`.

### UNVERIFIED premise settlements

| Premise | A | B | Result |
|---|---|---|---|
| P-11 one staff row per carnet | not settled; source anticipates duplicates | not re-run | stays open → W-5 |
| P-12 history `result_id` → live | settled: copy mechanism | settled: copy mechanism + snapshot selector path | **settled, refined** (J-1) |
| P-13 `prmsRef` | settled true | settled true | **verified** |

## Corrections — round 1

**Owner decision (2026-11-25):** "usa las opciones recomendadas". Fix J-1…J-4 and W-1…W-8. J-2 = `COALESCE(custom_date, created_at)`. W-2 = pending at generation time (requirement R-PDG-006 amended). W-4 = exclude Editing, Draft, Revised, Rejected, Requested.

| ID | Applied in |
|---|---|
| J-1 | design §5 C-2, C-4, Q3; DD-3; P-4, P-12 |
| J-2 | requirements glossary "Event date"; design §5 C-5; DD-10; P-20 |
| J-3 | design §14 P-15…P-19 added (P-18 = requirements A-1) |
| J-4 | requirements R-PDG-006 AND IT MUST; design assembler rule 1; DD-11 |
| W-1 | design §5 C-1; DD-5; §2.2 reuse row |
| W-2 | requirements R-PDG-006 amended; design Q7, DD-5 |
| W-3 | design Q7(b); §2.2 reuse row; P-7 |
| W-4 | requirements R-PDG-005, OQ-10 closed; design Q6, DD-7 |
| W-5 | design Q1; assembler last rule; P-11 reworded |
| W-6 | design §2.2, Q5, DD-6; P-13 |
| W-7 | design §2.1 module row; P-9 |
| W-8 | design Q5, C-4; P-8 |
| Info also applied | A-4 (C-2, P-6), A-10 (proposal event name → `completed_in_tip`), A-11 (C-6), A-13 (C-3), A-17 (P-4), A-18 (§10 fixture), B-12 (P-19) |
| Test plan / budget | design §10 integration fixtures, one per defect; §15 budget revised to ≈1,500 LOC, ≈8 rounds |

Correction-closure sweep: grep for `state now`, `1,300`, `locally if`, `Deleted)`, `cached`, `submitted_in_tip` across the spec folder → no stale hits outside this ledger.


## Scoped re-judgment — round 2

| Judge | Ledger items | Fix-caused | Verdict |
|---|---|---|---|
| A | 12/12 RESOLVED | none severe; N-1 (§5 preamble vs Q7), N-2 (citation paths, `report_year` → `report_year_id`) suggestions | PASS |
| B | 12/12 RESOLVED | N-1 warning (collation of the sync-log join), N-2 suggestion (§5 preamble), N-3 suggestion (NULL `is_snapshot`) | PASS |

Info items applied after the verdict (no re-judgment needed, no severity): §5 preamble now says "except Q7"; C-2 notes NULL `is_snapshot` is excluded; §10 integration fixture adds the sync-log join under real collation; requirements R-PDG-005 says `report_year_id`.

Premise settlements carried to tasks: P-11, P-15, P-16, P-17, P-18, P-19 (T-01).

JUDGMENT: APPROVED ✅
