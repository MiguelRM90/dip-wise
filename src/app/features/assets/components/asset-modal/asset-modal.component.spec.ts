import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PwaToastService } from 'pwa-ui-core/services';
import { PortfolioStore, QuoteService } from '../../../../core';
import { AssetModalComponent } from './asset-modal.component';

describe('AssetModalComponent', () => {
  let fixture: ComponentFixture<AssetModalComponent>;
  let component: AssetModalComponent;
  let store: PortfolioStore;
  let toastMock: {
    success: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    warning: ReturnType<typeof vi.fn>;
    info: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    localStorage.clear();
    toastMock = {
      success: vi.fn(),
      error: vi.fn(),
      warning: vi.fn(),
      info: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [AssetModalComponent],
      providers: [
        PortfolioStore,
        provideHttpClient(),
        { provide: PwaToastService, useValue: toastMock },
      ],
    }).compileComponents();

    store = TestBed.inject(PortfolioStore);
    fixture = TestBed.createComponent(AssetModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should reject adding a new asset with a duplicate ISIN', () => {
    const existing = store.assets()[0];
    const initialCount = store.assets().length;

    component.formIsin.set(existing.isin.toLowerCase());
    component.formTicker.set('NEW.AS');
    component.formName.set('Duplicate Test');
    component.formCategory.set('equity');
    component.formBaseWeight.set(10);
    component.formCurrentPrice.set(50);
    component.formAthPrice.set(60);

    component.onSubmit();

    expect(store.assets().length).toBe(initialCount);
    expect(store.assets().find((a) => a.id === existing.id)?.name).toBe(existing.name);
    expect(toastMock.error).toHaveBeenCalledWith(
      'ISIN duplicado',
      expect.stringContaining(existing.isin),
    );
  });

  it('should allow saving an edited asset with its own ISIN', () => {
    const existing = store.assets()[0];
    fixture.componentRef.setInput('editingAsset', existing);
    fixture.detectChanges();

    component.formName.set('Edited Asset Name');
    component.onSubmit();

    expect(toastMock.error).not.toHaveBeenCalled();
    expect(store.assets().find((a) => a.id === existing.id)?.name).toBe('Edited Asset Name');
  });

  it('should reset price, ATH, and currency when editing ticker manually', () => {
    const existing = store.assets()[0];
    fixture.componentRef.setInput('editingAsset', existing);
    fixture.detectChanges();

    expect(component.formAthPrice()).toBeGreaterThan(0);
    expect(component.formCurrency()).toBe(existing.currency);

    component.onTickerInputChange('OTHER.DE');

    expect(component.formCurrentPrice()).toBe(0);
    expect(component.formAthPrice()).toBe(0);
    expect(component.formCurrency()).toBeUndefined();
  });

  it('should use pure fetchQuote without writing to store and update OnPush DOM after async fetch', async () => {
    const quoteService = TestBed.inject(QuoteService);
    const fetchSpy = vi.spyOn(quoteService, 'fetchQuote').mockResolvedValue({
      isin: 'IE00B4ND3602',
      ticker: 'SGLD.L',
      price: 341.4,
      ath: 534.03,
      athSource: 'all_time',
      currency: 'USD',
      success: true,
    });
    const updateSingleSpy = vi.spyOn(quoteService, 'updateSingleAssetQuote');

    const existing = store.assets()[0];
    fixture.componentRef.setInput('editingAsset', existing);
    fixture.detectChanges();
    const assetsRefBefore = store.assets();

    await component.selectAlternativeQuote({ symbol: 'SGLD.L', exchDisp: 'LSE' });
    fixture.detectChanges();

    expect(fetchSpy).toHaveBeenCalledWith('SGLD.L', existing.isin.toUpperCase());
    expect(updateSingleSpy).not.toHaveBeenCalled();
    expect(store.assets()).toBe(assetsRefBefore);
    expect(component.formCurrentPrice()).toBe(341.4);
    expect(component.formAthPrice()).toBe(534.03);
    expect(component.formCurrency()).toBe('USD');
    expect(fixture.nativeElement.textContent).toContain('USD');
  });

  it('should preserve manual ATH when provider returns athSource none', async () => {
    const quoteService = TestBed.inject(QuoteService);
    vi.spyOn(quoteService, 'fetchQuote').mockResolvedValue({
      isin: 'IE00B4L5Y983',
      ticker: 'IWDA.AS',
      price: 98,
      ath: undefined,
      athSource: 'none',
      currency: 'EUR',
      success: true,
    });

    const existing = store.assets()[0];
    fixture.componentRef.setInput('editingAsset', { ...existing, athPrice: 140 });
    fixture.detectChanges();

    await component.fetchByTicker();

    expect(component.formCurrentPrice()).toBe(98);
    expect(component.formAthPrice()).toBe(140);
  });

  it('should compute categoryProjectedWeight and reject invalid ISIN on submit and fetch (F12, A8)', async () => {
    const quoteService = TestBed.inject(QuoteService);
    const resolveSpy = vi.spyOn(quoteService, 'resolveTickerFromIsin');
    const initialCount = store.assets().length;

    expect(component.categoryProjectedWeight()).toBe(125);
    expect(component.isCategoryWeightBalanced()).toBe(false);

    component.formIsin.set('IE00B4L5Y984');
    component.formTicker.set('TEST.AS');
    component.formName.set('Invalid Checksum ETF');

    await component.fetchByIsin();
    expect(resolveSpy).not.toHaveBeenCalled();
    expect(toastMock.error).toHaveBeenCalledWith(
      'ISIN inválido',
      expect.stringContaining('ISO 6166'),
    );

    toastMock.error.mockClear();
    component.onSubmit();
    expect(store.assets().length).toBe(initialCount);
    expect(toastMock.error).toHaveBeenCalledWith(
      'ISIN inválido',
      expect.stringContaining('ISO 6166'),
    );

    toastMock.error.mockClear();
    component.formIsin.set('1234');
    component.onSubmit();
    expect(store.assets().length).toBe(initialCount);
    expect(toastMock.error).toHaveBeenCalledWith(
      'ISIN inválido',
      expect.stringContaining('12 caracteres'),
    );
  });

  it('should render PwaModalComponent dialog semantics, close on Escape, trap focus, and link labels (A6)', async () => {
    const closeSpy = vi.fn();
    component.close.subscribe(closeSpy);

    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toBe('Nuevo Activo en Cartera');

    const labels = Array.from(
      fixture.nativeElement.querySelectorAll('label[for]'),
    ) as HTMLLabelElement[];
    expect(labels.length).toBe(6);
    for (const label of labels) {
      const targetId = label.getAttribute('for')!;
      expect(fixture.nativeElement.querySelector(`#${targetId}`)).toBeTruthy();
    }

    const footerButtons = Array.from(
      fixture.nativeElement.querySelectorAll('.pwa-modal__footer button'),
    ) as HTMLButtonElement[];
    expect(footerButtons.length).toBe(2);
    const submitButton = footerButtons[1];
    expect(submitButton.getAttribute('form')).toBe('asset-modal-form');

    const firstCloseBtn = dialog?.querySelector('.pwa-modal__header button') as HTMLButtonElement;
    submitButton.focus();
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(firstCloseBtn);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('should submit the form when clicking the footer submit button linked via form attribute (A6)', () => {
    const initialCount = store.assets().length;

    component.formIsin.set('FR0010315770');
    component.formTicker.set('CW8.PA');
    component.formName.set('Amundi MSCI World');
    component.formCategory.set('equity');
    component.formBaseWeight.set(10);
    component.formCurrentPrice.set(500);
    component.formAthPrice.set(520);
    fixture.detectChanges();

    const submitButton = fixture.nativeElement.querySelector(
      '.pwa-modal__footer button[type="submit"]',
    ) as HTMLButtonElement;
    submitButton.click();

    expect(store.assets().length).toBe(initialCount + 1);
    expect(store.assets().some((a) => a.isin === 'FR0010315770')).toBe(true);
  });
});
