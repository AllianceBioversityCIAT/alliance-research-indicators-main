import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InstitutionalKpi } from '../entities/institutional-kpi.entity';

@Injectable()
export class InstitutionalKpiRepository extends Repository<InstitutionalKpi> {
  constructor(dataSource: DataSource) {
    super(InstitutionalKpi, dataSource.createEntityManager());
  }
}
