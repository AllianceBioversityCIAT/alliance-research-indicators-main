import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { KpiCards } from '@shared/interfaces/institutional-kpis.interface';

// @akili-spec institutional-performance/institutional-indicators T-15 — R-KPI-018, design §6.2, §6.7.
// Three summary cards of the selected year. Numbers come from K1 `cards` (every row of the year, never a page).
// Accents reuse existing tokens; jsdom cannot judge colour (KZ-017).
@Component({
  selector: 'app-kpi-summary-cards',
  standalone: true,
  templateUrl: './kpi-summary-cards.component.html',
  styleUrl: './kpi-summary-cards.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KpiSummaryCardsComponent {
  readonly cards = input.required<KpiCards>();

  readonly defined = computed(() => {
    const { count, indicatorsWithKpis, indicatorsWithoutKpis } = this.cards().kpisDefined;
    return {
      count,
      text: `across ${indicatorsWithKpis} ${indicatorsWithKpis === 1 ? 'indicator' : 'indicators'} · ${indicatorsWithoutKpis} ${indicatorsWithoutKpis === 1 ? 'indicator' : 'indicators'} without KPIs`
    };
  });

  readonly smt = computed(() => {
    const { count, indicatorsWithKpisNoneSelected } = this.cards().kpisToSmt;
    return {
      count,
      text: `Strategic only, max. 2 per indicator · ${indicatorsWithKpisNoneSelected} ${indicatorsWithKpisNoneSelected === 1 ? 'indicator' : 'indicators'} with KPIs but none selected`
    };
  });

  readonly missing = computed(() => {
    const { itemCount, kpisAffected } = this.cards().requiredDataMissing;
    return { count: itemCount, text: `empty required fields in ${kpisAffected} ${kpisAffected === 1 ? 'KPI' : 'KPIs'}` };
  });
}
