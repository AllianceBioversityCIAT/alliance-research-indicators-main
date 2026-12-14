# KPI setup — Leader visual review vs mock (2026-12-02)

> **Status: UNVALIDATED candidate findings.** Gathered in Chrome against the PNG screenshots in `mockup/` plus a code read of the table. Next session: re-check **every** item against the **interactive mock** (below), drop the ones that are not errors (spec-decided drift, or the PNG misread), then fix the confirmed ones through the triad.
>
> **Interactive mock:** https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg → page selector (top-left) **Institutional indicators** → sidebar **ODS Admin › KPI setup** (artboard `b21ae2c129dc`). It carries 67 sample KPIs, so the table, row badges and the editor of an existing KPI (click a row) can be compared there.
> **Dev:** `http://localhost:4200/administration/ods-admin/kpi-setup` (API `localhost:3001`, shared Dev DB — 2026 has 0 KPIs; nothing was saved during the review).
> **Spec-decided drift to keep in mind:** design §6.2–6.5, R-KPI-017/018/019/024 (portfolio + year selectors instead of the KPI YEAR bar, 3 cards, header buttons, STAR green save, Browse as modal).


## A. Mismatches to fix (editor)
A1 Segmented buttons (Direction, KPI level, SMT, Joint): mock = full-width joined control, navy selected, direction icons; dev = small separate pills, light-blue selected.
A2 Amber "required empty" on owner/custodian/SMT/direction wraps the whole block (label+input+hint, label touching border, box wider than buttons); mock ambers only the input.
A3 Owner/custodian labels: mock "KPI owner * · accountable for the result", "KPI custodian * · responsible for reporting progress", custodian hint "Reports progress each year in Report KPIs."; dev "KPI owner(s)"/"KPI custodian(s)", no asterisk, no hint, generic picker help. Staff search icon missing.
A4 Unit chips: mock navy chip inside the box, acronym bold + "Type · Name", "1 selected" right of the label, Browse inside the box; dev grey chip below, name only, count below, Browse outside. Search options show no acronym.
A5 Editor card: mock 2px navy border; dev 1px grey.
A6 "How is the target set?" heading 14px sentence case, no rule — other sections are 12px uppercase with rule.
A7 Label/hint spacing: "Indicator *· performance…" (no space after *); separators ">" vs mock "›".
A8 Unit of measure / Frequency selects show empty, no placeholder.
A9 Objective dropdown overlay spans the full viewport width (covers the sidebar).
A10 Hints missing final period: "Institutional direction, followed by the SMT" / "Up to 2 per indicator · 2 available for 1.1.1".
A11 Browse tree: selected node only lightly highlighted, no checkbox/check — selection unclear.
## A'. List
A12 Three "Add KPI" buttons visible at once (header, list card, empty state); header Add KPI and Export stay enabled in editor / with 0 KPIs.
A13 Search field has no magnifier icon (mock has one).
A14 Deadline: mock single row (icon + label · input · helper inline); dev a whole card with stacked label/input/helper.
## B. Differences decided by spec / consistent with Institutional Objectives page
- No "KPI YEAR 2026 · Open reporting" bar, no green open-year banner, no "Prepare 2027 KPIs" (spec: Portfolio·Year selectors + Carry forward).
- 3 cards not 4 (no "Indicators ready for review"); header buttons History/Carry forward/Add KPI/Export (no Import from Excel).
- Small title 17px + eyebrow ADMIN · ODS (same as Institutional Objectives page; mock ~26px).
- Filter labels above each control (mock: none). Save KPI green (STAR save button per B-10; mock blue).
- Browse is a modal (spec §6.5), mock suggests a dropdown.
## C. Earlier open items still valid
Selectors hidden in editor; History raw ids; Save w/o indicator; header Add KPI in editor; progress bar vs skeleton; SMT "No" incl. unset; Carry forward enabled when Y+1 has KPIs.
## D. Not verified
Table rows, row bars, badges, Data column, paginator, Delete KPI, Last updated · History footer, 409 alerts, dark mode.

## E. Table vs interactive mock (https://claude.ai/artifact/8tak5qfvNbBhfaH8DvWDpg → Institutional indicators → sidebar ODS Admin › KPI setup)
Compared against the dev template (kpi-table.component.html/.scss), NOT a rendered dev table (0 KPIs in 2026).
E1 Level badge: mock Strategic = navy filled, Tactical = light blue; dev one navy style for every level.
E2 Indicator cell: mock coloured dot + "1.1.1 Process efficiency" grey; dev code bold blue, no dot.
E3 Objective cell: mock "Obj. 1"; dev shows the IOB code ("IOB-1").
E4 SMT: mock "—" for a Tactical KPI; dev shows "No" whenever presentToSmt=false.
E5 Target: mock "90%" / "65%" with the unit suffix; dev formatKpiNumber — suffix not confirmed.

## F. Validation pass (2026-12-02, second session) — against the interactive mock source
Source read: artifact file `project/Report KPIs.dc.html` (KPI setup lives on the *Report KPIs* page of the mock, not *Institutional Indicators*), compared with the dev templates and a live dev render (blank editor opened, nothing saved).

**Confirmed — real errors (fix):**
- A1 Segmented controls: mock = one joined control (44px, 1px border, flex:1 buttons), selected `#1c3d6b`/white; Direction has icons (trending_up / trending_down / straighten) and the label "Within range". Applies to Direction, KPI level, SMT, Joint and the target-mode toggle.
- A2 Amber: mock colours only the control (input border+bg; picker box outline 2px). Dev `.kpi-editor__empty` wraps label+picker+hint.
- A3 Owner/custodian: "KPI owner * · accountable for the result" + hint "Usually the director of the lead unit."; "KPI custodian * · responsible for reporting progress" + hint "Reports progress each year in Report KPIs."; `person_search` icon inside the box; placeholder "Search Alliance staff by name or email".
- A4 Unit picker: chips inside the box, two lines (acronym/name bold + "Type · parent", 11px), colour by type; "<n> selected" right-aligned on the label row; Browse inside the box.
- A5 Editor card border 2px navy.
- A7 (part) Missing space after "*" — Angular strips whitespace-only text nodes between the spans. The "›" is in the text; Space Grotesk draws it like ">" — font glyph, not a text error.
- A8 Placeholders: Unit of measure "Select a unit…", Frequency "Select…".
- A9 Objective overlay spans the whole viewport (seen live).
- A10 Final periods: smtHint (client string) and the level hints (seed `kpi-list-attributes.seed.ts`, kpi.level hint — server data, already seeded on Dev).
- A11 Browse tree: mock rows have checkbox icons (check_box / indeterminate / outline), type badges and "x of y selected".
- A13 Search magnifier missing (seen live).
- A14 Deadline: mock single row (icon + bold label · input · helper inline); dev is a full card (seen live).
- E1 Level badge colours: Strategic navy/white, Tactical `#e3ebf6`/navy, Operational grey.
- E2 Indicator cell: area-colour dot + "code name" 14px grey, no bold blue code.
- E3 Objective cell "Obj. <n>" (title = objective text); dev shows the IOB code. Spec only says "Objective".
- E4 SMT cell: "Yes" (navy, bold) or "—"; never "No".
- E5 Target: "%" suffix when the unit is a Percentage.
- New N1 Joint hint is static in dev; mock switches: Yes → "Units can add collaborating units and the value shared, so results are not counted twice." / No → "Each department reports only its own result."
- New N2 Table units: mock shows max 3 chips + "+N", "None" in amber when empty; dev shows all and "—".
- New N3 Joint badge in the table is amber (`#fdf0e1`/`#8a4a06`) in the mock.
- New N4 Statement clamped to 2 lines in the table.

**Spec-decided — keep:** row left bars, "Missing: …" under the statement, *Target by unit* badge (R-KPI-018 / design §6.3); header Add KPI + empty-state Add KPI (requirements L436/L442); everything in section B; Comments section.

**Not an issue:** A6 — the mock's "How is the target set?" is also a 15px sentence-case field label with no rule (inside a grey `#f5f7fa` panel, shown only when targets by unit are available). Optional polish only.

**Owner decision needed:** A12 — the list-card Add KPI is in the mock but not in the spec; spec has header + empty state. Keep which? And should header Add KPI / Export be disabled while the editor is open or with 0 KPIs?

**Owner decisions (2026-12-02):**
- A12 → keep header + empty-state Add KPI (spec); remove the list-card one; header Add KPI and Export disabled while the editor is open.
- A10 → fix the level hints in `kpi-list-attributes.seed.ts` and add an append-only migration updating the 3 hints; the owner applies it on Dev. The SMT hint is fixed in the client.
- E3 → Objective cell shows "Obj. <n>" with the objective text as tooltip.
