// @akili-spec changes/pi-activity-digest/pi-digest-email
import { Injectable } from '@nestjs/common';
import Handlebars from 'handlebars';
import { DataSource } from 'typeorm';
import { Template } from '../../../shared/auxiliar/template/entities/template.entity';
import { TemplateEnum } from '../../../shared/auxiliar/template/enum/template.enum';
import { AppConfig } from '../../../shared/utils/app-config.util';
import { LoggerUtil } from '../../../shared/utils/logger.util';
import { PiDigestPayloadDto } from '../dto/pi-digest-payload.dto';
import {
  PiDigestRenderException,
  PiDigestTemplateMissingException,
} from './pi-digest-email.errors';
import {
  buildPiDigestEmailView,
  PiDigestEmailView,
  resolveClientHost,
} from './pi-digest-email.view';

export interface PiDigestRenderedEmail {
  subject: string;
  html: string;
}

export type PiDigestRenderManyResult =
  | { carnet: string; ok: true; email: PiDigestRenderedEmail }
  | { carnet: string; ok: false; error: PiDigestRenderException };

type CompiledDigest = Handlebars.TemplateDelegate<PiDigestEmailView>;

/**
 * Stateless. `render` reads and compiles on every call.
 * `renderMany` resolves the host, then reads and compiles once per batch.
 * Nothing is stored on the instance (K-016).
 */
@Injectable()
export class PiDigestEmailRenderer {
  private readonly logger = new LoggerUtil({
    name: PiDigestEmailRenderer.name,
  });

  constructor(
    private readonly dataSource: DataSource,
    private readonly appConfig: AppConfig,
  ) {}

  async render(payload: PiDigestPayloadDto): Promise<PiDigestRenderedEmail> {
    const clientHost = resolveClientHost(this.appConfig.ARI_CLIENT_HOST);
    const compiled = await this.loadCompiled();
    try {
      return renderPayload(compiled, payload, clientHost);
    } catch (err) {
      rethrowRenderFailure(err);
    }
  }

  async renderMany(
    payloads: readonly PiDigestPayloadDto[],
  ): Promise<PiDigestRenderManyResult[]> {
    const clientHost = resolveClientHost(this.appConfig.ARI_CLIENT_HOST);
    const compiled = await this.loadCompiled();
    const results: PiDigestRenderManyResult[] = [];
    for (const payload of payloads) {
      try {
        results.push({
          carnet: payload.pi.carnet,
          ok: true,
          email: renderPayload(compiled, payload, clientHost),
        });
      } catch (err) {
        const error = asRenderException(err);
        this.logger._error(`carnet=${payload.pi.carnet}`);
        results.push({ carnet: payload.pi.carnet, ok: false, error });
      }
    }
    return results;
  }

  private async loadCompiled(): Promise<CompiledDigest> {
    const row = await this.dataSource.getRepository(Template).findOne({
      where: {
        name: TemplateEnum.PI_ACTIVITY_DIGEST,
        is_active: true,
      },
      order: { sec_template_id: 'DESC' },
    });
    if (row === null) {
      this.logger._error(
        `template missing name=${TemplateEnum.PI_ACTIVITY_DIGEST}`,
      );
      throw new PiDigestTemplateMissingException(
        TemplateEnum.PI_ACTIVITY_DIGEST,
      );
    }
    try {
      // compile() is lazy; parse() surfaces a malformed template at load.
      Handlebars.parse(row.template);
      return Handlebars.compile<PiDigestEmailView>(row.template, {
        strict: true,
      });
    } catch (err) {
      rethrowRenderFailure(err);
    }
  }
}

function renderPayload(
  compiled: CompiledDigest,
  payload: PiDigestPayloadDto,
  clientHost: string,
): PiDigestRenderedEmail {
  const view = buildPiDigestEmailView(payload, clientHost);
  return { subject: view.subject, html: compiled(view) };
}

function rethrowRenderFailure(err: unknown): never {
  throw asRenderException(err);
}

function asRenderException(err: unknown): PiDigestRenderException {
  if (err instanceof PiDigestRenderException) return err;
  return new PiDigestRenderException(causeMessage(err));
}

function causeMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
