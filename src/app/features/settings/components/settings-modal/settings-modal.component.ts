import { CommonModule } from '@angular/common';
import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PwaToastService } from 'pwa-ui-core/services';
import {
  MAX_BACKUP_BYTES,
  PortfolioSettings,
  StorageService,
  validatePortfolioSettingsDraft,
} from '../../../../core';
import { DecimalInputDirective } from '../../../../shared';

const roundPercentage = (value: number): number => Math.round(value * 100) / 100;

@Component({
  selector: 'app-settings-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalInputDirective],
  templateUrl: './settings-modal.component.html',
  styleUrl: './settings-modal.component.css',
})
export class SettingsModalComponent {
  private readonly storage = inject(StorageService);
  private readonly toast = inject(PwaToastService);

  readonly isOpen = input<boolean>(false);
  readonly close = output<void>();

  readonly activeTab = signal<'strategy' | 'api' | 'backup'>('strategy');

  settings: PortfolioSettings = this.cloneSettings();
  includeApiKeyInBackup = false;

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        this.settings = untracked(() => this.cloneSettings());
        this.includeApiKeyInBackup = false;
      }
    });
  }

  private cloneSettings(): PortfolioSettings {
    return structuredClone(this.storage.settings());
  }

  private computeComplement(val: number): number {
    const num = Number(val) || 0;
    if (num >= 0 && num <= 100) {
      return roundPercentage(100 - num);
    }
    return 0;
  }

  classSplitSum(): number {
    return roundPercentage(
      (Number(this.settings.equityPercentage) || 0) +
        (Number(this.settings.safeHavenPercentage) || 0),
    );
  }

  handleClose(): void {
    this.settings = this.cloneSettings();
    this.includeApiKeyInBackup = false;
    this.close.emit();
  }

  onEquityPercentageChange(val: number): void {
    this.settings.safeHavenPercentage = this.computeComplement(val);
  }

  onSafeHavenPercentageChange(val: number): void {
    this.settings.equityPercentage = this.computeComplement(val);
  }

  onFixedBaseRatioChange(val: number): void {
    this.settings.equityDynamicRatio = this.computeComplement(val);
  }

  onDynamicRatioChange(val: number): void {
    this.settings.equityFixedBaseRatio = this.computeComplement(val);
  }

  saveSettings(): void {
    const validation = validatePortfolioSettingsDraft(this.settings);
    if (!validation.valid) {
      this.activeTab.set(validation.tab);
      this.toast.error('Configuración inválida', validation.message);
      return;
    }

    this.storage.updateSettings(validation.settings);
    this.toast.success('Configuración guardada', 'Los nuevos parámetros han sido aplicados.');
    this.close.emit();
  }

  exportData(): void {
    this.storage.exportBackup({ includeApiKey: this.includeApiKeyInBackup });
    const detail = this.includeApiKeyInBackup
      ? 'Archivo JSON descargado (incluye API Key sin cifrar).'
      : 'Archivo JSON descargado (API Key excluida por seguridad).';
    this.toast.success('Copia generada', detail);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const file = input.files[0];
    if (file.size > MAX_BACKUP_BYTES) {
      this.toast.error('Error al importar', 'El archivo supera el tamaño máximo permitido (512 KB).');
      input.value = '';
      return;
    }

    const reader = new FileReader();

    reader.onload = (e) => {
      const content = typeof e.target?.result === 'string' ? e.target.result : '';
      const res = this.storage.importBackup(content);
      if (res.success) {
        this.settings = this.cloneSettings();
        this.toast.success('Restauración completada', res.message);
      } else {
        this.toast.error('Error al importar', res.message);
      }
    };

    reader.onerror = () => {
      this.toast.error('Error al importar', 'No se pudo leer el archivo seleccionado.');
    };

    reader.readAsText(file);
    input.value = '';
  }

  resetDefaults(): void {
    if (
      confirm(
        '¿Restablecer cartera y parámetros por defecto? Se perderán las modificaciones locales.',
      )
    ) {
      this.storage.resetToDefaults();
      this.settings = this.cloneSettings();
      this.includeApiKeyInBackup = false;
      this.toast.info('Valores restablecidos', 'Se han restaurado los activos de ejemplo.');
    }
  }
}
