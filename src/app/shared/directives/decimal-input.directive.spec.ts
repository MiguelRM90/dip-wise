import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { DecimalInputDirective } from './decimal-input.directive';

@Component({
  standalone: true,
  imports: [FormsModule, DecimalInputDirective],
  template: `
    <input
      type="text"
      appDecimalInput
      [ngModel]="value()"
      (ngModelChange)="onValueChange($event)"
    />
  `,
})
class TestHostComponent {
  readonly value = signal<number>(150);
  readonly emitted: number[] = [];

  onValueChange(next: number): void {
    this.emitted.push(next);
    this.value.set(next);
  }
}

describe('DecimalInputDirective', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let input: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
  });

  function typeValue(val: string): void {
    input.value = val;
    input.setSelectionRange(val.length, val.length);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function pasteValue(text: string): void {
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: {
        getData: () => text,
      },
    });
    input.dispatchEvent(pasteEvent);
    fixture.detectChanges();
  }

  it('should set inputmode="decimal" and autocomplete="off"', () => {
    expect(input.getAttribute('inputmode')).toBe('decimal');
    expect(input.getAttribute('autocomplete')).toBe('off');
  });

  it('should preserve dot separator while focused and emit decimal value', () => {
    input.dispatchEvent(new FocusEvent('focus'));
    typeValue('150.');
    expect(input.value).toBe('150.');
    expect(host.value()).toBe(150);

    typeValue('150.25');
    expect(input.value).toBe('150.25');
    expect(host.value()).toBe(150.25);
  });

  it('should preserve comma separator while focused and emit decimal value', () => {
    input.dispatchEvent(new FocusEvent('focus'));
    typeValue('150,');
    expect(input.value).toBe('150,');
    expect(host.value()).toBe(150);

    typeValue('150,25');
    expect(input.value).toBe('150,25');
    expect(host.value()).toBe(150.25);
  });

  it('should preserve trailing zero after decimal while focused and normalize on blur', () => {
    input.dispatchEvent(new FocusEvent('focus'));
    typeValue('150,0');
    expect(input.value).toBe('150,0');

    input.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(input.value).toBe('150');

    input.dispatchEvent(new FocusEvent('focus'));
    typeValue('150,25');
    input.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(input.value).toBe('150.25');

    input.dispatchEvent(new FocusEvent('focus'));
    typeValue('');
    expect(input.value).toBe('');
    input.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(input.value).toBe('0');
  });

  it('should strip invalid characters and duplicate decimal separators', () => {
    input.dispatchEvent(new FocusEvent('focus'));
    typeValue('12a.3.4');
    expect(input.value).toBe('12.34');
    expect(host.value()).toBe(12.34);

    typeValue('12,3.4');
    expect(input.value).toBe('12,34');
    expect(host.value()).toBe(12.34);
  });

  it('should handle mixed-separator paste values', () => {
    input.dispatchEvent(new FocusEvent('focus'));
    input.value = '';
    input.setSelectionRange(0, 0);
    pasteValue('1.234,56 €');
    expect(host.value()).toBe(1234.56);
    expect(input.value).toBe('1234.56');

    input.value = '';
    input.setSelectionRange(0, 0);
    pasteValue('1,234.56');
    expect(host.value()).toBe(1234.56);
    expect(input.value).toBe('1234.56');
  });
});
