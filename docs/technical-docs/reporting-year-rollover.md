# Runbook: moving to the next reporting year

Bilateral project mappings are kept per reporting year. Every row in
`bilateral_project_mapping` carries a `reporting_year`, and every reader filters
by the current one. That year is the active `app_config` row
`ARI_PRMS_SYNC` (`simple_value`, for example `2027`). If the key is missing,
inactive or not a four-digit year, the platform falls back to `2026`.

Follow this runbook every time `ARI_PRMS_SYNC` moves to a new year.

## What changes the moment the year moves

The new year starts with **no mapping rows**. Rows of the previous year are
kept as they are and are not copied forward. Until the new year is mapped:

- The mapping list in STAR (Administration → Bilateral mapping) and in the
  `/admin` panel is empty for the new year.
- No contract counts as a pool funding contributor through a mapping. This is
  the contributor predicate (`effectivePoolFundingContributorSql`), the PRMS
  aggregate, and the `pool_funding_alignment_validation` database function.
  Anything built on those, including the pool funding alignment of results and
  what is sent to PRMS, treats the contract as not mapped.
- The CLARISA project feed is read for the new year. Its cache is keyed by
  year, so the first read after the switch fetches the new feed.

Setting `ARI_PRMS_SYNC` back to the previous year makes that year's rows count
again. Nothing is deleted by the switch.

## Steps

1. **Before the switch, export the current year's mappings.** Use the Excel
   export on the Bilateral mapping page. You need it in step 4 to find the
   MANUAL mappings.
2. **Switch the year.** Update the active `ARI_PRMS_SYNC` row in `app_config`
   to the new year.
3. **Run the automapper for the new year.** On the Bilateral mapping page, run
   Auto-map Preview, check the counts, then Apply. The endpoints are
   `POST /api/bilateral-project-mappings/auto-map/preview` and
   `POST /api/bilateral-project-mappings/auto-map/apply`
   (CENTER_ADMIN or SYSTEM_ADMIN). Apply creates rows only for agreements it
   can derive from the CLARISA feed and confirm in AGRESSO.
4. **Re-create the MANUAL mappings.** The automapper does not copy mappings
   that were entered by hand. Compare the export from step 1 with the new
   year's list, and create again every MANUAL mapping that is still valid.
   Also review the agreements the Apply report lists as ambiguous or
   unresolved.
5. **Check coverage.** `GET /api/bilateral-project-mappings/coverage` reports
   mapped, pending, inactive and reachable for the new year.

Do steps 2 to 5 in one session. Between step 2 and the end of step 4, pool
funding contributors are missing for the new year.
