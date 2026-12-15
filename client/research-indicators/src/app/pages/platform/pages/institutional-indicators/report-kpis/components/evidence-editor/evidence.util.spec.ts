import { emptyEvidence, evidenceDraftsOf, evidenceErrors, evidenceFields, isHttpUrl } from './evidence.util';

// @akili-spec institutional-performance/kpi-reporting T-23 — R-RPT-023. Fixtures include ftp:// (the disqualifier: a valid URL cannot show the error path).
describe('evidence.util (T-23)', () => {
  const stored = [
    { id: 11, url: 'https://example.org/a', label: 'A' },
    { id: 12, url: 'https://example.org/b', label: null }
  ];

  it('accepts http(s) with a host and refuses ftp, javascript, spaces and a bare word', () => {
    expect(isHttpUrl('https://example.org/x')).toBe(true);
    expect(isHttpUrl('http://example.org')).toBe(true);
    for (const bad of ['ftp://example.org/file', 'javascript:alert(1)', 'https://exa mple.org', 'example.org', ''])
      expect(isHttpUrl(bad)).toBe(false);
  });

  it('names the problem per draft and leaves stored links alone', () => {
    const errors = evidenceErrors([
      ...evidenceDraftsOf(stored),
      { id: null, url: 'ftp://example.org/f', label: '' },
      { id: null, url: ' ', label: '' },
      { id: null, url: `https://example.org/${'a'.repeat(2048)}`, label: 'x'.repeat(256) }
    ]);
    expect(errors[0]).toEqual({});
    expect(errors[2].url).toContain('http:// or https://');
    expect(errors[3].url).toContain('Enter the link address');
    expect(errors[4]).toEqual({
      url: 'The link is longer than 2048 characters. Use a shorter link.',
      label: 'The label is longer than 255 characters. Shorten it.'
    });
  });

  it('sends nothing when untouched, else the whole list in display order, trimmed, stored links included; [] when emptied', () => {
    const drafts = evidenceDraftsOf(stored);
    expect(evidenceFields(drafts, stored)).toEqual({});
    expect(evidenceFields([drafts[1], { ...emptyEvidence(), url: ' https://x.org ', label: ' Tag ' }], stored)).toEqual({
      links: [
        { url: 'https://example.org/b', label: null },
        { url: 'https://x.org', label: 'Tag' }
      ]
    });
    expect(evidenceFields([], stored)).toEqual({ links: [] });
  });
});
