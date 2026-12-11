import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  AutomapperCoverageQueryDto,
  AutomapperRunRequestDto,
} from './automapper-run.dto';

// Same pipe options as the preview/apply handlers in automapper.controller.ts.
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

describe('Automapper request DTOs accept no fields', () => {
  it.each([
    ['body', AutomapperRunRequestDto],
    ['query', AutomapperCoverageQueryDto],
  ] as const)('%s: accepts an empty object', async (type, metatype) => {
    await expect(
      pipe.transform({}, { type, metatype }),
    ).resolves.toBeInstanceOf(metatype);
  });

  it.each([
    ['body', { resolved: [{ clarisaProjectId: 1 }] }, AutomapperRunRequestDto],
    ['body', { reporting_year: 2025 }, AutomapperRunRequestDto],
    ['body', { acceptsNoFields: 'x' }, AutomapperRunRequestDto],
    ['query', { year: '2025' }, AutomapperCoverageQueryDto],
    ['query', { acceptsNoFields: 'x' }, AutomapperCoverageQueryDto],
  ] as const)('%s: rejects %j', async (type, value, metatype) => {
    await expect(
      pipe.transform(value, { type, metatype }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
