// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { Injectable, NotFoundException } from '@nestjs/common';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { ReportingYearResolver } from '../../shared/utils/reporting-year.resolver';
import {
  assemblePiDigests,
  PiDigestAssemblerRows,
} from './assembler/pi-digest.assembler';
import { PiDigestPayloadDto } from './dto/pi-digest-payload.dto';
import { PiDigestPeriodBounds } from './period/pi-digest-period';
import {
  PiDigestRepository,
  PiDigestScope,
} from './repositories/pi-digest.repository';

/**
 * One aggregation call reads the reporting year once, runs the seven
 * scope-aware queries, then assembles. No current user and no per-PI loop.
 */
@Injectable()
export class PiDigestService {
  private readonly logger = new LoggerUtil({ name: PiDigestService.name });

  constructor(
    private readonly repository: PiDigestRepository,
    private readonly reportingYearResolver: ReportingYearResolver,
  ) {}

  async aggregateForPi(
    carnet: string,
    period: PiDigestPeriodBounds,
  ): Promise<PiDigestPayloadDto> {
    const reportingYear = await this.reportingYearResolver.resolve();
    const payloads = assemblePiDigests(
      await this.load({ kind: 'pi', carnet }, period, reportingYear),
      period,
      reportingYear,
    );
    const payload = payloads[0];
    if (!payload) {
      throw new NotFoundException('Carnet is not a PI');
    }
    return payload;
  }

  async aggregateAll(
    period: PiDigestPeriodBounds,
  ): Promise<PiDigestPayloadDto[]> {
    const started = Date.now();
    const reportingYear = await this.reportingYearResolver.resolve();
    const payloads = assemblePiDigests(
      await this.load({ kind: 'all' }, period, reportingYear),
      period,
      reportingYear,
    );
    this.logger._debug(
      `pi digest batch pi_count=${payloads.length} ms=${Date.now() - started}`,
    );
    return payloads;
  }

  private async load(
    scope: PiDigestScope,
    period: PiDigestPeriodBounds,
    reportingYear: number,
  ): Promise<PiDigestAssemblerRows> {
    const [
      portfolio,
      delegateHistory,
      statusEvents,
      tipCompletions,
      prmsAccepted,
      resultCounters,
      pending,
    ] = await Promise.all([
      this.repository.findPortfolio(scope, period),
      this.repository.findDelegateHistory(scope, period),
      this.repository.findStatusEvents(scope, period),
      this.repository.findTipCompletions(scope, period),
      this.repository.findPrmsAccepted(scope, period),
      this.repository.findResultCounters(scope, period, reportingYear),
      this.repository.findPending(scope),
    ]);
    return {
      portfolio,
      delegateHistory,
      statusEvents,
      tipCompletions,
      prmsAccepted,
      resultCounters,
      pending,
    };
  }
}
