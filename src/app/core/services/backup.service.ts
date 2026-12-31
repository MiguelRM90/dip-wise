import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { UI_MESSAGES } from '../constants/ui-messages';
import { Asset } from '../models/asset.model';
import { PortfolioSettings } from '../models/portfolio.model';
import { CURRENT_BACKUP_VERSION, parseBackupJson } from '../utils/storage-validation.utils';
import { PortfolioStore } from './portfolio.store';

export interface BackupData {
  version: number;
  exportedAt: string;
  settings: PortfolioSettings;
  assets: Asset[];
}

export interface BackupExportOptions {
  includeApiKey?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class BackupService {
  private readonly store = inject(PortfolioStore);
  private readonly document = inject(DOCUMENT);

  buildBackupData(options?: BackupExportOptions): BackupData {
    const clonedSettings = structuredClone(this.store.settings());
    if (!options?.includeApiKey) {
      clonedSettings.apiSettings.apiKey = '';
    }

    return {
      version: CURRENT_BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      settings: clonedSettings,
      assets: structuredClone(this.store.assets()),
    };
  }

  exportBackup(options?: BackupExportOptions): BackupData {
    const backup = this.buildBackupData(options);
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    try {
      const link = this.document.createElement('a');
      link.href = url;
      link.download = `dipwise-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
    } finally {
      URL.revokeObjectURL(url);
    }

    return backup;
  }

  importBackup(jsonString: string): { success: boolean; message: string } {
    const parsed = parseBackupJson(jsonString);
    if (!parsed.valid) {
      return {
        success: false,
        message: parsed.message,
      };
    }

    this.store.replacePortfolio(parsed.data.assets, parsed.data.settings);

    return {
      success: true,
      message: UI_MESSAGES.backup.importSuccess(parsed.data.assets.length),
    };
  }
}
