// @akili-spec changes/kpi-reporting-year
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppConfig } from '../app-config/entities/app-config.entity';
import { AppConfigKey } from '../app-config/enum/app-config-key.enum';
import { LoggerUtil } from '../../shared/utils/logger.util';

// SINGLETON. Constructor takes DataSource and nothing else (do not inject the
// REQUEST-scoped AppConfigService). No cache (D-KRY-1): every resolve() reads
// the active KPI.REPORTING_YEAR row again. Unset or invalid -> warn + null.
// A failed query is NOT caught: it throws so a write never passes without a
// known year (D-KRY-8).
@Injectable()
export class KpiReportingYearResolver {
  private readonly logger = new LoggerUtil({
    name: KpiReportingYearResolver.name,
  });

  constructor(private readonly dataSource: DataSource) {}

  async resolve(): Promise<number | null> {
    const row = await this.dataSource.getRepository(AppConfig).findOne({
      where: { key: AppConfigKey.KPI_REPORTING_YEAR, is_active: true },
    });
    const raw = row?.simple_value ?? null;
    const trimmed = typeof raw === 'string' ? raw.trim() : '';

    if (/^\d{4}$/.test(trimmed)) {
      const year = Number(trimmed);
      if (year >= 2000 && year <= 2100) return year;
    }

    this.logger._warn(
      `Unusable app_config value for key "${AppConfigKey.KPI_REPORTING_YEAR}" raw=${JSON.stringify(
        raw,
      )}. KPI reporting year is unset.`,
    );
    return null;
  }
}
