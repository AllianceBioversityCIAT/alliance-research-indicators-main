import * as fs from 'fs';
import * as path from 'path';
import { PI_ACTIVITY_DIGEST_TEMPLATE_HTML } from '../../../../../db/migrations/1796050481943-insertPiActivityDigestTemplate';

/**
 * KZ-001 anti-drift gate (DC-3, DC-5).
 *
 * Production reads the `sec_template` row inserted by
 * `1796050481943-insertPiActivityDigestTemplate.ts`. This spec imports that
 * constant and compares it to the on-disk mirror, and pins the fixed copy
 * of R-PDE-002 and R-PDE-007 as exact substrings.
 */
describe('pi-activity-digest.html — byte-equality with the seeded migration literal', () => {
  const html = PI_ACTIVITY_DIGEST_TEMPLATE_HTML;

  it('is byte-identical to the HTML the migration inserts into sec_template', () => {
    const diskHtml = fs.readFileSync(
      path.join(__dirname, 'pi-activity-digest.html'),
      'utf8',
    );

    expect(diskHtml).toBe(html);
  });

  it('is under 65,535 bytes', () => {
    expect(Buffer.byteLength(html, 'utf8')).toBeLessThan(65535);
  });

  it('contains no code point above U+FFFF', () => {
    for (const char of html) {
      expect(char.codePointAt(0)).toBeLessThanOrEqual(0xffff);
    }
  });

  it('contains no triple-stash', () => {
    expect(html).not.toContain('{{{');
  });

  it('contains each fixed copy string of R-PDE-002 and R-PDE-007 verbatim', () => {
    expect(html).toContain('Hello,');
    expect(html).toContain(
      'This digest summarizes relevant reporting activity across the portfolio of projects under your responsibility since the previous update.',
    );
    expect(html).toContain('Portfolio Overview');
    expect(html).toContain('Action Required');
    expect(html).toContain('Activity Since Last Digest');
    expect(html).toContain('Projects with No Results Reported');
    expect(html).toContain('View Additional Details in STAR -');
    expect(html).toContain('Open STAR');
    expect(html).toContain(
      'This digest is shared with the Project PI and all reporting delegates to provide a consolidated view of reporting activity, approvals, delegate management changes, and synchronization status across the project portfolio.',
    );
    expect(html).toContain('Kind regards,');
    expect(html).toContain('STAR Reporting Team');
    expect(html).toContain(
      'There were no changes or pending tasks in your projects during this period.',
    );
  });

  it('does not mention Announcements', () => {
    expect(html).not.toContain('Announcements');
  });
});
