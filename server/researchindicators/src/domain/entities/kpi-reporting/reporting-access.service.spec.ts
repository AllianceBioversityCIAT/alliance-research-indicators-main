// @akili-spec institutional-performance/kpi-reporting
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { ReportingAccessService } from './reporting-access.service';

/**
 * Role matrix for write capacity (kpi-reporting design 6, R-RPT-004 AC.1, B-22).
 * The org structure and the user row are stubbed, so this pins the service's OWN
 * decision (who counts as an editor, what capacity is returned). Which units a
 * carnet manages is SQL and is proven on the real database by
 * `test/kpi-reporting-access.integration-spec.ts`. No HTTP 403 here (T-10).
 */
describe('ReportingAccessService (role matrix)', () => {
  const UNIT = 41;
  const OTHER_UNIT = 42;
  const YEAR = 2026;

  const build = (opts: {
    carnet?: string | null;
    managed?: Array<{ id: number; code: string; acronym: string | null }>;
  }) => {
    const unitsManagedBy = jest.fn(async () => opts.managed ?? []);
    const findOne = jest.fn(async () => ({ carnet: opts.carnet ?? null }));
    const dataSource = { getRepository: () => ({ findOne }) };
    const service = new ReportingAccessService(
      dataSource as never,
      { unitsManagedBy } as never,
    );
    return { service, unitsManagedBy };
  };
  const user = (roles: number[]) => ({ sec_user_id: 7, roles });
  const member = [{ id: UNIT, code: 'ORG-41', acronym: 'BOF' }];

  it.each([
    ['SYSTEM_ADMIN', SecRolesEnum.SYSTEM_ADMIN],
    ['ODS_ADMIN', SecRolesEnum.ODS_ADMIN],
  ])(
    '%s writes any unit as Admin without being a member',
    async (_name, role) => {
      const { service } = build({ carnet: null });
      expect(await service.capacityFor(user([role]), OTHER_UNIT, YEAR)).toEqual(
        { allowed: true, capacity: 'Admin' },
      );
    },
  );

  it.each([
    ['CONTRIBUTOR', SecRolesEnum.CONTRIBUTOR],
    ['CENTER_ADMIN', SecRolesEnum.CENTER_ADMIN],
    ['MEL_REGIONAL_EXPERT', SecRolesEnum.MEL_REGIONAL_EXPERT],
    ['TECHNICAL_SUPPORT', SecRolesEnum.TECHNICAL_SUPPORT],
  ])(
    '%s gets no extra right on a unit it is not a member of',
    async (_n, role) => {
      const { service } = build({ carnet: 'C1', managed: member });
      expect(await service.capacityFor(user([role]), OTHER_UNIT, YEAR)).toEqual(
        {
          allowed: false,
          capacity: null,
        },
      );
    },
  );

  it('a member writes as the unit acronym', async () => {
    const { service } = build({ carnet: 'C1', managed: member });
    expect(
      await service.capacityFor(user([SecRolesEnum.CONTRIBUTOR]), UNIT, YEAR),
    ).toEqual({ allowed: true, capacity: 'BOF' });
  });

  it('falls back to the unit code when the covering version has no acronym', async () => {
    const { service } = build({
      carnet: 'C1',
      managed: [{ id: UNIT, code: 'ORG-41', acronym: null }],
    });
    expect(
      await service.capacityFor(user([SecRolesEnum.CONTRIBUTOR]), UNIT, YEAR),
    ).toEqual({ allowed: true, capacity: 'ORG-41' });
  });

  it('a user without a carnet or without roles writes nothing', async () => {
    const noCarnet = build({ carnet: null });
    expect(await noCarnet.service.capacityFor(user([]), UNIT, YEAR)).toEqual({
      allowed: false,
      capacity: null,
    });
    expect([...(await noCarnet.service.writableUnits(user([]), YEAR))]).toEqual(
      [],
    );
    expect(
      await noCarnet.service.capacityFor(
        { sec_user_id: 7 } as never,
        UNIT,
        YEAR,
      ),
    ).toEqual({ allowed: false, capacity: null });
  });

  it('writableUnits returns the managed unit ids as numbers', async () => {
    const { service } = build({
      carnet: 'C1',
      managed: [
        { id: 41, code: 'A', acronym: null },
        { id: 43, code: 'B', acronym: null },
      ],
    });
    expect([
      ...(await service.writableUnits(user([SecRolesEnum.CONTRIBUTOR]), YEAR)),
    ]).toEqual([41, 43]);
  });

  it('isEditor names both admin roles explicitly (B-22)', () => {
    const { service } = build({});
    expect(service.isEditor(user([SecRolesEnum.SYSTEM_ADMIN]))).toBe(true);
    expect(service.isEditor(user([SecRolesEnum.ODS_ADMIN]))).toBe(true);
    expect(service.isEditor(user([SecRolesEnum.CENTER_ADMIN]))).toBe(false);
    expect(service.isEditor({ sec_user_id: 1 } as never)).toBe(false);
  });
});
