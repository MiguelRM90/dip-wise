import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PwaToastService } from 'pwa-ui-core/services';
import { MAX_BACKUP_BYTES, StorageService } from '../../../../core';
import { SettingsModalComponent } from './settings-modal.component';

describe('SettingsModalComponent', () => {
  let fixture: ComponentFixture<SettingsModalComponent>;
  let component: SettingsModalComponent;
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
      imports: [SettingsModalComponent],
      providers: [StorageService, { provide: PwaToastService, useValue: toastMock }],
    }).compileComponents();

    storage = TestBed.inject(StorageService);
    fixture = TestBed.createComponent(SettingsModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should not mutate stored apiSettings when closing without saving', () => {
    const originalProvider = storage.settings().apiSettings.provider;
    const originalApiKey = storage.settings().apiSettings.apiKey;

    component.settings.apiSettings.provider = 'fmp';
    component.settings.apiSettings.apiKey = 'secret-temp-key';
    component.handleClose();

    expect(storage.settings().apiSettings.provider).toBe(originalProvider);
    expect(storage.settings().apiSettings.apiKey).toBe(originalApiKey);
    expect(component.settings.apiSettings.apiKey).toBe(originalApiKey);
  });

  it('should reset draft settings and includeApiKeyInBackup when reopened', () => {
    component.settings.apiSettings.apiKey = 'dirty-value';
    component.includeApiKeyInBackup = true;

    fixture.componentRef.setInput('isOpen', false);
    fixture.detectChanges();

    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();

    expect(component.settings.apiSettings.apiKey).toBe(storage.settings().apiSettings.apiKey);
    expect(component.includeApiKeyInBackup).toBe(false);
  });

  it('should pass includeApiKey opt-in flag when exporting backup (S1)', () => {
    const exportSpy = vi.spyOn(storage, 'exportBackup').mockReturnValue({
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: structuredClone(storage.settings()),
      assets: structuredClone(storage.assets()),
    });

    expect(component.includeApiKeyInBackup).toBe(false);
    component.exportData();
    expect(exportSpy).toHaveBeenLastCalledWith({ includeApiKey: false });

    component.includeApiKeyInBackup = true;
    component.exportData();
    expect(exportSpy).toHaveBeenLastCalledWith({ includeApiKey: true });
  });

  it('should reject invalid budget, out-of-range percentages, and non-HTTPS proxy URLs (F11, S5)', () => {
    const closeSpy = vi.fn();
    component.close.subscribe(closeSpy);
    const initialBudget = storage.settings().totalBudget;

    component.activeTab.set('api');
    component.settings.totalBudget = 0;
    component.saveSettings();
    expect(component.activeTab()).toBe('strategy');
    expect(toastMock.error).toHaveBeenCalled();
    expect(storage.settings().totalBudget).toBe(initialBudget);
    expect(closeSpy).not.toHaveBeenCalled();

    component.settings.totalBudget = 600;
    component.settings.equityPercentage = 120;
    component.onEquityPercentageChange(120);
    component.saveSettings();
    expect(storage.settings().equityPercentage).not.toBe(120);
    expect(closeSpy).not.toHaveBeenCalled();

    component.settings.equityPercentage = 90;
    component.onEquityPercentageChange(90);
    component.settings.apiSettings.provider = 'custom_proxy';
    component.settings.apiSettings.customProxyUrlTemplate = 'http://insecure.example.com/{ticker}';
    component.saveSettings();
    expect(component.activeTab()).toBe('api');
    expect(storage.settings().apiSettings.provider).not.toBe('custom_proxy');
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('should accept comma decimals in strategy inputs via appDecimalInput (F11)', async () => {
    await fixture.whenStable();
    const inputs = fixture.nativeElement.querySelectorAll('input[appDecimalInput]');
    expect(inputs.length).toBe(5);

    const budgetInput = inputs[0] as HTMLInputElement;
    budgetInput.value = '750,50';
    budgetInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.settings.totalBudget).toBe(750.5);

    const equityInput = inputs[1] as HTMLInputElement;
    equityInput.value = '66,5';
    equityInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.settings.equityPercentage).toBe(66.5);
    expect(component.settings.safeHavenPercentage).toBe(33.5);
  });

  it('should reject oversized backup files before reading them (S3)', () => {
    const oversizedFile = new File(['a'.repeat(MAX_BACKUP_BYTES + 1)], 'huge.json', {
      type: 'application/json',
    });
    const fakeInput = { files: [oversizedFile], value: 'huge.json' } as unknown as HTMLInputElement;
    const readSpy = vi.spyOn(FileReader.prototype, 'readAsText');

    component.onFileSelected({ target: fakeInput } as unknown as Event);

    expect(readSpy).not.toHaveBeenCalled();
    expect(fakeInput.value).toBe('');
    expect(toastMock.error).toHaveBeenCalledWith(
      'Error al importar',
      expect.stringContaining('512 KB'),
    );
  });
});
