import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InstitutionalKpiYear } from '../entities/institutional-kpi-year.entity';

@Injectable()
export class InstitutionalKpiYearRepository extends Repository<InstitutionalKpiYear> {
  constructor(dataSource: DataSource) {
    super(InstitutionalKpiYear, dataSource.createEntityManager());
  }
}
