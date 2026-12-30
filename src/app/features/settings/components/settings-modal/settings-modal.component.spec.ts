import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PwaToastService } from 'pwa-ui-core/services';
import { StorageService } from '../../../../core';
import { SettingsModalComponent } from './settings-modal.component';

describe('SettingsModalComponent', () => {
  let fixture: ComponentFixture<SettingsModalComponent>;
  let component: SettingsModalComponent;
  let storage: StorageService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SettingsModalComponent],
      providers: [
        StorageService,
        {
          provide: PwaToastService,
          useValue: {
            success: vi.fn(),
            error: vi.fn(),
            warning: vi.fn(),
            info: vi.fn(),
          },
        },
      ],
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

  it('should reset draft settings from storage when reopened', () => {
    component.settings.apiSettings.apiKey = 'dirty-value';

    fixture.componentRef.setInput('isOpen', false);
    fixture.detectChanges();

    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();

    expect(component.settings.apiSettings.apiKey).toBe(storage.settings().apiSettings.apiKey);
  });
});
