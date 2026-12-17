export type PrmsPushStatusValue = 'never_pushed' | 'pending_review' | 'approved' | 'rejected';

export interface PrmsPushStatus {
  year: number;
  status: PrmsPushStatusValue;
  resubmittable: boolean;
}

/** Subset of the server's `last_attempt` (sync log) that the sidebar reads. */
export interface PrmsSyncLastAttempt {
  outcome: string;
  created_at: string;
}

export interface PrmsPushStatusResponse {
  push_status: PrmsPushStatus;
  last_attempt?: PrmsSyncLastAttempt | null;
}
