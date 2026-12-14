// @akili-spec institutional-performance/kpi-reporting
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';
import { ReopenReportDto } from './reopen-report.dto';
import { REPORT_DESCRIPTION_MAX, SaveReportDto } from './save-report.dto';

/**
 * R3 / R4 / R5 bodies through the pipe the controller will install (whitelist +
 * forbidNonWhitelisted + transform), design 5.1 step 1: values are JSON numbers
 * with |x| < 1e14 and at most 4 decimals. Expected results are literals.
 */
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
const body = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
  type: 'body',
  metatype,
});

describe('SaveReportDto (R3 and R4 body)', () => {
  it.each([
    [{ rowVersion: null }],
    [{ rowVersion: 1 }],
    [{ rowVersion: 7, value: 0, description: 'text' }],
    [{ rowVersion: null, value: null, description: null }],
    [{ rowVersion: 2, value: 99999999999999 }],
    [{ rowVersion: 2, value: 12.3456 }],
    [{ rowVersion: 2, value: -3.5 }],
  ])('accepts %j', async (input) => {
    await expect(pipe.transform(input, body(SaveReportDto))).resolves.toEqual(
      input,
    );
  });

  it('refuses a description one character over the maximum with 400', async () => {
    await expect(
      pipe.transform(
        { rowVersion: 1, description: 'x'.repeat(REPORT_DESCRIPTION_MAX + 1) },
        body(SaveReportDto),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a description of exactly the maximum length', async () => {
    const input = {
      rowVersion: 2,
      description: 'x'.repeat(REPORT_DESCRIPTION_MAX),
    };
    await expect(
      pipe.transform(input, body(SaveReportDto)),
    ).resolves.toMatchObject({ rowVersion: 2 });
  });

  it.each([
    ['rowVersion missing', {}],
    ['rowVersion 0', { rowVersion: 0 }],
    ['rowVersion negative', { rowVersion: -1 }],
    ['rowVersion a string', { rowVersion: '1' }],
    ['rowVersion a decimal', { rowVersion: 1.5 }],
    ['value 5 decimals', { rowVersion: 1, value: 1.00001 }],
    ['value at 1e14', { rowVersion: 1, value: 1e14 }],
    ['value below -1e14', { rowVersion: 1, value: -1e14 }],
    ['value a string', { rowVersion: 1, value: '5' }],
    ['value a boolean', { rowVersion: 1, value: true }],
    ['value NaN', { rowVersion: 1, value: NaN }],
    ['value Infinity', { rowVersion: 1, value: Infinity }],
    ['description a number', { rowVersion: 1, description: 5 }],
    ['an unknown field (status)', { rowVersion: 1, status: 'SUBMITTED' }],
    ['an unknown field (id)', { rowVersion: 1, id: 4 }],
  ])('refuses %s with 400', async (_name, input) => {
    await expect(
      pipe.transform(input, body(SaveReportDto)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('ReopenReportDto (R5 body)', () => {
  it('accepts a version', async () => {
    await expect(
      pipe.transform({ rowVersion: 3 }, body(ReopenReportDto)),
    ).resolves.toEqual({ rowVersion: 3 });
  });

  it.each([
    ['missing', {}],
    [
      'null: a report that does not exist cannot be reopened',
      { rowVersion: null },
    ],
    ['zero', { rowVersion: 0 }],
    ['a string', { rowVersion: '3' }],
    ['with a value', { rowVersion: 3, value: 1 }],
  ])('refuses rowVersion %s with 400', async (_name, input) => {
    await expect(
      pipe.transform(input, body(ReopenReportDto)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
