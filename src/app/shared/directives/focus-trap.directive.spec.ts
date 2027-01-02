import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FocusTrapDirective } from './focus-trap.directive';

@Component({
  imports: [FocusTrapDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="outside-trigger" type="button" (click)="open.set(true)">Abrir</button>

    <div [appFocusTrap]="open()">
      @if (open()) {
        <div role="dialog" aria-modal="true" tabindex="-1">
          <button id="header-close" type="button" (click)="open.set(false)">Cerrar</button>
          <div class="pwa-modal__body">
            <input id="first-input" type="text" />
            <input id="hidden-input" type="text" class="hidden" />
            <button id="disabled-btn" type="button" disabled>Deshabilitado</button>
            <button id="last-btn" type="button">Guardar</button>
          </div>
        </div>
      }
    </div>
  `,
})
class TestHostComponent {
  readonly open = signal(false);
}

describe('FocusTrapDirective', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let component: TestHostComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should focus the first visible control inside .pwa-modal__body and restore focus on close', async () => {
    const trigger = fixture.nativeElement.querySelector('#outside-trigger') as HTMLButtonElement;
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    component.open.set(true);
    fixture.detectChanges();
    await Promise.resolve();

    const firstInput = fixture.nativeElement.querySelector('#first-input') as HTMLInputElement;
    expect(document.activeElement).toBe(firstInput);

    component.open.set(false);
    fixture.detectChanges();

    expect(document.activeElement).toBe(trigger);
  });

  it('should wrap Tab and Shift+Tab inside the dialog and skip hidden/disabled controls', async () => {
    component.open.set(true);
    fixture.detectChanges();
    await Promise.resolve();

    const headerClose = fixture.nativeElement.querySelector('#header-close') as HTMLButtonElement;
    const lastBtn = fixture.nativeElement.querySelector('#last-btn') as HTMLButtonElement;

    lastBtn.focus();
    const tabForward = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(headerClose);

    const tabBackward = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      cancelable: true,
    });
    document.dispatchEvent(tabBackward);
    expect(tabBackward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(lastBtn);
  });
});
