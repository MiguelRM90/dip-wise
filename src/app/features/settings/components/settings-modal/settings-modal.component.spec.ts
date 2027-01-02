import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PwaToastService } from 'pwa-ui-core/services';
import { BackupService, MAX_BACKUP_BYTES, PortfolioStore } from '../../../../core';
import { SettingsModalComponent } from './settings-modal.component';

describe('SettingsModalComponent', () => {
  let fixture: ComponentFixture<SettingsModalComponent>;
  let component: SettingsModalComponent;
  let store: PortfolioStore;
  let backupService: BackupService;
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
      providers: [PortfolioStore, BackupService, { provide: PwaToastService, useValue: toastMock }],
    }).compileComponents();

    store = TestBed.inject(PortfolioStore);
    backupService = TestBed.inject(BackupService);
    fixture = TestBed.createComponent(SettingsModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should not mutate stored apiSettings when closing without saving', () => {
    const originalProvider = store.settings().apiSettings.provider;
    const originalApiKey = store.settings().apiSettings.apiKey;

    component.setProvider('fmp');
    component.onApiKeyChange('secret-temp-key');
    component.handleClose();

    expect(store.settings().apiSettings.provider).toBe(originalProvider);
    expect(store.settings().apiSettings.apiKey).toBe(originalApiKey);
    expect(component.settings().apiSettings.apiKey).toBe(originalApiKey);
  });

  it('should reset draft settings and includeApiKeyInBackup when reopened', () => {
    component.onApiKeyChange('dirty-value');
    component.onIncludeApiKeyInBackupChange(true);

    fixture.componentRef.setInput('isOpen', false);
    fixture.detectChanges();

    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();

    expect(component.settings().apiSettings.apiKey).toBe(store.settings().apiSettings.apiKey);
    expect(component.includeApiKeyInBackup()).toBe(false);
  });

  it('should pass includeApiKey opt-in flag to BackupService when exporting backup (S1, A4)', () => {
    const exportSpy = vi.spyOn(backupService, 'exportBackup').mockReturnValue({
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: structuredClone(store.settings()),
      assets: structuredClone(store.assets()),
    });

    expect(component.includeApiKeyInBackup()).toBe(false);
    component.exportData();
    expect(exportSpy).toHaveBeenLastCalledWith({ includeApiKey: false });

    component.onIncludeApiKeyInBackupChange(true);
    component.exportData();
    expect(exportSpy).toHaveBeenLastCalledWith({ includeApiKey: true });
  });

  it('should reject invalid budget, out-of-range percentages, and non-HTTPS proxy URLs (F11, S5)', () => {
    const closeSpy = vi.fn();
    component.close.subscribe(closeSpy);
    const initialBudget = store.settings().totalBudget;

    component.activeTab.set('api');
    component.onTotalBudgetChange(0);
    component.saveSettings();
    expect(component.activeTab()).toBe('strategy');
    expect(toastMock.error).toHaveBeenCalled();
    expect(store.settings().totalBudget).toBe(initialBudget);
    expect(closeSpy).not.toHaveBeenCalled();

    component.onTotalBudgetChange(600);
    component.onEquityPercentageChange(120);
    expect(component.classSplitSum()).toBe(120);
    component.saveSettings();
    expect(store.settings().equityPercentage).not.toBe(120);
    expect(closeSpy).not.toHaveBeenCalled();

    component.onEquityPercentageChange(90);
    component.setProvider('custom_proxy');
    component.onCustomProxyUrlTemplateChange('http://insecure.example.com/{ticker}');
    component.saveSettings();
    expect(component.activeTab()).toBe('api');
    expect(store.settings().apiSettings.provider).not.toBe('custom_proxy');
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('should accept comma decimals in strategy inputs via appDecimalInput (F11, A3)', async () => {
    await fixture.whenStable();
    const inputs = fixture.nativeElement.querySelectorAll('input[appDecimalInput]');
    expect(inputs.length).toBe(5);

    const budgetInput = inputs[0] as HTMLInputElement;
    budgetInput.value = '750,50';
    budgetInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.settings().totalBudget).toBe(750.5);

    const equityInput = inputs[1] as HTMLInputElement;
    equityInput.value = '66,5';
    equityInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.settings().equityPercentage).toBe(66.5);
    expect(component.settings().safeHavenPercentage).toBe(33.5);
    expect(component.classSplitSum()).toBe(100);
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

  it('should render PwaModalComponent dialog semantics, discard draft on Escape, and skip hidden file input in focus trap (A6)', async () => {
    const closeSpy = vi.fn();
    component.close.subscribe(closeSpy);

    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toBe('Configuración del Sistema');

    const labels = Array.from(
      fixture.nativeElement.querySelectorAll('label[for]'),
    ) as HTMLLabelElement[];
    expect(labels.length).toBeGreaterThanOrEqual(5);
    for (const label of labels) {
      const targetId = label.getAttribute('for')!;
      expect(fixture.nativeElement.querySelector(`#${targetId}`)).toBeTruthy();
    }

    component.activeTab.set('backup');
    fixture.detectChanges();
    await fixture.whenStable();

    const fileInput = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const footerSaveBtn = Array.from(
      fixture.nativeElement.querySelectorAll('.pwa-modal__footer button'),
    ).at(-1) as HTMLButtonElement;
    const closeBtn = dialog?.querySelector('.pwa-modal__header button') as HTMLButtonElement;

    footerSaveBtn.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }));
    expect(document.activeElement).toBe(closeBtn);
    expect(document.activeElement).not.toBe(fileInput);

    const originalApiKey = store.settings().apiSettings.apiKey;
    component.onApiKeyChange('unsaved-escape-key');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(store.settings().apiSettings.apiKey).toBe(originalApiKey);
    expect(component.settings().apiSettings.apiKey).toBe(originalApiKey);
  });
});
