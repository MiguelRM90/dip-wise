import { Directive, ElementRef, forwardRef, inject } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

@Directive({
  selector: 'input[appDecimalInput]',
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DecimalInputDirective),
      multi: true,
    },
  ],
  host: {
    inputmode: 'decimal',
    autocomplete: 'off',
    '(input)': 'onInput()',
    '(focus)': 'onFocus()',
    '(blur)': 'onBlur()',
    '(paste)': 'onPaste($event)',
  },
})
export class DecimalInputDirective implements ControlValueAccessor {
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef);

  private isFocused = false;
  private lastEmittedValue: number | null = null;
  private onChange: (value: number) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: unknown): void {
    if (value === null || value === undefined || value === '') {
      if (this.isFocused && this.lastEmittedValue === 0) {
        return;
      }
      this.lastEmittedValue = null;
      this.el.nativeElement.value = '';
      return;
    }

    const parsed =
      typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
    const numeric = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;

    // Preserve transient user input (e.g. "150.", "150,", "150,0") while focused.
    if (this.isFocused && numeric === this.lastEmittedValue) {
      return;
    }

    this.lastEmittedValue = numeric;
    this.el.nativeElement.value = String(numeric);
  }

  registerOnChange(fn: (value: number) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.el.nativeElement.disabled = isDisabled;
  }

  onFocus(): void {
    this.isFocused = true;
  }

  onBlur(): void {
    this.isFocused = false;
    this.onTouched();

    const normalized = this.lastEmittedValue ?? 0;
    this.lastEmittedValue = normalized;
    this.el.nativeElement.value = String(normalized);
  }

  onInput(): void {
    const input = this.el.nativeElement;
    const raw = input.value;
    const cursor = input.selectionStart ?? raw.length;
    const { sanitized, nextCursor } = this.sanitizeWithCursor(raw, cursor);

    if (sanitized !== raw) {
      input.value = sanitized;
      input.setSelectionRange(nextCursor, nextCursor);
    }

    const numeric = this.parseNumericValue(sanitized);
    if (numeric !== this.lastEmittedValue) {
      this.lastEmittedValue = numeric;
      this.onChange(numeric);
    }
  }

  onPaste(event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text') ?? '';
    if (!pasted.includes('.') || !pasted.includes(',')) {
      return;
    }

    event.preventDefault();

    const normalizedPaste = this.normalizeMixedSeparators(pasted);
    const input = this.el.nativeElement;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const nextValue = input.value.slice(0, start) + normalizedPaste + input.value.slice(end);
    const nextCursor = start + normalizedPaste.length;

    input.value = nextValue;
    input.setSelectionRange(nextCursor, nextCursor);
    this.onInput();
  }

  private sanitizeWithCursor(
    raw: string,
    cursor: number,
  ): { sanitized: string; nextCursor: number } {
    let sanitized = '';
    let nextCursor = 0;
    let hasSeparator = false;

    for (let i = 0; i < raw.length; i++) {
      const char = raw[i];
      const isDigit = char >= '0' && char <= '9';
      const isSeparator = char === '.' || char === ',';

      if (isDigit || (isSeparator && !hasSeparator)) {
        if (isSeparator) {
          hasSeparator = true;
        }
        sanitized += char;
        if (i < cursor) {
          nextCursor++;
        }
      }
    }

    return { sanitized, nextCursor };
  }

  private parseNumericValue(value: string): number {
    const normalized = value.replace(',', '.');
    if (normalized === '' || normalized === '.') {
      return 0;
    }

    const parsed = Number(normalized);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }

  private normalizeMixedSeparators(value: string): string {
    const cleaned = value.replace(/[^0-9.,]/g, '');
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    const decimalIndex = Math.max(lastDot, lastComma);

    if (decimalIndex === -1) {
      return cleaned;
    }

    const integerPart = cleaned.slice(0, decimalIndex).replace(/[.,]/g, '');
    const fractionalPart = cleaned.slice(decimalIndex + 1).replace(/[.,]/g, '');
    return `${integerPart}.${fractionalPart}`;
  }
}
