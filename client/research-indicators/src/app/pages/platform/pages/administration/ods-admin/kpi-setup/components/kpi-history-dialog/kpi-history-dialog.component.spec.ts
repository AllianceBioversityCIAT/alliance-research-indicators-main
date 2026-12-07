import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Select } from 'primeng/select';
import { KpiChangeEntry } from '@shared/interfaces/institutional-kpis.interface';
import { MainResponse } from '@shared/interfaces/responses.interface';
import { ApiService } from '@shared/services/api.service';
import { historyEntry } from '../../../../../../../../testing/kpi-units.fixtures';
import { KpiHistoryDialogComponent, KpiHistoryRequest } from './kpi-history-dialog.component';

// @akili-spec institutional-performance/institutional-indicators T-17 — R-KPI-014 AC.2, NFR-KPI-004.
// KZ-017: jsdom cannot prove the focus trap's geometry or the layout; it proves what is listed, in what order, and Esc.

const ok = <T>(data: T): MainResponse<T> =>
  ({ data, status: 200, description: 'ok', timestamp: '', path: '', successfulRequest: true }) as MainResponse<T>;
const failure = (status: number, errorDetail: unknown) =>
  ({ status, successfulRequest: false, errorDetail }) as unknown as MainResponse<KpiChangeEntry[]>;

@Component({
  standalone: true,
  imports: [KpiHistoryDialogComponent],
  template: `
    <button type="button" id="opener">History</button>
    <app-kpi-history-dialog [request]="request()" (closed)="request.set(null)" />
  `
})
class HostComponent {
  request = signal<KpiHistoryRequest | null>(null);
}

// KPI 40 was deleted in 2027: it has no row in the year any more, only its entries.
const DELETE_SNAPSHOT: KpiChangeEntry = historyEntry({
  id: 30,
  kpiId: 40,
  code: 'KPI-040',
  action: 'delete',
  by: 'Luis Gomez',
  at: '2027-03-02T09:00:00.000Z',
  changes: {
    code: { old: 'KPI-040', new: null },
    statement: { old: 'Reduce the cycle time', new: null },
    presentToSmt: { old: true, new: null },
    owners: { old: ['C1', 'C2'], new: null },
    comments: { old: null, new: null },
    unitTargets: { old: [{ orgUnitId: 20, unitTarget: 4 }], new: null }
  }
});
const UPDATE: KpiChangeEntry = historyEntry({
  id: 20,
  kpiId: 7,
  code: 'KPI-007',
  action: 'update',
  at: '2027-03-01T09:00:00.000Z',
  changes: {
    targetValue: { old: 10, new: 12 },
    presentToSmt: { old: true, new: false },
    coercions: { old: null, new: ['presentToSmt', 'targetMode'] }
  }
});
const CREATE: KpiChangeEntry = historyEntry({
  id: 10,
  kpiId: 7,
  code: 'KPI-007',
  action: 'create',
  at: '2027-02-01T09:00:00.000Z',
  changes: { statement: { old: null, new: 'Reduce the cycle time' }, jointReporting: { old: false, new: true } }
});
const DEADLINE: KpiChangeEntry = historyEntry({
  id: 25,
  kpiId: null,
  code: null,
  action: 'deadline',
  at: '2027-02-15T09:00:00.000Z',
  changes: { reportingDeadline: { old: null, new: 'end of February 2028' } }
});
const CARRIED: KpiChangeEntry = historyEntry({
  id: 5,
  kpiId: 8,
  code: 'KPI-008',
  action: 'carry_forward',
  at: '2027-01-10T09:00:00.000Z',
  changes: { carriedFromYear: { old: null, new: 2026 }, code: { old: null, new: 'KPI-008' } }
});

describe('KpiHistoryDialogComponent (T-17)', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let api: { GET_InstitutionalKpiHistory: jest.Mock };

  const flush = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
  };
  const body = (testId: string) => document.body.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  const bodyAll = (testId: string) => Array.from(document.body.querySelectorAll(`[data-testid="${testId}"]`)) as HTMLElement[];
  const codes = () => bodyAll('history-entry').map(entry => entry.querySelector('[data-testid="history-code"]')?.textContent?.trim() ?? '(none)');
  const actions = () => bodyAll('history-action').map(node => node.textContent?.trim());
  const open = async (request: KpiHistoryRequest, entries: KpiChangeEntry[] = [DELETE_SNAPSHOT, UPDATE, CREATE]) => {
    api.GET_InstitutionalKpiHistory.mockResolvedValue(ok(entries));
    (fixture.nativeElement.querySelector('#opener') as HTMLButtonElement).focus();
    host.request.set(request);
    fixture.detectChanges();
    await flush();
  };
  const yearRequest: KpiHistoryRequest = { portfolioId: 2, year: 2027, kpiId: null };

  beforeEach(async () => {
    api = { GET_InstitutionalKpiHistory: jest.fn() };
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideNoopAnimations(), { provide: ApiService, useValue: api }]
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.querySelectorAll('.p-dialog-mask, .p-select-overlay').forEach(node => node.remove());
  });

  it('loads nothing while closed', () => {
    expect(api.GET_InstitutionalKpiHistory).not.toHaveBeenCalled();
    expect(document.body.querySelector('.p-dialog')).toBeNull();
  });

  describe('year mode (no KPI Id)', () => {
    it('reads the whole year and lists a KPI deleted in it, with its delete snapshot', async () => {
      await open(yearRequest);
      expect(api.GET_InstitutionalKpiHistory).toHaveBeenCalledWith(2, 2027, null);
      expect(document.body.querySelector('.p-dialog-title')?.textContent?.trim()).toBe('History · 2027');
      // KPI-040 has no KPI year row any more: nothing but this request can bring it back.
      expect(codes()).toContain('KPI-040');
      const entry = bodyAll('history-entry')[0];
      expect(entry.querySelector('[data-testid="history-action"]')?.textContent?.trim()).toBe('Deleted');
      const lines = Array.from(entry.querySelectorAll('[data-testid="history-line"]')).map(line => line.textContent?.replace(/\s+/g, ' ').trim());
      // The KPI Id is the badge already, so it is not repeated; the lines follow the editor's field order.
      expect(lines).toEqual([
        'Statement: Reduce the cycle time',
        'Unit targets: unit 20: 4',
        'KPI owners: C1, C2',
        'To present to SMT: Yes',
        'Comments: empty'
      ]);
    });

    it('lists newest first, whatever order the server sent', async () => {
      await open(yearRequest, [CREATE, DELETE_SNAPSHOT, UPDATE]);
      expect(actions()).toEqual(['Deleted', 'Updated', 'Created']);
    });

    it('shows a deadline entry without a KPI, an update as old to new and the automatic adjustments by field name', async () => {
      await open(yearRequest, [DEADLINE, UPDATE]);
      // The update is newer than the deadline change.
      expect(codes()).toEqual(['KPI-007', '(none)']);
      const [update, deadline] = bodyAll('history-entry');
      expect(deadline.querySelector('[data-testid="history-action"]')?.textContent?.trim()).toBe('Reporting deadline changed');
      expect(deadline.querySelector('[data-testid="history-line"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Reporting deadline: empty → end of February 2028'
      );
      const lines = Array.from(update.querySelectorAll('[data-testid="history-line"]')).map(line => line.textContent?.replace(/\s+/g, ' ').trim());
      expect(lines).toEqual(['Target: 10 → 12', 'To present to SMT: Yes → No', 'Adjusted automatically: To present to SMT, Target mode']);
    });

    it('shows a create by what was set and a carry forward with its source year', async () => {
      await open(yearRequest, [CARRIED, CREATE]);
      const [created, carried] = bodyAll('history-entry');
      const linesOf = (entry: HTMLElement) =>
        Array.from(entry.querySelectorAll('[data-testid="history-line"]')).map(line => line.textContent?.replace(/\s+/g, ' ').trim());
      expect(linesOf(created)).toEqual(['Statement: Reduce the cycle time', 'Joint reporting: Yes']);
      expect(carried.querySelector('[data-testid="history-action"]')?.textContent?.trim()).toBe('Carried forward');
      expect(linesOf(carried)).toEqual(['Carried from year: 2026']);
    });

    it('filters by KPI Id on what was loaded, deleted KPIs included, and puts "All KPIs" back', async () => {
      await open(yearRequest, [DELETE_SNAPSHOT, UPDATE, CREATE, DEADLINE]);
      const select = fixture.debugElement.query(
        sel => sel.componentInstance instanceof Select && sel.nativeElement.getAttribute('data-testid') === 'history-filter'
      );
      const instance = select.componentInstance as Select;
      expect((instance.options as { label: string }[]).map(option => option.label)).toEqual(['All KPIs', 'KPI-007', 'KPI-040']);
      instance.onChange.emit({ originalEvent: new Event('change'), value: 40 });
      await flush();
      expect(codes()).toEqual(['KPI-040']);
      instance.onChange.emit({ originalEvent: new Event('change'), value: 7 });
      await flush();
      expect(codes()).toEqual(['KPI-007', 'KPI-007']);
      instance.onChange.emit({ originalEvent: new Event('change'), value: 0 });
      await flush();
      expect(bodyAll('history-entry')).toHaveLength(4);
      // The filter narrows the list; it never asks the server again.
      expect(api.GET_InstitutionalKpiHistory).toHaveBeenCalledTimes(1);
    });
  });

  describe('per-KPI mode', () => {
    it('reads one KPI of the year, titles the dialog with its Id and offers no KPI filter', async () => {
      await open({ portfolioId: 2, year: 2026, kpiId: 7, code: 'KPI-007' }, [UPDATE, CREATE]);
      expect(api.GET_InstitutionalKpiHistory).toHaveBeenCalledWith(2, 2026, 7);
      expect(document.body.querySelector('.p-dialog-title')?.textContent?.trim()).toBe('History · KPI-007 · 2026');
      expect(body('history-filter-field')).toBeNull();
      expect(actions()).toEqual(['Updated', 'Created']);
    });
  });

  describe('states', () => {
    it('says so when nothing was recorded', async () => {
      await open(yearRequest, []);
      expect(body('history-empty')?.textContent?.trim()).toBe('No changes recorded.');
    });

    it('shows the failure and reads again on Retry', async () => {
      api.GET_InstitutionalKpiHistory.mockResolvedValue(failure(500, { description: 'Boom' }));
      host.request.set(yearRequest);
      fixture.detectChanges();
      await flush();
      expect(body('history-error')?.textContent).toContain('Boom');
      api.GET_InstitutionalKpiHistory.mockResolvedValue(ok([CREATE]));
      (body('history-retry')?.querySelector('button') as HTMLButtonElement).click();
      await flush();
      expect(body('history-error')).toBeNull();
      expect(actions()).toEqual(['Created']);
    });

    it('drops a slow answer that belongs to a request already replaced', async () => {
      let release: (value: MainResponse<KpiChangeEntry[]>) => void = () => undefined;
      api.GET_InstitutionalKpiHistory.mockReturnValueOnce(new Promise(resolve => (release = resolve)));
      host.request.set(yearRequest);
      fixture.detectChanges();
      api.GET_InstitutionalKpiHistory.mockResolvedValueOnce(ok([CREATE]));
      host.request.set({ portfolioId: 2, year: 2027, kpiId: 7, code: 'KPI-007' });
      fixture.detectChanges();
      await flush();
      release(ok([DELETE_SNAPSHOT]));
      await flush();
      expect(actions()).toEqual(['Created']);
    });
  });

  describe('dialog behaviour (NFR-KPI-004)', () => {
    it('is labelled by its title and keeps the focus trap on', async () => {
      await open(yearRequest);
      const dialog = fixture.debugElement.query(sel => sel.name === 'p-dialog').componentInstance;
      expect(dialog.focusTrap).toBe(true);
      expect(dialog.modal).toBe(true);
      const container = document.body.querySelector('.p-dialog') as HTMLElement;
      expect(container.getAttribute('aria-labelledby')).toBe(document.body.querySelector('.p-dialog-title')?.id);
    });

    it('closes on Esc and gives focus back to the control that opened it', async () => {
      await open(yearRequest);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await flush();
      expect(host.request()).toBeNull();
      expect(document.activeElement?.id).toBe('opener');
    });
  });
});
