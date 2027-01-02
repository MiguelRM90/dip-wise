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

  it('should not lock viewport zoom in index.html (U1)', async () => {
    const fsModuleName = 'node:fs';
    const fsModule = (await import(/* @vite-ignore */ fsModuleName)) as {
      readFileSync: (path: string, encoding: string) => string;
    };
    const indexHtml = fsModule.readFileSync('src/index.html', 'utf8');
    const viewportMatch = indexHtml.match(/<meta\s+name="viewport"\s+content="([^"]+)"\s*\/?>/i);
    expect(viewportMatch).toBeTruthy();
    const content = viewportMatch![1];
    expect(content).toContain('width=device-width, initial-scale=1');
    expect(content).not.toContain('maximum-scale');
    expect(content).not.toContain('user-scalable=no');
  });

  it('should render explainer toggle as an accessible button with aria-expanded and aria-controls (U2)', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    const toggleBtn = fixture.nativeElement.querySelector(
      'button.explainer-toggle',
    ) as HTMLButtonElement | null;
    expect(toggleBtn).toBeTruthy();
    expect(toggleBtn?.getAttribute('type')).toBe('button');
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('false');
    expect(toggleBtn?.getAttribute('aria-controls')).toBe('strategy-explainer-panel');
    expect(fixture.nativeElement.querySelector('#strategy-explainer-panel')).toBeNull();

    toggleBtn?.click();
    fixture.detectChanges();

    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('#strategy-explainer-panel')).toBeTruthy();
  });

  it('should show app version in footer without development deployment text (U4)', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    const footer = fixture.nativeElement.querySelector('footer') as HTMLElement | null;
    expect(footer).toBeTruthy();
    expect(footer?.textContent).toContain(`v${fixture.componentInstance.appVersion}`);
    expect(footer?.textContent).not.toContain('Listo para despliegue en GitHub Pages');
  });
});
