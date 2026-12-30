import { CommonModule } from '@angular/common';
import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PwaToastService } from 'pwa-ui-core/services';
import {
  Asset,
  AssetCategory,
  QuoteService,
  StorageService,
  YahooSearchQuote,
} from '../../../../core';
import { DecimalInputDirective } from '../../../../shared';

@Component({
  selector: 'app-asset-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalInputDirective],
  templateUrl: './asset-modal.component.html',
})
export class AssetModalComponent {
  private readonly storage = inject(StorageService);
  private readonly quoteService = inject(QuoteService);
  private readonly toast = inject(PwaToastService);

  readonly isOpen = input<boolean>(false);
  readonly editingAsset = input<Asset | null>(null);

  readonly close = output<void>();

  readonly isFetchingQuote = signal<boolean>(false);
  readonly alternativeQuotes = signal<YahooSearchQuote[]>([]);

  protected readonly Math = Math;

  formIsin = '';
  formTicker = '';
  formName = '';
  formCategory: AssetCategory = 'equity';
  formBaseWeight = 50;
  formCurrentPrice = 100;
  formAthPrice = 100;

  constructor() {
    effect(() => {
      const open = this.isOpen();
      const asset = this.editingAsset();
      this.alternativeQuotes.set([]);

      if (!open) {
        return;
      }

      if (asset) {
        this.formIsin = asset.isin;
        this.formTicker = asset.ticker;
        this.formName = asset.name;
        this.formCategory = asset.category;
        this.formBaseWeight = asset.baseWeightPercentage;
        this.formCurrentPrice = asset.currentPrice;
        this.formAthPrice = asset.athPrice;
      } else {
        this.resetForm();
      }
    });
  }

  getCategoryProjectedWeight(): number {
    const currentAssets = this.storage.assets();
    const editingId = this.editingAsset()?.id;
    const currentInputWeight = Number(this.formBaseWeight) || 0;

    const otherSum = currentAssets
      .filter((a) => a.category === this.formCategory && a.id !== editingId)
      .reduce((acc, a) => acc + (Number(a.baseWeightPercentage) || 0), 0);

    return Math.round((otherSum + currentInputWeight) * 100) / 100;
  }

  resetForm(): void {
    this.formIsin = '';
    this.formTicker = '';
    this.formName = '';
    this.formCategory = 'equity';
    this.formBaseWeight = 25;
    this.formCurrentPrice = 0;
    this.formAthPrice = 0;
    this.alternativeQuotes.set([]);
  }

  handleClose(): void {
    this.resetForm();
    this.close.emit();
  }

  async fetchByIsin(): Promise<void> {
    const isin = this.formIsin.trim().toUpperCase();
    if (!isin) {
      this.toast.warning('Código ISIN requerido', 'Introduce un código ISIN para buscar.');
      return;
    }

    this.isFetchingQuote.set(true);

    try {
      const resolved = await this.quoteService.resolveTickerFromIsin(isin);
      if (!resolved?.symbol) {
        this.toast.error(
          'Ticker no encontrado',
          `No se encontró ningún símbolo para ${isin}. Introduce el Ticker manualmente.`,
        );
        return;
      }

      this.formTicker = resolved.symbol.toUpperCase();
      this.alternativeQuotes.set(resolved.quotes || []);

      if (resolved.name && !this.formName.trim()) {
        this.formName = resolved.name;
      }

      await this.fetchQuoteOnly(this.formTicker);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al consultar mercado';
      this.toast.error('Error de consulta', msg);
    } finally {
      this.isFetchingQuote.set(false);
    }
  }

  async fetchByTicker(): Promise<void> {
    const ticker = this.formTicker.trim().toUpperCase();
    if (!ticker) {
      this.toast.warning('Ticker requerido', 'Introduce un Ticker para consultar la cotización.');
      return;
    }

    this.isFetchingQuote.set(true);
    try {
      await this.fetchQuoteOnly(ticker);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al consultar mercado';
      this.toast.error('Error de consulta', msg);
    } finally {
      this.isFetchingQuote.set(false);
    }
  }

  async autoFetchQuote(): Promise<void> {
    if (this.formIsin.trim()) {
      await this.fetchByIsin();
    } else if (this.formTicker.trim()) {
      await this.fetchByTicker();
    } else {
      this.toast.warning('Datos requeridos', 'Introduce el código ISIN o el Ticker para buscar.');
    }
  }

  async selectAlternativeQuote(quote: YahooSearchQuote): Promise<void> {
    this.formTicker = quote.symbol.toUpperCase();
    if ((quote.longname || quote.shortname) && !this.formName.trim()) {
      this.formName = quote.longname || quote.shortname || '';
    }
    this.isFetchingQuote.set(true);
    try {
      await this.fetchQuoteOnly(quote.symbol);
    } finally {
      this.isFetchingQuote.set(false);
    }
  }

  private async fetchQuoteOnly(ticker: string): Promise<void> {
    const tempAsset: Asset = {
      id: 'temp',
      isin: this.formIsin,
      ticker: ticker,
      name: this.formName,
      category: this.formCategory,
      baseWeightPercentage: this.formBaseWeight,
      currentPrice: this.formCurrentPrice,
      athPrice: this.formAthPrice,
    };

    const res = await this.quoteService.updateSingleAssetQuote(tempAsset);

    if (res.success && res.price) {
      this.formCurrentPrice = res.price;
      this.formAthPrice = res.ath || res.price;
      if (res.name && !this.formName.trim()) {
        this.formName = res.name;
      }
      this.toast.success(
        'Datos de mercado obtenidos',
        `${res.ticker}: ${res.price} € (Máx: ${this.formAthPrice} €)`,
      );
    } else {
      this.toast.error('Consulta no exitosa', res.error || 'Verifica el ticker o la conexión.');
    }
  }

  onSubmit(): void {
    if (!this.formIsin.trim() || !this.formTicker.trim() || !this.formName.trim()) {
      this.toast.warning('Campos incompletos', 'ISIN, Ticker y Nombre son obligatorios.');
      return;
    }

    const normalizedIsin = this.formIsin.trim().toUpperCase();
    const editingId = this.editingAsset()?.id;
    const duplicateAsset = this.storage
      .assets()
      .find((a) => a.id !== editingId && a.isin.trim().toUpperCase() === normalizedIsin);

    if (duplicateAsset) {
      this.toast.error(
        'ISIN duplicado',
        `Ya existe un activo con el ISIN ${normalizedIsin} (${duplicateAsset.ticker}).`,
      );
      return;
    }

    const projectedWeight = this.getCategoryProjectedWeight();
    const isWeightValid = Math.abs(projectedWeight - 100) < 0.01;

    const assetId =
      this.editingAsset()?.id || `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const assetToSave: Asset = {
      id: assetId,
      isin: this.formIsin.trim().toUpperCase(),
      ticker: this.formTicker.trim().toUpperCase(),
      name: this.formName.trim(),
      category: this.formCategory,
      baseWeightPercentage: Number(this.formBaseWeight) || 0,
      currentPrice: Number(this.formCurrentPrice) || 0,
      athPrice: Number(this.formAthPrice) || Number(this.formCurrentPrice) || 0,
      status: 'idle',
      statusMessage: 'Ready',
    };

    this.storage.saveAsset(assetToSave);

    if (!isWeightValid) {
      const categoryLabel = this.formCategory === 'equity' ? 'Renta Variable' : 'Oro / Refugio';
      this.toast.warning(
        'Ponderación no suma 100%',
        `La suma en ${categoryLabel} es del ${projectedWeight}% (debe sumar 100%).`,
      );
    }

    this.toast.success(
      this.editingAsset() ? 'Activo modificado' : 'Activo añadido',
      `${assetToSave.ticker} (${assetToSave.isin}) guardado.`,
    );

    this.resetForm();
    this.close.emit();
  }
}
