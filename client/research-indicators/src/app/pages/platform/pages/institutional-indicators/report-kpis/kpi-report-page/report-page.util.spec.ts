import { PageReport } from '@shared/interfaces/kpi-reporting.interface';
import { formatValue, reportErrorText, reportFormState, valueRuleError } from './report-page.util';

// @akili-spec institutional-performance/kpi-reporting T-15 — R-RPT-006 AC.1, R-RPT-007, design §8.1 (state per persona from flags).
const report = (over: Partial<PageReport> = {}): PageReport =>
  ({ id: 1, acronym: 'BOF', name: 'BOF', status: 'DRAFT', canEdit: true, isMine: true, ...over }) as PageReport;
const ctx = (over = {}) => ({ open: true, isEditor: false, reportingYear: 2026, ...over });

describe('report-page util', () => {
  it.each([
    [report(), 2026, ctx(), 'EDIT'],
    [report({ status: 'SUBMITTED' }), 2026, ctx(), 'SUBMITTED_MEMBER'],
    [report({ status: 'SUBMITTED' }), 2026, ctx({ isEditor: true }), 'ADMIN_EDIT'],
    [report(), 2026, ctx({ open: false }), 'CLOSED'],
    [report(), 2026, ctx({ open: false, isEditor: true }), 'ADMIN_EDIT'],
    [report({ canEdit: false }), 2025, ctx(), 'CLOSED'],
    [report({ canEdit: false, isMine: false }), 2026, ctx(), 'READ_ONLY']
  ])('state %#', (r, year, c, expected) => {
    expect(reportFormState(r, year, c)).toBe(expected);
  });

  it('applies the unit metadata rules', () => {
    const pct = { value_type: 'percent', min: 0, max: 100, decimals: 2 };
    expect(valueRuleError('100', pct)).toBeNull();
    expect(valueRuleError('101', pct)).toBe('Must be at most 100');
    expect(valueRuleError('-1', pct)).toBe('Must be at least 0');
    expect(valueRuleError('1.234', pct)).toBe('At most 2 decimals');
    expect(valueRuleError('1.5', { value_type: 'integer' })).toBe('Must be a whole number');
    expect(valueRuleError('2', { value_type: 'boolean' })).toBe('Choose Yes or No');
    expect(valueRuleError('', pct)).toBeNull();
  });

  it('formats values and error bodies', () => {
    expect(formatValue(null, null)).toBe('—');
    expect(formatValue(1, { value_type: 'boolean' })).toBe('Yes');
    expect(reportErrorText('plain')).toBe('plain');
    expect(reportErrorText(['a', 'b'])).toBe('a b');
    expect(reportErrorText(undefined)).toBe('The report could not be saved. Please try again.');
  });
});
