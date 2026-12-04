// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * Delegate addresses for the CC of a digest (R-PDS-006, DD-10). It reads
 * legacy tables only; it never touches the digest tables.
 */
@Injectable()
export class PiDigestRecipientsRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Emails of the active delegates of any active project of each PI, keyed by
   * the PI's carnet. A delegate on two projects of one PI appears once. A
   * revoked delegate, an inactive contract and an inactive STAR account are
   * excluded. A PI with no delegate has no entry.
   */
  async activeDelegateEmailsByCarnet(
    carnets: string[],
  ): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    if (carnets.length === 0) return result;
    const rows = (await this.dataSource.query(
      `SELECT DISTINCT ac.projectLeadId AS carnet, su.email AS email
      FROM pi_delegates pd
      INNER JOIN agresso_contracts ac
        ON ac.agreement_id = pd.project_id
      INNER JOIN sec_users su
        ON su.sec_user_id = pd.delegate_user_id
      WHERE pd.is_active = 1
        AND ac.is_active = 1
        AND su.is_active = 1
        AND ac.projectLeadId IN (?)
      ORDER BY ac.projectLeadId ASC, su.email ASC`,
      [carnets],
    )) as { carnet: string; email: string }[];
    for (const row of rows) {
      const emails = result.get(row.carnet) ?? [];
      emails.push(row.email);
      result.set(row.carnet, emails);
    }
    return result;
  }
}
