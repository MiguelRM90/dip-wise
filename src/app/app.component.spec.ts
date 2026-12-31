import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { appConfig } from './app.config';

describe('AppComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [...appConfig.providers],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render brand title and format currency with Spanish locale (F13)', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('DipWise');
    expect(compiled.textContent).toContain('600,00');
    expect(compiled.textContent).toContain('€');
  });

  it('should manage modal states', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    expect(app.isAssetModalOpen()).toBe(false);
    app.openAddAssetModal();
    expect(app.isAssetModalOpen()).toBe(true);
    app.closeAssetModal();
    expect(app.isAssetModalOpen()).toBe(false);
  });
});
