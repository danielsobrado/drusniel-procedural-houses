export interface TouchPoint {
  readonly clientX: number;
  readonly clientY: number;
}

export interface TouchGestureHost {
  /** Whether touch gestures should currently react on the stage. */
  enabled(): boolean;
  /** Fired on a mobile double-tap on the canvas. */
  doubleTap(place: TouchPoint): void;
  /** Fired on a stationary mobile long-press on the canvas. */
  longPress(place: TouchPoint): void;
}

export interface TouchGestureTiming {
  readonly tapReachPx?: number;
  readonly tapMs?: number;
  readonly doubleTapMs?: number;
  readonly doubleTapReachPx?: number;
  readonly longPressMs?: number;
  readonly longPressReachPx?: number;
}

const DEFAULTS: Required<TouchGestureTiming> = {
  tapReachPx: 12,
  tapMs: 320,
  doubleTapMs: 340,
  doubleTapReachPx: 28,
  longPressMs: 480,
  longPressReachPx: 10
};

/**
 * Recognises mobile touch double-tap and long-press on the 3D stage canvas
 * without interfering with OrbitControls drag or two-finger pinch/pan.
 */
export class TouchGestures {
  private readonly timing: Required<TouchGestureTiming>;
  private readonly active = new Set<number>();
  private down: { readonly id: number; readonly x: number; readonly y: number; readonly at: number; moved: boolean } | null = null;
  private lastTap: { readonly x: number; readonly y: number; readonly at: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private longPressed = false;

  private readonly onDown = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
    this.active.add(event.pointerId);
    if (this.active.size > 1 || !event.isPrimary || !this.host.enabled()) {
      this.cancelHold();
      this.down = null;
      this.lastTap = null;
      return;
    }
    this.longPressed = false;
    const { clientX: x, clientY: y, timeStamp: at, pointerId: id } = event;
    this.down = { id, x, y, at, moved: false };
    this.cancelHold();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.down || this.down.id !== id || this.down.moved || this.active.size !== 1 || !this.host.enabled()) return;
      this.longPressed = true;
      this.lastTap = null;
      try {
        navigator.vibrate?.(18);
      } catch {
        // Vibration is optional and may be blocked in some browsers.
      }
      this.host.longPress({ clientX: this.down.x, clientY: this.down.y });
    }, this.timing.longPressMs);
  };

  private readonly onMove = (event: PointerEvent): void => {
    if (!this.down || event.pointerId !== this.down.id) return;
    const distance = Math.hypot(event.clientX - this.down.x, event.clientY - this.down.y);
    if (distance > this.timing.longPressReachPx) this.cancelHold();
    if (distance > this.timing.tapReachPx) this.down.moved = true;
  };

  private readonly onUp = (event: PointerEvent): void => {
    this.active.delete(event.pointerId);
    this.cancelHold();
    const start = this.down;
    if (!start || start.id !== event.pointerId) return;
    this.down = null;
    if (this.longPressed) {
      this.longPressed = false;
      return;
    }
    if (!this.host.enabled() || start.moved) {
      this.lastTap = null;
      return;
    }
    const elapsed = event.timeStamp - start.at;
    const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (elapsed > this.timing.tapMs || distance > this.timing.tapReachPx) {
      this.lastTap = null;
      return;
    }
    const previous = this.lastTap;
    if (
      previous &&
      event.timeStamp - previous.at <= this.timing.doubleTapMs &&
      Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= this.timing.doubleTapReachPx
    ) {
      this.lastTap = null;
      this.host.doubleTap({ clientX: event.clientX, clientY: event.clientY });
    } else {
      this.lastTap = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    }
  };

  private readonly onCancel = (event: PointerEvent): void => {
    this.active.delete(event.pointerId);
    this.cancelHold();
    if (this.down?.id === event.pointerId) this.down = null;
    this.longPressed = false;
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    if (this.down !== null || this.longPressed) event.preventDefault();
  };

  public constructor(
    private readonly target: EventTarget,
    private readonly host: TouchGestureHost,
    timing: TouchGestureTiming = {}
  ) {
    this.timing = { ...DEFAULTS, ...timing };
    target.addEventListener('pointerdown', this.onDown as EventListener);
    target.addEventListener('pointermove', this.onMove as EventListener);
    target.addEventListener('pointerup', this.onUp as EventListener);
    target.addEventListener('pointercancel', this.onCancel as EventListener);
    target.addEventListener('contextmenu', this.onContextMenu as EventListener);
  }

  public dispose(): void {
    this.cancelHold();
    this.target.removeEventListener('pointerdown', this.onDown as EventListener);
    this.target.removeEventListener('pointermove', this.onMove as EventListener);
    this.target.removeEventListener('pointerup', this.onUp as EventListener);
    this.target.removeEventListener('pointercancel', this.onCancel as EventListener);
    this.target.removeEventListener('contextmenu', this.onContextMenu as EventListener);
  }

  private cancelHold(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
