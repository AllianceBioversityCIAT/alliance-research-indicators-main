// @akili-spec institutional-performance/institutional-indicators
import { KpiCompletenessItem } from './kpi-rules.service';

/**
 * The labels of design 5.2 / R-KPI-006 (the target label uses the row's year).
 * Shared by the reads (`completeness` of K1/K2/K11) and the 409 of publish and
 * of an edit to a Published KPI year (`missing`), so both list the same words.
 */
export function completenessLabel(
  item: KpiCompletenessItem,
  year: number,
  unitName: (orgUnitId: number | undefined) => string,
): string {
  switch (item.key) {
    case 'objective':
      return 'objective';
    case 'unit_of_measure':
      return 'unit of measure';
    case 'baseline':
      return 'baseline';
    case 'target':
      return `${year} target`;
    case 'unit_target':
      return `Target missing for ${item.count} unit(s)`;
    case 'direction':
      return 'direction';
    case 'frequency':
      return 'frequency';
    case 'owner':
      return 'KPI owner';
    case 'custodian':
      return 'KPI custodian';
    case 'level':
      return 'KPI level';
    case 'smt':
      return 'To present to SMT';
    case 'contributing_unit':
      return 'contributing unit';
    case 'unit_not_in_structure':
      return `${unitName(item.orgUnitId)} (not in the ${year} structure)`;
  }
}
