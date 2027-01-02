import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { PwaBadgeComponent, PwaToastContainerComponent } from 'pwa-ui-core/components';
import { APP_VERSION, Asset, DRAWDOWN_BRACKETS, DrawdownBracket } from './core';
import { AssetModalComponent } from './features/assets';
import {
  AllocationChartComponent,
  AllocationTableComponent,
  KpiCardsComponent,
} from './features/dashboard';
import { SettingsModalComponent } from './features/settings';
import { BRACKET_TONE_BADGE_CLASSES, BRACKET_TONE_TEXT_CLASSES, HeaderComponent } from './shared';

interface ExplainerRow {
  bracket: DrawdownBracket;
  label: string;
  textClasses: string;
  badgeClasses: string;
}

const formatPercent = (value: number): string => `${value.toFixed(1).replace('.', ',')} %`;

const buildExplainerRows = (): ExplainerRow[] =>
  DRAWDOWN_BRACKETS.map((bracket, index) => {
    const previousMax = DRAWDOWN_BRACKETS[index - 1]?.maxDrawdown ?? 0;
    return {
      bracket,
      label:
        bracket.maxDrawdown === null
          ? `> ${formatPercent(previousMax)}`
          : formatPercent(bracket.maxDrawdown),
      textClasses: BRACKET_TONE_TEXT_CLASSES[bracket.tone],
      badgeClasses: BRACKET_TONE_BADGE_CLASSES[bracket.tone],
    };
  });

@Component({
  selector: 'app-root',
  imports: [
    NgClass,
    HeaderComponent,
    PwaBadgeComponent,
    PwaToastContainerComponent,
    KpiCardsComponent,
    AllocationTableComponent,
    AllocationChartComponent,
    AssetModalComponent,
    SettingsModalComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  readonly appVersion = APP_VERSION;
  readonly isAssetModalOpen = signal<boolean>(false);
  readonly editingAsset = signal<Asset | null>(null);
  readonly isSettingsModalOpen = signal<boolean>(false);
  readonly isAnyModalOpen = computed(() => this.isAssetModalOpen() || this.isSettingsModalOpen());
  readonly showStrategyExplainer = signal<boolean>(false);
  readonly explainerRows = buildExplainerRows();

  toggleStrategyExplainer(): void {
    this.showStrategyExplainer.update((open) => !open);
  }

  openAddAssetModal(): void {
    this.editingAsset.set(null);
    this.isAssetModalOpen.set(true);
  }

  openEditAssetModal(asset: Asset): void {
    this.editingAsset.set(asset);
    this.isAssetModalOpen.set(true);
  }

  closeAssetModal(): void {
    this.isAssetModalOpen.set(false);
    this.editingAsset.set(null);
  }

  openSettingsModal(): void {
    this.isSettingsModalOpen.set(true);
  }

  closeSettingsModal(): void {
    this.isSettingsModalOpen.set(false);
  }
}
