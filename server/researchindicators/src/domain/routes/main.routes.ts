import { Routes } from '@nestjs/core';
import { ResultsModule } from '../entities/results/results.module';
import { AgressoContractModule } from '../entities/agresso-contract/agresso-contract.module';
import { AgressoContractCountriesModule } from '../entities/agresso-contract-countries/agresso-contract-countries.module';
import { UserAgressoContractsModule } from '../entities/user-agresso-contracts/user-agresso-contracts.module';
import { clarisaRoutes } from '../tools/clarisa/routes/clarisa.routes';
import { ResultInstitutionsModule } from '../entities/result-institutions/result-institutions.module';
import { ResultEvidencesModule } from '../entities/result-evidences/result-evidences.module';
import { ResultCapacitySharingModule } from '../entities/result-capacity-sharing/result-capacity-sharing.module';
import { IndicatorsModule } from '../entities/indicators/indicators.module';
import { IndicatorTypesModule } from '../entities/indicator-types/indicator-types.module';
import { AgressoToolsModule } from '../tools/agresso/agresso-tools.module';
import { ClarisaModule } from '../tools/clarisa/clarisa.module';
import { ResultPolicyChangeModule } from '../entities/result-policy-change/result-policy-change.module';
import { SessionFormatsModule } from '../entities/session-formats/session-formats.module';
import { SessionTypesModule } from '../entities/session-types/session-types.module';
import { SessionLengthsModule } from '../entities/session-lengths/session-lengths.module';
import { SessionPurposesModule } from '../entities/session-purposes/session-purposes.module';
import { DegreesModule } from '../entities/degrees/degrees.module';
import { DeliveryModalitiesModule } from '../entities/delivery-modalities/delivery-modalities.module';
import { GendersModule } from '../entities/genders/genders.module';
import { ResultStatusModule } from '../entities/result-status/result-status.module';
import { AllianceUserStaffModule } from '../entities/alliance-user-staff/alliance-user-staff.module';
import { ResultContractsModule } from '../entities/result-contracts/result-contracts.module';
import { AgressoStaffModule } from '../tools/agresso/staff/agresso-staff-tools.module';
import { ConnectionsModule } from '../entities/connections/connections.module';
import { openSearchRoutes } from '../tools/open-search/opensearch.routes';
import { AnnouncementSettingsModule } from '../entities/announcement-settings/announcement-settings.module';
import { ReportYearModule } from '../entities/report-year/report-year.module';
import { GreenChecksModule } from '../entities/green-checks/green-checks.module';
import { IntellectualPropertyOwnersModule } from '../entities/intellectual-property-owners/intellectual-property-owners.module';
import { ResultCapSharingIpModule } from '../entities/result-cap-sharing-ip/result-cap-sharing-ip.module';
import { ReportingFeedbackModule } from '../entities/reporting-feedback/reporting-feedback.module';
import { TipIntegrationModule } from '../tools/tip-integration/tip-integration.module';
import { AgrovocModule } from '../tools/agrovoc/agrovoc.module';
import { ResultInnovationDevModule } from '../entities/result-innovation-dev/result-innovation-dev.module';
import { ResultInnovationUseModule } from '../entities/result-innovation-use/result-innovation-use.module';
import { InnovationDevAnticipatedUsersModule } from '../entities/innovation-dev-anticipated-users/innovation-dev-anticipated-users.module';
import { ResultActorsModule } from '../entities/result-actors/result-actors.module';
import { ActorRolesModule } from '../entities/actor-roles/actor-roles.module';
import { ResultInstitutionTypesModule } from '../entities/result-institution-types/result-institution-types.module';
import { InstitutionTypeRolesModule } from '../entities/institution-type-roles/institution-type-roles.module';
import { IssueCategoriesModule } from '../entities/issue-categories/issue-categories.module';
import { DynamoFeedbackModule } from '../tools/dynamo-feedback/dynamo-feedback.module';
import { AppConfigModule } from '../entities/app-config/app-config.module';
import { DisseminationQualificationsModule } from '../entities/dissemination-qualifications/dissemination-qualifications.module';
import { ToolFunctionsModule } from '../entities/tool-functions/tool-functions.module';
import { ExpansionPotentialsModule } from '../entities/expansion-potentials/expansion-potentials.module';
import { ResultIpRightsModule } from '../entities/result-ip-rights/result-ip-rights.module';
import { IpRightsApplicationOptionsModule } from '../entities/ip-rights-application-options/ip-rights-application-options.module';
import { AppSecretsModule } from '../entities/app-secrets/app-secrets.module';
import { UserSettingsModule } from '../entities/user-settings/user-settings.module';
import { TagsModule } from '../entities/tags/tags.module';
import { ResultOicrModule } from '../entities/result-oicr/result-oicr.module';
import { MaturityLevelModule } from '../entities/maturity-level/maturity-level.module';
import { TempExternalOicrsModule } from '../entities/temp_external_oicrs/temp_external_oicrs.module';
import { AllianceUserStaffGroupsModule } from '../entities/alliance-user-staff-groups/alliance-user-staff-groups.module';
import { LeverStrategicOutcomeModule } from '../entities/lever-strategic-outcome/lever-strategic-outcome.module';
import { NotableReferenceTypesModule } from '../entities/notable-reference-types/notable-reference-types.module';
import { InformativeRolesModule } from '../entities/informative-roles/informative-roles.module';
import { ResultUsersModule } from '../entities/result-users/result-users.module';
import { ImpactAreaScoreModule } from '../entities/impact-area-score/impact-area-score.module';
import { LinkResultsModule } from '../entities/link-results/link-results.module';
import { ResultStatusTransitionsModule } from '../entities/result-status-transitions/result-status-transitions.module';
import { ResultStatusWorkflowModule } from '../entities/result-status-workflow/result-status-workflow.module';
import { LeverSdgTargetsModule } from '../entities/lever-sdg-targets/lever-sdg-targets.module';
import { ResultSdgTargetsModule } from '../entities/result-sdg-targets/result-sdg-targets.module';
import { ReportsModule } from '../entities/reports/reports.module';
import { BilateralModule } from '../entities/bilateral/bilateral.module';
import { ResultPrmsSyncModule } from '../entities/result-prms-sync/result-prms-sync.module';
import { PrmsWebhookCallbackModule } from '../entities/prms-webhook/prms-webhook-callback.module';
import { PrmsWebhookModule } from '../entities/prms-webhook/prms-webhook.module';
import { BilateralProjectMappingModule } from '../entities/bilateral-project-mapping/bilateral-project-mapping.module';
import { PRMS_CALLBACK_PATH } from '../shared/utils/prms-callback.constants';
import { RESULT_CODE } from '../shared/utils/results.util';
import { PortfoliosModule } from '../entities/portfolios/portfolios.module';
import { ControlListsModule } from '../entities/control-lists/control-lists.module';
import { OrganizationalStructureModule } from '../entities/organizational-structure/organizational-structure.module';
import { StrategyFrameworkModule } from '../entities/strategy-framework/strategy-framework.module';
import { InstitutionalKpisModule } from '../entities/institutional-kpis/institutional-kpis.module';
import { KpiReportingModule } from '../entities/kpi-reporting/kpi-reporting.module';
import { StrategicObjectivesModule } from '../entities/strategic-objectives/strategic-objectives.module';
import { ImpactOutcomesModule } from '../entities/impact-outcomes/impact-outcomes.module';
import { PiDelegatesModule } from '../entities/pi-delegates/pi-delegates.module';
import { PiDigestModule } from '../entities/pi-digest/pi-digest.module';
import { PooledFundingMonitorModule } from '../entities/pooled-funding-monitor/pooled-funding-monitor.module';
import { UsersModule } from '../entities/users/users.module';
import { ImpersonationModule } from '../entities/impersonation/impersonation.module';

const capSharingChildren: Routes = [
  {
    path: 'ip',
    module: ResultCapSharingIpModule,
  },
];

const ResultsChildren: Routes = [
  {
    path: `${RESULT_CODE}/pool-funding-alignment`,
    module: BilateralModule,
  },
  {
    path: `${RESULT_CODE}/prms-sync`,
    module: ResultPrmsSyncModule,
  },
  {
    path: 'intellectual-property',
    module: ResultIpRightsModule,
    children: [
      {
        path: 'application-options',
        module: IpRightsApplicationOptionsModule,
      },
      {
        path: 'owners',
        module: IntellectualPropertyOwnersModule,
      },
    ],
  },
  {
    path: 'oicr',
    module: ResultOicrModule,
  },
  {
    path: 'institutions',
    module: ResultInstitutionsModule,
  },
  {
    path: 'innovation-dev',
    module: ResultInnovationDevModule,
    children: [
      {
        path: 'anticipated-users',
        module: InnovationDevAnticipatedUsersModule,
      },
    ],
  },
  {
    path: 'innovation-use',
    module: ResultInnovationUseModule,
  },
  {
    path: 'evidences',
    module: ResultEvidencesModule,
  },
  {
    path: 'capacity-sharing',
    module: ResultCapacitySharingModule,
    children: capSharingChildren,
  },
  {
    path: 'policy-change',
    module: ResultPolicyChangeModule,
  },
  {
    path: 'status',
    module: ResultStatusModule,
    children: [
      {
        path: 'transitions',
        module: ResultStatusTransitionsModule,
      },
      {
        path: 'workflow',
        module: ResultStatusWorkflowModule,
      },
    ],
  },
  {
    path: 'alliance-user-staff',
    module: AllianceUserStaffModule,
    children: [
      {
        path: 'by-groups',
        module: AllianceUserStaffGroupsModule,
      },
    ],
  },
  {
    path: 'contracts',
    module: ResultContractsModule,
  },
  {
    path: 'year',
    module: ReportYearModule,
  },
  {
    path: 'green-checks',
    module: GreenChecksModule,
  },
  {
    path: 'actors',
    module: ResultActorsModule,
    children: [
      {
        path: 'roles',
        module: ActorRolesModule,
      },
    ],
  },
  {
    path: 'institution-types',
    module: ResultInstitutionTypesModule,
    children: [
      {
        path: 'roles',
        module: InstitutionTypeRolesModule,
      },
    ],
  },
];

const sessionChildren: Routes = [
  {
    path: 'format',
    module: SessionFormatsModule,
  },
  {
    path: 'type',
    module: SessionTypesModule,
  },
  {
    path: 'length',
    module: SessionLengthsModule,
  },
  {
    path: 'purpose',
    module: SessionPurposesModule,
  },
];

const agressiChildren: Routes = [
  {
    path: 'contracts',
    module: AgressoContractModule,
  },
  {
    path: 'staff',
    module: AllianceUserStaffModule,
  },
];

const agressotoolsChildren: Routes = [
  {
    path: 'staff',
    module: AgressoStaffModule,
  },
  {
    path: 'contracts',
    module: AgressoToolsModule,
  },
];

const toolsChildren: Routes = [
  {
    path: 'clarisa',
    module: ClarisaModule,
    children: clarisaRoutes,
  },
  {
    path: 'agresso',
    children: agressotoolsChildren,
  },
  {
    path: 'tip-integration',
    module: TipIntegrationModule,
  },
  {
    path: 'agrovoc',
    module: AgrovocModule,
  },
];

const children: Routes = [
  {
    path: 'portfolios',
    module: PortfoliosModule,
  },
  {
    path: 'control-lists',
    module: ControlListsModule,
  },
  {
    path: 'organizational-structure',
    module: OrganizationalStructureModule,
  },
  {
    path: 'strategy-framework',
    module: StrategyFrameworkModule,
  },
  {
    path: 'institutional-kpis',
    module: InstitutionalKpisModule,
  },
  {
    path: 'kpi-reporting',
    module: KpiReportingModule,
  },
  {
    path: 'configuration',
    module: AppConfigModule,
    children: [
      {
        path: 'application/secrets',
        module: AppSecretsModule,
      },
    ],
  },
  {
    path: 'user',
    children: [
      {
        path: 'configuration',
        module: UserSettingsModule,
      },
    ],
  },
  {
    path: 'strategic-objectives',
    module: StrategicObjectivesModule,
  },
  {
    path: 'impact-outcomes',
    module: ImpactOutcomesModule,
  },
  {
    path: 'results',
    children: ResultsChildren,
    module: ResultsModule,
  },
  {
    path: 'agresso',
    children: agressiChildren,
  },
  {
    path: 'agresso-contract-countries',
    module: AgressoContractCountriesModule,
  },
  {
    path: 'user-agresso-contracts',
    module: UserAgressoContractsModule,
  },
  {
    path: 'indicators',
    module: IndicatorsModule,
  },
  {
    path: 'indicator-types',
    module: IndicatorTypesModule,
  },
  {
    path: 'tools',
    children: toolsChildren,
  },
  {
    path: 'connection',
    module: ConnectionsModule,
  },
  {
    path: 'session',
    children: sessionChildren,
  },
  {
    path: 'degree',
    module: DegreesModule,
  },
  {
    path: 'delivery-modalities',
    module: DeliveryModalitiesModule,
  },
  {
    path: 'gender',
    module: GendersModule,
  },
  {
    path: 'lever-strategic-outcome',
    module: LeverStrategicOutcomeModule,
  },
  {
    path: 'lever-sdg-targets',
    module: LeverSdgTargetsModule,
  },
  {
    path: 'portfolio-2026-sdg-targets',
    module: ResultSdgTargetsModule,
  },
  {
    path: 'tags',
    module: TagsModule,
  },
  {
    path: 'maturity-levels',
    module: MaturityLevelModule,
  },
  {
    path: 'opensearch',
    children: openSearchRoutes,
  },
  {
    path: 'temp/oicrs',
    module: TempExternalOicrsModule,
  },
  {
    path: 'announcement-setting',
    module: AnnouncementSettingsModule,
  },
  {
    path: 'reporting-feedback',
    module: ReportingFeedbackModule,
  },
  {
    path: 'issue-categories',
    module: IssueCategoriesModule,
  },
  {
    path: 'dynamo-feedback',
    module: DynamoFeedbackModule,
  },
  {
    path: 'dissemination-qualifications',
    module: DisseminationQualificationsModule,
  },
  {
    path: 'tool-functions',
    module: ToolFunctionsModule,
  },
  {
    path: 'expansion-potentials',
    module: ExpansionPotentialsModule,
  },
  {
    path: 'notable-reference-types',
    module: NotableReferenceTypesModule,
  },
  {
    path: 'informative-roles',
    module: InformativeRolesModule,
  },
  {
    path: 'result-user',
    module: ResultUsersModule,
  },
  {
    path: 'impact-area-score',
    module: ImpactAreaScoreModule,
  },
  {
    path: 'link-results',
    module: LinkResultsModule,
  },
  {
    path: 'reports',
    module: ReportsModule,
  },
  {
    // NOTE: intentionally NOT under /admin — the existing JWT middleware exclude
    // pattern `/admin(.*)` (see src/app.module.ts configure()) was crafted to
    // skip JWT for the SSR admin pages, and would otherwise bypass auth on
    // these admin-REST endpoints. Access is gated by @Roles(CENTER_ADMIN,
    // SYSTEM_ADMIN) on the controller. See execution.md Pivot Record #1.
    path: 'bilateral-project-mappings',
    module: BilateralProjectMappingModule,
  },
  {
    // Top-level and disjoint from `prms-callback` (design.md DD-3, P-13) —
    // neither prefix may be a glob-match of the other. This is the
    // SYSTEM_ADMIN registration surface only.
    path: 'prms-webhook',
    module: PrmsWebhookModule,
  },
  {
    // Public write. Own module: RouterModule stamps one MODULE_PATH per
    // class, so this cannot share PrmsWebhookModule with the registration
    // prefix (DD-3). Authenticated only by CallbackSecretGuard.
    path: PRMS_CALLBACK_PATH,
    module: PrmsWebhookCallbackModule,
  },
  {
    path: 'pi-delegates',
    module: PiDelegatesModule,
  },
  {
    path: 'pi-digest',
    module: PiDigestModule,
  },
  {
    path: 'pooled-funding-monitor',
    module: PooledFundingMonitorModule,
  },
  {
    path: 'users',
    module: UsersModule,
  },
  {
    path: 'impersonation',
    module: ImpersonationModule,
  },
];

export const route: Routes = children;
