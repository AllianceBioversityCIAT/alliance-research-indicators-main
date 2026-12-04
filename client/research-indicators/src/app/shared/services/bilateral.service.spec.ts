import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BilateralService } from './bilateral.service';
import { ApiService } from './api.service';
import { RolesService } from './cache/roles.service';
import { CurrentResultService } from './cache/current-result.service';
import { CacheService } from './cache/cache.service';
import { FindContracts, FindContractsResponse } from '@shared/interfaces/find-contracts.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { PoolFundingTagPatchResponse } from '@interfaces/bilateral/agresso-contract.interface';
import {
  AlignmentResponse,
  BilateralTocCatalogResponse,
  PoolFundingSciencePrograms,
  SpAlignmentDraft
} from '@interfaces/bilateral/pool-funding-alignment.interface';
import { SAVED_TOC_ALIGNMENTS_FIXTURE, TOC_CATALOG_CAPSHARING_FIXTURE, TOC_CATALOG_TWO_SP_FIXTURE } from '../../testing/toc-catalog.fixture';
import { PLATFORM_CODES } from '@shared/constants/platform-codes';
import { POOL_FUNDING_PLATFORMS } from '@shared/utils/platform-code.util';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ToPromiseService } from './to-promise.service';
import { ControlListCacheService } from './control-list-cache.service';
import { SignalEndpointService } from './signal-endpoint.service';
import { environment } from '../../../environments/environment';

describe('BilateralService', () => {
  let service: BilateralService;
  let mockApi: {
    GET_FindContracts: jest.Mock;
    PATCH_PoolFundingTag: jest.Mock;
    GET_PoolFundingAlignment: jest.Mock;
    PATCH_PoolFundingAlignment: jest.Mock;
    GET_PoolFundingSciencePrograms: jest.Mock;
    GET_PoolFundingHlosIndicators: jest.Mock;
    TP: { updateGreenChecks: jest.Mock };
  };
  let canAccessCenterAdminSignal: ReturnType<typeof signal<boolean>>;
  let isCurrentUserOwnerSignal: ReturnType<typeof signal<boolean>>;
  let isExternalResultSignal: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    mockApi = {
      GET_FindContracts: jest.fn(),
      PATCH_PoolFundingTag: jest.fn(),
      GET_PoolFundingAlignment: jest.fn(),
      PATCH_PoolFundingAlignment: jest.fn(),
      GET_PoolFundingSciencePrograms: jest.fn(),
      GET_PoolFundingHlosIndicators: jest.fn(),
      TP: { updateGreenChecks: jest.fn().mockResolvedValue(undefined) }
    };
    canAccessCenterAdminSignal = signal<boolean>(false);
    isCurrentUserOwnerSignal = signal<boolean>(false);
    isExternalResultSignal = signal<boolean>(false);
    TestBed.configureTestingModule({
      providers: [
        BilateralService,
        { provide: ApiService, useValue: mockApi },
        { provide: RolesService, useValue: { canAccessCenterAdmin: canAccessCenterAdminSignal } },
        { provide: CurrentResultService, useValue: { isCurrentUserOwner: isCurrentUserOwnerSignal } },
        { provide: CacheService, useValue: { isExternalResult: isExternalResultSignal } }
      ]
    });
    service = TestBed.inject(BilateralService);
  });

  const ok = <T>(data: T, overrides: Partial<MainResponse<T>> = {}): MainResponse<T> =>
    ({
      data,
      status: 200,
      description: 'OK',
      timestamp: '',
      path: '',
      successfulRequest: true,
      errorDetail: { errors: '', detail: '', description: '' },
      ...overrides
    }) as MainResponse<T>;

  const err = <T>(status: number, description: string, data: T): MainResponse<T> =>
    ({
      data,
      status,
      description: 'error',
      timestamp: '',
      path: '',
      successfulRequest: false,
      errorDetail: { errors: '', detail: '', description }
    }) as MainResponse<T>;

  describe('getContract', () => {
    it('happy path — sets currentContract, returns the first row, toggles loadingContract', async () => {
      const row: FindContracts = {
        agreement_id: 'AC-1594',
        is_pool_funding_contributor: true,
        funding_type: 'Bilateral'
      };
      const response = ok<FindContractsResponse>({
        data: [row],
        metadata: { total: 1, page: 1, limit: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false }
      });
      let loadingDuringCall = false;
      mockApi.GET_FindContracts.mockImplementation(() => {
        loadingDuringCall = service.loadingContract();
        return Promise.resolve(response);
      });

      const result = await service.getContract('AC-1594');

      expect(loadingDuringCall).toBe(true);
      expect(service.loadingContract()).toBe(false);
      expect(service.currentContract()).toEqual(row);
      expect(result).toEqual(row);
      expect(mockApi.GET_FindContracts).toHaveBeenCalledWith({ 'contract-code': 'AC-1594', limit: 1 });
    });

    it('empty result — returns null and sets currentContract to null', async () => {
      mockApi.GET_FindContracts.mockResolvedValue(
        ok<FindContractsResponse>({
          data: [],
          metadata: { total: 0, page: 1, limit: 1, totalPages: 0, hasNextPage: false, hasPreviousPage: false }
        })
      );

      const result = await service.getContract('nope');

      expect(result).toBeNull();
      expect(service.currentContract()).toBeNull();
      expect(service.loadingContract()).toBe(false);
    });

    it('unsuccessful request (404) — returns null and clears currentContract', async () => {
      mockApi.GET_FindContracts.mockResolvedValue(err<FindContractsResponse>(404, 'not found', undefined as unknown as FindContractsResponse));

      const result = await service.getContract('gone');

      expect(result).toBeNull();
      expect(service.currentContract()).toBeNull();
      expect(service.loadingContract()).toBe(false);
    });
  });

  describe('patchTag', () => {
    const seedContract = () => {
      const row: FindContracts = {
        agreement_id: 'AC-1594',
        is_pool_funding_contributor: false,
        funding_type: 'Bilateral'
      };
      service.currentContract.set(row);
      return row;
    };

    it('200 — returns ok:true, updates currentContract optimistically, toggles savingTag', async () => {
      seedContract();
      const data: PoolFundingTagPatchResponse = {
        agreement_id: 'AC-1594',
        is_pool_funding_contributor: true,
        updated_at: '2026-05-20T00:00:00.000Z'
      };
      let savingDuringCall = false;
      mockApi.PATCH_PoolFundingTag.mockImplementation(() => {
        savingDuringCall = service.savingTag();
        return Promise.resolve(ok<PoolFundingTagPatchResponse>(data));
      });

      const result = await service.patchTag('AC-1594', true);

      expect(savingDuringCall).toBe(true);
      expect(service.savingTag()).toBe(false);
      expect(result).toEqual({ ok: true, data });
      expect(service.currentContract()?.is_pool_funding_contributor).toBe(true);
      expect(mockApi.PATCH_PoolFundingTag).toHaveBeenCalledWith('AC-1594', { is_pool_funding_contributor: true });
    });

    it('400 with "bilateral" in errorDetail.description — returns ok:false, leaves currentContract unchanged', async () => {
      seedContract();
      mockApi.PATCH_PoolFundingTag.mockResolvedValue(
        err<PoolFundingTagPatchResponse>(
          400,
          'This contract is not bilateral. Only bilateral contracts can carry the Pool Funding tag.',
          undefined as unknown as PoolFundingTagPatchResponse
        )
      );

      const result = await service.patchTag('AC-NB', true);

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'This contract is not bilateral. Only bilateral contracts can carry the Pool Funding tag.'
      });
      expect(service.currentContract()?.is_pool_funding_contributor).toBe(false);
      expect(service.savingTag()).toBe(false);
    });

    it('500 — returns ok:false with status 500 and propagated description', async () => {
      mockApi.PATCH_PoolFundingTag.mockResolvedValue(
        err<PoolFundingTagPatchResponse>(500, 'Internal Server Error', undefined as unknown as PoolFundingTagPatchResponse)
      );

      const result = await service.patchTag('AC-1594', true);

      expect(result).toEqual({ ok: false, status: 500, description: 'Internal Server Error' });
      expect(service.savingTag()).toBe(false);
    });

    it('rejection — savingTag resets to false (defensive try/finally)', async () => {
      mockApi.PATCH_PoolFundingTag.mockRejectedValue(new Error('network down'));

      await expect(service.patchTag('AC-1594', true)).rejects.toThrow('network down');

      expect(service.savingTag()).toBe(false);
    });
  });

  describe('isBilateral', () => {
    it('true for AGRESSO bilateral codes (BLR, BILATERAL) with trim/case normalization', () => {
      expect(service.isBilateral({ funding_type: 'BLR' })).toBe(true);
      expect(service.isBilateral({ funding_type: ' blr ' })).toBe(true);
      expect(service.isBilateral({ funding_type: 'BILATERAL' })).toBe(true);
      expect(service.isBilateral({ funding_type: 'Bilateral' })).toBe(true);
    });

    it('false when funding_type is missing, pooled (POL), or other non-bilateral values', () => {
      expect(service.isBilateral(null)).toBe(false);
      expect(service.isBilateral(undefined)).toBe(false);
      expect(service.isBilateral({})).toBe(false);
      expect(service.isBilateral({ funding_type: 'POL' })).toBe(false);
      expect(service.isBilateral({ funding_type: 'Pool Funding' })).toBe(false);
      expect(service.isBilateral({ funding_type: 'mixed bilateral' })).toBe(false);
      expect(service.isBilateral({ funding_type: null })).toBe(false);
    });

    it('false when funding is bilateral but an active pooled-funding contract exists (backend parity)', () => {
      expect(
        service.isBilateral({
          funding_type: 'BLR',
          pooled_funding_contracts: [{ is_active: true }]
        })
      ).toBe(false);
    });

    it('true when pooled-funding rows exist but none are active', () => {
      expect(
        service.isBilateral({
          funding_type: 'BLR',
          pooled_funding_contracts: [{ is_active: false }]
        })
      ).toBe(true);
    });
  });

  describe('getAlignment', () => {
    const baseAlignment: AlignmentResponse = {
      result_code: 'RES-001',
      eligible: true,
      has_pool_funding_alignment_eligible: true,
      has_contribution: true,
      selected_levers: [{ lever_code: 'L1', lever_name: 'Lever 1' }],
      is_synced_to_prms: false,
      is_read_only: false
    };

    it('happy path — sets currentAlignment, toggles loadingAlignment true→false', async () => {
      let loadingDuringCall = false;
      mockApi.GET_PoolFundingAlignment.mockImplementation(() => {
        loadingDuringCall = service.loadingAlignment();
        return Promise.resolve(ok<AlignmentResponse>(baseAlignment));
      });

      const result = await service.getAlignment('RES-001');

      expect(loadingDuringCall).toBe(true);
      expect(service.loadingAlignment()).toBe(false);
      expect(service.currentAlignment()).toEqual(baseAlignment);
      expect(result).toEqual(baseAlignment);
      expect(mockApi.GET_PoolFundingAlignment).toHaveBeenCalledWith('RES-001');
    });

    it('404 — returns null and sets currentAlignment to null', async () => {
      mockApi.GET_PoolFundingAlignment.mockResolvedValue(
        err<AlignmentResponse>(404, 'not found', undefined as unknown as AlignmentResponse)
      );

      const result = await service.getAlignment('NONE');

      expect(result).toBeNull();
      expect(service.currentAlignment()).toBeNull();
      expect(service.loadingAlignment()).toBe(false);
    });

    it('rejection — loadingAlignment resets to false (defensive try/finally)', async () => {
      mockApi.GET_PoolFundingAlignment.mockRejectedValue(new Error('network down'));

      await expect(service.getAlignment('RES-001')).rejects.toThrow('network down');

      expect(service.loadingAlignment()).toBe(false);
    });

    // R-PPI-006 — TIP is capable. The numeric URL is proved by the
    // HttpTestingController describe below (a call-count here cannot see the path).
    it('a TIP-prefixed result issues one alignment request', async () => {
      mockApi.GET_PoolFundingAlignment.mockResolvedValue(ok<AlignmentResponse>(baseAlignment));

      const result = await service.getAlignment('TIP-31288');

      expect(mockApi.GET_PoolFundingAlignment).toHaveBeenCalledTimes(1);
      expect(mockApi.GET_PoolFundingAlignment).toHaveBeenCalledWith('TIP-31288');
      expect(result).toEqual(baseAlignment);
    });

    // R-PFG-001 AC.3 / R-PFG-002 AC.2 — enumerated over PLATFORM_CODES minus the
    // capable set, never a literal list (D-2). AICCRA and PRMS stay at zero requests.
    it.each(Object.values(PLATFORM_CODES).filter(code => !POOL_FUNDING_PLATFORMS.includes(code)))(
      '%s is not capable — zero alignment requests',
      async platformCode => {
        const result = await service.getAlignment(`${platformCode}-31288`);

        expect(mockApi.GET_PoolFundingAlignment).not.toHaveBeenCalled();
        expect(result).toBeNull();
      }
    );

    // D-1 — the over-suppression guard. A bare-numeric (STAR) result must still
    // issue exactly one call, unchanged URL/argument. Green both before and after.
    it('a bare-numeric result still issues exactly one call, unchanged', async () => {
      mockApi.GET_PoolFundingAlignment.mockResolvedValue(ok<AlignmentResponse>(baseAlignment));

      await service.getAlignment('31288');

      expect(mockApi.GET_PoolFundingAlignment).toHaveBeenCalledTimes(1);
      expect(mockApi.GET_PoolFundingAlignment).toHaveBeenCalledWith('31288');
    });

    // AC.0 — the D-6 stale-state-leak guard. An incapable code (AICCRA; TIP is
    // capable under R-PPI-006) clears state without a second request.
    it('AC.0 — after an eligible fetch populates state, an ineligible code clears it', async () => {
      mockApi.GET_PoolFundingAlignment.mockResolvedValueOnce(ok<AlignmentResponse>(baseAlignment));
      await service.getAlignment('STAR-31288');
      expect(service.currentAlignment()).toEqual(baseAlignment);

      const result = await service.getAlignment('AICCRA-99999');

      expect(mockApi.GET_PoolFundingAlignment).toHaveBeenCalledTimes(1);
      expect(service.currentAlignment()).toBeNull();
      expect(result).toBeNull();
    });

    // §5 — loadingAlignment must never be left true on the ineligible path (there is
    // nothing to await, and a flag raised before an early return sticks true).
    it('loadingAlignment stays false on the ineligible path', async () => {
      await service.getAlignment('PRMS-31288');

      expect(service.loadingAlignment()).toBe(false);
    });

    it('a stale getAlignment response does not overwrite the alignment of the result now on screen', async () => {
      const alignmentA: AlignmentResponse = {
        ...baseAlignment,
        result_code: '111',
        has_contribution: true,
        selected_science_programs: [{ code: 'SP13', name: 'Genebank', role: 'PRIMARY' }]
      };
      const alignmentB: AlignmentResponse = {
        ...baseAlignment,
        result_code: '222',
        has_contribution: null,
        selected_science_programs: []
      };
      let resolveA: (value: MainResponse<AlignmentResponse>) => void = () => undefined;
      let resolveB: (value: MainResponse<AlignmentResponse>) => void = () => undefined;
      mockApi.GET_PoolFundingAlignment.mockImplementation((code: string) => {
        return new Promise<MainResponse<AlignmentResponse>>(resolve => {
          if (code === '111') resolveA = resolve;
          else resolveB = resolve;
        });
      });

      const pendingA = service.getAlignment('111');
      const pendingB = service.getAlignment('222');

      resolveB(ok(alignmentB));
      await pendingB;
      expect(service.currentAlignment()).toEqual(alignmentB);

      resolveA(ok(alignmentA));
      await pendingA;

      expect(service.currentAlignment()).toEqual(alignmentB);
      expect(await pendingA).toBeUndefined();
    });

    // STAR-698 — the page already holds SP13, then another result's GET returns
    // an empty alignment. The singleton must drop 698 before that GET resolves.
    it('replaces a held SP13 alignment when another result returns an empty one', async () => {
      const held: AlignmentResponse = {
        ...baseAlignment,
        result_code: '698',
        has_contribution: true,
        selected_science_programs: [{ code: 'SP13', name: 'Genebank', role: 'PRIMARY' }]
      };
      const emptyB: AlignmentResponse = {
        ...baseAlignment,
        result_code: '222',
        has_contribution: null,
        selected_science_programs: []
      };
      mockApi.GET_PoolFundingAlignment.mockResolvedValueOnce(ok(held));
      await service.getAlignment('STAR-698');
      expect(service.currentAlignment()).toEqual(held);

      let resolveB: (value: MainResponse<AlignmentResponse>) => void = () => undefined;
      mockApi.GET_PoolFundingAlignment.mockImplementation(
        () => new Promise<MainResponse<AlignmentResponse>>(resolve => {
          resolveB = resolve;
        })
      );
      const pendingB = service.getAlignment('222');

      expect(service.currentAlignment()).toBeNull();

      resolveB(ok(emptyB));
      await pendingB;
      expect(service.currentAlignment()).toEqual(emptyB);
    });

    // STAR-698 version switch — live and the 2026 snapshot share a result code.
    // The snapshot still carries SP13; a late snapshot response must not restore it
    // once the live (empty) response is the latest request.
    it('keeps the latest response when two reads of the same result resolve out of order', async () => {
      const snapshot: AlignmentResponse = {
        ...baseAlignment,
        result_code: '698',
        has_contribution: true,
        selected_science_programs: [{ code: 'SP13', name: 'Genebank', role: 'PRIMARY' }]
      };
      const live: AlignmentResponse = {
        ...baseAlignment,
        result_code: '698',
        has_contribution: null,
        selected_science_programs: []
      };
      const resolvers: Array<(value: MainResponse<AlignmentResponse>) => void> = [];
      mockApi.GET_PoolFundingAlignment.mockImplementation(
        () => new Promise<MainResponse<AlignmentResponse>>(resolve => {
          resolvers.push(resolve);
        })
      );

      const pendingSnapshot = service.getAlignment('698');
      const pendingLive = service.getAlignment('698');

      resolvers[1](ok(live));
      await pendingLive;
      expect(service.currentAlignment()).toEqual(live);

      resolvers[0](ok(snapshot));
      await pendingSnapshot;
      expect(service.currentAlignment()).toEqual(live);
    });
  });

  describe('getSciencePrograms (REQ-BIL-ASR-01)', () => {
    const mapped: PoolFundingSciencePrograms = {
      result_code: '19792',
      mapping_status: 'mapped',
      clarisa_project: { id: 1, short_name: 'T-PJ-003262-...' },
      science_programs: [
        { code: 'SP09', name: 'Scaling for Impact', category: 'Scaling programs', color: '#ec4899', icon_key: 'SP09', allocation: 25 },
        { code: 'SP10', name: 'Gender Equality and Inclusion', category: 'Accelerators', color: '#8b5cf6', icon_key: 'SP10', allocation: 75 }
      ]
    };

    it('mapped + SPs — sets sciencePrograms + mappingStatus, toggles loading, calls per-result endpoint with the numeric code', async () => {
      let loadingDuringCall = false;
      mockApi.GET_PoolFundingSciencePrograms.mockImplementation(() => {
        loadingDuringCall = service.loadingSciencePrograms();
        return Promise.resolve(ok<PoolFundingSciencePrograms>(mapped));
      });

      const result = await service.getSciencePrograms('STAR-19792');

      expect(loadingDuringCall).toBe(true);
      expect(service.loadingSciencePrograms()).toBe(false);
      expect(mockApi.GET_PoolFundingSciencePrograms).toHaveBeenCalledWith('STAR-19792');
      expect(service.mappingStatus()).toBe('mapped');
      expect(service.sciencePrograms()).toEqual(mapped.science_programs);
      expect(result).toEqual(mapped.science_programs);
    });

    it('unmapped — empty list + mappingStatus "unmapped" (no fallback to the 13-SP catalog, pitfall 1)', async () => {
      mockApi.GET_PoolFundingSciencePrograms.mockResolvedValue(
        ok<PoolFundingSciencePrograms>({
          result_code: '19792',
          mapping_status: 'unmapped',
          clarisa_project: null,
          science_programs: []
        })
      );

      const result = await service.getSciencePrograms('19792');

      expect(service.mappingStatus()).toBe('unmapped');
      expect(service.sciencePrograms()).toEqual([]);
      expect(result).toEqual([]);
    });

    it('mapped + empty list — keeps mappingStatus "mapped" with an empty list (distinct from unmapped)', async () => {
      mockApi.GET_PoolFundingSciencePrograms.mockResolvedValue(
        ok<PoolFundingSciencePrograms>({
          result_code: '19792',
          mapping_status: 'mapped',
          clarisa_project: { id: 1, short_name: 'T-PJ-003262-...' },
          science_programs: []
        })
      );

      await service.getSciencePrograms('19792');

      expect(service.mappingStatus()).toBe('mapped');
      expect(service.sciencePrograms()).toEqual([]);
    });

    it('unsuccessful request — clears list + status to null, no catalog fallback', async () => {
      mockApi.GET_PoolFundingSciencePrograms.mockResolvedValue(
        err<PoolFundingSciencePrograms>(404, 'not found', undefined as unknown as PoolFundingSciencePrograms)
      );

      const result = await service.getSciencePrograms('NONE');

      expect(service.sciencePrograms()).toEqual([]);
      expect(service.mappingStatus()).toBeNull();
      expect(result).toEqual([]);
      expect(service.loadingSciencePrograms()).toBe(false);
    });

    it('rejection — loadingSciencePrograms resets to false (defensive try/finally)', async () => {
      mockApi.GET_PoolFundingSciencePrograms.mockRejectedValue(new Error('network down'));

      await expect(service.getSciencePrograms('19792')).rejects.toThrow('network down');

      expect(service.loadingSciencePrograms()).toBe(false);
    });

    it('clears the previous result’s programs when another result starts loading and drops the late list', async () => {
      const programA = { code: 'SP13', name: 'Genebank', icon_key: 'SP13', allocation: 1 };
      const programsA: PoolFundingSciencePrograms = {
        result_code: '111',
        mapping_status: 'mapped',
        clarisa_project: null,
        science_programs: [programA]
      };
      mockApi.GET_PoolFundingSciencePrograms.mockResolvedValueOnce(ok(programsA));
      await service.getSciencePrograms('111');
      expect(service.sciencePrograms()).toEqual([programA]);
      expect(service.mappingStatus()).toBe('mapped');

      let resolveLateA: (value: MainResponse<PoolFundingSciencePrograms>) => void = () => undefined;
      mockApi.GET_PoolFundingSciencePrograms.mockImplementation(
        () =>
          new Promise(resolve => {
            resolveLateA = resolve;
          })
      );
      const lateA = service.getSciencePrograms('111');

      let resolveB: (value: MainResponse<AlignmentResponse>) => void = () => undefined;
      mockApi.GET_PoolFundingAlignment.mockImplementation(
        () =>
          new Promise(resolve => {
            resolveB = resolve;
          })
      );
      const pendingB = service.getAlignment('222');

      expect(service.sciencePrograms()).toEqual([]);
      expect(service.mappingStatus()).toBeNull();

      resolveLateA(ok(programsA));
      await lateA;
      expect(service.sciencePrograms()).toEqual([]);
      expect(service.mappingStatus()).toBeNull();

      resolveB(
        ok<AlignmentResponse>({
          result_code: '222',
          eligible: true,
          has_pool_funding_alignment_eligible: true,
          has_contribution: null,
          selected_levers: [],
          is_synced_to_prms: false,
          is_read_only: false
        })
      );
      await pendingB;
      expect(service.sciencePrograms()).toEqual([]);
      expect(service.mappingStatus()).toBeNull();
    });

    it('makes a fresh programs request when returning to A while A’s first list is still pending', async () => {
      const programA = { code: 'SP13', name: 'Genebank', icon_key: 'SP13', allocation: 1 };
      const programsA: PoolFundingSciencePrograms = {
        result_code: '111',
        mapping_status: 'mapped',
        clarisa_project: null,
        science_programs: [programA]
      };
      const resolvers: Array<(value: MainResponse<PoolFundingSciencePrograms>) => void> = [];
      mockApi.GET_PoolFundingSciencePrograms.mockImplementation(
        () =>
          new Promise(resolve => {
            resolvers.push(resolve);
          })
      );

      const firstA = service.getSciencePrograms('111');
      expect(mockApi.GET_PoolFundingSciencePrograms).toHaveBeenCalledTimes(1);
      expect(service.loadingSciencePrograms()).toBe(true);

      mockApi.GET_PoolFundingAlignment.mockResolvedValue(
        ok<AlignmentResponse>({
          result_code: '222',
          eligible: true,
          has_pool_funding_alignment_eligible: true,
          has_contribution: null,
          selected_levers: [],
          is_synced_to_prms: false,
          is_read_only: false
        })
      );
      await service.getAlignment('222');
      expect(service.sciencePrograms()).toEqual([]);
      expect(service.mappingStatus()).toBeNull();

      const secondA = service.getSciencePrograms('111');
      expect(secondA).not.toBe(firstA);
      expect(mockApi.GET_PoolFundingSciencePrograms).toHaveBeenCalledTimes(2);
      expect(service.loadingSciencePrograms()).toBe(true);

      resolvers[1](ok(programsA));
      await secondA;
      expect(service.sciencePrograms()).toEqual([programA]);
      expect(service.mappingStatus()).toBe('mapped');
      expect(service.loadingSciencePrograms()).toBe(false);

      resolvers[0](
        ok<PoolFundingSciencePrograms>({
          ...programsA,
          science_programs: [{ code: 'SP01', name: 'Other', icon_key: 'SP01', allocation: 1 }]
        })
      );
      await firstA;
      expect(service.sciencePrograms()).toEqual([programA]);
      expect(service.mappingStatus()).toBe('mapped');
    });
  });

  describe('patchAlignment', () => {
    const successAlignment: AlignmentResponse = {
      result_code: 'RES-001',
      eligible: true,
      has_pool_funding_alignment_eligible: true,
      has_contribution: true,
      selected_levers: [{ lever_code: 'L1', lever_name: 'Lever 1' }],
      is_synced_to_prms: false,
      is_read_only: false
    };

    it('200 — returns ok:true and updates currentAlignment', async () => {
      mockApi.GET_PoolFundingAlignment.mockResolvedValue(ok(successAlignment));
      await service.getAlignment('RES-001');

      let savingDuringCall = false;
      mockApi.PATCH_PoolFundingAlignment.mockImplementation(() => {
        savingDuringCall = service.savingAlignment();
        return Promise.resolve(ok<AlignmentResponse>(successAlignment));
      });

      const result = await service.patchAlignment('RES-001', { has_contribution: true, lever_codes: ['L1'] });

      expect(savingDuringCall).toBe(true);
      expect(service.savingAlignment()).toBe(false);
      expect(result).toEqual({ ok: true, data: successAlignment });
      expect(service.currentAlignment()).toEqual(successAlignment);
    });

    it('prms-auto-sync T-07 — passes prms_sync_triggered from the API response through to the caller', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(ok<AlignmentResponse>({ ...successAlignment, prms_sync_triggered: true }));

      const result = await service.patchAlignment('RES-001', { has_contribution: true, lever_codes: ['L1'] });

      expect(result.ok && result.data.prms_sync_triggered).toBe(true);
    });

    it('prms-auto-sync T-07 — markPrmsAutoSyncTriggered sets the signal to the trigger time', () => {
      expect(service.prmsAutoSyncTriggered()).toBeNull();
      const before = Date.now();

      service.markPrmsAutoSyncTriggered();

      expect(service.prmsAutoSyncTriggered()).toBeGreaterThanOrEqual(before);
    });

    it('does not let a slow save for A overwrite B once B is the result on screen', async () => {
      const alignmentA: AlignmentResponse = {
        ...successAlignment,
        result_code: '111',
        selected_science_programs: [{ code: 'SP13', name: 'Genebank', role: 'PRIMARY' }]
      };
      const alignmentB: AlignmentResponse = {
        ...successAlignment,
        result_code: '222',
        has_contribution: null,
        selected_science_programs: []
      };
      mockApi.GET_PoolFundingAlignment.mockResolvedValueOnce(ok(alignmentA));
      await service.getAlignment('111');

      let resolvePatch: (value: MainResponse<AlignmentResponse>) => void = () => undefined;
      mockApi.PATCH_PoolFundingAlignment.mockImplementation(
        () =>
          new Promise(resolve => {
            resolvePatch = resolve;
          })
      );
      const pendingPatch = service.patchAlignment('111', { has_contribution: true });

      let resolveB: (value: MainResponse<AlignmentResponse>) => void = () => undefined;
      mockApi.GET_PoolFundingAlignment.mockImplementation(
        () =>
          new Promise(resolve => {
            resolveB = resolve;
          })
      );
      const pendingB = service.getAlignment('222');
      resolveB(ok(alignmentB));
      await pendingB;
      expect(service.currentAlignment()).toEqual(alignmentB);

      resolvePatch(ok(alignmentA));
      await pendingPatch;
      expect(service.currentAlignment()).toEqual(alignmentB);
    });

    it('keeps a fresh save when an older GET of the same result resolves afterwards', async () => {
      mockApi.GET_PoolFundingAlignment.mockResolvedValueOnce(ok(successAlignment));
      await service.getAlignment('RES-001');

      let resolveGet: (value: MainResponse<AlignmentResponse>) => void = () => undefined;
      mockApi.GET_PoolFundingAlignment.mockImplementation(
        () =>
          new Promise(resolve => {
            resolveGet = resolve;
          })
      );
      const pendingGet = service.getAlignment('RES-001');

      const saved: AlignmentResponse = { ...successAlignment, has_contribution: false };
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(ok(saved));
      await service.patchAlignment('RES-001', { has_contribution: false });
      expect(service.currentAlignment()).toEqual(saved);

      resolveGet(ok({ ...successAlignment, has_contribution: true }));
      await pendingGet;
      expect(service.currentAlignment()).toEqual(saved);
      expect(await pendingGet).toBeUndefined();
    });

    it('clears loadingAlignment when a save supersedes an in-flight GET', async () => {
      mockApi.GET_PoolFundingAlignment.mockResolvedValueOnce(ok(successAlignment));
      await service.getAlignment('RES-001');

      let resolveGet: (value: MainResponse<AlignmentResponse>) => void = () => undefined;
      mockApi.GET_PoolFundingAlignment.mockImplementation(
        () =>
          new Promise(resolve => {
            resolveGet = resolve;
          })
      );
      const pendingGet = service.getAlignment('RES-001');
      expect(service.loadingAlignment()).toBe(true);

      const saved: AlignmentResponse = { ...successAlignment, has_contribution: false };
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(ok(saved));
      const pendingPatch = service.patchAlignment('RES-001', { has_contribution: false });
      expect(service.loadingAlignment()).toBe(false);

      await pendingPatch;
      expect(service.loadingAlignment()).toBe(false);
      expect(service.currentAlignment()).toEqual(saved);

      resolveGet(ok({ ...successAlignment, has_contribution: true }));
      await pendingGet;
      expect(service.loadingAlignment()).toBe(false);
      expect(service.currentAlignment()).toEqual(saved);
    });

    it('400 with structured field-keyed errors — returns ok:false with fieldErrors', async () => {
      const errorsJson = JSON.stringify({ has_contribution: 'must be true or false', lever_codes: 'at least one required' });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue({
        data: undefined,
        status: 400,
        description: 'error',
        timestamp: '',
        path: '',
        successfulRequest: false,
        errorDetail: { errors: errorsJson, detail: '', description: 'Validation failed' }
      } as MainResponse<AlignmentResponse>);

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'Validation failed',
        fieldErrors: { has_contribution: 'must be true or false', lever_codes: 'at least one required' }
      });
      expect(service.savingAlignment()).toBe(false);
    });

    it('400 without parseable field errors — returns ok:false with description, no fieldErrors', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(
        err<AlignmentResponse>(400, 'has_contribution must be set', undefined as unknown as AlignmentResponse)
      );

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'has_contribution must be set'
      });
      expect((result as { fieldErrors?: unknown }).fieldErrors).toBeUndefined();
    });

    it('REQ-BIL-ASR-03 — 400 with unknown_sp_codes as STRINGIFIED-JSON errors → unknownSpCodes populated', async () => {
      const errorsJson = JSON.stringify({ unknown_sp_codes: ['SP04', 'SP07'] });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue({
        data: undefined,
        status: 400,
        description: 'Validation failed',
        timestamp: '',
        path: '',
        successfulRequest: false,
        errorDetail: { errors: errorsJson, detail: '', description: 'Validation failed' }
      } as MainResponse<AlignmentResponse>);

      const result = await service.patchAlignment('RES-001', { has_contribution: true, sp_codes: ['SP04', 'SP07'] });

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'Validation failed',
        unknownSpCodes: ['SP04', 'SP07']
      });
      // unknown_sp_codes is an array → NOT captured by the string-valued fieldErrors path.
      expect((result as { fieldErrors?: unknown }).fieldErrors).toBeUndefined();
    });

    it('REQ-BIL-ASR-03 — 400 with unknown_sp_codes as an OBJECT errors envelope → unknownSpCodes populated (tolerant of object shape)', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue({
        data: undefined,
        status: 400,
        description: 'Validation failed',
        timestamp: '',
        path: '',
        successfulRequest: false,
        // Live envelope may return `errors` as an object rather than stringified JSON.
        errorDetail: { errors: { unknown_sp_codes: ['SP09'] } as unknown as string, detail: '', description: 'Validation failed' }
      } as MainResponse<AlignmentResponse>);

      const result = await service.patchAlignment('RES-001', { has_contribution: true, sp_codes: ['SP09'] });

      expect((result as { unknownSpCodes?: string[] }).unknownSpCodes).toEqual(['SP09']);
    });

    it('REQ-BIL-ASR-03 — 400 with BOTH string-valued field errors and an unknown_sp_codes array → fieldErrors AND unknownSpCodes both surfaced (no regression)', async () => {
      const errorsJson = JSON.stringify({ has_contribution: 'must be true or false', unknown_sp_codes: ['SP04'] });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue({
        data: undefined,
        status: 400,
        description: 'Validation failed',
        timestamp: '',
        path: '',
        successfulRequest: false,
        errorDetail: { errors: errorsJson, detail: '', description: 'Validation failed' }
      } as MainResponse<AlignmentResponse>);

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'Validation failed',
        // string-valued path still works exactly as before…
        fieldErrors: { has_contribution: 'must be true or false' },
        // …and the array is carried separately.
        unknownSpCodes: ['SP04']
      });
    });

    it('REQ-BIL-ASR-03 — 400 whose unknown_sp_codes array has no valid string entries → no unknownSpCodes key', async () => {
      const errorsJson = JSON.stringify({ unknown_sp_codes: ['', 123, null] });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue({
        data: undefined,
        status: 400,
        description: 'Validation failed',
        timestamp: '',
        path: '',
        successfulRequest: false,
        errorDetail: { errors: errorsJson, detail: '', description: 'Validation failed' }
      } as MainResponse<AlignmentResponse>);

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect((result as { unknownSpCodes?: unknown }).unknownSpCodes).toBeUndefined();
    });

    it('409 — returns ok:false with status 409 (component handles refetch)', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(
        err<AlignmentResponse>(409, 'Result was synced to PRMS', undefined as unknown as AlignmentResponse)
      );

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({ ok: false, status: 409, description: 'Result was synced to PRMS' });
      expect(service.savingAlignment()).toBe(false);
    });

    it('500 — returns ok:false with status 500; global interceptor handles toast', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(
        err<AlignmentResponse>(500, 'Internal Server Error', undefined as unknown as AlignmentResponse)
      );

      const result = await service.patchAlignment('RES-001', { has_contribution: false });

      expect(result).toEqual({ ok: false, status: 500, description: 'Internal Server Error' });
      expect(service.savingAlignment()).toBe(false);
    });

    it('rejection — savingAlignment resets to false (defensive try/finally)', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockRejectedValue(new Error('network down'));

      await expect(service.patchAlignment('RES-001', { has_contribution: false })).rejects.toThrow('network down');

      expect(service.savingAlignment()).toBe(false);
    });

    // Regression: the sidebar green check and the PRMS SYNC gate read
    // `cache.greenChecks()`, refreshed only by ToPromiseService's
    // `loadingTrigger` finalize hook — which no PATCH goes through. Before this
    // fix the check stayed stale until a full result reload.
    it('200 — refreshes the green checks so the sidebar check and PRMS SYNC gate update', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(ok<AlignmentResponse>(successAlignment));

      await service.patchAlignment('RES-001', { has_contribution: true });

      expect(mockApi.TP.updateGreenChecks).toHaveBeenCalledTimes(1);
    });

    it('non-200 — does NOT refresh the green checks (nothing changed server-side)', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(
        err<AlignmentResponse>(500, 'Internal Server Error', undefined as unknown as AlignmentResponse)
      );

      await service.patchAlignment('RES-001', { has_contribution: false });

      expect(mockApi.TP.updateGreenChecks).not.toHaveBeenCalled();
    });

    it('200 — a green-check refresh failure never turns a successful save into an error', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(ok<AlignmentResponse>(successAlignment));
      mockApi.TP.updateGreenChecks.mockRejectedValue(new Error('green checks down'));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({ ok: true, data: successAlignment });
      expect(service.savingAlignment()).toBe(false);
    });
  });

  describe('editable computed', () => {
    const readOnlyFalse: AlignmentResponse = {
      result_code: 'RES-001',
      eligible: true,
      has_pool_funding_alignment_eligible: true,
      has_contribution: false,
      selected_levers: [],
      is_synced_to_prms: false,
      is_read_only: false
    };

    it('false when currentAlignment is null', () => {
      service.currentAlignment.set(null);
      canAccessCenterAdminSignal.set(true);
      isCurrentUserOwnerSignal.set(true);

      expect(service.editable()).toBe(false);
    });

    it('false when is_read_only is true (even for admin owner)', () => {
      service.currentAlignment.set({ ...readOnlyFalse, is_read_only: true });
      canAccessCenterAdminSignal.set(true);
      isCurrentUserOwnerSignal.set(true);

      expect(service.editable()).toBe(false);
    });

    it('true for admin / center admin (canAccessCenterAdmin=true) when not read-only', () => {
      service.currentAlignment.set(readOnlyFalse);
      canAccessCenterAdminSignal.set(true);
      isCurrentUserOwnerSignal.set(false);

      expect(service.editable()).toBe(true);
    });

    it('true for owner (isCurrentUserOwner=true) when not admin and not read-only', () => {
      service.currentAlignment.set(readOnlyFalse);
      canAccessCenterAdminSignal.set(false);
      isCurrentUserOwnerSignal.set(true);

      expect(service.editable()).toBe(true);
    });

    it('false when neither admin nor owner', () => {
      service.currentAlignment.set(readOnlyFalse);
      canAccessCenterAdminSignal.set(false);
      isCurrentUserOwnerSignal.set(false);

      expect(service.editable()).toBe(false);
    });

    // R-RC-005 — external (TIP/AICCRA/PRMS) results are always read-only on this
    // tab, regardless of is_read_only/ownership/admin (AC.1). STAR-result behavior
    // must remain unchanged (AC.2), already covered by the cases above.
    it('false for an external result even when admin, owner, and is_read_only=false (AC.1)', () => {
      service.currentAlignment.set(readOnlyFalse);
      canAccessCenterAdminSignal.set(true);
      isCurrentUserOwnerSignal.set(true);
      isExternalResultSignal.set(true);

      expect(service.editable()).toBe(false);
    });

    it('false for an external result regardless of is_read_only value', () => {
      service.currentAlignment.set({ ...readOnlyFalse, is_read_only: true });
      canAccessCenterAdminSignal.set(true);
      isCurrentUserOwnerSignal.set(true);
      isExternalResultSignal.set(true);

      expect(service.editable()).toBe(false);
    });

    it('unchanged (true) for a STAR result — admin/owner not read-only (AC.2)', () => {
      service.currentAlignment.set(readOnlyFalse);
      canAccessCenterAdminSignal.set(true);
      isCurrentUserOwnerSignal.set(false);
      isExternalResultSignal.set(false);

      expect(service.editable()).toBe(true);
    });

    // R-PRY-003 — an owner of an other-year result cannot change data.
    // The fixture is an owner and not a center admin: a non-owner would
    // already be false for a different reason.
    it('false for an owner when version_locked is true', () => {
      service.currentAlignment.set({ ...readOnlyFalse, version_locked: true });
      canAccessCenterAdminSignal.set(false);
      isCurrentUserOwnerSignal.set(true);
      isExternalResultSignal.set(false);

      expect(service.editable()).toBe(false);
    });

    it('true for an owner when version_locked is false', () => {
      service.currentAlignment.set({ ...readOnlyFalse, version_locked: false });
      canAccessCenterAdminSignal.set(false);
      isCurrentUserOwnerSignal.set(true);
      isExternalResultSignal.set(false);

      expect(service.editable()).toBe(true);
    });

    it('true for an owner when version_locked is absent (fail-open)', () => {
      service.currentAlignment.set(readOnlyFalse);
      canAccessCenterAdminSignal.set(false);
      isCurrentUserOwnerSignal.set(true);
      isExternalResultSignal.set(false);

      expect(service.editable()).toBe(true);
    });
  });

  // --- T-BIL-TM2-02 — ToC mapping v2 catalog read + draft seams ---------------
  // @sdd-spec docs/specs/bilateral-module/toc-mapping-v2

  describe('getTocCatalog (T-BIL-TM2-02, AC-11.1/AC-11.2)', () => {
    it('happy path — sets tocCatalog, clears tocCatalogError, toggles loadingTocCatalog true→false', async () => {
      let loadingDuringCall = false;
      mockApi.GET_PoolFundingHlosIndicators.mockImplementation(() => {
        loadingDuringCall = service.loadingTocCatalog();
        return Promise.resolve(ok<BilateralTocCatalogResponse>(TOC_CATALOG_CAPSHARING_FIXTURE));
      });

      const result = await service.getTocCatalog('STAR-5238');

      expect(loadingDuringCall).toBe(true);
      expect(service.loadingTocCatalog()).toBe(false);
      expect(service.tocCatalog()).toEqual(TOC_CATALOG_CAPSHARING_FIXTURE);
      expect(service.tocCatalogError()).toBe(false);
      expect(result).toEqual(TOC_CATALOG_CAPSHARING_FIXTURE);
      expect(mockApi.GET_PoolFundingHlosIndicators).toHaveBeenCalledWith('STAR-5238');
    });

    it('5xx — sets tocCatalogError, KEEPS the prior tocCatalog value (design §4.4), loading false', async () => {
      service.tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);
      mockApi.GET_PoolFundingHlosIndicators.mockResolvedValue(
        err<BilateralTocCatalogResponse>(500, 'Internal Server Error', undefined as unknown as BilateralTocCatalogResponse)
      );

      const result = await service.getTocCatalog('STAR-5238');

      expect(result).toBeNull();
      expect(service.tocCatalogError()).toBe(true);
      expect(service.tocCatalog()).toEqual(TOC_CATALOG_CAPSHARING_FIXTURE);
      expect(service.loadingTocCatalog()).toBe(false);
    });

    it('success after a prior error — clears tocCatalogError and replaces the catalog', async () => {
      mockApi.GET_PoolFundingHlosIndicators.mockResolvedValueOnce(
        err<BilateralTocCatalogResponse>(503, 'Service Unavailable', undefined as unknown as BilateralTocCatalogResponse)
      );
      await service.getTocCatalog('STAR-5238');
      expect(service.tocCatalogError()).toBe(true);
      expect(service.tocCatalog()).toBeNull();

      mockApi.GET_PoolFundingHlosIndicators.mockResolvedValueOnce(ok<BilateralTocCatalogResponse>(TOC_CATALOG_TWO_SP_FIXTURE));
      const result = await service.getTocCatalog('STAR-5238');

      expect(result).toEqual(TOC_CATALOG_TWO_SP_FIXTURE);
      expect(service.tocCatalogError()).toBe(false);
      expect(service.tocCatalog()).toEqual(TOC_CATALOG_TWO_SP_FIXTURE);
    });

    it('rejection — loadingTocCatalog resets to false (defensive try/finally)', async () => {
      mockApi.GET_PoolFundingHlosIndicators.mockRejectedValue(new Error('network down'));

      await expect(service.getTocCatalog('STAR-5238')).rejects.toThrow('network down');

      expect(service.loadingTocCatalog()).toBe(false);
    });

    it('a stale catalog response does not overwrite the catalog of the result now on screen', async () => {
      let resolveA: (value: MainResponse<BilateralTocCatalogResponse>) => void = () => undefined;
      let resolveB: (value: MainResponse<BilateralTocCatalogResponse>) => void = () => undefined;
      mockApi.GET_PoolFundingHlosIndicators.mockImplementation((code: string) => {
        return new Promise<MainResponse<BilateralTocCatalogResponse>>(resolve => {
          if (code === '111') resolveA = resolve;
          else resolveB = resolve;
        });
      });

      const pendingA = service.getTocCatalog('111');
      const pendingB = service.getTocCatalog('222');

      resolveB(ok(TOC_CATALOG_TWO_SP_FIXTURE));
      await pendingB;
      expect(service.tocCatalog()).toEqual(TOC_CATALOG_TWO_SP_FIXTURE);

      resolveA(ok(TOC_CATALOG_CAPSHARING_FIXTURE));
      await pendingA;

      expect(service.tocCatalog()).toEqual(TOC_CATALOG_TWO_SP_FIXTURE);
    });

    it('drops the previous result catalog when a different result starts loading', async () => {
      mockApi.GET_PoolFundingHlosIndicators.mockResolvedValueOnce(ok(TOC_CATALOG_CAPSHARING_FIXTURE));
      await service.getTocCatalog('111');
      expect(service.tocCatalog()).toEqual(TOC_CATALOG_CAPSHARING_FIXTURE);

      let resolveB: (value: MainResponse<BilateralTocCatalogResponse>) => void = () => undefined;
      mockApi.GET_PoolFundingHlosIndicators.mockImplementation(
        () => new Promise<MainResponse<BilateralTocCatalogResponse>>(resolve => {
          resolveB = resolve;
        })
      );
      const pendingB = service.getTocCatalog('222');

      expect(service.tocCatalog()).toBeNull();

      resolveB(ok(TOC_CATALOG_TWO_SP_FIXTURE));
      await pendingB;
      expect(service.tocCatalog()).toEqual(TOC_CATALOG_TWO_SP_FIXTURE);
    });
  });

  describe('catalogForSp (T-BIL-TM2-02)', () => {
    it('null when no catalog has been loaded', () => {
      expect(service.catalogForSp('SP01')).toBeNull();
    });

    it('returns the matching SP branch from the loaded catalog', () => {
      service.tocCatalog.set(TOC_CATALOG_TWO_SP_FIXTURE);

      expect(service.catalogForSp('SP01')?.sp_code).toBe('SP01');
      expect(service.catalogForSp('SP03')?.sp_code).toBe('SP03');
    });

    it('null when the SP is not in the catalog', () => {
      service.tocCatalog.set(TOC_CATALOG_CAPSHARING_FIXTURE);

      expect(service.catalogForSp('SP99')).toBeNull();
    });
  });

  describe('draftsFromSaved / writeDtoFromDrafts (T-BIL-TM2-02, D-9)', () => {
    it('round-trip — saved alignments (SP01 full Yes + SP03 No) → drafts → write DTOs', () => {
      const drafts = service.draftsFromSaved(SAVED_TOC_ALIGNMENTS_FIXTURE);

      expect(drafts).toEqual([
        {
          sp_code: 'SP01',
          aligns_with_toc: true,
          level: 'OUTPUT',
          toc_result_id: 5187,
          indicator_id: 5973,
          quantitative_contribution: 3
        },
        { sp_code: 'SP03', aligns_with_toc: false, level: null, toc_result_id: null, indicator_id: null, quantitative_contribution: null }
      ]);

      const dtos = service.writeDtoFromDrafts(drafts);

      expect(dtos).toEqual([
        { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 3 },
        // No → bare DTO, cascade fields dropped (design §4.4)
        { sp_code: 'SP03', aligns_with_toc: false }
      ]);
    });

    it('draftsFromSaved — null / undefined input → []', () => {
      expect(service.draftsFromSaved(null)).toEqual([]);
      expect(service.draftsFromSaved(undefined)).toEqual([]);
    });

    // R-BIL-112 AC.1 — the defect being fixed: a "Yes" draft with Level + HLO but
    // no indicator (below the OLD completeness floor, at the NEW Level+HLO floor)
    // must be EMITTED, not dropped. Asserting the emitted DTO array contents
    // directly (not just that save is allowed) — that is precisely the gap the
    // original bug exploited: the UI reported success while the body was empty.
    it('writeDtoFromDrafts — Level + HLO "Yes" draft with no indicator is EMITTED, not omitted (R-BIL-112 AC.1)', () => {
      const partial: SpAlignmentDraft = {
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: 'OUTPUT',
        toc_result_id: 5187,
        indicator_id: null, // never chosen
        quantitative_contribution: null
      };

      expect(service.writeDtoFromDrafts([partial])).toEqual([
        { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187 }
      ]);
    });

    it('writeDtoFromDrafts — Level + HLO + indicator, no contribution is EMITTED with contribution omitted (R-BIL-112 AC.1)', () => {
      const partial: SpAlignmentDraft = {
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: 'OUTPUT',
        toc_result_id: 5187,
        indicator_id: 5973,
        quantitative_contribution: null
      };

      expect(service.writeDtoFromDrafts([partial])).toEqual([
        { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973 }
      ]);
    });

    // R-BIL-112 AC.5 / NFR-BIL-112 — even a "Yes" below the Level + HLO floor
    // (which `isDraftSaveable` blocks at the UI gate) is never silently omitted
    // by this writer if it somehow reaches it: it is emitted for the server to
    // reject (`missing_required_fields`), never dropped without feedback.
    it('writeDtoFromDrafts — bare "Yes" below the Level + HLO floor is EMITTED for the server to reject, never silently dropped (R-BIL-112 AC.5, NFR-BIL-112)', () => {
      const bare: SpAlignmentDraft = {
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: null,
        toc_result_id: null,
        indicator_id: null,
        quantitative_contribution: null
      };

      expect(service.writeDtoFromDrafts([bare])).toEqual([{ sp_code: 'SP01', aligns_with_toc: true }]);
    });

    it('writeDtoFromDrafts — unanswered draft (aligns_with_toc: null) is omitted', () => {
      const unanswered: SpAlignmentDraft = {
        sp_code: 'SP02',
        aligns_with_toc: null,
        level: null,
        toc_result_id: null,
        indicator_id: null,
        quantitative_contribution: null
      };

      expect(service.writeDtoFromDrafts([unanswered])).toEqual([]);
    });

    it('writeDtoFromDrafts — quantitative_contribution 0 is a valid complete draft (≥ 0)', () => {
      const zero: SpAlignmentDraft = {
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: 'OUTPUT',
        toc_result_id: 5187,
        indicator_id: 5973,
        quantitative_contribution: 0
      };

      expect(service.writeDtoFromDrafts([zero])).toEqual([
        { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: 0 }
      ]);
    });

    // Sign validation (`>= 0`) is `isDraftSaveable`'s job (component.ts), which
    // blocks save before this writer ever runs — the writer itself no longer
    // filters on value, only on presence, so it never becomes a second silent-drop
    // path (NFR-BIL-112).
    it('writeDtoFromDrafts — a negative contribution is still EMITTED as-is (the writer does not validate sign)', () => {
      const negative: SpAlignmentDraft = {
        sp_code: 'SP01',
        aligns_with_toc: true,
        level: 'OUTPUT',
        toc_result_id: 5187,
        indicator_id: 5973,
        quantitative_contribution: -1
      };

      expect(service.writeDtoFromDrafts([negative])).toEqual([
        { sp_code: 'SP01', aligns_with_toc: true, level: 'OUTPUT', toc_result_id: 5187, indicator_id: 5973, quantitative_contribution: -1 }
      ]);
    });
  });

  describe('extractTocAlignmentErrors via patchAlignment (T-BIL-TM2-02, AC-08.2)', () => {
    const fail400 = (errors: unknown): MainResponse<AlignmentResponse> =>
      ({
        data: undefined,
        status: 400,
        description: 'error',
        timestamp: '',
        path: '',
        successfulRequest: false,
        errorDetail: { errors: errors as string, detail: '', description: 'Validation failed' }
      }) as MainResponse<AlignmentResponse>;

    it('400 with toc_alignments as STRINGIFIED-JSON errors → tocAlignmentErrors populated (field kept only when string)', async () => {
      const errorsJson = JSON.stringify({
        toc_alignments: [
          { sp_code: 'SP01', field: 'quantitative_contribution', message: 'must be >= 0' },
          { sp_code: 'SP03', message: 'indicator not in catalog' }
        ]
      });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errorsJson));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'Validation failed',
        tocAlignmentErrors: [
          { sp_code: 'SP01', field: 'quantitative_contribution', message: 'must be >= 0' },
          { sp_code: 'SP03', message: 'indicator not in catalog' }
        ]
      });
      expect(service.savingAlignment()).toBe(false);
    });

    it('400 with toc_alignments on an already-parsed OBJECT errors envelope → tocAlignmentErrors populated (tolerant of object shape)', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400({ toc_alignments: [{ sp_code: 'SP01', message: 'invalid level' }] }));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect((result as { tocAlignmentErrors?: unknown }).tocAlignmentErrors).toEqual([{ sp_code: 'SP01', message: 'invalid level' }]);
    });

    it('400 with malformed errors payloads → no crash, no tocAlignmentErrors key', async () => {
      const malformed = ['{not-json', 'plain text', JSON.stringify({ toc_alignments: 'not-an-array' }), JSON.stringify(['array-root'])];
      for (const errors of malformed) {
        mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errors));

        const result = await service.patchAlignment('RES-001', { has_contribution: true });

        expect((result as { tocAlignmentErrors?: unknown }).tocAlignmentErrors).toBeUndefined();
      }
    });

    it('400 whose toc_alignments entries are missing sp_code / message or are non-objects → dropped (key absent when all drop)', async () => {
      const errorsJson = JSON.stringify({
        toc_alignments: [{ message: 'no sp_code' }, { sp_code: '   ', message: 'blank sp_code' }, { sp_code: 'SP01' }, 'not-an-object', null]
      });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errorsJson));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect((result as { tocAlignmentErrors?: unknown }).tocAlignmentErrors).toBeUndefined();
    });

    it('400 mixing well-formed and malformed entries → only the well-formed entries survive', async () => {
      const errorsJson = JSON.stringify({
        toc_alignments: [{ sp_code: 'SP01', message: 'kept' }, { message: 'dropped — no sp_code' }, { sp_code: 'SP03', field: 7, message: 'kept, field dropped' }]
      });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errorsJson));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect((result as { tocAlignmentErrors?: unknown }).tocAlignmentErrors).toEqual([
        { sp_code: 'SP01', message: 'kept' },
        { sp_code: 'SP03', message: 'kept, field dropped' }
      ]);
    });

    it('400 carrying BOTH unknown_sp_codes and toc_alignments → both surfaced side by side (no regression)', async () => {
      const errorsJson = JSON.stringify({
        unknown_sp_codes: ['SP04'],
        toc_alignments: [{ sp_code: 'SP01', message: 'invalid indicator' }]
      });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errorsJson));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'Validation failed',
        unknownSpCodes: ['SP04'],
        tocAlignmentErrors: [{ sp_code: 'SP01', message: 'invalid indicator' }]
      });
    });
  });

  // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-14 flagged, T-16 covers.
  // extractFieldErrors (line ~319) keeps only `typeof v === 'string'` entries, so the
  // server's `errors.primary_sp: { code, description }` OBJECT is silently dropped
  // there and a genuine 400 would fall through to a generic global toast unless a
  // dedicated extractor picks it up. These tests exercise `extractPrimarySpError`
  // (private — reached only via the public `patchAlignment` contract, matching every
  // other extractor's test style above).
  describe('extractPrimarySpError via patchAlignment (T-14 / T-16, R-BIL-127)', () => {
    // @sdd-spec docs/specs/bilateral/primary-contributing-sp — T-16 attempt 3, Leader ADVISORY (promoted)
    // `as unknown as MainResponse<AlignmentResponse>`, not the bare `as` used by
    // the six pre-existing instances of this same helper pattern elsewhere in
    // this file (:406, :444, :468, :485, :510, :819) — this cast is new in this
    // task, and a bare `as` here raises the tsc baseline this task exists to
    // repair from 945 to 946. The six pre-existing ones are left untouched.
    const fail400 = (errors: unknown): MainResponse<AlignmentResponse> =>
      ({
        data: undefined,
        status: 400,
        description: 'error',
        timestamp: '',
        path: '',
        successfulRequest: false,
        errorDetail: { errors: errors as string, detail: '', description: 'Validation failed' }
      }) as unknown as MainResponse<AlignmentResponse>;

    it('400 with primary_sp as STRINGIFIED-JSON errors → primarySpError populated (the object extractFieldErrors silently drops)', async () => {
      const errorsJson = JSON.stringify({ primary_sp: { code: 'SP01', description: 'SP01 is no longer part of the alignment' } });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errorsJson));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'Validation failed',
        primarySpError: 'SP01 is no longer part of the alignment'
      });
      // The object form never surfaces through the string-valued fieldErrors path —
      // proving the failure mode T-14's review flagged is actually closed here.
      expect((result as { fieldErrors?: unknown }).fieldErrors).toBeUndefined();
    });

    it('400 with primary_sp on an already-parsed OBJECT errors envelope → primarySpError populated (tolerant of object shape)', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(
        fail400({ primary_sp: { code: 'SP03', description: 'SP03 was deselected mid-edit' } })
      );

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect((result as { primarySpError?: unknown }).primarySpError).toBe('SP03 was deselected mid-edit');
    });

    it('400 with malformed/non-JSON errors payloads → no crash, no primarySpError key', async () => {
      const malformed = ['{not-json', 'plain text', JSON.stringify({ primary_sp: 'not-an-object' }), JSON.stringify({ primary_sp: ['array'] })];
      for (const errors of malformed) {
        mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errors));

        const result = await service.patchAlignment('RES-001', { has_contribution: true });

        expect((result as { primarySpError?: unknown }).primarySpError).toBeUndefined();
      }
    });

    it('400 whose primary_sp.description is empty or whitespace-only → primarySpError undefined', async () => {
      const blank = [
        JSON.stringify({ primary_sp: { code: 'SP01', description: '' } }),
        JSON.stringify({ primary_sp: { code: 'SP01', description: '   ' } }),
        JSON.stringify({ primary_sp: { code: 'SP01' } })
      ];
      for (const errors of blank) {
        mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errors));

        const result = await service.patchAlignment('RES-001', { has_contribution: true });

        expect((result as { primarySpError?: unknown }).primarySpError).toBeUndefined();
      }
    });

    it('400 carrying BOTH string-valued field errors and primary_sp → both surfaced side by side (no regression)', async () => {
      const errorsJson = JSON.stringify({
        has_contribution: 'must be true or false',
        primary_sp: { code: 'SP01', description: 'SP01 is no longer part of the alignment' }
      });
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(fail400(errorsJson));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({
        ok: false,
        status: 400,
        description: 'Validation failed',
        fieldErrors: { has_contribution: 'must be true or false' },
        primarySpError: 'SP01 is no longer part of the alignment'
      });
    });
  });

  // @sdd-spec docs/specs/bilateral/pool-funding-reporting-year — T-08 / R-PRY-004
  // The REAL GlobalExceptions body for the T-04 refusal: top-level `description` is
  // the exception name, and the thrown `{ description, code }` sits in `errors`.
  describe('patchAlignment 409 pool_funding_year_locked (R-PRY-004)', () => {
    const conflict = (errors: unknown): MainResponse<AlignmentResponse> =>
      ({
        data: undefined,
        status: 409,
        description: 'error',
        timestamp: '',
        path: '',
        successfulRequest: false,
        errorDetail: { errors: errors as string, detail: '', description: 'ConflictException' }
      }) as unknown as MainResponse<AlignmentResponse>;
    const body = { description: 'Pool Funding is read-only: result year 2025 is not the reporting year 2026', code: 'pool_funding_year_locked' };

    it('extracts code and errorDescription from an object errors envelope', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(conflict(body));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect(result).toEqual({
        ok: false,
        status: 409,
        description: 'ConflictException',
        code: 'pool_funding_year_locked',
        errorDescription: body.description
      });
    });

    it('extracts them from stringified-JSON errors too', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(conflict(JSON.stringify(body)));

      const result = await service.patchAlignment('RES-001', { has_contribution: true });

      expect((result as { code?: string }).code).toBe('pool_funding_year_locked');
    });

    it('a 409 without a code object leaves code undefined (other 409s unchanged)', async () => {
      for (const errors of ['', 'plain text', '{not-json', JSON.stringify(['x']), undefined]) {
        mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(conflict(errors));
        const result = await service.patchAlignment('RES-001', { has_contribution: true });
        expect(result).toEqual({ ok: false, status: 409, description: 'ConflictException' });
      }
    });
  });

  // ── Coverage completion: nullish responses, in-flight dedup, stale requests ──

  describe('edge branches (coverage completion)', () => {
    const deferred = <T>() => {
      let resolve!: (v: T) => void;
      const promise = new Promise<T>(r => (resolve = r));
      return { promise, resolve };
    };

    const alignmentFail = (errors: unknown): MainResponse<AlignmentResponse> =>
      ({
        data: undefined,
        status: 400,
        description: 'error',
        timestamp: '',
        path: '',
        successfulRequest: false,
        errorDetail: { errors: errors as string, detail: '', description: 'Validation failed' }
      }) as unknown as MainResponse<AlignmentResponse>;

    it('patchTag success leaves a null currentContract untouched', async () => {
      service.currentContract.set(null);
      mockApi.PATCH_PoolFundingTag.mockResolvedValue(ok({ agreement_id: 'X', is_pool_funding_contributor: true } as PoolFundingTagPatchResponse));
      const result = await service.patchTag('X', true);
      expect(result.ok).toBe(true);
      expect(service.currentContract()).toBeNull();
    });

    it('patchTag failure with a nullish response falls back to status 0 and empty description', async () => {
      mockApi.PATCH_PoolFundingTag.mockResolvedValue(undefined);
      expect(await service.patchTag('X', true)).toEqual({ ok: false, status: 0, description: '' });
    });

    it('patchTag failure without errorDetail falls back to an empty description', async () => {
      mockApi.PATCH_PoolFundingTag.mockResolvedValue({ successfulRequest: false, status: 500 });
      expect(await service.patchTag('X', true)).toEqual({ ok: false, status: 500, description: '' });
    });

    it('getSciencePrograms shares one in-flight request for the same result code', async () => {
      const d = deferred<MainResponse<PoolFundingSciencePrograms>>();
      mockApi.GET_PoolFundingSciencePrograms.mockReturnValue(d.promise);
      const first = service.getSciencePrograms('STAR-1');
      const second = service.getSciencePrograms('1');
      d.resolve(ok<PoolFundingSciencePrograms>({ result_code: '1', mapping_status: 'mapped', science_programs: [] } as unknown as PoolFundingSciencePrograms));
      expect(await first).toEqual(await second);
      expect(mockApi.GET_PoolFundingSciencePrograms).toHaveBeenCalledTimes(1);
    });

    it('getSciencePrograms ignores a stale response when a newer request has started', async () => {
      const d1 = deferred<MainResponse<PoolFundingSciencePrograms>>();
      const d2 = deferred<MainResponse<PoolFundingSciencePrograms>>();
      mockApi.GET_PoolFundingSciencePrograms.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);
      const first = service.getSciencePrograms('1');
      const second = service.getSciencePrograms('2');
      d1.resolve(ok({ result_code: '1', mapping_status: 'mapped', science_programs: [{ code: 'OLD' }] } as unknown as PoolFundingSciencePrograms));
      expect(await first).toEqual([]);
      expect(service.sciencePrograms()).toEqual([]);
      expect(service.loadingSciencePrograms()).toBe(true);
      d2.resolve(ok({ result_code: '2', mapping_status: 'mapped', science_programs: [{ code: 'NEW' }] } as unknown as PoolFundingSciencePrograms));
      expect(await second).toEqual([{ code: 'NEW' }]);
      expect(service.loadingSciencePrograms()).toBe(false);
    });

    it('getSciencePrograms tolerates a payload without science_programs / mapping_status', async () => {
      mockApi.GET_PoolFundingSciencePrograms.mockResolvedValue(ok(undefined as unknown as PoolFundingSciencePrograms));
      expect(await service.getSciencePrograms('9')).toEqual([]);
      expect(service.mappingStatus()).toBeNull();
    });

    it('patchAlignment failure with a nullish response yields status 0 and empty description', async () => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(undefined);
      expect(await service.patchAlignment('R', { has_contribution: true })).toEqual({
        ok: false,
        status: 0,
        description: ''
      });
    });

    it.each([
      ['an array object', []],
      ['null', null],
      ['an unparsable string', '{not json'],
      ['a non-object string', 'plain text']
    ])('patchAlignment failure with errors as %s surfaces no structured errors', async (_label, errors) => {
      mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(alignmentFail(errors));
      expect(await service.patchAlignment('R', { has_contribution: true })).toEqual({
        ok: false,
        status: 400,
        description: 'Validation failed'
      });
    });

    it.each([
      ['null', null],
      ['an array', []]
    ])('extractFieldErrors ignores a parsed value that is %s', async (_label, parsedValue) => {
      const spy = jest.spyOn(JSON, 'parse').mockReturnValueOnce(parsedValue);
      try {
        mockApi.PATCH_PoolFundingAlignment.mockResolvedValue(alignmentFail('{"a":"b"}'));
        const result = await service.patchAlignment('R', { has_contribution: true });
        expect(result).toEqual({ ok: false, status: 400, description: 'Validation failed' });
      } finally {
        spy.mockRestore();
      }
    });

    it('getTocCatalog shares one in-flight request for the same result code', async () => {
      const d = deferred<MainResponse<BilateralTocCatalogResponse>>();
      mockApi.GET_PoolFundingHlosIndicators.mockReturnValue(d.promise);
      const first = service.getTocCatalog('STAR-7');
      const second = service.getTocCatalog('7');
      d.resolve(ok<BilateralTocCatalogResponse>(TOC_CATALOG_CAPSHARING_FIXTURE));
      expect(await first).toEqual(await second);
      expect(mockApi.GET_PoolFundingHlosIndicators).toHaveBeenCalledTimes(1);
    });

    it('getTocCatalog ignores a stale response when a newer request has started', async () => {
      const d1 = deferred<MainResponse<BilateralTocCatalogResponse>>();
      const d2 = deferred<MainResponse<BilateralTocCatalogResponse>>();
      mockApi.GET_PoolFundingHlosIndicators.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);
      const first = service.getTocCatalog('1');
      const second = service.getTocCatalog('2');
      d1.resolve(ok<BilateralTocCatalogResponse>(TOC_CATALOG_CAPSHARING_FIXTURE));
      expect(await first).toBeNull();
      expect(service.tocCatalog()).toBeNull();
      expect(service.loadingTocCatalog()).toBe(true);
      d2.resolve(ok<BilateralTocCatalogResponse>(TOC_CATALOG_TWO_SP_FIXTURE));
      expect(await second).toEqual(TOC_CATALOG_TWO_SP_FIXTURE);
      expect(service.loadingTocCatalog()).toBe(false);
    });
  });
});

// R-PPI-006 / D-7 — real ApiService + HttpTestingController. A mocked
// GET_PoolFundingAlignment cannot see the path bilateralPath builds, and setting
// currentAlignment directly cannot prove the fetch (KZ-001, KZ-015).
describe('BilateralService getAlignment for TIP (HttpTestingController)', () => {
  let service: BilateralService;
  let httpMock: HttpTestingController;
  let cache: CacheService;

  const writableAlignment: AlignmentResponse = {
    result_code: '123',
    eligible: true,
    has_pool_funding_alignment_eligible: true,
    has_contribution: false,
    selected_levers: [],
    is_synced_to_prms: false,
    is_read_only: false,
    display_only: true,
    version_locked: false
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        BilateralService,
        ApiService,
        ToPromiseService,
        CacheService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: RolesService, useValue: { canAccessCenterAdmin: signal(true) } },
        { provide: CurrentResultService, useValue: { isCurrentUserOwner: signal(true) } },
        { provide: ControlListCacheService, useValue: {} },
        {
          provide: SignalEndpointService,
          useValue: {
            createEndpoint: () => ({ get: jest.fn(), post: jest.fn() })
          }
        }
      ]
    });
    service = TestBed.inject(BilateralService);
    httpMock = TestBed.inject(HttpTestingController);
    cache = TestBed.inject(CacheService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('getAlignment(TIP-123) issues one request to the numeric path and stays not editable after the response', async () => {
    expect(service.currentAlignment()).toBeNull();
    expect(service.editable()).toBe(false);

    cache.setCurrentResultId('TIP-123');
    expect(service.editable()).toBe(false);

    const pending = service.getAlignment('TIP-123');
    expect(service.currentAlignment()).toBeNull();

    const req = httpMock.expectOne(incoming => incoming.method === 'GET' && incoming.url.includes('pool-funding-alignment'));
    expect(req.request.url).toBe(`${environment.mainApiUrl}v1/results/123/pool-funding-alignment`);

    req.flush({ data: writableAlignment, status: 200, description: 'OK' });
    const result = await pending;

    expect(result).toEqual(writableAlignment);
    expect(service.currentAlignment()).toEqual(writableAlignment);
    expect(service.editable()).toBe(false);
  });

  it('getAlignment(AICCRA-1) issues no alignment request', async () => {
    const result = await service.getAlignment('AICCRA-1');

    expect(result).toBeNull();
    httpMock.expectNone(incoming => incoming.url.includes('pool-funding-alignment'));
  });
});
