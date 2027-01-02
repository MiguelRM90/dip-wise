import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { PwaBadgeComponent } from 'pwa-ui-core/components';
import { PwaService, PwaToastService, ThemeService } from 'pwa-ui-core/services';
import { QuoteService, UI_MESSAGES } from '../../../core';

@Component({
  selector: 'app-header',
  imports: [NgClass, PwaBadgeComponent],
  templateUrl: './header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderComponent {
  readonly themeService = inject(ThemeService);
  readonly pwaService = inject(PwaService);
  readonly quoteService = inject(QuoteService);
  private readonly toastService = inject(PwaToastService);
  readonly statusLabels = UI_MESSAGES.status;

  readonly openAddAsset = output<void>();
  readonly openSettings = output<void>();

  async syncQuotes(): Promise<void> {
    const { successCount, failureCount } = await this.quoteService.updateAllQuotes();
    if (failureCount === 0 && successCount > 0) {
      this.toastService.success(
        'Cotizaciones actualizadas',
        `Se han actualizado ${successCount} activos con éxito.`,
      );
    } else if (successCount > 0 && failureCount > 0) {
      this.toastService.warning(
        'Actualización parcial',
        `${successCount} actualizados, ${failureCount} con error (puedes ajustar el precio manualmente).`,
      );
    } else if (failureCount > 0) {
      this.toastService.error(
        'Error de conexión de mercado',
        'No se pudieron consultar cotizaciones. Revisa tu API o edita los precios directamente en la tabla.',
      );
    }
  }

  async installPwa(): Promise<void> {
    const accepted = await this.pwaService.promptInstall();
    if (accepted) {
      this.toastService.success(
        'DipWise instalada',
        'La aplicación ahora está disponible en tu sistema.',
      );
    }
  }
}
