import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DcaEngineService } from '../../../../core';

@Component({
  selector: 'app-kpi-cards',
  imports: [CurrencyPipe],
  templateUrl: './kpi-cards.component.html',
  styleUrl: './kpi-cards.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KpiCardsComponent {
  readonly dcaEngine = inject(DcaEngineService);

  readonly fixedEquityBudget = computed(() => {
    const { equityBudget } = this.dcaEngine.summary();
    const { equityFixedBaseRatio, equityDynamicRatio } = this.dcaEngine.settings();
    const ratioSum = Math.max(0, equityFixedBaseRatio) + Math.max(0, equityDynamicRatio);
    const fixedShare = ratioSum > 0 ? Math.max(0, equityFixedBaseRatio) / ratioSum : 1;
    return equityBudget * fixedShare;
  });

  readonly dynamicEquityBudget = computed(() =>
    Math.max(0, this.dcaEngine.summary().equityBudget - this.fixedEquityBudget()),
  );
}
