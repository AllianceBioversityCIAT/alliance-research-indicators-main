import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InstitutionalKpiYearSetting } from '../entities/institutional-kpi-year-setting.entity';

@Injectable()
export class InstitutionalKpiYearSettingRepository extends Repository<InstitutionalKpiYearSetting> {
  constructor(dataSource: DataSource) {
    super(InstitutionalKpiYearSetting, dataSource.createEntityManager());
  }
}
