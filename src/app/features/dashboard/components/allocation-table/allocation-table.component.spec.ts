import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PwaToastService } from 'pwa-ui-core/services';
import { appConfig } from '../../../../app.config';
import { PortfolioStore } from '../../../../core';
import { AllocationTableComponent } from './allocation-table.component';

describe('AllocationTableComponent', () => {
  let fixture: ComponentFixture<AllocationTableComponent>;
  let store: PortfolioStore;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AllocationTableComponent],
      providers: [
        ...appConfig.providers,
        provideHttpClient(),
        {
          provide: PwaToastService,
          useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
        },
      ],
    }).compileComponents();

    store = TestBed.inject(PortfolioStore);
    fixture = TestBed.createComponent(AllocationTableComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
  });

  it('should reveal accessible tooltip with full asset name, ticker, and ISIN on hover and focus (U5)', () => {
    const firstAsset = store.assets()[0];
    const trigger = fixture.nativeElement.querySelector(
      '.asset-tooltip-trigger',
    ) as HTMLButtonElement;
    expect(trigger).toBeTruthy();

    const truncatedName = trigger.querySelector('.asset-name');
    expect(truncatedName).toBeTruthy();
    expect(truncatedName?.getAttribute('title')).toBeNull();

    const tooltipId = trigger.getAttribute('aria-describedby');
    expect(tooltipId).toBeTruthy();
    const tooltip = document.getElementById(tooltipId!);
    expect(tooltip?.getAttribute('role')).toBe('tooltip');
    expect(tooltip?.hidden).toBe(true);

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    expect(tooltip?.hidden).toBe(false);
    expect(tooltip?.textContent).toBe(
      `${firstAsset.name} — ${firstAsset.ticker} (${firstAsset.isin})`,
    );

    trigger.dispatchEvent(new FocusEvent('focus'));
    expect(tooltip?.hidden).toBe(false);
    trigger.dispatchEvent(new FocusEvent('blur'));
    expect(tooltip?.hidden).toBe(true);
  });
});
