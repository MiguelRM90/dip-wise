import { ComponentFixture, TestBed } from '@angular/core/testing';
import { appConfig } from '../../../../app.config';
import { PortfolioStore } from '../../../../core';
import { AllocationChartComponent } from './allocation-chart.component';

describe('AllocationChartComponent', () => {
  let fixture: ComponentFixture<AllocationChartComponent>;
  let component: AllocationChartComponent;
  let store: PortfolioStore;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AllocationChartComponent],
      providers: [...appConfig.providers],
    }).compileComponents();

    store = TestBed.inject(PortfolioStore);
    fixture = TestBed.createComponent(AllocationChartComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
  });

  it('should reveal accessible tooltip on SVG donut slices and sync hoveredAssetId (U5)', () => {
    const firstAsset = store.assets()[0];
    const slice = fixture.nativeElement.querySelector('svg circle.chart-slice') as SVGCircleElement;
    expect(slice).toBeTruthy();
    expect(slice.getAttribute('role')).toBe('img');
    expect(slice.getAttribute('tabindex')).toBe('0');
    expect(slice.getAttribute('aria-label')).toContain(firstAsset.ticker);

    const tooltipId = slice.getAttribute('aria-describedby');
    expect(tooltipId).toBeTruthy();
    const tooltip = document.getElementById(tooltipId!);
    expect(tooltip?.getAttribute('role')).toBe('tooltip');
    expect(tooltip?.hidden).toBe(true);

    slice.dispatchEvent(new MouseEvent('mouseenter'));
    expect(component.hoveredAssetId()).toBe(firstAsset.id);
    expect(tooltip?.hidden).toBe(false);
    expect(tooltip?.textContent).toBe(
      `${firstAsset.name} — ${firstAsset.ticker} (${firstAsset.isin})`,
    );

    slice.dispatchEvent(new FocusEvent('focus'));
    expect(component.hoveredAssetId()).toBe(firstAsset.id);
    expect(tooltip?.hidden).toBe(false);

    slice.dispatchEvent(new FocusEvent('blur'));
    expect(component.hoveredAssetId()).toBeNull();
    expect(tooltip?.hidden).toBe(true);
  });

  it('should reveal accessible tooltip on legend buttons and sync hoveredAssetId (U5)', () => {
    const firstAsset = store.assets()[0];
    const legendBtn = fixture.nativeElement.querySelector(
      'button.chart-legend-item',
    ) as HTMLButtonElement;
    expect(legendBtn).toBeTruthy();

    const tooltipId = legendBtn.getAttribute('aria-describedby');
    expect(tooltipId).toBeTruthy();
    const tooltip = document.getElementById(tooltipId!);
    expect(tooltip?.getAttribute('role')).toBe('tooltip');
    expect(tooltip?.hidden).toBe(true);

    legendBtn.dispatchEvent(new MouseEvent('mouseenter'));
    expect(component.hoveredAssetId()).toBe(firstAsset.id);
    expect(tooltip?.hidden).toBe(false);
    expect(tooltip?.textContent).toBe(
      `${firstAsset.name} — ${firstAsset.ticker} (${firstAsset.isin})`,
    );

    legendBtn.dispatchEvent(new FocusEvent('blur'));
    expect(component.hoveredAssetId()).toBeNull();
    expect(tooltip?.hidden).toBe(true);
  });
});
