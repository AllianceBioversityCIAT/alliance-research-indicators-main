import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InstitutionalKpiChangeLog } from '../entities/institutional-kpi-change-log.entity';

@Injectable()
export class InstitutionalKpiChangeLogRepository extends Repository<InstitutionalKpiChangeLog> {
  constructor(dataSource: DataSource) {
    super(InstitutionalKpiChangeLog, dataSource.createEntityManager());
  }
}
