import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

// @akili-spec institutional-performance/institutional-indicators T-16 — D-KPI-8 (client mirror tested on the same case table).
// `kpi-rules.cases.ts` is a COPY of the server's `kpi-rules.cases.ts`; only its import line differs (types come from
// `./kpi-rules.types` here, from the service there). The checksum covers everything after that import block, with
// whitespace and trailing commas ignored so a formatter cannot move it, and any change to a value or a case moves it.
// Two locks: the copy against a pinned hash (an edit of the copy goes red), and the copy against the server file
// (a server change that was not re-copied goes red). KZ-017: it cannot see a server case added in a file other than
// `kpi-rules.cases.ts`; the server spec owns that file's own completeness.

const PINNED_SHA256 = '1885b3ac31d39e66ffab38abf306021c122547bfd0950ee5e6670d870f726d56';
const SERVER_FILE = resolve(process.cwd(), '../../server/researchindicators/src/domain/entities/institutional-kpis/kpi-rules.cases.ts');
const CLIENT_FILE = resolve(__dirname, 'kpi-rules.cases.ts');

const IMPORT_BLOCK = /import type \{[^}]*\} from '[^']+';/;

const checksumOf = (source: string): string => {
  const body = source.replace(IMPORT_BLOCK, '');
  const normalized = body.replace(/\s+/g, '').replace(/,(?=[)\]}])/g, '');
  return createHash('sha256').update(normalized).digest('hex');
};

describe('kpi-rules.cases fixture copy (D-KPI-8)', () => {
  const client = readFileSync(CLIENT_FILE, 'utf8');

  it('has exactly one import block, the types one, so the checksum excludes nothing else', () => {
    expect(client.match(/import type/g)).toHaveLength(1);
    expect(client).toContain("from './kpi-rules.types';");
  });

  it('matches the pinned checksum of the case data', () => {
    expect(checksumOf(client)).toBe(PINNED_SHA256);
  });

  it('matches the server case table it was copied from', () => {
    expect(existsSync(SERVER_FILE)).toBe(true);
    expect(checksumOf(readFileSync(SERVER_FILE, 'utf8'))).toBe(checksumOf(client));
  });
});
