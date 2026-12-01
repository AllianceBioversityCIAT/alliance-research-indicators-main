// @akili-spec institutional-performance/institutional-indicators (T-02, R-KPI-001, R-KPI-002)
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';
import { CreateControlListAttributeDto } from './create-control-list-attribute.dto';
import { UpdateControlListAttributeDto } from './update-control-list-attribute.dto';
import { CreateControlListValueDto } from './create-control-list-value.dto';
import { UpdateControlListValueDto } from './update-control-list-value.dto';

// The exact pipe the controller installs on CL2, CL3 and the value writes.
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
const meta = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
  type: 'body',
  metatype,
});
const create = (body: unknown) =>
  pipe.transform(body, meta(CreateControlListAttributeDto));
const update = (body: unknown) =>
  pipe.transform(body, meta(UpdateControlListAttributeDto));

const valid = { key: 'decimals', name: 'Decimals', dataType: 'NUMBER' };

describe('CreateControlListAttributeDto (CL2)', () => {
  it('accepts a minimal valid body', async () => {
    await expect(create(valid)).resolves.toMatchObject(valid);
  });

  it('rejects is_system (and isSystem) with 400: only seed migrations set it', async () => {
    await expect(create({ ...valid, is_system: true })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(create({ ...valid, isSystem: true })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([
    ['uppercase key', { key: 'Decimals' }],
    ['key starting with a digit', { key: '1abc' }],
    ['one-character key', { key: 'a' }],
    ['51-character key', { key: 'a'.repeat(51) }],
    ['unknown data type', { dataType: 'DATE' }],
    ['empty name', { name: '' }],
    ['null choices', { choices: null }],
    ['empty choices', { choices: [] }],
    ['duplicate choices', { choices: ['a', 'a'] }],
    ['non-numeric min', { min: 'x' }],
  ])('rejects %s with 400', async (_d, patch) => {
    await expect(create({ ...valid, ...patch })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('UpdateControlListAttributeDto (CL3)', () => {
  it('accepts an empty body and nulls that clear description/min/max/default', async () => {
    await expect(update({})).resolves.toBeDefined();
    await expect(
      update({ description: null, min: null, max: null, defaultValue: null }),
    ).resolves.toBeDefined();
  });

  it.each([
    ['is_system', { is_system: true }],
    ['id', { id: 3 }],
    ['listId', { listId: 3 }],
    ['null name', { name: null }],
    ['null isRequired', { isRequired: null }],
    ['null choices', { choices: null }],
  ])('rejects %s with 400', async (_d, body) => {
    await expect(update(body)).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('value DTOs carry metadata (CL5)', () => {
  const createValue = (body: unknown) =>
    pipe.transform(body, meta(CreateControlListValueDto));
  const updateValue = (body: unknown) =>
    pipe.transform(body, meta(UpdateControlListValueDto));

  it('accept a metadata object and keep every key (whitelist does not strip it)', async () => {
    const metadata = { decimals: 1, label: null, allows_unit_targets: true };
    await expect(
      createValue({ value: 'Hours', metadata }),
    ).resolves.toMatchObject({ metadata });
    await expect(updateValue({ metadata })).resolves.toMatchObject({
      metadata,
    });
  });

  it.each([
    ['a string', 'x'],
    ['an array', [1]],
    ['null (update)', null],
  ])('rejects metadata as %s with 400', async (_d, metadata) => {
    await expect(updateValue({ metadata })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
