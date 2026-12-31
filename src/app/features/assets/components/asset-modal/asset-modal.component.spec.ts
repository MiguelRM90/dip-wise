import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PwaToastService } from 'pwa-ui-core/services';
import { QuoteService, StorageService } from '../../../../core';
import { AssetModalComponent } from './asset-modal.component';

describe('AssetModalComponent', () => {
  let fixture: ComponentFixture<AssetModalComponent>;
  let component: AssetModalComponent;
  let storage: StorageService;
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
        StorageService,
        provideHttpClient(),
        { provide: PwaToastService, useValue: toastMock },
      ],
    }).compileComponents();

    storage = TestBed.inject(StorageService);
    fixture = TestBed.createComponent(AssetModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should reject adding a new asset with a duplicate ISIN', () => {
    const existing = storage.assets()[0];
    const initialCount = storage.assets().length;

    component.formIsin = existing.isin.toLowerCase();
    component.formTicker = 'NEW.AS';
    component.formName = 'Duplicate Test';
    component.formCategory = 'equity';
    component.formBaseWeight = 10;
    component.formCurrentPrice = 50;
    component.formAthPrice = 60;

    component.onSubmit();

    expect(storage.assets().length).toBe(initialCount);
    expect(storage.assets().find((a) => a.id === existing.id)?.name).toBe(existing.name);
    expect(toastMock.error).toHaveBeenCalledWith('ISIN duplicado', expect.stringContaining(existing.isin));
  });

  it('should allow saving an edited asset with its own ISIN', () => {
    const existing = storage.assets()[0];
    fixture.componentRef.setInput('editingAsset', existing);
    fixture.detectChanges();

    component.formName = 'Edited Asset Name';
    component.onSubmit();

    expect(toastMock.error).not.toHaveBeenCalled();
    expect(storage.assets().find((a) => a.id === existing.id)?.name).toBe('Edited Asset Name');
  });

  it('should reset price, ATH, and currency when editing ticker manually', () => {
    const existing = storage.assets()[0];
    fixture.componentRef.setInput('editingAsset', existing);
    fixture.detectChanges();

    expect(component.formAthPrice).toBeGreaterThan(0);
    expect(component.formCurrency).toBe(existing.currency);

    component.onTickerInputChange('OTHER.DE');

    expect(component.formCurrentPrice).toBe(0);
    expect(component.formAthPrice).toBe(0);
    expect(component.formCurrency).toBeUndefined();
  });

  it('should use pure fetchQuote without writing to storage and reset ATH on alternative listing', async () => {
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

    const existing = storage.assets()[0];
    fixture.componentRef.setInput('editingAsset', existing);
    fixture.detectChanges();
    const assetsRefBefore = storage.assets();

    await component.selectAlternativeQuote({ symbol: 'SGLD.L', exchDisp: 'LSE' });

    expect(fetchSpy).toHaveBeenCalledWith('SGLD.L', existing.isin.toUpperCase());
    expect(updateSingleSpy).not.toHaveBeenCalled();
    expect(storage.assets()).toBe(assetsRefBefore);
    expect(component.formCurrentPrice).toBe(341.4);
    expect(component.formAthPrice).toBe(534.03);
    expect(component.formCurrency).toBe('USD');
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

    const existing = storage.assets()[0];
    fixture.componentRef.setInput('editingAsset', { ...existing, athPrice: 140 });
    fixture.detectChanges();

    await component.fetchByTicker();

    expect(component.formCurrentPrice).toBe(98);
    expect(component.formAthPrice).toBe(140);
  });

  it('should reject invalid ISIN format and wrong ISO 6166 check digit on submit and fetch (F12)', async () => {
    const quoteService = TestBed.inject(QuoteService);
    const resolveSpy = vi.spyOn(quoteService, 'resolveTickerFromIsin');
    const initialCount = storage.assets().length;

    component.formIsin = 'IE00B4L5Y984';
    component.formTicker = 'TEST.AS';
    component.formName = 'Invalid Checksum ETF';

    await component.fetchByIsin();
    expect(resolveSpy).not.toHaveBeenCalled();
    expect(toastMock.error).toHaveBeenCalledWith('ISIN inválido', expect.stringContaining('ISO 6166'));

    toastMock.error.mockClear();
    component.onSubmit();
    expect(storage.assets().length).toBe(initialCount);
    expect(toastMock.error).toHaveBeenCalledWith('ISIN inválido', expect.stringContaining('ISO 6166'));

    toastMock.error.mockClear();
    component.formIsin = '1234';
    component.onSubmit();
    expect(storage.assets().length).toBe(initialCount);
    expect(toastMock.error).toHaveBeenCalledWith('ISIN inválido', expect.stringContaining('12 caracteres'));
  });
});
