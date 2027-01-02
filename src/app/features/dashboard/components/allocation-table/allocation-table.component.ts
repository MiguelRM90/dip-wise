import { CurrencyPipe, DecimalPipe, NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PwaBadgeComponent } from 'pwa-ui-core/components';
import { PwaToastService } from 'pwa-ui-core/services';
import {
  Asset,
  AssetAllocation,
  DcaEngineService,
  PortfolioStore,
  QuoteService,
  UI_MESSAGES,
  findDrawdownBracket,
  formatCurrencySymbol,
  isNonEurCurrency,
} from '../../../../core';
import {
  BRACKET_TONE_BADGE_CLASSES,
  DecimalInputDirective,
  TooltipDirective,
  formatAssetTooltip,
} from '../../../../shared';

export interface AllocationTableRow {
  readonly allocation: AssetAllocation;
  readonly assetTooltip: string;
  readonly isNonEur: boolean;
  readonly unitSuffix: string;
  readonly absDrawdown: number;
  readonly bracketBadgeClasses: string;
}

@Component({
  selector: 'app-allocation-table',
  imports: [
    CurrencyPipe,
    DecimalPipe,
    NgClass,
    FormsModule,
    DecimalInputDirective,
    TooltipDirective,
    PwaBadgeComponent,
  ],
  templateUrl: './allocation-table.component.html',
  styleUrl: './allocation-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AllocationTableComponent {
  readonly dcaEngine = inject(DcaEngineService);
  private readonly store = inject(PortfolioStore);
  private readonly quoteService = inject(QuoteService);
  private readonly toast = inject(PwaToastService);

  readonly openAddAsset = output<void>();
  readonly editAsset = output<Asset>();

  readonly rows = computed<AllocationTableRow[]>(() =>
    this.dcaEngine.summary().allocations.map((allocation) => ({
      allocation,
      assetTooltip: formatAssetTooltip(allocation.asset),
      isNonEur: isNonEurCurrency(allocation.asset.currency),
      unitSuffix: formatCurrencySymbol(allocation.asset.currency),
      absDrawdown: Math.abs(allocation.drawdownPercentage),
      bracketBadgeClasses:
        BRACKET_TONE_BADGE_CLASSES[findDrawdownBracket(allocation.drawdownPercentage).tone],
    })),
  );

  readonly nonEurCurrencies = computed(() => {
    const codes = new Set<string>();
    for (const row of this.rows()) {
      if (row.isNonEur && row.allocation.asset.currency) {
        codes.add(row.allocation.asset.currency);
      }
    }
    return Array.from(codes);
  });

  selectInputText(event: FocusEvent): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      target.select();
    }
  }

  onPriceChange(asset: Asset, currentPrice: number, athPrice: number): void {
    const validCurrent = isNaN(currentPrice) ? 0 : Number(currentPrice);
    const validAth = isNaN(athPrice) ? 0 : Number(athPrice);
    this.store.updateInlinePrices(asset.id, validCurrent, validAth);
  }

  async refreshAsset(asset: Asset): Promise<void> {
    const res = await this.quoteService.updateSingleAssetQuote(asset);
    if (res.success) {
      const updatedAsset = this.store.assets().find((a) => a.id === asset.id);
      const unit = formatCurrencySymbol(res.currency ?? updatedAsset?.currency);
      const athDisplay = updatedAsset?.athPrice ?? res.ath ?? res.price;
      const athLabel = res.athSource === 'none' ? 'ATH manual' : 'ATH';
      this.toast.success(
        `Cotización actualizada: ${asset.ticker}`,
        `Precio: ${res.price} ${unit} | ${athLabel}: ${athDisplay} ${unit}`,
      );
    } else {
      this.toast.error(
        `Error al consultar ${asset.ticker}`,
        res.error || 'No se pudo obtener cotización automática.',
      );
    }
  }

  deleteAsset(asset: Asset): void {
    if (confirm(UI_MESSAGES.assets.deleteConfirm(asset.ticker, asset.isin))) {
      this.store.deleteAsset(asset.id);
      this.toast.info('Activo eliminado', `${asset.ticker} ha sido removido de la cartera.`);
    }
  }
}
