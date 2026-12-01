import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InstitutionalKpiYearPerson } from '../entities/institutional-kpi-year-person.entity';

@Injectable()
export class InstitutionalKpiYearPersonRepository extends Repository<InstitutionalKpiYearPerson> {
  constructor(dataSource: DataSource) {
    super(InstitutionalKpiYearPerson, dataSource.createEntityManager());
  }
}
