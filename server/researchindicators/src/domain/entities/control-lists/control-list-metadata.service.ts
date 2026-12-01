// @akili-spec institutional-performance/institutional-indicators (T-02, R-KPI-001, R-KPI-002)
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, Repository } from 'typeorm';
import { ControlListRepository } from './repositories/control-list.repository';
import { ControlListValueRepository } from './repositories/control-list-value.repository';
import { ControlListValuePortfolioRepository } from './repositories/control-list-value-portfolio.repository';
import { ControlListUsageRegistry } from './control-list-usage.registry';
import { controlListNaturalCompare } from './control-list-natural-compare.util';
import {
  loadValuesAppliesTo,
  mapControlListValue,
} from './control-list-value.mapper';
import { Portfolio } from '../portfolios/entities/portfolio.entity';
import {
  ControlListAttribute,
  ControlListAttributeDataType,
} from './entities/control-list-attribute.entity';
import { ControlListValueAttribute } from './entities/control-list-value-attribute.entity';
import { CreateControlListAttributeDto } from './dto/create-control-list-attribute.dto';
import { UpdateControlListAttributeDto } from './dto/update-control-list-attribute.dto';
import {
  ControlListAttributeResponse,
  ControlListMetadata,
  ControlListValueResponse,
} from './control-lists.types';

const MYSQL_DUPLICATE_ENTRY_ERRNO = 1062;
const MAX_TEXT_LENGTH = 500;

type Scalar = boolean | number | string;
type DataType = ControlListAttributeDataType;

/** One row to upsert into `control_list_value_attributes`. */
export interface ResolvedMetadataRow {
  attributeId: number;
  value: string | null;
}

type CoercionShape = Pick<
  ControlListAttribute,
  'attr_key' | 'data_type' | 'choices' | 'min_value' | 'max_value'
>;

/**
 * Declares, validates and coerces typed value metadata (design.md section
 * 2.1, 3.2, 5.7). Singleton: repositories only, no `CurrentUserUtil`
 * (`ControlListsService` is request-scoped through it, P-32), so the audit
 * user is a parameter. Stored values are strings; this service is the only
 * place that turns them into typed values and back.
 */
@Injectable()
export class ControlListMetadataService {
  constructor(
    @InjectRepository(ControlListAttribute)
    private readonly attributeRepository: Repository<ControlListAttribute>,
    private readonly listRepository: ControlListRepository,
    private readonly valueRepository: ControlListValueRepository,
    private readonly dataSource: DataSource,
    // R-KPI-003: the by-key read needs the in-use sum and the Applies to set.
    // All three are singletons, so this service stays one (P-32).
    private readonly usageRegistry: ControlListUsageRegistry,
    private readonly linkRepository: ControlListValuePortfolioRepository,
    @InjectRepository(Portfolio)
    private readonly portfolioRepository: Repository<Portfolio>,
  ) {}

  // ---------------------------------------------------------------------
  // CL1 — GET /lists/:id/attributes
  // ---------------------------------------------------------------------
  async listAttributes(
    listId: number,
  ): Promise<ControlListAttributeResponse[]> {
    await this.findActiveListOrFail(listId);
    const attributes = await this.attributeRepository.find({
      where: { list_id: listId },
      order: { display_order: 'ASC', id: 'ASC' },
    });
    return attributes.map((attribute) => this.toResponse(attribute));
  }

  // ---------------------------------------------------------------------
  // CL2 — POST /lists/:id/attributes
  // ---------------------------------------------------------------------
  async createAttribute(
    listId: number,
    dto: CreateControlListAttributeDto,
    userId: number,
  ): Promise<ControlListAttributeResponse> {
    await this.findActiveListOrFail(listId);

    const existing = await this.attributeRepository.findOne({
      where: { list_id: listId, attr_key: dto.key },
    });
    if (existing) {
      this.throwDuplicateKey(dto.key);
    }

    const declaration = this.buildDeclaration(dto.key, {
      dataType: dto.dataType,
      choices: dto.choices,
      min: dto.min,
      max: dto.max,
      defaultValue: dto.defaultValue,
    });
    const isRequired = dto.isRequired ?? false;

    const valueCount = await this.valueRepository.count({
      where: { list_id: listId },
    });
    if (isRequired && declaration.default_value === null && valueCount > 0) {
      throw new BadRequestException(
        `Attribute "${dto.key}" is required and has no default, so it cannot be added to a list that already has values`,
      );
    }

    let savedId: number;
    try {
      savedId = await this.dataSource.transaction(async (manager) => {
        const saved = await manager.getRepository(ControlListAttribute).save({
          list_id: listId,
          attr_key: dto.key,
          name: dto.name,
          description: this.normalizeText(dto.description),
          data_type: dto.dataType,
          ...declaration,
          is_required: isRequired,
          is_system: false,
          display_order: dto.displayOrder ?? 0,
          created_by: userId,
        });
        if (declaration.default_value !== null && valueCount > 0) {
          await this.backfillDefault(
            manager,
            listId,
            Number(saved.id),
            declaration.default_value,
            userId,
          );
        }
        return Number(saved.id);
      });
    } catch (error) {
      if (this.isDuplicate(error)) {
        this.throwDuplicateKey(dto.key);
      }
      throw error;
    }

    return this.toResponse(
      await this.attributeRepository.findOne({ where: { id: savedId } }),
    );
  }

  // ---------------------------------------------------------------------
  // CL3 — PATCH /attributes/:id
  // ---------------------------------------------------------------------
  async updateAttribute(
    id: number,
    dto: UpdateControlListAttributeDto,
    userId: number,
  ): Promise<ControlListAttributeResponse> {
    const attribute = await this.findAttributeOrFail(id);

    // Key and type are immutable. On a system attribute the refusal is a 409
    // naming it (R-KPI-001 scenario *System attribute protected*); on any
    // other attribute it is a 400.
    if (dto.key !== undefined && dto.key !== attribute.attr_key) {
      this.refuseImmutable(attribute, 'key');
    }
    if (dto.dataType !== undefined && dto.dataType !== attribute.data_type) {
      this.refuseImmutable(attribute, 'data type');
    }

    if (attribute.is_system) {
      // The required flag is locked like min/max (R-KPI-001, amended
      // 2026-12-01); re-sending the stored value is a no-op.
      if (
        dto.isRequired !== undefined &&
        dto.isRequired !== Boolean(attribute.is_required)
      ) {
        this.throwSystemConflict(attribute, 'required flag is locked');
      }
      if (
        dto.min !== undefined &&
        !this.sameNumber(dto.min, attribute.min_value)
      ) {
        this.throwSystemConflict(attribute, 'minimum is locked');
      }
      if (
        dto.max !== undefined &&
        !this.sameNumber(dto.max, attribute.max_value)
      ) {
        this.throwSystemConflict(attribute, 'maximum is locked');
      }
      if (dto.choices !== undefined) {
        const kept = new Set(dto.choices);
        if ((attribute.choices ?? []).some((choice) => !kept.has(choice))) {
          this.throwSystemConflict(attribute, 'choices can only be added');
        }
      }
    }

    const declaration = this.buildDeclaration(attribute.attr_key, {
      dataType: attribute.data_type,
      choices: dto.choices !== undefined ? dto.choices : attribute.choices,
      min:
        dto.min !== undefined
          ? dto.min
          : this.toNumberOrNull(attribute.min_value),
      max:
        dto.max !== undefined
          ? dto.max
          : this.toNumberOrNull(attribute.max_value),
      defaultValue:
        dto.defaultValue !== undefined
          ? dto.defaultValue
          : this.toTyped(attribute, attribute.default_value ?? null),
    });
    const isRequired = dto.isRequired ?? attribute.is_required;

    // A required attribute must hold a value on every value of the list.
    const becomesRequired = isRequired && !attribute.is_required;
    if (isRequired && declaration.default_value === null) {
      const missing = await this.countValuesWithoutMetadata(
        attribute.list_id,
        id,
      );
      if (missing > 0) {
        throw new BadRequestException(
          `Attribute "${attribute.attr_key}" cannot be required without a default: ${missing} value(s) of the list have no value for it`,
        );
      }
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(ControlListAttribute).update(id, {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined
          ? { description: this.normalizeText(dto.description) }
          : {}),
        ...declaration,
        is_required: isRequired,
        ...(dto.displayOrder !== undefined
          ? { display_order: dto.displayOrder }
          : {}),
        updated_by: userId,
      });
      if (becomesRequired && declaration.default_value !== null) {
        await this.backfillDefault(
          manager,
          attribute.list_id,
          id,
          declaration.default_value,
          userId,
        );
      }
    });

    return this.toResponse(
      await this.attributeRepository.findOne({ where: { id } }),
    );
  }

  // ---------------------------------------------------------------------
  // CL4 — DELETE /attributes/:id
  // ---------------------------------------------------------------------
  async deleteAttribute(id: number): Promise<{ id: number }> {
    const attribute = await this.findAttributeOrFail(id);
    if (attribute.is_system) {
      this.throwSystemConflict(attribute, 'cannot be deleted');
    }
    // The stored values go with it (R-KPI-001); the FK would cascade, the
    // explicit delete keeps the rule readable in one transaction.
    await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(ControlListValueAttribute)
        .delete({ attribute_id: id });
      await manager.getRepository(ControlListAttribute).delete(id);
    });
    return { id };
  }

  // ---------------------------------------------------------------------
  // CL5 — value metadata: validate (before the write) and write (inside it)
  // ---------------------------------------------------------------------

  /**
   * Validates `metadata` against the list's declared attributes and returns
   * the rows to store. Every declared attribute is visited, and the FIRST
   * failure throws (errors are not aggregated): any wrong type,
   * out-of-bounds NUMBER, CHOICE outside its choices, missing required
   * attribute or undeclared key is a 400 naming that attribute.
   *
   * `create`: an omitted attribute takes its default (or none), and a
   * required one left without a value fails. `update`: an omitted attribute
   * keeps its stored value (no row), `null` clears a non-required one.
   */
  async resolveValueMetadata(
    listId: number,
    metadata: ControlListMetadata | null | undefined,
    mode: 'create' | 'update',
  ): Promise<ResolvedMetadataRow[]> {
    const attributes = await this.attributeRepository.find({
      where: { list_id: listId },
      order: { display_order: 'ASC', id: 'ASC' },
    });
    const input = metadata ?? {};

    const declared = new Set(attributes.map((attribute) => attribute.attr_key));
    for (const key of Object.keys(input)) {
      if (!declared.has(key)) {
        throw new BadRequestException(
          `Attribute "${key}" is not declared on this list`,
        );
      }
    }

    const rows: ResolvedMetadataRow[] = [];
    for (const attribute of attributes) {
      const provided = Object.prototype.hasOwnProperty.call(
        input,
        attribute.attr_key,
      );
      if (!provided) {
        if (mode === 'update') {
          continue;
        }
        const fallback = attribute.default_value ?? null;
        if (fallback === null && attribute.is_required) {
          throw this.requiredError(attribute);
        }
        rows.push({ attributeId: Number(attribute.id), value: fallback });
        continue;
      }
      const stored = this.coerceInput(attribute, input[attribute.attr_key]);
      if (stored === null && attribute.is_required) {
        throw this.requiredError(attribute);
      }
      rows.push({ attributeId: Number(attribute.id), value: stored });
    }
    return rows;
  }

  /**
   * Upserts the resolved rows on the CALLER's transaction manager, so the
   * value and its metadata commit or roll back together (R-KPI-002).
   */
  async writeValueMetadata(
    manager: EntityManager,
    valueId: number,
    rows: ResolvedMetadataRow[],
    userId: number,
  ): Promise<void> {
    for (const row of rows) {
      await manager.query(
        `INSERT INTO control_list_value_attributes (value_id, attribute_id, value, created_by)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(created_by), updated_at = CURRENT_TIMESTAMP(6)`,
        [valueId, row.attributeId, row.value, userId],
      );
    }
  }

  // ---------------------------------------------------------------------
  // CL6 — typed metadata on reads (R-KPI-003, design.md 5.7)
  // ---------------------------------------------------------------------

  /**
   * The by-key read: `GET /by-key/:listKey/values`. Same shape as that HTTP
   * response, `metadata` included. Ordered by display order, then natural
   * code order (R-CTL-006). With `portfolioId` it returns the values that
   * apply to ALL portfolios plus those linked to it (R-CLG-009); the portfolio
   * condition is ONE `Brackets` group so its `OR` can never widen the
   * surrounding `AND`s (KZ-017) - proven on real MySQL in
   * `test/control-lists-applies-to.integration-spec.ts`.
   */
  async getValuesByKey(
    listKey: string,
    opts: { activeOnly?: boolean; portfolioId?: number } = {},
  ): Promise<ControlListValueResponse[]> {
    const activeOnly = opts.activeOnly ?? true;
    const { portfolioId } = opts;

    // R-CLG-004: the key alone selects the list (it is unique module-wide).
    const list = await this.listRepository.findOne({
      where: { list_key: listKey, is_active: true },
    });
    if (!list) {
      throw new NotFoundException(`List "${listKey}" not found`);
    }

    if (portfolioId !== undefined) {
      const portfolio = await this.portfolioRepository.findOne({
        where: { id: portfolioId, is_active: true },
        select: { id: true },
      });
      if (!portfolio) {
        throw new NotFoundException(`Portfolio ${portfolioId} not found`);
      }
    }

    const query = this.valueRepository
      .createQueryBuilder('cv')
      .where('cv.list_id = :listId', { listId: list.id });
    if (activeOnly) {
      query.andWhere('cv.is_active = :isActive', { isActive: true });
    }
    if (portfolioId !== undefined) {
      query.andWhere(
        new Brackets((applies) => {
          applies
            .where(
              `NOT EXISTS (SELECT 1 FROM control_list_value_portfolios cvp WHERE cvp.value_id = cv.id)`,
            )
            .orWhere(
              `EXISTS (SELECT 1 FROM control_list_value_portfolios cvp WHERE cvp.value_id = cv.id AND cvp.portfolio_id = :portfolioId)`,
              { portfolioId },
            );
        }),
      );
    }
    const values = await query.getMany();

    const sorted = [...values].sort((a, b) => {
      if (a.display_order !== b.display_order) {
        return a.display_order - b.display_order;
      }
      return controlListNaturalCompare(a.code, b.code);
    });

    const sortedIds = sorted.map((value) => value.id);
    const counts = await this.usageRegistry.getInUseCounts(sortedIds);
    const appliesTo = await loadValuesAppliesTo(
      this.linkRepository,
      this.portfolioRepository,
      sortedIds,
    );
    const metadata = await this.loadMetadata(sortedIds);

    return sorted.map((value) =>
      mapControlListValue(
        value,
        counts.get(value.id) ?? 0,
        appliesTo.get(Number(value.id)),
        metadata.get(Number(value.id)),
      ),
    );
  }

  /**
   * `{ valueId -> { listKey, isActive, metadata } }` for the given value ids,
   * in ONE query per call (any number of ids, any number of lists). KPI rules
   * read only `metadata` (R-KPI-008); an unknown id has no entry.
   */
  async forValueIds(
    valueIds: number[],
  ): Promise<
    Map<
      number,
      { listKey: string; isActive: boolean; metadata: ControlListMetadata }
    >
  > {
    const result = new Map<
      number,
      { listKey: string; isActive: boolean; metadata: ControlListMetadata }
    >();
    if (valueIds.length === 0) {
      return result;
    }

    const placeholders = valueIds.map(() => '?').join(', ');
    const rows: Array<{
      value_id: string | number;
      list_key: string;
      is_active: number | boolean;
      attr_key: string | null;
      data_type: ControlListAttributeDataType | null;
      stored_value: string | null;
    }> = await this.dataSource.query(
      `SELECT v.id AS value_id, l.list_key AS list_key, v.is_active AS is_active,
              a.attr_key AS attr_key, a.data_type AS data_type, cva.value AS stored_value
         FROM control_list_values v
         JOIN control_lists l ON l.id = v.list_id
         LEFT JOIN control_list_attributes a ON a.list_id = v.list_id
         LEFT JOIN control_list_value_attributes cva
                ON cva.value_id = v.id AND cva.attribute_id = a.id
        WHERE v.id IN (${placeholders})`,
      valueIds,
    );

    for (const row of rows) {
      const id = Number(row.value_id);
      let entry = result.get(id);
      if (!entry) {
        entry = {
          listKey: row.list_key,
          isActive: Boolean(Number(row.is_active)),
          metadata: {},
        };
        result.set(id, entry);
      }
      if (row.attr_key !== null && row.data_type !== null) {
        entry.metadata[row.attr_key] = this.toTyped(
          { data_type: row.data_type },
          row.stored_value ?? null,
        );
      }
    }
    return result;
  }

  /** Metadata only, keyed by value id (a value of a list without attributes maps to `{}`). */
  async loadMetadata(
    valueIds: number[],
  ): Promise<Map<number, ControlListMetadata>> {
    const forIds = await this.forValueIds(valueIds);
    return new Map(
      [...forIds.entries()].map(([id, entry]) => [id, entry.metadata]),
    );
  }

  // ---------------------------------------------------------------------
  // Coercion (design.md section 3.2)
  // ---------------------------------------------------------------------

  /** Typed value of a stored string; `null` stays `null`. */
  toTyped(
    attribute: Pick<ControlListAttribute, 'data_type'>,
    stored: string | null,
  ): Scalar | null {
    if (stored === null || stored === undefined) {
      return null;
    }
    switch (attribute.data_type) {
      case ControlListAttributeDataType.BOOLEAN:
        return stored === 'true';
      case ControlListAttributeDataType.NUMBER:
        return Number(stored);
      default:
        return stored;
    }
  }

  /** Validates `raw` for `attribute` and returns the string to store. */
  private coerceInput(attribute: CoercionShape, raw: unknown): string | null {
    if (raw === null || raw === undefined) {
      return null;
    }
    const fail = (reason: string): never => {
      throw new BadRequestException(
        `Attribute "${attribute.attr_key}": ${reason}`,
      );
    };
    switch (attribute.data_type) {
      case ControlListAttributeDataType.BOOLEAN:
        if (typeof raw !== 'boolean') {
          fail('expected a boolean');
        }
        return String(raw);
      case ControlListAttributeDataType.NUMBER: {
        if (typeof raw !== 'number' || !Number.isFinite(raw)) {
          return fail('expected a finite number');
        }
        const min = this.toNumberOrNull(attribute.min_value);
        const max = this.toNumberOrNull(attribute.max_value);
        if (min !== null && raw < min) {
          fail(`${raw} is below the minimum ${min}`);
        }
        if (max !== null && raw > max) {
          fail(`${raw} is above the maximum ${max}`);
        }
        return String(raw);
      }
      case ControlListAttributeDataType.CHOICE:
        if (
          typeof raw !== 'string' ||
          !(attribute.choices ?? []).includes(raw)
        ) {
          fail(`expected one of ${JSON.stringify(attribute.choices ?? [])}`);
        }
        return raw as string;
      default: {
        if (typeof raw !== 'string') {
          return fail('expected a string');
        }
        const trimmed = raw.trim();
        if (trimmed.length > MAX_TEXT_LENGTH) {
          fail(`longer than ${MAX_TEXT_LENGTH} characters`);
        }
        return trimmed === '' ? null : trimmed;
      }
    }
  }

  /**
   * Validates an attribute declaration (choices only for CHOICE and then
   * non-empty, bounds only for NUMBER and ordered, default valid for the
   * type) and returns the columns to store.
   */
  private buildDeclaration(
    key: string,
    input: {
      dataType: DataType;
      choices?: string[] | null;
      min?: number | null;
      max?: number | null;
      defaultValue?: Scalar | null;
    },
  ): Pick<
    ControlListAttribute,
    'choices' | 'min_value' | 'max_value' | 'default_value'
  > {
    const fail = (reason: string): never => {
      throw new BadRequestException(`Attribute "${key}": ${reason}`);
    };
    const isChoice = input.dataType === ControlListAttributeDataType.CHOICE;
    const isNumber = input.dataType === ControlListAttributeDataType.NUMBER;
    const hasChoices = input.choices !== undefined && input.choices !== null;
    const hasMin = input.min !== undefined && input.min !== null;
    const hasMax = input.max !== undefined && input.max !== null;

    if (isChoice && (!hasChoices || input.choices.length === 0)) {
      fail('CHOICE requires a non-empty list of choices');
    }
    if (!isChoice && hasChoices) {
      fail('choices are only allowed for CHOICE');
    }
    if (!isNumber && (hasMin || hasMax)) {
      fail('minimum and maximum are only allowed for NUMBER');
    }
    if (hasMin && hasMax && input.min > input.max) {
      fail('minimum is greater than maximum');
    }

    const shape: CoercionShape = {
      attr_key: key,
      data_type: input.dataType,
      choices: isChoice ? input.choices : null,
      min_value: hasMin ? String(input.min) : null,
      max_value: hasMax ? String(input.max) : null,
    };
    return {
      choices: shape.choices,
      min_value: shape.min_value,
      max_value: shape.max_value,
      default_value: this.coerceInput(shape, input.defaultValue ?? null),
    };
  }

  // ---------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------

  // Gives every value of the list the default where it has no value yet. One
  // INSERT ... SELECT, on the caller's transaction.
  private async backfillDefault(
    manager: EntityManager,
    listId: number,
    attributeId: number,
    defaultValue: string,
    userId: number,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO control_list_value_attributes (value_id, attribute_id, value, created_by)
       SELECT v.id, ?, ?, ?
       FROM control_list_values v
       LEFT JOIN control_list_value_attributes a
         ON a.value_id = v.id AND a.attribute_id = ?
       WHERE v.list_id = ? AND a.value IS NULL
       ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(created_by), updated_at = CURRENT_TIMESTAMP(6)`,
      [attributeId, defaultValue, userId, attributeId, listId],
    );
  }

  private async countValuesWithoutMetadata(
    listId: number,
    attributeId: number,
  ): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT COUNT(*) AS missing
       FROM control_list_values v
       LEFT JOIN control_list_value_attributes a
         ON a.value_id = v.id AND a.attribute_id = ?
       WHERE v.list_id = ? AND a.value IS NULL`,
      [attributeId, listId],
    );
    return Number(row?.missing ?? 0);
  }

  private async findActiveListOrFail(id: number) {
    const list = await this.listRepository.findOne({
      where: { id, is_active: true },
    });
    if (!list) {
      throw new NotFoundException(`List ${id} not found`);
    }
    return list;
  }

  private async findAttributeOrFail(id: number): Promise<ControlListAttribute> {
    const attribute = await this.attributeRepository.findOne({ where: { id } });
    if (!attribute) {
      throw new NotFoundException(`Attribute ${id} not found`);
    }
    return attribute;
  }

  private toResponse(a: ControlListAttribute): ControlListAttributeResponse {
    return {
      id: Number(a.id),
      listId: Number(a.list_id),
      key: a.attr_key,
      name: a.name,
      description: a.description ?? null,
      dataType: a.data_type,
      choices: a.choices ?? null,
      min: this.toNumberOrNull(a.min_value),
      max: this.toNumberOrNull(a.max_value),
      isRequired: Boolean(a.is_required),
      defaultValue: this.toTyped(a, a.default_value ?? null),
      isSystem: Boolean(a.is_system),
      displayOrder: a.display_order,
    };
  }

  private toNumberOrNull(value: string | number | null | undefined) {
    return value === null || value === undefined ? null : Number(value);
  }

  private sameNumber(
    incoming: number | null,
    stored: string | null | undefined,
  ): boolean {
    return incoming === this.toNumberOrNull(stored);
  }

  private normalizeText(value: string | null | undefined) {
    if (value === undefined) {
      return undefined;
    }
    return value === null || value.trim() === '' ? null : value;
  }

  private requiredError(attribute: ControlListAttribute) {
    return new BadRequestException(
      `Attribute "${attribute.attr_key}" is required`,
    );
  }

  private isDuplicate(error: unknown): boolean {
    return (error as { errno?: number })?.errno === MYSQL_DUPLICATE_ENTRY_ERRNO;
  }

  private throwDuplicateKey(key: string): never {
    throw new ConflictException({
      message: {
        description: `An attribute with key "${key}" already exists on this list`,
        field: 'key',
      },
    });
  }

  private refuseImmutable(
    attribute: ControlListAttribute,
    what: 'key' | 'data type',
  ): never {
    if (attribute.is_system) {
      this.throwSystemConflict(attribute, `${what} cannot change`);
    }
    throw new BadRequestException(
      `Attribute "${attribute.attr_key}": the ${what} is immutable`,
    );
  }

  private throwSystemConflict(
    attribute: ControlListAttribute,
    reason: string,
  ): never {
    throw new ConflictException({
      message: {
        description: `System attribute "${attribute.attr_key}" is protected: ${reason}`,
      },
    });
  }
}
