export interface ToastMessage {
  severity: 'success' | 'info' | 'warn' | 'warning' | 'error' | 'secondary' | 'contrast';
  summary: string;
  detail: string;
  /** Milliseconds before auto-close; overrides the global toast default when set. */
  life?: number;
}
