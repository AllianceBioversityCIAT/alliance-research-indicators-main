// @akili-spec institutional-performance/kpi-reporting
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppConfig } from '../app-config/entities/app-config.entity';
import { AppConfigKey } from '../app-config/enum/app-config-key.enum';
import { LoggerUtil } from '../../shared/utils/logger.util';

// SINGLETON on DataSource (kpi-reporting design 3.4; same reasons as
// KpiReportingYearResolver). NO cache (K-016, DC-8): every isOpen() reads the
// active KPI.REPORTING_OPEN row again, so an edit in Configuration variables
// is in effect on the next call. 'true'/'false' case-insensitive and trimmed;
// a missing, inactive or unparseable row is closed (false) plus a warning
// (R-RPT-002 AC.3).
@Injectable()
export class ReportingSwitchResolver {
  private readonly logger = new LoggerUtil({
    name: ReportingSwitchResolver.name,
  });

  constructor(private readonly dataSource: DataSource) {}

  async isOpen(): Promise<boolean> {
    const row = await this.dataSource.getRepository(AppConfig).findOne({
      where: { key: AppConfigKey.KPI_REPORTING_OPEN, is_active: true },
    });
    const raw = row?.simple_value ?? null;
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';

    if (normalized === 'true') return true;
    if (normalized === 'false') return false;

    this.logger._warn(
      `Unusable app_config value for key "${AppConfigKey.KPI_REPORTING_OPEN}" raw=${JSON.stringify(
        raw,
      )}. KPI reporting is treated as closed.`,
    );
    return false;
  }
}
