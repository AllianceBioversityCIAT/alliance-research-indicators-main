// @akili-spec institutional-performance/kpi-reporting
import { KpiReportView, ReportContext } from '../kpi-reporting.types';
import { KpiReportDto, ReportContextDto } from './report-swagger.dto';

/**
 * T-10: the Swagger classes and the service types are mutually assignable.
 * Compile-time only (ts-jest reports a TS2322 as a failed suite). It cannot
 * tell that a decorator describes the right JSON type; the controller's own
 * Swagger spec checks what is documented per route.
 */
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
// An ASSIGNMENT, not `true as Mutual<...>` (a cast lets `false` through).
const sameShape: {
  context: Mutual<ReportContext, ReportContextDto>;
  report: Mutual<KpiReportView, KpiReportDto>;
} = {
  context: true,
  report: true,
};

describe('report Swagger DTOs (T-10)', () => {
  it('have the same shape as the service types', () => {
    expect(sameShape).toEqual({ context: true, report: true });
  });
});
