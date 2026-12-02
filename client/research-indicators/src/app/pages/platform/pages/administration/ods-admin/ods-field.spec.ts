import { readFileSync } from 'fs';
import { join } from 'path';

// @akili-spec institutional-performance/strategy-framework FAIL-2.
// Each assertion reads one rule, cut at that rule's closing brace.
// A hex literal in either rule fails the match below.

const sheet = readFileSync(join(__dirname, 'ods-field.scss'), 'utf8');

const rule = (selector: string): string => {
  const start = sheet.indexOf(selector);
  return sheet.slice(start, sheet.indexOf('}', start) + 1);
};

describe('ods-field text colour', () => {
  it('paints select labels and readonly inputs with the grey-800 token', () => {
    const labels = rule('.p-select-label,');
    const readonly = rule('input.p-inputtext[readonly] {');

    expect(labels).toContain('color: var(--ac-grey-800)');
    expect(labels).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(labels.endsWith('}')).toBe(true);
    expect(readonly).toContain('color: var(--ac-grey-800)');
    expect(readonly).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(readonly.endsWith('}')).toBe(true);
  });
});
