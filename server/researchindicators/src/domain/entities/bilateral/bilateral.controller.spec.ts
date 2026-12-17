import { Test, TestingModule } from '@nestjs/testing';
import { ArgumentMetadata, HttpStatus, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DECORATORS } from '@nestjs/swagger/dist/constants';
import { BilateralController } from './bilateral.controller';
import { BilateralService } from './bilateral.service';
import {
  BilateralHlosIndicatorsResponse,
  BilateralSpCatalog,
  BilateralTocCatalogIndicator,
  BilateralTocCatalogResult,
  BilateralTocLevelCatalog,
} from './dto/bilateral-hlos-indicators.response.dto';
import { ResultsUtil } from '../../shared/utils/results.util';
import { mockPortfolioUtilProvider } from '../../shared/testing/mock-portfolio.util';
import { ROLES_KEY, RolesGuard } from '../../shared/guards/roles.guard';
import { ResultOwnerGuard } from '../../shared/guards/result-owner.guard';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { User } from '../../complementary-entities/secondary/user/user.entity';
import {
  AlignmentResponse,
  TocAlignmentReadbackResponse,
  UpdatePoolFundingAlignmentDto,
} from './dto/update-pool-funding-alignment.dto';
import { ContributionDto } from './dto/upsert-indicator-mapping.dto';
import { PrmsAutoSyncTrigger } from '../result-prms-sync/prms-auto-sync.trigger';

// @sdd-spec docs/specs/bilateral-module/pending-items — T-15.6 / NFR-BIL-070
// @sdd-spec docs/specs/bilateral-module/toc-mapping-v2 — T-04 / R-BIL-090, R-BIL-091
// @sdd-spec docs/specs/bilateral/toc-optional-mapping — T-05 / R-BIL-114 (Swagger: design §6.3, D-C1-10)
//
// Handler-level coverage for the bilateral controller — asserts the controller
// is a thin pass-through to BilateralService + role-decorator metadata is
// wired correctly on every mutation endpoint. T-04 adds Swagger-metadata
// assertions for the reshaped GET /hlos-indicators handler (design §5: the
// frozen envelope must render at /swagger). T-05 adds the same class of
// assertion for GET / and PATCH / — the partial-row null contract
// (R-BIL-114) must be REGISTERED metadata, not merely a TSDoc comment
// (evidence disqualifier: a comment on an interface renders nothing in
// Swagger).

describe('BilateralController (T-15.6)', () => {
  let controller: BilateralController;

  const bilateral = {
    getAlignment: jest.fn(),
    getScienceProgramsForResult: jest.fn(),
    getHlosIndicatorsForResult: jest.fn(),
    listIndicators: jest.fn(),
    updateAlignment: jest.fn(),
    upsertContribution: jest.fn(),
    deleteContribution: jest.fn(),
  };
  // @akili-spec changes/prms-auto-sync — T-06: `result` is the row ResultsUtil
  // resolved for this request (P-19); a live row by default.
  const resultsUtil = {
    resultId: 19792,
    resultCode: '19792',
    result: {
      result_official_code: 19792,
      report_year_id: 2026,
      is_snapshot: false,
    },
  } as unknown as ResultsUtil;
  const trigger = { triggerAfterCommit: jest.fn() };

  const user: User = { sec_user_id: 42 } as User;
  const req = { user } as never;

  beforeEach(async () => {
    // Override guards so Nest doesn't try to instantiate their full DI graph
    // (RolesGuard / ResultOwnerGuard pull REQUEST-scoped services we don't
    // need for handler-level + metadata coverage).
    const passthrough = { canActivate: () => true };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BilateralController],
      providers: [
        { provide: BilateralService, useValue: bilateral },
        { provide: ResultsUtil, useValue: resultsUtil },
        { provide: PrmsAutoSyncTrigger, useValue: trigger },
        mockPortfolioUtilProvider,
      ],
    })
      .overrideGuard(RolesGuard)
      .useValue(passthrough)
      .overrideGuard(ResultOwnerGuard)
      .useValue(passthrough)
      .compile();

    controller = module.get(BilateralController);
  });

  beforeEach(() => {
    trigger.triggerAfterCommit.mockReset();
    trigger.triggerAfterCommit.mockResolvedValue(true);
    (resultsUtil as unknown as { result: unknown }).result = {
      result_official_code: 19792,
      report_year_id: 2026,
      is_snapshot: false,
    };
  });

  afterEach(() => jest.clearAllMocks());

  describe('handler delegation + envelope wrapping', () => {
    it('GET / → delegates to BilateralService.getAlignment + wraps 200 envelope', async () => {
      bilateral.getAlignment.mockResolvedValueOnce({ result_code: '19792' });

      const response = await controller.getAlignment(req);

      expect(bilateral.getAlignment).toHaveBeenCalledWith(19792, '19792', user);
      expect(response).toMatchObject({
        description: 'Pool funding alignment found',
        status: HttpStatus.OK,
        data: { result_code: '19792' },
      });
    });

    it('GET /science-programs → delegates to getScienceProgramsForResult', async () => {
      bilateral.getScienceProgramsForResult.mockResolvedValueOnce({
        mapping_status: 'mapped',
      });

      const response = await controller.getScienceProgramsForResult();

      expect(bilateral.getScienceProgramsForResult).toHaveBeenCalledWith(
        19792,
        '19792',
      );
      expect(response).toMatchObject({
        description: 'Bilateral science programs found',
        status: HttpStatus.OK,
      });
    });

    // @sdd-spec docs/specs/bilateral-module/toc-mapping-v2 — T-04 / R-BIL-090
    it('GET /hlos-indicators → delegates to getHlosIndicatorsForResult and wraps the frozen envelope untouched in ResponseUtils.format', async () => {
      const data = {
        result_code: '19792',
        mapping_status: 'mapped',
        clarisa_project: { id: 123, short_name: 'EMBRAPA - …' },
        result_type: 'capacity_sharing',
        allowed_levels: ['OUTPUT'],
        version_locked: false,
        catalogs: [],
      };
      bilateral.getHlosIndicatorsForResult.mockResolvedValueOnce(data);

      const response = await controller.getHlosIndicatorsForResult();

      expect(bilateral.getHlosIndicatorsForResult).toHaveBeenCalledWith(
        19792,
        '19792',
      );
      expect(bilateral.getHlosIndicatorsForResult).toHaveBeenCalledTimes(1);
      expect(response).toMatchObject({
        description: 'Bilateral HLOs and indicators found',
        status: HttpStatus.OK,
      });
      // The service payload rides `data` untouched — the controller never
      // reshapes the frozen FE envelope (design §5).
      expect((response as { data: unknown }).data).toBe(data);
    });

    it('GET /indicators → forwards search + indicator-type query params', async () => {
      bilateral.listIndicators.mockResolvedValueOnce([]);

      const response = await controller.listIndicators(req, 'foo', 'output');

      expect(bilateral.listIndicators).toHaveBeenCalledWith(
        19792,
        '19792',
        { search: 'foo', indicator_type: 'output' },
        user,
      );
      expect(response).toMatchObject({
        description: 'Pool funding indicators found',
        status: HttpStatus.OK,
      });
    });

    it('PATCH / → forwards the body to updateAlignment', async () => {
      // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-11
      // re-base: the service is fully mocked here (bilateral.updateAlignment
      // below), so this fixture never reaches resolvePrimarySpCode and the
      // block does not currently fail — but has_contribution:true without
      // primary_sp_code no longer represents a well-formed request under
      // R-BIL-121, and this test's own claim ("the controller forwards the
      // body verbatim") is sharper with a representative body. Fixture-only
      // change — the assertion (dto forwarded byte-for-byte) is untouched.
      const dto: UpdatePoolFundingAlignmentDto = {
        has_contribution: true,
        sp_codes: ['SP01'],
        primary_sp_code: 'SP01',
      };
      bilateral.updateAlignment.mockResolvedValueOnce({});

      const response = await controller.updateAlignment(req, dto);

      expect(bilateral.updateAlignment).toHaveBeenCalledWith(
        19792,
        '19792',
        dto,
        user,
      );
      expect(response).toMatchObject({
        description: 'Pool funding alignment updated',
        status: HttpStatus.OK,
      });
    });

    it('POST .../contribution → forwards indicatorCode + leverCode + body', async () => {
      const dto = {
        indicator_type: 'NOOP',
        narrative: 'x',
      } as unknown as ContributionDto;
      bilateral.upsertContribution.mockResolvedValueOnce({});

      const response = await controller.createContribution(
        req,
        'IND-001',
        'SP01',
        dto,
      );

      expect(bilateral.upsertContribution).toHaveBeenCalledWith(
        19792,
        '19792',
        'IND-001',
        dto,
        user,
        'SP01',
      );
      expect(response).toMatchObject({
        description: 'Pool funding indicator contribution saved',
        status: HttpStatus.OK,
      });
    });

    it('PATCH .../contribution → also delegates to upsertContribution', async () => {
      const dto = { indicator_type: 'NOOP' } as unknown as ContributionDto;
      bilateral.upsertContribution.mockResolvedValueOnce({});

      const response = await controller.updateContribution(
        req,
        'IND-001',
        'SP01',
        dto,
      );

      expect(bilateral.upsertContribution).toHaveBeenCalledTimes(1);
      expect(response).toMatchObject({
        description: 'Pool funding indicator contribution updated',
      });
    });

    it('DELETE .../contribution → delegates to deleteContribution and returns null envelope', async () => {
      bilateral.deleteContribution.mockResolvedValueOnce(undefined);

      const response = await controller.deleteContribution(
        req,
        'IND-001',
        'SP01',
      );

      expect(bilateral.deleteContribution).toHaveBeenCalledWith(
        19792,
        '19792',
        'IND-001',
        user,
        'SP01',
      );
      expect(response).toMatchObject({
        description: 'Pool funding indicator contribution deleted',
        status: HttpStatus.OK,
        data: null,
      });
    });
  });

  describe('role-decorator metadata (RolesGuard enforces server-side)', () => {
    const reflector = new Reflector();
    const mutationRoles = [
      SecRolesEnum.CONTRIBUTOR,
      SecRolesEnum.CENTER_ADMIN,
      SecRolesEnum.SYSTEM_ADMIN,
    ];

    it.each([
      ['updateAlignment', 'updateAlignment'],
      ['createContribution', 'createContribution'],
      ['updateContribution', 'updateContribution'],
      ['deleteContribution', 'deleteContribution'],
    ])(
      '%s carries @Roles(CONTRIBUTOR, CENTER_ADMIN, SYSTEM_ADMIN)',
      (_label, handler) => {
        const fn = (
          controller as unknown as Record<
            string,
            (...args: unknown[]) => unknown
          >
        )[handler];
        const roles = reflector.get<SecRolesEnum[]>(ROLES_KEY, fn);
        expect(roles).toEqual(mutationRoles);
      },
    );

    // @sdd-spec docs/specs/bilateral-module/toc-mapping-v2 — T-08 / R-BIL-092 AC.4
    //
    // Enforcement, not just metadata: a REAL RolesGuard + REAL Reflector
    // evaluated against the PATCH handler's @Roles metadata. canActivate
    // false ⇒ Nest throws ForbiddenException ⇒ 403 via the envelope.
    describe('PATCH / role enforcement — denied vs allowed (R-BIL-092 AC.4)', () => {
      const guard = new RolesGuard(new Reflector());
      const contextFor = (requestUser: unknown) =>
        ({
          switchToHttp: () => ({ getRequest: () => ({ user: requestUser }) }),
          getHandler: () => BilateralController.prototype.updateAlignment,
          getClass: () => BilateralController,
        }) as never;

      it.each([
        ['TESTER (guest-grade role)', [SecRolesEnum.TESTER]],
        ['GLOBAL (deprecated viewer role)', [SecRolesEnum.GLOBAL]],
        ['no roles at all', []],
      ])('denies %s → 403', (_label, roles) => {
        expect(guard.canActivate(contextFor({ roles }))).toBe(false);
      });

      it('denies an unauthenticated request (no user on the request)', () => {
        expect(guard.canActivate(contextFor(undefined))).toBe(false);
      });

      it.each([
        ['CONTRIBUTOR', [SecRolesEnum.CONTRIBUTOR]],
        ['CENTER_ADMIN', [SecRolesEnum.CENTER_ADMIN]],
        ['SYSTEM_ADMIN (platform bypass)', [SecRolesEnum.SYSTEM_ADMIN]],
      ])('allows %s', (_label, roles) => {
        expect(guard.canActivate(contextFor({ roles }))).toBe(true);
      });
    });

    it('read endpoints (GET /, GET /science-programs, GET /hlos-indicators, GET /indicators) do NOT carry @Roles — RolesGuard short-circuits when no metadata', () => {
      for (const handler of [
        'getAlignment',
        'getScienceProgramsForResult',
        'getHlosIndicatorsForResult',
        'listIndicators',
      ]) {
        const fn = (
          controller as unknown as Record<
            string,
            (...args: unknown[]) => unknown
          >
        )[handler];
        const roles = reflector.get<SecRolesEnum[]>(ROLES_KEY, fn);
        expect(roles).toBeUndefined();
      }
    });
  });

  // @sdd-spec docs/specs/bilateral-module/toc-mapping-v2 — T-04 / R-BIL-090 (Swagger: design §5)
  //
  // /swagger cannot be clicked from a unit test — instead we assert the
  // Reflect metadata that SwaggerModule reads when it builds the document:
  // the handler must declare an @ApiResponse(200) typed with the annotated
  // response class, and that class must carry @ApiProperty metadata for
  // every frozen top-level field, or the §5 shape would render empty.
  describe('Swagger metadata — GET /hlos-indicators (T-04)', () => {
    const apiResponses = Reflect.getMetadata(
      DECORATORS.API_RESPONSE,
      BilateralController.prototype.getHlosIndicatorsForResult,
    ) as Record<string, { type?: unknown; description?: string }>;

    it('declares @ApiResponse 200 typed with BilateralHlosIndicatorsResponse, plus the 404/503 error responses (design §5)', () => {
      expect(apiResponses).toBeDefined();
      expect(apiResponses[HttpStatus.OK].type).toBe(
        BilateralHlosIndicatorsResponse,
      );
      expect(apiResponses[HttpStatus.NOT_FOUND]).toBeDefined();
      expect(apiResponses[HttpStatus.SERVICE_UNAVAILABLE]).toBeDefined();
    });

    it('BilateralHlosIndicatorsResponse carries @ApiProperty metadata for every frozen top-level field — and none of the legacy keys', () => {
      const properties = (Reflect.getMetadata(
        DECORATORS.API_MODEL_PROPERTIES_ARRAY,
        BilateralHlosIndicatorsResponse.prototype,
      ) ?? []) as string[];

      // DECORATORS.API_MODEL_PROPERTIES_ARRAY entries are ':<field>'.
      const fields = properties.map((p) => p.replace(/^:/, ''));
      expect(fields.sort()).toEqual(
        [
          'result_code',
          'mapping_status',
          'clarisa_project',
          'result_type',
          'allowed_levels',
          'version_locked',
          'catalogs',
        ].sort(),
      );
      // R-BIL-090 AC.2 at the docs level: no legacy keys in the schema.
      expect(fields).not.toContain('pairs');
      expect(fields).not.toContain('aow_status');
      expect(fields).not.toContain('no_aow_mappings');
    });

    it('the nested catalog classes are annotated down to the indicator leaf (so /swagger renders the full §5 tree)', () => {
      for (const [cls, expected] of [
        [BilateralSpCatalog, ['sp_code', 'levels']],
        [BilateralTocLevelCatalog, ['level', 'toc_results']],
        [
          BilateralTocCatalogResult,
          ['toc_result_id', 'title', 'description', 'aow_code', 'indicators'],
        ],
        [
          BilateralTocCatalogIndicator,
          [
            'indicator_id',
            'indicator_description',
            'unit_of_measurement',
            'type_value',
            'target_value',
            'target_year',
          ],
        ],
      ] as const) {
        const properties = (Reflect.getMetadata(
          DECORATORS.API_MODEL_PROPERTIES_ARRAY,
          (cls as { prototype: object }).prototype,
        ) ?? []) as string[];
        expect(properties.map((p) => p.replace(/^:/, '')).sort()).toEqual(
          [...expected].sort(),
        );
      }
    });
  });

  // @sdd-spec docs/specs/bilateral/toc-optional-mapping — T-05 / R-BIL-114 (Swagger: design §6.3, D-C1-10)
  //
  // Same reasoning as the T-04 block above, applied to GET / and PATCH /:
  // the handler must declare an @ApiResponse(200) typed with AlignmentResponse,
  // and TocAlignmentReadbackResponse's indicator-derived fields must carry
  // `nullable: true` @ApiProperty metadata — the partial-row null contract
  // (R-BIL-114 AC.1/AC.4) is only "documented in Swagger" if this metadata
  // is actually registered. A TSDoc comment on a plain interface (the
  // pre-T-05 shape) would leave this describe block red.
  describe('Swagger metadata — GET / and PATCH / (T-05)', () => {
    it('GET / declares @ApiResponse 200 typed with AlignmentResponse', () => {
      const apiResponses = Reflect.getMetadata(
        DECORATORS.API_RESPONSE,
        BilateralController.prototype.getAlignment,
      ) as Record<string, { type?: unknown; description?: string }>;

      expect(apiResponses).toBeDefined();
      expect(apiResponses[HttpStatus.OK].type).toBe(AlignmentResponse);
    });

    it("PATCH / declares @ApiResponse 200 typed with AlignmentResponse, plus a 400 whose description names contribution_without_indicator (leader-assigned fix — the endpoint's documented 400 vocabulary was missing this code)", () => {
      const apiResponses = Reflect.getMetadata(
        DECORATORS.API_RESPONSE,
        BilateralController.prototype.updateAlignment,
      ) as Record<string, { type?: unknown; description?: string }>;

      expect(apiResponses).toBeDefined();
      // T-06 (prms-auto-sync): PATCH documents UpdateAlignmentResponse, an
      // AlignmentResponse subclass that adds optional prms_sync_triggered.
      expect(
        (apiResponses[HttpStatus.OK].type as { prototype: object })
          .prototype instanceof AlignmentResponse,
      ).toBe(true);
      expect(apiResponses[HttpStatus.BAD_REQUEST].description).toContain(
        'contribution_without_indicator',
      );
      // Regression: the rest of the documented 400 vocabulary must still be present.
      for (const code of [
        'duplicate_sp_code',
        'sp_not_selected',
        'missing_required_fields',
        'level_not_allowed',
        'unknown_toc_result_id',
        'unknown_indicator_id',
      ]) {
        expect(apiResponses[HttpStatus.BAD_REQUEST].description).toContain(
          code,
        );
      }
    });

    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-03 / R-BIL-121, R-BIL-122, R-BIL-124
    //
    // The 400 vocabulary gains three codes with this spec: primary_sp_code
    // absent/blank (R-BIL-121), primary_sp_code valid-but-unselected
    // (R-BIL-122), and a toc_alignments entry naming a non-Primary SP
    // (R-BIL-124). Asserted the same way as the pre-existing codes above —
    // against the REGISTERED @ApiResponse description, not source presence.
    it('PATCH / 400 description documents the three new primary-SP codes: primary_sp_required, primary_sp_not_selected, toc_alignment_not_primary_sp', () => {
      const apiResponses = Reflect.getMetadata(
        DECORATORS.API_RESPONSE,
        BilateralController.prototype.updateAlignment,
      ) as Record<string, { type?: unknown; description?: string }>;

      expect(apiResponses).toBeDefined();
      for (const code of [
        'primary_sp_required',
        'primary_sp_not_selected',
        'toc_alignment_not_primary_sp',
      ]) {
        expect(apiResponses[HttpStatus.BAD_REQUEST].description).toContain(
          code,
        );
      }
    });

    it('AlignmentResponse carries @ApiProperty metadata for every top-level field', () => {
      const properties = (Reflect.getMetadata(
        DECORATORS.API_MODEL_PROPERTIES_ARRAY,
        AlignmentResponse.prototype,
      ) ?? []) as string[];

      const fields = properties.map((p) => p.replace(/^:/, ''));
      expect(fields.sort()).toEqual(
        [
          'result_code',
          'eligible',
          'has_pool_funding_alignment_eligible',
          'has_contribution',
          'selected_levers',
          'selected_science_programs',
          'is_synced_to_prms',
          'prms_result_code',
          'is_read_only',
          'display_only',
          'version_locked',
          'has_pool_funding_data',
          'reporting_year',
          'toc_alignments',
        ].sort(),
      );
    });

    it('TocAlignmentReadbackResponse carries @ApiProperty metadata for every field', () => {
      const properties = (Reflect.getMetadata(
        DECORATORS.API_MODEL_PROPERTIES_ARRAY,
        TocAlignmentReadbackResponse.prototype,
      ) ?? []) as string[];

      const fields = properties.map((p) => p.replace(/^:/, ''));
      expect(fields.sort()).toEqual(
        [
          'sp_code',
          'aligns_with_toc',
          'level',
          'toc_result_id',
          'indicator_id',
          'quantitative_contribution',
          'toc_result_title',
          'indicator_description',
          'unit_of_measurement',
          'target_value',
          'target_year',
        ].sort(),
      );
    });

    // This is the assertion the evidence disqualifier calls for: it reads
    // the REGISTERED nullable flag off the property metadata storage that
    // SwaggerModule consults when it builds /swagger — not a comment, not a
    // TSDoc block. Remove `nullable: true` from any of these @ApiProperty
    // calls and this test goes red.
    it.each([
      'indicator_id',
      'indicator_description',
      'unit_of_measurement',
      'target_value',
      'target_year',
      'quantitative_contribution',
    ])(
      'TocAlignmentReadbackResponse.%s is registered nullable: true (R-BIL-114 AC.1/AC.4 — null when the row has no resolved indicator)',
      (field) => {
        const propertyMetadata = Reflect.getMetadata(
          DECORATORS.API_MODEL_PROPERTIES,
          TocAlignmentReadbackResponse.prototype,
          field,
        ) as { nullable?: boolean } | undefined;

        expect(propertyMetadata).toBeDefined();
        expect(propertyMetadata?.nullable).toBe(true);
      },
    );

    // toc_result_title and level/toc_result_id are also nullable (null on a
    // "No" row), but ONLY toc_result_title stays populated once
    // aligns_with_toc is true regardless of whether an indicator was
    // chosen — pin that distinction in the description text so the doc
    // doesn't silently drift from R-BIL-114's "toc_result_title is always
    // populated" invariant.
    it('TocAlignmentReadbackResponse.toc_result_title documents that it stays populated once a ToC result is chosen, independent of the indicator', () => {
      const propertyMetadata = Reflect.getMetadata(
        DECORATORS.API_MODEL_PROPERTIES,
        TocAlignmentReadbackResponse.prototype,
        'toc_result_title',
      ) as { nullable?: boolean; description?: string } | undefined;

      expect(propertyMetadata).toBeDefined();
      expect(propertyMetadata?.nullable).toBe(true);
      expect(propertyMetadata?.description).toMatch(
        /independent of whether an indicator/,
      );
    });
  });

  // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-03 / R-BIL-120, R-BIL-121, D-C2-12
  //
  // primary_sp_code is optional at the class-validator layer BY DESIGN
  // (D-C2-12) — the conditional "required when has_contribution === true"
  // rule lives in structural validation (T-06), not here. This block proves
  // only the class-validator-level contract: type + length, and that the
  // whitelist posture (forbidNonWhitelisted: true, wired on the PATCH
  // handler in bilateral.controller.ts) still rejects an unknown field.
  // ⚠ The pipe below MIRRORS the controller's options (bilateral.controller.ts
  // :233-239) but is an INDEPENDENT re-implementation of them. The values match
  // today — verified at review — so this block does exercise the real posture.
  // It does NOT, however, guard against drift: deleting `forbidNonWhitelisted`
  // from the controller would leave every test here green while the running app
  // silently accepts unknown fields, losing R-5′'s loud failure. Closing that
  // gap means reading the registered pipe off the handler
  // (`Reflect.getMetadata(PIPES_METADATA, BilateralController.prototype
  // .updateAlignment)`, the same idiom the neighbouring @ApiResponse tests use)
  // or exporting one shared options const referenced from both sites.
  describe('PATCH / body validation — primary_sp_code (T-03, R-BIL-121)', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const metadata: ArgumentMetadata = {
      type: 'body',
      metatype: UpdatePoolFundingAlignmentDto,
      data: undefined,
    };

    it('accepts a payload with primary_sp_code absent', async () => {
      await expect(
        pipe.transform(
          { has_contribution: true, sp_codes: ['SP06'] },
          metadata,
        ),
      ).resolves.toMatchObject({ has_contribution: true });
    });

    it('accepts a payload with primary_sp_code as a string', async () => {
      await expect(
        pipe.transform(
          {
            has_contribution: true,
            sp_codes: ['SP06'],
            primary_sp_code: 'SP06',
          },
          metadata,
        ),
      ).resolves.toMatchObject({ primary_sp_code: 'SP06' });
    });

    it('rejects primary_sp_code when it is not a string', async () => {
      await expect(
        pipe.transform(
          {
            has_contribution: true,
            sp_codes: ['SP06'],
            primary_sp_code: 123,
          },
          metadata,
        ),
      ).rejects.toThrow();
    });

    it('rejects primary_sp_code longer than 50 characters', async () => {
      await expect(
        pipe.transform(
          {
            has_contribution: true,
            sp_codes: ['SP06'],
            primary_sp_code: 'S'.repeat(51),
          },
          metadata,
        ),
      ).rejects.toThrow();
    });

    // Falsifying this on the wrong implementation: dropping
    // forbidNonWhitelisted (or the DTO decoration that whitelist strips
    // against) from the pipe config makes this request succeed instead of
    // throwing — the loud-failure posture R-5′ depends on.
    it('rejects an unknown field (e.g. primary_sp) — forbidNonWhitelisted must still reject it', async () => {
      await expect(
        pipe.transform(
          {
            has_contribution: true,
            sp_codes: ['SP06'],
            primary_sp: 'SP06',
          },
          metadata,
        ),
      ).rejects.toThrow();
    });
  });
  // @akili-spec changes/prms-auto-sync — T-06 / R-PAS-003, R-PAS-004 (design §5.3, DD-7, P-19)
  describe('PATCH / → PRMS auto-sync save hook', () => {
    const dto: UpdatePoolFundingAlignmentDto = {
      has_contribution: true,
      sp_codes: ['SP01'],
      primary_sp_code: 'SP01',
    };
    const setRow = (row: { report_year_id: number; is_snapshot: boolean }) => {
      (resultsUtil as unknown as { result: unknown }).result = {
        result_official_code: 19792,
        ...row,
      };
    };

    it('version row (?reportYear) → savedRowIsVersion: true, from the ResultsUtil row', async () => {
      setRow({ report_year_id: 2025, is_snapshot: true });
      bilateral.updateAlignment.mockResolvedValueOnce({ result_code: '19792' });

      await controller.updateAlignment(req, dto);

      expect(trigger.triggerAfterCommit).toHaveBeenCalledTimes(1);
      expect(trigger.triggerAfterCommit).toHaveBeenCalledWith({
        resultOfficialCode: 19792,
        year: 2025,
        savedRowIsVersion: true,
        actingUserId: 42,
      });
    });

    it('live row → savedRowIsVersion: false', async () => {
      setRow({ report_year_id: 2026, is_snapshot: false });
      bilateral.updateAlignment.mockResolvedValueOnce({});

      await controller.updateAlignment(req, dto);

      expect(trigger.triggerAfterCommit).toHaveBeenCalledWith({
        resultOfficialCode: 19792,
        year: 2026,
        savedRowIsVersion: false,
        actingUserId: 42,
      });
    });

    it('trigger runs after the service resolved, and the field is on PATCH data', async () => {
      const order: string[] = [];
      bilateral.updateAlignment.mockImplementationOnce(() => {
        order.push('service');
        return Promise.resolve({ result_code: '19792', eligible: true });
      });
      trigger.triggerAfterCommit.mockImplementationOnce(() => {
        order.push('trigger');
        return Promise.resolve(true);
      });

      const response = await controller.updateAlignment(req, dto);

      expect(order).toEqual(['service', 'trigger']);
      expect(response.data).toEqual({
        result_code: '19792',
        eligible: true,
        prms_sync_triggered: true,
      });
    });

    it('trigger resolving false → field false, rest of the response identical', async () => {
      trigger.triggerAfterCommit.mockResolvedValueOnce(false);
      bilateral.updateAlignment.mockResolvedValueOnce({
        result_code: '19792',
        eligible: true,
      });

      const response = await controller.updateAlignment(req, dto);

      expect(response.data).toEqual({
        result_code: '19792',
        eligible: true,
        prms_sync_triggered: false,
      });
    });

    it('rejecting trigger does not turn a committed save into an error (R-PAS-004)', async () => {
      trigger.triggerAfterCommit.mockRejectedValueOnce(new Error('boom'));
      bilateral.updateAlignment.mockResolvedValueOnce({ result_code: '19792' });

      const response = await controller.updateAlignment(req, dto);

      expect(response.status).toBe(HttpStatus.OK);
      expect(response.data).toEqual({
        result_code: '19792',
        prms_sync_triggered: false,
      });
    });

    it('service rejection → no trigger call, error propagates', async () => {
      bilateral.updateAlignment.mockRejectedValueOnce(new Error('409'));

      await expect(controller.updateAlignment(req, dto)).rejects.toThrow('409');

      expect(trigger.triggerAfterCommit).not.toHaveBeenCalled();
    });

    it('GET / response is unchanged: no prms_sync_triggered, trigger untouched', async () => {
      const body = { result_code: '19792', eligible: true };
      bilateral.getAlignment.mockResolvedValueOnce(body);

      const response = await controller.getAlignment(req);

      expect(response.data).toEqual(body);
      expect(response.data).not.toHaveProperty('prms_sync_triggered');
      expect(trigger.triggerAfterCommit).not.toHaveBeenCalled();
    });

    it('Swagger: PATCH 200 documents optional prms_sync_triggered', () => {
      const responses = Reflect.getMetadata(
        DECORATORS.API_RESPONSE,
        BilateralController.prototype.updateAlignment,
      );
      const ok = responses[HttpStatus.OK];
      const props = Reflect.getMetadata(
        DECORATORS.API_MODEL_PROPERTIES_ARRAY,
        ok.type.prototype,
      );
      expect(props).toContain(':prms_sync_triggered');
    });
  });
});
