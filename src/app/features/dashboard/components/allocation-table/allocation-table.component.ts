import { CommonModule } from '@angular/common';
import { Component, computed, inject, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PwaToastService } from 'pwa-ui-core/services';
import {
  Asset,
  DcaEngineService,
  QuoteService,
  StorageService,
  findDrawdownBracket,
  formatCurrencySymbol,
  isNonEurCurrency,
} from '../../../../core';
import { BRACKET_TONE_BADGE_CLASSES, DecimalInputDirective } from '../../../../shared';

@Component({
  selector: 'app-allocation-table',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalInputDirective],
  templateUrl: './allocation-table.component.html',
  styleUrl: './allocation-table.component.css',
})
export class AllocationTableComponent {
  readonly dcaEngine = inject(DcaEngineService);
  private readonly storage = inject(StorageService);
  private readonly quoteService = inject(QuoteService);
  private readonly toast = inject(PwaToastService);

  readonly openAddAsset = output<void>();
  readonly editAsset = output<Asset>();

  readonly nonEurCurrencies = computed(() => {
    const codes = new Set<string>();
    for (const row of this.dcaEngine.summary().allocations) {
      if (row.asset.currency && isNonEurCurrency(row.asset.currency)) {
        codes.add(row.asset.currency);
      }
    }
    return Array.from(codes);
  });

  protected readonly Math = Math;

  currencySuffix(currency?: string): string {
    return formatCurrencySymbol(currency);
  }

  isNonEur(currency?: string): boolean {
    return isNonEurCurrency(currency);
  }

  selectInputText(event: FocusEvent): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      target.select();
    }
  }

  onPriceChange(asset: Asset, currentPrice: number, athPrice: number): void {
    const validCurrent = isNaN(currentPrice) ? 0 : Number(currentPrice);
    const validAth = isNaN(athPrice) ? 0 : Number(athPrice);
    this.storage.updateInlinePrices(asset.id, validCurrent, validAth);
  }

  async refreshAsset(asset: Asset): Promise<void> {
    const res = await this.quoteService.updateSingleAssetQuote(asset);
    if (res.success) {
      const updatedAsset = this.storage.assets().find((a) => a.id === asset.id);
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
    if (
      confirm(`¿Estás seguro de que deseas eliminar el activo ${asset.ticker} (${asset.isin})?`)
    ) {
      this.storage.deleteAsset(asset.id);
      this.toast.info('Activo eliminado', `${asset.ticker} ha sido removido de la cartera.`);
    }
  }

  bracketToneClasses(drawdown: number): string {
    return BRACKET_TONE_BADGE_CLASSES[findDrawdownBracket(drawdown).tone];
  }
}
