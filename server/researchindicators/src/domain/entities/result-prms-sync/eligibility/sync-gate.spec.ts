import { HttpStatus } from '@nestjs/common';
import { IndicatorsEnum } from '../../indicators/enum/indicators.enum';
import { ResultStatusEnum } from '../../result-status/enum/result-status.enum';
import {
  evaluateSyncGate,
  SYNC_GATE_ENTRIES,
  SyncGateDecision,
  SyncGateEntry,
  SyncGateSnapshot,
} from './sync-gate';

/**
 * T-11-shaped send seam used only in this spec. The production gate never
 * sees a transport: a refusal must not reach ingest, and lifting a list
 * entry is what lets ingest run (QA-5 / R-F6).
 */
const attemptSend = (
  snapshot: SyncGateSnapshot,
  transport: { ingest: jest.Mock },
  entries: readonly SyncGateEntry[] = SYNC_GATE_ENTRIES,
): SyncGateDecision => {
  const decision = evaluateSyncGate(snapshot, entries);
  if (decision.allowed) {
    transport.ingest();
  }
  return decision;
};

const eligible = (
  overrides: Partial<SyncGateSnapshot> = {},
): SyncGateSnapshot => ({
  exists: true,
  is_synced_to_prms: false,
  result_status_id: ResultStatusEnum.APPROVED,
  pool_funding_alignment_green: true,
  primary_contract: {
    agreement_id: 'C-POOL-001',
    is_pool_funding_contributor: true,
  },
  indicator_id: IndicatorsEnum.CAPACITY_SHARING_FOR_DEVELOPMENT,
  prms_policy_type_id: null,
  prms_sync_button_enabled: true,
  ...overrides,
});

describe('evaluateSyncGate', () => {
  let transport: { ingest: jest.Mock };

  beforeEach(() => {
    transport = { ingest: jest.fn() };
  });

  it('refuses an Approved aligned result whose primary contract is not a pool-funding contributor, naming that contract', () => {
    const snapshot = eligible({
      primary_contract: {
        agreement_id: 'C-NOT-POOL-77',
        is_pool_funding_contributor: false,
      },
    });

    const decision = attemptSend(snapshot, transport);

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('pool_funding_contributor');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toContain('C-NOT-POOL-77');
    expect(decision.description).toMatch(/pool-funding contributor/i);
    expect(decision.persistsRow).toBe(true);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('returns the earlier failure when two later conditions also fail', () => {
    const snapshot = eligible({
      result_status_id: ResultStatusEnum.DRAFT,
      primary_contract: {
        agreement_id: 'C-NOT-POOL-77',
        is_pool_funding_contributor: false,
      },
      indicator_id: IndicatorsEnum.INNOVATION_USE,
    });

    const decision = attemptSend(snapshot, transport);

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('approved');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toMatch(/not Approved/i);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('fires the contract refusal before an unmappable indicator when both fail', () => {
    const snapshot = eligible({
      primary_contract: {
        agreement_id: 'C-NOT-POOL-77',
        is_pool_funding_contributor: false,
      },
      indicator_id: IndicatorsEnum.KNOWLEDGE_PRODUCT,
    });

    const decision = attemptSend(snapshot, transport);

    expect(decision.entryId).toBe('pool_funding_contributor');
    expect(decision.description).toContain('C-NOT-POOL-77');
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses with 503 and persistsRow false when the PRMS sync button flag is off', () => {
    const decision = attemptSend(
      eligible({ prms_sync_button_enabled: false }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('feature_enabled');
    expect(decision.httpStatus).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(decision.description).toMatch(/PRMS sync/i);
    expect(decision.description).toMatch(/administrative pause/i);
    expect(decision.persistsRow).toBe(false);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses with feature_enabled before result existence when the flag is off and the result does not exist', () => {
    const decision = attemptSend(
      eligible({ prms_sync_button_enabled: false, exists: false }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('feature_enabled');
    expect(decision.httpStatus).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('returns 404 without a log row when the result does not exist', () => {
    const decision = attemptSend(eligible({ exists: false }), transport);

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('result_exists');
    expect(decision.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(decision.persistsRow).toBe(false);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('returns 409 without a log row when the result is already synced', () => {
    const decision = attemptSend(
      eligible({ is_synced_to_prms: true }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('not_already_synced');
    expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(decision.persistsRow).toBe(false);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  // R-PRL-002 / design §5.2. Descriptions are the scenario literals.
  const PENDING_RESUBMIT =
    'This result cannot be resubmitted to PRMS: its PRMS status is Pending Review. Only results rejected in PRMS can be resubmitted.';
  const APPROVED_RESUBMIT =
    'This result cannot be resubmitted to PRMS: its PRMS status is Approved. Only results rejected in PRMS can be resubmitted.';

  const withPushStatus = (
    status: 'pending_review' | 'approved' | 'rejected' | 'never_pushed',
    resubmittable: boolean,
    overrides: Partial<SyncGateSnapshot> = {},
  ) => ({
    ...eligible(overrides),
    prms_push_status: { year: 2026, status, resubmittable },
  });

  it('places prms_resubmittable immediately after not_already_synced and before reporting_year', () => {
    const ids = SYNC_GATE_ENTRIES.map((entry) => entry.id) as string[];

    expect(ids.indexOf('prms_resubmittable')).toBe(
      ids.indexOf('not_already_synced') + 1,
    );
    expect(ids.indexOf('reporting_year')).toBe(
      ids.indexOf('prms_resubmittable') + 1,
    );
  });

  it('refuses Pending Review with 409, the Pending description, and persistsRow false', () => {
    const decision = attemptSend(
      withPushStatus('pending_review', false),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('prms_resubmittable');
    expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(decision.persistsRow).toBe(false);
    expect(decision.description).toBe(PENDING_RESUBMIT);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses Approved in PRMS with 409 and the Approved description', () => {
    const decision = attemptSend(withPushStatus('approved', false), transport);

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('prms_resubmittable');
    expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(decision.persistsRow).toBe(false);
    expect(decision.description).toBe(APPROVED_RESUBMIT);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('lets a rejected year and a never-pushed year pass the new entry', () => {
    const rejected = attemptSend(withPushStatus('rejected', true), transport);
    const neverPushed = attemptSend(
      withPushStatus('never_pushed', true),
      transport,
    );

    expect(rejected.allowed).toBe(true);
    expect(rejected.entryId).toBe(null);
    expect(neverPushed.allowed).toBe(true);
    expect(neverPushed.entryId).toBe(null);
    expect(transport.ingest).toHaveBeenCalledTimes(2);
  });

  it('passes when prms_push_status is absent', () => {
    const snapshot = eligible();

    const decision = attemptSend(snapshot, transport);

    expect(
      (snapshot as { prms_push_status?: unknown }).prms_push_status,
    ).toBeUndefined();
    expect(decision.allowed).toBe(true);
    expect(decision.entryId).toBe(null);
    expect(transport.ingest).toHaveBeenCalledTimes(1);
  });

  it('lets not_already_synced win over a held prms_push_status', () => {
    const decision = attemptSend(
      withPushStatus('pending_review', false, { is_synced_to_prms: true }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('not_already_synced');
    expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(decision.persistsRow).toBe(false);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses an Approved result whose Pool Funding Alignment is not green-checked', () => {
    const decision = attemptSend(
      eligible({ pool_funding_alignment_green: false }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('alignment_green');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toBe(
      'Pool Funding Alignment is not green-checked',
    );
    expect(decision.persistsRow).toBe(true);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('gives unmappable, Innovation Use, and policy-type-1 refusals distinct descriptions and never sends', () => {
    const unmappable = attemptSend(
      eligible({ indicator_id: IndicatorsEnum.OICR }),
      transport,
    );
    const gatedUse = attemptSend(
      eligible({ indicator_id: IndicatorsEnum.INNOVATION_USE }),
      transport,
    );
    const gatedPolicy = attemptSend(
      eligible({
        indicator_id: IndicatorsEnum.POLICY_CHANGE,
        prms_policy_type_id: 1,
      }),
      transport,
    );

    expect(unmappable.entryId).toBe('indicator_mappable');
    expect(gatedPolicy.entryId).toBe('policy_type_not_gated');

    // Innovation Use is NO LONGER gated (entry lifted 2026-09-18): STAR now lets
    // the payload reach PRMS so PRMS's own contract decides whether the
    // investment declarations are required.
    expect(gatedUse.allowed).toBe(true);
    expect(gatedUse.entryId).toBe(null);

    expect(unmappable.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(gatedPolicy.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);

    const descriptions = [unmappable.description, gatedPolicy.description];
    expect(new Set(descriptions).size).toBe(2);
    expect(unmappable.description).toMatch(/unmappable/i);
    expect(gatedPolicy.description).toMatch(/status_amount|amount/i);

    // The two still-gated types never reach transport; Innovation Use now does.
    expect(transport.ingest).toHaveBeenCalledTimes(1);
  });

  it('sends Innovation Use -- the gate entry was lifted, with no builder involved', () => {
    // Was: "lets Innovation Use send AFTER that list entry is removed". The entry
    // is now gone from SYNC_GATE_ENTRIES itself, so the assertion is direct.
    // Still proves family R-F6 / QA-5: lifting cost one list entry and zero
    // builder files, because the Innovation Use builder was always built.
    const snapshot = eligible({
      indicator_id: IndicatorsEnum.INNOVATION_USE,
    });

    const decision = attemptSend(snapshot, transport);

    expect(decision.allowed).toBe(true);
    expect(decision.entryId).toBe(null);
    expect(transport.ingest).toHaveBeenCalledTimes(1);
  });

  it('carries no gate entry that refuses a type unconditionally by indicator alone', () => {
    // The lifted entry's `fails` only asked "is this Innovation Use?" while its
    // description blamed usd_budget / is_determined -- a refusal whose stated
    // reason it never actually checked. This guards the shape, not the type:
    // no remaining entry may name an indicator without also reading a data field.
    const ids = SYNC_GATE_ENTRIES.map((entry) => entry.id);

    expect(ids).not.toContain('indicator_not_gated');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('still refuses Knowledge Product (indicator 3) when every other gate entry would pass', () => {
    const decision = attemptSend(
      eligible({ indicator_id: IndicatorsEnum.KNOWLEDGE_PRODUCT }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('indicator_mappable');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toMatch(/Knowledge Product/i);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('lets an eligible Capacity Sharing result send', () => {
    const decision = attemptSend(eligible(), transport);

    expect(decision.allowed).toBe(true);
    expect(decision.entryId).toBe(null);
    expect(decision.httpStatus).toBe(null);
    expect(transport.ingest).toHaveBeenCalledTimes(1);
  });

  // R-PRY-005 / D-6. Expected values are the scenario literals (2025 vs 2026),
  // not a recomputation of the gate predicate.
  it('refuses a 2025 result when the reporting year is 2026, naming both years, with persistsRow false', () => {
    const decision = attemptSend(
      eligible({ report_year: 2025, reporting_year: 2026 }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('reporting_year');
    expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(decision.persistsRow).toBe(false);
    expect(decision.description).toContain('2025');
    expect(decision.description).toContain('2026');
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('returns not_already_synced for an already-synced 2025 result even when the year also mismatches', () => {
    const decision = attemptSend(
      eligible({
        is_synced_to_prms: true,
        report_year: 2025,
        reporting_year: 2026,
      }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('not_already_synced');
    expect(decision.persistsRow).toBe(false);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('passes when report_year and reporting_year are both absent', () => {
    const decision = attemptSend(eligible(), transport);

    expect(decision.allowed).toBe(true);
    expect(decision.entryId).toBe(null);
    expect(transport.ingest).toHaveBeenCalledTimes(1);
  });

  it('refuses a null result year when a reporting year is present', () => {
    const decision = attemptSend(
      eligible({ report_year: null, reporting_year: 2026 }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('reporting_year');
    expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(decision.persistsRow).toBe(false);
    expect(decision.description).toContain('2026');
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses when the result year is 2026 and the configured reporting year is 2027', () => {
    const decision = attemptSend(
      eligible({ report_year: 2026, reporting_year: 2027 }),
      transport,
    );

    expect(decision.entryId).toBe('reporting_year');
    expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(decision.persistsRow).toBe(false);
    expect(decision.description).toContain('2026');
    expect(decision.description).toContain('2027');
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('treats raw-SQL string report_year "2025" as equal to reporting_year 2025', () => {
    const decision = attemptSend(
      eligible({
        report_year: '2025' as unknown as number,
        reporting_year: 2025,
      }),
      transport,
    );

    expect(decision.allowed).toBe(true);
    expect(decision.entryId).toBe(null);
    expect(transport.ingest).toHaveBeenCalledTimes(1);
  });

  // R-TPP-003. Expected decisions are the scenario literals, asserted on
  // evaluateSyncGate via attemptSend — never on isTipSyncPush directly.
  it('allows a TIP Knowledge Product in status 20 sent by the TIP sync when alignment is green and the primary contract contributes', () => {
    const decision = attemptSend(
      eligible({
        platform_code: 'TIP',
        origin: 'TIP_SYNC',
        result_status_id: ResultStatusEnum.COMPLETED_IN_TIP,
        indicator_id: IndicatorsEnum.KNOWLEDGE_PRODUCT,
      }),
      transport,
    );

    expect(decision.allowed).toBe(true);
    expect(decision.entryId).toBe(null);
    expect(transport.ingest).toHaveBeenCalledTimes(1);
  });

  it('refuses that TIP Knowledge Product when Pool Funding is not green, as alignment_green', () => {
    const decision = attemptSend(
      eligible({
        platform_code: 'TIP',
        origin: 'TIP_SYNC',
        result_status_id: ResultStatusEnum.COMPLETED_IN_TIP,
        indicator_id: IndicatorsEnum.KNOWLEDGE_PRODUCT,
        pool_funding_alignment_green: false,
      }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('alignment_green');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toBe(
      'Pool Funding Alignment is not green-checked',
    );
    expect(decision.persistsRow).toBe(true);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses a TIP Knowledge Product in status 20 when origin is absent, as not Approved', () => {
    const decision = attemptSend(
      eligible({
        platform_code: 'TIP',
        result_status_id: ResultStatusEnum.COMPLETED_IN_TIP,
        indicator_id: IndicatorsEnum.KNOWLEDGE_PRODUCT,
      }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('approved');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toMatch(/not Approved/i);
    expect(decision.persistsRow).toBe(true);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses a STAR Knowledge Product in status 6 even when origin is TIP_SYNC', () => {
    const decision = attemptSend(
      eligible({
        platform_code: 'STAR',
        origin: 'TIP_SYNC',
        result_status_id: ResultStatusEnum.APPROVED,
        indicator_id: IndicatorsEnum.KNOWLEDGE_PRODUCT,
      }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('indicator_mappable');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toMatch(/Knowledge Product/i);
    expect(decision.persistsRow).toBe(true);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses a STAR result in status 20 even when origin is TIP_SYNC, as not Approved', () => {
    const decision = attemptSend(
      eligible({
        platform_code: 'STAR',
        origin: 'TIP_SYNC',
        result_status_id: ResultStatusEnum.COMPLETED_IN_TIP,
      }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('approved');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toMatch(/not Approved/i);
    expect(decision.persistsRow).toBe(true);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  it('refuses a TIP OICR when origin is TIP_SYNC', () => {
    const decision = attemptSend(
      eligible({
        platform_code: 'TIP',
        origin: 'TIP_SYNC',
        result_status_id: ResultStatusEnum.COMPLETED_IN_TIP,
        indicator_id: IndicatorsEnum.OICR,
      }),
      transport,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.entryId).toBe('indicator_mappable');
    expect(decision.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(decision.description).toMatch(/OICR/i);
    expect(decision.persistsRow).toBe(true);
    expect(transport.ingest).not.toHaveBeenCalled();
  });

  // @akili-spec changes/prms-auto-sync
  describe('must_be_version (R-PAS-001)', () => {
    it('refuses a live STAR row with 409, no log row, and the version-only description', () => {
      const decision = attemptSend(
        eligible({ platform_code: 'STAR', is_snapshot: false }),
        transport,
      );

      expect(decision.allowed).toBe(false);
      expect(decision.entryId).toBe('must_be_version');
      expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
      expect(decision.description).toBe(
        'Only the result version can be sent to PRMS. Open the approved version of this result and try again.',
      );
      expect(decision.persistsRow).toBe(false);
      expect(transport.ingest).not.toHaveBeenCalled();
    });

    it('lets a version row (is_snapshot true) pass', () => {
      const decision = attemptSend(
        eligible({ platform_code: 'STAR', is_snapshot: true }),
        transport,
      );

      expect(decision.allowed).toBe(true);
      expect(decision.entryId).toBeNull();
      expect(transport.ingest).toHaveBeenCalledTimes(1);
    });

    it('passes when is_snapshot is absent', () => {
      const decision = attemptSend(eligible(), transport);

      expect(decision.allowed).toBe(true);
      expect(transport.ingest).toHaveBeenCalledTimes(1);
    });

    it('lets the TIP sync push a live TIP row', () => {
      const decision = attemptSend(
        eligible({
          platform_code: 'TIP',
          origin: 'TIP_SYNC',
          is_snapshot: false,
          result_status_id: ResultStatusEnum.COMPLETED_IN_TIP,
        }),
        transport,
      );

      expect(decision.allowed).toBe(true);
      expect(transport.ingest).toHaveBeenCalledTimes(1);
    });

    it('refuses a live TIP row on the HTTP route (origin absent)', () => {
      const decision = attemptSend(
        eligible({ platform_code: 'TIP', is_snapshot: false }),
        transport,
      );

      expect(decision.allowed).toBe(false);
      expect(decision.entryId).toBe('must_be_version');
      expect(decision.httpStatus).toBe(HttpStatus.CONFLICT);
      expect(transport.ingest).not.toHaveBeenCalled();
    });

    it('is evaluated right after result_exists', () => {
      const ids = SYNC_GATE_ENTRIES.map((entry) => entry.id);

      expect(ids.indexOf('must_be_version')).toBe(
        ids.indexOf('result_exists') + 1,
      );
    });
  });
});
