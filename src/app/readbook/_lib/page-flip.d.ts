// Minimal types for the parts of StPageFlip (page-flip) that ReadBook uses.
declare module "page-flip/dist/js/page-flip.module.js" {
  export interface FlipSetting {
    startPage?: number;
    size?: "fixed" | "stretch";
    width: number;
    height: number;
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
    drawShadow?: boolean;
    flippingTime?: number;
    usePortrait?: boolean;
    startZIndex?: number;
    autoSize?: boolean;
    maxShadowOpacity?: number;
    showCover?: boolean;
    mobileScrollSupport?: boolean;
    clickEventForward?: boolean;
    useMouseEvents?: boolean;
    swipeDistance?: number;
    showPageCorners?: boolean;
    disableFlipByClick?: boolean;
  }

  export interface PageRect {
    left: number;
    top: number;
    width: number;
    height: number;
    pageWidth: number;
  }

  export type FlipState = "user_fold" | "fold_corner" | "flipping" | "read";
  export type Orientation = "portrait" | "landscape";

  export interface FlipEvent<T> {
    data: T;
    object: PageFlip;
  }

  export class PageFlip {
    constructor(el: HTMLElement, setting: FlipSetting);
    loadFromHTML(items: HTMLElement[]): void;
    destroy(): void;
    update(): void;
    flipNext(corner?: "top" | "bottom"): void;
    flipPrev(corner?: "top" | "bottom"): void;
    flip(page: number, corner?: "top" | "bottom"): void;
    turnToPage(page: number): void;
    getCurrentPageIndex(): number;
    getPageCount(): number;
    getOrientation(): Orientation;
    getState(): FlipState;
    getBoundsRect(): PageRect;
    getSettings(): FlipSetting;
    getPage(index: number): unknown;
    getFlipController(): { getCalculation(): { getDirection(): number } | null };
    on(event: "flip", cb: (e: FlipEvent<number>) => void): this;
    on(event: "changeState", cb: (e: FlipEvent<FlipState>) => void): this;
    on(event: "changeOrientation", cb: (e: FlipEvent<Orientation>) => void): this;
    on(event: "init" | "update", cb: (e: FlipEvent<{ page: number; mode: Orientation }>) => void): this;
  }
}
