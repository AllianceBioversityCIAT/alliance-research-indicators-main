# Judgment Day — institutional-indicators design

- **Target:** `design.md` + `requirements.md` at commit `07ce1831d` (contract: `proposal.md`, `source/`, `../family.md` §4)
- **Mode:** blind dual review, read-only judges. Judge A: Sonnet · Judge B: Fable (author: Opus — author ≠ auditor)
- **Round:** 2 — closed. Round 1 fixed (`bfc93b654`); round 2 fixed (`ab017a102`); final scoped re-judgment: **no SEVERE finding from either judge**

## Merged ledger (round 1)

**Confirmed** = reported by both judges, or reported by one and settled by the architect's single re-run at the source (a premise contradiction).

| ID | Sources | Severity | Finding | Settled by | Fix |
| --- | --- | --- | --- | --- | --- |
| JD-1 | JB-1 (+ JA-2) | **SEVERE — confirmed (re-run)** | The four KPI lists **already exist** in Control Lists, seeded by migration with fixed ids: category 1 *Key Performance Indicators (KPIs)*; lists 1 `kpi.unit_of_measure` (UOM), 2 `kpi.direction` (DIR), 3 **`kpi.measurement_frequency`** (FRQ), 4 `kpi.level` (prefix **KLV**), 5 `kpi.type` (KTY: Institutional, Customized); values 1–17 carry the same 17 labels, 18–19 are `kpi.type`. Proposal fact 3.7 ("No KPI list exists yet") and P-1's grep missed it. Creating the lists would fail on `uq_control_lists_key` | `sed -n 40,46p` and `grep -n "'UOM-\|'DIR-\|'FRQ-\|'KLV-"` on `src/db/seeds/control-lists.seed.ts` → ids and codes as stated (architect, 2026-12-01) | Seed only attributes + value attributes onto lists 1–4 / values 1–17 (fixed ids, resolved by `list_key` + seeded id); keep the existing keys (immutable, R-CLG-003) |
| JD-2 | JB-3 | **SEVERE — confirmed (re-run)** | Soft-deleted KPI years keep `RESTRICT` FKs to rows other modules delete **physically** (framework elements, control-list values, org units). Providers count active rows only → the framework shows *deletable*, then MySQL `1451` returns an unactionable `409` | `strategy-framework.service.ts:334` `DELETE FROM framework_elements` (architect re-run) | Owner decision Q-JD-1 |
| JD-3 | JA-4 + JB-4 | **SEVERE — confirmed** | The year selector label *"<Y> · <n> KPIs"* needs per-year counts; no route returns them (requirements §8 named a context route the design dropped) | both judges | Add `years: {year, count}[]` to a context route |
| JD-4 | JA-8 + JB-2 | **SEVERE — confirmed** | Carry forward skips KPIs with a soft-deleted Y+1 row (D-KPI-4) — contradicts R-KPI-016 "copies every non-deleted KPI year of Y"; a deleted mistaken carry forward cannot be redone | both judges | Resolved by Q-JD-1 |
| JD-5 | JA-3 + JB-6 | **SEVERE — confirmed** | SMT cap race: K5 locks only its own row; two concurrent updates can create a third SMT KPI | both judges | Lock the `portfolios` row in every write that can change SMT or the indicator |
| JD-6 | JA-1 + JB-5 | **SEVERE — confirmed (count)** | "10 system attributes" — the table has **9**; "17×n" = **48** value-attribute rows; requirements header says five KPI tables, design has six | both judges | Correct counts |
| JD-7 | JA-9 + JB-11 | WARNING — confirmed | `decimals` unbounded vs `decimal(18,4)`; Ratio's `decimals` unspecified | both | `decimals` 0–4 on the system attribute; Ratio 2 |
| JD-8 | JA-5 + JB-13 | WARNING — confirmed | Metadata service named two ways; export from `ControlListsModule` not listed; R-KPI-003 asks for the by-key shape | both | One name, exported, by-key-shaped method |
| JD-9 | JA-13 + JB-12 | WARNING — confirmed | Literal routes must precede `/:kpiYearId`; K2 lacks seam counts for the disabled Delete | both | Ordering note + K2 `reports`, `sharedContributions` |
| JD-10 | JA-11 + JB-13 | WARNING — confirmed | Framework roll-up method unnamed (`resolve` caps at 200 ids) | both | Own ancestor query on `framework_elements.parent_id` |
| JD-11 | JA-7 | WARNING — suspect | "Replace the set" semantics vs unique keys | one judge | Physical delete + re-insert in the transaction, diff first |
| JD-12 | JA-6 | WARNING — suspect | R-KPI-014 "one entry per field" vs one row with a `changes` map | one judge | Amend requirement wording |
| JD-13 | JB-7 | WARNING — suspect | Seed transaction needs a dedicated query runner (child 3 pattern) | one judge | Carry into seed design |
| JD-14 | JB-8 | WARNING — suspect | Staff picker also hard-codes `staffPickerHint`; `ods-field-focus.spec.ts:17` reads its SCSS by path | one judge | Derive hint id; add consumer |
| JD-15 | JB-9 | WARNING — suspect | Reject vs coerce for SMT/mode not stated | one judge | Reject a request that sets the invalid value; coerce only a stored value invalidated by another field |
| JD-16 | JB-10 | WARNING — suspect | Seed fails on renamed/deleted codes on Dev → blocks every deploy | one judge | Read-only Dev pre-check before merge |
| JD-17 | JA-12 | WARNING — suspect | Child-3 routes the editor depends on have no ledger rows | one judge | Add rows |
| JD-18 | JA-10 | info | K11 exposes staff emails — child 3's open read already returns responsibles with email (archived R-STF-012) | architect | Cite in §8 |
| JD-19 | JA-14…17, JB-12 | SUGGESTION | Reuse the provider idempotence guard; portfolio equality check; seed warnings (`?`, `:word`, seeds outside `migrations/`); lock wording | — | Apply |

**Premise Ledger results:** P-1 confirmed as run but too narrow (JD-1); P-2…P-22, P-26 confirmed by both; P-25 confirmed at source by Judge B (`framework-view.util.ts:149-152,217`); P-23, P-24 not re-run (outside the repo).

**Counts:** confirmed severe 6 · confirmed warnings 4 · suspect 7 · info 1 · suggestions 5.

## Decision needed before round-one correction

- **Q-JD-1 (JD-2, JD-4):** delete a KPI year **physically**, keeping a full snapshot in the change log (Id never reused; history readable in *History*), instead of a soft delete. Removes the dangling FKs and the deleted-row collision. Amends R-KPI-013 and proposal §5.1 ("soft-deletes only this row").
- **Q-JD-2 (JD-1):** use the existing keys `kpi.measurement_frequency` and prefix `KLV`, category *Key Performance Indicators (KPIs)*; leave `kpi.type` untouched (no rule in this spec).

## Scoped re-judgment 1 (delta `07ce1831d..bfc93b654`)

Judge A: 19/19 resolved. Judge B: 17 resolved, JD-4 and JD-16 partial. Fix-caused findings:

| ID | Sources | Severity | Finding | Round-2 fix |
| --- | --- | --- | --- | --- |
| JD-20 | JA2-1 + JB2-1 | **SEVERE — confirmed** | History of a physically deleted year unreachable (K8 keyed by `kpiYearId`, link only in the editor) | K8 keyed by portfolio + year + optional KPI; year History button on the page; R-KPI-013 scenario and R-KPI-014 amended |
| JD-21 | JB2-2 | WARNING | "A later carry forward copies the KPI again" contradicts the `409` when Y+1 has KPIs | AC reworded: only into an empty year; accepted limit |
| JD-22 | JB2-3 | WARNING | Pre-check omits lists 1–4 / values 1–17; extra admin values get no metadata | Pre-check extended; extra values filled by an Admin, not offered until then |
| JD-23 | JB2-4 | WARNING | "Sets" undefined; client reset on level change missing | "Set" = create or value different from stored; client mirror resets SMT/mode |
| JD-24 | JB2-5 | WARNING | No-op update behaviour missing in design | No write, no log row, same version |
| JD-25 | JA2-2 + JB2-7 | SUGGESTION | §15 stale P-25 | Fixed |
| JD-26 | JA2-3, JA2-4, JB2-8 | SUGGESTION | Proposal Q-4 stale; wrong cross-reference; leftovers; system min/max not locked | Fixed; system min/max locked |
| JD-27 | JB2-6, JB2-9 | SUGGESTION | Seed citation lines; org-unit physical delete conditional | Fixed; P-28 and C-13 qualified |
| JD-28 | JA2-5 | info | Stale K0 count under concurrency | Not needed |

## Final scoped re-judgment (delta `bfc93b654..ab017a102`)

Judge A: JD-20…JD-27 resolved. Judge B: resolved except JD-22 partial (JB3-1). No SEVERE finding. Remaining WARNING/SUGGESTION rows are `info` and were applied as cleanups after approval:

| ID | Sources | Note | Applied |
| --- | --- | --- | --- |
| JD-29 | JA3-1 + JB3-1 | Rule for values lacking required metadata | R-KPI-008: `value_type`, `allows_smt` required; not offered; `400` |
| JD-30 | JB3-2 | Year History missing from header inventories | R-KPI-018, design §6.2 |
| JD-31 | JB3-3 | No AC/test for year History and no-op version | R-KPI-014 AC.1–2; design §10 |
| JD-32 | JA3-2 + JB3-4 | Change-log index for K8; deadline rows | `idx_ikpicl_portfolio_year_kpi`; deadline rows labelled |
| JD-33 | JB3-5, JB3-6 | Unqualified leftovers; system min/max lock not mirrored | Qualified; CL3 and §6.6 updated |

JUDGMENT: APPROVED ✅
