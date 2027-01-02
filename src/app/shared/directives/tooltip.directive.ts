import { DOCUMENT } from '@angular/common';
import {
  Directive,
  ElementRef,
  OnDestroy,
  OnInit,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';

const HIDE_DELAY_MS = 120;
const VIEWPORT_MARGIN_PX = 8;
const TOOLTIP_OFFSET_PX = 8;

@Directive({
  selector: '[appTooltip]',
})
export class TooltipDirective implements OnInit, OnDestroy {
  private static nextId = 0;

  private readonly hostRef = inject<ElementRef<Element>>(ElementRef);
  private readonly doc = inject(DOCUMENT);
  private readonly tooltipId = `dipwise-tooltip-${++TooltipDirective.nextId}`;

  readonly appTooltip = input.required<string>();

  private tooltipEl: HTMLDivElement | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private isOpen = false;
  private isHostFocused = false;
  private isPointerOverTooltip = false;

  private readonly onHostMouseEnter = (): void => {
    this.clearHideTimer();
    this.show();
  };

  private readonly onHostMouseLeave = (): void => {
    if (!this.isHostFocused) {
      this.scheduleHide();
    }
  };

  private readonly onHostFocus = (): void => {
    this.isHostFocused = true;
    this.clearHideTimer();
    this.show();
  };

  private readonly onHostBlur = (): void => {
    this.isHostFocused = false;
    if (!this.isPointerOverTooltip) {
      this.hide();
    }
  };

  private readonly onHostClick = (): void => {
    this.clearHideTimer();
    this.show();
  };

  private readonly onTooltipMouseEnter = (): void => {
    this.isPointerOverTooltip = true;
    this.clearHideTimer();
  };

  private readonly onTooltipMouseLeave = (): void => {
    this.isPointerOverTooltip = false;
    if (!this.isHostFocused) {
      this.scheduleHide();
    }
  };

  private readonly onDocumentKeydown = (event: KeyboardEvent): void => {
    if (this.isOpen && event.key === 'Escape') {
      event.stopPropagation();
      this.hide();
    }
  };

  private readonly onViewportChange = (): void => {
    if (this.isOpen) {
      this.positionTooltip();
    }
  };

  constructor() {
    effect(() => {
      const text = this.appTooltip().trim();
      untracked(() => this.syncTooltipContent(text));
    });
  }

  ngOnInit(): void {
    const tooltip = this.doc.createElement('div');
    tooltip.id = this.tooltipId;
    tooltip.setAttribute('role', 'tooltip');
    tooltip.className = 'app-tooltip';
    tooltip.hidden = true;

    tooltip.addEventListener('mouseenter', this.onTooltipMouseEnter);
    tooltip.addEventListener('mouseleave', this.onTooltipMouseLeave);

    this.tooltipEl = tooltip;
    this.doc.body.appendChild(tooltip);
    this.syncTooltipContent(this.appTooltip().trim());

    const host = this.hostRef.nativeElement;
    host.addEventListener('mouseenter', this.onHostMouseEnter);
    host.addEventListener('mouseleave', this.onHostMouseLeave);
    host.addEventListener('focus', this.onHostFocus);
    host.addEventListener('blur', this.onHostBlur);
    host.addEventListener('click', this.onHostClick);

    this.doc.addEventListener('keydown', this.onDocumentKeydown);
    const win = this.doc.defaultView;
    if (win) {
      win.addEventListener('scroll', this.onViewportChange, true);
      win.addEventListener('resize', this.onViewportChange);
    }
  }

  ngOnDestroy(): void {
    this.clearHideTimer();
    const host = this.hostRef.nativeElement;
    host.removeEventListener('mouseenter', this.onHostMouseEnter);
    host.removeEventListener('mouseleave', this.onHostMouseLeave);
    host.removeEventListener('focus', this.onHostFocus);
    host.removeEventListener('blur', this.onHostBlur);
    host.removeEventListener('click', this.onHostClick);

    if (host.getAttribute('aria-describedby') === this.tooltipId) {
      host.removeAttribute('aria-describedby');
    }

    this.doc.removeEventListener('keydown', this.onDocumentKeydown);
    const win = this.doc.defaultView;
    if (win) {
      win.removeEventListener('scroll', this.onViewportChange, true);
      win.removeEventListener('resize', this.onViewportChange);
    }

    if (this.tooltipEl) {
      this.tooltipEl.removeEventListener('mouseenter', this.onTooltipMouseEnter);
      this.tooltipEl.removeEventListener('mouseleave', this.onTooltipMouseLeave);
      this.tooltipEl.remove();
      this.tooltipEl = null;
    }
  }

  private syncTooltipContent(text: string): void {
    const host = this.hostRef.nativeElement;
    if (this.tooltipEl) {
      this.tooltipEl.textContent = text;
    }

    if (text) {
      host.setAttribute('aria-describedby', this.tooltipId);
      if (this.isOpen) {
        this.positionTooltip();
      }
    } else {
      if (host.getAttribute('aria-describedby') === this.tooltipId) {
        host.removeAttribute('aria-describedby');
      }
      this.hide();
    }
  }

  private show(): void {
    const text = this.appTooltip().trim();
    if (!this.tooltipEl || !text) {
      return;
    }

    this.tooltipEl.textContent = text;
    this.tooltipEl.hidden = false;
    this.isOpen = true;
    this.positionTooltip();
  }

  private hide(): void {
    this.clearHideTimer();
    this.isOpen = false;
    this.isPointerOverTooltip = false;
    if (this.tooltipEl) {
      this.tooltipEl.hidden = true;
    }
  }

  private scheduleHide(): void {
    this.clearHideTimer();
    this.hideTimer = setTimeout(() => {
      if (!this.isPointerOverTooltip && !this.isHostFocused) {
        this.hide();
      }
    }, HIDE_DELAY_MS);
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private positionTooltip(): void {
    const tooltip = this.tooltipEl;
    if (!tooltip) {
      return;
    }

    const win = this.doc.defaultView;
    const viewportWidth = win?.innerWidth ?? 1024;
    const viewportHeight = win?.innerHeight ?? 768;

    const triggerRect = this.hostRef.nativeElement.getBoundingClientRect();
    const tipRect = tooltip.getBoundingClientRect();

    let top = triggerRect.top - tipRect.height - TOOLTIP_OFFSET_PX;
    if (top < VIEWPORT_MARGIN_PX) {
      top = Math.min(
        triggerRect.bottom + TOOLTIP_OFFSET_PX,
        viewportHeight - tipRect.height - VIEWPORT_MARGIN_PX,
      );
    }

    const centeredLeft = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
    const maxLeft = Math.max(VIEWPORT_MARGIN_PX, viewportWidth - tipRect.width - VIEWPORT_MARGIN_PX);
    const left = Math.min(Math.max(centeredLeft, VIEWPORT_MARGIN_PX), maxLeft);

    tooltip.style.top = `${Math.max(VIEWPORT_MARGIN_PX, top)}px`;
    tooltip.style.left = `${left}px`;
  }
}
