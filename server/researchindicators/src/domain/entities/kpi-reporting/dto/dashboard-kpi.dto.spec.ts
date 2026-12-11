// @akili-spec institutional-performance/kpi-reporting
import { DashboardKpi } from '../kpi-reporting.types';
import { DashboardKpiDto } from './dashboard-kpi.dto';

/**
 * T-09 (B-20): the Swagger class and the service type are mutually
 * assignable. Compile-time only (ts-jest reports a TS2322 as a failed suite).
 * It cannot tell that a Swagger decorator describes the right JSON type; that
 * is the controller's Swagger spec (T-10).
 */
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
// An ASSIGNMENT, not `true as Mutual<...>` (a cast lets `false` through).
const sameShape: { dashboardKpi: Mutual<DashboardKpi, DashboardKpiDto> } = {
  dashboardKpi: true,
};

describe('DashboardKpiDto (T-09, B-20)', () => {
  it('has the same shape as DashboardKpi', () => {
    expect(sameShape.dashboardKpi).toBe(true);
  });

  it('declares every property to Swagger', () => {
    const keys = Reflect.getMetadata(
      'swagger/apiModelPropertiesArray',
      DashboardKpiDto.prototype,
    ) as string[];
    expect(keys).toEqual(
      expect.arrayContaining([
        ':kpiYearId',
        ':value',
        ':percentOfTarget',
        ':units',
        ':unitOfMeasure',
        ':direction',
      ]),
    );
  });
});
