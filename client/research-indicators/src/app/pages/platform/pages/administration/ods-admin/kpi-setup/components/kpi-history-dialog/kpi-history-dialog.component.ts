import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { CustomProgressBarComponent } from '@shared/components/custom-progress-bar/custom-progress-bar.component';
import { KpiChangeEntry } from '@shared/interfaces/institutional-kpis.interface';
import { ApiService } from '@shared/services/api.service';
import { frameworkErrorOf } from '../../../framework/utils/framework-error.util';
import { ALL_KPIS, filterHistory, historyFilterOptions, historyTime, sortNewestFirst, toHistoryView } from '../../kpi-history.util';

/** What the dialog shows: one KPI of a year (`kpiId`), or every KPI of the year when `kpiId` is null. */
export interface KpiHistoryRequest {
  portfolioId: number;
  year: number;
  kpiId: number | null;
  /** Shown in the title of a per-KPI history. */
  code?: string | null;
}

// @akili-spec institutional-performance/institutional-indicators T-17 — design §4 (K8), §6.4; R-KPI-014, NFR-KPI-004.
// One dialog for the KPI History link and the page's year History button. The year view reads K8 without `kpiId`, so a KPI
// deleted in the year is in it (its delete entry holds the snapshot); the KPI filter narrows what was loaded and never
// decides what is loaded. Entries are shown as the server stored them: lists carry ids and carnets.
// Focus trap and Esc come from p-dialog; focus returns to the control that opened it. jsdom cannot judge layout (KZ-017).
@Component({
  selector: 'app-kpi-history-dialog',
  standalone: true,
  imports: [FormsModule, DialogModule, SelectModule, ButtonModule, CustomProgressBarComponent],
  templateUrl: './kpi-history-dialog.component.html',
  styleUrl: './kpi-history-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KpiHistoryDialogComponent {
  private readonly api = inject(ApiService);

  /** Null keeps the dialog closed. */
  readonly request = input<KpiHistoryRequest | null>(null);
  readonly closed = output<void>();

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly entries = signal<KpiChangeEntry[]>([]);
  readonly kpiFilter = signal<number>(ALL_KPIS);
  readonly timeOf = historyTime;

  readonly visible = computed(() => this.request() !== null);
  readonly yearMode = computed(() => this.request()?.kpiId === null);
  readonly header = computed(() => {
    const request = this.request();
    if (!request) return 'History';
    return request.kpiId === null ? `History · ${request.year}` : `History · ${request.code ?? 'KPI'} · ${request.year}`;
  });
  readonly filterOptions = computed(() => historyFilterOptions(this.entries()));
  readonly shown = computed(() => sortNewestFirst(filterHistory(this.entries(), this.kpiFilter())).map(toHistoryView));

  private opener: HTMLElement | null = null;
  private token = 0;

  constructor() {
    effect(() => {
      const request = this.request();
      untracked(() => {
        if (request) {
          this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          void this.load(request);
        } else {
          this.token++;
          this.returnFocus();
        }
      });
    });
  }

  retry(): void {
    const request = this.request();
    if (request) void this.load(request);
  }

  onVisible(visible: boolean): void {
    if (!visible) this.closed.emit();
  }

  private async load(request: KpiHistoryRequest): Promise<void> {
    const token = ++this.token;
    this.loading.set(true);
    this.error.set(null);
    this.entries.set([]);
    this.kpiFilter.set(ALL_KPIS);
    try {
      const response = await this.api.GET_InstitutionalKpiHistory(request.portfolioId, request.year, request.kpiId);
      if (token !== this.token) return;
      if (!response?.successfulRequest || !response.data) {
        if (response?.status !== 401) this.error.set(frameworkErrorOf(response?.errorDetail));
        return;
      }
      this.entries.set(response.data);
    } catch (error) {
      if (token === this.token) this.error.set(frameworkErrorOf(error));
    } finally {
      if (token === this.token) this.loading.set(false);
    }
  }

  private returnFocus(): void {
    const opener = this.opener;
    this.opener = null;
    if (!opener) return;
    setTimeout(() => {
      if (opener.isConnected) opener.focus();
    }, 0);
  }
}
