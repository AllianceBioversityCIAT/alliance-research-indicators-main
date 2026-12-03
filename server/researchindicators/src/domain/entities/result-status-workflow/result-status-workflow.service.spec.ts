import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ResultStatusWorkflowService } from './result-status-workflow.service';
import { ResultsUtil } from '../../shared/utils/results.util';
import { CurrentUserUtil } from '../../shared/utils/current-user.util';
import { StatusWorkflowFunctionHandlerService } from './function-handler.service';
import { ResultStatusWorkflow } from './entities/result-status-workflow.entity';
import { ResultStatus } from '../result-status/entities/result-status.entity';
import { Result } from '../results/entities/result.entity';
import { PrmsAutoSyncTrigger } from '../result-prms-sync/prms-auto-sync.trigger';
import { ResultStatusEnum } from '../result-status/enum/result-status.enum';

describe('ResultStatusWorkflowService', () => {
  let service: ResultStatusWorkflowService;
  const mockWorkflowFind = jest.fn();
  const mockWorkflowFindOne = jest.fn();
  const mockStatusFind = jest.fn();
  const mockResultFindOne = jest.fn();
  const mockTransaction = jest.fn();
  const mockTriggerAfterCommit = jest.fn();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ResultStatusWorkflowService,
        {
          provide: DataSource,
          useValue: {
            getRepository: jest.fn().mockImplementation((entity) => {
              if (entity === ResultStatusWorkflow) {
                return {
                  find: mockWorkflowFind,
                  findOne: mockWorkflowFindOne,
                };
              }
              if (entity === ResultStatus) {
                return { find: mockStatusFind };
              }
              if (entity === Result) {
                return { findOne: mockResultFindOne };
              }
              return { find: jest.fn(), findOne: jest.fn() };
            }),
            transaction: mockTransaction,
          },
        },
        {
          provide: ResultsUtil,
          useValue: { nullResultId: null, indicatorId: null, statusId: null },
        },
        {
          provide: CurrentUserUtil,
          useValue: {
            user: {
              first_name: 'John',
              last_name: 'Doe',
              email: 'j@d.com',
            },
            user_id: 1,
            audit: jest.fn().mockReturnValue({ updated_by: 1 }),
          },
        },
        {
          provide: StatusWorkflowFunctionHandlerService,
          useValue: {},
        },
        {
          provide: PrmsAutoSyncTrigger,
          useValue: { triggerAfterCommit: mockTriggerAfterCommit },
        },
      ],
    }).compile();

    service = module.get<ResultStatusWorkflowService>(
      ResultStatusWorkflowService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // [CLAUDE/DONE] 124
  describe('getAllStatusesByindicatorId', () => {
    it('should return workflow statuses without config field', async () => {
      const mockStatuses = [
        {
          indicator_id: 1,
          is_active: true,
          config: { actions: [] },
          from_status: {},
          to_status: {},
        },
        {
          indicator_id: 1,
          is_active: true,
          config: { actions: [] },
          from_status: {},
          to_status: {},
        },
      ];
      mockWorkflowFind.mockResolvedValue(mockStatuses);

      const result = await service.getAllStatusesByindicatorId(1);

      expect(mockWorkflowFind).toHaveBeenCalledWith({
        where: { indicator_id: 1, is_active: true },
        relations: { from_status: true, to_status: true },
      });
      expect(result).toHaveLength(2);
      result.forEach((item) => {
        expect(item).not.toHaveProperty('config');
      });
    });

    it('should return empty array when no workflows match', async () => {
      mockWorkflowFind.mockResolvedValue([]);

      const result = await service.getAllStatusesByindicatorId(99);

      expect(result).toEqual([]);
    });
  });

  // [CLAUDE/DONE] 125
  describe('getHierarchicalTreeByIndicatorId', () => {
    it('should fetch workflows and return hierarchical tree', async () => {
      mockWorkflowFind.mockResolvedValue([]);

      const result = await service.getHierarchicalTreeByIndicatorId(1);

      expect(mockWorkflowFind).toHaveBeenCalled();
      expect(Array.isArray(result)).toBe(true);
    });
  });

  // [CLAUDE/DONE] 126
  describe('getConfigWorkflowByIndicatorAndFromStatus', () => {
    it('should return raw statuses when showOnlyWorkflow is true', async () => {
      const mockStatuses = [{ to_status_id: 2, indicator_id: 1 }];
      mockWorkflowFind.mockResolvedValue(mockStatuses);

      const result = await service.getConfigWorkflowByIndicatorAndFromStatus(
        1,
        1,
        true,
      );

      expect(result).toEqual(mockStatuses);
    });

    it('should return enriched statuses with transition_direction when showOnlyWorkflow is false', async () => {
      mockWorkflowFind
        .mockResolvedValueOnce([
          {
            to_status_id: 2,
            is_active: true,
            is_status_change_validation_required: true,
          },
        ])
        .mockResolvedValueOnce([]);
      mockStatusFind.mockResolvedValue([
        { result_status_id: 2, is_active: true },
      ]);

      const result = await service.getConfigWorkflowByIndicatorAndFromStatus(
        1,
        1,
      );

      expect(result).toEqual([
        expect.objectContaining({
          result_status_id: 2,
          transition_direction: expect.any(String),
          is_status_change_validation_required: true,
        }),
      ]);
    });

    it('should return empty array when no to-statuses are found', async () => {
      mockWorkflowFind
        .mockResolvedValueOnce([{ to_status_id: 99 }])
        .mockResolvedValueOnce([]);
      mockStatusFind.mockResolvedValue([]);

      const result = await service.getConfigWorkflowByIndicatorAndFromStatus(
        1,
        1,
      );

      expect(result).toEqual([]);
    });

    it('should default is_status_change_validation_required to false when absent on workflow', async () => {
      mockWorkflowFind
        .mockResolvedValueOnce([{ to_status_id: 2, is_active: true }])
        .mockResolvedValueOnce([]);
      mockStatusFind.mockResolvedValue([
        { result_status_id: 2, is_active: true, name: 'Review' },
      ]);

      const result = await service.getConfigWorkflowByIndicatorAndFromStatus(
        1,
        1,
      );

      expect(result[0].is_status_change_validation_required).toBe(false);
    });

    it('should map is_status_change_validation_required per destination status', async () => {
      mockWorkflowFind
        .mockResolvedValueOnce([
          {
            to_status_id: 2,
            is_status_change_validation_required: true,
          },
          {
            to_status_id: 3,
            is_status_change_validation_required: false,
          },
        ])
        .mockResolvedValueOnce([]);
      mockStatusFind.mockResolvedValue([
        { result_status_id: 2, is_active: true },
        { result_status_id: 3, is_active: true },
      ]);

      const result = await service.getConfigWorkflowByIndicatorAndFromStatus(
        1,
        1,
      );

      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        result_status_id: 2,
        is_status_change_validation_required: true,
      });
      expect(result[1]).toMatchObject({
        result_status_id: 3,
        is_status_change_validation_required: false,
      });
    });

    it('should include is_status_change_validation_required on raw workflow when showOnlyWorkflow is true', async () => {
      const mockStatuses = [
        {
          to_status_id: 2,
          indicator_id: 1,
          from_status_id: 1,
          is_status_change_validation_required: true,
        },
      ];
      mockWorkflowFind.mockResolvedValue(mockStatuses);

      const result = await service.getConfigWorkflowByIndicatorAndFromStatus(
        1,
        1,
        true,
      );

      expect(result[0].is_status_change_validation_required).toBe(true);
    });

    it('should query workflows by indicator and from status', async () => {
      mockWorkflowFind.mockResolvedValue([]);

      await service.getConfigWorkflowByIndicatorAndFromStatus(5, 10);

      expect(mockWorkflowFind).toHaveBeenCalledWith({
        where: {
          indicator_id: 5,
          is_active: true,
          from_status_id: 10,
        },
      });
    });
  });

  // [CLAUDE/DONE] 127
  describe('getNextStepsByResultId', () => {
    it('should use result from DB when currentResult.nullResultId is null', async () => {
      mockResultFindOne.mockResolvedValue({
        indicator_id: 1,
        result_status_id: 2,
      });
      mockWorkflowFind
        .mockResolvedValueOnce([{ to_status_id: 3 }])
        .mockResolvedValueOnce([]);
      mockStatusFind.mockResolvedValue([
        { result_status_id: 3, is_active: true },
      ]);

      const result = await service.getNextStepsByResultId(10);

      expect(mockResultFindOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { result_id: 10, is_active: true } }),
      );
      expect(Array.isArray(result)).toBe(true);
    });

    it('should propagate is_status_change_validation_required for next steps', async () => {
      mockResultFindOne.mockResolvedValue({
        indicator_id: 1,
        result_status_id: 2,
      });
      mockWorkflowFind
        .mockResolvedValueOnce([
          {
            to_status_id: 3,
            is_status_change_validation_required: true,
          },
        ])
        .mockResolvedValueOnce([]);
      mockStatusFind.mockResolvedValue([
        { result_status_id: 3, is_active: true },
      ]);

      const result = await service.getNextStepsByResultId(10);

      expect(result).toEqual([
        expect.objectContaining({
          result_status_id: 3,
          is_status_change_validation_required: true,
        }),
      ]);
    });
  });

  // [CLAUDE/DONE] 128
  describe('changeStatus', () => {
    it('should throw NotFoundException when result is not found', async () => {
      mockResultFindOne.mockResolvedValue(null);

      await expect(
        service.changeStatus(99, 2, { submission_comment: 'test' } as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when transition is not valid', async () => {
      mockResultFindOne.mockResolvedValue({
        result_id: 1,
        indicator_id: 1,
        result_status_id: 1,
      });
      mockWorkflowFindOne.mockResolvedValue(null);

      await expect(
        service.changeStatus(1, 2, { submission_comment: 'test' } as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('should execute transaction when result and transition are valid', async () => {
      const mockResult = {
        result_id: 1,
        indicator_id: 1,
        result_status_id: 1,
        first_name: 'John',
        last_name: 'Doe',
      };
      const mockTransition: Partial<ResultStatusWorkflow> = {
        from_status_id: 1,
        to_status_id: 2,
        config: { actions: [] },
      };
      mockResultFindOne.mockResolvedValue(mockResult);
      mockWorkflowFindOne.mockResolvedValue(mockTransition);

      const mockInsertResult = { identifiers: [{ submission_history_id: 10 }] };
      const mockHistoryEntry = {
        submission_history_id: 10,
        created_at: new Date(),
      };
      const mockManagerRepo = {
        insert: jest.fn().mockResolvedValue(mockInsertResult),
        findOne: jest.fn().mockResolvedValue(mockHistoryEntry),
        update: jest.fn().mockResolvedValue(undefined),
      };
      mockTransaction.mockImplementation(async (cb) => {
        return cb({
          getRepository: jest.fn().mockReturnValue(mockManagerRepo),
        });
      });

      await expect(
        service.changeStatus(1, 2, { submission_comment: 'approved' } as any),
      ).resolves.not.toThrow();

      expect(mockTransaction).toHaveBeenCalled();
    });

    // @akili-spec changes/prms-auto-sync R-PAS-002 / R-PAS-004
    describe('PRMS auto-sync after approval', () => {
      const stageTransition = (toStatusId: number) => {
        mockResultFindOne.mockResolvedValue({
          result_id: 1,
          indicator_id: 1,
          result_status_id: 5,
          result_official_code: 4321,
          report_year_id: 2025,
        });
        mockWorkflowFindOne.mockResolvedValue({
          from_status_id: 5,
          to_status_id: toStatusId,
          config: { actions: [] },
        });
      };
      const managerStub = () => {
        const repo = {
          insert: jest.fn().mockResolvedValue({
            identifiers: [{ submission_history_id: 10 }],
          }),
          findOne: jest.fn().mockResolvedValue({
            submission_history_id: 10,
            created_at: new Date(),
          }),
          update: jest.fn().mockResolvedValue(undefined),
        };
        return { getRepository: jest.fn().mockReturnValue(repo) };
      };
      /** Deferred transaction: runs the callback now, resolves only on demand. */
      const deferTransaction = () => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => (release = resolve));
        mockTransaction.mockImplementation(async (cb) => {
          await cb(managerStub());
          await gate;
        });
        return release;
      };
      const flush = () => new Promise((resolve) => setImmediate(resolve));

      it('starts the trigger only after the transaction promise resolves', async () => {
        stageTransition(ResultStatusEnum.APPROVED);
        mockTriggerAfterCommit.mockResolvedValue(true);
        const release = deferTransaction();

        const pending = service.changeStatus(1, ResultStatusEnum.APPROVED, {
          submission_comment: 'ok',
        } as any);
        await flush();
        expect(mockTransaction).toHaveBeenCalledTimes(1);
        expect(mockTriggerAfterCommit).not.toHaveBeenCalled();

        release();
        await expect(pending).resolves.toEqual({ prms_sync_triggered: true });
        expect(mockTriggerAfterCommit).toHaveBeenCalledTimes(1);
      });

      it('passes the official code, report year and acting user id', async () => {
        stageTransition(ResultStatusEnum.APPROVED);
        mockTriggerAfterCommit.mockResolvedValue(true);
        mockTransaction.mockImplementation(async (cb) => cb(managerStub()));

        await service.changeStatus(1, ResultStatusEnum.APPROVED, {
          submission_comment: 'ok',
        } as any);

        expect(mockTriggerAfterCommit).toHaveBeenCalledWith({
          resultOfficialCode: 4321,
          year: 2025,
          actingUserId: 1,
        });
      });

      it('does not call the trigger for a non-Approved target and returns false', async () => {
        stageTransition(ResultStatusEnum.SUBMITTED);
        mockTransaction.mockImplementation(async (cb) => cb(managerStub()));

        await expect(
          service.changeStatus(1, ResultStatusEnum.SUBMITTED, {
            submission_comment: 'ok',
          } as any),
        ).resolves.toEqual({ prms_sync_triggered: false });
        expect(mockTriggerAfterCommit).not.toHaveBeenCalled();
      });

      it('returns false when the trigger resolves false', async () => {
        stageTransition(ResultStatusEnum.APPROVED);
        mockTriggerAfterCommit.mockResolvedValue(false);
        mockTransaction.mockImplementation(async (cb) => cb(managerStub()));

        await expect(
          service.changeStatus(1, ResultStatusEnum.APPROVED, {
            submission_comment: 'ok',
          } as any),
        ).resolves.toEqual({ prms_sync_triggered: false });
      });

      it('does not call the trigger when the transaction throws', async () => {
        stageTransition(ResultStatusEnum.APPROVED);
        mockTransaction.mockRejectedValue(new Error('rollback'));

        await expect(
          service.changeStatus(1, ResultStatusEnum.APPROVED, {
            submission_comment: 'ok',
          } as any),
        ).rejects.toThrow('rollback');
        expect(mockTriggerAfterCommit).not.toHaveBeenCalled();
      });
    });

    // @sdd-spec docs/specs/results-center/external-results-readonly-view — R-RC-012
    it('should throw ConflictException for a non-STAR (external) result and never start the transaction', async () => {
      mockResultFindOne.mockResolvedValue({
        result_id: 1,
        indicator_id: 1,
        result_status_id: 1,
        platform_code: 'TIP',
      });

      await expect(
        service.changeStatus(1, 2, { submission_comment: 'test' } as any),
      ).rejects.toThrow(ConflictException);

      expect(mockWorkflowFindOne).not.toHaveBeenCalled();
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    // @sdd-spec docs/specs/results-center/external-results-readonly-view — R-RC-012 AC.3
    //
    // Closes a coverage gap: prior tests only asserted the exception TYPE
    // (ConflictException), never its description — so a rewording that
    // accidentally collided with, or reused, the locked PRMS bilateral 409
    // string ('Result is PRMS-sourced; bilateral alignment is read-only in
    // STAR', asserted in bilateral.service.sourceReadOnlyGate.spec.ts) would
    // have passed silently. Assert the exact wording and its distinctness.
    it.each(['TIP', 'PRMS', 'AICCRA'])(
      'uses a clear, accurate 409 description for a %s-sourced result that does not collide with the locked PRMS bilateral-alignment string',
      async (platformCode) => {
        mockResultFindOne.mockResolvedValue({
          result_id: 1,
          indicator_id: 1,
          result_status_id: 1,
          platform_code: platformCode,
        });

        let thrown: ConflictException | undefined;
        try {
          await service.changeStatus(1, 2, {
            submission_comment: 'test',
          } as any);
        } catch (err) {
          thrown = err as ConflictException;
        }

        expect(thrown).toBeInstanceOf(ConflictException);
        expect(thrown!.message).toBe(
          'Status changes are not permitted for results synced from an external platform',
        );
        expect(thrown!.message).not.toBe(
          'Result is PRMS-sourced; bilateral alignment is read-only in STAR',
        );
      },
    );

    it('should proceed (not throw ConflictException) for a STAR-platform_code result', async () => {
      const mockResult = {
        result_id: 1,
        indicator_id: 1,
        result_status_id: 1,
        platform_code: 'STAR',
      };
      const mockTransition: Partial<ResultStatusWorkflow> = {
        from_status_id: 1,
        to_status_id: 2,
        config: { actions: [] },
      };
      mockResultFindOne.mockResolvedValue(mockResult);
      mockWorkflowFindOne.mockResolvedValue(mockTransition);

      const mockInsertResult = { identifiers: [{ submission_history_id: 10 }] };
      const mockHistoryEntry = {
        submission_history_id: 10,
        created_at: new Date(),
      };
      const mockManagerRepo = {
        insert: jest.fn().mockResolvedValue(mockInsertResult),
        findOne: jest.fn().mockResolvedValue(mockHistoryEntry),
        update: jest.fn().mockResolvedValue(undefined),
      };
      mockTransaction.mockImplementation(async (cb) => {
        return cb({
          getRepository: jest.fn().mockReturnValue(mockManagerRepo),
        });
      });

      await expect(
        service.changeStatus(1, 2, { submission_comment: 'approved' } as any),
      ).resolves.not.toThrow();

      expect(mockTransaction).toHaveBeenCalled();
    });
  });
});
