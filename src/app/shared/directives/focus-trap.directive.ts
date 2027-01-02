import { DOCUMENT } from '@angular/common';
import {
  Directive,
  ElementRef,
  HostListener,
  OnDestroy,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

@Directive({
  selector: '[appFocusTrap]',
})
export class FocusTrapDirective implements OnDestroy {
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly doc = inject(DOCUMENT);

  readonly appFocusTrap = input.required<boolean>();

  private previouslyFocused: HTMLElement | null = null;
  private isTrapping = false;
  private pendingActivation = false;

  constructor() {
    effect(() => {
      const shouldTrap = this.appFocusTrap();
      untracked(() => {
        if (shouldTrap) {
          this.activate();
        } else {
          this.deactivate();
        }
      });
    });
  }

  ngOnDestroy(): void {
    this.deactivate();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.isTrapping || event.key !== 'Tab') {
      return;
    }

    const dialog = this.getDialogElement();
    if (!dialog) {
      return;
    }

    const focusables = this.getFocusableElements(dialog);
    if (focusables.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = this.doc.activeElement;
    const isInside = active instanceof Node && dialog.contains(active);

    if (event.shiftKey) {
      if (!isInside || active === first || active === dialog) {
        event.preventDefault();
        last.focus();
      }
    } else if (!isInside || active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private activate(): void {
    if (this.isTrapping) {
      return;
    }

    this.previouslyFocused =
      this.doc.activeElement instanceof HTMLElement ? this.doc.activeElement : null;
    this.isTrapping = true;
    this.pendingActivation = true;

    if (!this.focusInitialElement()) {
      queueMicrotask(() => {
        if (this.pendingActivation && this.isTrapping) {
          this.focusInitialElement();
        }
      });
    }
  }

  private deactivate(): void {
    this.pendingActivation = false;
    if (!this.isTrapping) {
      return;
    }

    this.isTrapping = false;
    const target = this.previouslyFocused;
    this.previouslyFocused = null;

    if (target && target.isConnected) {
      target.focus();
    }
  }

  private focusInitialElement(): boolean {
    const dialog = this.getDialogElement();
    if (!dialog) {
      return false;
    }

    this.pendingActivation = false;
    const body = dialog.querySelector<HTMLElement>('.pwa-modal__body');
    const bodyFocusables = body ? this.getFocusableElements(body) : [];
    const target =
      bodyFocusables[0] ??
      this.getFocusableElements(dialog)[0] ??
      dialog.querySelector<HTMLElement>('.pwa-modal') ??
      dialog;

    target.focus();
    return true;
  }

  private getDialogElement(): HTMLElement | null {
    const host = this.hostRef.nativeElement;
    if (host.getAttribute('role') === 'dialog') {
      return host;
    }
    return host.querySelector<HTMLElement>('[role="dialog"]');
  }

  private getFocusableElements(container: HTMLElement): HTMLElement[] {
    const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    const win = this.doc.defaultView;

    return candidates.filter((el) => {
      if (el.closest('[hidden], [aria-hidden="true"], .hidden')) {
        return false;
      }
      if (!win) {
        return true;
      }
      const style = win.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
  }
}
