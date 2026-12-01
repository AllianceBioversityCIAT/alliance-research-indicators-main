// @akili-spec institutional-performance/institutional-indicators (T-03, R-KPI-003)
import { In, Repository } from 'typeorm';
import { ControlListValue } from './entities/control-list-value.entity';
import { ControlListValuePortfolioRepository } from './repositories/control-list-value-portfolio.repository';
import { Portfolio } from '../portfolios/entities/portfolio.entity';
import {
  ControlListMetadata,
  ControlListValueResponse,
} from './control-lists.types';

// R-CLG-009 "Applies to" of one value, as the reads expose it (see
// `ControlListValueResponse`). A value with no entry in the batch map has no
// link rows, i.e. it applies to every portfolio.
export interface ValueAppliesTo {
  appliesTo: number[];
  appliesToAll: boolean;
}

export const APPLIES_TO_ALL: ValueAppliesTo = {
  appliesTo: [],
  appliesToAll: true,
};

/**
 * Single mapping of a value entity to its client-facing shape, shared by the
 * request-scoped `ControlListsService` and the singleton
 * `ControlListMetadataService` so the by-key and admin reads cannot drift
 * (design.md 5.7). `metadata` is `{}` for a list without attributes.
 */
export function mapControlListValue(
  value: ControlListValue,
  inUse = 0,
  appliesTo: ValueAppliesTo = APPLIES_TO_ALL,
  metadata: ControlListMetadata = {},
): ControlListValueResponse {
  return {
    id: value.id,
    listId: value.list_id,
    code: value.code,
    value: value.value,
    description: value.description ?? null,
    displayOrder: value.display_order,
    isActive: value.is_active,
    inUse,
    // Copied so the shared default is never handed out by reference.
    appliesTo: [...appliesTo.appliesTo],
    appliesToAll: appliesTo.appliesToAll,
    metadata: { ...metadata },
  };
}

/**
 * R-CLG-009: the "Applies to" set of each value id, in two batch reads. Links
 * to a deactivated portfolio are hidden (D-CLG-14); a value absent from the
 * returned map has no link rows at all.
 */
export async function loadValuesAppliesTo(
  linkRepository: Pick<ControlListValuePortfolioRepository, 'find'>,
  portfolioRepository: Pick<Repository<Portfolio>, 'find'>,
  valueIds: number[],
): Promise<Map<number, ValueAppliesTo>> {
  const result = new Map<number, ValueAppliesTo>();
  if (valueIds.length === 0) {
    return result;
  }

  const links = await linkRepository.find({
    where: { value_id: In(valueIds) },
  });
  if (links.length === 0) {
    return result;
  }

  const linkedPortfolioIds = [
    ...new Set(links.map((link) => Number(link.portfolio_id))),
  ];
  const active = await portfolioRepository.find({
    where: { id: In(linkedPortfolioIds), is_active: true },
    select: { id: true },
  });
  const activeIds = new Set(active.map((portfolio) => Number(portfolio.id)));

  for (const link of links) {
    const valueId = Number(link.value_id);
    const entry = result.get(valueId) ?? {
      appliesTo: [],
      appliesToAll: false,
    };
    const portfolioId = Number(link.portfolio_id);
    if (activeIds.has(portfolioId)) {
      entry.appliesTo.push(portfolioId);
    }
    result.set(valueId, entry);
  }
  for (const entry of result.values()) {
    entry.appliesTo.sort((a, b) => a - b);
  }
  return result;
}
