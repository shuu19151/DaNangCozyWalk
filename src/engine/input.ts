export interface MovementAxes {
  x: number;
  y: number;
}

export class InputManager {
  private heldKeys = new Set<string>();
  private justPressedKeys = new Set<string>();
  private joystickX = 0;
  private joystickY = 0;
  private wheelDelta = 0;
  private suspended = false;

  private readonly handleKeyDown = (e: KeyboardEvent) => {
    if (this.suspended) return;
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'F3' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    if (!e.repeat && !this.heldKeys.has(code)) {
      this.justPressedKeys.add(code);
    }
    this.heldKeys.add(code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private readonly handleBlur = () => {
    this.clearAll();
  };

  private readonly handleVisibility = () => {
    if (document.hidden) {
      this.clearAll();
    }
  };

  private readonly handleWheel = (e: WheelEvent) => {
    if (!this.suspended) this.wheelDelta += e.deltaY;
  };

  constructor(private readonly wheelTarget: HTMLElement | Window = window) {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.wheelTarget.addEventListener('wheel', this.handleWheel as EventListener, {
      passive: true,
    });
  }

  public setSuspended(suspended: boolean) {
    this.suspended = suspended;
    this.clearAll();
  }

  public clearAll() {
    this.heldKeys.clear();
    this.justPressedKeys.clear();
    this.joystickX = 0;
    this.joystickY = 0;
    this.wheelDelta = 0;
  }

  public setVirtualJoystick(x: number, y: number) {
    this.joystickX = x;
    this.joystickY = y;
  }

  public consumeJustPressed(code: string): boolean {
    if (this.justPressedKeys.has(code)) {
      this.justPressedKeys.delete(code);
      return true;
    }
    return false;
  }

  public consumeAnyJustPressed(codes: string[]): boolean {
    for (const c of codes) {
      if (this.justPressedKeys.has(c)) {
        this.justPressedKeys.delete(c);
        return true;
      }
    }
    return false;
  }

  public consumeWheelDelta(): number {
    const d = this.wheelDelta;
    this.wheelDelta = 0;
    return d;
  }

  public endFrame() {
    this.justPressedKeys.clear();
  }

  public isRunHeld(): boolean {
    return this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');
  }

  public getMovementAxes(): MovementAxes {
    let x = this.joystickX;
    let y = this.joystickY;

    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) x -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) x += 1;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) y += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) y -= 1;

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  public dispose() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.wheelTarget.removeEventListener('wheel', this.handleWheel as EventListener);
  }
}
