// @akili-spec institutional-performance/institutional-indicators
import { isLockConflict } from './kpi-exception.filter';

/**
 * T-11 pointer 4: the lock-conflict predicate of the module filter. The wire
 * behaviour (409 / fixed 500 / HttpException pass-through) is asserted over
 * HTTP in `institutional-kpis.controller.spec.ts`; this pins the predicate's
 * shapes. What it cannot reach: a real MySQL 1213 or 1205 (needs two sessions
 * in a lock cycle or a held lock; the integration suites do not provoke one).
 */
describe('isLockConflict (T-11)', () => {
  it.each([
    ['errno 1213 on the error', { errno: 1213 }],
    ['code ER_LOCK_DEADLOCK on the error', { code: 'ER_LOCK_DEADLOCK' }],
    ['errno on a wrapped driverError', { driverError: { errno: 1213 } }],
    [
      'code on a wrapped driverError',
      { driverError: { code: 'ER_LOCK_DEADLOCK' } },
    ],
    ['errno 1205 (lock wait timeout) on the error', { errno: 1205 }],
    [
      'code ER_LOCK_WAIT_TIMEOUT on the error',
      { code: 'ER_LOCK_WAIT_TIMEOUT' },
    ],
    ['errno 1205 on a wrapped driverError', { driverError: { errno: 1205 } }],
    [
      'code ER_LOCK_WAIT_TIMEOUT on a wrapped driverError',
      { driverError: { code: 'ER_LOCK_WAIT_TIMEOUT' } },
    ],
  ])('is true for %s', (_label, error) => {
    expect(isLockConflict(error)).toBe(true);
  });

  it.each([
    ['a duplicate key (1062)', { errno: 1062, code: 'ER_DUP_ENTRY' }],
    ['a lock-table-full error (1206)', { errno: 1206 }],
    ['a plain Error', new Error('Deadlock found')],
    ['null', null],
    ['undefined', undefined],
    ['a string', 'ER_LOCK_DEADLOCK'],
  ])('is false for %s', (_label, error) => {
    expect(isLockConflict(error)).toBe(false);
  });
});
