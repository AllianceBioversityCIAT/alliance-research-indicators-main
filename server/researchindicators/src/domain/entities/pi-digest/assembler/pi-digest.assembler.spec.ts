import { PiDigestEventEnum } from '../enum/pi-digest-event.enum';
import type { PiDigestPayloadDto } from '../dto/pi-digest-payload.dto';
import type { PiDigestPeriodBounds } from '../period/pi-digest-period';
import type {
  PiDigestBilateralRow,
  PiDigestCounterRow,
  PiDigestDelegateHistoryRow,
  PiDigestPortfolioRow,
  PiDigestResultEventRow,
  PiDigestResultRefRow,
} from '../repositories/pi-digest.repository';
import {
  assemblePiDigests,
  type PiDigestAssemblerRows,
} from './pi-digest.assembler';

const START = '2026-11-18T10:00:00.000Z';
const END = '2026-11-25T10:00:00.000Z';
const PERIOD: PiDigestPeriodBounds = {
  start: new Date(START),
  end: new Date(END),
};
const YEAR = 2026;

interface Who {
  carnet: string;
  name: string;
  email: string;
  sec_user_id: number | null;
}

function assemble(
  input: Partial<PiDigestAssemblerRows> &
    Pick<PiDigestAssemblerRows, 'portfolio'>,
  reportingYear = YEAR,
): PiDigestPayloadDto[] {
  return assemblePiDigests(
    {
      portfolio: input.portfolio,
      delegateHistory: input.delegateHistory ?? [],
      statusEvents: input.statusEvents ?? [],
      tipCompletions: input.tipCompletions ?? [],
      prmsAccepted: input.prmsAccepted ?? [],
      resultCounters: input.resultCounters ?? [],
      pending: input.pending ?? {
        results_pending_approval: [],
        bilateral_not_synced: [],
      },
    },
    PERIOD,
    reportingYear,
  );
}

function forCarnet(
  payloads: PiDigestPayloadDto[],
  carnet: string,
): PiDigestPayloadDto {
  const found = payloads.find((item) => item.pi.carnet === carnet);
  if (!found) throw new Error(`no payload for ${carnet}`);
  return found;
}

function detailCodes(payload: PiDigestPayloadDto): string[] {
  return [
    ...payload.updates.delegates_added,
    ...payload.updates.delegates_removed,
    ...payload.updates.new_projects,
    ...payload.updates.result_events,
    ...payload.pending.results_pending_approval,
    ...payload.pending.bilateral_not_synced,
    ...payload.pending.projects_without_delegate,
  ].map((item) => item.project_code);
}

function portfolioRow(
  who: Who,
  projectCode: string,
  projectTitle: string,
  delegates: number,
  createdAt: string,
): PiDigestPortfolioRow {
  return {
    carnet: who.carnet,
    name: who.name,
    email: who.email,
    sec_user_id: who.sec_user_id,
    project_code: projectCode,
    project_title: projectTitle,
    project_created_at: createdAt,
    active_delegate_count: delegates,
  };
}

function eventRow(
  who: Who,
  projectCode: string,
  projectTitle: string,
  resultId: number,
  resultCode: string,
  resultTitle: string,
  indicator: string,
  event: PiDigestEventEnum,
  at: string,
): PiDigestResultEventRow {
  return {
    carnet: who.carnet,
    project_code: projectCode,
    project_title: projectTitle,
    result_id: resultId,
    result_code: resultCode,
    result_title: resultTitle,
    indicator,
    event,
    at,
  };
}

function counterRow(
  who: Who,
  projectCode: string,
  projectTitle: string,
  newInPeriod: number,
  submitted: number,
): PiDigestCounterRow {
  return {
    carnet: who.carnet,
    project_code: projectCode,
    project_title: projectTitle,
    new_in_period: newInPeriod,
    submitted_reporting_year: submitted,
  };
}

function historyRow(
  who: Who,
  projectCode: string,
  projectTitle: string,
  action: 'assign' | 'revoke',
  delegateName: string,
  delegateEmail: string,
  actorName: string,
  at: string,
): PiDigestDelegateHistoryRow {
  return {
    carnet: who.carnet,
    project_code: projectCode,
    project_title: projectTitle,
    action,
    delegate_name: delegateName,
    delegate_email: delegateEmail,
    actor_name: actorName,
    at,
  };
}

function refRow(
  who: Who,
  projectCode: string,
  projectTitle: string,
  resultId: number,
  resultCode: string,
  resultTitle: string,
  indicator: string,
): PiDigestResultRefRow {
  return {
    carnet: who.carnet,
    project_code: projectCode,
    project_title: projectTitle,
    result_id: resultId,
    result_code: resultCode,
    result_title: resultTitle,
    indicator,
  };
}

describe('assemblePiDigests', () => {
  it('keeps an inactive project in statistics and out of updates and pending', () => {
    const ada: Who = {
      carnet: 'C11001',
      name: 'Ada Lovelace',
      email: 'a.lovelace@cgiar.org',
      sec_user_id: 123,
    };
    const grace: Who = {
      carnet: 'C11002',
      name: 'Grace Hopper',
      email: 'g.hopper@cgiar.org',
      sec_user_id: null,
    };
    const payloads = assemble({
      portfolio: [
        portfolioRow(
          ada,
          'A11-WORK',
          'Worked beans',
          2,
          '2020-03-01T00:00:00.000Z',
        ),
        portfolioRow(
          ada,
          'A11-QUIET',
          'Quiet cassava',
          4,
          '2019-06-01T00:00:00.000Z',
        ),
        portfolioRow(ada, 'A11-NEW', 'New rice', 1, START),
        portfolioRow(
          { ...ada, name: 'Ghost PI', sec_user_id: 999 },
          'A11-WORK',
          'Ghost beans',
          9,
          '2024-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          grace,
          'B11-SYNC',
          'Synced maize',
          1,
          '2018-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          grace,
          'B11-TIP',
          'Arrived forage',
          3,
          '2017-05-01T00:00:00.000Z',
        ),
        portfolioRow(grace, 'B11-EDGE', 'Boundary barley', 2, END),
      ],
      statusEvents: [
        eventRow(
          ada,
          'A11-WORK',
          'Worked beans',
          1101,
          'STAR-1101',
          'Bean release',
          'Innovation development',
          PiDigestEventEnum.APPROVED,
          '2026-11-19T09:00:00.000Z',
        ),
        eventRow(
          { ...ada, carnet: 'C11999' },
          'Z11-OTHER',
          'Other crop',
          1199,
          'STAR-1199',
          'Not her result',
          'Other indicator',
          PiDigestEventEnum.APPROVED,
          '2026-11-19T09:30:00.000Z',
        ),
      ],
      tipCompletions: [
        eventRow(
          grace,
          'B11-TIP',
          'Arrived forage',
          1104,
          'TIP-1104',
          'Forage bulletin',
          'Knowledge product',
          PiDigestEventEnum.COMPLETED_IN_TIP,
          '2026-11-20T00:16:18.086Z',
        ),
      ],
      prmsAccepted: [
        eventRow(
          grace,
          'B11-SYNC',
          'Synced maize',
          1103,
          'STAR-1103',
          'Maize accepted',
          'Knowledge product',
          PiDigestEventEnum.SYNCED_TO_PRMS,
          '2026-11-22T11:00:00.000Z',
        ),
      ],
      resultCounters: [
        counterRow(ada, 'A11-WORK', 'Worked beans', 1, 4),
        counterRow(ada, 'A11-QUIET', 'Quiet cassava', 0, 0),
        counterRow(ada, 'A11-NEW', 'New rice', 0, 2),
        counterRow(grace, 'B11-SYNC', 'Synced maize', 0, 1),
        counterRow(grace, 'B11-TIP', 'Arrived forage', 3, 0),
        counterRow(grace, 'B11-EDGE', 'Boundary barley', 0, 0),
      ],
      pending: {
        results_pending_approval: [
          refRow(
            ada,
            'A11-WORK',
            'Worked beans',
            1102,
            'STAR-1102',
            'Submitted variety',
            'Innovation use',
          ),
          refRow(
            ada,
            'A11-DEAD',
            'Inactive contract',
            1109,
            'STAR-1109',
            'Dropped result',
            'Innovation use',
          ),
        ],
        bilateral_not_synced: [
          {
            ...refRow(
              grace,
              'B11-TIP',
              'Arrived forage',
              1105,
              'TIP-1105',
              'Forage not synced',
              'Knowledge product',
            ),
            source: 'TIP',
          } as PiDigestBilateralRow,
        ],
      },
    });

    expect(payloads.map((item) => item.pi.carnet)).toEqual([
      'C11001',
      'C11002',
    ]);
    const foundAda = forCarnet(payloads, 'C11001');
    const foundGrace = forCarnet(payloads, 'C11002');

    expect(foundAda.pi).toEqual({
      carnet: 'C11001',
      sec_user_id: 123,
      name: 'Ada Lovelace',
      email: 'a.lovelace@cgiar.org',
    });
    expect(foundAda.period).toEqual({ start: START, end: END });
    expect(foundAda.no_activity).toBe(false);
    expect(foundAda.pending.projects_without_delegate).toEqual([]);
    expect(detailCodes(foundAda)).not.toContain('A11-QUIET');
    expect(detailCodes(foundAda)).not.toContain('A11-DEAD');
    expect(foundAda.updates.new_projects).toEqual([
      { project_code: 'A11-NEW', project_title: 'New rice' },
    ]);
    expect(foundAda.updates.result_events).toEqual([
      {
        project_code: 'A11-WORK',
        result_code: 'STAR-1101',
        result_title: 'Bean release',
        indicator: 'Innovation development',
        event: PiDigestEventEnum.APPROVED,
        at: '2026-11-19T09:00:00.000Z',
      },
    ]);
    expect(foundAda.pending.results_pending_approval).toEqual([
      {
        project_code: 'A11-WORK',
        result_code: 'STAR-1102',
        result_title: 'Submitted variety',
        indicator: 'Innovation use',
      },
    ]);
    expect(foundAda.statistics).toEqual({
      projects_covered: 3,
      projects_with_activity: 2,
      projects_without_results: [
        { project_code: 'A11-QUIET', project_title: 'Quiet cassava' },
        { project_code: 'A11-NEW', project_title: 'New rice' },
      ],
      new_results_in_period: 1,
      results_synced_to_prms_in_period: 0,
      delegate_changes_in_period: 0,
      delegates_per_project: [
        {
          project_code: 'A11-WORK',
          project_title: 'Worked beans',
          delegates: 2,
        },
        {
          project_code: 'A11-QUIET',
          project_title: 'Quiet cassava',
          delegates: 4,
        },
        { project_code: 'A11-NEW', project_title: 'New rice', delegates: 1 },
      ],
      results_submitted_reporting_year: 6,
      reporting_year: 2026,
    });

    expect(foundGrace.pi.sec_user_id).toBeNull();
    expect(foundGrace.pi.name).toBe('Grace Hopper');
    expect(foundGrace.updates.new_projects).toEqual([]);
    expect(detailCodes(foundGrace)).not.toContain('B11-EDGE');
    expect(
      foundGrace.updates.result_events.find(
        (item) => item.event === PiDigestEventEnum.COMPLETED_IN_TIP,
      ),
    ).toEqual({
      project_code: 'B11-TIP',
      result_code: 'TIP-1104',
      result_title: 'Forage bulletin',
      indicator: 'Knowledge product',
      event: PiDigestEventEnum.COMPLETED_IN_TIP,
      at: '2026-11-20T00:16:18.086Z',
    });
    expect(foundGrace.pending.bilateral_not_synced).toEqual([
      {
        project_code: 'B11-TIP',
        result_code: 'TIP-1105',
        result_title: 'Forage not synced',
        indicator: 'Knowledge product',
        source: 'TIP',
      },
    ]);
    expect(foundGrace.statistics.projects_covered).toBe(3);
    expect(foundGrace.statistics.projects_with_activity).toBe(2);
    expect(foundGrace.statistics.new_results_in_period).toBe(3);
    expect(foundGrace.statistics.results_synced_to_prms_in_period).toBe(1);
    expect(foundGrace.statistics.results_submitted_reporting_year).toBe(1);
    expect(foundGrace.statistics.delegates_per_project).toEqual([
      { project_code: 'B11-SYNC', project_title: 'Synced maize', delegates: 1 },
      {
        project_code: 'B11-TIP',
        project_title: 'Arrived forage',
        delegates: 3,
      },
      {
        project_code: 'B11-EDGE',
        project_title: 'Boundary barley',
        delegates: 2,
      },
    ]);
    expect(JSON.stringify(payloads)).not.toContain('A11-DEAD');
    expect(JSON.stringify(payloads)).not.toContain('C11999');
  });

  it('treats a zero-delegate project as activity so the PI is not no_activity', () => {
    const nia: Who = {
      carnet: 'C12001',
      name: 'Nia King',
      email: 'n.king@cgiar.org',
      sec_user_id: 45,
    };
    const omar: Who = {
      carnet: 'C12002',
      name: 'Omar Shah',
      email: 'o.shah@cgiar.org',
      sec_user_id: null,
    };
    const payloads = assemble({
      portfolio: [
        portfolioRow(
          nia,
          'C12-BARE',
          'Bare potato',
          0,
          '2021-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          nia,
          'C12-KEPT',
          'Kept yam',
          2,
          '2021-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          nia,
          'C12-HELD',
          'Held taro',
          6,
          '2021-03-01T00:00:00.000Z',
        ),
        portfolioRow(
          omar,
          'C12-OK',
          'Ok lentil',
          1,
          '2022-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          omar,
          'C12-LEFT',
          'Left pea',
          3,
          '2022-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          omar,
          'C12-RIGHT',
          'Right bean',
          5,
          '2022-04-01T00:00:00.000Z',
        ),
      ],
      statusEvents: [
        eventRow(
          omar,
          'C12-OK',
          'Ok lentil',
          1201,
          'STAR-1201',
          'Lentil approved',
          'Innovation development',
          PiDigestEventEnum.APPROVED,
          '2026-11-21T10:00:00.000Z',
        ),
      ],
      resultCounters: [
        counterRow(nia, 'C12-BARE', 'Bare potato', 0, 0),
        counterRow(nia, 'C12-KEPT', 'Kept yam', 0, 1),
        counterRow(nia, 'C12-HELD', 'Held taro', 0, 0),
        counterRow(omar, 'C12-OK', 'Ok lentil', 1, 2),
        counterRow(omar, 'C12-LEFT', 'Left pea', 0, 0),
        counterRow(omar, 'C12-RIGHT', 'Right bean', 0, 3),
      ],
    });
    const foundNia = forCarnet(payloads, 'C12001');
    const foundOmar = forCarnet(payloads, 'C12002');

    expect(foundNia.no_activity).toBe(false);
    expect(foundNia.pending.projects_without_delegate).toEqual([
      { project_code: 'C12-BARE', project_title: 'Bare potato' },
    ]);
    expect(foundNia.updates).toEqual({
      delegates_added: [],
      delegates_removed: [],
      new_projects: [],
      result_events: [],
    });
    expect(foundNia.statistics.projects_with_activity).toBe(1);
    expect(foundNia.statistics.projects_covered).toBe(3);
    expect(foundNia.statistics.delegates_per_project).toEqual([
      { project_code: 'C12-BARE', project_title: 'Bare potato', delegates: 0 },
      { project_code: 'C12-KEPT', project_title: 'Kept yam', delegates: 2 },
      { project_code: 'C12-HELD', project_title: 'Held taro', delegates: 6 },
    ]);
    expect(detailCodes(foundNia)).not.toContain('C12-KEPT');
    expect(detailCodes(foundNia)).not.toContain('C12-HELD');

    expect(foundOmar.no_activity).toBe(false);
    expect(foundOmar.pending.projects_without_delegate).toEqual([]);
    expect(foundOmar.updates.result_events).toEqual([
      {
        project_code: 'C12-OK',
        result_code: 'STAR-1201',
        result_title: 'Lentil approved',
        indicator: 'Innovation development',
        event: PiDigestEventEnum.APPROVED,
        at: '2026-11-21T10:00:00.000Z',
      },
    ]);
    expect(foundOmar.statistics.projects_with_activity).toBe(1);
  });

  it('flags a PI with no updates and no pending as no_activity and still returns statistics', () => {
    const priya: Who = {
      carnet: 'C13001',
      name: 'Priya Nair',
      email: 'p.nair@cgiar.org',
      sec_user_id: null,
    };
    const quinn: Who = {
      carnet: 'C13002',
      name: 'Quinn Abel',
      email: 'q.abel@cgiar.org',
      sec_user_id: 77,
    };
    const payloads = assemble(
      {
        portfolio: [
          portfolioRow(
            priya,
            'C13-BAN',
            'Idle banana',
            1,
            '2016-01-01T00:00:00.000Z',
          ),
          portfolioRow(
            priya,
            'C13-PLA',
            'Idle plantain',
            2,
            '2016-02-01T00:00:00.000Z',
          ),
          portfolioRow(
            priya,
            'C13-CAS',
            'Idle cassava',
            8,
            '2016-03-01T00:00:00.000Z',
          ),
          portfolioRow(
            quinn,
            'C13-GO',
            'Go millet',
            1,
            '2015-01-01T00:00:00.000Z',
          ),
          portfolioRow(
            quinn,
            'C13-STOP',
            'Stop oats',
            4,
            '2015-06-01T00:00:00.000Z',
          ),
          portfolioRow(
            quinn,
            'C13-WAIT',
            'Wait rye',
            9,
            '2015-08-01T00:00:00.000Z',
          ),
        ],
        delegateHistory: [
          historyRow(
            quinn,
            'C13-GO',
            'Go millet',
            'assign',
            'Delegate R',
            'r.delegate@cgiar.org',
            'Actor W',
            '2026-11-19T15:00:00.000Z',
          ),
        ],
        resultCounters: [
          counterRow(priya, 'C13-BAN', 'Idle banana', 0, 4),
          counterRow(priya, 'C13-PLA', 'Idle plantain', 2, 0),
          counterRow(priya, 'C13-CAS', 'Idle cassava', 0, 1),
          counterRow(quinn, 'C13-GO', 'Go millet', 0, 0),
          counterRow(quinn, 'C13-STOP', 'Stop oats', 1, 0),
          counterRow(quinn, 'C13-WAIT', 'Wait rye', 0, 2),
        ],
      },
      2031,
    );
    const foundPriya = forCarnet(payloads, 'C13001');
    const foundQuinn = forCarnet(payloads, 'C13002');

    expect(foundPriya.no_activity).toBe(true);
    expect(foundPriya.updates).toEqual({
      delegates_added: [],
      delegates_removed: [],
      new_projects: [],
      result_events: [],
    });
    expect(foundPriya.pending).toEqual({
      results_pending_approval: [],
      bilateral_not_synced: [],
      projects_without_delegate: [],
    });
    expect(foundPriya.statistics).toEqual({
      projects_covered: 3,
      projects_with_activity: 0,
      projects_without_results: [
        { project_code: 'C13-BAN', project_title: 'Idle banana' },
        { project_code: 'C13-CAS', project_title: 'Idle cassava' },
      ],
      new_results_in_period: 2,
      results_synced_to_prms_in_period: 0,
      delegate_changes_in_period: 0,
      delegates_per_project: [
        { project_code: 'C13-BAN', project_title: 'Idle banana', delegates: 1 },
        {
          project_code: 'C13-PLA',
          project_title: 'Idle plantain',
          delegates: 2,
        },
        {
          project_code: 'C13-CAS',
          project_title: 'Idle cassava',
          delegates: 8,
        },
      ],
      results_submitted_reporting_year: 5,
      reporting_year: 2031,
    });

    expect(foundQuinn.no_activity).toBe(false);
    expect(foundQuinn.statistics.reporting_year).toBe(2031);
    expect(foundQuinn.updates.delegates_added).toEqual([
      {
        project_code: 'C13-GO',
        project_title: 'Go millet',
        delegate: { name: 'Delegate R', email: 'r.delegate@cgiar.org' },
        actor: { name: 'Actor W' },
        at: '2026-11-19T15:00:00.000Z',
      },
    ]);
    expect(detailCodes(foundQuinn)).not.toContain('C13-WAIT');
  });

  it('keeps one result event per result and event type, dated at the latest stamp', () => {
    const ruth: Who = {
      carnet: 'C14001',
      name: 'Ruth Ibarra',
      email: 'r.ibarra@cgiar.org',
      sec_user_id: 88,
    };
    const sam: Who = {
      carnet: 'C14002',
      name: 'Sam Ortiz',
      email: 's.ortiz@cgiar.org',
      sec_user_id: null,
    };
    const payloads = assemble({
      portfolio: [
        portfolioRow(
          ruth,
          'C14-DUP',
          'Dup maize',
          2,
          '2014-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          ruth,
          'C14-ONE',
          'One sorghum',
          1,
          '2014-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          ruth,
          'C14-QUIET',
          'Quiet teff',
          7,
          '2014-03-01T00:00:00.000Z',
        ),
        portfolioRow(
          sam,
          'C14-PRMS',
          'Prms wheat',
          3,
          '2013-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          sam,
          'C14-OLD',
          'Old barley',
          4,
          '2013-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          sam,
          'C14-OLDER',
          'Older spelt',
          5,
          '2013-03-01T00:00:00.000Z',
        ),
      ],
      statusEvents: [
        eventRow(
          ruth,
          'C14-DUP',
          'Dup maize',
          1401,
          'STAR-1401',
          'Maize hybrid',
          'Knowledge product',
          PiDigestEventEnum.APPROVED,
          '2026-11-21T08:00:00.000Z',
        ),
        eventRow(
          ruth,
          'C14-DUP',
          'Dup maize',
          1401,
          'STAR-1401',
          'Maize hybrid',
          'Knowledge product',
          PiDigestEventEnum.APPROVED,
          '2026-11-19T08:00:00.000Z',
        ),
        eventRow(
          ruth,
          'C14-DUP',
          'Dup maize',
          1401,
          'STAR-1401',
          'Maize hybrid',
          'Capacity sharing',
          PiDigestEventEnum.OICR_APPROVED,
          '2026-11-20T08:00:00.000Z',
        ),
      ],
      prmsAccepted: [
        eventRow(
          ruth,
          'C14-ONE',
          'One sorghum',
          1402,
          'STAR-1402',
          'Sorghum line',
          'Innovation development',
          PiDigestEventEnum.SYNCED_TO_PRMS,
          '2026-11-22T08:00:00.000Z',
        ),
        eventRow(
          sam,
          'C14-PRMS',
          'Prms wheat',
          1403,
          'TIP-1403',
          'Wheat note',
          'Knowledge product',
          PiDigestEventEnum.SYNCED_TO_PRMS,
          '2026-11-23T08:00:00.000Z',
        ),
        eventRow(
          sam,
          'C14-PRMS',
          'Prms wheat',
          1403,
          'TIP-1403',
          'Wheat note',
          'Knowledge product',
          PiDigestEventEnum.SYNCED_TO_PRMS,
          '2026-11-18T12:00:00.000Z',
        ),
      ],
    });
    const foundRuth = forCarnet(payloads, 'C14001');
    const foundSam = forCarnet(payloads, 'C14002');
    const approved = foundRuth.updates.result_events.filter(
      (item) => item.event === PiDigestEventEnum.APPROVED,
    );

    expect(approved).toEqual([
      {
        project_code: 'C14-DUP',
        result_code: 'STAR-1401',
        result_title: 'Maize hybrid',
        indicator: 'Knowledge product',
        event: PiDigestEventEnum.APPROVED,
        at: '2026-11-21T08:00:00.000Z',
      },
    ]);
    expect(
      foundRuth.updates.result_events.filter(
        (item) => item.event === PiDigestEventEnum.OICR_APPROVED,
      ),
    ).toEqual([
      {
        project_code: 'C14-DUP',
        result_code: 'STAR-1401',
        result_title: 'Maize hybrid',
        indicator: 'Capacity sharing',
        event: PiDigestEventEnum.OICR_APPROVED,
        at: '2026-11-20T08:00:00.000Z',
      },
    ]);
    expect(foundRuth.statistics.results_synced_to_prms_in_period).toBe(1);
    expect(detailCodes(foundRuth)).not.toContain('C14-QUIET');
    expect(foundSam.updates.result_events).toEqual([
      {
        project_code: 'C14-PRMS',
        result_code: 'TIP-1403',
        result_title: 'Wheat note',
        indicator: 'Knowledge product',
        event: PiDigestEventEnum.SYNCED_TO_PRMS,
        at: '2026-11-23T08:00:00.000Z',
      },
    ]);
    expect(foundSam.statistics.results_synced_to_prms_in_period).toBe(1);
    expect(detailCodes(foundSam)).not.toContain('C14-OLDER');
  });

  it('lists exactly the projects whose new_in_period is 0', () => {
    const talia: Who = {
      carnet: 'C15001',
      name: 'Talia Berg',
      email: 't.berg@cgiar.org',
      sec_user_id: 15,
    };
    const uma: Who = {
      carnet: 'C15002',
      name: 'Uma Chen',
      email: 'u.chen@cgiar.org',
      sec_user_id: null,
    };
    const payloads = assemble({
      portfolio: [
        portfolioRow(
          talia,
          'C15-BARE',
          'Bare millet',
          0,
          '2012-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          talia,
          'C15-HAS',
          'Has cowpea',
          2,
          '2012-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          talia,
          'C15-QUIET',
          'Quiet fonio',
          4,
          '2012-03-01T00:00:00.000Z',
        ),
        portfolioRow(
          uma,
          'C15-NONE',
          'None amaranth',
          1,
          '2011-04-01T00:00:00.000Z',
        ),
        portfolioRow(
          uma,
          'C15-FOUR',
          'Four quinoa',
          2,
          '2011-05-01T00:00:00.000Z',
        ),
        portfolioRow(uma, 'C15-ONE', 'One chia', 6, '2011-06-01T00:00:00.000Z'),
      ],
      statusEvents: [
        eventRow(
          talia,
          'C15-HAS',
          'Has cowpea',
          1501,
          'STAR-1501',
          'Cowpea release',
          'Innovation development',
          PiDigestEventEnum.APPROVED,
          '2026-11-20T04:00:00.000Z',
        ),
      ],
      resultCounters: [
        counterRow(talia, 'C15-BARE', 'Bare millet', 0, 1),
        counterRow(talia, 'C15-HAS', 'Has cowpea', 3, 2),
        counterRow(talia, 'C15-QUIET', 'Quiet fonio', 0, 0),
        counterRow(uma, 'C15-NONE', 'None amaranth', 0, 4),
        counterRow(uma, 'C15-FOUR', 'Four quinoa', 4, 1),
        counterRow(uma, 'C15-ONE', 'One chia', 1, 0),
      ],
    });
    const foundTalia = forCarnet(payloads, 'C15001');
    const foundUma = forCarnet(payloads, 'C15002');

    expect(foundTalia.statistics.projects_without_results).toEqual([
      { project_code: 'C15-BARE', project_title: 'Bare millet' },
      { project_code: 'C15-QUIET', project_title: 'Quiet fonio' },
    ]);
    expect(foundTalia.statistics.new_results_in_period).toBe(3);
    expect(foundUma.statistics.projects_without_results).toEqual([
      { project_code: 'C15-NONE', project_title: 'None amaranth' },
    ]);
    expect(foundUma.statistics.new_results_in_period).toBe(5);
  });

  it('counts projects with activity per PI', () => {
    const vera: Who = {
      carnet: 'C16001',
      name: 'Vera Diaz',
      email: 'v.diaz@cgiar.org',
      sec_user_id: 16,
    };
    const wes: Who = {
      carnet: 'C16002',
      name: 'Wes Park',
      email: 'w.park@cgiar.org',
      sec_user_id: null,
    };
    const payloads = assemble({
      portfolio: [
        portfolioRow(
          vera,
          'C16-EVENT',
          'Event rice',
          2,
          '2011-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          vera,
          'C16-BARE',
          'Bare oats',
          0,
          '2011-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          vera,
          'C16-QUIET',
          'Quiet rye',
          4,
          '2011-03-01T00:00:00.000Z',
        ),
        portfolioRow(wes, 'C16-NEW', 'New barley', 1, START),
        portfolioRow(
          wes,
          'C16-PEND',
          'Pending spelt',
          3,
          '2010-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          wes,
          'C16-SYNC',
          'Synced einkorn',
          5,
          '2010-02-01T00:00:00.000Z',
        ),
      ],
      statusEvents: [
        eventRow(
          vera,
          'C16-EVENT',
          'Event rice',
          1601,
          'STAR-1601',
          'Rice approved',
          'Knowledge product',
          PiDigestEventEnum.APPROVED,
          '2026-11-19T01:00:00.000Z',
        ),
      ],
      prmsAccepted: [
        eventRow(
          wes,
          'C16-SYNC',
          'Synced einkorn',
          1602,
          'STAR-1602',
          'Einkorn synced',
          'Innovation development',
          PiDigestEventEnum.SYNCED_TO_PRMS,
          '2026-11-22T02:00:00.000Z',
        ),
      ],
      pending: {
        results_pending_approval: [
          refRow(
            wes,
            'C16-PEND',
            'Pending spelt',
            1603,
            'STAR-1603',
            'Spelt waiting',
            'Innovation use',
          ),
        ],
        bilateral_not_synced: [],
      },
      resultCounters: [
        counterRow(vera, 'C16-EVENT', 'Event rice', 1, 1),
        counterRow(vera, 'C16-BARE', 'Bare oats', 0, 0),
        counterRow(vera, 'C16-QUIET', 'Quiet rye', 0, 2),
        counterRow(wes, 'C16-NEW', 'New barley', 1, 0),
        counterRow(wes, 'C16-PEND', 'Pending spelt', 1, 1),
        counterRow(wes, 'C16-SYNC', 'Synced einkorn', 1, 3),
      ],
    });
    const foundVera = forCarnet(payloads, 'C16001');
    const foundWes = forCarnet(payloads, 'C16002');

    expect(foundVera.statistics.projects_with_activity).toBe(2);
    expect(detailCodes(foundVera).sort()).toEqual(['C16-BARE', 'C16-EVENT']);
    expect(
      foundVera.statistics.delegates_per_project.map(
        (item) => item.project_code,
      ),
    ).toEqual(['C16-EVENT', 'C16-BARE', 'C16-QUIET']);
    expect(foundWes.statistics.projects_with_activity).toBe(3);
    expect(detailCodes(foundWes).sort()).toEqual([
      'C16-NEW',
      'C16-PEND',
      'C16-SYNC',
    ]);
  });

  it('defaults a project missing from result counters to zero new results', () => {
    const ximena: Who = {
      carnet: 'C17001',
      name: 'Ximena Ruiz',
      email: 'x.ruiz@cgiar.org',
      sec_user_id: 17,
    };
    const yara: Who = {
      carnet: 'C17002',
      name: 'Yara Cole',
      email: 'y.cole@cgiar.org',
      sec_user_id: null,
    };
    const payloads = assemble({
      portfolio: [
        portfolioRow(
          ximena,
          'C17-MISS',
          'Uncounted millet',
          2,
          '2009-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          ximena,
          'C17-FOUR',
          'Counted four',
          1,
          '2009-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          ximena,
          'C17-ZERO',
          'Explicit zero sorghum',
          3,
          '2009-03-01T00:00:00.000Z',
        ),
        portfolioRow(
          yara,
          'C17-A',
          'Miss alpha',
          1,
          '2008-01-01T00:00:00.000Z',
        ),
        portfolioRow(yara, 'C17-B', 'Miss beta', 2, '2008-02-01T00:00:00.000Z'),
        portfolioRow(
          yara,
          'C17-C',
          'Miss gamma',
          9,
          '2008-03-01T00:00:00.000Z',
        ),
      ],
      statusEvents: [
        eventRow(
          ximena,
          'C17-FOUR',
          'Counted four',
          1701,
          'STAR-1701',
          'Four approved',
          'Knowledge product',
          PiDigestEventEnum.APPROVED,
          '2026-11-21T03:00:00.000Z',
        ),
      ],
      resultCounters: [
        counterRow(ximena, 'C17-FOUR', 'Counted four', 4, 7),
        counterRow(ximena, 'C17-ZERO', 'Explicit zero sorghum', 0, 2),
        counterRow(
          { ...ximena, carnet: 'C17999' },
          'Z17-STRAY',
          'Stray project',
          99,
          99,
        ),
      ],
    });
    const foundXimena = forCarnet(payloads, 'C17001');
    const foundYara = forCarnet(payloads, 'C17002');

    expect(payloads.map((item) => item.pi.carnet)).toEqual([
      'C17001',
      'C17002',
    ]);
    expect(foundXimena.statistics.projects_without_results).toEqual([
      { project_code: 'C17-MISS', project_title: 'Uncounted millet' },
      { project_code: 'C17-ZERO', project_title: 'Explicit zero sorghum' },
    ]);
    expect(foundXimena.statistics.new_results_in_period).toBe(4);
    expect(foundXimena.statistics.results_submitted_reporting_year).toBe(9);
    expect(foundYara.statistics.projects_without_results).toEqual([
      { project_code: 'C17-A', project_title: 'Miss alpha' },
      { project_code: 'C17-B', project_title: 'Miss beta' },
      { project_code: 'C17-C', project_title: 'Miss gamma' },
    ]);
    expect(foundYara.statistics.new_results_in_period).toBe(0);
    expect(foundYara.statistics.results_submitted_reporting_year).toBe(0);
  });

  it('lists delegate assigns and revokes and counts every history row', () => {
    const zoe: Who = {
      carnet: 'C18001',
      name: 'Zoe Martin',
      email: 'z.martin@cgiar.org',
      sec_user_id: 18,
    };
    const alan: Who = {
      carnet: 'C18002',
      name: 'Alan Ives',
      email: 'a.ives@cgiar.org',
      sec_user_id: null,
    };
    const payloads = assemble({
      portfolio: [
        portfolioRow(
          zoe,
          'PROJ-A',
          'Alpha wheat',
          2,
          '2007-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          zoe,
          'PROJ-B',
          'Beta wheat',
          3,
          '2007-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          zoe,
          'PROJ-C',
          'Gamma wheat',
          4,
          '2007-03-01T00:00:00.000Z',
        ),
        portfolioRow(
          alan,
          'PROJ-D',
          'Delta wheat',
          1,
          '2006-01-01T00:00:00.000Z',
        ),
        portfolioRow(
          alan,
          'PROJ-E',
          'Epsilon wheat',
          5,
          '2006-02-01T00:00:00.000Z',
        ),
        portfolioRow(
          alan,
          'PROJ-F',
          'Zeta wheat',
          6,
          '2006-03-01T00:00:00.000Z',
        ),
      ],
      delegateHistory: [
        historyRow(
          zoe,
          'PROJ-A',
          'Alpha wheat',
          'assign',
          'Delegate D',
          'd.delegate@cgiar.org',
          'Actor X',
          '2026-11-19T12:00:00.000Z',
        ),
        historyRow(
          zoe,
          'PROJ-B',
          'Beta wheat',
          'revoke',
          'Delegate E',
          'e.delegate@cgiar.org',
          'Actor Y',
          '2026-11-20T12:00:00.000Z',
        ),
        historyRow(
          zoe,
          'PROJ-GONE',
          'Gone wheat',
          'assign',
          'Delegate Z',
          'z.delegate@cgiar.org',
          'Actor Z',
          '2026-11-21T12:00:00.000Z',
        ),
        historyRow(
          alan,
          'PROJ-D',
          'Delta wheat',
          'assign',
          'Delegate Q',
          'q.delegate@cgiar.org',
          'Actor Q',
          '2026-11-19T13:00:00.000Z',
        ),
        historyRow(
          alan,
          'PROJ-D',
          'Delta wheat',
          'assign',
          'Delegate S',
          's.delegate@cgiar.org',
          'Actor S',
          '2026-11-20T13:00:00.000Z',
        ),
      ],
    });
    const foundZoe = forCarnet(payloads, 'C18001');
    const foundAlan = forCarnet(payloads, 'C18002');

    expect(foundZoe.updates.delegates_added).toEqual([
      {
        project_code: 'PROJ-A',
        project_title: 'Alpha wheat',
        delegate: { name: 'Delegate D', email: 'd.delegate@cgiar.org' },
        actor: { name: 'Actor X' },
        at: '2026-11-19T12:00:00.000Z',
      },
    ]);
    expect(foundZoe.updates.delegates_removed).toEqual([
      {
        project_code: 'PROJ-B',
        project_title: 'Beta wheat',
        delegate: { name: 'Delegate E', email: 'e.delegate@cgiar.org' },
        actor: { name: 'Actor Y' },
        at: '2026-11-20T12:00:00.000Z',
      },
    ]);
    expect(foundZoe.statistics.delegate_changes_in_period).toBe(2);
    expect(detailCodes(foundZoe)).not.toContain('PROJ-C');
    expect(detailCodes(foundZoe)).not.toContain('PROJ-GONE');
    expect(
      foundZoe.statistics.delegates_per_project.map(
        (item) => item.project_code,
      ),
    ).toContain('PROJ-C');

    expect(foundAlan.statistics.delegate_changes_in_period).toBe(2);
    expect(
      foundAlan.updates.delegates_added.map((item) => item.delegate.name),
    ).toEqual(['Delegate Q', 'Delegate S']);
    expect(
      foundAlan.updates.delegates_added.every(
        (item) => item.project_code === 'PROJ-D',
      ),
    ).toBe(true);
    expect(detailCodes(foundAlan)).not.toContain('PROJ-F');
  });

  it('returns no payload when the portfolio is empty', () => {
    const payloads = assemble({
      portfolio: [],
      delegateHistory: [
        historyRow(
          {
            carnet: 'C19001',
            name: 'Nobody',
            email: 'n@cgiar.org',
            sec_user_id: 1,
          },
          'C19-A',
          'Orphan',
          'assign',
          'Delegate D',
          'd@cgiar.org',
          'Actor X',
          '2026-11-19T12:00:00.000Z',
        ),
      ],
      statusEvents: [
        eventRow(
          {
            carnet: 'C19001',
            name: 'Nobody',
            email: 'n@cgiar.org',
            sec_user_id: 1,
          },
          'C19-A',
          'Orphan',
          1901,
          'STAR-1901',
          'Orphan result',
          'Knowledge product',
          PiDigestEventEnum.APPROVED,
          '2026-11-19T12:00:00.000Z',
        ),
      ],
    });

    expect(payloads).toEqual([]);
  });
});
