import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TooltipDirective } from './tooltip.directive';

@Component({
  imports: [TooltipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="tooltip-trigger" type="button" [appTooltip]="text()">IWDA.AS</button>
  `,
})
class TestHostComponent {
  readonly text = signal('iShares Core MSCI World UCITS ETF — IWDA.AS (IE00B4L5Y983)');
}

describe('TooltipDirective', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let trigger: HTMLButtonElement;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();
    trigger = fixture.nativeElement.querySelector('#tooltip-trigger') as HTMLButtonElement;
  });

  afterEach(() => {
    vi.useRealTimers();
    fixture.destroy();
  });

  it('should wire aria-describedby upfront to a hidden role="tooltip" element', () => {
    const tooltipId = trigger.getAttribute('aria-describedby');
    expect(tooltipId).toBeTruthy();

    const tooltip = document.getElementById(tooltipId!);
    expect(tooltip).toBeTruthy();
    expect(tooltip?.getAttribute('role')).toBe('tooltip');
    expect(tooltip?.hidden).toBe(true);
    expect(tooltip?.textContent).toBe('iShares Core MSCI World UCITS ETF — IWDA.AS (IE00B4L5Y983)');
  });

  it('should show on mouseenter, stay open while hovering tooltip, and dismiss on Escape', () => {
    const tooltipId = trigger.getAttribute('aria-describedby')!;
    const tooltip = document.getElementById(tooltipId)!;

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    expect(tooltip.hidden).toBe(false);

    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    tooltip.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(250);
    expect(tooltip.hidden).toBe(false);

    const escapeEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(escapeEvent);
    expect(tooltip.hidden).toBe(true);
  });

  it('should show on focus, hide on blur, and clean up tooltip DOM on destroy', () => {
    const tooltipId = trigger.getAttribute('aria-describedby')!;
    const tooltip = document.getElementById(tooltipId)!;

    trigger.dispatchEvent(new FocusEvent('focus'));
    expect(tooltip.hidden).toBe(false);

    trigger.dispatchEvent(new FocusEvent('blur'));
    expect(tooltip.hidden).toBe(true);

    fixture.destroy();
    expect(document.getElementById(tooltipId)).toBeNull();
  });
});
