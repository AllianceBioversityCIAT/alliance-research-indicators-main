export type KpiChangeAction =
  | 'seed'
  | 'create'
  | 'update'
  | 'move'
  | 'delete'
  | 'carry_forward'
  | 'deadline'
  | 'publish'
  | 'unpublish';

export enum KpiTargetMode {
  ORGANIZATION = 'ORGANIZATION',
  BY_UNIT = 'BY_UNIT',
}

export enum KpiPersonRole {
  OWNER = 'OWNER',
  CUSTODIAN = 'CUSTODIAN',
}

export enum KpiYearStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
}
