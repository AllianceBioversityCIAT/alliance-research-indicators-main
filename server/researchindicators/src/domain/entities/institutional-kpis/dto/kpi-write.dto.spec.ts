// @akili-spec institutional-performance/institutional-indicators
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';
import { CreateKpiDto } from './create-kpi.dto';
import { isKpiTargetNumber } from './kpi-target-number.decorator';
import { UpdateKpiDto } from './update-kpi.dto';

/** K4/K5 bodies through the pipe the controller installs (whitelist + forbidNonWhitelisted). */
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
const body = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
  type: 'body',
  metatype,
});
const minimal = {
  portfolioId: 2,
  year: 2026,
  indicatorElementId: 31,
  statement: ' Statement ',
};

describe('isKpiTargetNumber (T-06 review: never a 500)', () => {
  it.each([
    [0, true],
    [-3.5, true],
    [99999999999999.9, true],
    [1e14, false],
    [12.0001, true],
    [12.00001, false],
    [-0.00001, false],
    [1e-7, false],
    [-1e14, false],
    [NaN, false],
    [Infinity, false],
    ['12', false],
    [true, false],
    [{}, false],
  ])('%p -> %p', (value, expected) => {
    expect(isKpiTargetNumber(value)).toBe(expected);
  });
});

describe('K4 CreateKpiDto', () => {
  it('R-KPI-006: indicator and statement are enough; the statement is trimmed', async () => {
    const result = await pipe.transform(minimal, body(CreateKpiDto));
    expect(result.statement).toBe('Statement');
  });

  it.each(['statement', 'indicatorElementId', 'portfolioId', 'year'])(
    'R-KPI-006: missing %s is 400',
    async (key) => {
      const { [key]: _omit, ...rest } = minimal as Record<string, unknown>;
      await expect(
        pipe.transform(rest, body(CreateKpiDto)),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('R-KPI-006: a blank or 501-character statement is 400', async () => {
    for (const statement of ['   ', 'x'.repeat(501)]) {
      await expect(
        pipe.transform({ ...minimal, statement }, body(CreateKpiDto)),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(
      pipe.transform(
        { ...minimal, statement: 'x'.repeat(500) },
        body(CreateKpiDto),
      ),
    ).resolves.toBeDefined();
  });

  it.each([
    { id: 1 },
    { code: 'KPI-1' },
    { number: 3 },
    { rowVersion: 1 },
    { createdBy: 4 },
  ])('R-KPI-005: %j in the body is 400', async (extra) => {
    await expect(
      pipe.transform({ ...minimal, ...extra }, body(CreateKpiDto)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([true, 'abc', NaN, 1e14, '12'])(
    'T-06: target %p never passes',
    async (targetValue) => {
      await expect(
        pipe.transform({ ...minimal, targetValue }, body(CreateKpiDto)),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        pipe.transform(
          { ...minimal, units: [{ orgUnitId: 1, unitTarget: targetValue }] },
          body(CreateKpiDto),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('accepts a numeric or null target and unit target', async () => {
    const result = await pipe.transform(
      {
        ...minimal,
        targetValue: 12,
        units: [
          { orgUnitId: 1, unitTarget: null },
          { orgUnitId: 2, unitTarget: 4.5 },
        ],
      },
      body(CreateKpiDto),
    );
    expect(result.targetValue).toBe(12);
  });

  it.each(['targetMode', 'owners', 'custodians', 'units', 'jointReporting'])(
    'an explicit null %s is 400, never a 500 later',
    async (key) => {
      await expect(
        pipe.transform({ ...minimal, [key]: null }, body(CreateKpiDto)),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('more than 4 decimals is 400 on targetValue and on every unitTarget', async () => {
    await expect(
      pipe.transform({ ...minimal, targetValue: 12.00001 }, body(CreateKpiDto)),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { ...minimal, units: [{ orgUnitId: 1, unitTarget: 0.00001 }] },
        body(CreateKpiDto),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ ...minimal, targetValue: 12.0001 }, body(CreateKpiDto)),
    ).resolves.toBeDefined();
  });

  it('enforces the text limits', async () => {
    await expect(
      pipe.transform(
        { ...minimal, baseline: 'x'.repeat(101) },
        body(CreateKpiDto),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { ...minimal, comments: 'x'.repeat(2001) },
        body(CreateKpiDto),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { ...minimal, evidence: 'x'.repeat(501) },
        body(CreateKpiDto),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an unknown target mode', async () => {
    await expect(
      pipe.transform(
        { ...minimal, targetMode: 'BY_REGION' },
        body(CreateKpiDto),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('K5 UpdateKpiDto', () => {
  it.each(['targetMode', 'owners', 'custodians', 'units', 'jointReporting'])(
    'an explicit null %s is 400',
    async (key) => {
      await expect(
        pipe.transform({ rowVersion: 1, [key]: null }, body(UpdateKpiDto)),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('a target with 5 decimals is 400', async () => {
    await expect(
      pipe.transform(
        { rowVersion: 1, targetValue: 12.00001 },
        body(UpdateKpiDto),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires the row version (R-KPI-015)', async () => {
    await expect(
      pipe.transform({ statement: 'x' }, body(UpdateKpiDto)),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ rowVersion: 3 }, body(UpdateKpiDto)),
    ).resolves.toBeDefined();
  });

  it('cannot change the portfolio or the year; an Id is 400', async () => {
    for (const extra of [
      { portfolioId: 2 },
      { year: 2027 },
      { id: 4 },
      { code: 'KPI-2' },
    ]) {
      await expect(
        pipe.transform({ rowVersion: 1, ...extra }, body(UpdateKpiDto)),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('null clears optional values, but a statement cannot be null or blank', async () => {
    const ok = await pipe.transform(
      { rowVersion: 1, objectiveId: null, baseline: null, presentToSmt: null },
      body(UpdateKpiDto),
    );
    expect(ok.objectiveId).toBeNull();
    for (const bad of [
      { statement: null },
      { statement: '  ' },
      { indicatorElementId: null },
    ]) {
      await expect(
        pipe.transform({ rowVersion: 1, ...bad }, body(UpdateKpiDto)),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });
});
