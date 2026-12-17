export interface PatchSubmitResult {
  comment?: string;
  resultCode: number;
  status: number;
  // prms-auto-sync: true when the transition started a background PRMS push. Optional: an old server omits it.
  prms_sync_triggered?: boolean;
}
export interface PatchSubmitResultLatest {
  oicr_internal_code?: string;
  mel_regional_expert?: string;
  sharepoint_link?: string;
  submission_comment?: string;
}