// @akili-spec institutional-performance/kpi-reporting
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

/**
 * Domain errors of the KPI reporting path. Same shape as the child-4 helpers
 * (`institutional-kpis/kpi-errors.ts`): `GlobalExceptions` copies
 * `response.message` into the envelope's `errors`, so every helper builds
 * `{ message: { description, ... } }`.
 */

export const conflict = (
  description: string,
  extra: Record<string, unknown> = {},
) => new ConflictException({ message: { description, ...extra } });

export const badRequest = (
  description: string,
  extra: Record<string, unknown> = {},
) => new BadRequestException({ message: { description, ...extra } });

export const forbidden = (description: string) =>
  new ForbiddenException({ message: { description } });

export const notFound = (description: string) =>
  new NotFoundException({ message: { description } });
