import { EvidenceLink, EvidenceLinkInput } from '@shared/interfaces/kpi-reporting.interface';

// @akili-spec institutional-performance/kpi-reporting T-23 — R-RPT-023, R-RPT-024, design §2.2, §4 R3/R4 `links`.
// Pure helpers of the evidence links: the drafts, their input rules (the server's, mirrored) and the R3 / R4 fields. The server
// stays the judge (report-rules.ts `validateEvidence`); these rules only put the message at the field before the round trip.

export const EVIDENCE_URL_MAX = 2048;
export const EVIDENCE_LABEL_MAX = 255;
export const EVIDENCE_MAX_ITEMS = 10;

/** One link in the editor: `id` is the stored id, or null for a link typed in this visit. */
export interface EvidenceDraft {
  id: number | null;
  url: string;
  label: string;
}

export interface EvidenceErrors {
  url?: string;
  label?: string;
}

export const emptyEvidence = (): EvidenceDraft => ({ id: null, url: '', label: '' });

/** The stored links as drafts, in the order R2 returned them. */
export const evidenceDraftsOf = (evidence: readonly EvidenceLink[]): EvidenceDraft[] =>
  evidence.map(item => ({ id: item.id, url: item.url, label: item.label ?? '' }));

/** `http(s)` with a host and no whitespace; `ftp:` and `javascript:` are refused, as the server does. */
export function isHttpUrl(text: string): boolean {
  if (text === '' || /\s/.test(text)) return false;
  try {
    const url = new URL(text);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

/** Errors per draft, same order; each names the problem and what to do. Stored links were accepted by the server and are not judged again. */
export function evidenceErrors(drafts: readonly EvidenceDraft[]): EvidenceErrors[] {
  return drafts.map(draft => {
    const errors: EvidenceErrors = {};
    if (draft.id === null) {
      const url = draft.url.trim();
      if (url === '') errors.url = 'Enter the link address, for example https://example.org/report, or remove this link.';
      else if (url.length > EVIDENCE_URL_MAX) errors.url = `The link is longer than ${EVIDENCE_URL_MAX} characters. Use a shorter link.`;
      else if (!isHttpUrl(url)) errors.url = 'This is not a web link. Start it with http:// or https:// and do not use spaces.';
      if (draft.label.trim().length > EVIDENCE_LABEL_MAX) errors.label = `The label is longer than ${EVIDENCE_LABEL_MAX} characters. Shorten it.`;
    }
    return errors;
  });
}

export const hasEvidenceErrors = (errors: readonly EvidenceErrors[]): boolean => errors.some(error => Object.keys(error).length > 0);

export interface EvidenceFields {
  links?: EvidenceLinkInput[];
}

const inputOf = (draft: EvidenceDraft): EvidenceLinkInput => ({
  url: draft.url.trim(),
  label: draft.label.trim() === '' ? null : draft.label.trim()
});

/**
 * The evidence part of R3 / R4, only after `evidenceErrors` is clean: the WHOLE list in display order, stored links included (the sent
 * list replaces the stored one; `[]` removes all). An untouched list sends nothing, which the server reads as "unchanged".
 */
export function evidenceFields(drafts: readonly EvidenceDraft[], stored: readonly EvidenceLink[]): EvidenceFields {
  const links = drafts.map(inputOf);
  const same = links.length === stored.length && links.every((link, i) => link.url === stored[i].url && link.label === (stored[i].label ?? null));
  return same ? {} : { links };
}
