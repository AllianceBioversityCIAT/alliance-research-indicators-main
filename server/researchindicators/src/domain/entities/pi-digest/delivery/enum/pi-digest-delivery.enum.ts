// @akili-spec changes/pi-activity-digest/pi-digest-schedule

export enum PiDigestRunStatusEnum {
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  INTERRUPTED = 'INTERRUPTED',
}

export enum PiDigestLogStatusEnum {
  SENT = 'SENT',
  FAILED = 'FAILED',
}

export enum PiDigestEnvironmentEnum {
  PROD = 'PROD',
  TEST = 'TEST',
}
