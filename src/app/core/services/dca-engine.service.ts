import { Injectable, computed, inject } from '@angular/core';
import { calculateAllocations } from '../engine/dca-engine';
import { PortfolioSummary } from '../models/portfolio.model';
import { PortfolioStore } from './portfolio.store';

@Injectable({
  providedIn: 'root',
})
export class DcaEngineService {
  private readonly store = inject(PortfolioStore);

  readonly assets = this.store.assets;
  readonly settings = this.store.settings;

  readonly summary = computed<PortfolioSummary>(() =>
    calculateAllocations(this.assets(), this.settings()),
  );
}
