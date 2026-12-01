import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InstitutionalKpiYearUnit } from '../entities/institutional-kpi-year-unit.entity';

@Injectable()
export class InstitutionalKpiYearUnitRepository extends Repository<InstitutionalKpiYearUnit> {
  constructor(dataSource: DataSource) {
    super(InstitutionalKpiYearUnit, dataSource.createEntityManager());
  }
}
