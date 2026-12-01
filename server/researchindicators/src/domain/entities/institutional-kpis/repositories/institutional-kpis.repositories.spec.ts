import { DataSource } from 'typeorm';
import { InstitutionalKpiChangeLogRepository } from './institutional-kpi-change-log.repository';
import { InstitutionalKpiRepository } from './institutional-kpi.repository';
import { InstitutionalKpiYearPersonRepository } from './institutional-kpi-year-person.repository';
import { InstitutionalKpiYearRepository } from './institutional-kpi-year.repository';
import { InstitutionalKpiYearSettingRepository } from './institutional-kpi-year-setting.repository';
import { InstitutionalKpiYearUnitRepository } from './institutional-kpi-year-unit.repository';

describe('Institutional KPI repositories', () => {
  const dataSource = {
    createEntityManager: jest.fn().mockReturnValue({}),
  } as unknown as DataSource;

  it.each([
    ['InstitutionalKpiRepository', InstitutionalKpiRepository],
    ['InstitutionalKpiYearRepository', InstitutionalKpiYearRepository],
    [
      'InstitutionalKpiYearPersonRepository',
      InstitutionalKpiYearPersonRepository,
    ],
    ['InstitutionalKpiYearUnitRepository', InstitutionalKpiYearUnitRepository],
    [
      'InstitutionalKpiChangeLogRepository',
      InstitutionalKpiChangeLogRepository,
    ],
    [
      'InstitutionalKpiYearSettingRepository',
      InstitutionalKpiYearSettingRepository,
    ],
  ])('%s builds from a DataSource', (_name, Repo) => {
    expect(new Repo(dataSource)).toBeInstanceOf(Repo);
  });
});
