// @akili-spec institutional-performance/kpi-reporting
import { HttpException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { KpiYearStatus } from '../institutional-kpis/institutional-kpis.types';
import { KpiReadService } from '../institutional-kpis/kpi-read.service';
import { KpiReportingYearResolver } from '../institutional-kpis/kpi-reporting-year.resolver';
import { OrgStructureReadService } from '../organizational-structure/org-structure-read.service';
import { ReportReadService } from './report-read.service';
import { ReportingAccessService } from './reporting-access.service';
import { ReportingSwitchResolver } from './reporting-switch.resolver';

/**
 * T-09 unit scope: the guards that run BEFORE any data is read (reporting year
 * and portfolio resolution, the year argument, the Draft 404). Every number and
 * every row shape is proven on the real schema by
 * `test/kpi-reporting-read.integration-spec.ts`. A mocked `DataSource` cannot
 * show that the portfolio SQL selects the right rows (KZ-017): it only shows
 * what the service does with the rows it is handed.
 */
describe('ReportReadService guards (T-09)', () => {
  let query: jest.Mock;
  let resolve: jest.Mock;
  let getDetail: jest.Mock;
  let service: ReportReadService;

  beforeEach(() => {
    query = jest.fn();
    resolve = jest.fn().mockResolvedValue(2034);
    getDetail = jest.fn();
    service = new ReportReadService(
      { query } as unknown as DataSource,
      { getDetail, readYear: jest.fn() } as unknown as KpiReadService,
      { isEditor: jest.fn() } as unknown as ReportingAccessService,
      { isOpen: jest.fn() } as unknown as ReportingSwitchResolver,
      { resolve } as unknown as KpiReportingYearResolver,
      {} as unknown as OrgStructureReadService,
    );
  });

  const refusal = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      const http = error as HttpException;
      return {
        status: http.getStatus(),
        message: (http.getResponse() as { message: any }).message,
      };
    }
    throw new Error('expected a refusal');
  };

  it('reporting year unset is a 409 and no portfolio query runs', async () => {
    resolve.mockResolvedValue(null);
    expect(await refusal(service.context({} as never))).toEqual({
      status: 409,
      message: { description: 'The KPI reporting year is not set.' },
    });
    expect(query).not.toHaveBeenCalled();
  });

  it('no portfolio is "No portfolio covers <Y>."', async () => {
    query.mockResolvedValue([]);
    expect(await refusal(service.dashboardRead(2034))).toEqual({
      status: 409,
      message: { description: 'No portfolio covers 2034.' },
    });
  });

  it('several portfolios are named, with their ids', async () => {
    query.mockResolvedValue([
      { id: 2, name: 'Portfolio 2' },
      { id: '5', name: 'Portfolio 5' },
    ]);
    const refused = await refusal(service.home({} as never, 2034));
    expect(refused.status).toBe(409);
    expect(refused.message).toEqual({
      description:
        'More than one portfolio covers 2034: Portfolio 2 (id 2), Portfolio 5 (id 5).',
      portfolioIds: [2, 5],
    });
  });

  it('a non-integer year is a 400 naming year, before anything is read', async () => {
    const refused = await refusal(service.dashboardRead(Number.NaN));
    expect(refused.status).toBe(400);
    expect(refused.message.field).toBe('year');
    expect(resolve).not.toHaveBeenCalled();
  });

  it('a Draft KPI-year is a 404 on the page, like an unknown id', async () => {
    getDetail.mockResolvedValue({ id: 1, status: KpiYearStatus.DRAFT });
    expect(await refusal(service.page({} as never, 1))).toEqual({
      status: 404,
      message: { description: 'KPI year not found' },
    });
  });
});
