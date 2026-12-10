// @akili-spec institutional-performance/kpi-reporting
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SecUserEntity } from '../users/entities/sec-user.entity';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { RequestUser } from '../../shared/global-dto/request-with-user.dto';
import { OrgStructureReadService } from '../organizational-structure/org-structure-read.service';
import { OrgManagedUnit } from '../organizational-structure/organizational-structure.types';

/** Capacity a write is made in: the unit's acronym, or `Admin` for an ODS editor. */
export const ADMIN_CAPACITY = 'Admin';

export interface WriteCapacity {
  allowed: boolean;
  /** `null` when not allowed. */
  capacity: string | null;
}

/**
 * Who may write a unit's report (kpi-reporting design 6, R-RPT-004). SINGLETON
 * on `DataSource` + `OrgStructureReadService`. NO cache (D-RPT-6, AC.3, K-016):
 * every call re-reads the carnet and the org structure, so a delegate removed
 * from the org structure loses access on the next call.
 *
 * This service decides membership and capacity only. Whether the unit
 * CONTRIBUTES to the KPI-year, the switch and the report status are the
 * caller's checks (design 6 caller table).
 */
@Injectable()
export class ReportingAccessService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly orgStructure: OrgStructureReadService,
  ) {}

  /** B-22: both admin roles are checked explicitly, `SYSTEM_ADMIN` included. */
  isEditor(user: RequestUser): boolean {
    const roles = user?.roles ?? [];
    return (
      roles.includes(SecRolesEnum.ODS_ADMIN) ||
      roles.includes(SecRolesEnum.SYSTEM_ADMIN)
    );
  }

  /**
   * The units `user` is a member of in the org-structure version covering
   * `year` (exact membership, by `sec_users.carnet`). A user without a carnet
   * writes nothing: the set is empty. Does NOT include the editors' write-any
   * right; see `capacityFor`.
   */
  async writableUnits(user: RequestUser, year: number): Promise<Set<number>> {
    const units = await this.managedUnits(user, year);
    return new Set(units.map((unit) => unit.id));
  }

  /**
   * Write capacity on unit `unitId` for KPI-year `kpiYear` (the org-structure
   * year is the reporting year). Editors write any unit as `Admin`; a unit
   * member writes as the unit's acronym (its code when the version has none).
   */
  async capacityFor(
    user: RequestUser,
    unitId: number,
    kpiYear: number,
  ): Promise<WriteCapacity> {
    if (this.isEditor(user)) {
      return { allowed: true, capacity: ADMIN_CAPACITY };
    }
    const unit = (await this.managedUnits(user, kpiYear)).find(
      (managed) => managed.id === Number(unitId),
    );
    if (!unit) return { allowed: false, capacity: null };
    return { allowed: true, capacity: unit.acronym ?? unit.code };
  }

  private async managedUnits(
    user: RequestUser,
    year: number,
  ): Promise<OrgManagedUnit[]> {
    const carnet = await this.carnetOf(user);
    return this.orgStructure.unitsManagedBy(carnet, year);
  }

  private async carnetOf(user: RequestUser): Promise<string | null> {
    if (user?.sec_user_id === undefined || user?.sec_user_id === null) {
      return null;
    }
    const row = await this.dataSource.getRepository(SecUserEntity).findOne({
      select: { sec_user_id: true, carnet: true },
      where: { sec_user_id: user.sec_user_id },
    });
    return row?.carnet ?? null;
  }
}
