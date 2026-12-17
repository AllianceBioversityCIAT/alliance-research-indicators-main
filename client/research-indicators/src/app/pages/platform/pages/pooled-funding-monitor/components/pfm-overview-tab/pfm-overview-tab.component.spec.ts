// Overview tab (owner 2026-12-07): three summary donuts and the "What requires your attention" folders.
// Real PfmStoreService over a mocked ApiService; assertions are on the rendered DOM and the store's signals.

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { ApiService } from '@services/api.service';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { CreateResultManagementService } from '@shared/components/all-modals/modals-content/create-result-modal/services/create-result-management.service';
import { PfmGroup, PfmPortfolioProject, PfmQueue, PfmResultRow, PfmSummary, PfmSyncedResultRow, PfmSyncedResultsPage } from '../../pfm.interfaces';
import { PfmStoreService } from '../../services/pfm-store.service';
import { PFM_OV_COLOR, PfmOverviewTabComponent } from './pfm-overview-tab.component';
import { By } from '@angular/platform-browser';
import { Tooltip } from 'primeng/tooltip';
import { PFM_HELP } from '../../pfm-help';
import { signal } from '@angular/core';
import { BilateralMappingService } from '@shared/services/bilateral-mapping.service';
import { RolesService } from '@shared/services/cache/roles.service';
import { ActionsService } from '@services/actions.service';
import { statusColor } from '@shared/constants/pfm-status-colors';

const ok = <T>(data: T) => ({ successfulRequest: true, data });

const project = (code: string, results: number, over: Partial<PfmPortfolioProject> = {}): PfmPortfolioProject => ({
  code,
  name: `Project ${code}`,
  lead_pi: `PI of ${code}`,
  status: 'Ongoing',
  delegates: [],
  results,
  ...over
});

const baseSummary = (over: Partial<PfmSummary> = {}): PfmSummary => ({
  scope: 'mine',
  is_pi_of_any: true,
  kpis: { projects: 5, projects_total: 5, monitored: 20, need_attention: 8, synced: 12, in_prms_scope: 20 },
  pipeline: {
    total: 20,
    in_scope: 20,
    not_synced: 8,
    in_prms: 12,
    out_of_scope: 0,
    stages: [
      { key: 'approved', group: 'in_prms', value: 6 },
      { key: 'pending_review', group: 'in_prms', value: 4 },
      { key: 'rejected', group: 'in_prms', value: 2 },
      { key: 'ready_to_sync', group: 'in_star', value: 9 }
    ]
  },
  sp_coverage: [],
  monthly: [],
  synced_this_year: 0,
  journey: {
    projects: { total: 5, with_results: 3, without_results: 2 },
    star: { draft: 0, submitted: 0, approved: 0 },
    answer: { not_answered: 0, contributes: 0, no_sp: 0 },
    mapping: { incomplete: 0, complete: 0 },
    sync: { ready: 0, synced: 0, rejected: 0 }
  },
  portfolio_projects: [project('P-300', 0), project('P-100', 4), project('P-200', 0, { name: 'Maize', lead_pi: 'Ana Gomez', status: 'Completed' }), project('P-400', 2), project('P-500', 1)],
  ...over
});

const group = (code: string, over: Partial<PfmGroup> = {}): PfmGroup => ({
  code,
  name: `Project ${code}`,
  lead_pi: `PI of ${code}`,
  donor: null,
  result_count: 2,
  attention: 0,
  counts: { approved: 0, pending: 0, rejected: 0, out_of_scope: 0, not_sent: 2 },
  ...over
});

const queueOf = (...groups: PfmGroup[]): PfmQueue => ({
  filter_options: { projects: [], science_programs: [], types: [] },
  chip_counts: { all: 0, attention: 0, mapping: 0, ready: 0, prms_rejected: 0, synced: 0 },
  groups,
  totals: { results: groups.length, projects: groups.length, monitored_total: groups.length }
});

const row = (code: string, over: Partial<PfmResultRow> = {}): PfmResultRow =>
  ({ result_code: `STAR-${code}`, platform_code: 'STAR', official_code: Number(code), star_status_id: 3, snapshot_years: [], title: `Title ${code}`, type: 'Innovation', ...over }) as unknown as PfmResultRow;

const rejRow = (code: string, over: Partial<PfmSyncedResultRow> = {}): PfmSyncedResultRow => ({
  result_code: `STAR-${code}`,
  platform_code: 'STAR',
  is_external: false,
  official_code: Number(code),
  report_year: 2026,
  snapshot_years: [],
  star_status_id: 3,
  title: `Rejected ${code}`,
  indicator_id: 1,
  type: 'Policy Change',
  project_code: 'P-100',
  project_name: 'Project P-100',
  primary_sp: { code: 'SP06', name: 'Climate Action', color: null },
  prms_status: 'Rejected',
  ...over
});

/** Reject on a later tick, as a real HTTP failure does (an already-rejected mock promise is flagged "uncaught" by zone.js). */
const failOnce = (fn: jest.Mock) => fn.mockImplementationOnce(() => new Promise((_, reject) => setTimeout(() => reject(new Error('boom')))));

const rejPage = (total: number, items: PfmSyncedResultRow[]): PfmSyncedResultsPage => ({ items, total, page: 1, limit: 10 });

describe('PfmOverviewTabComponent', () => {
  let api: { GET_PfmQueue: jest.Mock; GET_PfmProjectResults: jest.Mock; GET_PfmSyncedResults: jest.Mock; GET_PfmSummary: jest.Mock };
  let modals: { openModal: jest.Mock };
  let createMgmt: { setContractId: jest.Mock; setPresetFromProjectResultsTable: jest.Mock; setResultCreationEntryContext: jest.Mock };
  let bilateral: { deactivate: jest.Mock; activate: jest.Mock };
  let roles: { isAdmin: ReturnType<typeof signal<boolean>> };
  let actions: { showToast: jest.Mock; showGlobalAlert: jest.Mock };
  let store: PfmStoreService;
  let fixture: ComponentFixture<PfmOverviewTabComponent>;
  let el: HTMLElement;

  const q = (id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const all = (id: string) => Array.from(el.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
  const flush = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const settle = async () => {
    await new Promise(r => setTimeout(r));
    await flush();
  };
  const card = (key: string) => q(`pfm-overview-card-${key}`)!;
  const total = (key: string) => card(key).querySelector('[data-testid="pfm-overview-total"]')?.textContent?.trim();
  // The Results Center paginator (PrimeNG): its own classes, not ours
  const pager = () => el.querySelector('[data-testid="pfm-folder-pager"]');
  const pagerInfo = () => pager()?.querySelector('.p-paginator-current')?.textContent?.trim();
  const pageLinks = () => Array.from(pager()?.querySelectorAll('.p-paginator-page') ?? []) as HTMLButtonElement[];
  const pageButtons = () => pageLinks().map(b => b.textContent?.trim());
  const pagerBtn = (which: 'first' | 'prev' | 'next' | 'last') => pager()!.querySelector(`.p-paginator-${which}`) as HTMLButtonElement;
  // The Results Center search box: Enter asks straight away (typing waits for the pause)
  const searchInput = () => q('pfm-folder-search')!.querySelector('input') as HTMLInputElement;
  const typeSearch = async (v: string) => {
    const input = searchInput();
    input.value = v;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await flush();
  };
  const clearButton = () => Array.from(q('pfm-folder-search')!.querySelectorAll('button')).find(b => b.textContent?.includes('Clear Filters')) as HTMLButtonElement;

  function build(summary: PfmSummary = baseSummary()): void {
    TestBed.configureTestingModule({
      imports: [PfmOverviewTabComponent],
      providers: [
        PfmStoreService,
        provideRouter([]),
        { provide: ApiService, useValue: api },
        { provide: AllModalsService, useValue: modals },
        { provide: CreateResultManagementService, useValue: createMgmt },
        { provide: BilateralMappingService, useValue: bilateral },
        { provide: RolesService, useValue: roles },
        { provide: ActionsService, useValue: actions },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } }
      ]
    });
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    store = TestBed.inject(PfmStoreService);
    fixture = TestBed.createComponent(PfmOverviewTabComponent);
    fixture.componentRef.setInput('summary', summary);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  beforeEach(() => {
    sessionStorage.clear();
    api = {
      GET_PfmSummary: jest.fn().mockResolvedValue(ok(baseSummary())),
      GET_PfmQueue: jest.fn().mockResolvedValue(ok(queueOf(group('P-200'), group('P-100'), group('P-900', { result_count: 0 })))),
      GET_PfmProjectResults: jest.fn().mockImplementation((code: string) => Promise.resolve(ok([row(code === 'P-100' ? '11' : '22'), row(code === 'P-100' ? '12' : '23')]))),
      GET_PfmSyncedResults: jest.fn().mockResolvedValue(ok(rejPage(2, [rejRow('31'), rejRow('32')])))
    };
    modals = { openModal: jest.fn() };
    createMgmt = { setContractId: jest.fn(), setPresetFromProjectResultsTable: jest.fn(), setResultCreationEntryContext: jest.fn() };
    bilateral = {
      deactivate: jest.fn().mockResolvedValue({ ok: true, data: { id: 7, is_active: false } }),
      activate: jest.fn().mockResolvedValue({ ok: true, data: { id: 7, is_active: true } })
    };
    roles = { isAdmin: signal(false) };
    actions = { showToast: jest.fn(), showGlobalAlert: jest.fn() };
  });

  describe('summary cards', () => {
    beforeEach(() => build());

    it('shows the note, three cards and their totals', () => {
      expect(q('pfm-overview-note')?.textContent).toContain('Automatic synchronization with PRMS.');
      expect(all('pfm-overview-slice').length).toBeGreaterThan(0);
      expect(card('projects').querySelector('h2')?.textContent?.trim()).toBe('Alliance W3/BLTR projects mapped to the CGIAR Portfolio');
      expect(card('results').querySelector('h2')?.textContent?.trim()).toBe('W3/BLTR projects mapped results reported in STAR');
      expect(card('rejection').querySelector('h2')?.textContent?.trim()).toBe('CGIAR (PRMS) QA rejection rate');
      expect(total('projects')).toBe('5');
      // synced (12) + not contributing (0) + not yet finalized (8)
      expect(total('results')).toBe('20');
      // rejected 2 of the 12 results in PRMS
      expect(total('rejection')).toBe('2/12');
      expect(card('rejection').querySelector('[data-testid="pfm-overview-note-line"]')?.textContent?.trim()).toBe(
        '16.7% of the results in CGIAR (PRMS) were rejected in QA.'
      );
      expect(card('projects').querySelector('[data-testid="pfm-overview-note-line"]')).toBeNull();
    });

    it('legend rows carry their numbers', () => {
      const row = (key: string) => Array.from(q(`pfm-overview-item-${key}`)!.querySelectorAll('span')).map(x => x.textContent?.trim()).filter(Boolean);
      expect(row('with')).toEqual(['With results', '3']);
      expect(row('without')).toEqual(['No results yet', '2']);
      expect(row('sent')).toEqual(['Finalized and synced with PRMS', '12']);
      expect(row('no_sp')).toEqual(['Finalized - Not contributing to SP/A', '0']);
      expect(row('not_sent')).toEqual(['Not yet finalized', '8']);
      expect(row('rejected')).toEqual(['Rejected in QA', '2']);
      expect(row('not_rejected')).toEqual(['Approved or pending QA', '10']);
    });

    it('"With results" and "Approved or pending QA" are plain rows, every other legend row is a button', () => {
      expect(q('pfm-overview-item-with')?.tagName).toBe('DIV');
      expect(q('pfm-overview-item-not_rejected')?.tagName).toBe('DIV');
      expect(q('pfm-overview-item-no_sp')?.tagName).toBe('DIV');
      for (const key of ['without', 'sent', 'not_sent', 'rejected']) {
        expect(q(`pfm-overview-item-${key}`)?.tagName).toBe('BUTTON');
      }
    });

    it('slice colours are the mockup tokens, card by card', () => {
      const strokes = (key: string) => Array.from(card(key).querySelectorAll('[data-testid="pfm-overview-slice"]')).map(c => c.getAttribute('stroke'));
      expect(strokes('projects')).toEqual([PFM_OV_COLOR.withResults, PFM_OV_COLOR.noResults]);
      expect(strokes('results')).toEqual([PFM_OV_COLOR.sent, PFM_OV_COLOR.noSp, PFM_OV_COLOR.notSent]);
      // Not contributing wears the No SP contribution status colour, as its table tag does
      expect(PFM_OV_COLOR.noSp).toBe(statusColor({ mapping: 'No SP contribution' }));
      expect(strokes('rejection')).toEqual([PFM_OV_COLOR.rejectedCard, PFM_OV_COLOR.notRejected]);
      // 'Approved or pending QA' is the navy of the other 'all good' slices, not the empty grey
      expect(PFM_OV_COLOR.notRejected).toBe(PFM_OV_COLOR.sent);
      expect(PFM_OV_COLOR.notRejected).not.toBe('var(--ac-state-empty)');
      expect(strokes('rejection')[0]).toBe('var(--ac-pfm-ov-rejected-deep)');
    });

    it('the rejection donut is the rejected share of the results in PRMS (2 of 12)', () => {
      const slices = Array.from(card('rejection').querySelectorAll('[data-testid="pfm-overview-slice"]'));
      const dash = slices.map(s => Number(s.getAttribute('stroke-dasharray')!.split(' ')[0]));
      expect(dash[0]).toBeCloseTo(16.67, 1);
      expect(dash[1]).toBeCloseTo(83.33, 1);
    });

    it('a donut slice is its share of the total, starting at 12 o\'clock', () => {
      const slices = Array.from(card('results').querySelectorAll('[data-testid="pfm-overview-slice"]'));
      // 12 of 20 = 60 %, then 0 %, then 8 of 20 = 40 % starting after the first
      expect(slices.map(s => s.getAttribute('stroke-dasharray'))).toEqual(['60 40', '0 100', '40 60']);
      expect(slices.map(s => s.getAttribute('stroke-dashoffset'))).toEqual(['25', '-35', '-35']);
    });

    it('results card: synced, approved but not contributing, and everything else not yet finalized', () => {
      // 25 results: 12 in PRMS, 3 approved and answered "No", 10 left (draft, submitted, or contribution not filled)
      fixture.componentRef.setInput(
        'summary',
        baseSummary({
          pipeline: { ...baseSummary().pipeline, total: 25, out_of_scope: 5 },
          journey: { ...baseSummary().journey!, answer: { not_answered: 1, contributes: 4, no_sp: 3 } }
        })
      );
      fixture.detectChanges();
      const row = (key: string) => Array.from(q(`pfm-overview-item-${key}`)!.querySelectorAll('span')).map(x => x.textContent?.trim()).filter(Boolean);
      expect(total('results')).toBe('25');
      expect(row('sent')).toEqual(['Finalized and synced with PRMS', '12']);
      expect(row('no_sp')).toEqual(['Finalized - Not contributing to SP/A', '3']);
      expect(row('not_sent')).toEqual(['Not yet finalized', '10']);
      const dash = Array.from(card('results').querySelectorAll('[data-testid="pfm-overview-slice"]')).map(s => Number(s.getAttribute('stroke-dasharray')!.split(' ')[0]));
      expect(dash).toEqual([48, 12, 40]);
    });

    it('results card on an older server without the journey: nothing is counted as not contributing', () => {
      fixture.componentRef.setInput('summary', baseSummary({ journey: undefined }));
      fixture.detectChanges();
      expect(q('pfm-overview-item-no_sp')?.textContent).toContain('0');
      expect(q('pfm-overview-item-not_sent')?.textContent).toContain('8');
      expect(total('results')).toBe('20');
    });

    it('an empty card draws no share (no division by zero)', () => {
      fixture.componentRef.setInput('summary', baseSummary({ portfolio_projects: [], pipeline: { total: 0, in_scope: 0, not_synced: 0, in_prms: 0, out_of_scope: 0, stages: [] } }));
      fixture.detectChanges();
      expect(total('results')).toBe('0');
      expect(total('rejection')).toBe('0/0');
      expect(card('rejection').querySelector('[data-testid="pfm-overview-note-line"]')?.textContent?.trim()).toBe(
        '0.0% of the results in CGIAR (PRMS) were rejected in QA.'
      );
      const dashes = Array.from(card('rejection').querySelectorAll('[data-testid="pfm-overview-slice"]')).map(s => s.getAttribute('stroke-dasharray'));
      expect(dashes).toEqual(['0 100', '0 100']);
      expect(Array.from(card('results').querySelectorAll('[data-testid="pfm-overview-slice"]')).map(s => s.getAttribute('stroke-dasharray'))).toEqual(['0 100', '0 100', '0 100']);
    });

    it('older servers without the journey: the projects card is counted from the portfolio projects', () => {
      fixture.componentRef.setInput('summary', baseSummary({ journey: undefined }));
      fixture.detectChanges();
      expect(total('projects')).toBe('5');
      expect(q('pfm-overview-item-with')?.textContent).toContain('3');
      expect(q('pfm-overview-item-without')?.textContent).toContain('2');
    });
  });

  describe('legend clicks', () => {
    beforeEach(() => build());

    it('"No results yet" opens the no-results folder', () => {
      store.setAttentionTab('notsent');
      fixture.detectChanges();
      q('pfm-overview-item-without')!.click();
      expect(store.attentionTab()).toBe('nores');
    });

    it('"Not yet finalized" opens the not-sent folder', () => {
      q('pfm-overview-item-not_sent')!.click();
      expect(store.attentionTab()).toBe('notsent');
    });

    it('"Rejected in QA" opens the rejected folder, which loads its list', async () => {
      q('pfm-overview-item-rejected')!.click();
      await settle();
      expect(store.attentionTab()).toBe('rej');
      expect(api.GET_PfmSyncedResults).toHaveBeenCalledWith(expect.objectContaining({ status: 'rejected' }));
    });

    it('"Finalized and synced with PRMS" opens Stats with the sent list unfiltered', async () => {
      const spy = jest.spyOn(store, 'openSentList');
      q('pfm-overview-item-sent')!.click();
      expect(spy).toHaveBeenCalledWith(null);
      await settle();
      expect(store.tab()).toBe('stats');
      expect(store.sentOpen()).toBe(true);
      expect(store.sentFilter()).toBeNull();
      expect(api.GET_PfmSyncedResults).toHaveBeenCalledWith(expect.objectContaining({ status: null, page: 1 }));
    });

    it('"With results" and "Approved or pending QA" do nothing', () => {
      const before = { tab: store.tab(), folder: store.attentionTab(), sent: store.sentOpen() };
      q('pfm-overview-item-with')!.click();
      q('pfm-overview-item-not_rejected')!.click();
      expect({ tab: store.tab(), folder: store.attentionTab(), sent: store.sentOpen() }).toEqual(before);
    });

    it('pickItem ignores a row without a destination', () => {
      fixture.componentInstance.pickItem({ key: 'x', label: 'x', value: 1, color: 'c' });
      expect(store.attentionTab()).toBe('nores');
    });
  });

  describe('folders', () => {
    beforeEach(() => build());

    it('three tabs with the counts of the summary: projects without results, not sent, rejected', () => {
      const tabs = Array.from(el.querySelectorAll('[aria-label="Pending actions"] [role="tab"]'));
      expect(tabs.map(t => t.querySelector('span')?.textContent?.trim())).toEqual([
        'W3/BLTR mapped projects with no results reported yet',
        'W3/BLTR projects mapped results not yet finalized',
        'Synced W3/BLTR mapped projects results rejected in CGIAR (PRMS) QA'
      ]);
      expect(all('pfm-folder-count').map(c => c.textContent?.trim())).toEqual(['2', '8', '2']);
      expect(tabs.map(t => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
      expect(tabs.map(t => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
      expect(q('pfm-folder-panel-nores')?.getAttribute('aria-labelledby')).toBe('pfm-folder-tab-nores');
    });

    it('a click selects the folder and shows its panel', async () => {
      q('pfm-folder-notsent')!.click();
      await settle();
      expect(q('pfm-folder-notsent')?.getAttribute('aria-selected')).toBe('true');
      expect(q('pfm-folder-panel-notsent')).not.toBeNull();
      expect(q('pfm-folder-panel-nores')).toBeNull();
    });

    it('arrows, Home and End move and activate the folders and move the focus, wrapping', async () => {
      const press = async (id: string, key: string) => {
        q(id)!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await settle();
      };
      await press('pfm-folder-nores', 'ArrowRight');
      expect(store.attentionTab()).toBe('notsent');
      expect(document.activeElement).toBe(q('pfm-folder-notsent'));
      await press('pfm-folder-notsent', 'End');
      expect(store.attentionTab()).toBe('rej');
      await press('pfm-folder-rej', 'ArrowRight'); // wraps
      expect(store.attentionTab()).toBe('nores');
      await press('pfm-folder-nores', 'ArrowLeft'); // wraps back
      expect(store.attentionTab()).toBe('rej');
      await press('pfm-folder-rej', 'Home');
      expect(store.attentionTab()).toBe('nores');
      await press('pfm-folder-nores', 'ArrowRight');
      await press('pfm-folder-notsent', 'ArrowLeft');
      expect(store.attentionTab()).toBe('nores');
    });

    it('ignores other keys', async () => {
      const ev = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
      q('pfm-folder-nores')!.dispatchEvent(ev);
      await flush();
      expect(ev.defaultPrevented).toBe(false);
      expect(store.attentionTab()).toBe('nores');
    });
  });

  describe('Projects with no results yet', () => {
    beforeEach(() => build());

    it('lists only the projects without results, sorted by code, with PI, status and a Create result button', () => {
      const rows = Array.from(el.querySelectorAll('[data-testid^="pfm-nores-row-"]'));
      expect(rows.map(r => r.getAttribute('data-testid'))).toEqual(['pfm-nores-row-P-200', 'pfm-nores-row-P-300']);
      const first = q('pfm-nores-row-P-200')!;
      expect(first.textContent).toContain('Maize');
      expect(first.textContent).toContain('Ana Gomez');
      expect(first.textContent).toContain('No results reported');
      expect(first.querySelector('[data-testid="pfm-nores-status"]')?.textContent).toContain('Completed');
      expect(q('pfm-nores-row-P-300')?.querySelector('[data-testid="pfm-nores-status"]')?.textContent).toContain('Ongoing');
      expect(q('pfm-nores-create-P-200')).not.toBeNull();
    });

    it('shows the PI delegates, marking an inactive one, or a dash when there are none', () => {
      fixture.componentRef.setInput(
        'summary',
        baseSummary({
          portfolio_projects: [
            project('P-1', 0, { delegates: [{ name: 'Lia', email: null, is_active: true }, { name: 'Omar', email: 'o@x.org', is_active: false }] }),
            project('P-2', 0)
          ]
        })
      );
      fixture.detectChanges();
      expect(q('pfm-nores-row-P-1')?.querySelector('[data-testid="pfm-nores-delegates"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Lia, Omar (inactive)');
      expect(q('pfm-nores-row-P-2')?.querySelector('[data-testid="pfm-nores-delegates"]')?.textContent?.trim()).toBe('—');
    });

    it('a project without name or PI shows a dash', () => {
      fixture.componentRef.setInput('summary', baseSummary({ portfolio_projects: [project('P-1', 0, { name: null, lead_pi: null })] }));
      fixture.detectChanges();
      const text = q('pfm-nores-row-P-1')?.textContent ?? '';
      expect(text).toContain('—');
      expect(text).not.toContain('null');
    });

    it('search matches code, name and PI; no match shows the search text; clearing brings the list back', async () => {
      const type = typeSearch;
      expect(searchInput().getAttribute('placeholder')).toBe('Find a project by code, name or Principal Investigator');
      await type('maize');
      expect(el.querySelectorAll('[data-testid^="pfm-nores-row-"]')).toHaveLength(1);
      await type('ana gomez');
      expect(q('pfm-nores-row-P-200')).not.toBeNull();
      await type('p-300');
      expect(q('pfm-nores-row-P-300')).not.toBeNull();
      expect(q('pfm-nores-row-P-200')).toBeNull();
      await type('zzz');
      expect(q('pfm-folder-empty')?.textContent?.trim()).toBe('No project matches this search.');
      clearButton().click();
      await flush();
      expect(el.querySelectorAll('[data-testid^="pfm-nores-row-"]')).toHaveLength(2);
      expect(store.attentionSearch().nores).toBe('');
    });

    it('with every project holding a result it says so', () => {
      fixture.componentRef.setInput('summary', baseSummary({ portfolio_projects: [project('P-1', 3)] }));
      fixture.detectChanges();
      expect(q('pfm-folder-empty')?.textContent?.trim()).toBe('✓ Every project has at least one result.');
      expect(q('pfm-nores-table')).toBeNull();
    });

    it('Create result presets the contract and opens the create-result modal', () => {
      q('pfm-nores-create-P-200')!.click();
      expect(createMgmt.setContractId).toHaveBeenCalledWith('P-200');
      expect(createMgmt.setPresetFromProjectResultsTable).toHaveBeenCalledWith(true);
      expect(createMgmt.setResultCreationEntryContext).toHaveBeenCalledWith('project');
      expect(modals.openModal).toHaveBeenCalledWith('createResult');
    });

    it('leaving the tab resets the create-result presets', () => {
      createMgmt.setContractId.mockClear();
      fixture.destroy();
      expect(createMgmt.setContractId).toHaveBeenCalledWith(null);
      expect(createMgmt.setPresetFromProjectResultsTable).toHaveBeenLastCalledWith(false);
      expect(createMgmt.setResultCreationEntryContext).toHaveBeenLastCalledWith(null);
    });
  });

  describe('No results this year (mark, view comment, reactivate)', () => {
    const mapping = (over: Partial<NonNullable<PfmPortfolioProject['mapping']>> = {}) => ({
      id: 7,
      is_active: true,
      justification: null,
      changed_at: null,
      changed_by: null,
      ...over
    });
    const marked = mapping({ is_active: false, justification: 'Field season moved to 2027', changed_at: '2026-12-01T10:00:00.000Z', changed_by: 'Jane Doe' });
    const summaryWith = (...projects: PfmPortfolioProject[]) => baseSummary({ report_year: 2026, portfolio_projects: projects });
    // The dialog is appended to <body>, outside the fixture.
    const inBody = (id: string) => document.body.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
    const typeJustification = (v: string) => {
      const t = inBody('pfm-nores-justification') as HTMLTextAreaElement;
      t.value = v;
      t.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    it('a project with an active mapping and no results gets Create result and "No contributing", one size each', () => {
      build(summaryWith(project('P-1', 0, { mapping: mapping() })));
      expect(q('pfm-nores-create-P-1')).not.toBeNull();
      // The label, after the header-style icon (its ligature text is aria-hidden)
      const mark = q('pfm-nores-mark-P-1')!;
      expect(mark.querySelector('.material-symbols-rounded')?.getAttribute('aria-hidden')).toBe('true');
      expect(mark.textContent?.replace(mark.querySelector('.material-symbols-rounded')?.textContent ?? '', '').trim()).toBe('No contributing');
      // With two buttons both take the width of the longest one; a lone button keeps its own width
      expect(q('pfm-nores-row-P-1')!.querySelector('[data-testid="pfm-nores-actions"]')?.className).toContain('[&:has(>:nth-child(2))>*]:min-w-[9rem]');
      expect(q('pfm-nores-marked-P-1')).toBeNull();
    });

    it('no mark button without a mapping, or for someone else\'s projects (Whole portfolio, not an admin)', () => {
      build(summaryWith(project('P-1', 0), project('P-2', 0, { mapping: mapping() })));
      expect(q('pfm-nores-mark-P-1')).toBeNull();
      expect(q('pfm-nores-mark-P-2')).not.toBeNull();
      store.scope.set('all');
      fixture.detectChanges();
      expect(q('pfm-nores-mark-P-2')).toBeNull();
      roles.isAdmin.set(true);
      fixture.detectChanges();
      expect(q('pfm-nores-mark-P-2')).not.toBeNull();
    });

    it('marking asks for a justification, inactivates the mapping with it, and reloads the summary', async () => {
      build(summaryWith(project('P-1', 0, { mapping: mapping() })));
      api.GET_PfmSummary.mockClear();
      q('pfm-nores-mark-P-1')!.click();
      await flush();
      const save = () => inBody('pfm-nores-save') as HTMLButtonElement;
      expect(inBody('pfm-nores-dialog')).not.toBeNull();
      expect(save().disabled).toBe(true);
      typeJustification('   ');
      expect(save().disabled).toBe(true);
      typeJustification('  No field work this year  ');
      expect(save().disabled).toBe(false);
      save().click();
      await settle();
      expect(bilateral.deactivate).toHaveBeenCalledWith(7, 'No field work this year');
      expect(actions.showToast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
      expect(api.GET_PfmSummary).toHaveBeenCalled();
      expect(fixture.componentInstance.noResultsDialog()).toBeNull();
    });

    it('a refused mark keeps the dialog open with the server message', async () => {
      bilateral.deactivate.mockResolvedValueOnce({ ok: false, status: 409, message: 'This project already has results for 2026' });
      build(summaryWith(project('P-1', 0, { mapping: mapping() })));
      q('pfm-nores-mark-P-1')!.click();
      await flush();
      typeJustification('No field work');
      (inBody('pfm-nores-save') as HTMLButtonElement).click();
      await settle();
      expect(inBody('pfm-nores-error')?.textContent?.trim()).toBe('This project already has results for 2026');
      expect(fixture.componentInstance.noResultsDialog()?.mode).toBe('mark');
      expect(actions.showToast).not.toHaveBeenCalled();
    });

    it('a marked project stays in the folder with View comment and Reactivate instead of Create result', () => {
      build(summaryWith(project('P-1', 0, { mapping: marked }), project('P-2', 0, { mapping: mapping() })));
      expect(q('pfm-nores-row-P-1')).not.toBeNull();
      expect(q('pfm-nores-marked-P-1')?.textContent).toContain('Not contributing in 2026');
      // Darker than the grey wash of its row, so the tag still stands out
      expect(q('pfm-nores-marked-P-1')?.className).toContain('bg-[var(--ac-grey-300)]');
      expect(q('pfm-nores-marked-P-1')?.className).toContain('text-[var(--ac-grey-800)]');
      expect(q('pfm-nores-create-P-1')).toBeNull();
      expect(q('pfm-nores-mark-P-1')).toBeNull();
      expect(q('pfm-nores-comment-P-1')).not.toBeNull();
      expect(q('pfm-nores-reactivate-P-1')).not.toBeNull();
    });

    it('a marked row is greyed out with a grey bar down the left; an unmarked row is not', () => {
      build(summaryWith(project('P-1', 0, { mapping: marked }), project('P-2', 0, { mapping: mapping() })));
      const markedRow = q('pfm-nores-row-P-1')!;
      expect(markedRow.getAttribute('data-marked')).toBe('true');
      expect(markedRow.className).toContain('text-[14px]');
      expect(markedRow.className).toContain('!bg-[color-mix(in_srgb,var(--ac-grey-500)_12%,var(--ac-white-1))]');
      expect(markedRow.className).toContain('[&>td:first-child]:shadow-[inset_3px_0_0_0_var(--ac-grey-500)]');
      const plainRow = q('pfm-nores-row-P-2')!;
      expect(plainRow.getAttribute('data-marked')).toBeNull();
      expect(plainRow.className).toContain('text-[14px]');
      expect(plainRow.className).not.toContain('--ac-grey-500');
    });

    it('View comment shows the justification, who marked it and when', async () => {
      build(summaryWith(project('P-1', 0, { mapping: marked })));
      q('pfm-nores-comment-P-1')!.click();
      await flush();
      expect(inBody('pfm-nores-comment')?.textContent).toContain('Field season moved to 2027');
      expect(inBody('pfm-nores-comment-meta')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Marked by Jane Doe on Dec 1, 2026');
      expect(inBody('pfm-nores-justification')).toBeNull();
    });

    it('Reactivate asks first, then activates the mapping and reloads the summary', async () => {
      build(summaryWith(project('P-1', 0, { mapping: marked })));
      api.GET_PfmSummary.mockClear();
      q('pfm-nores-reactivate-P-1')!.click();
      expect(bilateral.activate).not.toHaveBeenCalled();
      const alert = actions.showGlobalAlert.mock.calls[0][0];
      expect(alert.detail).toContain('P-1');
      alert.confirmCallback.event();
      await settle();
      expect(bilateral.activate).toHaveBeenCalledWith(7);
      expect(api.GET_PfmSummary).toHaveBeenCalled();
    });

    it('someone who cannot change it only reads the comment', async () => {
      build(summaryWith(project('P-1', 0, { mapping: marked })));
      store.scope.set('all');
      fixture.detectChanges();
      expect(q('pfm-nores-comment-P-1')).not.toBeNull();
      expect(q('pfm-nores-reactivate-P-1')).toBeNull();
      q('pfm-nores-comment-P-1')!.click();
      await flush();
      expect(inBody('pfm-nores-dialog-reactivate')).toBeNull();
    });

    it('older servers without the journey: a marked project is not counted in the projects card', () => {
      build(baseSummary({ journey: undefined as never, portfolio_projects: [project('P-1', 0, { mapping: marked }), project('P-2', 0), project('P-3', 2)] }));
      expect(total('projects')).toBe('2');
    });
  });

  describe('Results not yet sent to CGIAR', () => {
    const openFolder = async () => {
      await store.loadQueue();
      q('pfm-folder-notsent')!.click();
      await settle();
    };

    it('shows a skeleton until the queue arrives (construct, then resolve: KZ-015)', async () => {
      let resolve!: (v: unknown) => void;
      api.GET_PfmQueue.mockReturnValue(new Promise(r => (resolve = r)));
      build();
      void store.loadQueue();
      q('pfm-folder-notsent')!.click();
      await flush();
      expect(q('pfm-notsent-skeleton')).not.toBeNull();
      expect(q('pfm-folder-empty')).toBeNull();

      resolve(ok(queueOf(group('P-100'))));
      await settle();
      expect(q('pfm-notsent-skeleton')).toBeNull();
      expect(q('pfm-notsent-group-P-100')).not.toBeNull();
    });

    it('an error shows the message with Retry, which loads again', async () => {
      failOnce(api.GET_PfmQueue);
      build();
      await store.loadQueue();
      q('pfm-folder-notsent')!.click();
      await settle();
      expect(q('pfm-notsent-error')?.textContent).toContain('The results could not be loaded.');
      expect(q('pfm-notsent-skeleton')).toBeNull();

      (q('pfm-notsent-error')!.querySelector('button') as HTMLButtonElement).click();
      await settle();
      expect(q('pfm-notsent-error')).toBeNull();
      expect(q('pfm-notsent-group-P-100')).not.toBeNull();
      expect(api.GET_PfmQueue).toHaveBeenCalledTimes(2);
    });

    it('lists the projects with results to send, sorted by code, collapsed, with their counts', async () => {
      build();
      await openFolder();
      const groups = Array.from(el.querySelectorAll('[data-testid^="pfm-notsent-group-"]')).map(g => g.getAttribute('data-testid'));
      // P-900 has no result to send and is left out
      expect(groups).toEqual(['pfm-notsent-group-P-100', 'pfm-notsent-group-P-200']);
      expect(q('pfm-notsent-group-P-100')?.textContent).toContain('Project P-100');
      expect(q('pfm-notsent-group-P-100')?.textContent).toContain('Principal Investigator: PI of P-100');
      expect(q('pfm-notsent-group-P-100')?.querySelector('[data-testid="pfm-notsent-count"]')?.textContent?.trim()).toBe('2 not sent');
      expect(q('pfm-notsent-toggle-P-100')?.getAttribute('aria-expanded')).toBe('false');
      expect(api.GET_PfmProjectResults).not.toHaveBeenCalled();
      expect(api.GET_PfmQueue).toHaveBeenCalledWith(expect.objectContaining({ chip: 'need_attention' }));
    });

    it('a project without a name shows its code, and without a PI a dash', async () => {
      api.GET_PfmQueue.mockResolvedValue(ok(queueOf(group('P-100', { name: null, lead_pi: null }))));
      build();
      await openFolder();
      const text = q('pfm-notsent-group-P-100')?.textContent ?? '';
      expect(text).toContain('Principal Investigator: —');
      expect(q('pfm-notsent-toggle-P-100')?.querySelectorAll('span')[2]?.textContent?.trim()).toBe('P-100');
    });

    it('opening a project loads its rows once and renders them with a link that carries from=pfm-monitor', async () => {
      build();
      await openFolder();
      q('pfm-notsent-toggle-P-100')!.click();
      await settle();

      expect(q('pfm-notsent-toggle-P-100')?.getAttribute('aria-expanded')).toBe('true');
      expect(api.GET_PfmProjectResults).toHaveBeenCalledTimes(1);
      expect(api.GET_PfmProjectResults).toHaveBeenCalledWith('P-100', expect.objectContaining({ scope: 'mine', chip: 'need_attention' }));
      const rows = all('pfm-notsent-row');
      expect(rows.map(r => r.getAttribute('data-result-code'))).toEqual(['STAR-11', 'STAR-12']);
      expect(rows[0].textContent).toContain('Title 11');
      expect(rows[0].textContent).toContain('Innovation');
      expect(rows[0].textContent).toContain('STAR');
      expect(rows[0].textContent).toContain('011');
      const href = rows[0].querySelector('[data-testid="pfm-notsent-open"]')?.getAttribute('href');
      expect(href).toBe('/result/STAR-11?from=pfm-monitor');

      // collapse and reopen: no second request
      q('pfm-notsent-toggle-P-100')!.click();
      await flush();
      expect(all('pfm-notsent-row')).toHaveLength(0);
      q('pfm-notsent-toggle-P-100')!.click();
      await settle();
      expect(api.GET_PfmProjectResults).toHaveBeenCalledTimes(1);
    });

    it('an approved result with snapshots links to its latest version, and a TIP result carries the TIP badge', async () => {
      api.GET_PfmProjectResults.mockResolvedValue(ok([row('41', { star_status_id: 6, snapshot_years: [2024, 2025] }), row('42', { is_external: true, platform_code: 'TIP', title: null })]));
      build();
      await openFolder();
      q('pfm-notsent-toggle-P-100')!.click();
      await settle();
      const rows = all('pfm-notsent-row');
      expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('/result/STAR-41/general-information?version=2025&from=pfm-monitor');
      expect(rows[1].textContent).toContain('TIP');
      // a result without a title shows its code
      expect(rows[1].textContent).toContain('STAR-42');
    });

    it('a row without an indicator shows a dash', async () => {
      api.GET_PfmProjectResults.mockResolvedValue(ok([row('41', { type: null })]));
      build();
      await openFolder();
      q('pfm-notsent-toggle-P-100')!.click();
      await settle();
      expect(q('pfm-notsent-group-P-100')?.querySelector('[data-testid="pfm-notsent-row"]')?.textContent).toContain('—');
    });

    it('shows a loading block while the rows arrive, and an error with Retry when they fail', async () => {
      let resolve!: (v: unknown) => void;
      api.GET_PfmProjectResults.mockReturnValueOnce(new Promise(r => (resolve = r)));
      build();
      await openFolder();
      q('pfm-notsent-toggle-P-100')!.click();
      await flush();
      expect(q('pfm-notsent-group-P-100')?.querySelector('[aria-busy="true"]')).not.toBeNull();
      expect(all('pfm-notsent-row')).toHaveLength(0);
      resolve(ok([row('11')]));
      await settle();
      expect(all('pfm-notsent-row')).toHaveLength(1);

      failOnce(api.GET_PfmProjectResults);
      q('pfm-notsent-toggle-P-200')!.click();
      await settle();
      const alert = q('pfm-notsent-group-P-200')?.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('The results of P-200 could not be loaded.');
      (alert!.querySelector('button') as HTMLButtonElement).click();
      await settle();
      expect(q('pfm-notsent-group-P-200')?.querySelector('[role="alert"]')).toBeNull();
      expect(q('pfm-notsent-group-P-200')?.querySelectorAll('[data-testid="pfm-notsent-row"]')).toHaveLength(2);
    });

    it('Expand all opens every project on the page, Collapse all closes them', async () => {
      build();
      await openFolder();
      q('pfm-expand-all')!.click();
      await settle();
      expect(q('pfm-notsent-toggle-P-100')?.getAttribute('aria-expanded')).toBe('true');
      expect(q('pfm-notsent-toggle-P-200')?.getAttribute('aria-expanded')).toBe('true');
      expect(api.GET_PfmProjectResults).toHaveBeenCalledTimes(2);
      expect(all('pfm-notsent-row')).toHaveLength(4);

      // a second Expand all opens nothing twice
      q('pfm-expand-all')!.click();
      await settle();
      expect(api.GET_PfmProjectResults).toHaveBeenCalledTimes(2);
      expect(store.openGroups().size).toBe(2);

      q('pfm-collapse-all')!.click();
      await flush();
      expect(store.openGroups().size).toBe(0);
      expect(all('pfm-notsent-row')).toHaveLength(0);
    });

    it('Expand all / Collapse all exist in this folder only', async () => {
      build();
      expect(q('pfm-expand-all')).toBeNull();
      await openFolder();
      expect(q('pfm-expand-all')).not.toBeNull();
      expect(q('pfm-collapse-all')).not.toBeNull();
    });

    it('search matches a project by code, name or PI, and a loaded result by code, title or indicator', async () => {
      build();
      await openFolder();
      q('pfm-notsent-toggle-P-100')!.click();
      await settle();
      const type = typeSearch;
      const shown = () => Array.from(el.querySelectorAll('[data-testid^="pfm-notsent-group-"]')).map(g => g.getAttribute('data-testid')?.replace('pfm-notsent-group-', ''));

      await type('p-200');
      expect(shown()).toEqual(['P-200']);
      await type('PI of P-100');
      expect(shown()).toEqual(['P-100']);
      // "Title 12" is only in a loaded row of P-100
      await type('title 12');
      expect(shown()).toEqual(['P-100']);
      await type('innovation');
      expect(shown()).toEqual(['P-100']);
      await type('star-11');
      expect(shown()).toEqual(['P-100']);
      await type('nothing like this');
      expect(shown()).toEqual([]);
      expect(q('pfm-folder-empty')?.textContent?.trim()).toBe('No project or result matches this search.');
      // the rejected search is a different box: this one is its own
      expect(store.attentionSearch()).toEqual({ nores: '', notsent: 'nothing like this', rej: '' });
    });

    it('with nothing to send it says so', async () => {
      api.GET_PfmQueue.mockResolvedValue(ok(queueOf()));
      build();
      await openFolder();
      expect(q('pfm-folder-empty')?.textContent?.trim()).toBe('✓ All results are finished and sent.');
    });

    it('paginates the projects: 12 projects at 10 per page, page 2 holds the rest', async () => {
      api.GET_PfmQueue.mockResolvedValue(ok(queueOf(...Array.from({ length: 12 }, (_, i) => group(`P-${String(i + 1).padStart(3, '0')}`)))));
      build();
      await openFolder();
      expect(el.querySelectorAll('[data-testid^="pfm-notsent-group-"]')).toHaveLength(10);
      expect(pagerInfo()).toBe('Showing 1 to 10 of 12 projects');
      pagerBtn('next').click();
      await flush();
      expect(el.querySelectorAll('[data-testid^="pfm-notsent-group-"]')).toHaveLength(2);
      expect(pagerInfo()).toBe('Showing 11 to 12 of 12 projects');
      expect(store.attentionPage().notsent).toBe(2);
    });
  });

  describe('Rejected in PRMS QA', () => {
    const twoProjects = () =>
      api.GET_PfmSyncedResults.mockResolvedValue(
        ok(
          rejPage(4, [
            rejRow('31'),
            rejRow('32'),
            rejRow('33', { project_code: 'P-200', project_name: 'Row name P-200' }),
            rejRow('34', { project_code: 'P-777', project_name: 'Orphan project' })
          ])
        )
      );
    const openRej = async () => {
      q('pfm-folder-rej')!.click();
      await settle();
    };
    const toggle = async (code: string) => {
      q(`pfm-rej-toggle-${code}`)!.click();
      await settle();
    };
    const type = (v: string) => typeSearch(v);
    const shown = () => Array.from(el.querySelectorAll('[data-testid^="pfm-rej-group-"]')).map(g => g.getAttribute('data-testid')?.replace('pfm-rej-group-', ''));

    it('shows a skeleton while the list loads, then the project groups (construct closed, then open: KZ-015)', async () => {
      let resolve!: (v: unknown) => void;
      api.GET_PfmSyncedResults.mockReturnValue(new Promise(r => (resolve = r)));
      build();
      expect(api.GET_PfmSyncedResults).not.toHaveBeenCalled();
      q('pfm-folder-rej')!.click();
      await flush();
      expect(q('pfm-rej-skeleton')).not.toBeNull();
      expect(q('pfm-rej-groups')).toBeNull();

      resolve(ok(rejPage(2, [rejRow('31'), rejRow('32')])));
      await settle();
      expect(q('pfm-rej-skeleton')).toBeNull();
      expect(shown()).toEqual(['P-100']);
    });

    it('an error shows the message with Retry, which loads again', async () => {
      failOnce(api.GET_PfmSyncedResults);
      build();
      await openRej();
      expect(q('pfm-rej-error')?.textContent).toContain('The rejected results could not be loaded.');
      expect(q('pfm-rej-skeleton')).toBeNull();
      (q('pfm-rej-error')!.querySelector('button') as HTMLButtonElement).click();
      await settle();
      expect(q('pfm-rej-error')).toBeNull();
      expect(shown()).toEqual(['P-100']);
    });

    it('groups the rejected results by project, sorted by code, collapsed, with the PI and a count pill', async () => {
      twoProjects();
      build();
      await openRej();
      expect(shown()).toEqual(['P-100', 'P-200', 'P-777']);
      expect(all('pfm-rej-count').map(c => c.textContent?.trim())).toEqual(['2 rejected', '1 rejected', '1 rejected']);
      expect(q('pfm-rej-toggle-P-100')?.getAttribute('aria-expanded')).toBe('false');
      expect(all('pfm-rej-row')).toHaveLength(0);
      // PI and name come from the portfolio projects
      expect(q('pfm-rej-group-P-100')?.textContent).toContain('Principal Investigator: PI of P-100');
      expect(q('pfm-rej-group-P-200')?.textContent).toContain('Maize');
      expect(q('pfm-rej-group-P-200')?.textContent).toContain('Principal Investigator: Ana Gomez');
      expect(q('pfm-rej-group-P-200')?.textContent).not.toContain('Row name P-200');
      // a project the summary does not know: the row's name and a dash
      expect(q('pfm-rej-group-P-777')?.textContent).toContain('Orphan project');
      expect(q('pfm-rej-group-P-777')?.textContent).toContain('Principal Investigator: —');
    });

    it('the PI of a project in the queue (not in the portfolio list) is taken from the queue', async () => {
      api.GET_PfmSyncedResults.mockResolvedValue(ok(rejPage(1, [rejRow('35', { project_code: 'P-900', project_name: 'Queue only' })])));
      api.GET_PfmQueue.mockResolvedValue(ok(queueOf(group('P-900', { name: 'From queue', lead_pi: 'Queue PI' }))));
      build();
      await store.loadQueue();
      await openRej();
      expect(q('pfm-rej-group-P-900')?.textContent).toContain('From queue');
      expect(q('pfm-rej-group-P-900')?.textContent).toContain('Principal Investigator: Queue PI');
    });

    it('opening a project shows its results with title, SP, indicator and an Open result and check sync history link that carries from=pfm-monitor', async () => {
      build();
      await openRej();
      await toggle('P-100');
      expect(q('pfm-rej-toggle-P-100')?.getAttribute('aria-expanded')).toBe('true');
      expect(store.rejectedOpen().has('P-100')).toBe(true);
      const first = all('pfm-rej-row')[0];
      expect(all('pfm-rej-row')).toHaveLength(2);
      expect(first.getAttribute('data-result-code')).toBe('STAR-31');
      expect(first.textContent).toContain('STAR');
      expect(first.textContent).toContain('031');
      expect(first.querySelector('[data-testid="pfm-rej-title"]')?.textContent?.trim()).toBe('Rejected 31');
      expect(first.textContent).toContain('SP06 — Climate Action');
      expect(first.textContent).toContain('Policy Change');
      expect(first.querySelector('[data-testid="pfm-rej-fix"]')?.textContent?.trim()).toBe('Open result and check sync history');
      expect(first.querySelector('[data-testid="pfm-rej-fix"]')?.getAttribute('href')).toBe('/result/STAR-31?from=pfm-monitor');
      expect(first.querySelector('[data-testid="pfm-rej-title"]')?.getAttribute('href')).toBe('/result/STAR-31?from=pfm-monitor');

      await toggle('P-100');
      expect(all('pfm-rej-row')).toHaveLength(0);
    });

    it('a result without a title shows its code, one without SP or indicator shows none of them', async () => {
      api.GET_PfmSyncedResults.mockResolvedValue(ok(rejPage(1, [rejRow('33', { title: null, primary_sp: null, type: null, is_external: true, platform_code: 'TIP' })])));
      build();
      await openRej();
      await toggle('P-100');
      const r = all('pfm-rej-row')[0];
      expect(r.querySelector('[data-testid="pfm-rej-title"]')?.textContent?.trim()).toBe('STAR-33');
      expect(r.textContent).not.toContain('Climate Action');
      expect(r.textContent).toContain('TIP');
      expect(r.textContent).toContain('—');
    });

    it('empty list says no result was rejected; empty search says no result matches', async () => {
      api.GET_PfmSyncedResults.mockResolvedValue(ok(rejPage(0, [])));
      build();
      await openRej();
      expect(q('pfm-folder-empty')?.textContent?.trim()).toBe('✓ No result has been rejected in PRMS QA.');
      await type('zzz');
      expect(q('pfm-folder-empty')?.textContent?.trim()).toBe('No project or result matches this search.');
    });

    it('search is client side: a result title shows its project, a project code or PI shows that project, and nothing asks the server', async () => {
      twoProjects();
      build();
      await openRej();
      api.GET_PfmSyncedResults.mockClear();
      await type('rejected 33');
      expect(shown()).toEqual(['P-200']);
      await type('p-777');
      expect(shown()).toEqual(['P-777']);
      await type('ana gomez');
      expect(shown()).toEqual(['P-200']);
      await type('policy change');
      expect(shown()).toEqual(['P-100', 'P-200', 'P-777']);
      await type('nothing like this');
      expect(shown()).toEqual([]);
      expect(q('pfm-folder-empty')?.textContent?.trim()).toBe('No project or result matches this search.');
      await new Promise(r => setTimeout(r, 350));
      expect(api.GET_PfmSyncedResults).not.toHaveBeenCalled();
      expect(store.attentionSearch().rej).toBe('nothing like this');
    });

    it('Expand all opens every project, Collapse all closes them', async () => {
      twoProjects();
      build();
      await openRej();
      q('pfm-expand-all')!.click();
      await flush();
      expect(store.rejectedOpen().size).toBe(3);
      expect(all('pfm-rej-row')).toHaveLength(4);
      q('pfm-collapse-all')!.click();
      await flush();
      expect(store.rejectedOpen().size).toBe(0);
      expect(all('pfm-rej-row')).toHaveLength(0);
    });

    it('pages the projects client side: 12 projects at 10 per page, page 2 holds the rest, no second request', async () => {
      const items = Array.from({ length: 12 }, (_, i) => rejRow(String(100 + i), { project_code: `Q-${String(i + 1).padStart(3, '0')}`, project_name: null }));
      api.GET_PfmSyncedResults.mockResolvedValue(ok(rejPage(12, items)));
      build();
      await openRej();
      expect(shown()).toHaveLength(10);
      expect(pagerInfo()).toBe('Showing 1 to 10 of 12 projects');
      api.GET_PfmSyncedResults.mockClear();
      pagerBtn('next').click();
      await flush();
      expect(shown()).toEqual(['Q-011', 'Q-012']);
      expect(pagerInfo()).toBe('Showing 11 to 12 of 12 projects');
      expect(store.attentionPage().rej).toBe(2);
      expect(api.GET_PfmSyncedResults).not.toHaveBeenCalled();

      fixture.componentInstance.onPage({ first: 0, rows: 5 });
      await flush();
      expect(shown()).toHaveLength(5);
      expect(store.attentionPage().rej).toBe(1);
      expect(api.GET_PfmSyncedResults).not.toHaveBeenCalled();
    });
  });

  it('the folder panel does not repeat the tab title: only the tab names it', async () => {
    build();
    for (const tab of ['nores', 'notsent', 'rej'] as const) {
      q(`pfm-folder-${tab}`)!.click();
      await settle();
      const panel = q(`pfm-folder-panel-${tab}`)!;
      const label = q(`pfm-folder-${tab}`)!.querySelector('span')!.textContent!.trim();
      expect(panel.querySelector('h3')).toBeNull();
      expect(panel.textContent).not.toContain(label);
      expect(panel.getAttribute('aria-labelledby')).toBe(`pfm-folder-tab-${tab}`);
    }
  });

  it('every folder tab has the info icon with its own tooltip, also read to screen readers', () => {
    build();
    const helps = { nores: PFM_HELP.folderNoResults, notsent: PFM_HELP.folderNotSent, rej: PFM_HELP.folderRejected };
    for (const [tab, help] of Object.entries(helps)) {
      const icon = q(`pfm-folder-help-${tab}`)!;
      expect(icon.classList).toContain('pi-info-circle');
      expect(fixture.debugElement.query(By.css(`[data-testid="pfm-folder-help-${tab}"]`)).injector.get(Tooltip).content).toBe(help);
      const describedBy = q(`pfm-folder-${tab}`)!.getAttribute('aria-describedby')!;
      expect(el.querySelector(`#${describedBy}`)!.textContent!.trim()).toBe(help);
    }
    expect(new Set(Object.values(helps)).size).toBe(3);
  });

  describe('pagination', () => {
    const manyProjects = (n: number) => baseSummary({ portfolio_projects: Array.from({ length: n }, (_, i) => project(`P-${String(i + 1).padStart(3, '0')}`, 0)) });

    it('like the Results Center it shows on any non-empty list, and not on an empty one', () => {
      build(manyProjects(10));
      expect(pagerInfo()).toBe('Showing 1 to 10 of 10 projects');
      expect(el.querySelectorAll('[data-testid^="pfm-nores-row-"]')).toHaveLength(10);
      fixture.componentRef.setInput('summary', manyProjects(0));
      fixture.detectChanges();
      expect(pager()).toBeNull();
    });

    it('shows when the list is longer than a page: info, numbers, disabled first / previous on page 1', () => {
      build(manyProjects(12));
      expect(q('pfm-folder-pager')).not.toBeNull();
      expect(pagerInfo()).toBe('Showing 1 to 10 of 12 projects');
      expect(el.querySelectorAll('[data-testid^="pfm-nores-row-"]')).toHaveLength(10);
      expect(pageButtons()).toEqual(['1', '2']);
      expect(pageLinks()[0].getAttribute('aria-current')).toBe('page');
      expect(pageLinks()[1].getAttribute('aria-current')).toBeNull();
      expect(pagerBtn('first').disabled).toBe(true);
      expect(pagerBtn('prev').disabled).toBe(true);
      expect(pagerBtn('next').disabled).toBe(false);
      expect(pagerBtn('last').disabled).toBe(false);
    });

    it('next, previous, last, first and a number change the page and the rows shown', async () => {
      build(manyProjects(25));
      pagerBtn('next').click();
      await flush();
      expect(pagerInfo()).toBe('Showing 11 to 20 of 25 projects');
      expect(q('pfm-nores-row-P-011')).not.toBeNull();
      expect(q('pfm-nores-row-P-001')).toBeNull();
      expect(pagerBtn('first').disabled).toBe(false);

      pagerBtn('last').click();
      await flush();
      expect(pagerInfo()).toBe('Showing 21 to 25 of 25 projects');
      expect(el.querySelectorAll('[data-testid^="pfm-nores-row-"]')).toHaveLength(5);
      expect(pagerBtn('next').disabled).toBe(true);
      expect(pagerBtn('last').disabled).toBe(true);

      pagerBtn('prev').click();
      await flush();
      expect(store.attentionPage().nores).toBe(2);
      pagerBtn('first').click();
      await flush();
      expect(store.attentionPage().nores).toBe(1);

      pageLinks()[2].click();
      await flush();
      expect(store.attentionPage().nores).toBe(3);
      expect(pageLinks()[2].getAttribute('aria-current')).toBe('page');
    });

    it('shows at most five page numbers around the current one', async () => {
      build(manyProjects(60));
      expect(pageButtons()).toEqual(['1', '2', '3', '4', '5']);
      pagerBtn('last').click();
      await flush();
      expect(pageButtons()).toEqual(['2', '3', '4', '5', '6']);
      expect(pagerInfo()).toBe('Showing 51 to 60 of 60 projects');
      store.setAttentionPage('nores', 4);
      await flush();
      expect(pageButtons()).toEqual(['2', '3', '4', '5', '6']);
      store.setAttentionPage('nores', 3);
      await flush();
      expect(pageButtons()).toEqual(['1', '2', '3', '4', '5']);
    });

    it('a page outside the list is ignored', () => {
      build(manyProjects(12));
      fixture.componentInstance.onPage({ first: -10, rows: 10 });
      expect(store.attentionPage().nores).toBe(1);
    });

    it('rows per page: 5 / 10 / 25 / 50 (the Results Center choices), changing it goes back to page 1 with that many rows', async () => {
      build(manyProjects(60));
      expect(fixture.componentInstance.pageSizes).toEqual([5, 10, 25, 50]);
      expect(store.attentionSize()).toBe(10);

      pagerBtn('next').click();
      await flush();
      fixture.componentInstance.onPage({ first: 10, rows: 5 });
      await flush();
      expect(store.attentionSize()).toBe(5);
      expect(store.attentionPage().nores).toBe(1);
      expect(el.querySelectorAll('[data-testid^="pfm-nores-row-"]')).toHaveLength(5);
      expect(pagerInfo()).toBe('Showing 1 to 5 of 60 projects');

      fixture.componentInstance.onPage({ first: 0, rows: 25 });
      await flush();
      expect(el.querySelectorAll('[data-testid^="pfm-nores-row-"]')).toHaveLength(25);
    });

    it('each folder keeps its own page', async () => {
      build(manyProjects(25));
      pagerBtn('next').click();
      await flush();
      q('pfm-folder-notsent')!.click();
      await settle();
      expect(store.attentionPage()).toEqual({ nores: 2, notsent: 1, rej: 1 });
      q('pfm-folder-nores')!.click();
      await flush();
      expect(pagerInfo()).toBe('Showing 11 to 20 of 25 projects');
    });
  });
});
