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
import { PwaModalComponent } from 'pwa-ui-core/components';
import { PwaToastService } from 'pwa-ui-core/services';
import {
  BackupService,
  MAX_BACKUP_BYTES,
  PortfolioSettings,
  PortfolioStore,
  QuoteProviderType,
  RoundingMode,
  UI_MESSAGES,
  validatePortfolioSettingsDraft,
} from '../../../../core';
import { DecimalInputDirective, FocusTrapDirective } from '../../../../shared';

const roundPercentage = (value: number): number => Math.round(value * 100) / 100;

@Component({
  selector: 'app-settings-modal',
  imports: [NgClass, FormsModule, DecimalInputDirective, FocusTrapDirective, PwaModalComponent],
  templateUrl: './settings-modal.component.html',
  styleUrl: './settings-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsModalComponent {
  private readonly store = inject(PortfolioStore);
  private readonly backupService = inject(BackupService);
  private readonly toast = inject(PwaToastService);

  readonly isOpen = input<boolean>(false);
  readonly close = output<void>();

  readonly activeTab = signal<'strategy' | 'api' | 'backup'>('strategy');
  readonly settings = signal<PortfolioSettings>(this.cloneSettings());
  readonly includeApiKeyInBackup = signal<boolean>(false);

  readonly classSplitSum = computed<number>(() => {
    const current = this.settings();
    return roundPercentage(
      (Number(current.equityPercentage) || 0) + (Number(current.safeHavenPercentage) || 0),
    );
  });

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        untracked(() => {
          this.settings.set(this.cloneSettings());
          this.includeApiKeyInBackup.set(false);
        });
      }
    });
  }

  private cloneSettings(): PortfolioSettings {
    return structuredClone(this.store.settings());
  }

  private computeComplement(val: number): number {
    const num = Number(val) || 0;
    if (num >= 0 && num <= 100) {
      return roundPercentage(100 - num);
    }
    return 0;
  }

  handleClose(): void {
    this.settings.set(this.cloneSettings());
    this.includeApiKeyInBackup.set(false);
    this.close.emit();
  }

  onTotalBudgetChange(val: number): void {
    this.settings.update((current) => ({ ...current, totalBudget: val }));
  }

  onEquityPercentageChange(val: number): void {
    this.settings.update((current) => ({
      ...current,
      equityPercentage: val,
      safeHavenPercentage: this.computeComplement(val),
    }));
  }

  onSafeHavenPercentageChange(val: number): void {
    this.settings.update((current) => ({
      ...current,
      safeHavenPercentage: val,
      equityPercentage: this.computeComplement(val),
    }));
  }

  onFixedBaseRatioChange(val: number): void {
    this.settings.update((current) => ({
      ...current,
      equityFixedBaseRatio: val,
      equityDynamicRatio: this.computeComplement(val),
    }));
  }

  onDynamicRatioChange(val: number): void {
    this.settings.update((current) => ({
      ...current,
      equityDynamicRatio: val,
      equityFixedBaseRatio: this.computeComplement(val),
    }));
  }

  setRoundingMode(roundingMode: RoundingMode): void {
    this.settings.update((current) => ({ ...current, roundingMode }));
  }

  setProvider(provider: QuoteProviderType): void {
    this.settings.update((current) => ({
      ...current,
      apiSettings: { ...current.apiSettings, provider },
    }));
  }

  onCorsProxyUrlChange(corsProxyUrl: string): void {
    this.settings.update((current) => ({
      ...current,
      apiSettings: { ...current.apiSettings, corsProxyUrl },
    }));
  }

  onApiKeyChange(apiKey: string): void {
    this.settings.update((current) => ({
      ...current,
      apiSettings: { ...current.apiSettings, apiKey },
    }));
  }

  onCustomProxyUrlTemplateChange(customProxyUrlTemplate: string): void {
    this.settings.update((current) => ({
      ...current,
      apiSettings: { ...current.apiSettings, customProxyUrlTemplate },
    }));
  }

  onIncludeApiKeyInBackupChange(include: boolean): void {
    this.includeApiKeyInBackup.set(include);
  }

  saveSettings(): void {
    const validation = validatePortfolioSettingsDraft(this.settings());
    if (!validation.valid) {
      this.activeTab.set(validation.tab);
      this.toast.error('Configuración inválida', validation.message);
      return;
    }

    this.store.updateSettings(validation.settings);
    this.toast.success('Configuración guardada', 'Los nuevos parámetros han sido aplicados.');
    this.close.emit();
  }

  exportData(): void {
    const includeKey = this.includeApiKeyInBackup();
    this.backupService.exportBackup({ includeApiKey: includeKey });
    const detail = includeKey
      ? UI_MESSAGES.backup.exportWithKeyDetail
      : UI_MESSAGES.backup.exportWithoutKeyDetail;
    this.toast.success('Copia generada', detail);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const file = input.files[0];
    if (file.size > MAX_BACKUP_BYTES) {
      this.toast.error('Error al importar', UI_MESSAGES.backup.maxSizeExceeded);
      input.value = '';
      return;
    }

    const reader = new FileReader();

    reader.onload = (e) => {
      const content = typeof e.target?.result === 'string' ? e.target.result : '';
      const res = this.backupService.importBackup(content);
      if (res.success) {
        this.settings.set(this.cloneSettings());
        this.toast.success('Restauración completada', res.message);
      } else {
        this.toast.error('Error al importar', res.message);
      }
    };

    reader.onerror = () => {
      this.toast.error('Error al importar', UI_MESSAGES.backup.fileReadError);
    };

    reader.readAsText(file);
    input.value = '';
  }

  resetDefaults(): void {
    if (confirm(UI_MESSAGES.backup.resetConfirm)) {
      this.store.resetToDefaults();
      this.settings.set(this.cloneSettings());
      this.includeApiKeyInBackup.set(false);
      this.toast.info('Valores restablecidos', 'Se han restaurado los activos de ejemplo.');
    }
  }
}
