import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, In } from 'typeorm';
import { ResultPdfReportService } from './result-pdf-report.service';
import { ResultsService } from '../../../results/results.service';
import { ResultEvidencesService } from '../../../result-evidences/result-evidences.service';
import { ResultIpRightsService } from '../../../result-ip-rights/result-ip-rights.service';
import { ClarisaLeversService } from '../../../../tools/clarisa/entities/clarisa-levers/clarisa-levers.service';
import { AppConfig } from '../../../../shared/utils/app-config.util';
import { ResultContract } from '../../../result-contracts/entities/result-contract.entity';
import { ResultLever } from '../../../result-levers/entities/result-lever.entity';
import { ResultLeverSdgTarget } from '../../../result-lever-sdg-targets/entities/result-lever-sdg-target.entity';
import { ResultInstitution } from '../../../result-institutions/entities/result-institution.entity';
import { Result } from '../../../results/entities/result.entity';
import { ResultPdfIndicatorSectionRegistry } from './indicator-sections/result-pdf-indicator-section.registry';
import { PdfViewerService } from '../../../../tools/pdf-viewer/pdf-viewer.service';
import { PdfTemplates } from '../../../../tools/pdf-viewer/enums/pdf-templates.enum';
import { ReportMsApp } from '../../../../tools/broker/report-ms.app';
import { PortfoliosService } from '../../../portfolios/portfolios.service';
import { ResultSdg } from '../../../result-sdgs/entities/result-sdg.entity';
import { ResultStrategicObjective } from '../../../result-strategic-objectives/entities/result-strategic-objective.entity';
import { ResultImpactOutcome } from '../../../result-impact-outcomes/entities/result-impact-outcome.entity';
import { LeverRolesEnum } from '../../../lever-roles/enum/lever-roles.enum';
import { BilateralProjectMapping } from '../../../bilateral-project-mapping/entities/bilateral-project-mapping.entity';

describe('ResultPdfReportService', () => {
  let service: ResultPdfReportService;

  const resultsService = {
    findGeneralInfo: jest.fn(),
    findMetadataResult: jest.fn(),
    findGeoLocation: jest.fn(),
  };
  const resultEvidencesService = {
    findPrincipalEvidence: jest.fn(),
  };
  const resultIpRightsService = {
    findByResultId: jest.fn(),
  };
  const indicatorSectionRegistry = {
    buildSections: jest.fn(),
  };
  const clarisaLeversService = {
    homologatedData: jest.fn(),
    findByShortName: jest.fn(),
  };
  const contractRepo = { find: jest.fn() };
  const leverRepo = { find: jest.fn() };
  const sdgTargetRepo = { find: jest.fn() };
  const institutionRepo = { find: jest.fn() };
  const resultRepo = { findOne: jest.fn() };
  const resultSdgRepo = { find: jest.fn() };
  const strategicObjectiveRepo = { find: jest.fn() };
  const impactOutcomeRepo = { find: jest.fn() };
  const bilateralMappingRepo = { find: jest.fn() };
  const portfoliosService = { findByYear: jest.fn() };
  const PORTFOLIO_1 = {
    id: 1,
    name: 'Portfolio 1',
    start_year: 2021,
    end_year: 2025,
  };
  const PORTFOLIO_2 = {
    id: 2,
    name: 'Portfolio 2',
    start_year: 2026,
    end_year: 2030,
  };
  const pdfViewerService = {
    postData: jest.fn(),
    renderPdf: jest.fn(),
  };
  const dataSourceQuery = jest.fn();
  const reportMsApp = {
    getPdfReport: jest.fn(),
  };

  const mockReportDependencies = () => {
    resultsService.findGeneralInfo.mockResolvedValue({
      title: 'Title',
      description: 'Description',
      year: 2025,
      keywords: [],
      main_contact_person: null,
    });
    resultsService.findMetadataResult.mockResolvedValue({
      result_id: 10,
      result_official_code: 8245,
      indicator_id: 1,
      indicator_name: 'Capacity Sharing for Development',
      report_year: 2025,
    });
    portfoliosService.findByYear.mockResolvedValue(PORTFOLIO_1);
    resultsService.findGeoLocation.mockResolvedValue({
      geo_scope_id: 1,
      regions: [],
      countries: [],
      comment_geo_scope: null,
    });
    resultEvidencesService.findPrincipalEvidence.mockResolvedValue({
      evidence: [],
      notable_references: [],
    });
    resultIpRightsService.findByResultId.mockResolvedValue({
      potential_asset: true,
    });
    contractRepo.find.mockResolvedValue([]);
    leverRepo.find.mockResolvedValue([]);
    sdgTargetRepo.find.mockResolvedValue([]);
    institutionRepo.find.mockResolvedValue([]);
    resultRepo.findOne.mockResolvedValue({ is_partner_not_applicable: false });
    resultSdgRepo.find.mockResolvedValue([]);
    strategicObjectiveRepo.find.mockResolvedValue([]);
    impactOutcomeRepo.find.mockResolvedValue([]);
    bilateralMappingRepo.find.mockResolvedValue([]);
    dataSourceQuery.mockResolvedValue([]);
    indicatorSectionRegistry.buildSections.mockResolvedValue({});
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ResultPdfReportService,
        { provide: ResultsService, useValue: resultsService },
        { provide: ResultEvidencesService, useValue: resultEvidencesService },
        { provide: ResultIpRightsService, useValue: resultIpRightsService },
        {
          provide: ResultPdfIndicatorSectionRegistry,
          useValue: indicatorSectionRegistry,
        },
        { provide: ClarisaLeversService, useValue: clarisaLeversService },
        {
          provide: DataSource,
          useValue: {
            query: dataSourceQuery,
            getRepository: jest.fn((entity) => {
              if (entity === ResultContract) return contractRepo;
              if (entity === ResultLever) return leverRepo;
              if (entity === ResultLeverSdgTarget) return sdgTargetRepo;
              if (entity === ResultInstitution) return institutionRepo;
              if (entity === Result) return resultRepo;
              if (entity === ResultSdg) return resultSdgRepo;
              if (entity === ResultStrategicObjective)
                return strategicObjectiveRepo;
              if (entity === ResultImpactOutcome) return impactOutcomeRepo;
              if (entity === BilateralProjectMapping)
                return bilateralMappingRepo;
              throw new Error(`Unexpected repository for ${entity?.name}`);
            }),
          },
        },
        {
          provide: AppConfig,
          useValue: { BUCKET_URL: 'https://bucket.example' },
        },
        { provide: PdfViewerService, useValue: pdfViewerService },
        { provide: ReportMsApp, useValue: reportMsApp },
        { provide: PortfoliosService, useValue: portfoliosService },
      ],
    }).compile();

    service = module.get(ResultPdfReportService);
  });

  it('builds all PDF sections and generates URL via report MS by default', async () => {
    mockReportDependencies();
    reportMsApp.getPdfReport.mockResolvedValue('https://s3.example/pdf');

    const pdfUrl = await service.buildReport(10, PdfTemplates.CAP_SHARING);

    expect(indicatorSectionRegistry.buildSections).toHaveBeenCalledWith(10, 1);
    expect(reportMsApp.getPdfReport).toHaveBeenCalledWith(
      PdfTemplates.CAP_SHARING,
      10,
      expect.objectContaining({
        general_information: expect.objectContaining({
          title: 'Title',
          result_code: 8245,
        }),
        geographic_scope: expect.objectContaining({
          geo_scope_id: '1',
        }),
        evidence: expect.objectContaining({
          evidence: [],
        }),
        results_partners: expect.objectContaining({
          is_partner_not_applicable: false,
        }),
        ip_rights: expect.objectContaining({
          potential_asset: true,
        }),
      }),
      { paperWidth: undefined, paperHeight: undefined },
    );
    expect(
      reportMsApp.getPdfReport.mock.calls[0][2].cap_sharing,
    ).toBeUndefined();
    expect(Object.keys(reportMsApp.getPdfReport.mock.calls[0][2])).toEqual([
      'general_information',
      'alliance_alignment',
      'results_partners',
      'geographic_scope',
      'evidence',
      'ip_rights',
    ]);
    expect(pdfViewerService.postData).not.toHaveBeenCalled();
    expect(pdfViewerService.renderPdf).not.toHaveBeenCalled();
    expect(pdfUrl).toBe('https://s3.example/pdf');
  });

  it('leaves ip_rights out of the Policy Change payload', async () => {
    mockReportDependencies();
    resultsService.findMetadataResult.mockResolvedValue({
      result_official_code: 30341,
      indicator_id: 4,
      indicator_name: 'Policy Change',
      report_year: 2025,
    });
    reportMsApp.getPdfReport.mockResolvedValue('url');

    await service.buildReport(10, PdfTemplates.POLICY_CHANGE);

    const payload = reportMsApp.getPdfReport.mock.calls[0][2];
    expect(reportMsApp.getPdfReport.mock.calls[0][0]).toBe('policy_change');
    expect(payload).not.toHaveProperty('ip_rights');
    expect(payload.general_information).toEqual(
      expect.objectContaining({
        indicator_id: 4,
        result_type: 'Policy Change',
      }),
    );
  });

  it('renders HTML via pdf viewer when isHtml is true', async () => {
    mockReportDependencies();
    pdfViewerService.postData.mockResolvedValue('uuid-123');
    pdfViewerService.renderPdf.mockResolvedValue('<html>report</html>');

    const html = await service.buildReport(10, PdfTemplates.CAP_SHARING, true, {
      paperWidth: '600px',
      paperHeight: '1000px',
    });

    expect(reportMsApp.getPdfReport).not.toHaveBeenCalled();
    expect(pdfViewerService.postData).toHaveBeenCalledWith(
      expect.objectContaining({
        general_information: expect.objectContaining({
          title: 'Title',
          result_code: 8245,
        }),
      }),
    );
    expect(pdfViewerService.renderPdf).toHaveBeenCalledWith(
      PdfTemplates.CAP_SHARING,
      'uuid-123',
    );
    expect(html).toBe('<html>report</html>');
  });

  it('merges indicator-specific sections from the registry', async () => {
    mockReportDependencies();
    resultsService.findMetadataResult.mockResolvedValue({
      result_id: 17898,
      result_official_code: 8245,
      indicator_id: 1,
      indicator_name: 'Capacity Sharing for Development',
    });
    indicatorSectionRegistry.buildSections.mockResolvedValue({
      cap_sharing: {
        session_format_id: 1,
        individual: { trainee_name: 'test' },
        session_format_label: 'Individual training',
      },
    });
    reportMsApp.getPdfReport.mockResolvedValue(
      'https://s3.example/cap-sharing',
    );

    const pdfUrl = await service.buildReport(17898, PdfTemplates.CAP_SHARING);

    expect(indicatorSectionRegistry.buildSections).toHaveBeenCalledWith(
      17898,
      1,
    );
    expect(reportMsApp.getPdfReport).toHaveBeenCalledWith(
      PdfTemplates.CAP_SHARING,
      17898,
      expect.objectContaining({
        cap_sharing: {
          session_format_id: 1,
          individual: { trainee_name: 'test' },
          session_format_label: 'Individual training',
        },
      }),
      { paperWidth: undefined, paperHeight: undefined },
    );
    expect(pdfUrl).toBe('https://s3.example/cap-sharing');
  });

  it('renders the inn_dev template when the report asked is Innovation Development', async () => {
    mockReportDependencies();
    pdfViewerService.postData.mockResolvedValue('uuid-9');
    pdfViewerService.renderPdf.mockResolvedValue('<html>inn</html>');

    await service.buildReport(10, PdfTemplates.INN_DEV, true);

    expect(pdfViewerService.renderPdf).toHaveBeenCalledWith(
      PdfTemplates.INN_DEV,
      'uuid-9',
    );
  });

  it('resolves the portfolio from the reporting year and reads Portfolio 1 levers', async () => {
    mockReportDependencies();
    reportMsApp.getPdfReport.mockResolvedValue('url');

    await service.buildReport(10, PdfTemplates.CAP_SHARING);

    expect(portfoliosService.findByYear).toHaveBeenCalledWith(2025);
    expect(leverRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          lever_role_id: LeverRolesEnum.ALIGNMENT,
        }),
      }),
    );
    expect(strategicObjectiveRepo.find).not.toHaveBeenCalled();
    const alignment =
      reportMsApp.getPdfReport.mock.calls[0][2].alliance_alignment;
    expect(alignment.portfolio).toEqual(PORTFOLIO_1);
    expect(alignment.primary_levers).toEqual([]);
  });

  it('reads Research Areas, Strategic Objectives and Impact Outcomes on Portfolio 2', async () => {
    mockReportDependencies();
    portfoliosService.findByYear.mockResolvedValue(PORTFOLIO_2);
    resultsService.findMetadataResult.mockResolvedValue({
      result_official_code: 8245,
      indicator_id: 4,
      indicator_name: 'Policy Change',
      report_year: 2026,
    });
    leverRepo.find.mockResolvedValue([
      {
        result_lever_id: 7,
        lever_id: '12',
        lever_role_id: 3,
        is_primary: true,
        lever: { short_name: 'Biodiversity' },
      },
    ]);
    strategicObjectiveRepo.find.mockResolvedValue([
      { strategic_objective: { id: 1, name: 'Objective' } },
    ]);
    impactOutcomeRepo.find.mockResolvedValue([
      { impact_outcome: { id: 2, name: 'Outcome' } },
    ]);
    reportMsApp.getPdfReport.mockResolvedValue('url');

    await service.buildReport(10, PdfTemplates.CAP_SHARING);

    expect(portfoliosService.findByYear).toHaveBeenCalledWith(2026);
    expect(leverRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          lever_role_id: LeverRolesEnum.RESEARCH_AREAS_ALIGNMENT,
        }),
      }),
    );
    const alignment =
      reportMsApp.getPdfReport.mock.calls[0][2].alliance_alignment;
    expect(alignment.portfolio.id).toBe(2);
    expect(alignment.research_areas[0].short_name).toBe('Biodiversity');
    expect(alignment.strategic_objectives).toEqual([
      { id: 1, name: 'Objective' },
    ]);
    expect(alignment.impact_outcomes).toEqual([{ id: 2, name: 'Outcome' }]);
    expect(alignment.primary_levers).toBeUndefined();
  });

  it('sends no portfolio when the result has no reporting year', async () => {
    mockReportDependencies();
    resultsService.findMetadataResult.mockResolvedValue({
      result_official_code: 8245,
      indicator_id: 1,
      report_year: null,
    });
    reportMsApp.getPdfReport.mockResolvedValue('url');

    await service.buildReport(10, PdfTemplates.CAP_SHARING);

    expect(portfoliosService.findByYear).not.toHaveBeenCalled();
    expect(
      reportMsApp.getPdfReport.mock.calls[0][2].alliance_alignment.portfolio,
    ).toBeNull();
  });

  it('flags each alignment contract as contributing to CGIAR Portfolio by its flag or an active bilateral mapping', async () => {
    mockReportDependencies();
    contractRepo.find.mockResolvedValue([
      {
        contract_id: 'A1',
        is_primary: true,
        agresso_contract: {
          agreement_id: 'A1',
          is_pool_funding_contributor: 1,
        },
      },
      {
        contract_id: 'A2',
        is_primary: false,
        agresso_contract: {
          agreement_id: 'A2',
          is_pool_funding_contributor: 0,
        },
      },
      {
        contract_id: 'A3',
        is_primary: false,
        agresso_contract: {
          agreement_id: 'A3',
          is_pool_funding_contributor: 0,
        },
      },
    ]);
    bilateralMappingRepo.find.mockResolvedValue([
      { agresso_agreement_id: 'A2' },
    ]);
    reportMsApp.getPdfReport.mockResolvedValue('https://s3.example/pdf');

    await service.buildReport(10, PdfTemplates.INN_DEV);

    expect(bilateralMappingRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          agresso_agreement_id: In(['A1', 'A2', 'A3']),
          is_active: true,
        },
      }),
    );
    const { contracts } =
      reportMsApp.getPdfReport.mock.calls[0][2].alliance_alignment;
    expect(
      contracts.map((c) => [c.contract_id, c.is_pool_funding_contributor]),
    ).toEqual([
      ['A1', true],
      ['A2', true],
      ['A3', false],
    ]);
  });

  it('skips the bilateral mapping query when the result has no alignment contracts', async () => {
    mockReportDependencies();
    reportMsApp.getPdfReport.mockResolvedValue('https://s3.example/pdf');

    await service.buildReport(10, PdfTemplates.CAP_SHARING);

    expect(bilateralMappingRepo.find).not.toHaveBeenCalled();
  });

  it("sends the SP/As of the result's CGIAR Portfolio mapping, primary first, with their CLARISA names", async () => {
    mockReportDependencies();
    dataSourceQuery.mockResolvedValue([
      { code: 'SP06', role: 'CONTRIBUTING', name: 'Climate Action' },
      { code: 'SP02', role: 'PRIMARY', name: 'Sustainable Farming' },
    ]);
    reportMsApp.getPdfReport.mockResolvedValue('url');

    await service.buildReport(10, PdfTemplates.POLICY_CHANGE);

    const [sql, params] = dataSourceQuery.mock.calls[0];
    expect(params).toEqual([10]);
    // Only a result that answered Yes, read from the newest alignment of the result-year
    expect(sql).toContain('pfa.has_contribution = 1');
    expect(sql).toContain('sp.is_active = 1');
    expect(sql).toContain('clarisa_science_programs');
    expect(
      reportMsApp.getPdfReport.mock.calls[0][2].alliance_alignment
        .cgiar_science_programs,
    ).toEqual([
      { code: 'SP02', name: 'Sustainable Farming' },
      { code: 'SP06', name: 'Climate Action' },
    ]);
  });

  it('leaves cgiar_science_programs out when the result has no mapped SP/A', async () => {
    mockReportDependencies();
    reportMsApp.getPdfReport.mockResolvedValue('url');

    await service.buildReport(10, PdfTemplates.CAP_SHARING);

    expect(
      reportMsApp.getPdfReport.mock.calls[0][2].alliance_alignment,
    ).not.toHaveProperty('cgiar_science_programs');
  });

  it('throws BadRequestException for unsupported report names', async () => {
    await expect(
      service.buildReport(10, 'unknown_report' as PdfTemplates),
    ).rejects.toThrow(BadRequestException);
  });
});
