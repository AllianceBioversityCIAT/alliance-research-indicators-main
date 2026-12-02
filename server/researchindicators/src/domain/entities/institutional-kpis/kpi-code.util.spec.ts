// @akili-spec institutional-performance/institutional-indicators
import { formatKpiCode, parseKpiCode } from './kpi-code.util';

describe('kpi-code.util (R-KPI-005)', () => {
  it.each([
    [1, 'KPI-001'],
    [136, 'KPI-136'],
    [999, 'KPI-999'],
    [1000, 'KPI-1000'],
    [12345, 'KPI-12345'],
  ])('formats %i as %s', (n, code) => {
    expect(formatKpiCode(n)).toBe(code);
  });

  it.each([
    ['KPI-001', 1],
    ['KPI-1000', 1000],
    [' KPI-136 ', 136],
    ['kpi-1', null],
    ['KPI-', null],
    ['KPI-1a', null],
    ['2.1.1', null],
  ])('parses %j as %j', (code, n) => {
    expect(parseKpiCode(code)).toBe(n);
  });
});
