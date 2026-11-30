// @akili-spec changes/pi-activity-digest/pi-digest-email
import {
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  PiDigestEmailConfigException,
  PiDigestRenderException,
  PiDigestTemplateMissingException,
} from './pi-digest-email.errors';
import {
  buildPiDigestEmailView,
  resolveClientHost,
} from './pi-digest-email.view';
import { PiDigestEventEnum } from '../enum/pi-digest-event.enum';
import type {
  PiDigestBilateralNotSyncedDto,
  PiDigestDelegateChangeDto,
  PiDigestPayloadDto,
  PiDigestProjectRefDto,
  PiDigestResultEventDto,
  PiDigestResultRefDto,
  PiDigestStatisticsDto,
} from '../dto/pi-digest-payload.dto';

const HOST = 'https://star.example';

/** Template shape: `{{text}}{{#if url}} | {{linkLabel}}{{/if}}`. */
function visibleLine(line: {
  text: string;
  linkLabel: string;
  url: string;
}): string {
  return line.url === '' ? line.text : `${line.text} | ${line.linkLabel}`;
}

describe('period label', () => {
  it('formats a same-month half-open period as 1-15 November 2026', () => {
    const view = build({
      start: '2026-11-01T00:00Z',
      end: '2026-11-16T00:00Z',
    });
    expect(view.periodLabel).toBe('1-15 November 2026');
    expect(view.subject).toBe('STAR Portfolio Digest | 1-15 November 2026');
  });

  it('formats a same-year cross-month period as 25 November - 8 December 2026', () => {
    const view = build({
      start: '2026-11-25T00:00:00.000Z',
      end: '2026-12-09T00:00:00.000Z',
    });
    expect(view.periodLabel).toBe('25 November - 8 December 2026');
    expect(view.subject).toBe(
      'STAR Portfolio Digest | 25 November - 8 December 2026',
    );
  });

  it('formats a cross-year period as 25 December 2026 - 7 January 2027', () => {
    const view = build({
      start: '2026-12-25T00:00:00.000Z',
      end: '2027-01-08T00:00:00.000Z',
    });
    expect(view.periodLabel).toBe('25 December 2026 - 7 January 2027');
    expect(view.subject).toBe(
      'STAR Portfolio Digest | 25 December 2026 - 7 January 2027',
    );
  });

  it('prints a single day once', () => {
    const view = build({
      start: '2026-11-01T00:00Z',
      end: '2026-11-02T00:00Z',
    });
    expect(view.periodLabel).toBe('1 November 2026');
    expect(view.subject).toBe('STAR Portfolio Digest | 1 November 2026');
  });

  it('keeps a mid-day end on that UTC day', () => {
    const view = build({
      start: '2026-11-18T10:00Z',
      end: '2026-11-25T10:00Z',
    });
    expect(view.periodLabel).toBe('18-25 November 2026');
  });

  it('keeps 2027-01-01T00:00:00.000Z on 31 December 2026', () => {
    const view = build({
      start: '2026-12-25T00:00:00.000Z',
      end: '2027-01-01T00:00:00.000Z',
    });
    expect(view.periodLabel).toBe('25-31 December 2026');
  });

  it('fails with a named render error when the period does not parse', () => {
    expect.assertions(2);
    try {
      build({ start: 'x' });
    } catch (error) {
      expect(error).toBeInstanceOf(PiDigestRenderException);
      expect((error as Error).message).not.toContain('NaN');
    }
  });
});

describe('Portfolio Overview', () => {
  it('lists the six draft lines in order and omits the extra statistics', () => {
    const view = build({
      statistics: {
        projects_covered: 8,
        projects_with_activity: 5,
        projects_without_results: [
          projectRef('A', 'One'),
          projectRef('B', 'Two'),
          projectRef('C', 'Three'),
        ],
        new_results_in_period: 12,
        results_synced_to_prms_in_period: 4,
        delegate_changes_in_period: 2,
        delegates_per_project: [
          { project_code: 'HIDDEN', project_title: 'Hidden', delegates: 7 },
        ],
        results_submitted_reporting_year: 99,
        reporting_year: 2026,
      },
    });
    expect(view.overview).toEqual([
      { label: 'Projects covered', value: 8 },
      { label: 'Projects with reporting activity', value: 5 },
      { label: 'Projects with no results reported', value: 3 },
      { label: 'New results reported', value: 12 },
      { label: 'Results synchronized to PRMS', value: 4 },
      { label: 'Delegate changes', value: 2 },
    ]);
    expect(view).not.toHaveProperty('delegates_per_project');
    expect(view).not.toHaveProperty('delegatesPerProject');
    expect(view).not.toHaveProperty('results_submitted_reporting_year');
  });

  it('keeps a zero line', () => {
    const view = build({
      statistics: {
        projects_covered: 0,
        projects_with_activity: 5,
        projects_without_results: [],
        new_results_in_period: 12,
        results_synced_to_prms_in_period: 4,
        delegate_changes_in_period: 0,
        delegates_per_project: [],
        results_submitted_reporting_year: 0,
        reporting_year: 2026,
      },
    });
    expect(view.overview).toHaveLength(6);
    expect(view.overview[0]).toEqual({ label: 'Projects covered', value: 0 });
    expect(view.overview[5]).toEqual({ label: 'Delegate changes', value: 0 });
  });
});

describe('Action Required', () => {
  it('sorts pending results STAR-9 before STAR-10', () => {
    const view = build({
      pendingApproval: [
        resultRef({
          project_code: 'G232',
          result_code: 'STAR-10',
          indicator: 'Knowledge product',
        }),
        resultRef({
          project_code: 'G232',
          result_code: 'STAR-9',
          indicator: 'Knowledge product',
        }),
      ],
    });
    expect(view.actionRequired.map((line) => line.url)).toEqual([
      `${HOST}/result/STAR-9/general-information`,
      `${HOST}/result/STAR-10/general-information`,
    ]);
    expect(
      `${view.actionRequired[0].text} | ${view.actionRequired[0].linkLabel}`,
    ).toBe(
      'Project G232 | Knowledge product Awaiting Delegate Approval | View Result',
    );
    expect(view.actionRequired[0].linkLabel).toBe('View Result');
    expect(view.actionRequired[0].url).toBe(
      `${HOST}/result/STAR-9/general-information`,
    );
    expect(view.show.actionRequired).toBe(true);
  });

  it('interleaves bilateral STAR and TIP by project, not by source', () => {
    const view = build({
      bilateral: [
        bilateral({
          project_code: 'P2',
          result_code: 'STAR-3',
          source: 'STAR',
          indicator: 'Policy Change',
        }),
        bilateral({
          project_code: 'P1',
          result_code: 'TIP-7',
          source: 'TIP',
          indicator: 'Policy Change',
        }),
      ],
    });
    expect(view.actionRequired.map((line) => visibleLine(line))).toEqual([
      'Project P1 | Policy Change Submitted in TIP Awaiting PRMS Synchronization | View Result',
      'Project P2 | Policy Change Awaiting PRMS Synchronization | View Result',
    ]);
    expect(view.actionRequired.map((line) => line.url)).toEqual([
      `${HOST}/result/TIP-7/general-information`,
      `${HOST}/result/STAR-3/general-information`,
    ]);
  });

  it('links a project without a delegate to Manage Delegates', () => {
    const view = build({
      noDelegate: [projectRef('ND', 'Orphan project')],
    });
    expect(
      `${view.actionRequired[0].text} | ${view.actionRequired[0].linkLabel}`,
    ).toBe('Project ND | No Reporting Delegate Assigned | Manage Delegates');
    expect(view.actionRequired[0].linkLabel).toBe('Manage Delegates');
    expect(view.actionRequired[0].url).toBe(`${HOST}/my-pi-delegates`);
  });

  it('keeps the three groups in draft order even when project codes would sort otherwise', () => {
    const view = build({
      pendingApproval: [
        resultRef({ project_code: 'P9', result_code: 'STAR-1' }),
      ],
      bilateral: [
        bilateral({
          project_code: 'P1',
          result_code: 'TIP-7',
          source: 'TIP',
        }),
      ],
      noDelegate: [projectRef('P2', 'Missing')],
    });
    expect(view.actionRequired.map((line) => visibleLine(line))).toEqual([
      'Project P9 | Policy Change Awaiting Delegate Approval | View Result',
      'Project P1 | Policy Change Submitted in TIP Awaiting PRMS Synchronization | View Result',
      'Project P2 | No Reporting Delegate Assigned | Manage Delegates',
    ]);
  });
});

describe('Activity Since Last Digest', () => {
  it('merges a shuffled result into Approved and Synchronized to PRMS, newest first', () => {
    // Not date order: 4 Nov, 3 Nov, 5 Nov. STAR-10's latest instant is 5 Nov.
    const view = build({
      events: [
        resultEvent({
          result_code: 'STAR-11',
          at: '2026-11-04T00:00:00.000Z',
          event: PiDigestEventEnum.APPROVED,
        }),
        resultEvent({
          result_code: 'STAR-10',
          at: '2026-11-03T00:00:00.000Z',
          event: PiDigestEventEnum.APPROVED,
        }),
        resultEvent({
          result_code: 'STAR-10',
          at: '2026-11-05T00:00:00.000Z',
          event: PiDigestEventEnum.SYNCED_TO_PRMS,
        }),
      ],
    });
    expect(view.activity.map((line) => visibleLine(line))).toEqual([
      'Project P | Policy Change Approved and Synchronized to PRMS | View Result',
      'Project P | Policy Change Approved | View Result',
    ]);
    expect(view.activity.map((line) => line.url)).toEqual([
      `${HOST}/result/STAR-10/general-information`,
      `${HOST}/result/STAR-11/general-information`,
    ]);
    expect(view.activity[0].linkLabel).toBe('View Result');
  });

  it('breaks a date tie by result code, STAR-9 before STAR-10', () => {
    const view = build({
      events: [
        resultEvent({
          result_code: 'STAR-10',
          at: '2026-11-05T00:00:00.000Z',
        }),
        resultEvent({
          result_code: 'STAR-9',
          at: '2026-11-05T00:00:00.000Z',
        }),
      ],
    });
    expect(view.activity.map((line) => line.url)).toEqual([
      `${HOST}/result/STAR-9/general-information`,
      `${HOST}/result/STAR-10/general-information`,
    ]);
  });

  it('joins three labels as Submitted in TIP, Approved and Synchronized to PRMS', () => {
    // Not label order and not date order.
    const view = build({
      events: [
        resultEvent({
          event: PiDigestEventEnum.APPROVED,
          at: '2026-11-04T00:00:00.000Z',
        }),
        resultEvent({
          event: PiDigestEventEnum.SYNCED_TO_PRMS,
          at: '2026-11-06T00:00:00.000Z',
        }),
        resultEvent({
          event: PiDigestEventEnum.COMPLETED_IN_TIP,
          at: '2026-11-02T00:00:00.000Z',
        }),
      ],
    });
    expect(`${view.activity[0].text} | ${view.activity[0].linkLabel}`).toBe(
      'Project P | Policy Change Submitted in TIP, Approved and Synchronized to PRMS | View Result',
    );
  });

  it('places an OICR line after delegate and new-project lines', () => {
    const view = build({
      events: [
        resultEvent({
          result_code: 'STAR-1',
          indicator: 'Policy Change',
          event: PiDigestEventEnum.APPROVED,
          at: '2026-11-10T00:00:00.000Z',
        }),
        resultEvent({
          project_code: 'Q',
          result_code: 'STAR-2',
          indicator: 'Outcome Impact Case Report (OICR)',
          event: PiDigestEventEnum.OICR_APPROVED,
          at: '2026-11-12T00:00:00.000Z',
        }),
      ],
      added: [
        delegateChange({
          project_code: 'D',
          at: '2026-11-11T00:00:00.000Z',
        }),
      ],
      newProjects: [projectRef('N', 'New Beans')],
    });
    expect(view.activity.map((line) => visibleLine(line))).toEqual([
      'Project P | Policy Change Approved | View Result',
      'Project D | Grace Hopper Added as Reporting Delegate by Alan Turing',
      'Project N | New Project Assigned: New Beans',
      'Project Q | OICR Approved | View OICR',
    ]);
    expect(view.activity[3].linkLabel).toBe('View OICR');
    expect(view.activity[3].url).toBe(
      `${HOST}/result/STAR-2/general-information`,
    );
  });

  it('collapses approved and oicr_approved into one Approved', () => {
    const view = build({
      events: [
        resultEvent({
          indicator: 'Outcome Impact Case Report (OICR)',
          event: PiDigestEventEnum.APPROVED,
          at: '2026-11-02T00:00:00.000Z',
        }),
        resultEvent({
          indicator: 'Outcome Impact Case Report (OICR)',
          event: PiDigestEventEnum.OICR_APPROVED,
          at: '2026-11-03T00:00:00.000Z',
        }),
      ],
    });
    expect(view.activity).toHaveLength(1);
    expect(`${view.activity[0].text} | ${view.activity[0].linkLabel}`).toBe(
      'Project P | OICR Approved | View OICR',
    );
    expect(view.activity[0].linkLabel).toBe('View OICR');
    expect(view.activity[0].url).toBe(
      `${HOST}/result/STAR-1/general-information`,
    );
  });

  it('keeps Synchronized to PRMS on an OICR line', () => {
    const view = build({
      events: [
        resultEvent({
          indicator: 'Outcome Impact Case Report (OICR)',
          event: PiDigestEventEnum.OICR_APPROVED,
          at: '2026-11-02T00:00:00.000Z',
        }),
        resultEvent({
          indicator: 'Outcome Impact Case Report (OICR)',
          event: PiDigestEventEnum.SYNCED_TO_PRMS,
          at: '2026-11-04T00:00:00.000Z',
        }),
      ],
    });
    expect(`${view.activity[0].text} | ${view.activity[0].linkLabel}`).toBe(
      'Project P | OICR Approved and Synchronized to PRMS | View OICR',
    );
    expect(view.activity[0].linkLabel).toBe('View OICR');
  });

  it('says Removed for a revoked delegate and carries no link', () => {
    const view = build({
      removed: [delegateChange({ project_code: 'P' })],
    });
    expect(view.activity).toEqual([
      {
        text: 'Project P | Grace Hopper Removed as Reporting Delegate by Alan Turing',
        linkLabel: '',
        url: '',
      },
    ]);
  });

  it('sorts delegate changes newest first, not by project code', () => {
    const view = build({
      added: [
        delegateChange({
          project_code: 'A',
          delegateName: 'Older',
          at: '2026-11-01T00:00:00.000Z',
        }),
        delegateChange({
          project_code: 'Z',
          delegateName: 'Newer',
          at: '2026-11-09T00:00:00.000Z',
        }),
      ],
    });
    expect(view.activity.map((line) => line.text)).toEqual([
      'Project Z | Newer Added as Reporting Delegate by Alan Turing',
      'Project A | Older Added as Reporting Delegate by Alan Turing',
    ]);
  });

  it('merges added and removed delegates into one date order', () => {
    const view = build({
      added: [
        delegateChange({
          project_code: 'A',
          delegateName: 'Oldest',
          at: '2026-11-01T00:00:00.000Z',
        }),
        delegateChange({
          project_code: 'Z',
          delegateName: 'Newest',
          at: '2026-11-10T00:00:00.000Z',
        }),
      ],
      removed: [
        delegateChange({
          project_code: 'M',
          delegateName: 'Middle',
          at: '2026-11-05T00:00:00.000Z',
        }),
      ],
    });
    expect(view.activity.map((line) => line.text)).toEqual([
      'Project Z | Newest Added as Reporting Delegate by Alan Turing',
      'Project M | Middle Removed as Reporting Delegate by Alan Turing',
      'Project A | Oldest Added as Reporting Delegate by Alan Turing',
    ]);
  });

  it('sorts new projects by project code', () => {
    const view = build({
      newProjects: [projectRef('P10', 'Maize'), projectRef('P2', 'Beans')],
    });
    expect(view.activity).toEqual([
      {
        text: 'Project P2 | New Project Assigned: Beans',
        linkLabel: '',
        url: '',
      },
      {
        text: 'Project P10 | New Project Assigned: Maize',
        linkLabel: '',
        url: '',
      },
    ]);
  });

  it('fails with a named render error on an unknown event', () => {
    expect.assertions(2);
    try {
      build({
        events: [
          resultEvent({
            event: 'rejected' as PiDigestEventEnum,
          }),
        ],
      });
    } catch (error) {
      expect(error).toBeInstanceOf(PiDigestRenderException);
      expect((error as Error).message).toContain('rejected');
    }
  });
});

describe('Projects with No Results Reported', () => {
  it('sorts project codes numerically and keeps the title raw, with no link', () => {
    const view = build({
      statistics: statistics({
        projects_without_results: [
          projectRef('P10', 'Maize'),
          projectRef('P2', 'R&D <script>alert(1)</script>'),
        ],
      }),
    });
    expect(view.noResults).toEqual([
      {
        text: 'Project P2 — R&D <script>alert(1)</script>',
        linkLabel: '',
        url: '',
      },
      {
        text: 'Project P10 — Maize',
        linkLabel: '',
        url: '',
      },
    ]);
    expect(view.show.noResults).toBe(true);
  });
});

describe('counts-only body', () => {
  it('sets countsOnly and hides every section flag when lists are non-empty', () => {
    const view = build({
      noActivity: true,
      events: [resultEvent()],
      pendingApproval: [resultRef({ result_code: 'STAR-1' })],
      statistics: statistics({
        projects_covered: 8,
        projects_with_activity: 5,
        projects_without_results: [projectRef('P', 'Quiet')],
        new_results_in_period: 12,
        results_synced_to_prms_in_period: 4,
        delegate_changes_in_period: 2,
      }),
    });
    expect(view.countsOnly).toBe(true);
    expect(view.actionRequired.length).toBeGreaterThan(0);
    expect(view.activity.length).toBeGreaterThan(0);
    expect(view.noResults.length).toBeGreaterThan(0);
    expect(view.show).toEqual({
      actionRequired: false,
      activity: false,
      noResults: false,
    });
    expect(view.subject).toBe('STAR Portfolio Digest | 1-15 November 2026');
    expect(view.overview[0]).toEqual({ label: 'Projects covered', value: 8 });
  });
});

describe('blank fields', () => {
  it('drops a blank indicator without a double space', () => {
    const view = build({
      events: [
        resultEvent({
          project_code: 'X',
          indicator: '',
          event: PiDigestEventEnum.APPROVED,
        }),
      ],
    });
    expect(`${view.activity[0].text} | ${view.activity[0].linkLabel}`).toBe(
      'Project X | Approved | View Result',
    );
  });

  it('uses the first non-blank indicator in the group', () => {
    const view = build({
      events: [
        resultEvent({
          project_code: 'X',
          result_code: 'STAR-4',
          indicator: '',
          event: PiDigestEventEnum.APPROVED,
          at: '2026-11-02T00:00:00.000Z',
        }),
        resultEvent({
          project_code: 'X',
          result_code: 'STAR-4',
          indicator: 'Policy Change',
          event: PiDigestEventEnum.SYNCED_TO_PRMS,
          at: '2026-11-03T00:00:00.000Z',
        }),
      ],
    });
    expect(`${view.activity[0].text} | ${view.activity[0].linkLabel}`).toBe(
      'Project X | Policy Change Approved and Synchronized to PRMS | View Result',
    );
  });

  it('sorts a blank at after valid dates in blocks 1 and 2', () => {
    const view = build({
      events: [
        resultEvent({
          result_code: 'BLANK-1',
          project_code: 'B',
          at: '',
        }),
        resultEvent({
          result_code: 'VALID-1',
          project_code: 'V',
          at: '2026-11-05T00:00:00.000Z',
        }),
      ],
      added: [
        delegateChange({
          project_code: 'A',
          delegateName: 'Blank At',
          at: '',
        }),
        delegateChange({
          project_code: 'Z',
          delegateName: 'Valid At',
          at: '2026-11-05T00:00:00.000Z',
        }),
      ],
    });
    expect(view.activity.map((line) => visibleLine(line))).toEqual([
      'Project V | Policy Change Approved | View Result',
      'Project B | Policy Change Approved | View Result',
      'Project Z | Valid At Added as Reporting Delegate by Alan Turing',
      'Project A | Blank At Added as Reporting Delegate by Alan Turing',
    ]);
  });

  it('falls back from a blank delegate name to the email', () => {
    const view = build({
      added: [
        delegateChange({
          delegateName: '',
          delegateEmail: 'g.hopper@cgiar.org',
        }),
      ],
    });
    expect(view.activity[0].text).toBe(
      'Project P | g.hopper@cgiar.org Added as Reporting Delegate by Alan Turing',
    );
  });

  it('says A delegate when the name and the email are blank', () => {
    const view = build({
      added: [delegateChange({ delegateName: '', delegateEmail: '' })],
    });
    expect(view.activity[0].text).toBe(
      'Project P | A delegate Added as Reporting Delegate by Alan Turing',
    );
  });

  it('drops the actor clause when the actor is blank', () => {
    const view = build({
      added: [delegateChange({ actorName: '' })],
    });
    expect(view.activity[0].text).toBe(
      'Project P | Grace Hopper Added as Reporting Delegate',
    );
  });

  it('drops a blank project title suffix', () => {
    const view = build({
      newProjects: [projectRef('P', '')],
      statistics: statistics({
        projects_without_results: [projectRef('P', '')],
      }),
    });
    expect(view.activity[0].text).toBe('Project P | New Project Assigned');
    expect(view.noResults[0].text).toBe('Project P');
  });
});

describe('client host', () => {
  it('links TIP-5501 without a double slash', () => {
    const host = resolveClientHost('https://star.example/');
    const view = buildPiDigestEmailView(
      makePayload({
        pendingApproval: [
          resultRef({
            project_code: 'P',
            result_code: 'TIP-5501',
            indicator: 'Policy Change',
          }),
        ],
      }),
      host,
    );
    expect(view.actionRequired[0].url).toBe(
      'https://star.example/result/TIP-5501/general-information',
    );
    expect(host).toBe('https://star.example');
    expect(view.clientHost).toBe('https://star.example');
    expect(view.openStarUrl).toBe('https://star.example');
    expect(view.manageDelegatesUrl).toBe(
      'https://star.example/my-pi-delegates',
    );
  });

  it('trims whitespace and strips every trailing slash', () => {
    expect(resolveClientHost('  https://x//  ')).toBe('https://x');
  });

  it('rejects an empty host', () => {
    expect(() => resolveClientHost('')).toThrow(PiDigestEmailConfigException);
    expect(() => resolveClientHost('')).toThrow(/ARI_CLIENT_HOST/);
  });

  it('rejects an unset host', () => {
    expect(() => resolveClientHost(undefined)).toThrow(
      PiDigestEmailConfigException,
    );
    expect(() => resolveClientHost(undefined)).toThrow(/ARI_CLIENT_HOST/);
  });
});

describe('named email errors', () => {
  it('names a missing template and is a 503', () => {
    const error = new PiDigestTemplateMissingException();
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.getStatus()).toBe(503);
    expect(error.name).toBe('PiDigestTemplateMissingException');
    expect(error.message).toContain('pi-activity-digest');
  });

  it('names ARI_CLIENT_HOST and is a 503', () => {
    const error = new PiDigestEmailConfigException();
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.getStatus()).toBe(503);
    expect(error.name).toBe('PiDigestEmailConfigException');
    expect(error.message).toContain('ARI_CLIENT_HOST');
  });

  it('is a 500 render error', () => {
    const error = new PiDigestRenderException('Unknown digest event: rejected');
    expect(error).toBeInstanceOf(InternalServerErrorException);
    expect(error.getStatus()).toBe(500);
    expect(error.name).toBe('PiDigestRenderException');
    expect(error.message).toContain('rejected');
  });
});

interface Fixture {
  start?: string;
  end?: string;
  noActivity?: boolean;
  events?: PiDigestResultEventDto[];
  added?: PiDigestDelegateChangeDto[];
  removed?: PiDigestDelegateChangeDto[];
  newProjects?: PiDigestProjectRefDto[];
  pendingApproval?: PiDigestResultRefDto[];
  bilateral?: PiDigestBilateralNotSyncedDto[];
  noDelegate?: PiDigestProjectRefDto[];
  statistics?: PiDigestStatisticsDto;
}

function build(fx: Fixture = {}) {
  return buildPiDigestEmailView(makePayload(fx), HOST);
}

function makePayload(fx: Fixture = {}): PiDigestPayloadDto {
  return {
    pi: {
      carnet: 'C1',
      sec_user_id: 1,
      name: 'Ada Lovelace',
      email: 'ada@example.org',
    },
    period: {
      start: fx.start ?? '2026-11-01T00:00:00.000Z',
      end: fx.end ?? '2026-11-16T00:00:00.000Z',
    },
    no_activity: fx.noActivity ?? false,
    updates: {
      delegates_added: fx.added ?? [],
      delegates_removed: fx.removed ?? [],
      new_projects: fx.newProjects ?? [],
      result_events: fx.events ?? [],
    },
    statistics: fx.statistics ?? statistics(),
    pending: {
      results_pending_approval: fx.pendingApproval ?? [],
      bilateral_not_synced: fx.bilateral ?? [],
      projects_without_delegate: fx.noDelegate ?? [],
    },
  };
}

function statistics(
  overrides: Partial<PiDigestStatisticsDto> = {},
): PiDigestStatisticsDto {
  return {
    projects_covered: 0,
    projects_with_activity: 0,
    projects_without_results: [],
    new_results_in_period: 0,
    results_synced_to_prms_in_period: 0,
    delegate_changes_in_period: 0,
    delegates_per_project: [],
    results_submitted_reporting_year: 0,
    reporting_year: 2026,
    ...overrides,
  };
}

function resultEvent(
  overrides: Partial<PiDigestResultEventDto> = {},
): PiDigestResultEventDto {
  return {
    project_code: 'P',
    result_code: 'STAR-1',
    result_title: 'A result',
    indicator: 'Policy Change',
    event: PiDigestEventEnum.APPROVED,
    at: '2026-11-05T00:00:00.000Z',
    ...overrides,
  };
}

function resultRef(
  overrides: Partial<PiDigestResultRefDto> = {},
): PiDigestResultRefDto {
  return {
    project_code: 'P',
    result_code: 'STAR-1',
    result_title: 'A result',
    indicator: 'Policy Change',
    ...overrides,
  };
}

function bilateral(
  overrides: Partial<PiDigestBilateralNotSyncedDto> = {},
): PiDigestBilateralNotSyncedDto {
  return {
    ...resultRef(),
    source: 'STAR',
    ...overrides,
  };
}

function projectRef(
  project_code: string,
  project_title: string,
): PiDigestProjectRefDto {
  return { project_code, project_title };
}

function delegateChange(
  overrides: {
    project_code?: string;
    project_title?: string;
    delegateName?: string;
    delegateEmail?: string;
    actorName?: string;
    at?: string;
  } = {},
): PiDigestDelegateChangeDto {
  return {
    project_code: overrides.project_code ?? 'P',
    project_title: overrides.project_title ?? 'A project',
    delegate: {
      name:
        overrides.delegateName === undefined
          ? 'Grace Hopper'
          : overrides.delegateName,
      email:
        overrides.delegateEmail === undefined
          ? 'g.hopper@cgiar.org'
          : overrides.delegateEmail,
    },
    actor: {
      name:
        overrides.actorName === undefined ? 'Alan Turing' : overrides.actorName,
    },
    at: overrides.at ?? '2026-11-05T00:00:00.000Z',
  };
}
