import { Injectable, WritableSignal, inject } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { ToPromiseService } from './to-promise.service';
import { LoginRes, MainResponse } from '../interfaces/responses.interface';
import {
  ActiveUser,
  DelegateProjects,
  PiDelegateHistoryEntry,
  PiDelegateScope,
  PiDelegatesExportByPersonBody,
  PiDelegatesExportByProjectBody,
  piDelegateScopeParam,
  ProjectDelegates
} from '../interfaces/pi-delegates.interface';
import {
  PfmQueue,
  PfmQueueQuery,
  PfmResultRow,
  PfmScope,
  PfmSummary,
  PfmSyncedResultsPage,
  PfmSyncedResultsQuery,
  pfmQueryString
} from '@platform/pages/pooled-funding-monitor/pfm.interfaces';
import { GetViewComponents, Indicator, IndicatorTypes } from '../interfaces/api.interface';
import { GeneralInformation } from '@interfaces/result/general-information.interface';
import {
  GetResultsPaginationOptions,
  GetResultsResponseData,
  Result,
  ResultConfig,
  ResultFilter,
  V2ResultsPaginationMeta
} from '../interfaces/result/result.interface';
import { mapV2ResultListItemToResult, V2ResultListItem } from '../interfaces/result/map-v2-result-list-item';
import { ResultStatus } from '../interfaces/result-config.interface';
import { GetInstitution } from '../interfaces/get-institutions.interface';
import { PatchResultEvidences } from '../interfaces/patch-result-evidences.interface';
import { PatchAllianceAlignment } from '../interfaces/alliance-aligment.interface';
import { PatchPartners } from '../interfaces/patch-partners.interface';
import { Degree, Gender, GetCapSharing, IpOwners, Length, SessionFormat, SessionType } from '../interfaces/get-cap-sharing.interface';
import { CacheService } from './cache/cache.service';
import { AlignmentRequestParams, GetAllianceAlignment } from '../interfaces/get-alliance-alignment.interface';
import { GetMetadata } from '../interfaces/get-metadata.interface';
import { UserStaff } from '../interfaces/get-user-staff.interface';
import { GetCountries } from '../interfaces/get-countries.interface';
import { GetDeliveryModality } from '../interfaces/get-delivery-modality.interface';
import { GetLanguages } from '../interfaces/get-get-languages.interface';
import { SessionPurpose } from '../interfaces/get-session-purpose.interface';
import { GetPolicyChange } from '../interfaces/get-get-policy-change.interface';
import { ContactPersonResponse } from '../interfaces/contact-person.interface';
import { GlobalTarget } from '../interfaces/global-target.interface';
import { GetResultsByContract } from '../interfaces/get-results-by-contract.interface';
import { GetProjectDetail } from '../interfaces/get-project-detail.interface';
import { Portfolio, PortfolioPayload } from '../interfaces/portfolio.interface';
import {
  OrgCodeProposal,
  OrgDeleteResult,
  OrgHistory,
  OrgLinkedData,
  OrgLifecyclePayload,
  OrgStaffOption,
  OrgUnitCreatePayload,
  OrgUnitSaved,
  OrgUnitUpdatePayload,
  OrgYearRange,
  OrgYearViewRow
} from '../interfaces/org-structure.interface';
import {
  ControlList,
  ControlListCategory,
  ControlListCategoryCreatePayload,
  ControlListAttribute,
  ControlListAttributeCreatePayload,
  ControlListAttributeUpdatePayload,
  ControlListCategoryUpdatePayload,
  ControlListCreatePayload,
  ControlListUpdatePayload,
  ControlListValue,
  ControlListValueCreatePayload,
  ControlListValueUpdatePayload
} from '@shared/interfaces/control-lists.interface';
import {
  CarryForwardObjectivesPayload,
  CarryForwardObjectivesResult,
  CreateFrameworkElementPayload,
  CreateInstitutionalObjectivePayload,
  FrameworkCodeProposal,
  FrameworkCodeProposalQuery,
  FrameworkContext,
  FrameworkEditorView,
  FrameworkElement,
  FrameworkElementBlockers,
  FrameworkObjective,
  FrameworkObjectiveYears,
  FrameworkResolveRow,
  FrameworkStaffOption,
  FrameworkView,
  UpdateFrameworkElementPayload,
  UpdateInstitutionalObjectivePayload
} from '@shared/interfaces/strategy-framework.interface';
import { GetGeoLocation } from '../interfaces/get-geo-location.interface';
import { GetIndicatorsResultsAmount } from '../interfaces/get-indicators-results-amount.interface';
import { GetResultsStatus } from '../interfaces/get-results-status.interface';
import { GetRegion } from '../interfaces/get-region.interface';
import { GetGeoSearch } from '../interfaces/get-geo-search.interface';
import { GetOsCountries } from '../interfaces/get-os-countries.interface';
import { GetOsResult } from '@shared/interfaces/get-os-result.interface';
import {
  ImpersonationCurrentResponse,
  ImpersonationEndResponse,
  ImpersonationStartResponse,
  ImpersonationUserRow
} from '@shared/interfaces/impersonation.interface';
import { environment } from '../../../environments/environment';
import { PLATFORM_CODES } from '@shared/constants/platform-codes';
import { PostError } from '../interfaces/post-error.interface';
import { GetContractsByUser } from '@shared/interfaces/get-contracts-by-user.interface';
import { GeneralReportItem } from '@shared/interfaces/get-general-report.interface';
import { GetOsSubNationals, OpenSearchFilters } from '../interfaces/get-os-subnational.interface';
import { GetAnnouncementSettingAvailable } from '../interfaces/get-announcement-setting-available.interface';
import { GetAllIndicators } from '../interfaces/get-all-indicators.interface';
import { GetAllResultStatus } from '../interfaces/get-all-result-status.interface';
import { GetSubnationalsByIsoAlpha } from '../interfaces/get-subnationals-by-iso-alpha.interface';
import { ControlListCacheService } from './control-list-cache.service';
import { SignalEndpointService } from './signal-endpoint.service';
import { GetCurrentUser } from '../interfaces/get-current-user.interfce';
import { PatchSubmitResult, PatchSubmitResultLatest } from '../interfaces/patch_submit-result.interface';
import { PrmsSyncResponse } from '../interfaces/prms-sync.interface';
import { PrmsSyncHistoryResponse } from '../interfaces/prms-sync-history.interface';
import { PrmsPushStatusResponse } from '../interfaces/prms-push-status.interface';
import { GetClarisaInstitutionsTypes } from '@shared/interfaces/get-clarisa-institutions-types.interface';
import { GetSdgs } from '@shared/interfaces/get-sdgs.interface';
import { PatchIpOwner } from '@shared/interfaces/patch-ip-owners';
import { AIAssistantResult, CreateResultResponse } from '@shared/components/all-modals/modals-content/create-result-modal/models/AIAssistantResult';
import { GetYear } from '@shared/interfaces/get-year.interface';
import { GetNextStep } from '@shared/interfaces/get-next-step.interface';
import { ExtendedHttpErrorResponse } from '@shared/interfaces/http-error-response.interface';
import { GetVersions } from '@shared/interfaces/get-versions.interface';
import { AskForHelp } from '../components/all-modals/modals-content/ask-for-help-modal/interfaces/ask-for-help.interface';
import { GreenChecks } from '@shared/interfaces/get-green-checks.interface';
import { HttpHeaders, HttpParams } from '@angular/common/http';
import { AgrovocTerm } from '@shared/interfaces/agrovoc-term.interface';
import { GetInnovationDetails } from '@shared/interfaces/get-innovation-details.interface';
import { GetInnovationUseDetails } from '@shared/interfaces/get-innovation-use-details.interface';
import { InnovationUseLevel } from '@shared/interfaces/get-innovation-use-levels.interface';
import { InnovationCharacteristic, InnovationLevel, InnovationType } from '@shared/interfaces/get-innovation.interface';
import { ActorType } from '@shared/interfaces/get-actor-types.interface';
import { ClarisaInstitutionsSubTypes } from '@shared/interfaces/get-clarisa-institutions-subtypes.interface';
import { DynamoFeedback } from '../interfaces/dynamo-feedback.interface';
import { IssueCategory } from '../interfaces/issue-category.interface';
import { GenericList } from '@shared/interfaces/generic-list.interface';
import { Initiative } from '@shared/interfaces/initiative.interface';
import { FindContractsResponse } from '../interfaces/find-contracts.interface';
import { PoolFundingTagPatchBody, PoolFundingTagPatchResponse } from '@interfaces/bilateral/agresso-contract.interface';
import {
  AutomapperApplyResponse,
  AutomapperCoverage,
  AutomapperPreviewResponse,
  BilateralMappingListPage,
  BilateralMappingListQuery,
  BilateralMappingUpsertResult,
  BilateralProjectMapping,
  ClarisaBilateralProjectOption,
  CreateBilateralMappingBody,
  UpdateBilateralMappingBody
} from '@interfaces/bilateral/bilateral-project-mapping.interface';
import {
  AlignmentResponse,
  BilateralTocCatalogResponse,
  PoolFundingSciencePrograms,
  UpdatePoolFundingAlignmentDto
} from '@interfaces/bilateral/pool-funding-alignment.interface';
import { GetLevers, GetLeversParams } from '@shared/interfaces/get-levers.interface';
import { GetSciencePrograms } from '@shared/interfaces/get-science-programs.interface';
import { PortfolioConfigItem, PortfolioScopedParams } from '@shared/interfaces/portfolio-config.interface';
import { FundingType } from '@shared/interfaces/funding-type.interface';
import { Configuration } from '@shared/interfaces/configuration.interface';
import { ConfigurationByKeyResponse } from '@shared/interfaces/configuration-by-key.interface';
import {
  AppConfigCategoriesResponse,
  AppConfigListItem,
  AppConfigListQuery,
  AppConfigListResponse,
  UpdateAppConfigDto
} from '@shared/interfaces/app-config.interface';
import { GetTags } from '@shared/interfaces/get-tags.interface';
import { GetOICRDetails } from '@shared/interfaces/gets/get-oicr-details.interface';
import { ExistingOicrSource, LeverStrategicOutcome, Oicr, OicrCreation, PatchOicr } from '@shared/interfaces/oicr-creation.interface';
import { LeverSdgTargetApi, PatchLeverSdgTargetsRequest } from '@shared/interfaces/lever-sdg-target.interface';
import { MaturityLevel } from '@shared/interfaces/maturity-level.interface';
import { OicrCatalogItem, QuantificationUnitCategory } from '@shared/interfaces/oicr-catalogs.interface';
import {
  CreateKpiPayload,
  KpiCarryForwardPayload,
  KpiCarryForwardResult,
  KpiChangeEntry,
  KpiContext,
  KpiDeadlinePayload,
  KpiDeadlineResult,
  KpiDeletedResult,
  KpiNextCode,
  KpiUnitOption,
  KpiYearDetail,
  KpiYearView,
  UpdateKpiPayload
} from '@shared/interfaces/institutional-kpis.interface';
import {
  KpiReport,
  KpiReportPage,
  ReopenReportPayload,
  ReportContext,
  ReportHome,
  SaveReportPayload
} from '@shared/interfaces/kpi-reporting.interface';
import { InteractionFeedbackPayload } from '@shared/interfaces/feedback-interaction.interface';
import { ImpactArea } from '@shared/interfaces/impact-area.interface';
import { LinkResultsResponse } from '@shared/interfaces/link-results.interface';
import { LatestResult } from '@shared/interfaces/latest-result.interface';
import {
  ContractStaffReport,
  GeoScopeReport,
  TopContributorsContractReport,
  TopMainContactPersonsReport,
  TopPartnersReport,
  TopPrimaryLeversReport
} from '@shared/interfaces/project-dashboard.interface';

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  TP = inject(ToPromiseService);
  cache = inject(CacheService);
  clCache = inject(ControlListCacheService);
  private readonly signalEndpoint = inject(SignalEndpointService);

  login = (awsToken: string): Promise<MainResponse<LoginRes>> => {
    const url = () => `authorization/login`;
    return this.TP.post(url(), {}, { token: awsToken, isAuth: true });
  };

  refreshToken = (refreshToken: string): Promise<MainResponse<LoginRes>> => {
    const url = () => `authorization/refresh-token`;
    return this.TP.post(url(), {}, { token: refreshToken, isRefreshToken: true, isAuth: true });
  };

  GET_IndicatorTypes = (): Promise<MainResponse<IndicatorTypes[]>> => {
    const url = () => `indicator-types`;
    return this.TP.get(url(), {});
  };

  GET_AllIndicators = (): Promise<MainResponse<GetAllIndicators[]>> => {
    const url = () => `indicators`;
    return this.TP.get(url(), {});
  };

  GET_MaturityLevels = (): Promise<MainResponse<MaturityLevel[]>> => {
    const url = () => `maturity-levels`;
    return this.TP.get(url(), {});
  };

  GET_Institutions = (): Promise<MainResponse<GetInstitution[]>> => {
    const url = () => `tools/clarisa/institutions?location=true&type=true&only-hq=true`;
    return this.TP.get(url(), {});
  };

  GET_InstitutionsTypesChildless = (): Promise<MainResponse<GetClarisaInstitutionsTypes[]>> => {
    const url = () => `tools/clarisa/institutions-types/childless`;
    return this.TP.get(url(), {});
  };

  GET_SDGs = (): Promise<MainResponse<GetSdgs[]>> => {
    const url = () => `tools/clarisa/sdgs`;
    return this.TP.get(url(), {});
  };

  GET_Levers = (params?: GetLeversParams): Promise<MainResponse<GetLevers[]>> => {
    const url = () => `tools/clarisa/levers`;
    let httpParams = new HttpParams();
    if (params?.portfolioId != null) httpParams = httpParams.set('portfolioId', String(params.portfolioId));
    if (params?.reportYear != null) httpParams = httpParams.set('reportYear', String(params.reportYear));
    return this.TP.get(url(), httpParams.keys().length ? { params: httpParams } : {});
  };

  GET_StrategicObjectives = (params?: PortfolioScopedParams): Promise<MainResponse<PortfolioConfigItem[]>> => {
    const url = () => `strategic-objectives`;
    let httpParams = new HttpParams();
    if (params?.portfolioId != null) httpParams = httpParams.set('portfolioId', String(params.portfolioId));
    if (params?.reportYear != null) httpParams = httpParams.set('reportYear', String(params.reportYear));
    return this.TP.get(url(), httpParams.keys().length ? { params: httpParams } : {});
  };

  GET_ImpactOutcomes = (params?: PortfolioScopedParams): Promise<MainResponse<PortfolioConfigItem[]>> => {
    const url = () => `impact-outcomes`;
    let httpParams = new HttpParams();
    if (params?.portfolioId != null) httpParams = httpParams.set('portfolioId', String(params.portfolioId));
    if (params?.reportYear != null) httpParams = httpParams.set('reportYear', String(params.reportYear));
    return this.TP.get(url(), httpParams.keys().length ? { params: httpParams } : {});
  };

  GET_Portfolios = (): Promise<MainResponse<Portfolio[]>> => {
    return this.TP.get('portfolios', {});
  };

  POST_Portfolio = (body: PortfolioPayload): Promise<MainResponse<Portfolio>> => {
    return this.TP.post('portfolios', body, {});
  };

  PATCH_Portfolio = (portfolioId: number, body: PortfolioPayload): Promise<MainResponse<Portfolio>> => {
    return this.TP.patch(`portfolios/${portfolioId}`, body, {});
  };

  DELETE_Portfolio = (portfolioId: number): Promise<MainResponse<unknown>> => {
    return this.TP.delete(`portfolios/${portfolioId}`, {});
  };

  // @akili-spec institutional-performance/organizational-structure T-01 (B1, B2, B5) — read half; no
  // portfolio parameter anywhere (R-ORG-001).
  GET_OrgStructureYears = (): Promise<MainResponse<OrgYearRange>> => {
    return this.TP.get('organizational-structure/years', {});
  };

  GET_OrgStructureUnits = (year: number, includeEnded: boolean): Promise<MainResponse<OrgYearViewRow[]>> => {
    const httpParams = new HttpParams().set('year', String(year)).set('includeEnded', String(includeEnded));
    return this.TP.get('organizational-structure/units', { params: httpParams });
  };

  GET_OrgStructureUnit = (id: number): Promise<MainResponse<unknown>> => {
    return this.TP.get(`organizational-structure/units/${id}`, {});
  };

  // @akili-spec institutional-performance/organizational-structure T-02 (B3, B4, B9, B10) — write half.
  GET_OrgStructureCodeProposal = (): Promise<MainResponse<OrgCodeProposal>> => {
    return this.TP.get('organizational-structure/units/code-proposal', {});
  };

  GET_OrgStaff = (search: string): Promise<MainResponse<OrgStaffOption[]>> => {
    const httpParams = new HttpParams().set('search', search);
    return this.TP.get('organizational-structure/staff', { params: httpParams });
  };

  POST_OrgStructureUnit = (body: OrgUnitCreatePayload): Promise<MainResponse<OrgUnitSaved>> => {
    return this.TP.post('organizational-structure/units', body, {});
  };

  PATCH_OrgStructureUnit = (id: number, body: OrgUnitUpdatePayload): Promise<MainResponse<OrgUnitSaved>> => {
    return this.TP.patch(`organizational-structure/units/${id}`, body, {});
  };

  // @akili-spec institutional-performance/organizational-structure T-03 (B6, B11, B12, B13) — lifecycle and history.
  GET_OrgStructureHistory = (id: number): Promise<MainResponse<OrgHistory>> => {
    return this.TP.get(`organizational-structure/units/${id}/history`, {});
  };

  // @akili-spec institutional-performance/organizational-structure T-04 (B8) — Linked data tab.
  GET_OrgStructureLinkedData = (id: number): Promise<MainResponse<OrgLinkedData>> => {
    return this.TP.get(`organizational-structure/units/${id}/linked-data`, {});
  };

  POST_OrgStructureInactivate = (id: number, body: OrgLifecyclePayload): Promise<MainResponse<unknown>> => {
    return this.TP.post(`organizational-structure/units/${id}/inactivate`, body, {});
  };

  POST_OrgStructureReactivate = (id: number, body: OrgLifecyclePayload): Promise<MainResponse<unknown>> => {
    return this.TP.post(`organizational-structure/units/${id}/reactivate`, body, {});
  };

  // `ToPromiseService.delete` takes no params, so the query string is part of the path.
  DELETE_OrgStructureUnit = (id: number, fromYear: number | null, backdate: boolean): Promise<MainResponse<OrgDeleteResult>> => {
    const httpParams = new HttpParams().set('backdate', String(backdate));
    const query = (fromYear === null ? httpParams : httpParams.set('fromYear', String(fromYear))).toString();
    return this.TP.delete(`organizational-structure/units/${id}?${query}`, {});
  };

  // @akili-spec institutional-performance/organizational-structure T-02 (design §2.1) — by-key list values.
  // @akili-spec institutional-performance/institutional-indicators T-03 (D-KPI-14) — optional `portfolioId` (R-CLG-009 filter).
  GET_ControlListValuesByKey = (listKey: string, activeOnly: boolean, portfolioId?: number): Promise<MainResponse<ControlListValue[]>> => {
    let httpParams = new HttpParams().set('activeOnly', String(activeOnly));
    if (portfolioId != null) httpParams = httpParams.set('portfolioId', String(portfolioId));
    return this.TP.get(`control-lists/by-key/${encodeURIComponent(listKey)}/values`, { params: httpParams });
  };

  // @akili-spec institutional-performance/control-lists T-01 (A1–A5) — categories only; lists/values follow in T-02/T-03.
  GET_ControlListCategories = (): Promise<MainResponse<ControlListCategory[]>> => {
    return this.TP.get('control-lists/categories', {});
  };

  POST_ControlListCategory = (body: ControlListCategoryCreatePayload): Promise<MainResponse<ControlListCategory>> => {
    return this.TP.post('control-lists/categories', body, {});
  };

  PATCH_ControlListCategory = (id: number, body: ControlListCategoryUpdatePayload): Promise<MainResponse<ControlListCategory>> => {
    return this.TP.patch(`control-lists/categories/${id}`, body, {});
  };

  DELETE_ControlListCategory = (id: number): Promise<MainResponse<{ id: number }>> => {
    return this.TP.delete(`control-lists/categories/${id}`, {});
  };

  // @akili-spec institutional-performance/control-lists T-02 (client half) — A6–A8.
  POST_ControlList = (body: ControlListCreatePayload): Promise<MainResponse<ControlList>> => {
    return this.TP.post('control-lists/lists', body, {});
  };

  // `listKey` must never be part of `body` (design §5 rule 3 — the update DTO omits it).
  PATCH_ControlList = (id: number, body: ControlListUpdatePayload): Promise<MainResponse<ControlList>> => {
    return this.TP.patch(`control-lists/lists/${id}`, body, {});
  };

  DELETE_ControlList = (id: number): Promise<MainResponse<{ id: number }>> => {
    return this.TP.delete(`control-lists/lists/${id}`, {});
  };

  // @akili-spec institutional-performance/control-lists T-03 (client half) — A9–A12.
  GET_ControlListValues = (listId: number): Promise<MainResponse<ControlListValue[]>> => {
    return this.TP.get(`control-lists/lists/${listId}/values`, {});
  };

  POST_ControlListValue = (listId: number, body: ControlListValueCreatePayload): Promise<MainResponse<ControlListValue>> => {
    return this.TP.post(`control-lists/lists/${listId}/values`, body, {});
  };

  // `id` must never be part of `body` (design §4 A11 / D-CTL-14 — the permanent value ID is
  // never sent in an update).
  PATCH_ControlListValue = (id: number, body: ControlListValueUpdatePayload): Promise<MainResponse<ControlListValue>> => {
    return this.TP.patch(`control-lists/values/${id}`, body, {});
  };

  DELETE_ControlListValue = (id: number): Promise<MainResponse<{ id: number }>> => {
    return this.TP.delete(`control-lists/values/${id}`, {});
  };

  // @akili-spec institutional-performance/institutional-indicators T-13 — CL1–CL4 (attributes a list declares).
  // `key` and `dataType` must never be part of an update body (immutable, design §4 CL3).
  GET_ControlListAttributes = (listId: number): Promise<MainResponse<ControlListAttribute[]>> => {
    return this.TP.get(`control-lists/lists/${listId}/attributes`, {});
  };

  POST_ControlListAttribute = (listId: number, body: ControlListAttributeCreatePayload): Promise<MainResponse<ControlListAttribute>> => {
    return this.TP.post(`control-lists/lists/${listId}/attributes`, body, {});
  };

  PATCH_ControlListAttribute = (id: number, body: ControlListAttributeUpdatePayload): Promise<MainResponse<ControlListAttribute>> => {
    return this.TP.patch(`control-lists/attributes/${id}`, body, {});
  };

  DELETE_ControlListAttribute = (id: number): Promise<MainResponse<{ id: number }>> => {
    return this.TP.delete(`control-lists/attributes/${id}`, {});
  };

  GET_FundingTypes = (): Promise<MainResponse<FundingType[]>> => {
    const url = () => `agresso/contracts/funding-types`;
    return this.TP.get(url(), {});
  };

  GET_SciencePrograms = (): Promise<MainResponse<GetSciencePrograms[]>> => {
    const url = () => `tools/clarisa/science-programs`;
    return this.TP.get(url(), {});
  };

  GET_ClarisaSdgTargets = (): Promise<MainResponse<LeverSdgTargetApi[]>> => {
    const url = () => `tools/clarisa/sdg-targets`;
    return this.TP.get(url(), {});
  };

  GET_Portfolio2026SdgTargets = (): Promise<MainResponse<{ codes: string[] }>> => {
    return this.TP.get('portfolio-2026-sdg-targets', {});
  };

  PATCH_Portfolio2026SdgTargets = (body: { sdg_target_ids: number[] }): Promise<MainResponse<{ codes: string[] }>> => {
    return this.TP.patch('portfolio-2026-sdg-targets', body, {});
  };

  GET_InstitutionsTypes = (): Promise<MainResponse<GetClarisaInstitutionsTypes[]>> => {
    const url = () => `tools/clarisa/institutions-types`;
    return this.TP.get(url(), {});
  };

  GET_SubNationals = (isoAlpha2: string): Promise<MainResponse<GetSubnationalsByIsoAlpha[]>> => {
    const url = () => `tools/clarisa/sub-nationals/country/${isoAlpha2}`;
    return this.TP.get(url(), {});
  };

  GET_Tags = (): Promise<MainResponse<GetTags[]>> => {
    const url = () => `tags`;
    return this.TP.get(url(), {});
  };

  GET_OicrResults = (): Promise<MainResponse<Oicr[]>> => {
    const url = () => `temp/oicrs`;
    return this.TP.get(url(), {});
  };

  GET_Initiatives = (): Promise<MainResponse<Initiative[]>> => {
    const url = () => `tools/clarisa/initiatives`;
    return this.TP.get(url(), {});
  };

  GET_IndicatorTypeById = (id: number): Promise<MainResponse<Indicator>> => {
    const url = () => `indicator-types/${id}`;
    return this.TP.get(url(), {});
  };

  GET_IndicatorById = (id: number): Promise<MainResponse<Indicator>> => {
    const url = () => `indicators/${id}`;
    return this.TP.get(url(), {});
  };

  GET_ViewComponents = (): Promise<MainResponse<GetViewComponents[]>> => {
    const url = () => `authorization/view/scomponents`;
    return this.TP.get(url(), {});
  };

  GET_Results = async (
    resultFilter: ResultFilter,
    _resultConfig?: ResultConfig,
    pagination?: GetResultsPaginationOptions
  ): Promise<MainResponse<GetResultsResponseData>> => {
    const pairs: [string, string][] = [];

    const page = Math.max(1, pagination?.page ?? 1);
    const limit = Math.min(10_000, Math.max(1, pagination?.limit ?? 10_000));
    pairs.push(['page', String(page)], ['limit', String(limit)]);

    const sortOrder = pagination?.sortOrder === 'ASC' ? 'ASC' : 'DESC';
    pairs.push(['sort-order', sortOrder], ['sort-field', pagination?.sortField?.trim() || 'code']);

    const search = pagination?.search?.trim();
    if (search) {
      pairs.push(['search', search]);
    }

    const indicatorKeysHandled = new Set(['indicator-codes', 'indicator-codes-tabs', 'indicator-codes-filter']);

    if (resultFilter['indicator-codes-tabs']?.length) {
      pairs.push(['indicators', resultFilter['indicator-codes-tabs'].join(',')]);
    } else if (resultFilter['indicator-codes-filter']?.length) {
      pairs.push(['indicators', resultFilter['indicator-codes-filter'].join(',')]);
    } else if (resultFilter['indicator-codes']?.length) {
      pairs.push(['indicators', resultFilter['indicator-codes'].join(',')]);
    }

    if (resultFilter) {
      Object.entries(resultFilter).forEach(([key, value]) => {
        if (indicatorKeysHandled.has(key)) return;
        if (key === 'create-user-codes') return;
        if (Array.isArray(value) && value.length) {
          pairs.push([key, value.join(',')]);
        }
      });
    }

    const onlyOwnResults = Array.isArray(resultFilter?.['create-user-codes']) && resultFilter['create-user-codes'].length > 0;
    pairs.push(['only-own-results', onlyOwnResults ? 'true' : 'false']);

    const qs = pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    const raw = await this.TP.get(`v2/results?${qs}`, {});
    return this.unwrapV2ResultsResponse(raw);
  };

  GET_ResultCenterXlsx = async (
    resultFilter: ResultFilter,
    pagination?: Pick<GetResultsPaginationOptions, 'sortField' | 'sortOrder' | 'search'>
  ): Promise<Blob> => {
    const pairs: [string, string][] = [];

    const sortOrder = pagination?.sortOrder === 'ASC' ? 'ASC' : 'DESC';
    pairs.push(['sort-order', sortOrder], ['sort-field', pagination?.sortField?.trim() || 'code']);

    const search = pagination?.search?.trim();
    if (search) {
      pairs.push(['search', search]);
    }

    const indicatorKeysHandled = new Set(['indicator-codes', 'indicator-codes-tabs', 'indicator-codes-filter']);

    if (resultFilter['indicator-codes-tabs']?.length) {
      pairs.push(['indicators', resultFilter['indicator-codes-tabs'].join(',')]);
    } else if (resultFilter['indicator-codes-filter']?.length) {
      pairs.push(['indicators', resultFilter['indicator-codes-filter'].join(',')]);
    } else if (resultFilter['indicator-codes']?.length) {
      pairs.push(['indicators', resultFilter['indicator-codes'].join(',')]);
    }

    if (resultFilter) {
      Object.entries(resultFilter).forEach(([key, value]) => {
        if (indicatorKeysHandled.has(key)) return;
        if (key === 'create-user-codes') return;
        if (Array.isArray(value) && value.length) {
          pairs.push([key, value.join(',')]);
        }
      });
    }

    const onlyOwnResults = Array.isArray(resultFilter?.['create-user-codes']) && resultFilter['create-user-codes'].length > 0;
    pairs.push(['only-own-results', onlyOwnResults ? 'true' : 'false']);

    let params = new HttpParams();
    for (const [k, v] of pairs) {
      params = params.set(k, v);
    }

    return this.TP.getBlob('reports/resultCenter/xlsx', { params });
  };

  /**
   * Filtered bilateral-mapping workbook.
   * Query is only `search`, `status` and `source`. The server rejects any other param.
   * Omit `status`/`source` for "all", and omit an empty search.
   */
  GET_BilateralMappingXlsx = (
    filters: Pick<BilateralMappingListQuery, 'search' | 'status' | 'source'> = {}
  ): Promise<{ blob: Blob; headers: HttpHeaders }> => {
    let params = new HttpParams();
    const search = filters.search?.trim();
    if (search) params = params.set('search', search);
    if (filters.status && filters.status !== 'all') params = params.set('status', filters.status);
    if (filters.source) params = params.set('source', filters.source);
    return this.TP.getBlobResponse('reports/bilateralMapping/xlsx', { params });
  };

  GET_ResultPdfReport = async (
    resultCode: string | number,
    reportingPlatform = 'STAR',
    reportYear?: number | string | null,
    reportName = 'cap_sharing'
  ): Promise<MainResponse<string>> => {
    let params = new HttpParams().set('is-html', 'false').set('report_name', reportName).set('reportingPlatforms', reportingPlatform);

    if (reportYear != null && String(reportYear).trim() !== '') {
      params = params.set('reportYear', String(reportYear));
    }

    return this.TP.get(`reports/${encodeURIComponent(String(resultCode))}/pdf`, { params });
  };

  private unwrapV2ResultsResponse(raw: MainResponse<unknown>): MainResponse<GetResultsResponseData> {
    const payload = raw?.data;
    let rows: V2ResultListItem[] = [];
    let total = 0;
    let pagination: V2ResultsPaginationMeta | undefined;

    if (payload != null && typeof payload === 'object' && !Array.isArray(payload) && 'data' in payload) {
      const envelope = payload as { data?: unknown; total?: number; pagination?: V2ResultsPaginationMeta };
      rows = Array.isArray(envelope.data) ? (envelope.data as V2ResultListItem[]) : [];
      if (typeof envelope.pagination?.total === 'number') {
        total = envelope.pagination.total;
        pagination = envelope.pagination;
      } else if (typeof envelope.total === 'number') {
        total = envelope.total;
      } else {
        total = rows.length;
      }
    } else if (Array.isArray(payload)) {
      rows = payload as V2ResultListItem[];
      total = rows.length;
    }

    const results = rows.map(row => mapV2ResultListItemToResult(row));
    return {
      ...raw,
      data: pagination ? { results, total, pagination } : { results, total }
    };
  }

  GET_ValidateTitle = (title: string): Promise<MainResponse<{ isValid: boolean; result_official_code?: number; platform_code?: string }>> => {
    const queryString = title ? `?title=${title}` : '';
    const url = () => `results/validate-title${queryString}`;
    return this.TP.get(url(), {});
  };

  POST_CreateOicr = <T>(body: T, resultCode?: number): Promise<MainResponse<Result>> => {
    const queryString = resultCode ? `?resultCode=${resultCode}` : '';
    const url = () => `results/oicr${queryString}`;
    return this.TP.patch(url(), body, {});
  };

  PATCH_Oicr = <T>(id: number, body: T): Promise<MainResponse<PatchOicr>> => {
    const url = () => `results/oicr/${id}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_Oicr = (id: number): Promise<MainResponse<PatchOicr>> => {
    const url = () => `results/oicr/${id}`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  // OICR Details 2026 catalogs (read-only)
  GET_OicrAudiences = (): Promise<MainResponse<OicrCatalogItem[]>> => {
    const url = () => `results/oicr/catalogs/audiences`;
    return this.TP.get(url(), {});
  };

  GET_OicrThematicKeywords = (): Promise<MainResponse<OicrCatalogItem[]>> => {
    const url = () => `results/oicr/catalogs/thematic-keywords`;
    return this.TP.get(url(), {});
  };

  GET_QuantificationUnitCategories = (): Promise<MainResponse<QuantificationUnitCategory[]>> => {
    const url = () => `results/oicr/catalogs/quantification-unit-categories`;
    return this.TP.get(url(), {});
  };

  // create result
  POST_Result = <T>(body: T): Promise<MainResponse<Result>> => {
    const url = () => `results`;
    return this.TP.post(url(), body, {});
  };

  POST_CreateResult = (result: AIAssistantResult): Promise<MainResponse<CreateResultResponse | ExtendedHttpErrorResponse>> => {
    const url = () => `results/ai/formalize`;
    return this.TP.post(url(), result, {});
  };

  // dynamo feedback
  POST_DynamoFeedback = <T>(body: T): Promise<MainResponse<DynamoFeedback>> => {
    const url = () => `dynamo-feedback/save-data`;
    return this.TP.post(url(), body, {});
  };

  GET_DynamoFeedback = (): Promise<MainResponse<DynamoFeedback>> => {
    const url = () => `dynamo-feedback/test-data`;
    return this.TP.get(url(), {});
  };

  GET_IssueCategories = (): Promise<MainResponse<IssueCategory[]>> => {
    const url = () => `issue-categories`;
    return this.TP.get(url(), {});
  };

  GET_Configuration = (id: string, section: string): Promise<MainResponse<Configuration>> => {
    const url = () => `user/configuration/${id}?component=${section}`;
    return this.TP.get(url(), {});
  };

  PATCH_Configuration = (id: string, section: string, body: Configuration): Promise<MainResponse<Configuration>> => {
    const url = () => `user/configuration/${id}?component=${section}`;
    return this.TP.patch(url(), body, {});
  };

  GET_ConfigurationByKey = (key: string): Promise<MainResponse<ConfigurationByKeyResponse>> => {
    const url = () => `configuration/${encodeURIComponent(key)}`;
    return this.TP.get(url(), {});
  };

  GET_AppConfigList = (query: AppConfigListQuery = {}): Promise<MainResponse<AppConfigListResponse>> => {
    const url = () => {
      const params = new URLSearchParams();
      const search = query.search?.trim();
      if (search) params.set('search', search);
      if (query.category) params.set('category', query.category);
      if (query.subcategory) params.set('subcategory', query.subcategory);
      if (query.sortField) params.set('sort-field', query.sortField);
      if (query.sortOrder) params.set('sort-order', query.sortOrder);
      const qs = params.toString();
      return qs ? `configuration?${qs}` : 'configuration';
    };
    return this.TP.get(url(), {});
  };

  GET_AppConfigCategories = (): Promise<MainResponse<AppConfigCategoriesResponse>> => {
    const url = () => 'configuration/categories-and-subcategories';
    return this.TP.get(url(), {});
  };

  PATCH_AppConfigByKey = (key: string, body: UpdateAppConfigDto): Promise<MainResponse<AppConfigListItem>> => {
    const url = () => `configuration/${encodeURIComponent(key)}`;
    return this.TP.patch(url(), body, {});
  };

  POST_PartnerRequest = <T>(body: T): Promise<MainResponse<Result>> => {
    const url = () => `tools/clarisa/manager/partner-request/create`;
    return this.TP.post(url(), body, {});
  };

  GET_UserStaff = (): Promise<MainResponse<UserStaff[]>> => {
    const url = () => `agresso/staff`;
    return this.TP.get(url(), {});
  };

  GET_AllianceStaff = (groupId: number): Promise<MainResponse<UserStaff[]>> => {
    const groupIdQuery = groupId ? `?groupId=${groupId}` : '';
    const url = () => `results/alliance-user-staff/by-groups/map${groupIdQuery}`;
    return this.TP.get(url(), {});
  };

  GET_GeneralInformation = (id: number): Promise<MainResponse<GeneralInformation>> => {
    const url = () => `results/${id}/general-information`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_GeneralInformation = <T>(id: number, body: T): Promise<MainResponse<GeneralInformation>> => {
    const url = () => `results/${id}/general-information`;
    return this.TP.patch(url(), body, {
      useResultInterceptor: true
    });
  };

  GET_Versions = (resultCode: number): Promise<MainResponse<GetVersions>> => {
    const url = () => `results/versions/${resultCode}`;
    return this.TP.get(url(), { useResultInterceptor: true });
  };

  GET_InnovationReadinessLevels = (): Promise<MainResponse<InnovationLevel[]>> => {
    const url = () => `tools/clarisa/innovation-readiness-levels`;
    return this.TP.get(url(), {});
  };

  GET_InnovationCharacteristics = (): Promise<MainResponse<InnovationCharacteristic[]>> => {
    const url = () => `tools/clarisa/innovation-characteristics`;
    return this.TP.get(url(), {});
  };

  GET_InformativeRoles = (): Promise<MainResponse<GenericList[]>> => {
    const url = () => `informative-roles`;
    return this.TP.get(url(), {});
  };

  GET_GlobalTargets = (impactAreaId: number): Promise<MainResponse<GlobalTarget[]>> => {
    const url = () => `tools/clarisa/global-targets/impact-area/${impactAreaId}`;
    return this.TP.get(url(), {});
  };

  GET_ImpactAreaScores = (): Promise<MainResponse<GenericList[]>> => {
    const url = () => `impact-area-score`;
    return this.TP.get(url(), {});
  };

  GET_InnovationTypes = (): Promise<MainResponse<InnovationType[]>> => {
    const url = () => `tools/clarisa/innovation-types`;
    return this.TP.get(url(), {});
  };

  GET_InstitutionTypes = (): Promise<MainResponse<ClarisaInstitutionsSubTypes[]>> => {
    const url = () => `tools/clarisa/institutions-types`;
    return this.TP.get(url(), {});
  };

  GET_SubInstitutionTypes = (depthLevel: number, code?: number): Promise<MainResponse<ClarisaInstitutionsSubTypes[]>> => {
    const codeQuery = code !== undefined ? '?code=' + code : '';
    const url = () => `tools/clarisa/institutions-types/depth-level/${depthLevel}${codeQuery}`;
    return this.TP.get(url(), {});
  };

  GET_ActorTypes = (): Promise<MainResponse<ActorType[]>> => {
    const url = () => `tools/clarisa/actor-types`;
    return this.TP.get(url(), {});
  };

  GET_Partners = (id: number): Promise<MainResponse<PatchPartners>> => {
    const url = () => `results/institutions/by-result-id/${id}?role=partners`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_Partners = <T>(id: number, body: T): Promise<MainResponse<GeneralInformation>> => {
    const url = () => `results/institutions/partners/by-result-id/${id}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_InnovationDetails = (resultCode: number): Promise<MainResponse<GetInnovationDetails>> => {
    const url = () => `results/innovation-dev/${resultCode}`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_InnovationDetails = <T>(resultCode: number, body: T): Promise<MainResponse<GetInnovationDetails>> => {
    const url = () => `results/innovation-dev/${resultCode}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_InnovationUseDetails = (resultCode: number): Promise<MainResponse<GetInnovationUseDetails>> => {
    const url = () => `results/innovation-use/${resultCode}`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  GET_InnovationDevCard = (resultCode: number): Promise<MainResponse<unknown>> => {
    const url = () => `results/innovation-use/innovation-dev-card/${resultCode}`;
    return this.TP.get(url(), { useResultInterceptor: true });
  };

  PATCH_InnovationUseDetails = <T>(resultCode: number, body: T): Promise<MainResponse<GetInnovationUseDetails>> => {
    const url = () => `results/innovation-use/${resultCode}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_InnovationUseLevels = (): Promise<MainResponse<InnovationUseLevel[]>> => {
    const url = () => `tools/clarisa/innovation-use-levels`;
    return this.TP.get(url(), {});
  };

  GET_ResultEvidences = (resultId: number): Promise<MainResponse<PatchResultEvidences>> => {
    const url = () => `results/evidences/principal/${resultId}`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_ResultEvidences = <T>(resultId: number, body: T): Promise<MainResponse<PatchResultEvidences>> => {
    const url = () => `results/evidences/by-result-id/${resultId}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_Years = (resultCode?: number, reportYear?: number): Promise<MainResponse<GetYear[]>> => {
    const url = 'results/year';

    let params = new HttpParams();
    if (resultCode != null) params = params.set('resultCode', resultCode.toString());
    if (reportYear != null) params = params.set('reportYear', reportYear.toString());

    return this.TP.get(url, { params });
  };

  GET_IpOwners = (): Promise<MainResponse<IpOwners[]>> => {
    const url = () => `results/intellectual-property/owners`;
    return this.TP.get(url(), { loadingTrigger: true });
  };

  GET_ApplicationOptions = (): Promise<MainResponse<GenericList[]>> => {
    const url = () => `results/intellectual-property/application-options`;
    return this.TP.get(url(), { loadingTrigger: true });
  };

  GET_DisseminationQualifications = (id?: number): Promise<MainResponse<GenericList[]>> => {
    const url = () => (id !== undefined ? `dissemination-qualifications/${id}` : 'dissemination-qualifications');
    return this.TP.get(url(), {});
  };

  GET_ToolFunctions = (): Promise<MainResponse<GenericList[]>> => {
    const url = () => `tool-functions`;
    return this.TP.get(url(), {});
  };

  GET_ExpansionPotentials = (): Promise<MainResponse<GenericList[]>> => {
    const url = () => `expansion-potentials`;
    return this.TP.get(url(), {});
  };

  GET_IpOwner = (id: number): Promise<MainResponse<PatchIpOwner>> => {
    const url = () => `results/intellectual-property/${id}`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_IpOwners = <T>(id: number, body: T): Promise<MainResponse<PatchIpOwner>> => {
    const url = () => `results/intellectual-property/${id}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_CapacitySharing = (): Promise<MainResponse<GetCapSharing>> => {
    const url = () => `results/capacity-sharing/by-result-id/${this.cache.getCurrentNumericResultId()}`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_CapacitySharing = <T>(body: T): Promise<MainResponse<GetCapSharing>> => {
    const url = () => `results/capacity-sharing/by-result-id/${this.cache.getCurrentNumericResultId()}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_PolicyChange = (id: number): Promise<MainResponse<GetPolicyChange>> => {
    const url = () => `results/policy-change/by-result-id/${id}`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_PolicyChange = <T>(id: number, body: T): Promise<MainResponse<GetPolicyChange>> => {
    const url = () => `results/policy-change/by-result-id/${id}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_Alignments = (id: number, params?: AlignmentRequestParams): Promise<MainResponse<GetAllianceAlignment>> => {
    const url = () => `results/${id}/alignments`;
    let httpParams = new HttpParams();
    if (params?.portfolioId != null) httpParams = httpParams.set('portfolioId', String(params.portfolioId));
    if (params?.return != null) httpParams = httpParams.set('return', String(params.return));
    return this.TP.get(url(), {
      ...(httpParams.keys().length ? { params: httpParams } : {}),
      loadingTrigger: true,
      useResultInterceptor: true
    });
  };

  PATCH_Alignments = <T>(id: number, body: T, params?: AlignmentRequestParams): Promise<MainResponse<PatchAllianceAlignment>> => {
    const url = () => `results/${id}/alignments`;
    let httpParams = new HttpParams();
    if (params?.portfolioId != null) httpParams = httpParams.set('portfolioId', String(params.portfolioId));
    if (params?.return != null) httpParams = httpParams.set('return', String(params.return));
    return this.TP.patch(url(), body, {
      ...(httpParams.keys().length ? { params: httpParams } : {}),
      useResultInterceptor: true
    });
  };

  GET_SessionFormat = (): Promise<MainResponse<SessionFormat[]>> => {
    const url = () => `session/format`;
    return this.TP.get(url(), {});
  };

  GET_SessionType = (): Promise<MainResponse<SessionType[]>> => {
    const url = () => `session/type`;
    return this.TP.get(url(), {});
  };

  GET_Degrees = (): Promise<MainResponse<Degree[]>> => {
    const url = () => `degree`;
    return this.TP.get(url(), {});
  };

  GET_SessionLength = (): Promise<MainResponse<Length[]>> => {
    const url = () => `session/length`;
    return this.TP.get(url(), {});
  };

  GET_Gender = (): Promise<MainResponse<Gender[]>> => {
    const url = () => `gender`;
    return this.TP.get(url(), {});
  };

  GET_ReferencesType = (): Promise<MainResponse<GenericList[]>> => {
    const url = () => `notable-reference-types`;
    return this.TP.get(url(), {});
  };

  GET_Metadata = (id: number, platform?: string): Promise<MainResponse<GetMetadata>> => {
    const url = () => `results/${id}/metadata`;
    return this.TP.get(url(), {
      useResultInterceptor: true,
      platform: platform
    });
  };

  GET_Countries = (params?: { 'is-sub-national'?: boolean }): Promise<MainResponse<GetCountries[]>> => {
    const url = () => `tools/clarisa/countries`;
    const stringParams = params ? Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])) : undefined;
    return this.TP.getWithParams(url(), stringParams);
  };

  GET_DeliveryModalities = (): Promise<MainResponse<GetDeliveryModality[]>> => {
    const url = () => `delivery-modalities`;
    return this.TP.get(url(), {});
  };

  GET_Languages = (): Promise<MainResponse<GetLanguages[]>> => {
    const url = () => `tools/clarisa/languages`;
    return this.TP.get(url(), {});
  };

  GET_SessionPurpose = (): Promise<MainResponse<SessionPurpose[]>> => {
    const url = () => `session/purpose`;
    return this.TP.get(url(), {});
  };

  GET_ContractsByUser = (orderField?: string, direction?: string): Promise<MainResponse<GetContractsByUser[]>> => {
    const orderFieldQuery = orderField ? `&order-field=${orderField}` : '';
    const directionQuery = direction ? `&direction=${direction}` : '';
    const url = () => 'agresso/contracts/results/current-user';
    const fullUrl = `${url()}${orderFieldQuery}${directionQuery}`;
    return this.TP.get(fullUrl, {});
  };

  GET_FindContracts = (filters?: {
    'current-user'?: boolean;
    'contract-code'?: string;
    'project-name'?: string;
    'principal-investigator'?: string;
    lever?: string;
    status?: string;
    'start-date'?: string;
    'order-field'?: string;
    direction?: string;
    'end-date'?: string;
    'funding-type'?: string;
    query?: string;
    page?: number | string;
    limit?: number | string;
    project?: string;
    'exclude-pooled-funding'?: boolean;
    'with-indicators'?: boolean;
    'pool-funding-contributor'?: boolean;
  }): Promise<MainResponse<FindContractsResponse>> => {
    const url = () => 'agresso/contracts/find-contracts';
    const params = this.buildFindContractsParams(filters);
    return this.TP.get(url(), { params });
  };

  PATCH_PoolFundingTag = (code: string, body: PoolFundingTagPatchBody): Promise<MainResponse<PoolFundingTagPatchResponse>> => {
    const url = () => `agresso/contracts/${encodeURIComponent(code)}/pool-funding-tag`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  // Bilateral routes are URI-versioned and the backend regex on :resultCode accepts
  // only digits, so we strip any known platform prefix the FE may pass in (route
  // params arrive as STAR-123 or TIP-123). Platform travels in the interceptor's
  // reportingPlatforms query, not in this path (D-7).
  private bilateralPath(resultCode: string, suffix = ''): string {
    let numeric = resultCode;
    const upper = resultCode.toUpperCase();
    for (const platform of Object.values(PLATFORM_CODES)) {
      const prefix = `${platform}-`;
      if (upper.startsWith(prefix)) {
        numeric = resultCode.slice(prefix.length);
        break;
      }
    }
    return `v1/results/${encodeURIComponent(numeric)}/pool-funding-alignment${suffix}`;
  }

  GET_PoolFundingAlignment = (resultCode: string): Promise<MainResponse<AlignmentResponse>> => {
    return this.TP.get(this.bilateralPath(resultCode), { useResultInterceptor: true });
  };

  // Per-result SP picker source — scoped to the result's mapped CLARISA project.
  // Replaces the catalog-wide GET_SciencePrograms as the picker source (the catalog
  // method stays for display-only contexts). No query params; scoping is server-side.
  GET_PoolFundingSciencePrograms = (resultCode: string): Promise<MainResponse<PoolFundingSciencePrograms>> => {
    return this.TP.get(this.bilateralPath(resultCode, '/science-programs'), { useResultInterceptor: true });
  };

  // Result-scoped ToC catalog (SP → level → ToC result → indicator), sourced live
  // from lambda-toc via the backend's cache. Same path as the modal-era tree — the
  // backend reshaped the envelope to `BilateralTocCatalogResponse` (only the generic
  // changed here). Read-only; no query params today.
  // @sdd-spec docs/specs/bilateral-module/toc-mapping-v2 (T-BIL-TM2-02)
  GET_PoolFundingHlosIndicators = (resultCode: string): Promise<MainResponse<BilateralTocCatalogResponse>> => {
    return this.TP.get(this.bilateralPath(resultCode, '/hlos-indicators'), { useResultInterceptor: true });
  };

  PATCH_PoolFundingAlignment = (resultCode: string, body: UpdatePoolFundingAlignmentDto): Promise<MainResponse<AlignmentResponse>> => {
    return this.TP.patch(this.bilateralPath(resultCode), body, { useResultInterceptor: true });
  };

  // Center Admin — Bilateral Project Mappings CRUD.
  // @sdd-spec docs/specs/bilateral-module/center-admin-project-mapping (T-BIL-CAM-01)
  GET_BilateralProjectMappings = (query?: BilateralMappingListQuery): Promise<MainResponse<BilateralMappingListPage>> => {
    const url = () => `bilateral-project-mappings`;
    const params: Record<string, string> = {};
    if (query?.page !== undefined) params['page'] = String(query.page);
    if (query?.limit !== undefined) params['limit'] = String(query.limit);
    if (query?.search) params['search'] = query.search;
    if (query?.is_active !== undefined) params['is_active'] = String(query.is_active);
    if (query?.status) params['status'] = query.status;
    if (query?.source) params['source'] = query.source;
    return this.TP.getWithParams(url(), params);
  };

  GET_BilateralProjectMapping = (id: number): Promise<MainResponse<BilateralProjectMapping>> => {
    const url = () => `bilateral-project-mappings/${id}`;
    return this.TP.get(url(), {});
  };

  POST_BilateralProjectMapping = (body: CreateBilateralMappingBody): Promise<MainResponse<BilateralMappingUpsertResult>> => {
    const url = () => `bilateral-project-mappings`;
    return this.TP.post(url(), body, { useResultInterceptor: true });
  };

  PATCH_BilateralProjectMapping = (id: number, body: UpdateBilateralMappingBody): Promise<MainResponse<BilateralProjectMapping>> => {
    const url = () => `bilateral-project-mappings/${id}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  PATCH_BilateralProjectMappingDeactivate = (
    id: number,
    body: { justification: string; notes?: string }
  ): Promise<MainResponse<BilateralProjectMapping>> => {
    const url = () => `bilateral-project-mappings/${id}/deactivate`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  // Each key is included only when the caller set it.
  // An omitted body becomes `{}` so activate with no edits keeps the empty body (R-MSE-005 AC.5).
  PATCH_ActivateBilateralMapping = (
    id: number,
    body?: { notes?: string; clarisa_project_id?: number; justification?: string }
  ): Promise<MainResponse<BilateralProjectMapping>> => {
    const url = () => `bilateral-project-mappings/${id}/activate`;
    return this.TP.patch(url(), body ?? {}, { useResultInterceptor: true });
  };

  // @akili-spec docs/specs/bilateral/annualized-project-mapping — T-08 / R-APM-003
  // The year is resolved on the server. No `phase` query or body.
  GET_BilateralMappingCoverage = (): Promise<MainResponse<AutomapperCoverage>> => {
    const url = () => `bilateral-project-mappings/coverage`;
    return this.TP.getWithParams(url(), {});
  };

  POST_AutomapperPreview = (body: object = {}): Promise<MainResponse<AutomapperPreviewResponse>> => {
    const url = () => `bilateral-project-mappings/auto-map/preview`;
    return this.TP.post(url(), body, { useResultInterceptor: true });
  };

  POST_AutomapperApply = (body: object = {}): Promise<MainResponse<AutomapperApplyResponse>> => {
    const url = () => `bilateral-project-mappings/auto-map/apply`;
    return this.TP.post(url(), body, { useResultInterceptor: true });
  };

  GET_ClarisaBilateralProjects = (search?: string): Promise<MainResponse<ClarisaBilateralProjectOption[]>> => {
    const url = () => `tools/clarisa/projects/bilateral`;
    if (search) return this.TP.getWithParams(url(), { search });
    return this.TP.get(url(), {});
  };

  GET_ResultsCount = (agreementId: string): Promise<MainResponse<GetProjectDetail>> => {
    const url = () => `agresso/contracts/${agreementId}/results/count`;
    return this.TP.get(url(), {});
  };

  GET_TopContributorsContracts = (contractId: string, limit = 5): Promise<MainResponse<TopContributorsContractReport>> => {
    const url = () => `agresso/contracts/reports/top-contributors-contracts?contract-id=${encodeURIComponent(contractId)}&limit=${limit}`;
    return this.TP.get(url(), {});
  };

  GET_TopPartners = (contractId: string, limit = 5): Promise<MainResponse<TopPartnersReport>> => {
    const url = () => `agresso/contracts/reports/top-partners?contract-id=${encodeURIComponent(contractId)}&limit=${limit}`;
    return this.TP.get(url(), {});
  };

  GET_TopMainContactPersons = (contractId: string, limit = 5): Promise<MainResponse<TopMainContactPersonsReport>> => {
    const url = () => `agresso/contracts/reports/top-main-contact-persons?contract-id=${encodeURIComponent(contractId)}&limit=${limit}`;
    return this.TP.get(url(), {});
  };

  GET_TopPrimaryLevers = (contractId: string, limit = 5): Promise<MainResponse<TopPrimaryLeversReport>> => {
    const url = () => `agresso/contracts/reports/top-primary-levers?contract-id=${encodeURIComponent(contractId)}&limit=${limit}`;
    return this.TP.get(url(), {});
  };

  GET_ContractStaff = (contractId: string): Promise<MainResponse<ContractStaffReport>> => {
    const url = () => `agresso/contracts/reports/contract-staff?contract-id=${encodeURIComponent(contractId)}`;
    return this.TP.get(url(), {});
  };

  GET_GeoScope = (contractId: string, limit = 5): Promise<MainResponse<GeoScopeReport>> => {
    const url = () => `agresso/contracts/reports/geo-scope?contract-id=${encodeURIComponent(contractId)}&limit=${limit}`;
    return this.TP.get(url(), {});
  };

  GET_GeneralReport = (): Promise<MainResponse<GeneralReportItem[]>> => {
    const url = () => `results/general-report/all`;
    return this.TP.get(url(), {});
  };

  GET_ResultsByContractId = (contractId: string): Promise<MainResponse<GetResultsByContract[]>> => {
    const url = () => `results/contracts/${contractId}`;
    return this.TP.get(url(), {});
  };

  GET_ResultsStatus = (): Promise<MainResponse<GetResultsStatus[]>> => {
    const url = () => `results/status/result-amount/current-user`;
    return this.TP.get(url(), {});
  };

  GET_AllResultStatus = (): Promise<MainResponse<GetAllResultStatus[]>> => {
    const url = () => `results/status`;
    return this.TP.get(url(), {});
  };

  GET_IndicatorsResultsAmount = (): Promise<MainResponse<GetIndicatorsResultsAmount[]>> => {
    const url = () => `indicators/results-amount/current-user`;
    return this.TP.get(url(), {});
  };

  GET_LatestResults = (): Promise<MainResponse<LatestResult[]>> => {
    const url = () => `results/last-updated/current-user?limit=3`;
    return this.TP.get(url(), {});
  };

  GET_GeoLocation = (id: number): Promise<MainResponse<GetGeoLocation>> => {
    const url = () => `results/${id}/geo-location`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_GeoLocation = <T>(id: number, body: T): Promise<MainResponse<GetGeoLocation>> => {
    const url = () => `results/${id}/geo-location`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_LinkedResults = (id: number): Promise<MainResponse<LinkResultsResponse>> => {
    const url = () => `link-results/details/${id}`;
    return this.TP.get(url(), { loadingTrigger: true, useResultInterceptor: true });
  };

  PATCH_LinkedResults = (id: number, body: LinkResultsResponse): Promise<MainResponse<LinkResultsResponse>> => {
    const url = () => `link-results/details/${id}`;
    return this.TP.patch(url(), body, { useResultInterceptor: true });
  };

  GET_Regions = (): Promise<MainResponse<GetRegion[]>> => {
    const url = () => `tools/clarisa/regions`;
    return this.TP.get(url(), {});
  };

  GET_GeoSearch = (scope: string, search: string): Promise<MainResponse<GetGeoSearch[]>> => {
    const url = () => `tools/clarisa/manager/opensearch/${scope}/search?query=${search}`;
    return this.TP.get(url(), {});
  };

  GET_OpenSearchCountries = (search: string): Promise<MainResponse<GetOsCountries[]>> => {
    const url = () => `tools/clarisa/manager/opensearch/countries/search?query=${search}`;
    return this.TP.get(url(), {});
  };

  GET_AgrovocSearch$ = (query: string): Observable<MainResponse<AgrovocTerm[]>> =>
    this.TP.getObservable<AgrovocTerm[]>('tools/agrovoc/search', { params: new HttpParams().set('query', query) });

  GET_ImpactAreas = (): Promise<MainResponse<ImpactArea[]>> => {
    const url = () => `tools/clarisa/impact-areas`;
    return this.TP.get(url(), {});
  };

  GET_OpenSearchSubNationals = (search: string, openSearchFilters?: OpenSearchFilters): Promise<MainResponse<GetOsSubNationals[]>> => {
    const { country } = openSearchFilters || {};
    const countryQuery = country ? `&country=${country}` : '';
    const url = () => `tools/clarisa/manager/opensearch/subnational/search?query=${search}${countryQuery}`;
    return this.TP.get(url(), {});
  };

  GET_OpenSearchResult = (search: string, sampleSize: number): Promise<MainResponse<GetOsResult[]>> => {
    const url = () => `opensearch/result/search?query=${search}&sample-size=${sampleSize}`;
    return this.TP.get(url(), {});
  };

  GET_AnnouncementSettingAvailable = (): Promise<MainResponse<GetAnnouncementSettingAvailable[]>> => {
    const url = () => `announcement-setting/available`;
    return this.TP.get(url(), {});
  };

  indicatorsWithResult = this.signalEndpoint.createEndpoint<GetAllIndicators[]>(() => 'indicators/with/result');
  indicatorTabs = this.signalEndpoint.createEndpoint<GetAllIndicators[]>(() => 'indicators', 'indicatortabs');

  // Add the saveErrors endpoint
  saveErrors = (error: PostError): Promise<MainResponse<PostError>> => {
    const url = () => '';
    return this.TP.post(url(), { error }, { isAuth: environment.saveErrorsUrl });
  };

  GET_CurrentUser = (token: string): Promise<MainResponse<GetCurrentUser>> => {
    const url = () => `authorization/users/current`;
    return this.TP.get(url(), { isAuth: true, token });
  };

  PATCH_ReportingCycle = (resultCode: number, newReportYear: string) => {
    const url = () => `results/green-checks/new-reporting-cycle/${resultCode}/year/${newReportYear}`;
    return this.TP.patch(url(), {});
  };

  GET_AllSubmitionStatus = () => {
    const url = () => `results/green-checks/change/status`;
    return this.TP.get(url(), {});
  };

  PATCH_SubmitResult = (
    { resultCode, comment, status }: PatchSubmitResult,
    body?: PatchSubmitResultLatest
  ): Promise<MainResponse<PatchSubmitResult | ExtendedHttpErrorResponse>> => {
    const url = () => `results/status/workflow/change-status/${resultCode}/to-status/${status}`;
    const requestBody: PatchSubmitResultLatest = body ? { ...body, submission_comment: comment ?? '' } : { submission_comment: comment ?? '' };
    return this.TP.post(url(), requestBody, { useResultInterceptor: true });
  };

  POST_PrmsSync = (resultCode: number): Promise<MainResponse<PrmsSyncResponse>> => {
    const url = () => `results/${resultCode}/prms-sync`;
    return this.TP.post(url(), {}, { useResultInterceptor: true });
  };

  GET_PrmsSyncHistory = (resultCode: number): Promise<MainResponse<PrmsSyncHistoryResponse>> => {
    const url = () => `results/${resultCode}/prms-sync/history`;
    return this.TP.get(url(), { useResultInterceptor: true });
  };

  GET_PrmsPushStatus = (resultCode: number, year?: number | string): Promise<MainResponse<PrmsPushStatusResponse>> => {
    const url = () => `results/${resultCode}/prms-sync`;
    let httpParams = new HttpParams();
    if (year != null && `${year}` !== '') {
      httpParams = httpParams.set('pushYear', String(year));
    }
    return this.TP.get(url(), {
      ...(httpParams.keys().length ? { params: httpParams } : {}),
      useResultInterceptor: true,
      noCache: true
    });
  };

  GET_ReviewStatuses = () => {
    const url = () => `results/status/review-statuses`;
    return this.TP.get(url(), {});
  };

  GET_ResultStatus = (id: string | number): Promise<MainResponse<ResultStatus>> => {
    const url = () => `results/status/${id}`;
    return this.TP.get(url(), {});
  };

  GET_NextStep = (resultCode: number, reportingPlatforms?: string, reportYear?: number): Promise<MainResponse<GetNextStep>> => {
    const url = () => {
      const baseUrl = `results/status/workflow/result/${resultCode}/next-step`;
      const params: string[] = [];

      if (reportingPlatforms) {
        params.push(`reportingPlatforms=${reportingPlatforms}`);
      }
      if (reportYear) {
        params.push(`reportYear=${reportYear}`);
      }

      return params.length > 0 ? `${baseUrl}?${params.join('&')}` : baseUrl;
    };

    return this.TP.get(url(), {});
  };

  GET_GreenChecks = (resultCode: number, platform?: string): Promise<MainResponse<GreenChecks>> => {
    const basePath = `results/green-checks/${resultCode}`;
    const query = platform ? '?reportingPlatforms=' + platform : '';
    const url = () => basePath + query;
    return this.TP.get(url(), {});
  };

  GET_SubmitionHistory = (resultCode: number) => {
    const url = () => `results/green-checks/history/${resultCode}`;
    return this.TP.get(url(), { useResultInterceptor: true });
  };

  PATCH_StatusChangeDate = (resultCode: number, submissionHistoryId: number, newDate: string): Promise<MainResponse<unknown>> => {
    const url = () =>
      `results/green-checks/change/status/date/${resultCode}/submission-history/${submissionHistoryId}?newDate=${encodeURIComponent(newDate)}`;
    return this.TP.patch(url(), {}, { useResultInterceptor: true });
  };

  DELETE_Result = (resultCode: number) => {
    const url = () => `results/${resultCode}/delete`;
    return this.TP.delete(url(), { useResultInterceptor: true });
  };

  // Feedback | Ask for help
  PATCH_Feedback = (body: AskForHelp) => {
    const url = () => `reporting-feedback/send`;
    return this.TP.patch(url(), body);
  };

  GET_GithubVersion = () => {
    const timestamp = new Date().getTime();
    const urlWithTimestamp = `${environment.frontVersionUrl}?t=${timestamp}`;
    return this.TP.get('', { isAuth: urlWithTimestamp, noCache: true });
  };

  // Live OICR only: no useResultInterceptor, so the request never sends a version.
  GET_OicrWordTemplate = (code: number | string): Promise<Blob> => {
    return this.TP.getBlob(`results/oicr/word-template/${code}`);
  };

  GET_OICRDetails = (resultCode: number | string): Promise<MainResponse<GetOICRDetails>> => {
    const url = () => `results/oicr/details/${resultCode}`;
    return this.TP.get(url(), {});
  };

  GET_OICRModal = (resultCode: number): Promise<MainResponse<OicrCreation>> => {
    const url = () => `results/oicr/${resultCode}/modal`;
    return this.TP.get(url(), {});
  };

  GET_OICRMetadata = (resultCode: number, source?: ExistingOicrSource): Promise<MainResponse<OicrCreation>> => {
    const url = () => `temp/oicrs/${resultCode}/metadata${source ? `?source=${source}` : ''}`;
    return this.TP.get(url(), {});
  };

  //? >>>>>>>>>>>> Utils <<<<<<<<<<<<<<<<<

  cleanBody(body: Record<string, unknown>) {
    for (const key in body) {
      if (typeof body[key] === 'string') {
        body[key] = '';
      } else if (typeof body[key] === 'number') {
        body[key] = null;
      } else if (Array.isArray(body[key])) {
        body[key] = [];
      } else {
        body[key] = null;
      }
    }
  }

  updateSignalBody(body: WritableSignal<Record<string, unknown>>, newBody: Record<string, unknown>) {
    for (const key in newBody) {
      if (newBody[key] !== null) {
        body.update(prev => ({ ...prev, [key]: newBody[key] }));
      }
    }
  }

  private buildFindContractsParams(filters?: {
    'current-user'?: boolean;
    'contract-code'?: string;
    'project-name'?: string;
    'principal-investigator'?: string;
    lever?: string;
    status?: string;
    'start-date'?: string;
    'end-date'?: string;
    'funding-type'?: string;
    query?: string;
    page?: number | string;
    limit?: number | string;
    project?: string;
    'exclude-pooled-funding'?: boolean;
    'with-indicators'?: boolean;
    'pool-funding-contributor'?: boolean;
    'order-field'?: string;
    direction?: string;
  }): HttpParams {
    let params = new HttpParams();
    if (!filters) return params;
    const filterKeys: (keyof typeof filters)[] = [
      'current-user',
      'contract-code',
      'project-name',
      'principal-investigator',
      'lever',
      'status',
      'start-date',
      'end-date',
      'funding-type',
      'query',
      'page',
      'limit',
      'project',
      'exclude-pooled-funding',
      'with-indicators',
      'pool-funding-contributor',
      'order-field',
      'direction'
    ];
    filterKeys.forEach(key => {
      const value = filters[key];
      if (value != null && value !== '') {
        params = params.set(key, value.toString());
      }
    });
    return params;
  }

  fastResponse = (body: { prompt: string; input_text: string }) => {
    const url = () => `fast-response`;
    return this.TP.post(url(), body, { isAuth: environment.fastResponseUrl, clarisaApiKey: true });
  };

  POST_feedback = (body: InteractionFeedbackPayload) => {
    const url = () => `interactions`;
    return this.TP.post(url(), body, { isAuth: environment.feedbackUrl });
  };

  // ─── Pooled Funding Monitor — @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor (T-07) ──
  // Read-only. Empty / null query params are omitted from the URL.

  /** GET /api/pooled-funding-monitor/summary?scope=mine|all */
  GET_PfmSummary = (scope: PfmScope): Promise<MainResponse<PfmSummary>> => {
    const url = () => `pooled-funding-monitor/summary${pfmQueryString({ scope })}`;
    return this.TP.get(url(), {});
  };

  /** GET /api/pooled-funding-monitor/queue?scope&project&sp&status&type&chip */
  GET_PfmQueue = (query: PfmQueueQuery): Promise<MainResponse<PfmQueue>> => {
    const url = () => `pooled-funding-monitor/queue${pfmQueryString(query)}`;
    return this.TP.get(url(), {});
  };

  /** GET /api/pooled-funding-monitor/synced-results?scope&sp&type&status&search&page&limit */
  GET_PfmSyncedResults = (query: PfmSyncedResultsQuery): Promise<MainResponse<PfmSyncedResultsPage>> => {
    const url = () => `pooled-funding-monitor/synced-results${pfmQueryString(query)}`;
    return this.TP.get(url(), {});
  };

  /** GET /api/pooled-funding-monitor/queue/projects/:projectCode/results (same query as /queue) */
  GET_PfmProjectResults = (projectCode: string, query: PfmQueueQuery): Promise<MainResponse<PfmResultRow[]>> => {
    const url = () => `pooled-funding-monitor/queue/projects/${encodeURIComponent(projectCode)}/results${pfmQueryString(query)}`;
    return this.TP.get(url(), {});
  };

  // ─── PI Delegates — @akili-spec docs/specs/changes/my-pi-delegates-ui (T-UI-01) ──────────
  //
  // `scope` (@akili-spec docs/specs/changes/my-pi-delegates-admin-scope): omitted for a
  // PI or delegate, 'all' for a System/Center Admin. The endpoints are the same either
  // way — only the breadth of what comes back changes, and the server refuses 'all' for
  // anyone who is not an admin.

  /**
   * GET /api/pi-delegates?projectId=<id>
   * Returns one project enriched with its active delegates.
   */
  GET_PIDelegatesByProject = (projectId: string): Promise<MainResponse<ProjectDelegates>> => {
    const url = () => `pi-delegates?projectId=${encodeURIComponent(projectId)}`;
    return this.TP.get(url(), {});
  };

  /**
   * GET /api/pi-delegates/by-delegate?delegate_user_id=<id>
   * Returns one person enriched with the active projects they are delegated for.
   * NOTE: delegate_user_id is a QUERY param — not a path param.
   */
  GET_PIDelegatesByDelegate = (delegateUserId: number): Promise<MainResponse<DelegateProjects>> => {
    const url = () => `pi-delegates/by-delegate?delegate_user_id=${encodeURIComponent(delegateUserId)}`;
    return this.TP.get(url(), {});
  };

  /**
   * GET /api/pi-delegates/by-user/projects?user_id=<id>[&scope=all]
   * Returns all ProjectDelegates[] for the projects the user manages (PI or delegate),
   * or — with scope 'all' — every project on the platform (admins only; 403 otherwise).
   * @akili-spec docs/specs/changes/my-pi-delegates-ui (T-UI-01 / by-user endpoints)
   * @akili-spec docs/specs/changes/my-pi-delegates-admin-scope (admin scope)
   */
  GET_PIDelegatesByUserProjects = (userId: number, scope?: PiDelegateScope): Promise<MainResponse<ProjectDelegates[]>> => {
    const url = () => `pi-delegates/by-user/projects?user_id=${encodeURIComponent(userId)}${piDelegateScopeParam(scope)}`;
    return this.TP.get(url(), {});
  };

  /**
   * GET /api/pi-delegates/by-user/access?user_id=<id>[&scope=all]
   *
   * Cheap yes/no: does this user manage any project (as PI or active delegate)?
   * Used to hide the whole My PI Delegates module for users with neither role.
   * With scope 'all' the answer is yes for any admin, since they administer every project.
   */
  GET_PiDelegateAccess = (userId: number, scope?: PiDelegateScope): Promise<MainResponse<{ has_access: boolean }>> => {
    const url = () => `pi-delegates/by-user/access?user_id=${encodeURIComponent(userId)}${piDelegateScopeParam(scope)}`;
    return this.TP.get(url(), {});
  };

  /**
   * GET /api/pi-delegates/by-user/people?user_id=<id>[&scope=all]
   * Returns distinct DelegateProjects[] across all projects the user manages,
   * or — with scope 'all' — every delegate on the platform (admins only; 403 otherwise).
   * @akili-spec docs/specs/changes/my-pi-delegates-ui (T-UI-01 / by-user endpoints)
   * @akili-spec docs/specs/changes/my-pi-delegates-admin-scope (admin scope)
   */
  GET_PIDelegatesByUserPeople = (userId: number, scope?: PiDelegateScope): Promise<MainResponse<DelegateProjects[]>> => {
    const url = () => `pi-delegates/by-user/people?user_id=${encodeURIComponent(userId)}${piDelegateScopeParam(scope)}`;
    return this.TP.get(url(), {});
  };

  /**
   * POST /api/pi-delegates
   * Sync-assigns delegates per project. Each project_id receives the full desired
   * delegate list; anyone active but not in the sent list is revoked by the backend.
   */
  POST_PIDelegates = (body: {
    assignments: {
      project_id: string;
      delegates: ({ delegate_user_id: number } | { email: string; first_name: string; last_name: string })[];
    }[];
  }): Promise<MainResponse<unknown>> => {
    const url = () => `pi-delegates`;
    return this.TP.post(url(), body, {});
  };

  /**
   * DELETE /api/pi-delegates  (body-carrying DELETE)
   * Accepts either:
   *   Shape A — { project_ids?: string[]; delegate_user_ids?: number[] }
   *   Shape B — { pi_delegate_ids?: number[] }
   *
   * ToPromiseService.delete does not accept a body, so this delegates to
   * HttpClient directly (same pattern as ToPromiseService.getBlob).
   */
  DELETE_PIDelegates = (
    body: { project_ids?: string[]; delegate_user_ids?: number[] } | { pi_delegate_ids?: number[] }
  ): Promise<MainResponse<unknown>> => {
    const url = this.TP.getEnv(undefined) + `pi-delegates`;
    return firstValueFrom(this.TP.http.delete<MainResponse<unknown>>(url, { body }));
  };

  /**
   * POST /api/pi-delegates/export/by-project/xlsx → xlsx blob.
   * `project_codes` are the rows currently shown, in display order.
   */
  POST_PiDelegatesExportByProjectXlsx = (body: PiDelegatesExportByProjectBody): Promise<Blob> => {
    return this.TP.postBlob('pi-delegates/export/by-project/xlsx', body, {});
  };

  /**
   * POST /api/pi-delegates/export/by-person/xlsx → xlsx blob.
   * `delegate_user_ids` are the rows currently shown, in display order.
   */
  POST_PiDelegatesExportByPersonXlsx = (body: PiDelegatesExportByPersonBody): Promise<Blob> => {
    return this.TP.postBlob('pi-delegates/export/by-person/xlsx', body, {});
  };

  /**
   * GET /api/pi-delegates/history?project_id=<code>  OR  ?delegate_user_id=<id>
   * Exactly one parameter must be provided.
   * Returns delegation history entries NEWEST-FIRST.
   */
  GET_PIDelegatesHistory = (params: {
    project_id?: string;
    delegate_user_id?: number;
    scope?: PiDelegateScope;
  }): Promise<MainResponse<PiDelegateHistoryEntry[]>> => {
    let qs: string;
    if (params.project_id !== undefined) {
      qs = `project_id=${encodeURIComponent(params.project_id)}`;
    } else {
      qs = `delegate_user_id=${encodeURIComponent(params.delegate_user_id!)}`;
    }
    const url = () => `pi-delegates/history?${qs}${piDelegateScopeParam(params.scope)}`;
    return this.TP.get(url(), {});
  };

  // ─── Users — @akili-spec docs/specs/changes/my-pi-delegates-ui (T-UI-08) ────────

  /**
   * GET /api/users/active?search=<optional>
   * Returns active users (Accepted + is_active) for the People picker.
   * Appends the ?search query parameter only when a non-empty string is supplied.
   */
  GET_ActiveUsers = (search?: string): Promise<MainResponse<ActiveUser[]>> => {
    const qs = search && search.length > 0 ? `?search=${encodeURIComponent(search)}` : '';
    const url = () => `users/active${qs}`;
    return this.TP.get(url(), {});
  };

  GET_LeverStrategicOutcomes = (leverId: number): Promise<MainResponse<LeverStrategicOutcome[]>> => {
    const url = () => `lever-strategic-outcome/by-lever/${leverId}`;
    return this.TP.get(url(), {});
  };

  /** SDG targets available for a lever (use with onlySdgTargets=true for target list only). */
  GET_LeverSdgTargets = (leverId: number, onlySdgTargets = true): Promise<MainResponse<LeverSdgTargetApi[]>> => {
    const q = onlySdgTargets ? '?only_sdg_targets=true' : '';
    const url = () => `lever-sdg-targets/by-lever/${leverId}${q}`;
    return this.TP.get(url(), {});
  };

  /** All center-admin lever–SDG target mapping rows (flat or nested `lever` + `sdg_target`; normalize in UI). */
  GET_LeverSdgTargetMappings = (): Promise<MainResponse<unknown[]>> => {
    return this.TP.get('lever-sdg-targets', {});
  };

  /** Create or update lever–SDG target associations (batch). */
  PATCH_LeverSdgTargets = (body: PatchLeverSdgTargetsRequest): Promise<MainResponse<unknown>> => {
    return this.TP.patch('lever-sdg-targets', body, {});
  };

  /** Remove a single lever–SDG target mapping. */
  DELETE_LeverSdgTargetMapping = (id: number): Promise<MainResponse<unknown>> => {
    return this.TP.delete(`lever-sdg-targets/${id}`, {});
  };

  GET_AutorContact = (resultCode: number): Promise<MainResponse<ContactPersonResponse | ContactPersonResponse[]>> => {
    const url = () => `result-user/author-contact/by-result/${resultCode}`;
    return this.TP.get(url(), { useResultInterceptor: true });
  };

  POST_AutorContact = (body: { user_id: number; informative_role_id: number; orcid?: string }, resultCode: number): Promise<MainResponse<ContactPersonResponse>> => {
    const url = () => `result-user/author-contact/save-by-result/${resultCode}`;
    return this.TP.post(url(), body, {});
  };

  DELETE_AutorContact = (resultUserId: number, resultId: number) => {
    const url = () => `result-user/author-contact/${resultUserId}/by-result/${resultId}`;
    return this.TP.delete(url(), { useResultInterceptor: true });
  };

  // @akili-spec changes/profile-simulation — R-IMP-001/002/004, design §4.
  // `mainApiUrl` already ends in `/api` and this app registers no version
  // segment (D-imp-17), so these paths are `impersonation/...`, not `/api/v1/...`.

  /** `GET /impersonation/users?search=` — R-IMP-001. `SYSTEM_ADMIN` only, server-enforced. */
  searchImpersonationUsers = (search: string): Promise<MainResponse<ImpersonationUserRow[]>> => {
    const url = () => `impersonation/users`;
    const params = new HttpParams().set('search', search);
    return this.TP.get(url(), { params });
  };

  /** `POST /impersonation/start` — R-IMP-002. */
  startImpersonation = (body: { target_user_id: number; reason?: string }): Promise<MainResponse<ImpersonationStartResponse>> => {
    const url = () => `impersonation/start`;
    return this.TP.post(url(), body, {});
  };

  /**
   * `POST /impersonation/end` — R-IMP-004. `sessionId` is sent explicitly as
   * `X-Impersonation-Session` (via `ToPromiseService`'s `headers` config) so
   * this call is self-contained and does not depend on the `jWtInterceptor`
   * impersonation-header wiring (T-08) — `ImpersonationService.end()` calls
   * this both from an active session and from the restore-after-reload path,
   * before that interceptor has any signal to attach a header from.
   */
  endImpersonation = (sessionId: string, reason?: 'manual' | 'logout'): Promise<MainResponse<ImpersonationEndResponse>> => {
    const url = () => `impersonation/end`;
    const body = reason ? { reason } : {};
    return this.TP.post(url(), body, { headers: { 'X-Impersonation-Session': sessionId } });
  };

  /** `GET /impersonation/current` — R-IMP-004. Same self-contained header rationale as `endImpersonation`. */
  currentImpersonation = (sessionId: string): Promise<MainResponse<ImpersonationCurrentResponse>> => {
    const url = () => `impersonation/current`;
    return this.TP.get(url(), { headers: { 'X-Impersonation-Session': sessionId } });
  };

  // @akili-spec institutional-performance/strategy-framework T-12 — design §4, A0–A11.
  // Unversioned `/api/strategy-framework/...` (no `/v1`). Literal paths match the controller.

  /** A0. Server clock, portfolios, default portfolio. */
  GET_StrategyFrameworkContext = (): Promise<MainResponse<FrameworkContext>> => {
    return this.TP.get('strategy-framework/context', {});
  };

  /** A1. Consumer read. The Framework page does not call this (it reads A1e). */
  GET_StrategyFramework = (portfolioId: number): Promise<MainResponse<FrameworkView>> => {
    const params = new HttpParams().set('portfolioId', String(portfolioId));
    return this.TP.get('strategy-framework/framework', { params });
  };

  /** A1e. Admin read. `usageLabels` is once on the view. */
  GET_StrategyFrameworkEditor = (portfolioId: number): Promise<MainResponse<FrameworkEditorView>> => {
    const params = new HttpParams().set('portfolioId', String(portfolioId));
    return this.TP.get('strategy-framework/framework/editor', { params });
  };

  /** A2. At most 200 ids, comma-separated. */
  GET_StrategyFrameworkResolve = (ids: readonly number[]): Promise<MainResponse<FrameworkResolveRow[]>> => {
    const params = new HttpParams().set('ids', ids.join(','));
    return this.TP.get('strategy-framework/resolve', { params });
  };

  /** A3. Root when `parentId` is omitted; `kind: 'IOB'` proposes `IOB-n`. */
  GET_StrategyFrameworkCodeProposal = (query: FrameworkCodeProposalQuery): Promise<MainResponse<FrameworkCodeProposal>> => {
    let params = new HttpParams().set('portfolioId', String(query.portfolioId));
    if (query.parentId !== undefined) params = params.set('parentId', String(query.parentId));
    if (query.kind !== undefined) params = params.set('kind', query.kind);
    if (query.year !== undefined) params = params.set('year', String(query.year));
    return this.TP.get('strategy-framework/code-proposal', { params });
  };

  /** A4. Active staff, at least 2 characters, at most 20. */
  GET_StrategyFrameworkStaff = (search: string): Promise<MainResponse<FrameworkStaffOption[]>> => {
    const params = new HttpParams().set('search', search);
    return this.TP.get('strategy-framework/staff', { params });
  };

  /** A5. Creates an element. The level is derived from the parent. */
  POST_StrategyFrameworkElement = (body: CreateFrameworkElementPayload): Promise<MainResponse<FrameworkElement>> => {
    return this.TP.post('strategy-framework/elements', body, {});
  };

  /** A8. Declared in the client next to the element writes; the path is the literal `elements/:id/blockers`. */
  GET_StrategyFrameworkElementBlockers = (id: number): Promise<MainResponse<FrameworkElementBlockers>> => {
    return this.TP.get(`strategy-framework/elements/${id}/blockers`, {});
  };

  /** A6. `parentId: null` is sent through so the service can answer 400. */
  PATCH_StrategyFrameworkElement = (id: number, body: UpdateFrameworkElementPayload): Promise<MainResponse<FrameworkElement>> => {
    return this.TP.patch(`strategy-framework/elements/${id}`, body, {});
  };

  /** A7. */
  DELETE_StrategyFrameworkElement = (id: number): Promise<MainResponse<{ id: number }>> => {
    return this.TP.delete(`strategy-framework/elements/${id}`, {});
  };

  /** A9 years. Every year of the portfolio range, zero counts included. */
  GET_StrategyFrameworkObjectiveYears = (portfolioId: number): Promise<MainResponse<FrameworkObjectiveYears>> => {
    const params = new HttpParams().set('portfolioId', String(portfolioId));
    return this.TP.get('strategy-framework/objectives/years', { params });
  };

  /** A9 list. */
  GET_StrategyFrameworkObjectives = (portfolioId: number, year: number): Promise<MainResponse<FrameworkObjective[]>> => {
    const params = new HttpParams().set('portfolioId', String(portfolioId)).set('year', String(year));
    return this.TP.get('strategy-framework/objectives', { params });
  };

  /** A11. Literal path, not `objectives/:id`. */
  POST_StrategyFrameworkCarryForward = (body: CarryForwardObjectivesPayload): Promise<MainResponse<CarryForwardObjectivesResult>> => {
    return this.TP.post('strategy-framework/objectives/carry-forward', body, {});
  };

  /** A10 create. */
  POST_StrategyFrameworkObjective = (body: CreateInstitutionalObjectivePayload): Promise<MainResponse<FrameworkObjective>> => {
    return this.TP.post('strategy-framework/objectives', body, {});
  };

  /** A10 update. `portfolioId` is not a field of the body. */
  PATCH_StrategyFrameworkObjective = (id: number, body: UpdateInstitutionalObjectivePayload): Promise<MainResponse<FrameworkObjective>> => {
    return this.TP.patch(`strategy-framework/objectives/${id}`, body, {});
  };

  /** A10 delete. */
  DELETE_StrategyFrameworkObjective = (id: number): Promise<MainResponse<{ id: number }>> => {
    return this.TP.delete(`strategy-framework/objectives/${id}`, {});
  };

  // @akili-spec institutional-performance/institutional-indicators T-14 — design §4.
  // Unversioned `/api/institutional-kpis/...` (no `/v1`). Literal paths match the controller.

  /** K0. One row per portfolio year with its KPI count. */
  GET_InstitutionalKpiContext = (portfolioId: number): Promise<MainResponse<KpiContext>> => {
    const params = new HttpParams().set('portfolioId', String(portfolioId));
    return this.TP.get('institutional-kpis/context', { params });
  };

  /** K1. T-14 reads only the deadline from it; the list view (T-15) reads the rest. */
  GET_InstitutionalKpiYear = (portfolioId: number, year: number): Promise<MainResponse<KpiYearView>> => {
    const params = new HttpParams().set('portfolioId', String(portfolioId)).set('year', String(year));
    return this.TP.get('institutional-kpis', { params });
  };

  /** K11. The consumer read of the year: every KPI year in full (T-15 export joins it onto the list rows by id). */
  GET_InstitutionalKpiRead = (portfolioId: number, year: number): Promise<MainResponse<KpiYearDetail[]>> => {
    const params = new HttpParams().set('portfolioId', String(portfolioId)).set('year', String(year));
    return this.TP.get('institutional-kpis/read', { params });
  };

  /** K2. One KPI year in full, with its row version. */
  GET_InstitutionalKpiDetail = (kpiYearId: number): Promise<MainResponse<KpiYearDetail>> => {
    return this.TP.get(`institutional-kpis/${kpiYearId}`);
  };

  /** K3. The Id the next KPI will get (the editor shows it as a preview). */
  GET_InstitutionalKpiNextCode = (portfolioId: number): Promise<MainResponse<KpiNextCode>> => {
    const params = new HttpParams().set('portfolioId', String(portfolioId));
    return this.TP.get('institutional-kpis/next-code', { params });
  };

  /** K10. The org units of the year's structure. */
  GET_InstitutionalKpiUnits = (year: number): Promise<MainResponse<KpiUnitOption[]>> => {
    const params = new HttpParams().set('year', String(year));
    return this.TP.get('institutional-kpis/units', { params });
  };

  /** K4. */
  POST_InstitutionalKpi = (body: CreateKpiPayload): Promise<MainResponse<KpiYearDetail>> => {
    return this.TP.post('institutional-kpis', body, {});
  };

  /** K5. Omitted fields are unchanged; `rowVersion` is the version read. */
  PATCH_InstitutionalKpi = (kpiYearId: number, body: UpdateKpiPayload): Promise<MainResponse<KpiYearDetail>> => {
    return this.TP.patch(`institutional-kpis/${kpiYearId}`, body, {});
  };

  /** K6. Physical delete of one KPI year; the row version read guards it (a stale one is a 409). `ToPromiseService.delete` takes no params. */
  DELETE_InstitutionalKpi = (kpiYearId: number, rowVersion: number): Promise<MainResponse<KpiDeletedResult>> => {
    return this.TP.delete(`institutional-kpis/${kpiYearId}?rowVersion=${rowVersion}`, {});
  };

  /** K7. Copies a year's KPIs into the next year. */
  POST_InstitutionalKpiCarryForward = (body: KpiCarryForwardPayload): Promise<MainResponse<KpiCarryForwardResult>> => {
    return this.TP.post('institutional-kpis/carry-forward', body, {});
  };

  /** K8. Newest first. Without `kpiId` it is the whole year, deleted KPIs included. */
  GET_InstitutionalKpiHistory = (portfolioId: number, year: number, kpiId?: number | null): Promise<MainResponse<KpiChangeEntry[]>> => {
    let params = new HttpParams().set('portfolioId', String(portfolioId)).set('year', String(year));
    if (kpiId !== undefined && kpiId !== null) params = params.set('kpiId', String(kpiId));
    return this.TP.get('institutional-kpis/history', { params });
  };

  /** K9. An empty `text` clears the deadline; the response `text` is then null. */
  PUT_InstitutionalKpiDeadline = (body: KpiDeadlinePayload): Promise<MainResponse<KpiDeadlineResult>> => {
    return this.TP.put('institutional-kpis/deadline', body, {});
  };

  /** K12 (R-RPT-001). Publishes a complete KPI year; the server decides completeness (409 with the missing items). */
  POST_KpiPublish = (kpiYearId: number, rowVersion: number): Promise<MainResponse<KpiYearDetail>> => {
    return this.TP.post(`institutional-kpis/${kpiYearId}/publish`, { rowVersion }, {});
  };

  /** K13 (R-RPT-001). Back to draft; a 409 names the reports that block it. */
  POST_KpiUnpublish = (kpiYearId: number, rowVersion: number): Promise<MainResponse<KpiYearDetail>> => {
    return this.TP.post(`institutional-kpis/${kpiYearId}/unpublish`, { rowVersion }, {});
  };

  // @akili-spec institutional-performance/kpi-reporting T-13 — design §4 (R0-R5).
  // Unversioned `/api/kpi-reporting/...` (no `/v1`). The dashboard read (R6, `/read`) is a later task's.

  /** R0. The reporting year, the switch, the deadline and the caller's units (any signed-in user). */
  GET_KpiReportingContext = (): Promise<MainResponse<ReportContext>> => {
    return this.TP.get('kpi-reporting/context');
  };

  /** R1. Tiles, selector units and one row per KPI-year; `unitId` absent = all departments. */
  GET_KpiReportingHome = (year: number, unitId?: number | null): Promise<MainResponse<ReportHome>> => {
    let params = new HttpParams().set('year', String(year));
    if (unitId !== undefined && unitId !== null) params = params.set('unitId', String(unitId));
    return this.TP.get('kpi-reporting', { params });
  };

  /** R2. One KPI-year with its reports; `unitId` absent = the caller's first contributing unit. */
  GET_KpiReportPage = (kpiYearId: number, unitId?: number | null): Promise<MainResponse<KpiReportPage>> => {
    let params = new HttpParams();
    if (unitId !== undefined && unitId !== null) params = params.set('unitId', String(unitId));
    return this.TP.get(`kpi-reporting/${kpiYearId}`, { params });
  };

  /** R3. Save draft / Save changes. `rowVersion: null` = "I expect no report yet". */
  PUT_KpiReport = (kpiYearId: number, orgUnitId: number, body: SaveReportPayload): Promise<MainResponse<KpiReport>> => {
    return this.TP.put(`kpi-reporting/${kpiYearId}/units/${orgUnitId}`, body, {});
  };

  /** R4. Same body as R3; a 400 carries `{ missing: [...] }`. */
  POST_KpiReportSubmit = (kpiYearId: number, orgUnitId: number, body: SaveReportPayload): Promise<MainResponse<KpiReport>> => {
    return this.TP.post(`kpi-reporting/${kpiYearId}/units/${orgUnitId}/submit`, body, {});
  };

  /** R5. Back to Draft; only the version read. */
  POST_KpiReportReopen = (kpiYearId: number, orgUnitId: number, body: ReopenReportPayload): Promise<MainResponse<KpiReport>> => {
    return this.TP.post(`kpi-reporting/${kpiYearId}/units/${orgUnitId}/reopen`, body, {});
  };
}
