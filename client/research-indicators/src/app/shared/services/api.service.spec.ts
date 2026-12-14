import { TestBed } from '@angular/core/testing';
import { ApiService } from './api.service';
import { ToPromiseService } from './to-promise.service';
import { CacheService } from './cache/cache.service';
import { ControlListCacheService } from './control-list-cache.service';
import { SignalEndpointService } from './signal-endpoint.service';
import { environment } from '../../../environments/environment';
import { HttpHeaders, HttpParams, provideHttpClient, withInterceptors } from '@angular/common/http';
import { Router } from '@angular/router';
import { resultInterceptor } from '@shared/interceptors/result.interceptor';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { GreenChecks } from '@shared/interfaces/get-green-checks.interface';

describe('ApiService', () => {
  let service: ApiService;
  let mockToPromiseService: jest.Mocked<Partial<ToPromiseService>>;
  let mockCacheService: jest.Mocked<Partial<CacheService>>;
  let mockControlListCacheService: jest.Mocked<Partial<ControlListCacheService>>;
  let mockSignalEndpointService: jest.Mocked<Partial<SignalEndpointService>>;

  beforeEach(() => {
    mockToPromiseService = {
      get: jest.fn(),
      post: jest.fn(),
      patch: jest.fn(),
      delete: jest.fn(),
      getWithParams: jest.fn(),
      getBlob: jest.fn(),
      getBlobResponse: jest.fn()
    };

    mockCacheService = {
      currentResultId: jest.fn().mockReturnValue(123),
      getCurrentNumericResultId: jest.fn().mockReturnValue(123)
    } as any;

    mockControlListCacheService = {};

    mockSignalEndpointService = {
      createEndpoint: jest.fn().mockImplementation((urlFn: () => string) => {
        if (typeof urlFn === 'function') {
          urlFn();
        }
        return {
          get: jest.fn(),
          post: jest.fn()
        };
      })
    };

    TestBed.configureTestingModule({
      providers: [
        ApiService,
        { provide: ToPromiseService, useValue: mockToPromiseService },
        { provide: CacheService, useValue: mockCacheService },
        { provide: ControlListCacheService, useValue: mockControlListCacheService },
        { provide: SignalEndpointService, useValue: mockSignalEndpointService }
      ]
    });
    service = TestBed.inject(ApiService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should create signal endpoints with correct URLs', () => {
    expect(mockSignalEndpointService.createEndpoint).toHaveBeenCalledTimes(2);
    const firstUrlFn = mockSignalEndpointService.createEndpoint.mock.calls[0][0];
    const secondUrlFn = mockSignalEndpointService.createEndpoint.mock.calls[1][0];
    expect(firstUrlFn()).toBe('indicators/with/result');
    expect(secondUrlFn()).toBe('indicators');
  });

  describe('Authentication methods', () => {
    it('should call login with correct parameters', () => {
      const awsToken = 'test-token';
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.login(awsToken);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('authorization/login', {}, { token: awsToken, isAuth: true });
    });

    it('should call refreshToken with correct parameters', () => {
      const refreshToken = 'refresh-token';
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.refreshToken(refreshToken);

      expect(mockToPromiseService.post).toHaveBeenCalledWith(
        'authorization/refresh-token',
        {},
        { token: refreshToken, isRefreshToken: true, isAuth: true }
      );
    });
  });

  describe('GET methods', () => {
    it('should call GET_IndicatorTypes', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_IndicatorTypes();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('indicator-types', {});
    });

    it('should call GET_AllIndicators', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_AllIndicators();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('indicators', {});
    });

    it('should call GET_Institutions', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Institutions();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/institutions?location=true&type=true&only-hq=true', {});
    });

    it('should call GET_InstitutionsTypesChildless', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_InstitutionsTypesChildless();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/institutions-types/childless', {});
    });

    it('should call GET_SDGs', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SDGs();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/sdgs', {});
    });

    it('should call GET_Levers', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Levers();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/levers', {});
    });

    it('should call GET_Levers with portfolio params', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Levers({ portfolioId: 2, reportYear: 2026 });

      const params = (mockToPromiseService.get as jest.Mock).mock.calls[0][1].params;
      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/levers', { params });
      expect(params.get('portfolioId')).toBe('2');
      expect(params.get('reportYear')).toBe('2026');
    });

    it('should call GET_StrategicObjectives with portfolio params', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_StrategicObjectives({ portfolioId: 2, reportYear: 2026 });

      const params = (mockToPromiseService.get as jest.Mock).mock.calls[0][1].params;
      expect(mockToPromiseService.get).toHaveBeenCalledWith('strategic-objectives', { params });
      expect(params.get('portfolioId')).toBe('2');
      expect(params.get('reportYear')).toBe('2026');
    });

    it('should call GET_StrategicObjectives without params', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_StrategicObjectives();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('strategic-objectives', {});
    });

    it('should call GET_ImpactOutcomes with portfolio params', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ImpactOutcomes({ portfolioId: 2, reportYear: 2026 });

      const params = (mockToPromiseService.get as jest.Mock).mock.calls[0][1].params;
      expect(mockToPromiseService.get).toHaveBeenCalledWith('impact-outcomes', { params });
      expect(params.get('portfolioId')).toBe('2');
      expect(params.get('reportYear')).toBe('2026');
    });

    it('should call GET_ImpactOutcomes without params', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ImpactOutcomes();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('impact-outcomes', {});
    });

    it('should call GET_Portfolios', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Portfolios();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('portfolios', {});
    });

    it('should call GET_FundingTypes', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_FundingTypes();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/funding-types', {});
    });

    it('should call GET_ControlListCategories with no query params (lists are global, no portfolio)', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ControlListCategories();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('control-lists/categories', {});
      expect(service).not.toHaveProperty('GET_ControlListPortfolioSummaries');
    });

    // @akili-spec institutional-performance/organizational-structure T-03: the contract the dialog and History tab code against.
    it('calls the Organizational Structure lifecycle and history endpoints (B6, B11, B12, B13)', () => {
      service.GET_OrgStructureHistory(7);
      service.POST_OrgStructureInactivate(7, { fromYear: 2027, successorId: 9 });
      service.POST_OrgStructureReactivate(7, { fromYear: 2028, backdate: true });

      expect(mockToPromiseService.get).toHaveBeenCalledWith('organizational-structure/units/7/history', {});
      expect(mockToPromiseService.post).toHaveBeenCalledWith('organizational-structure/units/7/inactivate', { fromYear: 2027, successorId: 9 }, {});
      expect(mockToPromiseService.post).toHaveBeenCalledWith('organizational-structure/units/7/reactivate', { fromYear: 2028, backdate: true }, {});
    });

    it('DELETE_OrgStructureUnit puts the query in the path (ToPromiseService.delete takes no params); a physical delete omits fromYear', () => {
      service.DELETE_OrgStructureUnit(7, 2027, true);
      service.DELETE_OrgStructureUnit(8, null, false);

      expect(mockToPromiseService.delete).toHaveBeenCalledWith('organizational-structure/units/7?backdate=true&fromYear=2027', {});
      expect(mockToPromiseService.delete).toHaveBeenCalledWith('organizational-structure/units/8?backdate=false', {});
    });

    it('should call GET_ClarisaSdgTargets', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ClarisaSdgTargets();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/sdg-targets', {});
    });

    it('should call GET_InstitutionsTypes', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_InstitutionsTypes();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/institutions-types', {});
    });

    it('should call GET_SubNationals', () => {
      const isoAlpha2 = 'US';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SubNationals(isoAlpha2);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/sub-nationals/country/US', {});
    });

    it('should call GET_Tags', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Tags();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tags', {});
    });

    it('should call GET_Initiatives', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Initiatives();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/initiatives', {});
    });

    it('should call GET_IndicatorTypeById', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_IndicatorTypeById(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('indicator-types/123', {});
    });

    it('should call GET_IndicatorById', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_IndicatorById(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('indicators/123', {});
    });

    it('should call GET_ViewComponents', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ViewComponents();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('authorization/view/scomponents', {});
    });

    it('should call GET_PoolFundingAlignment with v1-prefixed URL and numeric result code', () => {
      const resultCode = '19792';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PoolFundingAlignment(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment', { useResultInterceptor: true });
    });

    it('should strip the STAR- prefix from the resultCode for GET_PoolFundingAlignment', () => {
      const resultCode = 'STAR-19792';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PoolFundingAlignment(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment', { useResultInterceptor: true });
    });

    // D-7 — the route token is digits-only. STAR-, TIP- and a bare code all
    // arrive as the same numeric path.
    it.each([
      ['TIP-123', '123'],
      ['STAR-123', '123'],
      ['123', '123']
    ] as const)('bilateralPath sends digits for %s', (resultCode, digits) => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PoolFundingAlignment(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`v1/results/${digits}/pool-funding-alignment`, {
        useResultInterceptor: true
      });
    });

    it('should URL-encode the (post-strip) resultCode for GET_PoolFundingAlignment', () => {
      const resultCode = 'edge case#1';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PoolFundingAlignment(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`v1/results/${encodeURIComponent(resultCode)}/pool-funding-alignment`, {
        useResultInterceptor: true
      });
    });

    it('should call GET_PoolFundingSciencePrograms with the per-result /science-programs suffix and numeric code', () => {
      const resultCode = '19792';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PoolFundingSciencePrograms(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment/science-programs', {
        useResultInterceptor: true
      });
    });

    it('should strip the STAR- prefix from the resultCode for GET_PoolFundingSciencePrograms', () => {
      const resultCode = 'STAR-19792';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PoolFundingSciencePrograms(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment/science-programs', {
        useResultInterceptor: true
      });
    });

    it('should call GET_PoolFundingHlosIndicators with the per-result /hlos-indicators suffix and numeric code', () => {
      const resultCode = '19792';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PoolFundingHlosIndicators(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment/hlos-indicators', {
        useResultInterceptor: true
      });
    });

    it('should strip the STAR- prefix from the resultCode for GET_PoolFundingHlosIndicators', () => {
      const resultCode = 'STAR-19792';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PoolFundingHlosIndicators(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment/hlos-indicators', {
        useResultInterceptor: true
      });
    });

    it('should resolve the MainResponse<BilateralTocCatalogResponse> envelope for GET_PoolFundingHlosIndicators', async () => {
      const envelope = {
        data: {
          result_code: 'STAR-19792',
          mapping_status: 'mapped',
          clarisa_project: { id: 7, short_name: 'PRJ-7' },
          result_type: 'CapSharing',
          allowed_levels: [],
          version_locked: false,
          catalogs: []
        },
        status: 200,
        description: 'OK',
        successfulRequest: true,
        errorDetail: { errors: '', detail: '', description: '' }
      };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue(envelope);

      const result = await service.GET_PoolFundingHlosIndicators('19792');

      expect(result).toEqual(envelope);
    });

    it('should leave GET_SciencePrograms (catalog-wide) untouched (AC-01.5)', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SciencePrograms();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/science-programs', {});
    });

    it('should call GET_ActiveUsers without ?search when no argument is supplied', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ActiveUsers();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('users/active', {});
    });

    it('should call GET_ActiveUsers without ?search when an empty string is supplied', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ActiveUsers('');

      expect(mockToPromiseService.get).toHaveBeenCalledWith('users/active', {});
    });

    it('should append ?search=<encoded> when a non-empty search string is supplied', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ActiveUsers('Alice Smith');

      expect(mockToPromiseService.get).toHaveBeenCalledWith('users/active?search=Alice%20Smith', {});
    });
  });

  describe('POST methods', () => {
    it('should call POST_CreateOicr', () => {
      const body = { test: 'data' } as any;
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_CreateOicr(body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/oicr', body, {});
    });

    it('should call POST_CreateOicr with resultCode', () => {
      const body = { test: 'data' } as any;
      const resultCode = 123;
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_CreateOicr(body, resultCode);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/oicr?resultCode=123', body, {});
    });

    it('should call POST_Result', () => {
      const body = { test: 'data' };
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_Result(body);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('results', body, {});
    });

    it('should call POST_CreateResult', () => {
      const result = { test: 'data' } as any;
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_CreateResult(result);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('results/ai/formalize', result, {});
    });

    it('should call POST_DynamoFeedback', () => {
      const body = { test: 'data' };
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_DynamoFeedback(body);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('dynamo-feedback/save-data', body, {});
    });

    it('should call GET_DynamoFeedback', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_DynamoFeedback();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('dynamo-feedback/test-data', {});
    });

    it('should call GET_IssueCategories', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_IssueCategories();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('issue-categories', {});
    });

    it('should call POST_PartnerRequest', () => {
      const body = { test: 'data' };
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_PartnerRequest(body);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('tools/clarisa/manager/partner-request/create', body, {});
    });

    it('should call POST_Portfolio', () => {
      const body = {
        name: 'Portfolio',
        description: 'Description',
        start_year: 2026,
        end_year: 2030
      };
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_Portfolio(body);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('portfolios', body, {});
    });
  });

  describe('PATCH methods', () => {
    it('should call PATCH_Configuration', () => {
      const id = '123';
      const section = 'test';
      const body = { test: 'data' } as unknown as import('../interfaces/configuration.interface').Configuration;
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_Configuration(id, section, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('user/configuration/123?component=test', body, {});
    });

    it('should call PATCH_GeneralInformation', () => {
      const id = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_GeneralInformation(id, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/123/general-information', body, { useResultInterceptor: true });
    });

    it('should call PATCH_Partners', () => {
      const id = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_Partners(id, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/institutions/partners/by-result-id/123', body, { useResultInterceptor: true });
    });

    it('should call PATCH_InnovationDetails', () => {
      const resultCode = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_InnovationDetails(resultCode, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/innovation-dev/123', body, { useResultInterceptor: true });
    });

    it('should call PATCH_ResultEvidences', () => {
      const resultId = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_ResultEvidences(resultId, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/evidences/by-result-id/123', body, { useResultInterceptor: true });
    });

    it('should call PATCH_IpOwners', () => {
      const id = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_IpOwners(id, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/intellectual-property/123', body, { useResultInterceptor: true });
    });

    it('should call PATCH_CapacitySharing', () => {
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_CapacitySharing(body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/capacity-sharing/by-result-id/123', body, { useResultInterceptor: true });
    });

    it('should call PATCH_PolicyChange', () => {
      const id = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_PolicyChange(id, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/policy-change/by-result-id/123', body, { useResultInterceptor: true });
    });

    it('should call PATCH_Alignments', () => {
      const id = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_Alignments(id, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/123/alignments', body, { useResultInterceptor: true });
    });

    it('should call PATCH_Alignments with portfolio query params', () => {
      const id = 123;
      const body = { contracts: [] };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_Alignments(id, body, { portfolioId: 2, return: true });

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/123/alignments', body, {
        params: expect.any(Object),
        useResultInterceptor: true
      });
    });

    it('should call PATCH_ReportingCycle', () => {
      const resultCode = 123;
      const newReportYear = '2024';
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_ReportingCycle(resultCode, newReportYear);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/green-checks/new-reporting-cycle/123/year/2024', {});
    });

    it('should call PATCH_StatusChangeDate with newDate as query param', () => {
      const resultCode = 19547;
      const submissionHistoryId = 4687;
      const newDate = '2026-03-02T16:46:00.000Z';
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_StatusChangeDate(resultCode, submissionHistoryId, newDate);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith(
        'results/green-checks/change/status/date/19547/submission-history/4687?newDate=2026-03-02T16%3A46%3A00.000Z',
        {},
        { useResultInterceptor: true }
      );
    });

    it('should call PATCH_SubmitResult with comment', () => {
      const params = { resultCode: 123, comment: 'test comment', status: 1 } as any;
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_SubmitResult(params);

      expect(mockToPromiseService.post).toHaveBeenCalledWith(
        'results/status/workflow/change-status/123/to-status/1',
        { submission_comment: 'test comment' },
        {
          useResultInterceptor: true
        }
      );
    });

    it('should call PATCH_SubmitResult without comment', () => {
      const params = { resultCode: 123, status: 1 } as any;
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_SubmitResult(params);

      expect(mockToPromiseService.post).toHaveBeenCalledWith(
        'results/status/workflow/change-status/123/to-status/1',
        { submission_comment: '' },
        {
          useResultInterceptor: true
        }
      );
    });

    it('should call PATCH_SubmitResult with body', () => {
      const params = { resultCode: 123, comment: 'test comment', status: 1 } as any;
      const body = { test: 'data' } as any;
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_SubmitResult(params, body);

      expect(mockToPromiseService.post).toHaveBeenCalledWith(
        'results/status/workflow/change-status/123/to-status/1',
        { ...body, submission_comment: 'test comment' },
        {
          useResultInterceptor: true
        }
      );
    });

    it('should call PATCH_SubmitResult with body and null comment using empty string for submission_comment', () => {
      const params = { resultCode: 123, comment: null, status: 1 } as any;
      const body = { extra: 'field' } as any;
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_SubmitResult(params, body);

      expect(mockToPromiseService.post).toHaveBeenCalledWith(
        'results/status/workflow/change-status/123/to-status/1',
        { ...body, submission_comment: '' },
        { useResultInterceptor: true }
      );
    });

    it('should call POST_PrmsSync without v1 on results/:resultCode/prms-sync', () => {
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_PrmsSync(123);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('results/123/prms-sync', {}, { useResultInterceptor: true });
      const calledUrl = (mockToPromiseService.post as jest.Mock).mock.calls[0][0] as string;
      expect(calledUrl).not.toContain('v1/');
      expect(calledUrl).toBe('results/123/prms-sync');
    });

    it('should call GET_PrmsSyncHistory without a version segment', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PrmsSyncHistory(123);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/123/prms-sync/history', { useResultInterceptor: true });
      const calledUrl = (mockToPromiseService.get as jest.Mock).mock.calls[0][0] as string;
      expect(calledUrl).not.toContain('v1/');
      expect(calledUrl).toBe('results/123/prms-sync/history');
    });

    it('should call GET_PrmsPushStatus with pushYear, noCache and useResultInterceptor', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PrmsPushStatus(123, 2026);

      expect(mockToPromiseService.get).toHaveBeenCalledTimes(1);
      const [calledUrl, config] = (mockToPromiseService.get as jest.Mock).mock.calls[0] as [string, { params: HttpParams; noCache?: boolean; useResultInterceptor?: boolean }];
      expect(calledUrl).toBe('results/123/prms-sync');
      expect(calledUrl).not.toContain('v1/');
      expect(config.useResultInterceptor).toBe(true);
      expect(config.noCache).toBe(true);
      expect(config.params.get('pushYear')).toBe('2026');
    });

    it('should call PATCH_Feedback', () => {
      const body = { test: 'data' } as any;
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_Feedback(body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('reporting-feedback/send', body);
    });

    it('should call PATCH_PoolFundingTag with encoded code and useResultInterceptor option', () => {
      const code = 'AC-1594';
      const body = { is_pool_funding_contributor: true };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_PoolFundingTag(code, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('agresso/contracts/AC-1594/pool-funding-tag', body, { useResultInterceptor: true });
    });

    it('should call PATCH_PoolFundingTag with a code that needs URL-encoding', () => {
      const code = 'AC/1594 with space';
      const body = { is_pool_funding_contributor: false };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_PoolFundingTag(code, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith(`agresso/contracts/${encodeURIComponent(code)}/pool-funding-tag`, body, {
        useResultInterceptor: true
      });
    });

    it('should call PATCH_PoolFundingAlignment with v1-prefixed URL and has_contribution=true + lever_codes', () => {
      const resultCode = '19792';
      const body = {
        has_contribution: true,
        lever_codes: ['L1', 'L2']
      };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_PoolFundingAlignment(resultCode, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment', body, { useResultInterceptor: true });
    });

    it('should call PATCH_PoolFundingAlignment with has_contribution=false and no lever_codes', () => {
      const resultCode = '19792';
      const body = { has_contribution: false };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_PoolFundingAlignment(resultCode, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment', body, { useResultInterceptor: true });
    });

    it('should strip the STAR- prefix from the resultCode for PATCH_PoolFundingAlignment', () => {
      const resultCode = 'STAR-19792';
      const body = { has_contribution: true, lever_codes: ['L1'] };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_PoolFundingAlignment(resultCode, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('v1/results/19792/pool-funding-alignment', body, { useResultInterceptor: true });
    });
  });

  describe('DELETE methods', () => {
    it('should call DELETE_Result', () => {
      const resultCode = 123;
      (mockToPromiseService.delete as jest.Mock).mockResolvedValue({ data: {} });

      service.DELETE_Result(resultCode);

      expect(mockToPromiseService.delete).toHaveBeenCalledWith('results/123/delete', { useResultInterceptor: true });
    });
  });

  describe('Utility methods', () => {
    it('should clean body correctly', () => {
      const body = {
        stringValue: 'test',
        numberValue: 123,
        arrayValue: [1, 2, 3],
        objectValue: { key: 'value' },
        nullValue: null
      };

      service.cleanBody(body);

      expect(body.stringValue).toBe('');
      expect(body.numberValue).toBeNull();
      expect(body.arrayValue).toEqual([]);
      expect(body.objectValue).toBeNull();
      expect(body.nullValue).toBeNull();
    });

    it('should update signal body correctly', () => {
      const newBody = { newKey: 'newValue', nullKey: null };
      const updateSpy = jest.fn();

      service.updateSignalBody({ update: updateSpy } as any, newBody);

      expect(updateSpy).toHaveBeenCalledWith(expect.any(Function));
    });

    it('should invoke update callback so body is merged (cover update callback)', () => {
      const newBody = { a: 1, b: null };
      const updateSpy = jest.fn((fn: (prev: Record<string, unknown>) => Record<string, unknown>) => fn({ existing: true }));

      service.updateSignalBody({ update: updateSpy } as any, newBody);

      expect(updateSpy).toHaveBeenCalled();
      const result = updateSpy.mock.results[0].value;
      expect(result).toEqual({ existing: true, a: 1 });
    });

    it('should build find contracts params correctly', () => {
      const filters = {
        'current-user': true,
        'contract-code': 'TEST123',
        'project-name': 'Test Project',
        'principal-investigator': 'John Doe',
        lever: 'test-lever',
        status: 'active',
        'start-date': '2024-01-01',
        'end-date': '2024-12-31',
        'funding-type': 'BLR,RUN',
        'with-indicators': false
      };

      const result = (service as any).buildFindContractsParams(filters);

      expect(result.get('current-user')).toBe('true');
      expect(result.get('contract-code')).toBe('TEST123');
      expect(result.get('project-name')).toBe('Test Project');
      expect(result.get('principal-investigator')).toBe('John Doe');
      expect(result.get('lever')).toBe('test-lever');
      expect(result.get('status')).toBe('active');
      expect(result.get('start-date')).toBe('2024-01-01');
      expect(result.get('end-date')).toBe('2024-12-31');
      expect(result.get('funding-type')).toBe('BLR,RUN');
      expect(result.get('with-indicators')).toBe('false');
    });

    it('should build find contracts params with empty filters', () => {
      const result = (service as any).buildFindContractsParams();

      expect(result).toBeInstanceOf(HttpParams);
    });

    it('should build find contracts params with null/empty values', () => {
      const filters = {
        'current-user': true,
        'contract-code': '',
        'project-name': null,
        lever: undefined
      };

      const result = (service as any).buildFindContractsParams(filters);

      expect(result.get('current-user')).toBe('true');
      expect(result.get('contract-code')).toBeNull();
      expect(result.get('project-name')).toBeNull();
      expect(result.get('lever')).toBeNull();
    });

    it('should build find contracts params with zero and false values', () => {
      const filters = {
        limit: 0,
        'exclude-pooled-funding': false,
        'with-indicators': false
      };

      const result = (service as any).buildFindContractsParams(filters);

      expect(result.get('limit')).toBe('0');
      expect(result.get('exclude-pooled-funding')).toBe('false');
      expect(result.get('with-indicators')).toBe('false');
    });

    it('should include pool-funding-contributor in the URL when set (regression — T-BIL-TV-04 allowlist)', () => {
      const filters = {
        'current-user': false,
        'pool-funding-contributor': true,
        page: 1,
        limit: 50
      };

      const result = (service as any).buildFindContractsParams(filters);

      expect(result.get('pool-funding-contributor')).toBe('true');
    });
  });

  describe('Special methods', () => {
    it('should call saveErrors', () => {
      const error = { message: 'test error', original_error: {} } as any;
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.saveErrors(error);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('', { error }, { isAuth: environment.saveErrorsUrl });
    });

    it('should call GET_CurrentUser', () => {
      const token = 'test-token';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_CurrentUser(token);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('authorization/users/current', { isAuth: true, token });
    });

    it('should call GET_GithubVersion', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_GithubVersion();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('', { isAuth: expect.stringContaining(environment.frontVersionUrl), noCache: true });
    });
  });

  describe('Additional GET methods', () => {
    it('should call GET_Configuration', () => {
      const id = '123';
      const section = 'test';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_Configuration(id, section);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('user/configuration/123?component=test', {});
    });

    it('should call GET_ConfigurationByKey with encoded path segment', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_ConfigurationByKey('date-format');

      expect(mockToPromiseService.get).toHaveBeenCalledWith('configuration/date-format', {});
    });

    it('should call GET_ConfigurationByKey for dotted configuration key', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_ConfigurationByKey('BULK_UPLOAD.EMBED_INFO.URL');

      expect(mockToPromiseService.get).toHaveBeenCalledWith('configuration/BULK_UPLOAD.EMBED_INFO.URL', {});
    });

    it('should call GET_AppConfigList without query string when query is empty', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      await service.GET_AppConfigList();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('configuration', {});
    });

    it('should call GET_AppConfigList with encoded query params', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      await service.GET_AppConfigList({
        search: '  term  ',
        category: 'EMAIL',
        subcategory: 'SMTP',
        sortField: 'key',
        sortOrder: 'DESC'
      });

      const url = (mockToPromiseService.get as jest.Mock).mock.calls[0][0] as string;
      expect(url).toContain('configuration?');
      expect(url).toContain('search=term');
      expect(url).toContain('category=EMAIL');
      expect(url).toContain('subcategory=SMTP');
      expect(url).toContain('sort-field=key');
      expect(url).toContain('sort-order=DESC');
    });

    it('should call GET_AppConfigCategories', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      await service.GET_AppConfigCategories();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('configuration/categories-and-subcategories', {});
    });

    it('should call PATCH_AppConfigByKey with encoded key', async () => {
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });
      const body = { simple_value: 'updated' };

      await service.PATCH_AppConfigByKey('APP.FEATURE', body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('configuration/APP.FEATURE', body, {});
    });

    it('should call GET_UserStaff', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_UserStaff();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/staff', {});
    });

    it('should call GET_GeneralInformation', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_GeneralInformation(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/123/general-information', { loadingTrigger: true, useResultInterceptor: true });
    });

    it('should call GET_Versions', () => {
      const resultCode = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_Versions(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/versions/123', { useResultInterceptor: true });
    });

    it('should call GET_InnovationReadinessLevels', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_InnovationReadinessLevels();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/innovation-readiness-levels', {});
    });

    it('should call GET_InnovationCharacteristics', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_InnovationCharacteristics();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/innovation-characteristics', {});
    });

    it('should call GET_InnovationTypes', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_InnovationTypes();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/innovation-types', {});
    });

    it('should call GET_InstitutionTypes', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_InstitutionTypes();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/institutions-types', {});
    });

    it('should call GET_SubInstitutionTypes without code', () => {
      const depthLevel = 2;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SubInstitutionTypes(depthLevel);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/institutions-types/depth-level/2', {});
    });

    it('should call GET_SubInstitutionTypes with code', () => {
      const depthLevel = 2;
      const code = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SubInstitutionTypes(depthLevel, code);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/institutions-types/depth-level/2?code=123', {});
    });

    it('should call GET_ActorTypes', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ActorTypes();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/actor-types', {});
    });

    it('should call GET_Partners', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_Partners(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/institutions/by-result-id/123?role=partners', {
        loadingTrigger: true,
        useResultInterceptor: true
      });
    });

    it('should call GET_InnovationDevCard', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_InnovationDevCard(123);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/innovation-use/innovation-dev-card/123', { useResultInterceptor: true });
    });

    it('should call GET_InnovationDetails', () => {
      const resultCode = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_InnovationDetails(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/innovation-dev/123', { loadingTrigger: true, useResultInterceptor: true });
    });

    it('should call GET_ResultEvidences', () => {
      const resultId = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_ResultEvidences(resultId);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/evidences/principal/123', { loadingTrigger: true, useResultInterceptor: true });
    });

    // @akili-spec institutional-performance/institutional-indicators T-03 (D-KPI-14) — optional portfolioId on the by-key read.
    describe('GET_ControlListValuesByKey', () => {
      const queryOf = () => ((mockToPromiseService.get as jest.Mock).mock.calls[0][1].params as HttpParams).toString();

      beforeEach(() => {
        (mockToPromiseService.get as jest.Mock).mockClear();
        (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      });

      it('sends only activeOnly when portfolioId is omitted (existing callers unchanged)', () => {
        service.GET_ControlListValuesByKey('org.level', true);

        expect((mockToPromiseService.get as jest.Mock).mock.calls[0][0]).toBe('control-lists/by-key/org.level/values');
        expect(queryOf()).toBe('activeOnly=true');
      });

      it('appends portfolioId when given', () => {
        service.GET_ControlListValuesByKey('kpi.unit_of_measure', false, 7);

        expect(queryOf()).toBe('activeOnly=false&portfolioId=7');
      });

      it('appends portfolioId 0 too (only null/undefined are omitted)', () => {
        service.GET_ControlListValuesByKey('kpi.direction', true, 0);

        expect(queryOf()).toBe('activeOnly=true&portfolioId=0');
      });
    });

    it('should call GET_Years without parameters', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Years();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/year', { params: new HttpParams() });
    });

    it('should call GET_Years with resultCode', () => {
      const resultCode = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Years(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/year', { params: new HttpParams().set('resultCode', '123') });
    });

    it('should call GET_Years with resultCode and reportYear', () => {
      const resultCode = 123;
      const reportYear = 2024;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Years(resultCode, reportYear);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/year', {
        params: new HttpParams().set('resultCode', '123').set('reportYear', '2024')
      });
    });

    it('should call GET_IpOwners', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_IpOwners();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/intellectual-property/owners', { loadingTrigger: true });
    });

    it('should call GET_ApplicationOptions', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ApplicationOptions();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/intellectual-property/application-options', { loadingTrigger: true });
    });

    it('should call GET_DisseminationQualifications without id', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_DisseminationQualifications();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('dissemination-qualifications', {});
    });

    it('should call GET_DisseminationQualifications with id', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_DisseminationQualifications(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('dissemination-qualifications/123', {});
    });

    it('should call GET_ToolFunctions', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ToolFunctions();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tool-functions', {});
    });

    it('should call GET_ExpansionPotentials', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ExpansionPotentials();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('expansion-potentials', {});
    });

    it('should call GET_IpOwner', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_IpOwner(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/intellectual-property/123', {
        loadingTrigger: true,
        useResultInterceptor: true
      });
    });

    it('should call GET_CapacitySharing', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_CapacitySharing();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/capacity-sharing/by-result-id/123', {
        loadingTrigger: true,
        useResultInterceptor: true
      });
    });

    it('should call GET_PolicyChange', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_PolicyChange(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/policy-change/by-result-id/123', {
        loadingTrigger: true,
        useResultInterceptor: true
      });
    });

    it('should call GET_Alignments', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_Alignments(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/123/alignments', {
        loadingTrigger: true,
        useResultInterceptor: true
      });
    });

    it('should call GET_Alignments with portfolio query params', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_Alignments(id, { portfolioId: 2, return: true });

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/123/alignments', {
        params: expect.any(Object),
        loadingTrigger: true,
        useResultInterceptor: true
      });
    });

    it('should call GET_SessionFormat', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SessionFormat();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('session/format', {});
    });

    it('should call GET_SessionType', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SessionType();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('session/type', {});
    });

    it('should call GET_Degrees', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Degrees();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('degree', {});
    });

    it('should call GET_SessionLength', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SessionLength();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('session/length', {});
    });

    it('should call GET_Gender', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Gender();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('gender', {});
    });

    it('should call GET_Metadata', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_Metadata(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/123/metadata', {
        useResultInterceptor: true
      });
    });

    it('should call GET_Countries without params', () => {
      (mockToPromiseService.getWithParams as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Countries();

      expect(mockToPromiseService.getWithParams).toHaveBeenCalledWith('tools/clarisa/countries', undefined);
    });

    it('should call GET_Countries with params', () => {
      const params = { 'is-sub-national': true };
      (mockToPromiseService.getWithParams as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Countries(params);

      expect(mockToPromiseService.getWithParams).toHaveBeenCalledWith('tools/clarisa/countries', {
        'is-sub-national': 'true'
      });
    });

    it('should call GET_DeliveryModalities', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_DeliveryModalities();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('delivery-modalities', {});
    });

    it('should call GET_Languages', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Languages();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/languages', {});
    });

    it('should call GET_SessionPurpose', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SessionPurpose();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('session/purpose', {});
    });

    it('should call GET_ContractsByUser', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ContractsByUser();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/results/current-user', {});
    });

    it('should call GET_FindContracts without filters', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_FindContracts();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/find-contracts', { params: new HttpParams() });
    });

    it('should call GET_FindContracts with filters', () => {
      const filters = {
        'current-user': true,
        'contract-code': 'TEST123',
        'project-name': 'Test Project'
      };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_FindContracts(filters);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/find-contracts', { params: expect.any(HttpParams) });
    });

    it('should call GET_FindContracts with funding-type filter', () => {
      const filters = {
        'current-user': false,
        'funding-type': 'BLR,RUN'
      };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_FindContracts(filters);

      const callArgs = (mockToPromiseService.get as jest.Mock).mock.calls.at(-1);
      expect(callArgs?.[0]).toBe('agresso/contracts/find-contracts');
      expect(callArgs?.[1].params.get('funding-type')).toBe('BLR,RUN');
    });

    it('should call GET_ResultsCount', () => {
      const agreementId = 'TEST123';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_ResultsCount(agreementId);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/TEST123/results/count', {});
    });

    it('should call GET_TopContributorsContracts', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_TopContributorsContracts('A100', 5);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-contributors-contracts?contract-id=A100&limit=5', {});
    });

    it('should call GET_TopPartners', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_TopPartners('A100', 5);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-partners?contract-id=A100&limit=5', {});
    });

    it('should call GET_TopMainContactPersons', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_TopMainContactPersons('A100', 5);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-main-contact-persons?contract-id=A100&limit=5', {});
    });

    it('should call GET_TopMainContactPersons with the default limit', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_TopMainContactPersons('A100');
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-main-contact-persons?contract-id=A100&limit=5', {});
    });

    it('should call GET_TopPrimaryLevers', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_TopPrimaryLevers('A100', 5);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-primary-levers?contract-id=A100&limit=5', {});
    });

    it('should call GET_GeoScope', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_GeoScope('A100', 5);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/geo-scope?contract-id=A100&limit=5', {});
    });

    it('should call GET_ResultsByContractId', () => {
      const contractId = 'TEST123';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ResultsByContractId(contractId);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/contracts/TEST123', {});
    });

    it('should call GET_ResultsStatus', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ResultsStatus();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/status/result-amount/current-user', {});
    });

    it('should call GET_AllResultStatus', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_AllResultStatus();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/status', {});
    });

    it('should call GET_IndicatorsResultsAmount', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_IndicatorsResultsAmount();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('indicators/results-amount/current-user', {});
    });

    it('should call GET_LatestResults', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_LatestResults();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/last-updated/current-user?limit=3', {});
    });

    it('should call GET_GeoLocation', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_GeoLocation(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/123/geo-location', {
        loadingTrigger: true,
        useResultInterceptor: true
      });
    });

    it('should call GET_Regions', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_Regions();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/regions', {});
    });

    it('should call GET_GeoSearch', () => {
      const scope = 'countries';
      const search = 'test';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_GeoSearch(scope, search);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/manager/opensearch/countries/search?query=test', {});
    });

    it('should call GET_OpenSearchCountries', () => {
      const search = 'test';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_OpenSearchCountries(search);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/manager/opensearch/countries/search?query=test', {});
    });

    it('should call GET_OpenSearchSubNationals without filters', () => {
      const search = 'test';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_OpenSearchSubNationals(search);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/manager/opensearch/subnational/search?query=test', {});
    });

    it('should call GET_OpenSearchSubNationals with filters', () => {
      const search = 'test';
      const filters = { country: 'US' };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_OpenSearchSubNationals(search, filters);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/manager/opensearch/subnational/search?query=test&country=US', {});
    });

    it('should call GET_OpenSearchResult', () => {
      const search = 'test';
      const sampleSize = 10;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_OpenSearchResult(search, sampleSize);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('opensearch/result/search?query=test&sample-size=10', {});
    });

    it('should call GET_AnnouncementSettingAvailable', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_AnnouncementSettingAvailable();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('announcement-setting/available', {});
    });

    it('should call GET_AllSubmitionStatus', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_AllSubmitionStatus();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/green-checks/change/status', {});
    });

    it('should call GET_ReviewStatuses', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ReviewStatuses();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/status/review-statuses', {});
    });

    it('should call GET_ResultStatus with id', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      await service.GET_ResultStatus('456');

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/status/456', {});
    });

    it('should call GET_NextStep with only resultCode', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      await service.GET_NextStep(123);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/status/workflow/result/123/next-step', {});
    });

    it('should call GET_NextStep with reportingPlatforms and reportYear', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      await service.GET_NextStep(123, 'STAR', 2024);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(
        'results/status/workflow/result/123/next-step?reportingPlatforms=STAR&reportYear=2024',
        {}
      );
    });

    it('should call GET_GreenChecks', () => {
      const resultCode = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_GreenChecks(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/green-checks/123', {});
    });

    it('should call GET_SubmitionHistory', () => {
      const resultCode = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_SubmitionHistory(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/green-checks/history/123', {
        useResultInterceptor: true
      });
    });

    it('should call GET_MaturityLevels', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_MaturityLevels();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('maturity-levels', {});
    });

    it('should call GET_OicrResults', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_OicrResults();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('temp/oicrs', {});
    });

    it('should call GET_ValidateTitle', () => {
      const title = 'Test Title';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_ValidateTitle(title);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/validate-title?title=Test Title', {});
    });

    it('should call GET_ValidateTitle with empty title', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_ValidateTitle('');

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/validate-title', {});
    });

    it('should call PATCH_Oicr', () => {
      const id = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_Oicr(id, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/oicr/123', body, { useResultInterceptor: true });
    });

    it('should call GET_Oicr', () => {
      const id = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_Oicr(id);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/oicr/123', { loadingTrigger: true, useResultInterceptor: true });
    });

    it('should call GET_AllianceStaff', () => {
      const groupId = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_AllianceStaff(groupId);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/alliance-user-staff/by-groups/map?groupId=123', {});
    });

    it('should call GET_AllianceStaff without groupId', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_AllianceStaff(0);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/alliance-user-staff/by-groups/map', {});
    });

    it('should call GET_GreenChecks with platform', () => {
      const resultCode = 123;
      const platform = 'test-platform';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_GreenChecks(resultCode, platform);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/green-checks/123?reportingPlatforms=test-platform', {});
    });

    it('should call GET_Metadata with platform', () => {
      const id = 123;
      const platform = 'test-platform';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_Metadata(id, platform);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/123/metadata', {
        useResultInterceptor: true,
        platform: 'test-platform'
      });
    });

    it('should call GET_ContractsByUser with order parameters', () => {
      const orderField = 'name';
      const direction = 'asc';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ContractsByUser(orderField, direction);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/results/current-user&order-field=name&direction=asc', {});
    });

    it('should call GET_ContractsByUser with only orderField', () => {
      const orderField = 'name';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ContractsByUser(orderField);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/results/current-user&order-field=name', {});
    });

    it('should call GET_ContractsByUser with only direction', () => {
      const direction = 'asc';
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_ContractsByUser(undefined, direction);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/results/current-user&direction=asc', {});
    });

    it('should call the three OICR 2026 catalog GETs', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });

      service.GET_OicrAudiences();
      service.GET_OicrThematicKeywords();
      service.GET_QuantificationUnitCategories();

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/oicr/catalogs/audiences', {});
      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/oicr/catalogs/thematic-keywords', {});
      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/oicr/catalogs/quantification-unit-categories', {});
    });

    it('should post the optional orcid with the author/contact body', () => {
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.POST_AutorContact({ user_id: 5, informative_role_id: 2, orcid: '0000-0002-1825-0097' }, 77);

      expect(mockToPromiseService.post).toHaveBeenCalledWith(
        'result-user/author-contact/save-by-result/77',
        { user_id: 5, informative_role_id: 2, orcid: '0000-0002-1825-0097' },
        {}
      );
    });

    it('should call GET_OICRDetails', () => {
      const resultCode = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_OICRDetails(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/oicr/details/123', {});
    });

    it('should call GET_OicrWordTemplate through getBlob without useResultInterceptor', async () => {
      const blob = new Blob(['PK']);
      (mockToPromiseService.getBlob as jest.Mock).mockResolvedValue(blob);

      const result = await service.GET_OicrWordTemplate(554);

      expect(result).toBe(blob);
      expect(mockToPromiseService.getBlob).toHaveBeenCalledWith('results/oicr/word-template/554');
      expect((mockToPromiseService.getBlob as jest.Mock).mock.calls[0]).toEqual(['results/oicr/word-template/554']);
    });

    it('should call GET_OICRModal', () => {
      const resultCode = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_OICRModal(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/oicr/123/modal', {});
    });

    it('should call GET_OICRMetadata', () => {
      const resultCode = 123;
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_OICRMetadata(resultCode);

      expect(mockToPromiseService.get).toHaveBeenCalledWith('temp/oicrs/123/metadata', {});
    });

    it('should call GET_OICRMetadata with the source of an OICR from results', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });

      service.GET_OICRMetadata(3311, 'result');

      expect(mockToPromiseService.get).toHaveBeenCalledWith('temp/oicrs/3311/metadata?source=result', {});
    });

    it('should call fastResponse', () => {
      const body = { prompt: 'test', input_text: 'test input' };
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });

      service.fastResponse(body);

      expect(mockToPromiseService.post).toHaveBeenCalledWith('fast-response', body, {
        isAuth: environment.fastResponseUrl,
        clarisaApiKey: true
      });
    });
  });

  describe('Additional PATCH methods', () => {
    it('should call PATCH_GeoLocation', () => {
      const id = 123;
      const body = { test: 'data' };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_GeoLocation(id, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('results/123/geo-location', body, { useResultInterceptor: true });
    });
  });

  describe('GET_Results method', () => {
    const v2Base = 'v2/results?page=1&limit=10000&sort-order=DESC&sort-field=code';
    const ownFalse = '&only-own-results=false';

    it('should call GET_Results with basic filter', async () => {
      const resultFilter = { 'indicator-codes-tabs': [101, 102] };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results(resultFilter);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`${v2Base}&indicators=101%2C102${ownFalse}`, {});
    });

    it('should call GET_Results with indicator-codes-filter', async () => {
      const resultFilter = { 'indicator-codes-filter': [101, 102] };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results(resultFilter);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`${v2Base}&indicators=101%2C102${ownFalse}`, {});
    });

    it('should call GET_Results with resultConfig (ignored in v2 query string)', async () => {
      const resultFilter = {};
      const resultConfig: import('../interfaces/result/result.interface').ResultConfig = { 'audit-data': true, 'result-status': false };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results(resultFilter, resultConfig);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`${v2Base}${ownFalse}`, {});
    });

    it('should call GET_Results with complex filters', async () => {
      const resultFilter: import('../interfaces/result/result.interface').ResultFilter = {
        'indicator-codes-tabs': [101],
        'status-codes': [1, 2],
        years: [2024]
      };
      const resultConfig: import('../interfaces/result/result.interface').ResultConfig = { 'audit-data': true };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results(resultFilter, resultConfig);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`${v2Base}&indicators=101&status-codes=1%2C2&years=2024${ownFalse}`, {});
    });

    it('should call GET_Results with empty arrays', async () => {
      const resultFilter = {
        'indicator-codes-tabs': [],
        status: ['active']
      };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results(resultFilter as import('../interfaces/result/result.interface').ResultFilter);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`${v2Base}&status=active${ownFalse}`, {});
    });

    it('should call GET_Results with no parameters', async () => {
      const resultFilter = {};
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results(resultFilter);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`${v2Base}${ownFalse}`, {});
    });

    it('should map pagination and search query params', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results({}, undefined, {
        page: 2,
        limit: 25,
        sortField: 'result-title',
        sortOrder: 'ASC',
        search: 'hello world'
      });

      expect(mockToPromiseService.get).toHaveBeenCalledWith(
        'v2/results?page=2&limit=25&sort-order=ASC&sort-field=result-title&search=hello%20world&only-own-results=false',
        {}
      );
    });

    it('should send only-own-results true when create-user-codes filter is set', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results({ 'create-user-codes': ['356'] } as import('../interfaces/result/result.interface').ResultFilter);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(
        'v2/results?page=1&limit=10000&sort-order=DESC&sort-field=code&only-own-results=true',
        {}
      );
    });

    it('should use indicator-codes when tabs and filter are empty', async () => {
      const resultFilter = { 'indicator-codes': [7, 8] };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: { data: [], total: 0 } });

      await service.GET_Results(resultFilter);

      expect(mockToPromiseService.get).toHaveBeenCalledWith(`${v2Base}&indicators=7%2C8${ownFalse}`, {});
    });

    it('should set total from rows length when envelope has no total or pagination.total', async () => {
      const row = {
        result_id: 2,
        result_official_code: 200,
        platform_code: 'PRMS',
        title: 'Row',
        indicator_id: 1
      };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({
        data: {
          data: [row]
        }
      });

      const out = await service.GET_Results({});

      expect(out.data?.total).toBe(1);
      expect(out.data?.results?.length).toBe(1);
      expect(out.data?.pagination).toBeUndefined();
    });

    it('should use envelope total when data is not an array', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({
        data: {
          data: { notAnArray: true } as unknown as [],
          total: 42
        }
      });

      const out = await service.GET_Results({});

      expect(out.data?.total).toBe(42);
      expect(out.data?.results?.length).toBe(0);
    });

    it('should unwrap when raw.data is a row array', async () => {
      const row = {
        result_id: 3,
        result_official_code: 300,
        platform_code: 'STAR',
        title: 'Arr',
        indicator_id: 1
      };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({
        data: [row]
      });

      const out = await service.GET_Results({});

      expect(out.data?.total).toBe(1);
      expect(out.data?.results?.length).toBe(1);
    });

    it('should unwrap v2 envelope with nested pagination.total for table totalRecords', async () => {
      const row = {
        result_id: 1,
        result_official_code: 100,
        platform_code: 'PRMS',
        title: 'T',
        indicator_id: 1,
        status_id: 4,
        status_name: 'Draft'
      };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({
        data: {
          data: [row],
          pagination: {
            total: 3472,
            page: 1,
            limit: 25,
            pageSize: 25,
            totalPages: 139,
            hasNextPage: true,
            hasPreviousPage: false
          }
        }
      });

      const out = await service.GET_Results({}, undefined, { page: 1, limit: 25 });

      expect(out.data?.total).toBe(3472);
      expect(out.data?.results?.length).toBe(1);
      expect(out.data?.pagination?.total).toBe(3472);
      expect(out.data?.pagination?.hasNextPage).toBe(true);
    });
  });

  describe('GET_ResultCenterXlsx', () => {
    it('should call getBlob with reports path and params aligned with GET_Results (no page/limit)', async () => {
      const blob = new Blob(['x']);
      (mockToPromiseService.getBlob as jest.Mock).mockResolvedValue(blob);

      const result = await service.GET_ResultCenterXlsx(
        { 'indicator-codes-tabs': [101], 'status-codes': [1, 2] },
        { sortField: 'result-title', sortOrder: 'ASC', search: 'hello' }
      );

      expect(result).toBe(blob);
      expect(mockToPromiseService.getBlob).toHaveBeenCalledWith('reports/resultCenter/xlsx', {
        params: expect.any(HttpParams)
      });
      const params = (mockToPromiseService.getBlob as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('sort-order')).toBe('ASC');
      expect(params.get('sort-field')).toBe('result-title');
      expect(params.get('search')).toBe('hello');
      expect(params.get('indicators')).toBe('101');
      expect(params.get('status-codes')).toBe('1,2');
      expect(params.get('only-own-results')).toBe('false');
    });

    it('should send only-own-results true when create-user-codes is set', async () => {
      (mockToPromiseService.getBlob as jest.Mock).mockResolvedValue(new Blob());

      await service.GET_ResultCenterXlsx({ 'create-user-codes': ['356'] } as import('../interfaces/result/result.interface').ResultFilter, {});

      const params = (mockToPromiseService.getBlob as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('only-own-results')).toBe('true');
    });

    it('should map indicators from indicator-codes-filter when tabs are absent', async () => {
      (mockToPromiseService.getBlob as jest.Mock).mockResolvedValue(new Blob());

      await service.GET_ResultCenterXlsx({ 'indicator-codes-filter': [55, 66] }, {});

      const params = (mockToPromiseService.getBlob as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('indicators')).toBe('55,66');
    });

    it('should map indicators from indicator-codes when tabs and filter are absent', async () => {
      (mockToPromiseService.getBlob as jest.Mock).mockResolvedValue(new Blob());

      await service.GET_ResultCenterXlsx({ 'indicator-codes': [7, 8] }, {});

      const params = (mockToPromiseService.getBlob as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('indicators')).toBe('7,8');
    });
  });

  describe('GET_BilateralMappingXlsx', () => {
    it('calls getBlobResponse on reports/bilateralMapping/xlsx with search, status and source only', async () => {
      const file = { blob: new Blob(['x']), headers: new HttpHeaders() };
      (mockToPromiseService.getBlobResponse as jest.Mock).mockResolvedValue(file);

      const result = await service.GET_BilateralMappingXlsx({ search: 'rice', status: 'inactive', source: 'DERIVED' });

      expect(result).toBe(file);
      expect(mockToPromiseService.getBlob).not.toHaveBeenCalled();
      expect(mockToPromiseService.getBlobResponse).toHaveBeenCalledWith('reports/bilateralMapping/xlsx', {
        params: expect.any(HttpParams)
      });
      const params = (mockToPromiseService.getBlobResponse as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('search')).toBe('rice');
      expect(params.get('status')).toBe('inactive');
      expect(params.get('source')).toBe('DERIVED');
      expect(params.get('page')).toBeNull();
      expect(params.get('limit')).toBeNull();
      expect(params.get('is_active')).toBeNull();
    });

    it('omits status and source when they are all, and omits an empty search', async () => {
      (mockToPromiseService.getBlobResponse as jest.Mock).mockResolvedValue({ blob: new Blob(['x']), headers: new HttpHeaders() });

      await service.GET_BilateralMappingXlsx({ search: '   ', status: 'all' });

      const params = (mockToPromiseService.getBlobResponse as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.keys().length).toBe(0);
    });
  });

  describe('GET_ResultPdfReport', () => {
    it('should request the PDF report envelope with params and return the report URL response', async () => {
      const response = {
        data: 'https://microservice-reports.s3.amazonaws.com/STAR-result-22603_20260623_1457',
        status: 200,
        description: 'PDF report sections were found correctly',
        timestamp: '2026-06-23T14:57:23.433Z',
        path: '/api/reports/19821/pdf?is-html=false&report_name=cap_sharing&reportingPlatforms=STAR'
      };
      (mockToPromiseService.get as jest.Mock).mockResolvedValue(response);

      const result = await service.GET_ResultPdfReport('STAR-22603', 'STAR');

      expect(result).toBe(response);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('reports/STAR-22603/pdf', {
        params: expect.any(HttpParams)
      });
      expect(mockToPromiseService.getBlob).not.toHaveBeenCalledWith(expect.stringContaining('reports/STAR-22603/pdf'), expect.anything());

      const params = (mockToPromiseService.get as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('is-html')).toBe('false');
      expect(params.get('report_name')).toBe('cap_sharing');
      expect(params.get('reportingPlatforms')).toBe('STAR');
    });

    it('should use STAR as the default reporting platform', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: 'pdf-url' });

      await service.GET_ResultPdfReport('STAR-8');

      const params = (mockToPromiseService.get as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('reportingPlatforms')).toBe('STAR');
    });

    it('should include reportYear when provided', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: 'pdf-url' });

      await service.GET_ResultPdfReport('8', 'STAR', 2026);

      const params = (mockToPromiseService.get as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('reportYear')).toBe('2026');
    });

    it('should omit reportYear when not provided', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: 'pdf-url' });

      await service.GET_ResultPdfReport('8', 'STAR');

      const params = (mockToPromiseService.get as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('reportYear')).toBeNull();
    });

    it('should use inn_dev as report_name when provided', async () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: 'pdf-url' });

      await service.GET_ResultPdfReport('8', 'STAR', 2026, 'inn_dev');

      const params = (mockToPromiseService.get as jest.Mock).mock.calls[0][1].params as HttpParams;
      expect(params.get('report_name')).toBe('inn_dev');
      expect(params.get('reportYear')).toBe('2026');
    });
  });

  describe('Additional GET methods', () => {
    it('should call GET_InformativeRoles', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_InformativeRoles();
      expect(mockToPromiseService.get).toHaveBeenCalledWith('informative-roles', {});
    });

    it('should call GET_GlobalTargets with impactAreaId', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_GlobalTargets(1);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/global-targets/impact-area/1', {});
    });

    it('should call GET_ImpactAreaScores', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_ImpactAreaScores();
      expect(mockToPromiseService.get).toHaveBeenCalledWith('impact-area-score', {});
    });

    it('should call GET_ReferencesType', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_ReferencesType();
      expect(mockToPromiseService.get).toHaveBeenCalledWith('notable-reference-types', {});
    });

    it('should call GET_GeneralReport', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_GeneralReport();
      expect(mockToPromiseService.get).toHaveBeenCalledWith('results/general-report/all', {});
    });

    it('should call GET_TopContributorsContracts with encoded contract id and default limit', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_TopContributorsContracts('A 100/1');
      expect(mockToPromiseService.get).toHaveBeenCalledWith(
        'agresso/contracts/reports/top-contributors-contracts?contract-id=A%20100%2F1&limit=5',
        {}
      );
    });

    it('should call GET_TopPartners with encoded contract id and custom limit', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_TopPartners('A 100/1', 8);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-partners?contract-id=A%20100%2F1&limit=8', {});
    });

    it('should call GET_TopPartners with the default limit', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_TopPartners('A 100/1');
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-partners?contract-id=A%20100%2F1&limit=5', {});
    });

    it('should call GET_TopPrimaryLevers with encoded contract id and custom limit', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_TopPrimaryLevers('A 100/1', 4);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-primary-levers?contract-id=A%20100%2F1&limit=4', {});
    });

    it('should call GET_TopPrimaryLevers with the default limit', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_TopPrimaryLevers('A 100/1');
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/top-primary-levers?contract-id=A%20100%2F1&limit=5', {});
    });

    it('should call GET_ContractStaff with encoded contract id', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_ContractStaff('A 100/1');
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/contract-staff?contract-id=A%20100%2F1', {});
    });

    it('should call GET_GeoScope with encoded contract id and default limit', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_GeoScope('A 100/1');
      expect(mockToPromiseService.get).toHaveBeenCalledWith('agresso/contracts/reports/geo-scope?contract-id=A%20100%2F1&limit=5', {});
    });

    it('should call GET_LinkedResults with id', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_LinkedResults(123);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('link-results/details/123', {
        loadingTrigger: true,
        useResultInterceptor: true
      });
    });

    it('should call PATCH_LinkedResults with id and body', () => {
      const body = { id: 123, linked_results: [] };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });
      service.PATCH_LinkedResults(123, body);
      expect(mockToPromiseService.patch).toHaveBeenCalledWith('link-results/details/123', body, {
        useResultInterceptor: true
      });
    });

    it('should call GET_ImpactAreas', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_ImpactAreas();
      expect(mockToPromiseService.get).toHaveBeenCalledWith('tools/clarisa/impact-areas', {});
    });

    it('should call POST_feedback with body', () => {
      const body = { interaction_id: 1, feedback: 'positive' };
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });
      service.POST_feedback(body);
      expect(mockToPromiseService.post).toHaveBeenCalledWith('interactions', body, {
        isAuth: environment.feedbackUrl
      });
    });

    it('should call GET_LeverStrategicOutcomes with leverId', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_LeverStrategicOutcomes(5);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('lever-strategic-outcome/by-lever/5', {});
    });

    it('should call GET_LeverSdgTargets with only_sdg_targets query when second arg true (default)', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_LeverSdgTargets(3, true);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('lever-sdg-targets/by-lever/3?only_sdg_targets=true', {});
    });

    it('should call GET_LeverSdgTargets with default onlySdgTargets when second arg omitted', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_LeverSdgTargets(4);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('lever-sdg-targets/by-lever/4?only_sdg_targets=true', {});
    });

    it('should call GET_LeverSdgTargets without query when onlySdgTargets is false', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_LeverSdgTargets(3, false);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('lever-sdg-targets/by-lever/3', {});
    });

    it('should call GET_LeverSdgTargetMappings on lever-sdg-targets', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: [] });
      service.GET_LeverSdgTargetMappings();
      expect(mockToPromiseService.get).toHaveBeenCalledWith('lever-sdg-targets', {});
    });

    it('should call PATCH_LeverSdgTargets with list body', () => {
      const body = { leverSdgTargetList: [{ id: 0, lever_id: 1, sdg_target_id: 2 }] };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });
      service.PATCH_LeverSdgTargets(body);
      expect(mockToPromiseService.patch).toHaveBeenCalledWith('lever-sdg-targets', body, {});
    });

    it('should call PATCH_Portfolio with id in path', () => {
      const body = {
        name: 'Portfolio',
        description: 'Description',
        start_year: 2026,
        end_year: 2030
      };
      (mockToPromiseService.patch as jest.Mock).mockResolvedValue({ data: {} });

      service.PATCH_Portfolio(7, body);

      expect(mockToPromiseService.patch).toHaveBeenCalledWith('portfolios/7', body, {});
    });

    it('should call DELETE_LeverSdgTargetMapping for id in path', () => {
      (mockToPromiseService.delete as jest.Mock).mockResolvedValue({ data: {} });
      service.DELETE_LeverSdgTargetMapping(42);
      expect(mockToPromiseService.delete).toHaveBeenCalledWith('lever-sdg-targets/42', {});
    });

    it('should call DELETE_Portfolio with id in path', () => {
      (mockToPromiseService.delete as jest.Mock).mockResolvedValue({ data: {} });

      service.DELETE_Portfolio(7);

      expect(mockToPromiseService.delete).toHaveBeenCalledWith('portfolios/7', {});
    });

    it('should call GET_AutorContact with resultCode', () => {
      (mockToPromiseService.get as jest.Mock).mockResolvedValue({ data: {} });
      service.GET_AutorContact(12345);
      expect(mockToPromiseService.get).toHaveBeenCalledWith('result-user/author-contact/by-result/12345', {
        useResultInterceptor: true
      });
    });

    it('should call POST_AutorContact with body and resultCode', () => {
      const body = { user_id: 1, informative_role_id: 2 };
      (mockToPromiseService.post as jest.Mock).mockResolvedValue({ data: {} });
      service.POST_AutorContact(body, 12345);
      expect(mockToPromiseService.post).toHaveBeenCalledWith('result-user/author-contact/save-by-result/12345', body, {});
    });

    it('should call DELETE_AutorContact with resultUserId and resultId', () => {
      (mockToPromiseService.delete as jest.Mock).mockResolvedValue({ data: {} });
      service.DELETE_AutorContact(10, 12345);
      expect(mockToPromiseService.delete).toHaveBeenCalledWith('result-user/author-contact/10/by-result/12345', {
        useResultInterceptor: true
      });
    });
  });

  // @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor (T-07)
  describe('Pooled Funding Monitor — GET urls', () => {
    const urlOf = () => (mockToPromiseService.get as jest.Mock).mock.calls.at(-1)?.[0] as string;

    it('summary carries the scope', () => {
      service.GET_PfmSummary('all');
      expect(urlOf()).toBe('pooled-funding-monitor/summary?scope=all');
    });

    it('queue omits empty params', () => {
      service.GET_PfmQueue({ scope: 'mine', project: null, sp: 'SP01', type: 3, chip: null });
      expect(urlOf()).toBe('pooled-funding-monitor/queue?scope=mine&sp=SP01&type=3');
    });

    it('synced results carry the filters and paging, and omit the empty ones', () => {
      service.GET_PfmSyncedResults({ scope: 'all', sp: 'SP01', type: null, status: 'pending_review', search: 'a b', page: 2, limit: 10 });
      expect(urlOf()).toBe('pooled-funding-monitor/synced-results?scope=all&sp=SP01&status=pending_review&search=a%20b&page=2&limit=10');
    });

    it('project results encode the code and reuse the query', () => {
      service.GET_PfmProjectResults('A 1/2', { scope: 'all', chip: 'synced' });
      expect(urlOf()).toBe('pooled-funding-monitor/queue/projects/A%201%2F2/results?scope=all&chip=synced');
    });
  });

  // @akili-spec docs/specs/changes/my-pi-delegates-admin-scope
  describe('PI Delegates — scope query parameter', () => {
    const urlOf = () => (mockToPromiseService.get as jest.Mock).mock.calls.at(-1)?.[0] as string;

    it.each([
      ['GET_PIDelegatesByUserProjects', 'pi-delegates/by-user/projects'],
      ['GET_PIDelegatesByUserPeople', 'pi-delegates/by-user/people'],
      ['GET_PiDelegateAccess', 'pi-delegates/by-user/access']
    ] as const)('%s appends &scope=all only when a scope is given', (method, path) => {
      (service[method] as (id: number, scope?: 'all') => unknown)(7);
      expect(urlOf()).toBe(`${path}?user_id=7`);

      (service[method] as (id: number, scope?: 'all') => unknown)(7, 'all');
      expect(urlOf()).toBe(`${path}?user_id=7&scope=all`);
    });

    it('history carries the scope on the by-person branch', () => {
      service.GET_PIDelegatesHistory({ delegate_user_id: 42, scope: 'all' });
      expect(urlOf()).toBe('pi-delegates/history?delegate_user_id=42&scope=all');
    });

    it('history without a scope is unchanged', () => {
      service.GET_PIDelegatesHistory({ project_id: 'INIT-268' });
      expect(urlOf()).toBe('pi-delegates/history?project_id=INIT-268');
    });
  });
});

// T-01 c1/c2 — these three Innovation Use methods are asserted through HttpTestingController against a real
// ApiService + real ToPromiseService, never against a mocked ApiService (KZ-001 disqualifier, design.md §10.2).
// This proves the exact verb, path, and header/side-effect config each method builds — not merely that a method
// on a double was invoked.
describe('ApiService — Innovation Use Details methods (HttpTestingController)', () => {
  let service: ApiService;
  let httpMock: HttpTestingController;
  let cacheServiceStub: {
    currentResultIsLoading: ReturnType<typeof signal<boolean>>;
    greenChecks: ReturnType<typeof signal<GreenChecks>>;
    getCurrentNumericResultId: () => number;
    currentResultId: ReturnType<typeof signal<string | number>>;
    skipResultVersionParam: ReturnType<typeof signal<boolean>>;
  };

  beforeEach(() => {
    cacheServiceStub = {
      currentResultIsLoading: signal(false),
      greenChecks: signal<GreenChecks>({}),
      getCurrentNumericResultId: () => 123,
      currentResultId: signal<string | number>('STAR-123'),
      // Down outside the create-result flow, which is what these outgoing-URL
      // expectations describe.
      skipResultVersionParam: signal(false)
    };

    TestBed.configureTestingModule({
      providers: [
        ApiService,
        ToPromiseService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CacheService, useValue: cacheServiceStub },
        { provide: ControlListCacheService, useValue: {} },
        {
          provide: SignalEndpointService,
          useValue: {
            createEndpoint: () => ({ get: jest.fn(), post: jest.fn() })
          }
        }
      ]
    });

    service = TestBed.inject(ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('GET_InnovationUseDetails hits GET results/innovation-use/:resultCode with loadingTrigger + useResultInterceptor', async () => {
    const resultCode = 456;
    const promise = service.GET_InnovationUseDetails(resultCode);

    const req = httpMock.expectOne(`${environment.mainApiUrl}results/innovation-use/${resultCode}`);
    expect(req.request.method).toBe('GET');
    // useResultInterceptor -> the 'X-Use-Year' header
    expect(req.request.headers.get('X-Use-Year')).toBe('true');
    // loadingTrigger fires synchronously, before the response arrives
    expect(cacheServiceStub.currentResultIsLoading()).toBe(true);
    expect(cacheServiceStub.greenChecks()).toEqual({});

    req.flush({ data: { innovation_use_level_id: 7, actors: [], organizations: [], quantifications: [] } });

    // loadingTrigger's finalize() is the ONLY mechanism that fires ToPromiseService.updateGreenChecks() —
    // this second GET is the evidence that it did.
    const greenChecksReq = httpMock.expectOne(`${environment.mainApiUrl}results/green-checks/123`);
    expect(greenChecksReq.request.method).toBe('GET');
    greenChecksReq.flush({ data: { innovation_use: 1 } });

    const response = await promise;
    expect(response.data.innovation_use_level_id).toBe(7);
    expect(response.successfulRequest).toBe(true);
    expect(cacheServiceStub.currentResultIsLoading()).toBe(false);
    expect(cacheServiceStub.greenChecks()).toEqual({ innovation_use: 1 });
  });

  it('PATCH_InnovationUseDetails hits PATCH results/innovation-use/:resultCode with useResultInterceptor and no loadingTrigger effect', async () => {
    const resultCode = 456;
    const body = { innovation_use_level_id: 7 };
    const promise = service.PATCH_InnovationUseDetails(resultCode, body);

    const req = httpMock.expectOne(`${environment.mainApiUrl}results/innovation-use/${resultCode}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.headers.get('X-Use-Year')).toBe('true');
    expect(req.request.body).toEqual(body);
    // no loadingTrigger on the PATCH
    expect(cacheServiceStub.currentResultIsLoading()).toBe(false);

    req.flush({ data: { innovation_use_level_id: 7 } });

    // omitting loadingTrigger means no follow-up green-checks GET is ever issued by this call
    httpMock.expectNone(`${environment.mainApiUrl}results/green-checks/123`);

    const response = await promise;
    expect(response.data.innovation_use_level_id).toBe(7);
    expect(response.successfulRequest).toBe(true);
    expect(cacheServiceStub.currentResultIsLoading()).toBe(false);
  });

  it('GET_InnovationUseLevels hits GET tools/clarisa/innovation-use-levels with the default config (neither header nor loadingTrigger)', async () => {
    const promise = service.GET_InnovationUseLevels();

    const req = httpMock.expectOne(`${environment.mainApiUrl}tools/clarisa/innovation-use-levels`);
    expect(req.request.method).toBe('GET');
    // a catalog is not result-scoped: no X-Use-Year header
    expect(req.request.headers.get('X-Use-Year')).toBeNull();
    // no loadingTrigger effect
    expect(cacheServiceStub.currentResultIsLoading()).toBe(false);

    req.flush({ data: [{ id: 1, level: 0, name: 'No use', definition: 'Innovation is not used.' }] });

    // no loadingTrigger means no follow-up green-checks GET
    httpMock.expectNone(`${environment.mainApiUrl}results/green-checks/123`);

    const response = await promise;
    expect(response.data).toHaveLength(1);
    expect(response.successfulRequest).toBe(true);
  });
});

const POOL_FUNDING_RESULT_CODE = '19941';
const POOL_FUNDING_PATCH_BODY = { has_contribution: false };
const POOL_FUNDING_CALLS: Array<{
  name: string;
  method: 'GET' | 'PATCH';
  path: string;
  call: (service: ApiService) => Promise<unknown>;
}> = [
  {
    name: 'GET_PoolFundingAlignment',
    method: 'GET',
    path: `v1/results/${POOL_FUNDING_RESULT_CODE}/pool-funding-alignment`,
    call: service => service.GET_PoolFundingAlignment(POOL_FUNDING_RESULT_CODE)
  },
  {
    name: 'GET_PoolFundingSciencePrograms',
    method: 'GET',
    path: `v1/results/${POOL_FUNDING_RESULT_CODE}/pool-funding-alignment/science-programs`,
    call: service => service.GET_PoolFundingSciencePrograms(POOL_FUNDING_RESULT_CODE)
  },
  {
    name: 'GET_PoolFundingHlosIndicators',
    method: 'GET',
    path: `v1/results/${POOL_FUNDING_RESULT_CODE}/pool-funding-alignment/hlos-indicators`,
    call: service => service.GET_PoolFundingHlosIndicators(POOL_FUNDING_RESULT_CODE)
  },
  {
    name: 'PATCH_PoolFundingAlignment',
    method: 'PATCH',
    path: `v1/results/${POOL_FUNDING_RESULT_CODE}/pool-funding-alignment`,
    call: service => service.PATCH_PoolFundingAlignment(POOL_FUNDING_RESULT_CODE, POOL_FUNDING_PATCH_BODY)
  }
];

function configurePoolFundingHttp(routerUrl: string, queryParams: Record<string, string>) {
  TestBed.configureTestingModule({
    providers: [
      ApiService,
      ToPromiseService,
      provideHttpClient(withInterceptors([resultInterceptor])),
      provideHttpClientTesting(),
      {
        provide: Router,
        useValue: {
          url: routerUrl,
          parseUrl: () => ({ queryParams })
        }
      },
      {
        provide: CacheService,
        useValue: {
          currentResultIsLoading: signal(false),
          greenChecks: signal<GreenChecks>({}),
          getCurrentNumericResultId: () => 19941,
          // Down outside the create-result flow; these cases describe ordinary
          // versioned browsing, where the year must still travel.
          skipResultVersionParam: signal(false)
        }
      },
      { provide: ControlListCacheService, useValue: {} },
      {
        provide: SignalEndpointService,
        useValue: {
          createEndpoint: () => ({ get: jest.fn(), post: jest.fn() })
        }
      }
    ]
  });
}

describe('ApiService — pool funding outgoing URLs (HttpTestingController, R-PFV-004)', () => {
  let service: ApiService;
  let httpMock: HttpTestingController;

  afterEach(() => {
    httpMock.verify();
  });

  describe('under a router URL carrying ?version=2026', () => {
    beforeEach(() => {
      configurePoolFundingHttp('/result/19941/pool-funding-alignment?version=2026', { version: '2026' });
      service = TestBed.inject(ApiService);
      httpMock = TestBed.inject(HttpTestingController);
    });

    it.each(POOL_FUNDING_CALLS)('$name arrives with reportYear=2026 and reportingPlatforms=STAR', async ({ call, method, path }) => {
      const expectedUrl = `${environment.mainApiUrl}${path}?reportYear=2026&reportingPlatforms=STAR`;
      const promise = call(service);

      const req = httpMock.expectOne(incoming => incoming.method === method && incoming.url.startsWith(`${environment.mainApiUrl}${path}`));
      expect(req.request.method).toBe(method);
      expect(req.request.url).toBe(expectedUrl);

      req.flush({ data: {} });
      await promise;
    });
  });

  describe('with no ?version', () => {
    beforeEach(() => {
      configurePoolFundingHttp('/result/19941/pool-funding-alignment', {});
      service = TestBed.inject(ApiService);
      httpMock = TestBed.inject(HttpTestingController);
    });

    it.each(POOL_FUNDING_CALLS)('$name arrives with reportingPlatforms=STAR and no reportYear', async ({ call, method, path }) => {
      const expectedUrl = `${environment.mainApiUrl}${path}?reportingPlatforms=STAR`;
      const promise = call(service);

      const req = httpMock.expectOne(incoming => incoming.method === method && incoming.url.startsWith(`${environment.mainApiUrl}${path}`));
      expect(req.request.method).toBe(method);
      expect(req.request.url).not.toContain('reportYear');
      expect(req.request.url).toBe(expectedUrl);

      req.flush({ data: {} });
      await promise;
    });
  });
});

describe('ApiService - remaining endpoint coverage', () => {
  let service: ApiService;
  let tp: {
    get: jest.Mock;
    post: jest.Mock;
    put: jest.Mock;
    patch: jest.Mock;
    delete: jest.Mock;
    getWithParams: jest.Mock;
    postBlob: jest.Mock;
    getEnv: jest.Mock;
    http: { delete: jest.Mock };
  };

  beforeEach(() => {
    tp = {
      get: jest.fn().mockResolvedValue({ data: 'get' }),
      post: jest.fn().mockResolvedValue({ data: 'post' }),
      put: jest.fn().mockResolvedValue({ data: 'put' }),
      patch: jest.fn().mockResolvedValue({ data: 'patch' }),
      delete: jest.fn().mockResolvedValue({ data: 'delete' }),
      getWithParams: jest.fn().mockResolvedValue({ data: 'withParams' }),
      postBlob: jest.fn().mockResolvedValue(new Blob(['x'])),
      getEnv: jest.fn().mockReturnValue('https://api.test/'),
      http: { delete: jest.fn() }
    };
    TestBed.configureTestingModule({
      providers: [
        ApiService,
        { provide: ToPromiseService, useValue: tp },
        { provide: CacheService, useValue: { getCurrentNumericResultId: jest.fn().mockReturnValue(1) } },
        { provide: ControlListCacheService, useValue: {} },
        {
          provide: SignalEndpointService,
          useValue: { createEndpoint: jest.fn().mockReturnValue({}) }
        }
      ]
    });
    service = TestBed.inject(ApiService);
  });

  it('GET_Portfolio2026SdgTargets gets portfolio-2026-sdg-targets', async () => {
    await expect(service.GET_Portfolio2026SdgTargets()).resolves.toEqual({ data: 'get' });
    expect(tp.get).toHaveBeenCalledWith('portfolio-2026-sdg-targets', {});
  });

  it('PATCH_Portfolio2026SdgTargets patches the body', async () => {
    const body = { sdg_target_ids: [1, 2] };
    await expect(service.PATCH_Portfolio2026SdgTargets(body)).resolves.toEqual({ data: 'patch' });
    expect(tp.patch).toHaveBeenCalledWith('portfolio-2026-sdg-targets', body, {});
  });

  describe('bilateral project mappings', () => {
    it('GET_BilateralProjectMappings sends every provided filter as string params', async () => {
      await service.GET_BilateralProjectMappings({
        page: 2,
        limit: 10,
        search: 'abc',
        is_active: false,
        status: 'Complete',
        source: 'manual'
      } as any);
      expect(tp.getWithParams).toHaveBeenCalledWith('bilateral-project-mappings', {
        page: '2',
        limit: '10',
        search: 'abc',
        is_active: 'false',
        status: 'Complete',
        source: 'manual'
      });
    });

    it('GET_BilateralProjectMappings sends empty params when no query given', async () => {
      await service.GET_BilateralProjectMappings();
      expect(tp.getWithParams).toHaveBeenCalledWith('bilateral-project-mappings', {});
    });

    it('GET_BilateralProjectMappings omits falsy search/status/source', async () => {
      await service.GET_BilateralProjectMappings({ search: '', status: '', source: '' } as any);
      expect(tp.getWithParams).toHaveBeenCalledWith('bilateral-project-mappings', {});
    });

    it('GET_BilateralProjectMapping gets by id', async () => {
      await service.GET_BilateralProjectMapping(7);
      expect(tp.get).toHaveBeenCalledWith('bilateral-project-mappings/7', {});
    });

    it('POST_BilateralProjectMapping posts the body with result interceptor', async () => {
      const body = { a: 1 } as any;
      await service.POST_BilateralProjectMapping(body);
      expect(tp.post).toHaveBeenCalledWith('bilateral-project-mappings', body, { useResultInterceptor: true });
    });

    it('PATCH_BilateralProjectMapping patches by id', async () => {
      const body = { b: 2 } as any;
      await service.PATCH_BilateralProjectMapping(7, body);
      expect(tp.patch).toHaveBeenCalledWith('bilateral-project-mappings/7', body, { useResultInterceptor: true });
    });

    it('PATCH_BilateralProjectMappingDeactivate patches the deactivate route with the justification body', async () => {
      await service.PATCH_BilateralProjectMappingDeactivate(7, { justification: 'Contract closed' });
      expect(tp.patch).toHaveBeenCalledWith(
        'bilateral-project-mappings/7/deactivate',
        { justification: 'Contract closed' },
        { useResultInterceptor: true }
      );
    });

    it('GET_BilateralMappingCoverage requests the coverage route with empty params', async () => {
      await service.GET_BilateralMappingCoverage();
      expect(tp.getWithParams).toHaveBeenCalledWith('bilateral-project-mappings/coverage', {});
    });

    it('POST_AutomapperPreview posts the body', async () => {
      const body = { echo: true } as any;
      await service.POST_AutomapperPreview(body);
      expect(tp.post).toHaveBeenCalledWith('bilateral-project-mappings/auto-map/preview', body, { useResultInterceptor: true });
    });

    it('POST_AutomapperPreview defaults the body to {}', async () => {
      await service.POST_AutomapperPreview();
      expect(tp.post).toHaveBeenCalledWith('bilateral-project-mappings/auto-map/preview', {}, { useResultInterceptor: true });
    });

    it('POST_AutomapperApply posts the body', async () => {
      const body = { echo: true } as any;
      await service.POST_AutomapperApply(body);
      expect(tp.post).toHaveBeenCalledWith('bilateral-project-mappings/auto-map/apply', body, { useResultInterceptor: true });
    });

    it('POST_AutomapperApply defaults the body to {}', async () => {
      await service.POST_AutomapperApply();
      expect(tp.post).toHaveBeenCalledWith('bilateral-project-mappings/auto-map/apply', {}, { useResultInterceptor: true });
    });

    it('GET_ClarisaBilateralProjects uses getWithParams when searching', async () => {
      await expect(service.GET_ClarisaBilateralProjects('zz')).resolves.toEqual({ data: 'withParams' });
      expect(tp.getWithParams).toHaveBeenCalledWith('tools/clarisa/projects/bilateral', { search: 'zz' });
      expect(tp.get).not.toHaveBeenCalled();
    });

    it('GET_ClarisaBilateralProjects uses plain get without search', async () => {
      await expect(service.GET_ClarisaBilateralProjects()).resolves.toEqual({ data: 'get' });
      expect(tp.get).toHaveBeenCalledWith('tools/clarisa/projects/bilateral', {});
    });
  });

  describe('PI delegates', () => {
    it('GET_PIDelegatesByProject encodes the project id', async () => {
      await service.GET_PIDelegatesByProject('A B/1');
      expect(tp.get).toHaveBeenCalledWith('pi-delegates?projectId=A%20B%2F1', {});
    });

    it('GET_PIDelegatesByDelegate puts the delegate id in the query', async () => {
      await service.GET_PIDelegatesByDelegate(42);
      expect(tp.get).toHaveBeenCalledWith('pi-delegates/by-delegate?delegate_user_id=42', {});
    });

    it('POST_PIDelegates posts the assignments', async () => {
      const body = { assignments: [{ project_id: 'P1', delegates: [{ delegate_user_id: 5 }] }] };
      await service.POST_PIDelegates(body);
      expect(tp.post).toHaveBeenCalledWith('pi-delegates', body, {});
    });

    it('DELETE_PIDelegates sends a body-carrying DELETE through HttpClient', async () => {
      const response = { data: 'deleted' };
      tp.http.delete.mockReturnValue(of(response));
      const body = { pi_delegate_ids: [1, 2] };
      await expect(service.DELETE_PIDelegates(body)).resolves.toEqual(response);
      expect(tp.getEnv).toHaveBeenCalledWith(undefined);
      expect(tp.http.delete).toHaveBeenCalledWith('https://api.test/pi-delegates', { body });
    });

    it('POST_PiDelegatesExportByProjectXlsx posts a blob request', async () => {
      const body = { project_codes: ['P1'] } as any;
      const blob = await service.POST_PiDelegatesExportByProjectXlsx(body);
      expect(blob).toBeInstanceOf(Blob);
      expect(tp.postBlob).toHaveBeenCalledWith('pi-delegates/export/by-project/xlsx', body, {});
    });

    it('POST_PiDelegatesExportByPersonXlsx posts a blob request', async () => {
      const body = { delegate_user_ids: [1] } as any;
      const blob = await service.POST_PiDelegatesExportByPersonXlsx(body);
      expect(blob).toBeInstanceOf(Blob);
      expect(tp.postBlob).toHaveBeenCalledWith('pi-delegates/export/by-person/xlsx', body, {});
    });
  });

  describe('impersonation', () => {
    it('searchImpersonationUsers sends the search as a query param', async () => {
      await service.searchImpersonationUsers('ann');
      expect(tp.get).toHaveBeenCalledTimes(1);
      const [url, options] = tp.get.mock.calls[0];
      expect(url).toBe('impersonation/users');
      expect(options.params.get('search')).toBe('ann');
    });

    it('startImpersonation posts the body', async () => {
      const body = { target_user_id: 9, reason: 'support' };
      await service.startImpersonation(body);
      expect(tp.post).toHaveBeenCalledWith('impersonation/start', body, {});
    });

    it('endImpersonation sends the reason and session header', async () => {
      await service.endImpersonation('sess-1', 'logout');
      expect(tp.post).toHaveBeenCalledWith('impersonation/end', { reason: 'logout' }, { headers: { 'X-Impersonation-Session': 'sess-1' } });
    });

    it('endImpersonation sends an empty body without a reason', async () => {
      await service.endImpersonation('sess-1');
      expect(tp.post).toHaveBeenCalledWith('impersonation/end', {}, { headers: { 'X-Impersonation-Session': 'sess-1' } });
    });

    it('currentImpersonation gets with the session header', async () => {
      await service.currentImpersonation('sess-2');
      expect(tp.get).toHaveBeenCalledWith('impersonation/current', { headers: { 'X-Impersonation-Session': 'sess-2' } });
    });
  });

  // @akili-spec institutional-performance/kpi-reporting T-13 — design §4 (R0-R5): unversioned `kpi-reporting/...`.
  describe('KPI reporting methods', () => {
    it('GET_KpiReportingContext gets R0', async () => {
      await service.GET_KpiReportingContext();
      expect(tp.get).toHaveBeenCalledWith('kpi-reporting/context');
    });

    it('GET_KpiReportingHome sends the year, and unitId only when given', async () => {
      await service.GET_KpiReportingHome(2026);
      let [url, config] = tp.get.mock.calls.at(-1);
      expect(url).toBe('kpi-reporting');
      expect(config.params.toString()).toBe('year=2026');
      await service.GET_KpiReportingHome(2026, 12);
      [url, config] = tp.get.mock.calls.at(-1);
      expect(config.params.toString()).toBe('year=2026&unitId=12');
    });

    it('GET_KpiReportPage gets R2 by KPI-year id, with unitId only when given', async () => {
      await service.GET_KpiReportPage(5);
      let [url, config] = tp.get.mock.calls.at(-1);
      expect(url).toBe('kpi-reporting/5');
      expect(config.params.toString()).toBe('');
      await service.GET_KpiReportPage(5, 12);
      [url, config] = tp.get.mock.calls.at(-1);
      expect(config.params.toString()).toBe('unitId=12');
    });

    it('PUT_KpiReport puts R3 with the body', async () => {
      const body = { rowVersion: null, value: 3, description: 'x' };
      await service.PUT_KpiReport(5, 12, body);
      expect(tp.put).toHaveBeenCalledWith('kpi-reporting/5/units/12', body, {});
    });

    it('POST_KpiReportSubmit posts R4 with the R3 body', async () => {
      const body = { rowVersion: 2, value: 3, description: 'x' };
      await service.POST_KpiReportSubmit(5, 12, body);
      expect(tp.post).toHaveBeenCalledWith('kpi-reporting/5/units/12/submit', body, {});
    });

    it('POST_KpiReportReopen posts R5 with the version read', async () => {
      await service.POST_KpiReportReopen(5, 12, { rowVersion: 4 });
      expect(tp.post).toHaveBeenCalledWith('kpi-reporting/5/units/12/reopen', { rowVersion: 4 }, {});
    });
  });
  // @akili-spec institutional-performance/kpi-reporting T-12 — design §4 (K12, K13): unversioned `institutional-kpis/:id/publish|unpublish`.
  describe('KPI publication methods', () => {
    it('POST_KpiPublish posts K12 with the version read', async () => {
      await service.POST_KpiPublish(14, 3);
      expect(tp.post).toHaveBeenCalledWith('institutional-kpis/14/publish', { rowVersion: 3 }, {});
    });

    it('POST_KpiUnpublish posts K13 with the version read', async () => {
      await service.POST_KpiUnpublish(14, 4);
      expect(tp.post).toHaveBeenCalledWith('institutional-kpis/14/unpublish', { rowVersion: 4 }, {});
    });
  });
});
