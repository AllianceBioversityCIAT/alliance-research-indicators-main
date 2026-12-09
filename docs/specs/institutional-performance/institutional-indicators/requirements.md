# Requirements — Institutional Performance / Institutional Indicators (KPI setup)

- **Module:** institutional-performance — server + client
- **Spec id:** 2026-12-institutional-indicators
- **Status:** **approved 2026-12-01** (Phase 1 gate, owner); OQ-1 decided · **rev 3 (2026-12-01)**: Judgment Day round 2 — year History, recovery limit, reject-vs-coerce defined, no-op updates · **rev 2 (2026-12-01)** — Judgment Day round 1 fixes: KPI lists already exist (R-KPI-004), physical delete with snapshot (R-KPI-013, Q-JD-1), audit wording (R-KPI-014), reject-vs-coerce (R-KPI-009, 010)
- **Depth:** **Full** — new module (six tables), an extension of the archived Control Lists module (two tables, a changed consumer read), a one-time seed from a workbook, cross-module seams (Strategy Framework, Control Lists, Organizational Structure, child 5)
- **Type:** Change · **Deliverable:** software · **Approval Mode:** `gated`
- **Owner:** Hector F. Tobón (requester) · Manuel Almánzar (IBD, source spec author; decisions Q-1…Q-15)
- **Parent spec:** [`../family.md`](../family.md) — child 4 of 5. Shared rules F-2, F-4, F-5, F-7, F-9 apply and are cited, not restated. **F-1, F-3, F-6 and F-8 carry child-4 exceptions** (family amendment 2026-12-01)
- **Depends on:** `institutional-performance/strategy-framework` (child 3) — `done`, archived at [`../../archive/2026-11-30-institutional-performance--strategy-framework/`](../../archive/2026-11-30-institutional-performance--strategy-framework/)
- **Extends:** archived `institutional-performance/control-lists` (R-CTL-004, R-CTL-005) and `changes/control-lists-global-scope` (R-CLG-004)
- **Linked PRD section:** [`docs/prd.md`](../../../prd.md) — admin tools
- **Linked tickets:** none known (proposal R-7); [PARI-258](https://cgiarmel.atlassian.net/browse/PARI-258) covers children 1–3
- **Proposal:** [`proposal.md`](proposal.md) — rev 4 (2026-12-01). Source spec: [`source/KPI-Setup-Specification.md`](source/KPI-Setup-Specification.md) v0.2, amended by the proposal; source rule IDs (R-ID-1, R-TGT-2, …) are cited as `src R-…`
- **Visual reference:** [`mockup/kpi-setup-list.png`](mockup/kpi-setup-list.png), [`mockup/kpi-setup-editor.png`](mockup/kpi-setup-editor.png) (Claude Design v89, *ODS Admin › KPI setup*). Known drift, decided: no *Import from Excel*, no *Indicators ready for review* card, no *Open · reporting* badge or open-year banner, *Prepare 2027 KPIs* → *Carry forward to 2027*, a portfolio selector added, the menu has three items (proposal §8)
- **Last updated:** 2026-12-09 — validation corrections: R-KPI-018 loading state, R-KPI-022 AC.1 seed exceptions, C-11 resolved. Previous: 2026-12-01

## 1. Executive summary

A new page, **ODS Admin › KPI setup**, lets ODS Admins and System Admins maintain the institutional KPIs of a portfolio **per year**.

| Concept | Meaning |
| --- | --- |
| KPI | A permanent identity `KPI-###`, fixed and never reused (F-6 exception) |
| KPI year | The KPI's definition, target, people and units **for one year**. Editing or deleting a year never touches another year |
| Carry forward | Copies a year's KPIs into the next year, with blank targets and the old target as reference. Blocked until that next year has Institutional Objectives |
| Targets | One target for the Alliance, or one per contributing unit summed into the Alliance target |
| Vocabularies | Unit of measure, direction, frequency and level are **Control Lists**. Rules read each value's **metadata**, never its label or code |

The Control Lists module gains **per-value metadata**: a list declares typed attributes, every value carries them, the admin form edits them, and the consumer read returns them.

## 2. Glossary

| Term | Meaning |
| --- | --- |
| **KPI** | Permanent identity with a code `KPI-###` (3+ digits), shared by all years |
| **KPI year** | One KPI's row for one portfolio and year. A KPI "exists in year Y" when it has a KPI year row for Y (deleting it in Y removes that row, R-KPI-013) |
| **Indicator** | A framework element at the indicator level of the portfolio (child 3) |
| **Institutional Objective (IOB)** | Child 3's annual objective of a portfolio and year |
| **Contributing unit** | An org unit (permanent ID) that reports a value for the KPI in that year |
| **Target mode** | *Organization* (one target) or *By unit* (one per contributing unit; the Organization target is their sum). A fixed system value, not a control list (src R-LIST-6) |
| **Owner / Custodian** | Staff accountable for the result / responsible for reporting progress (by `staff_carnet`) |
| **SMT KPI** | A KPI with *To present to SMT = Yes* |
| **Complete** | A KPI year whose completeness check (R-KPI-006) returns no missing item |
| **List attribute** | A typed metadata field declared by a control list (e.g. `allows_unit_targets` on `kpi.unit_of_measure`) |
| **System attribute** | A list attribute that code reads; it cannot be deleted and its key and type cannot change |
| **Authorized user** | ODS Admin or System Admin (family F-1, child-4 exception) |
| **Report-count seam** | A registry through which child 5 later reports how many reports or shared contributions a KPI year has; it answers 0 until child 5 registers |

## 3. System context & scope

| # | Current behavior | Evidence |
| --- | --- | --- |
| C-1 | No KPI entity, table or route exists | proposal fact 3.1 (folder listing 2026-11-30); confirmed in design Premise Ledger |
| C-2 | Framework elements are scoped by portfolio, not by year; IOBs are scoped by portfolio **and** year | `strategy-framework/entities/framework-element.entity.ts:30-39`; `institutional-objective.entity.ts:18-32` |
| C-3 | The framework blocks deletes through a usage registry that later modules register into | `strategy-framework/framework-usage.registry.ts:8-13,33-42` |
| C-4 | Active-staff search exists for ODS Admin and System Admin; people are stored by `staff_carnet` | `strategy-framework.controller.ts:207-221`; `framework-element-responsible.entity.ts:34-36` |
| C-5 | Control-list values hold `code`, `value`, `description`, `display_order`, `is_active` and a portfolio restriction; **no metadata**. Codes are proposed and editable | `control-list-value.entity.ts:12-39`; `control-lists.service.ts:969-981` |
| C-6 | Control Lists has an in-use registry keyed by list key; in-use values cannot be deleted, only deactivated | `control-list-usage.registry.ts:10-21,33-73`; archived R-CTL-005 |
| C-7 | Control Lists admin screens and writes are for **Admin (role 1) and Technical Support (role 7)** only; the consumer read by key is open to any authenticated user | archived `changes/control-lists-global-scope` R-CLG-008 |
| C-8 | The org structure is global, versioned per year, with permanent unit IDs | archived `organizational-structure` R-ORG-010; family F-2, F-9 |
| C-9 | Child 3 copies a year's IOBs to the next year (`409` when the target year already has IOBs, all or nothing) | archived `strategy-framework` R-STF-010 |
| C-10 | Role `ODS_ADMIN = 11` exists | `server/…/domain/shared/enum/sec_role.enum.ts:12` |
| C-12 | The four KPI vocabularies **already exist** in Control Lists, seeded with fixed ids: category 1 *Key Performance Indicators (KPIs)*; lists 1 `kpi.unit_of_measure` (UOM), 2 `kpi.direction` (DIR), 3 `kpi.measurement_frequency` (FRQ), 4 `kpi.level` (KLV), 5 `kpi.type` (KTY); values 1–17 hold the 17 labels of R-KPI-004, 18–19 are `kpi.type`. Proposal fact 3.7 said no KPI list existed (corrected by Judgment Day JD-1) | `server/…/src/db/seeds/control-lists.seed.ts:40-46,87-127,165-330` |
| C-13 | Framework elements and control-list values are deleted **physically** by their modules; org units too when the entry's first version starts at or after the current year | `strategy-framework.service.ts:334`; `control-lists.service.ts:591-603`; `organizational-structure.service.ts:600-665` |
| C-11 | Seed workbook counts (67 KPIs, 31 indicators, 26 objectives) come from the source spec. **Resolved at T-12:** 72 KPIs seeded (execution.md T-12) | `UNVERIFIED — confirm at source before relying on it` — the workbook is on SharePoint (proposal R-2) |

**Affected surface (what renders on the routes):** the shared sidebar (*ODS Admin* group gains a third item), the new KPI setup page (list + editor + unit *Browse* dialog), the shared `DataTable` (F-7), the shared modal/alert host, the shared staff picker of child 3, **and the Control Lists page** (its value form and values table gain metadata), and the Strategy Framework page (indicator rows show KPI counts and block deletes through the registry).

**In scope:** KPI identity, KPI years, people, units, audit; list, filters, cards, editor, carry forward, export; reporting deadline per year; the four KPI control lists with metadata; Control Lists metadata; usage providers into Strategy Framework and Control Lists; the report-count seam; the 2026 seed; access and navigation.

**Not changing:** Strategy Framework data and screens beyond the registry counts it already renders; Organizational Structure; the Control Lists access rules (C-7), and the KPI lists' rows, keys and values (they only gain metadata, R-KPI-004); roles; anything in results.

## 4. Stakeholders / personas

| Persona | Role here |
| --- | --- |
| ODS Admin | Maintains KPIs per year |
| System Admin | Same rights, role-check bypass |
| Admin / Technical Support | Maintain the KPI control lists and their metadata (C-7) |
| Unit director / delegate, KPI owner, custodian | No access to KPI setup (src P-1); named on KPIs only |
| Child 5 (*Report KPIs*), the dashboard | Consumers of the KPI read and of the report-count seam |
| Hector F. Tobón / ODS | Own the content |

---

## 5. Functional requirements

### A. Control Lists metadata (modifies archived Control Lists)

### R-KPI-001 — Lists declare typed attributes (extends R-CTL-003)

- **As an** Admin **I want** a list to declare which metadata its values carry **so that** rules can read typed metadata instead of labels or codes (src R-LIST-2, R-LIST-4).

**Details**
- A list holds zero or more **attributes**: `attr_key` (unique within the list, `^[a-z][a-z0-9_]{1,49}$`, immutable after create), name, optional description, **data type** (`BOOLEAN`, `NUMBER`, `TEXT`, `CHOICE`), `choices` (required and non-empty for `CHOICE`, forbidden otherwise), optional minimum and maximum (only for `NUMBER`), required flag, optional default value (valid for the type), **system** flag, display order.
- A **system** attribute cannot be deleted, and its key and data type cannot change. Name, description, choices (only by adding), default and order stay editable; a system attribute's minimum and maximum are **locked** (e.g. `decimals` stays 0–4), and so is its required flag (*amended 2026-12-01, owner, T-02 review: a system attribute that is required stays required*). Only seed migrations set the system flag; the API does not.
- Adding an attribute to a list that already has values gives every existing value the default (none when no default; a required attribute without a default cannot be added to a list with values → `400`).
- Deleting a non-system attribute deletes its stored values with it.
- A list with no attributes behaves exactly as today.

#### Scenario: Declare an attribute
- GIVEN list `kpi.unit_of_measure` with 7 values
- WHEN an Admin adds attribute `decimals` (`NUMBER`, default `0`)
- THEN all 7 values carry `decimals = 0`
- AND IT MUST reject a second attribute with key `decimals` on the same list (`409`)

#### Scenario: System attribute protected
- GIVEN `allows_unit_targets` is a system attribute
- WHEN an Admin tries to delete it or change its type
- THEN the request fails (`409`) naming the attribute
- BUT it must NOT change any stored value

**Acceptance criteria**
- [ ] AC.1 — Attribute CRUD per list, key uniqueness, immutable key, choices rule, default back-fill.
- [ ] AC.2 — System attribute: delete / key change / type change / min-max change / required-flag change → `409` (min-max: Details; required flag: amended 2026-12-01); name, order, default editable → `200`.
- [ ] AC.3 — Admin and Technical Support allowed; Center Admin, ODS Admin, Contributor → `403` (C-7 unchanged).

### R-KPI-002 — Values carry metadata (extends R-CTL-004)

- **As an** Admin **I want** to set each value's metadata in the value form **so that** a new value such as "Hours" works without a code change (src R-LIST-3).

**Details**
- The value form renders one field per declared attribute, in attribute order: checkbox for `BOOLEAN`, number input for `NUMBER`, text input for `TEXT`, select for `CHOICE`. Required attributes show the red asterisk.
- On create and update, metadata is validated against the declared types: wrong type, a `NUMBER` outside the attribute's minimum/maximum, a `CHOICE` outside its choices, a missing required attribute, or an undeclared key → `400` naming the attribute. Value and metadata are saved together, all or nothing.
- On update, omitted attributes keep their stored value; `null` clears a non-required attribute.
- The values table shows a **Metadata** column summarizing the stored attributes (`key: value`, comma-separated, ellipsis + tooltip).

#### Scenario: New unit of measure
- GIVEN `kpi.unit_of_measure` declares `value_type`, `min`, `max`, `decimals`, `allows_unit_targets`
- WHEN an Admin adds "Hours" with `value_type = decimal`, `min = 0`, `decimals = 1`, `allows_unit_targets = Yes`
- THEN the value is saved (`201`) with its metadata
- AND IT MUST appear in the KPI editor's unit options with those rules, with no deployment (R-KPI-019)

#### Scenario: Invalid metadata
- GIVEN the same list
- WHEN an Admin saves a value with `value_type = "hours"` (not a choice) or `allow_unit_targets` (undeclared key)
- THEN the save fails with `400` naming the attribute
- BUT it must NOT create the value

**Acceptance criteria**
- [ ] AC.1 — Create/update with valid metadata; each invalid kind → `400`; atomic save.
- [ ] AC.2 — The form renders one control per attribute type; the table shows the Metadata column.

### R-KPI-003 — Consumer read returns metadata (modifies R-CLG-004)

- **As a** STAR module **I want** the by-key read to return each value's metadata **so that** I validate against it.

**Details**
- Each returned value carries `metadata`: an object keyed by `attr_key`, with values typed by data type (boolean, number, string), `null` for unset. A list with no attributes returns `metadata: {}`.
- Parameters, ordering, portfolio filter, `activeOnly` and the membership check are unchanged; existing consumers (e.g. `org.level`) keep working.
- An injectable server service returns the same shape so server modules validate without an HTTP call.

#### Scenario: Typed metadata
- GIVEN value *Count* with `value_type = integer`, `min = 0`, `allows_unit_targets = true`
- WHEN a consumer reads `kpi.unit_of_measure`
- THEN *Count* carries `metadata: { "value_type": "integer", "min": 0, "max": null, "decimals": 0, "allows_unit_targets": true }`
- AND IT MUST return booleans and numbers as JSON booleans and numbers, not strings

**Acceptance criteria**
- [ ] AC.1 — Typed `metadata` per value; `{}` for a list without attributes; `org.level` response otherwise unchanged.

### R-KPI-004 — KPI control lists get their metadata (src R-LIST-1, proposal §5.3, C-12)

- **As** ODS **we want** the existing KPI vocabularies to carry the metadata the rules read **so that** the editor works on day one.

**Details**
- The four lists **already exist** (C-12) and keep their keys, prefixes, category, values and ids (keys are immutable, R-CLG-003). This spec adds only attributes and value metadata. `kpi.type` is not used by this spec and is not changed.

| Key (existing) | Prefix | Values (existing ids) | System attributes |
| --- | --- | --- | --- |
| `kpi.unit_of_measure` | `UOM` | 1 Percentage (%), 2 Count, 3 Days, 4 Score (0-100), 5 USD, 6 Ratio, 7 Yes/No | `value_type` (CHOICE: percent, integer, decimal, score, boolean), `min`, `max` (NUMBER), `decimals` (NUMBER, 0–4), `allows_unit_targets` (BOOLEAN) |
| `kpi.direction` | `DIR` | 8 Increase, 9 Decrease, 10 Maintain within range | `is_range` (BOOLEAN) |
| `kpi.measurement_frequency` | `FRQ` | 11 Monthly, 12 Quarterly, 13 Semi-annual, 14 Annual | `periods_per_year` (NUMBER) |
| `kpi.level` | `KLV` | 15 Strategic, 16 Tactical, 17 Operational | `allows_smt` (BOOLEAN), `hint` (TEXT) |

- **9 system attributes, 48 value-attribute rows** (7×5 + 3×1 + 4×1 + 3×2).
- Metadata per value (proposal §5.3, Q-10): Percentage `percent`, 0–100, 1 decimal, no unit targets · Count `integer`, ≥ 0, 0 decimals, unit targets · Days `integer`, ≥ 0, 0 decimals, unit targets · Score `score`, 0–100, 0 decimals, no unit targets · USD `decimal`, ≥ 0, 2 decimals, unit targets · Ratio `decimal`, ≥ 0, 2 decimals, no unit targets · Yes/No `boolean`, no bounds, 0 decimals, no unit targets. *Maintain within range* `is_range = true`, the others `false`. Frequencies 12 / 4 / 2 / 1. Strategic `allows_smt = true`, others `false`; `hint` = src R-LVL-1 texts.
- Each list registers an in-use provider (R-KPI-020).
- Re-running the seed changes nothing.

#### Scenario: Lists kept
- GIVEN the lists of C-12
- WHEN the seed runs
- THEN lists 1–4 carry the 9 system attributes and the 48 value rows
- BUT it must NOT create, rename or re-key any list or value

**Acceptance criteria**
- [ ] AC.1 — After the migration: 9 system attributes, 48 value-attribute rows with the tabled values; list and value rows unchanged; second run → zero changes.

### B. KPI data and rules

### R-KPI-005 — KPI identity (src R-ID-1…3, F-6 exception)

- **As** ODS **we want** a fixed KPI Id **so that** reports, the dashboard and the tracking tool refer to the same KPI across years.

**Details**
- The server assigns `KPI-###` on first save: highest number ever issued in the portfolio (deleted and historical included) + 1, zero-padded to 3 digits (4+ digits allowed past 999). The Id is never edited and never reused.
- The editor shows the next Id as a preview with a lock and *"KPI Id is fixed · do not change or reuse"*; the stored Id is the server's.
- The same Id is kept in every year of the KPI.

#### Scenario: Never reused
- GIVEN the highest issued Id is `KPI-135` and `KPI-135` was deleted in every year
- WHEN an authorized user saves a new KPI
- THEN it gets `KPI-136`
- BUT it must NOT get `KPI-135`
- AND IT MUST reject any request body that sets the Id (`400`)

**Acceptance criteria**
- [ ] AC.1 — Sequential Ids; deleted Id not reused; two concurrent creates get two different Ids.

### R-KPI-006 — Saving and completeness (src R-SAVE-1…4)

- **As an** authorized user **I want** to save a KPI as soon as it has an indicator and a statement **so that** I can build it up over time.

**Details**
- Save requires only **indicator** and **statement** (≤ 500 chars). Everything else is optional for saving.
- The **completeness check** of a KPI year lists, in this order, every item that is missing: objective, unit of measure, baseline (empty or `TBD`, case-insensitive), the year's target (or, in *By unit* mode, **one** item when any contributing unit lacks a target: *"Target missing for N unit(s)"*, N = the units without a target — *amended 2026-12-01, owner, T-06 review*), direction, frequency, KPI owner, KPI custodian, KPI level, *To present to SMT* (unset), at least one contributing unit, and one item per contributing unit not in the year's structure (R-KPI-012).
- The check is computed by the server on every read and returned with the KPI year; the client mirrors it live in the editor.

#### Scenario: Minimal save
- GIVEN an indicator and a statement and nothing else
- WHEN the user saves
- THEN the KPI is created (`201`), the editor stays open showing the Id, and the list row shows *"Missing: objective, unit of measure, baseline, 2026 target, …"*
- BUT it must NOT block the save because required fields are empty

**Acceptance criteria**
- [ ] AC.1 — Save with indicator + statement → `201`; without either → `400`.
- [ ] AC.2 — Completeness list per field, `TBD` baseline counts as missing, one counted unit-target item ("Target missing for N unit(s)", amended 2026-12-01), missing-unit items.

### R-KPI-007 — Indicator and objective (src R-IND-1…2, R-OBJ-1)

- **As an** authorized user **I want** each KPI year linked to one Indicator and one Objective of that year.

**Details**
- The indicator must be an indicator-level element of the KPI's portfolio (`400` otherwise). Changing it moves the KPI for that year only; before saving, the editor shows *"Saving moves this KPI from <old code> to <new code>"*.
- The objective is optional for saving, and when set must be an IOB of the **same portfolio and year** (`400` otherwise). The picker lists **only** the objectives linked to the selected indicator (amended 2026-12-07, product owner Manuel; it used to list them first, then all others); with no indicator it is disabled ("Select an indicator first"); a stored objective not linked to the indicator stays visible, marked "(not linked to <code>)"; changing the indicator clears a chosen objective the new indicator does not link; if the indicator has exactly one linked objective and none is chosen, it is preselected. The server still accepts any objective of the same portfolio and year.
- An indicator with KPIs in any year cannot be deleted in *ODS Admin › Framework* (R-KPI-019).

#### Scenario: Objective of another year
- GIVEN a 2027 KPI year
- WHEN the user sets a 2026 objective
- THEN the save fails with `400` naming `objectiveId`

**Acceptance criteria**
- [ ] AC.1 — Indicator of another portfolio or not at indicator level → `400`; objective of another year → `400`.
- [ ] AC.2 — Move message shown before save; other years of the KPI keep their indicator.

### R-KPI-008 — Measurement and target validation by metadata (src R-TGT-6, R-LIST-4, Q-10)

- **As an** authorized user **I want** targets validated by the unit's metadata **so that** a value never contradicts its unit.

**Details**
- Fields: unit of measure, baseline (text ≤ 100), the year's target, direction, frequency, data source (≤ 500), evidence (≤ 500), calculation method (≤ 2000), comments (≤ 2000). Readiness and legacy owner text are stored (from the seed) and shown read-only.
- Target and unit targets are validated against the unit value's metadata, read at save time: `boolean` → Yes or No; other types → a number within `[min, max]` (each bound only when set) with at most `decimals` decimals (integer types: 0). Violations → `400` naming the field and the rule.
- Each control-list field (`kpi.unit_of_measure`, `kpi.direction`, `kpi.measurement_frequency`, `kpi.level`) must hold a value of its own list (membership check, R-CLG-004) → `400` otherwise. A **deactivated** value stays valid on KPI years that already store it but is not offered for new selections (src R-LIST-5).
- No rule reads a label or a code (src R-LIST-4).
- *(Rev 3)* The system attributes `value_type` (unit of measure) and `allows_smt` (level) are **required**. A value whose required metadata is missing is **not offered** in the editor and is rejected on save (`400` naming the attribute); an Admin fills it in the Control Lists value form (R-KPI-002). *(Amended 2026-12-01, owner, T-06 review: rejected only when the request **sets** that value; a KPI year that already stores it keeps saving, like a deactivated value.)*
- *Maintain within range*: `is_range` is stored; min/max capture is out of scope (proposal §6).

#### Scenario: Percentage above 100
- GIVEN unit *Percentage* (`min 0`, `max 100`)
- WHEN the target is 105
- THEN the save fails with `400` naming `target`
- AND IT MUST accept 100 and 0

#### Scenario: Renamed value still validates
- GIVEN an Admin renamed *Count* to *Number* and changed its code to `UOM-99`
- WHEN a Count KPI target of 12 is saved
- THEN it is accepted, because the rule reads `value_type = integer`

**Acceptance criteria**
- [ ] AC.1 — Table-driven validation for each of the 7 seeded units, both sides of each bound and the decimal limit.
- [ ] AC.2 — Value from another list → `400`; deactivated stored value still saves; deactivated value not offered.

### R-KPI-009 — Target mode and targets by unit (src R-TGT-1…5, R-TGT-7)

- **As an** authorized user **I want** to split a target by contributing unit **so that** units that report independently each have their own target.

**Details**
- *By unit* is offered only when the unit of measure has `allows_unit_targets = true` **and** the KPI year has more than one contributing unit; otherwise the option is hidden and the mode is *Organization*. The server rejects a request that **sets** *By unit* outside that condition (`400`); when a change of another field (unit of measure, units) invalidates a **stored** *By unit*, the server switches it to *Organization* and keeps the sum.
- In *By unit* mode, one target input per contributing unit; the Organization target is read-only and equals the sum (*"Sum of the unit targets below"*), recalculated as units or targets change. While any unit target breaks a rule of the unit of measure, there is no sum: the Organization target shows empty and the sum shows "—" (owner decision 2026-12-07, QA finding). Unit target inputs line up at the same height even when a unit label wraps (owner, 2026-12-07). A unit target below the unit of measure's `min` is raised to `min` when the field loses focus or on Enter, never while typing (owner, 2026-12-07). The server stores the sum it computes, never one sent by the client.
- *By unit → Organization* keeps the current sum as the Organization target and discards unit targets after an in-page confirmation. *Organization → By unit* starts with empty unit targets.
- Adding or removing a contributing unit in *By unit* mode adds or removes its target row and recalculates the sum. Removing units down to one switches the mode to *Organization* with the sum kept.
- Help texts as src R-TGT-7.

#### Scenario: KPI-017 by region
- GIVEN a Count KPI with Africa, Americas, Asia and Europe
- WHEN the user chooses *Targets by unit* and enters 4/3/3/2
- THEN the Organization target shows 12, read-only, and is stored as 12

#### Scenario: Percentage
- GIVEN unit *Percentage*
- THEN *Targets by unit* is not offered
- AND IT MUST be rejected by the API (`400`)

**Acceptance criteria**
- [ ] AC.1 — Mode availability per unit metadata and unit count (client and server).
- [ ] AC.2 — Sum stored by the server; client-sent sum ignored; mode switches as described.

### R-KPI-010 — Level and SMT (src R-LVL-1, R-SMT-1…3)

- **As an** authorized user **I want** SMT selection constrained **so that** only strategic KPIs, at most two per indicator, go to the SMT.

**Details**
- Level is a `kpi.level` value; its `hint` is shown under the control.
- *(Rev 3: a request **sets** a field when it creates the KPI year or sends a value different from the stored one.)* *To present to SMT = Yes* is allowed only when the level's `allows_smt = true`; otherwise the *Yes* option is disabled with *"Only Strategic KPIs can be presented to the SMT. Set the KPI level first."* The server rejects a request that **sets** *Yes* with a level lacking `allows_smt` (`400`); when the request changes only the level and the **stored** SMT is *Yes*, it is set to *No* (an unset SMT stays unset).
- At most **2** SMT KPI years per indicator **per portfolio and year**; a third is blocked: *"This indicator already has 2 KPIs for the SMT"* (`409`). The editor shows how many remain (*"Up to 2 per indicator · 1 available for 1.1.1"*).
- An indicator with KPIs in the year but no SMT KPI shows the non-blocking warning *"No KPI selected for the SMT yet. At least one Strategic KPI per indicator should be selected."* in the editor of its KPIs.

#### Scenario: Third SMT KPI
- GIVEN indicator 1.1.1 has 2 SMT KPIs in 2026
- WHEN a third is marked *Yes* and saved
- THEN the save fails (`409`) with the message
- BUT it must NOT count other years or other indicators

**Acceptance criteria**
- [ ] AC.1 — Tactical KPI: *Yes* disabled (UI) and `400` (API); level change resets SMT to No.
- [ ] AC.2 — Cap of 2 per indicator and year; other years ignored; two concurrent saves cannot exceed the cap.

### R-KPI-011 — Accountability (src R-ACC-1…3, Q-5)

- **As an** authorized user **I want** to name the KPI owner(s) and custodian(s) from the staff list.

**Details**
- Owners and custodians are 1..n each (0 allowed for saving; counted by completeness), chosen with child 3's staff picker (active staff, search by name or email, ≥ 2 characters, at most 20 results) and stored by `staff_carnet`. The same person may be owner and custodian; a person appears at most once per role.
- An inactive person already stored stays and is shown as *inactive*; new picks must be active.
- When the KPI year has legacy owner text (seed), the owner field shows *"In the tracking tool: <text>"*.
- These fields grant no reporting rights (src R-ACC-3).

**Acceptance criteria**
- [ ] AC.1 — Store / replace / reorder people per role; unknown or inactive new carnet → `400`; duplicate per role → `400`.

### R-KPI-012 — Contributing units and joint reporting (src R-UNIT-1…3, R-JR-1…2)

- **As an** authorized user **I want** to pick the units that report the KPI from that year's org structure.

**Details**
- The picker offers the org units **of the KPI year's structure**, any level, as chips with type-ahead search and a **Browse** button opening a modal tree (*Alliance structure*: Expand all, Collapse all, Clear selection, Done). Selecting a parent does not select its children.
- Units are stored by permanent ID (F-9). A stored unit missing from the year's structure is shown struck through with *"Not in the <year> structure"* and makes the KPI incomplete until it is removed. New picks must exist in that structure (`400`).
- Joint reporting is Yes/No, default No. Turning it off is blocked (`409`, *"This KPI has N shared contributions in <year>. Remove them in Report KPIs first."*) when the report-count seam (R-KPI-021) reports shared contributions for the KPI year.

**Acceptance criteria**
- [ ] AC.1 — Units outside the year's structure rejected on new picks; stored missing unit flagged and counted as missing.
- [ ] AC.2 — Joint-reporting off blocked when the seam reports N > 0 (test provider); allowed at 0.

### R-KPI-013 — Delete per year (src R-DEL-2, R-DEL-4, Q-8, Q-JD-1)

- **As an** authorized user **I want** to remove a KPI from one year **so that** other years stay intact.

**Details**
- Delete removes **only the selected year's** KPI year, after an in-page confirmation showing the Id and statement. Other years are unchanged. The Id is never reused (R-KPI-005).
- The row is removed **physically** with its people and units, and a **full snapshot** of the removed row (every field, people, units, unit targets) is written to the change log first, so *History* still shows it (Q-JD-1, 2026-12-01: a kept row would point at framework elements, list values and org units that their modules may delete physically, C-13). This replaces the source spec's soft delete (src R-DEL-4) and proposal §5.1.
- Delete is disabled (UI) and refused (`409`, *"Reports exist. Delete is not possible for this year."*) when the report-count seam reports drafts or submitted reports for the KPI year.
- Past years remain editable and deletable (Q-7); every change is audited (R-KPI-014).

#### Scenario: Delete in one year
- GIVEN KPI-040 exists in 2026 and 2027
- WHEN it is deleted in 2027
- THEN it is no longer listed in 2027 and the **2027 year History** (R-KPI-014) shows the delete with the snapshot
- AND IT MUST still be listed in 2026 with its values

**Acceptance criteria**
- [ ] AC.1 — Only the selected year's row is removed; snapshot written before removal. A deleted KPI returns to that year only through a carry forward into the year while it has **no** KPI years (R-KPI-016); otherwise it stays out of that year (its Id is never reused) — an accepted limit, rev 3.
- [ ] AC.2 — Seam reports N > 0 → `409`, nothing deleted; 0 → `200`.

### R-KPI-014 — Field-level audit and history (src R-AUD-1…2)

- **As** ODS **we want** every change recorded field by field **so that** we can see who changed what.

**Details**
- Every create, update, delete, move (indicator change) and carry forward writes **one change-log entry** with KPI, year, action, user, time and, **for each changed field**, its old and new value. Collections (owners, custodians, units, unit targets) appear as one field each with readable before/after lists. A delete entry holds the full snapshot (R-KPI-013).
- The editor footer shows *"Last updated by <name> · <date>"* and a **History** link opening a dialog that lists the KPI's entries for the selected year, newest first.
- *(Rev 3)* A **year History** button on the page header opens the same dialog for the selected portfolio and year with every KPI's entries, **deleted KPIs included** (their delete entry shows the snapshot), filterable by KPI Id.
- An update that changes no field writes **no** entry and does not change the row version.
- Audit rows are never edited or deleted by the application.

**Acceptance criteria**
- [ ] AC.1 — Each changed field appears once with old/new in the write's entry; an update that changes nothing writes no entry and keeps the row version; delete (with snapshot) and carry forward write their actions.
- [ ] AC.2 — The year History lists every KPI's entries of the portfolio-year, including a KPI deleted in that year with its snapshot; filtering by KPI Id narrows it; deadline changes appear without a KPI.

### R-KPI-015 — Concurrency (src E-7)

- **As an** authorized user **I want** to be warned when someone else changed the KPI I am editing.

**Details**
- Updates and deletes carry the row version read; a mismatch → `409` *"This KPI was changed by <name> at <hh:mm>. Reload to see their changes."* and nothing is saved.

**Acceptance criteria**
- [ ] AC.1 — Stale version → `409` with the other user and time; fresh version → `200`.

### R-KPI-016 — Carry forward to the next year (proposal §5.1, Q-15)

- **As an** authorized user **I want** to copy a year's KPIs into the next year **so that** I only adjust what changes.

**Details**
- Button **Carry forward to <Y+1>** on year *Y*. Unavailable in the portfolio's last year and when *Y* has no KPIs.
- **Blocked** (`409`, nothing copied) when *Y+1* has **no Institutional Objectives** — *"Add the <Y+1> Institutional Objectives first (ODS Admin › Institutional Objectives)."* — or already has at least one KPI year.
- Copies every KPI year of *Y*: same Id, every field, owners, custodians, units; **target and unit targets blank**, previous target kept as a read-only reference (*"<Y> target: n"*). The objective is mapped to the *Y+1* IOB with the **same code**; when none exists the objective is left empty (the KPI is then incomplete). All or nothing; year *Y* unchanged.
- The toast says *"<n> KPIs copied to <Y+1>; <Y> is unchanged"*, plus *"<m> without a matching objective"* when m > 0.

#### Scenario: Next year's objectives missing
- GIVEN 2026 has 67 KPIs and 2027 has no IOBs
- WHEN an authorized user carries forward 2026
- THEN the request fails with `409` and the message
- BUT it must NOT write any 2027 row

#### Scenario: Copy
- GIVEN 2026 has 67 KPIs, 2027 has IOBs and no KPIs
- WHEN carry forward runs
- THEN 2027 has 67 KPI years with the same Ids, blank targets and the 2026 targets as reference
- AND IT MUST leave every 2026 row unchanged

**Acceptance criteria**
- [ ] AC.1 — Both block conditions → `409`, zero rows; last year → unavailable (UI) and `400` (API).
- [ ] AC.2 — Copy content, objective mapping by code, unmatched count, untouched source year, one transaction.

### R-KPI-017 — Reporting deadline per year (src R-CY-7, Q-14)

- **As** ODS **we want** a reporting deadline text per year **so that** departments see it in *Report KPIs*.

**Details**
- One free-text field (≤ 200) per portfolio and year, shown on the page in the deadline row above the cards (for the selected portfolio and year; R-KPI-018, design §6.2 — amended 2026-12-01) as *"Reporting deadline <Y>"* with the helper *"Shown to departments in Report KPIs"*. Saved on blur or Enter; empty allowed. Default for 2026 from the seed: *"end of February 2027 (to be confirmed)"*.
- Audited like a KPI field (KPI empty).

**Acceptance criteria**
- [ ] AC.1 — Save, clear and read per portfolio-year; another year unaffected.

### C. Screens

### R-KPI-018 — KPI setup list (src §6.1, L-1…L-8)

- **As an** authorized user **I want** to see, filter and open the KPIs of a year.

**Details**
- Header: eyebrow *ADMIN · ODS*, title *Alliance KPI setup · Institutional Objectives <Y>*, subtitle, and on the right **History** (year History, R-KPI-014), **Carry forward to <Y+1>**, **+ Add KPI**, **Export .xlsx**.
- Inside the list card, on the find row (as child 3, B-10): **Portfolio** selector (child 3's, default: portfolio whose dates contain today) and **Year** selector (every year of the portfolio, labelled *"<Y> · <n> KPIs"* from a per-year count, default current year when in range, else the first; **amended by R-KRY-003 (`changes/kpi-reporting-year`): the default is the KPI reporting year when in range**). Reporting deadline field (R-KPI-017) above the cards.
- Three summary cards for the selected year: **KPIs defined** (*"<n> · across <i> indicators · <j> indicators without KPIs"*), **KPIs to present to the SMT** (*"<n> · Strategic only, max. 2 per indicator · <k> indicators with KPIs but none selected"*), **Required data missing** (*"<n> · empty required fields in <m> KPIs"*).
- Filters, combined with AND: search (Id, statement, owner and unit names), performance area, indicator, level, department/unit, objective, SMT (any/Yes/No), Data (any/Complete/Missing fields); **Clear filters**. Filters persist while moving between list and editor in the session.
- Table (F-7): KPI (Id, level badge, *Joint*, *Target by unit* badges; statement below; *"Missing: …"* in amber when incomplete), Indicator (code + name), Objective, Departments and units, Target (value, or *"by unit"*), SMT, Data (✓ or *"<n> missing"*). A left colour bar per row: SMT, complete, missing (src L-2, discontinued state removed). Default sort indicator code, then KPI Id (natural); headers sort; 10/25/50/100 per page.
- Clicking a row opens the editor; **+ Add KPI** opens a blank editor whose indicator is the indicator filter when one is set.
- States: loading bar (amended 2026-12-09 at validation; owner: the code that passed QA wins); error with retry; empty year (*"No KPIs for <Y> yet."* + **Add KPI**, and **Carry forward** from the previous year when allowed); no match (*"No KPIs match these filters."* + **Clear filters**).
- Export: the filtered and sorted rows of the selected year, tracking-tool column order first (source §4.2 Excel columns; the per-department "X" group is one column per org unit used in the selected year's KPIs, header = unit name, ordered by name — amended 2026-12-01, owner), then KPI custodian, Target mode, Target by unit (`Africa=4; Americas=3; …`) (src EXP-1, F-7).

**Acceptance criteria**
- [ ] AC.1 — Year and portfolio switching, default selection, cards' numbers on a fixture.
- [ ] AC.2 — Each filter alone and combined; persistence across editor round trip; empty and no-match states.
- [ ] AC.3 — Export columns, order and filtered rows.

### R-KPI-019 — KPI editor (src §6.2, E-1…E-6)

- **As an** authorized user **I want** one form to define a KPI year.

**Details**
- Replaces the list in the page (as the mockup): **← All KPIs**, the Id with lock text, a summary banner of missing items (green *"All required fields are complete"* when none). Before a statement exists the only message is *"Write the KPI statement first. Required fields are checked once a statement exists."* and Save is disabled with *"Write the KPI statement before saving"*.
- Sections: **Definition** (indicator `area › dimension › indicator`, objective, statement, calculation method), **Measurement** (unit, baseline, *<Y> target (value)*, frequency, direction as segmented buttons, data source, evidence; previous target reference when carried), **How is the target set?** (R-KPI-009), **Accountability** (R-KPI-011), **Classification** (level, SMT, joint reporting as segmented buttons with hints), **Contributing units** (R-KPI-012), **Comments**.
- Options come from the control lists at runtime (`portfolioId` filter, active only, plus the value already stored).
- Footer: *"Last updated by … · History"*, **Delete KPI** (left), **Cancel**, **Save KPI** (STAR save button, as child 3 B-10).
- **Save KPI** saves, shows *"KPI-017 saved"* and stays in the editor. **Cancel** returns to the list. Leaving with unsaved changes asks for confirmation inside the page (src R-SAVE-5).
- Rules R-KPI-008…012 apply live as level, unit, units or mode change.
- Form fields follow child 3's STAR field look (B-9): red asterisk on required fields, amber state for a required field left empty after a statement exists.

**Acceptance criteria**
- [ ] AC.1 — Save disabled without statement; banner content; stay-after-save; Cancel and unsaved-changes prompt.
- [ ] AC.2 — Live SMT, target-mode and unit-row behavior driven by real control changes.

### D. Integration, data, access

### R-KPI-020 — Usage providers into Strategy Framework and Control Lists (src R-IND-2, R-LIST-5, §7)

- **As** the platform **we want** KPI links protected **so that** an indicator, objective or list value used by KPIs cannot be deleted.

**Details**
- A Strategy Framework usage provider labelled **KPIs** counts KPI years per element (over the element and its descendants, so areas and dimensions show their total) and per IOB. The framework blocks those deletes and shows the counts (child 3 R-STF-006, R-STF-012).
- A Control Lists usage provider (*"KPI setup"*) counts KPI years storing each value of the four KPI lists; in-use values cannot be deleted, only deactivated (R-CTL-005).
- An Organizational Structure usage provider (*"KPI setup"*) counts KPI years naming each org unit as a contributing unit, so a unit used by KPIs cannot be deleted (archived R-ORG-010; added at the Phase 2 design, `OrgUnitUsageRegistry` exists — design P-10).

**Acceptance criteria**
- [ ] AC.1 — Indicator with KPIs → framework delete `409` naming *KPIs*; IOB with KPIs → `409`; without → `200`.
- [ ] AC.2 — Used unit of measure → Control Lists delete `409` proposing deactivation; unused → `200`.
- [ ] AC.3 — Org unit named by a KPI year → its usage count includes the KPI years under *KPI setup*.

### R-KPI-021 — Read contract and report-count seam for child 5 (src §7, Q-8)

- **As** child 5 and the dashboard **we want** one read of a year's KPIs and one way to report our usage.

**Details**
- An injectable server service and an endpoint for any authenticated user return the KPI years of a portfolio and year with every field, people, units, unit targets, control-list values with metadata, and completeness.
- A **report-count registry** lets a later module register a provider that returns, per KPI year, the number of reports (drafts or submitted) and of shared contributions. With no provider both are 0. Delete (R-KPI-013) and joint-reporting off (R-KPI-012) consult it.

**Acceptance criteria**
- [ ] AC.1 — Read returns the seeded 2026 year; a year with no KPIs returns `[]`.
- [ ] AC.2 — A test provider drives the two blocks.

### R-KPI-022 — Seed: 2026 KPIs (F-8 exception, NF-6, Q-1)

- **As** ODS **we want** the 2026 KPIs loaded once **so that** we maintain them in STAR from now on.

**Details**
- A committed data file, generated once from the owner's CSV export of the sheet *Institutional Objectives 2026* (owner decision 2026-12-03, execution.md T-12: the CSV replaces the `.xlsx`, and the 62 Id-only rows are skipped, so 72 of 134 Ids are seeded), and a seed migration load the KPIs with data into Portfolio 2, year 2026: Id (as in the sheet), indicator (by code), objective (by IOB code), statement, calculation, unit, baseline, target, direction, frequency, data source, evidence, level, SMT, joint reporting, comments, readiness, legacy owner text, contributing units (department columns mapped to org-unit permanent IDs by the generator), with KPI-017 and KPI-018 carrying their marked contributing units and no unit targets (owner decision 2026-12-03, execution.md T-12: the targets are not in the source; ODS sets them in STAR). Owners and custodians are not seeded (no people in the sheet).
- The generator **fails** on an unknown indicator, objective, unit, or control-list value; nothing partial is committed. The source-data issues (src §12) are settled with ODS before generation, and the decisions are recorded in the seed task.
- The KPI Id sequence continues after the highest seeded Id.
- The reporting deadline 2026 is seeded (R-KPI-017).
- Re-running the migration changes nothing. The file date and sha256 of the workbook used are recorded.

**Acceptance criteria**
- [ ] AC.1 — After the seed, the KPI count equals the sheet's row count (recorded at generation), KPI-017/018 have the marked units and no target (owner decision 2026-12-03, execution.md T-12), every KPI year references an existing indicator and IOB of 2026 — except KPI-035, KPI-036 and KPI-037, seeded without an objective by owner decision (execution.md T-12; amended 2026-12-09 at validation).
- [ ] AC.2 — Second run → zero changes; generator with an unknown code → fails with the row named.

### R-KPI-023 — Access control (F-1 exception, src P-1, P-2, Q-11)

- **As** the platform **we want** KPI setup used only by ODS Admins and System Admins.

**Details**
- Every write and admin read of the KPI module: ODS Admin and System Admin; writes reject machine tokens. Center Admin, Technical Support, unit directors, delegates and every other role → `403`. The consumer read (R-KPI-021) is open to any authenticated user.
- The client route has a guard admitting the same two roles; a direct URL from anyone else is redirected (*not authorized*).
- Control Lists access is unchanged (C-7): its admin screens remain Admin and Technical Support.

**Acceptance criteria**
- [ ] AC.1 — Per write handler: ODS Admin and System Admin allowed; Center Admin, Technical Support, Contributor → `403`.
- [ ] AC.2 — Route guard and sidebar visibility per role.

### R-KPI-024 — Navigation (F-3 exception, Q-11, Q-13)

- **As an** authorized user **I want** KPI setup in the ODS Admin group.

**Details**
- The *ODS Admin* sidebar group gains a third item **KPI setup**, after *Institutional Objectives*. Visibility and order of the other items unchanged.
- The page has the portfolio selector and the year selector (R-KPI-018).

**Acceptance criteria**
- [ ] AC.1 — Item order and visibility per role (ODS Admin, System Admin, Center Admin, none), expanded and collapsed sidebar.

---

## 6. Non-functional requirements

| ID | Category | Target | How verified |
| --- | --- | --- | --- |
| NFR-KPI-001 | performance | List of up to 300 KPI years of a year loads in ≤ 2 s on Dev (p95, server read ≤ 500 ms); client filtering of 300 rows ≤ 200 ms (src NF-3) | integration timing 3 runs + a client filter benchmark; inconclusive if runs vary > 30 % |
| NFR-KPI-002 | integrity | Create/update with people, units and audit; carry forward; value + metadata save; the seed — each one transaction | integration tests with an injected failure |
| NFR-KPI-003 | security | Every KPI write declares `@Roles(ODS_ADMIN, SYSTEM_ADMIN)`; every rule enforced on the server; the client mirrors it (src NF-4) | unit tests per handler and per rule |
| NFR-KPI-004 | a11y | Labels tied to inputs; every control keyboard reachable with visible focus; segmented buttons expose pressed state; the *Browse* dialog traps focus and closes on Esc; History dialog labelled; colour bars are not the only cue (Data column text) (src NF-2, E-6) | component tests + manual keyboard pass at HITL |
| NFR-KPI-005 | dx | Swagger on every new or changed endpoint | code review |
| Inherited | — | `ServerResponseDto`, `AuditableEntity`, `GlobalExceptions`, unversioned `/api/...` | existing gates |

## 7. Data requirements

- **New (KPI):** KPI identity (portfolio, code, number); KPI year (portfolio, year, every field of R-KPI-006…012, target mode, previous target, legacy texts, row version; removed physically, R-KPI-013); KPI-year people (role, staff carnet, position); KPI-year units (unit permanent ID, unit target); KPI audit log; reporting deadline per portfolio-year.
- **New (Control Lists):** `control_list_attributes`, `control_list_value_attributes` (proposal §5.3.1, plus NUMBER min/max). The four existing Control Lists tables and the KPI lists' rows unchanged (C-12).
- **Constraints:** KPI code unique per portfolio; one KPI year per KPI and year; person unique per (KPI year, role, carnet); unit unique per KPI year; attribute key unique per list; FKs `ON DELETE RESTRICT` to framework elements, IOBs, control-list values, staff.
- Migrations append-only; seeds in `src/db/seeds/` as siblings. No OpenSearch fields.

## 8. API surface delta

New resource base `/api/institutional-kpis` (unversioned): context, list per portfolio-year, get, create, update, delete, carry forward, code preview, history, reporting deadline, unit tree of a year, consumer read. Control Lists: attribute CRUD under `/api/control-lists/…`; value create/update accept `metadata`; consumer read returns it. Exact routes in `design.md`.

## 9. Cross-system impact

None outside STAR. Inside STAR: Control Lists (schema, API, admin screen), Strategy Framework (one registered provider; no code change expected beyond registration), Organizational Structure (read of a year's units; one registered usage provider), the sidebar.

## 10. Defect classes and their gates

| Defect class | Gate |
| --- | --- |
| **Role leak** (Center Admin / Technical Support reach KPI setup; ODS Admin reaches Control Lists admin) | Unit tests per handler and role; guard + sidebar DOM tests per role |
| **Rule keyed on label or code** (renaming *Count* breaks validation) | Validation tests with renamed labels and changed codes on every rule (R-KPI-008…010) |
| **Metadata type wrong** (strings returned, undeclared key accepted, required missing) | Table-driven DTO/service tests; consumer-read contract test asserting JSON types |
| **Control Lists regression** (`org.level` consumers break, in-use protection lost) | Existing Control Lists and Organizational Structure suites green; contract test on `org.level` response |
| **Year isolation broken** (edit/delete in Y changes Y−1) | Integration tests editing and deleting in one year and asserting the other |
| **Id reused or duplicated** | Unit test with deleted max Id; concurrent-create integration test |
| **Target sum or mode wrong** (client sum trusted, mode outside condition) | Service tests both ways; component tests driving real unit/mode changes |
| **SMT cap wrong** (counts other years or indicators; concurrent saves) | Table-driven service tests |
| **Carry forward partial / wrong objective mapping / source changed** | Integration test with injected failure; mapping fixture with an unmatched code |
| **Completeness list wrong** | Table-driven unit test per item; client mirror tested against the same fixture |
| **Stale write accepted** | Version mismatch integration test |
| **Audit missing or noisy** | Tests asserting exact entries for create, update (changed and unchanged fields), delete, carry forward |
| **Seed wrong** (counts, unit mapping, KPI-017/018, idempotence) | Seed test from a fixture of the data file; migration run twice on the local database; generator fails on unknown code |
| **Seed content matches the workbook** (texts) | **No automated check against the workbook.** Substitute: ODS/requester review at the HITL pause; every value editable |
| **Type/compile errors hidden by the runner** | `npm run build` (server), `ng build` (client) — each observed failing once (K-004) |
| **Packaging** (the seed data file missing from `dist`) | Post-build existence check of the data file (K-017) |
| **Layout fidelity, segmented buttons, chips, Browse dialog geometry** | **No automated check in jsdom.** Substitute: Leader measures in a real browser and the owner checks at the HITL pause against the mockups |
| **Performance (300 rows)** | NFR-KPI-001 timing; inconclusive spread reported, never rounded to a pass |

## 11. Assumptions, dependencies, risks

| Item | Note |
| --- | --- |
| Assumption | "Current year" is the server's calendar date (UTC), as children 2–3 |
| Assumption | KPIs carry one indicator and one objective **per year** (a move in 2027 does not move 2026) |
| Dependency | Child 3 archived; its tables, role, staff search, portfolio selector and registry are the base |
| Risk | Seed workbook on SharePoint (C-11). The owner downloads it for the seed task; file date and sha256 recorded |
| Risk | Source-data issues (src §12: KPI-035 unit, OPD and regions mapping, objective gaps, KPI-029 under objective "00") — settled with ODS before generation; generator fails on unknowns |
| Risk | Extending the archived Control Lists can regress `org.level` consumers — additive schema, regression suites in the done definition |
| Decision | Control Lists edits stay Admin/Technical Support only (C-7, OQ-1): ODS asks them to add a value such as "Hours" |
| Risk | December target (proposal R-6): seed and editor first, summary cards last |

## 12. Open questions and deferred work

**Decided at the Phase 1 gate (owner, 2026-12-01)**
- **OQ-1** ODS Admins do **not** edit the KPI control lists: Control Lists access stays Admin and Technical Support (C-7, R-CLG-008 unchanged); ODS asks them to add or change a value.

**Defaults chosen, changeable at the gate**
- **D-1** Carry forward maps objectives by IOB **code**; unmatched → empty objective, counted in the toast (R-KPI-016).
- **D-2** Carry forward is blocked when Y+1 already has KPIs (all or nothing, like child 3 R-STF-010).
- **D-3** The SMT cap counts per indicator, portfolio and year.
- **D-4** Owners/custodians are not seeded (the sheet has unit text, not people).

**Deferred (not lost)**
- Min/max targets for *Maintain within range* (src R-TGT-8).
- Statuses, year decisions, definition window, department view and proposals, notifications, strategic lock (proposal §6).
- Indicator review status (Q-3).
- Predecessor history for successor units (Q-9 → child 5 / dashboard).

## 13. Requirement ID index

| ID | Title |
| --- | --- |
| R-KPI-001 | Lists declare typed attributes |
| R-KPI-002 | Values carry metadata |
| R-KPI-003 | Consumer read returns metadata |
| R-KPI-004 | KPI control lists get their metadata |
| R-KPI-005 | KPI identity |
| R-KPI-006 | Saving and completeness |
| R-KPI-007 | Indicator and objective |
| R-KPI-008 | Measurement and target validation by metadata |
| R-KPI-009 | Target mode and targets by unit |
| R-KPI-010 | Level and SMT |
| R-KPI-011 | Accountability |
| R-KPI-012 | Contributing units and joint reporting |
| R-KPI-013 | Delete per year |
| R-KPI-014 | Field-level audit and history |
| R-KPI-015 | Concurrency |
| R-KPI-016 | Carry forward to the next year |
| R-KPI-017 | Reporting deadline per year |
| R-KPI-018 | KPI setup list |
| R-KPI-019 | KPI editor |
| R-KPI-020 | Usage providers |
| R-KPI-021 | Read contract and report-count seam |
| R-KPI-022 | Seed: 2026 KPIs |
| R-KPI-023 | Access control |
| R-KPI-024 | Navigation |
| NFR-KPI-001…005 | Performance, integrity, security, a11y, dx |

## 14. Sign-off

| Gate | By | Date | Result |
| --- | --- | --- | --- |
| Phase 1 — requirements | owner | 2026-12-01 | approved (OQ-1: keep Control Lists access) |
| Rev 2 — Judgment Day round 1 | owner | 2026-12-01 | Q-JD-1 physical delete + snapshot; Q-JD-2 use the existing KPI lists |
