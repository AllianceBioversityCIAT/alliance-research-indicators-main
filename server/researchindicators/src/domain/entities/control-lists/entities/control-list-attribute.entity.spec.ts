import { getMetadataArgsStorage } from 'typeorm';
import {
  ControlListAttribute,
  ControlListAttributeDataType,
} from './control-list-attribute.entity';
import { ControlListValueAttribute } from './control-list-value-attribute.entity';
import { readFileSync } from 'fs';
import { join } from 'path';

const columns = (target: unknown) =>
  getMetadataArgsStorage().columns.filter((c) => c.target === target);
const column = (target: unknown, name: string) =>
  columns(target).find((c) => c.propertyName === name);

describe('ControlListAttribute entity metadata', () => {
  it('maps the table name', () => {
    const table = getMetadataArgsStorage().tables.find(
      (t) => t.target === ControlListAttribute,
    );
    expect(table?.name).toBe('control_list_attributes');
  });

  it('maps every design 3.2 column with its type and size', () => {
    const opts = (n: string) => column(ControlListAttribute, n)?.options;
    expect(opts('list_id')?.type).toBe('bigint');
    expect(opts('attr_key')).toMatchObject({ type: 'varchar', length: 50 });
    expect(opts('name')).toMatchObject({ type: 'varchar', length: 150 });
    expect(opts('description')).toMatchObject({
      type: 'varchar',
      length: 500,
      nullable: true,
    });
    expect(opts('choices')).toMatchObject({ type: 'json', nullable: true });
    for (const n of ['min_value', 'max_value']) {
      expect(opts(n)).toMatchObject({
        type: 'decimal',
        precision: 18,
        scale: 4,
        nullable: true,
      });
    }
    expect(opts('default_value')).toMatchObject({
      type: 'varchar',
      length: 500,
      nullable: true,
    });
    expect(opts('is_required')?.default).toBe(false);
    expect(opts('is_system')?.default).toBe(false);
    expect(opts('display_order')).toMatchObject({ type: 'int', default: 0 });
  });

  it('declares data_type as the four-value enum', () => {
    const opts = column(ControlListAttribute, 'data_type')?.options;
    expect(opts?.type).toBe('enum');
    expect(Object.values(ControlListAttributeDataType)).toEqual([
      'BOOLEAN',
      'NUMBER',
      'TEXT',
      'CHOICE',
    ]);
    expect(opts?.enum).toBe(ControlListAttributeDataType);
  });

  it('declares unique index uq_cla_list_key on (list_id, attr_key) in entity metadata', () => {
    const idx = getMetadataArgsStorage().indices.find(
      (i) => i.target === ControlListAttribute && i.name === 'uq_cla_list_key',
    );
    expect(idx).toBeDefined();
    expect(idx?.unique).toBe(true);
    expect(idx?.columns).toEqual(['list_id', 'attr_key']);
  });

  it('makes (list_id, attr_key) a unique index in the migration (uq_cla_list_key)', () => {
    const sql = readFileSync(
      join(
        __dirname,
        '../../../../db/migrations/1795100000000-createControlListAttributes.ts',
      ),
      'utf8',
    );
    expect(sql).toContain(
      'UNIQUE INDEX \\`uq_cla_list_key\\` (\\`list_id\\`, \\`attr_key\\`)',
    );
  });
});

describe('ControlListValueAttribute entity metadata', () => {
  it('maps the table name and the composite primary key', () => {
    const table = getMetadataArgsStorage().tables.find(
      (t) => t.target === ControlListValueAttribute,
    );
    expect(table?.name).toBe('control_list_value_attributes');
    const pks = columns(ControlListValueAttribute)
      .filter((c) => c.options.primary)
      .map((c) => c.propertyName)
      .sort();
    expect(pks).toEqual(['attribute_id', 'value_id']);
  });

  it('declares idx_clva_attribute on attribute_id', () => {
    const idx = getMetadataArgsStorage().indices.find(
      (i) =>
        i.target === ControlListValueAttribute &&
        i.name === 'idx_clva_attribute',
    );
    expect(idx?.columns).toEqual(['attribute_id']);
  });

  it('maps value as a nullable varchar(500)', () => {
    expect(column(ControlListValueAttribute, 'value')?.options).toMatchObject({
      type: 'varchar',
      length: 500,
      nullable: true,
    });
  });
});
