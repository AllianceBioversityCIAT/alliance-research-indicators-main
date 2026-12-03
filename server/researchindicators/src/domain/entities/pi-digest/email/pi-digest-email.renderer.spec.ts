// @akili-spec changes/pi-activity-digest/pi-digest-email
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { PI_ACTIVITY_DIGEST_TEMPLATE_HTML } from '../../../../db/migrations/1796050481943-insertPiActivityDigestTemplate';
import { Template } from '../../../shared/auxiliar/template/entities/template.entity';
import { TemplateEnum } from '../../../shared/auxiliar/template/enum/template.enum';
import { AppConfig } from '../../../shared/utils/app-config.util';
import { LoggerUtil } from '../../../shared/utils/logger.util';
import { PiDigestPayloadDto } from '../dto/pi-digest-payload.dto';
import { PiDigestEventEnum } from '../enum/pi-digest-event.enum';
import {
  PiDigestEmailConfigException,
  PiDigestRenderException,
  PiDigestTemplateMissingException,
} from './pi-digest-email.errors';
import {
  PiDigestEmailRenderer,
  PiDigestRenderManyResult,
} from './pi-digest-email.renderer';

const HOST = 'https://star.example';

const OPENING =
  'This digest summarizes relevant reporting activity across the portfolio of projects under your responsibility since the previous update.';
const CLOSING =
  'This digest is shared with the Project PI and all reporting delegates to provide a consolidated view of reporting activity, approvals, delegate management changes, and synchronization status across the project portfolio.';
const NO_CHANGES =
  'There were no changes or pending tasks in your projects during this period.';

const ACTION_LINE =
  'Project STAR-9 | KP Awaiting Delegate Approval | <a href="https://star.example/result/STAR-100/general-information">View Result</a>';
const MANAGE_LINE =
  'Project G300 | No Reporting Delegate Assigned | <a href="https://star.example/my-pi-delegates">Manage Delegates</a>';
const BLOCK_1_LINE =
  'Project STAR-10 | KP Approved and Synchronized to PRMS | <a href="https://star.example/result/STAR-10/general-information">View Result</a>';
const BLOCK_2_LINE =
  'Project G232 | Grace Hopper Added as Reporting Delegate by Ada Lovelace';
const BLOCK_3_LINE = 'Project G100 | New Project Assigned: Bean Program';
const BLOCK_4_LINE =
  'Project G500 | OICR Approved | <a href="https://star.example/result/OICR-1/general-information">View OICR</a>';
const NO_RESULTS_LINE = 'Project G9 — Quiet Fields';
const OPEN_STAR = `<a href="${HOST}">Open STAR</a>`;
const RAW_USER_TEXT = 'R&D <script>alert(1)</script>';
const ESCAPED_USER_TEXT = 'R&amp;D &lt;script&gt;';

describe('PiDigestEmailRenderer', () => {
  const findOne = jest.fn();
  const getRepository = jest.fn().mockReturnValue({ findOne });
  const config: { ARI_CLIENT_HOST: string | undefined } = {
    ARI_CLIENT_HOST: HOST,
  };
  let renderer: PiDigestEmailRenderer;
  let errorLog: jest.SpyInstance;

  beforeEach(async () => {
    findOne.mockReset();
    getRepository.mockClear();
    findOne.mockResolvedValue({ template: PI_ACTIVITY_DIGEST_TEMPLATE_HTML });
    config.ARI_CLIENT_HOST = HOST;

    const moduleRef = await Test.createTestingModule({
      providers: [
        PiDigestEmailRenderer,
        { provide: DataSource, useValue: { getRepository } },
        { provide: AppConfig, useValue: config },
      ],
    }).compile();

    renderer = moduleRef.get(PiDigestEmailRenderer);
    errorLog = jest
      .spyOn(LoggerUtil.prototype, '_error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorLog.mockRestore();
  });

  it('renders a full digest from the seeded template', async () => {
    const { subject, html } = await renderer.render(fullPayload());

    expect(subject).toBe('STAR Portfolio Digest | 1-15 November 2026');
    expect(PI_ACTIVITY_DIGEST_TEMPLATE_HTML).not.toContain('{{{');
    indexesInOrder(html, [
      'Hello,',
      OPENING,
      'Portfolio Overview',
      'Projects covered: 8',
      'Projects with reporting activity: 5',
      'Projects with no results reported: 1',
      'New results reported: 12',
      'Results synchronized to PRMS: 4',
      'Delegate changes: 2',
      'Action Required',
      ACTION_LINE,
      MANAGE_LINE,
      'Activity Since Last Digest',
      BLOCK_1_LINE,
      BLOCK_2_LINE,
      BLOCK_3_LINE,
      BLOCK_4_LINE,
      'Projects with No Results Reported',
      NO_RESULTS_LINE,
      'View Additional Details in STAR -',
      OPEN_STAR,
      CLOSING,
      'Kind regards,',
      'STAR Reporting Team',
    ]);
    expect(html).not.toContain('Announcements');
    expect(html).not.toContain('delegates_per_project');
    expect(errorLog).not.toHaveBeenCalled();
    expect(getRepository).toHaveBeenCalledWith(Template);
    expect(findOne).toHaveBeenCalledWith({
      where: {
        name: TemplateEnum.PI_ACTIVITY_DIGEST,
        is_active: true,
      },
      order: { sec_template_id: 'DESC' },
    });
  });

  it('hides Action Required when pending is empty', async () => {
    const { html } = await renderer.render(emptyPendingPayload());

    expect(html).not.toContain('Action Required');
    expect(html).not.toMatch(/<ul[^>]*>\s*<\/ul>/);
    expect(html.match(/<ul/g)?.length).toBe(html.match(/<h2/g)?.length);
    expect(html.match(/<h2/g)?.length).toBe(3);
    indexesInOrder(html, [
      'Portfolio Overview',
      'Activity Since Last Digest',
      BLOCK_1_LINE,
      'Projects with No Results Reported',
      NO_RESULTS_LINE,
    ]);
  });

  it('renders only the overview and the no-changes line when there is no activity', async () => {
    const full = await renderer.render(fullPayload());
    const { subject, html } = await renderer.render(countsOnlyPayload());

    expect(subject).toBe(full.subject);
    expect(subject).toBe('STAR Portfolio Digest | 1-15 November 2026');
    expect(full.subject).toBe('STAR Portfolio Digest | 1-15 November 2026');
    expect(html).toContain('Portfolio Overview');
    expect(html).toContain(NO_CHANGES);
    expect(html).toContain(OPENING);
    expect(html).toContain(CLOSING);
    expect(html).toContain(OPEN_STAR);
    for (const heading of [
      'Action Required',
      'Activity Since Last Digest',
      'Projects with No Results Reported',
    ]) {
      expect(html).not.toContain(heading);
    }
    expect(html.indexOf('Portfolio Overview')).toBeLessThan(
      html.indexOf(NO_CHANGES),
    );
    expect(html).not.toContain('Awaiting Delegate Approval');
    expect(html).not.toContain('Quiet Fields');
  });

  it('escapes a project title that contains R&D <script>', async () => {
    expect(PI_ACTIVITY_DIGEST_TEMPLATE_HTML).not.toContain('{{{');

    const { html } = await renderer.render(escapingPayload());

    expect(html).toContain(ESCAPED_USER_TEXT);
    expect(html).toContain('New Project Assigned: R&amp;D &lt;script&gt;');
    expect(html).not.toMatch(/<script[\s>]/i);
  });

  it('renders link-less delegate, new-project and no-results lines in strict mode', async () => {
    const { html } = await renderer.render(linkLessPayload());

    expect(html).toContain(BLOCK_2_LINE);
    expect(html).toContain(BLOCK_3_LINE);
    expect(html).toContain(NO_RESULTS_LINE);
    expect(html).not.toContain(`${BLOCK_2_LINE} | <a`);
    expect(html).not.toContain(`${BLOCK_3_LINE} | <a`);
    expect(html).not.toContain(`${NO_RESULTS_LINE} | <a`);
  });

  it('names a missing template row', async () => {
    findOne.mockResolvedValue(null);

    const error = await renderer.render(basePayload()).then(
      () => {
        throw new Error('expected a missing template');
      },
      (err: unknown) => err,
    );

    expect(error).toBeInstanceOf(PiDigestTemplateMissingException);
    expect((error as Error).message).toBe(
      'Template missing: pi-activity-digest',
    );
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(String(errorLog.mock.calls[0][0])).toContain('pi-activity-digest');
  });

  it('names a strict-mode miss on {{unknownField}}', async () => {
    findOne.mockResolvedValue({ template: 'Hello {{unknownField}}' });

    await expect(renderer.render(basePayload())).rejects.toBeInstanceOf(
      PiDigestRenderException,
    );
    await expect(renderer.render(basePayload())).rejects.toThrow(
      /unknownField/,
    );
  });

  it('reads the template once per render call', async () => {
    await renderer.render(basePayload());
    await renderer.render(basePayload());

    expect(findOne).toHaveBeenCalledTimes(2);
  });

  it('reads the template once for a batch of three', async () => {
    const results = await renderer.renderMany([
      basePayload('PI-A'),
      basePayload('PI-B'),
      basePayload('PI-C'),
    ]);

    expect(findOne).toHaveBeenCalledTimes(1);
    expect(results.map((result) => result.ok)).toEqual([true, true, true]);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('keeps a rejected event inside one batch result', async () => {
    const results = await renderer.renderMany([
      basePayload('PI-A'),
      rejectedPayload(),
      basePayload('PI-C'),
    ]);

    expect(results.map((result) => result.ok)).toEqual([true, false, true]);
    expect(results.map((result) => result.carnet)).toEqual([
      'PI-A',
      'BAD',
      'PI-C',
    ]);
    const failed = results[1] as Extract<
      PiDigestRenderManyResult,
      { ok: false }
    >;
    expect(failed.ok).toBe(false);
    expect(failed.error).toBeInstanceOf(PiDigestRenderException);
    expect(failed.error.message).toBe('Unknown digest event: rejected');
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(String(errorLog.mock.calls[0][0])).toContain('BAD');
    expect(findOne).toHaveBeenCalledTimes(1);
  });

  it('renderMany rejects once with PiDigestRenderException for an unparsable template', async () => {
    findOne.mockResolvedValue({
      template: '<p>{{#if countsOnly}}open</p>',
    });
    const errors: unknown[] = [];
    let resolved: unknown;

    try {
      resolved = await renderer.renderMany([
        basePayload('PI-A'),
        basePayload('PI-B'),
        basePayload('PI-C'),
      ]);
    } catch (err) {
      errors.push(err);
    }

    expect(resolved).toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(PiDigestRenderException);
  });

  it('render rejects with PiDigestRenderException for an unparsable template', async () => {
    findOne.mockResolvedValue({
      template: '<p>{{#if countsOnly}}open</p>',
    });

    await expect(renderer.render(basePayload())).rejects.toBeInstanceOf(
      PiDigestRenderException,
    );
  });

  it('throws the configuration error once when the host is unset for a batch', async () => {
    config.ARI_CLIENT_HOST = undefined;
    const errors: unknown[] = [];

    try {
      await renderer.renderMany([
        basePayload('PI-A'),
        basePayload('PI-B'),
        basePayload('PI-C'),
      ]);
    } catch (err) {
      errors.push(err);
    }

    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(PiDigestEmailConfigException);
    expect((errors[0] as Error).message).toBe(
      'Missing email configuration: ARI_CLIENT_HOST',
    );
    expect(findOne).not.toHaveBeenCalled();
  });
});

function indexesInOrder(html: string, parts: string[]): void {
  let previous = -1;
  for (const part of parts) {
    const index = html.indexOf(part);
    expect(index).toBeGreaterThan(previous);
    previous = index;
  }
}

function basePayload(carnet = 'C12345'): PiDigestPayloadDto {
  return {
    pi: {
      carnet,
      sec_user_id: 1,
      name: 'Ada Lovelace',
      email: 'ada@example.test',
    },
    period: {
      start: '2026-11-01T00:00:00.000Z',
      end: '2026-11-16T00:00:00.000Z',
    },
    no_activity: false,
    updates: {
      delegates_added: [],
      delegates_removed: [],
      new_projects: [],
      result_events: [],
    },
    statistics: {
      projects_covered: 8,
      projects_with_activity: 5,
      projects_without_results: [],
      new_results_in_period: 12,
      results_synced_to_prms_in_period: 4,
      delegate_changes_in_period: 2,
      delegates_per_project: [
        { project_code: 'G1', project_title: 'Hidden', delegates: 2 },
      ],
      results_submitted_reporting_year: 18,
      reporting_year: 2026,
    },
    pending: {
      results_pending_approval: [],
      bilateral_not_synced: [],
      projects_without_delegate: [],
    },
  };
}

function fullPayload(): PiDigestPayloadDto {
  const payload = basePayload();
  payload.pending.results_pending_approval = [
    {
      project_code: 'STAR-9',
      result_code: 'STAR-100',
      result_title: 'A result',
      indicator: 'KP',
    },
  ];
  payload.pending.projects_without_delegate = [
    { project_code: 'G300', project_title: 'Needs a delegate' },
  ];
  payload.updates.delegates_added = [
    {
      project_code: 'G232',
      project_title: 'CGIAR Fund',
      delegate: { name: 'Grace Hopper', email: 'grace@example.test' },
      actor: { name: 'Ada Lovelace' },
      at: '2026-11-10T12:00:00.000Z',
    },
  ];
  payload.updates.new_projects = [
    { project_code: 'G100', project_title: 'Bean Program' },
  ];
  payload.updates.result_events = [
    {
      project_code: 'STAR-10',
      result_code: 'STAR-10',
      result_title: 'Merged result',
      indicator: 'KP',
      event: PiDigestEventEnum.APPROVED,
      at: '2026-11-03T00:00:00.000Z',
    },
    {
      project_code: 'STAR-10',
      result_code: 'STAR-10',
      result_title: 'Merged result',
      indicator: 'KP',
      event: PiDigestEventEnum.SYNCED_TO_PRMS,
      at: '2026-11-05T00:00:00.000Z',
    },
    {
      project_code: 'G500',
      result_code: 'OICR-1',
      result_title: 'Impact case',
      indicator: 'Outcome Impact Case Report (OICR)',
      event: PiDigestEventEnum.OICR_APPROVED,
      at: '2026-11-06T00:00:00.000Z',
    },
  ];
  payload.statistics.projects_without_results = [
    { project_code: 'G9', project_title: 'Quiet Fields' },
  ];
  return payload;
}

function emptyPendingPayload(): PiDigestPayloadDto {
  const payload = basePayload();
  payload.updates.result_events = [
    {
      project_code: 'STAR-10',
      result_code: 'STAR-10',
      result_title: 'Merged result',
      indicator: 'KP',
      event: PiDigestEventEnum.APPROVED,
      at: '2026-11-03T00:00:00.000Z',
    },
    {
      project_code: 'STAR-10',
      result_code: 'STAR-10',
      result_title: 'Merged result',
      indicator: 'KP',
      event: PiDigestEventEnum.SYNCED_TO_PRMS,
      at: '2026-11-05T00:00:00.000Z',
    },
  ];
  payload.statistics.projects_without_results = [
    { project_code: 'G9', project_title: 'Quiet Fields' },
  ];
  return payload;
}

function countsOnlyPayload(): PiDigestPayloadDto {
  const payload = fullPayload();
  payload.no_activity = true;
  return payload;
}

function escapingPayload(): PiDigestPayloadDto {
  const payload = basePayload();
  payload.updates.new_projects = [
    { project_code: 'G100', project_title: RAW_USER_TEXT },
  ];
  return payload;
}

function linkLessPayload(): PiDigestPayloadDto {
  const payload = basePayload();
  payload.updates.delegates_added = [
    {
      project_code: 'G232',
      project_title: 'CGIAR Fund',
      delegate: { name: 'Grace Hopper', email: 'grace@example.test' },
      actor: { name: 'Ada Lovelace' },
      at: '2026-11-10T12:00:00.000Z',
    },
  ];
  payload.updates.new_projects = [
    { project_code: 'G100', project_title: 'Bean Program' },
  ];
  payload.statistics.projects_without_results = [
    { project_code: 'G9', project_title: 'Quiet Fields' },
  ];
  return payload;
}

function rejectedPayload(): PiDigestPayloadDto {
  const payload = basePayload('BAD');
  payload.updates.result_events = [
    {
      project_code: 'STAR-1',
      result_code: 'STAR-1',
      result_title: 'Rejected result',
      indicator: 'KP',
      event: 'rejected' as PiDigestEventEnum,
      at: '2026-11-04T00:00:00.000Z',
    },
  ];
  return payload;
}
