import { NgClass } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PwaBadgeComponent, PwaModalComponent } from 'pwa-ui-core/components';
import { PwaToastService } from 'pwa-ui-core/services';
import {
  Asset,
  AssetCategory,
  PortfolioStore,
  QuoteService,
  UI_MESSAGES,
  YahooSearchQuote,
  formatCurrencySymbol,
  isNonEurCurrency,
  resolveAthPrice,
  validateIsin,
} from '../../../../core';
import { DecimalInputDirective, FocusTrapDirective } from '../../../../shared';

@Component({
  selector: 'app-asset-modal',
  imports: [
    NgClass,
    FormsModule,
    DecimalInputDirective,
    FocusTrapDirective,
    PwaModalComponent,
    PwaBadgeComponent,
  ],
  templateUrl: './asset-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetModalComponent {
  private readonly store = inject(PortfolioStore);
  private readonly quoteService = inject(QuoteService);
  private readonly toast = inject(PwaToastService);

  readonly isOpen = input<boolean>(false);
  readonly editingAsset = input<Asset | null>(null);

  readonly close = output<void>();

  readonly isFetchingQuote = signal<boolean>(false);
  readonly alternativeQuotes = signal<YahooSearchQuote[]>([]);

  readonly formIsin = signal<string>('');
  readonly formTicker = signal<string>('');
  readonly formName = signal<string>('');
  readonly formCategory = signal<AssetCategory>('equity');
  readonly formBaseWeight = signal<number>(25);
  readonly formCurrentPrice = signal<number>(0);
  readonly formAthPrice = signal<number>(0);
  readonly formCurrency = signal<string | undefined>(undefined);

  readonly currencySymbol = computed(() => formatCurrencySymbol(this.formCurrency()));
  readonly currencyCodeLabel = computed(() => this.formCurrency() ?? 'EUR');
  readonly isNonEur = computed(() => isNonEurCurrency(this.formCurrency()));

  readonly isinValidationError = computed<string | null>(() => {
    const raw = this.formIsin().trim();
    if (!raw) {
      return null;
    }
    const check = validateIsin(raw);
    return check.valid ? null : check.message;
  });

  readonly categoryProjectedWeight = computed<number>(() => {
    const currentAssets = this.store.assets();
    const editingId = this.editingAsset()?.id;
    const category = this.formCategory();
    const currentInputWeight = Number(this.formBaseWeight()) || 0;

    const otherSum = currentAssets
      .filter((a) => a.category === category && a.id !== editingId)
      .reduce((acc, a) => acc + (Number(a.baseWeightPercentage) || 0), 0);

    return Math.round((otherSum + currentInputWeight) * 100) / 100;
  });

  readonly isCategoryWeightBalanced = computed<boolean>(
    () => Math.abs(this.categoryProjectedWeight() - 100) <= 0.01,
  );

  private priceOwnerTicker = '';

  constructor() {
    effect(() => {
      const open = this.isOpen();
      const asset = this.editingAsset();

      untracked(() => {
        this.alternativeQuotes.set([]);
        if (!open) {
          return;
        }

        if (asset) {
          this.formIsin.set(asset.isin);
          this.formTicker.set(asset.ticker);
          this.formName.set(asset.name);
          this.formCategory.set(asset.category);
          this.formBaseWeight.set(asset.baseWeightPercentage);
          this.formCurrentPrice.set(asset.currentPrice);
          this.formAthPrice.set(asset.athPrice);
          this.formCurrency.set(asset.currency);
          this.priceOwnerTicker = asset.ticker.trim().toUpperCase();
        } else {
          this.resetForm();
        }
      });
    });
  }

  onTickerInputChange(value: string): void {
    this.formTicker.set(value);
    const normalizedNext = value.trim().toUpperCase();
    if (this.priceOwnerTicker && normalizedNext !== this.priceOwnerTicker) {
      this.resetMarketValues();
    }
  }

  resetForm(): void {
    this.formIsin.set('');
    this.formTicker.set('');
    this.formName.set('');
    this.formCategory.set('equity');
    this.formBaseWeight.set(25);
    this.resetMarketValues();
    this.alternativeQuotes.set([]);
  }

  handleClose(): void {
    this.resetForm();
    this.close.emit();
  }

  async fetchByIsin(): Promise<void> {
    if (!this.formIsin().trim()) {
      this.toast.warning('Código ISIN requerido', 'Introduce un código ISIN para buscar.');
      return;
    }

    const isinCheck = validateIsin(this.formIsin());
    if (!isinCheck.valid) {
      this.toast.error('ISIN inválido', isinCheck.message);
      return;
    }

    const isin = isinCheck.isin;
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

      const nextTicker = resolved.symbol.toUpperCase();
      if (this.priceOwnerTicker && nextTicker !== this.priceOwnerTicker) {
        this.resetMarketValues();
      }
      this.formTicker.set(nextTicker);
      this.alternativeQuotes.set(resolved.quotes || []);

      if (resolved.name && !this.formName().trim()) {
        this.formName.set(resolved.name);
      }

      await this.fetchQuoteOnly(this.formTicker());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : UI_MESSAGES.quotes.requestFailed;
      this.toast.error('Error de consulta', msg);
    } finally {
      this.isFetchingQuote.set(false);
    }
  }

  async fetchByTicker(): Promise<void> {
    const ticker = this.formTicker().trim().toUpperCase();
    if (!ticker) {
      this.toast.warning('Ticker requerido', 'Introduce un Ticker para consultar la cotización.');
      return;
    }

    this.isFetchingQuote.set(true);
    try {
      await this.fetchQuoteOnly(ticker);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : UI_MESSAGES.quotes.requestFailed;
      this.toast.error('Error de consulta', msg);
    } finally {
      this.isFetchingQuote.set(false);
    }
  }

  async selectAlternativeQuote(quote: YahooSearchQuote): Promise<void> {
    const nextTicker = quote.symbol.toUpperCase();
    if (this.priceOwnerTicker && nextTicker !== this.priceOwnerTicker) {
      this.resetMarketValues();
    }
    this.formTicker.set(nextTicker);
    if ((quote.longname || quote.shortname) && !this.formName().trim()) {
      this.formName.set(quote.longname || quote.shortname || '');
    }
    this.isFetchingQuote.set(true);
    try {
      await this.fetchQuoteOnly(nextTicker);
    } finally {
      this.isFetchingQuote.set(false);
    }
  }

  private resetMarketValues(): void {
    this.formCurrentPrice.set(0);
    this.formAthPrice.set(0);
    this.formCurrency.set(undefined);
    this.priceOwnerTicker = '';
  }

  private async fetchQuoteOnly(ticker: string): Promise<void> {
    const normalizedTicker = ticker.trim().toUpperCase();
    const tickerChanged = this.priceOwnerTicker !== normalizedTicker;

    const res = await this.quoteService.fetchQuote(
      normalizedTicker,
      this.formIsin().trim().toUpperCase(),
    );

    if (res.success && res.price !== undefined) {
      const nextAth = resolveAthPrice({
        previousAth: tickerChanged ? 0 : Number(this.formAthPrice()) || 0,
        fetchedPrice: res.price,
        fetchedAth: res.ath,
        athSource: res.athSource,
      });
      const nextCurrency = res.currency ?? (tickerChanged ? undefined : this.formCurrency());

      this.formCurrentPrice.set(res.price);
      this.formAthPrice.set(nextAth);
      this.formCurrency.set(nextCurrency);
      this.priceOwnerTicker = normalizedTicker;

      if (res.name && !this.formName().trim()) {
        this.formName.set(res.name);
      }

      const unit = formatCurrencySymbol(nextCurrency);
      const athDetail =
        res.athSource === 'none'
          ? `ATH manual conservado: ${nextAth} ${unit}`
          : `Máx: ${nextAth} ${unit}`;
      this.toast.success(
        'Datos de mercado obtenidos',
        `${res.ticker}: ${res.price} ${unit} (${athDetail})`,
      );
    } else {
      this.toast.error('Consulta no exitosa', res.error || 'Verifica el ticker o la conexión.');
    }
  }

  onSubmit(): void {
    if (!this.formIsin().trim() || !this.formTicker().trim() || !this.formName().trim()) {
      this.toast.warning('Campos incompletos', 'ISIN, Ticker y Nombre son obligatorios.');
      return;
    }

    const isinCheck = validateIsin(this.formIsin());
    if (!isinCheck.valid) {
      this.toast.error('ISIN inválido', isinCheck.message);
      return;
    }

    const normalizedIsin = isinCheck.isin;
    const editingId = this.editingAsset()?.id;
    const duplicateAsset = this.store
      .assets()
      .find((a) => a.id !== editingId && a.isin.trim().toUpperCase() === normalizedIsin);

    if (duplicateAsset) {
      this.toast.error(
        'ISIN duplicado',
        UI_MESSAGES.assets.duplicateIsinDetail(normalizedIsin, duplicateAsset.ticker),
      );
      return;
    }

    const projectedWeight = this.categoryProjectedWeight();
    const isWeightValid = this.isCategoryWeightBalanced();

    const assetId =
      this.editingAsset()?.id || `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const assetToSave: Asset = {
      id: assetId,
      isin: normalizedIsin,
      ticker: this.formTicker().trim().toUpperCase(),
      name: this.formName().trim(),
      category: this.formCategory(),
      baseWeightPercentage: Number(this.formBaseWeight()) || 0,
      currentPrice: Number(this.formCurrentPrice()) || 0,
      athPrice: Number(this.formAthPrice()) || Number(this.formCurrentPrice()) || 0,
      currency: this.formCurrency(),
      status: 'idle',
      statusMessage: UI_MESSAGES.status.readyForSync,
    };

    this.store.saveAsset(assetToSave);

    if (!isWeightValid) {
      const categoryLabel = this.formCategory() === 'equity' ? 'Renta Variable' : 'Oro / Refugio';
      this.toast.warning(
        'Ponderación no suma 100%',
        UI_MESSAGES.assets.categoryWeightWarningDetail(categoryLabel, projectedWeight),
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
