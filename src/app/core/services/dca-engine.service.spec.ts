import { TestBed } from '@angular/core/testing';
import { DcaEngineService } from './dca-engine.service';
import { PortfolioStore } from './portfolio.store';

describe('DcaEngineService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should reactively recompute summary when PortfolioStore signals change', () => {
    const store = TestBed.inject(PortfolioStore);
    const service = TestBed.inject(DcaEngineService);

    expect(service.summary().totalBudget).toBe(600);
    expect(service.summary().isExactMatch).toBe(true);

    store.updateSettings({ totalBudget: 1000 });
    expect(service.summary().totalBudget).toBe(1000);
    expect(service.summary().allocatedBudget).toBe(1000);
    expect(service.summary().isExactMatch).toBe(true);

    store.assets.set([]);
    expect(service.summary().allocations).toEqual([]);
    expect(service.summary().allocatedBudget).toBe(0);
  });
});
