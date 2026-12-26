import { applyAnalogPedals } from "./drivePedals";

export interface InputState {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  look: number;
  cameraToggle: boolean;
  restart: boolean;
  gearToggle: boolean;
  wantReverse: boolean;
  wantForward: boolean;
  muteToggle: boolean;
  gamepadConnected: boolean;
}

export interface SampleContext {
  /** Current longitudinal speed (m/s). Positive = forward. Used for LT/RT dual-pedal mapping. */
  speed?: number;
}

/** Vertical swipe travel (px) required for 100% touch throttle — generous for fine creep. */
export const TOUCH_THROTTLE_TRAVEL_PX = 150;
/** Deadzone on the normalized swipe before throttle engages. */
export const TOUCH_THROTTLE_DEADZONE = 0.08;
/** Progressive power curve after deadzone (higher = softer low end). */
export const TOUCH_THROTTLE_POWER = 2.0;

/**
 * Map a 0..1 (or -1..1 magnitude) swipe amount through deadzone + power curve.
 * Small thumb movements stay in the creep band; full travel still reaches 1.0.
 */
export function mapTouchThrottle(normalizedAbs: number): number {
  const v = Math.max(0, Math.min(1, normalizedAbs));
  if (v <= TOUCH_THROTTLE_DEADZONE) return 0;
  const t = (v - TOUCH_THROTTLE_DEADZONE) / (1 - TOUCH_THROTTLE_DEADZONE);
  return Math.pow(t, TOUCH_THROTTLE_POWER);
}

function deadzoneAxis(raw: number, dz = 0.08): number {
  if (Math.abs(raw) <= dz) return 0;
  const n = (Math.abs(raw) - dz) / (1 - dz);
  // Subtle progressive curve for fine reversing corrections while keeping full lock linear
  return Math.sign(raw) * (0.55 * n + 0.45 * n * n);
}

function triggerValue(btn: GamepadButton | undefined, dz = 0.04): number {
  if (!btn) return 0;
  const v = typeof btn.value === "number" ? btn.value : btn.pressed ? 1 : 0;
  if (v <= dz) return 0;
  return Math.min(1, (v - dz) / (1 - dz));
}

/** Read a trigger from a button, with optional axis fallback (-1..1 or 0..1). */
function readTrigger(
  pad: Gamepad,
  buttonIndex: number,
  axisIndex: number,
  dz = 0.04,
): number {
  const fromBtn = triggerValue(pad.buttons[buttonIndex], dz);
  if (fromBtn > 0) return fromBtn;
  const raw = pad.axes[axisIndex];
  if (typeof raw !== "number" || Number.isNaN(raw)) return 0;
  // Already 0..1 (some browsers) or -1..1 (released → pressed)
  const normalized = raw >= 0 && raw <= 1.001 ? raw : (raw + 1) / 2;
  if (normalized <= dz) return 0;
  return Math.min(1, (normalized - dz) / (1 - dz));
}

export class Input {
  readonly state: InputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    look: 0,
    cameraToggle: false,
    restart: false,
    gearToggle: false,
    wantReverse: false,
    wantForward: false,
    muteToggle: false,
    gamepadConnected: false,
  };

  private keys = new Set<string>();
  private prevPadButtons = new Map<number, boolean[]>();
  private touchSteer = 0;
  private touchThrottle = 0;
  private touchReverse = false;
  private touchForward = false;
  private lookDrag = 0;
  /** Pointers held on the 3D view (not on the touch controls). */
  private readonly viewPointers = new Map<number, { x: number; y: number }>();
  private gesture = { dx: 0, dy: 0, zoom: 1, reset: false };
  /** True on touch-first devices, where the on-screen controls are shown. */
  readonly isTouch = window.matchMedia("(pointer: coarse)").matches;
  /** True while Q/E or the right stick is held (as opposed to a pointer drag). */
  lookHeld = false;
  cameraPressed = false;
  restartPressed = false;
  gearPressed = false;
  mutePressed = false;

  private steerWheelIndicator: HTMLElement | null = null;
  private driveIndicator: HTMLElement | null = null;
  private drivePadHeight = 160;
  private steerPad: HTMLElement | null = null;
  private drivePad: HTMLElement | null = null;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    // Keyup is never delivered after switching window, which left the throttle stuck.
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.viewPointers.clear();
    });
    canvas.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("dblclick", () => {
      this.gesture.reset = true;
    });
  }

  bindTouch(root: HTMLElement): void {
    root.addEventListener("contextmenu", (e) => e.preventDefault());

    const steerPad = root.querySelector<HTMLElement>("[data-steer]");
    const drivePad = root.querySelector<HTMLElement>("[data-drive]");

    this.steerPad = steerPad;
    this.drivePad = drivePad;
    if (steerPad) {
      this.steerWheelIndicator = steerPad.querySelector(".wheel-indicator");
      this.bindSteerSwipe(steerPad);
    }
    if (drivePad) {
      this.driveIndicator = drivePad.querySelector(".drive-indicator");
      this.drivePadHeight = drivePad.clientHeight || 160;
      this.bindDriveSwipe(drivePad);
    }
  }

  sample(ctx: SampleContext = {}): InputState {
    const left = this.keys.has("KeyA") || this.keys.has("ArrowLeft");
    const right = this.keys.has("KeyD") || this.keys.has("ArrowRight");
    const keySteer = (right ? 1 : 0) - (left ? 1 : 0);
    const up = this.keys.has("KeyW") || this.keys.has("ArrowUp");
    const down = this.keys.has("KeyS") || this.keys.has("ArrowDown");
    const lookLeft = this.keys.has("KeyQ");
    const lookRight = this.keys.has("KeyE");

    let steer = Math.abs(this.touchSteer) > 0.04 ? this.touchSteer : keySteer;
    // Keyboard W/S = full throttle (gearing is slower in physics). Touch uses analog curve.
    let throttle = up || down ? 1 : this.touchThrottle;
    let brake = 0;
    let handbrake = this.keys.has("Space");
    const lookKeys = (lookRight ? 1 : 0) - (lookLeft ? 1 : 0);
    let look = lookKeys + this.lookDrag;
    this.lookHeld = lookKeys !== 0;
    let cameraToggle = this.consume("cameraPressed");
    let restart = this.consume("restartPressed");
    let gearToggle = this.consume("gearPressed");
    let wantReverse = down || this.touchReverse;
    let wantForward = (up && !down) || this.touchForward;
    const muteToggle = this.consume("mutePressed");
    const speed = ctx.speed ?? 0;

    // Merge HTML5 Gamepad (standard Xbox / PlayStation layout + trigger axis fallback)
    let connected = false;
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      connected = true;

      const prev = this.prevPadButtons.get(pad.index) ?? [];
      const pressed = pad.buttons.map((b) => Boolean(b?.pressed));
      const justPressed = (idx: number) => Boolean(pressed[idx]) && !prev[idx];
      this.prevPadButtons.set(pad.index, pressed);

      // Left stick X → analog steering (+1 = right, -1 = left)
      const padSteer = deadzoneAxis(pad.axes[0] ?? 0, 0.08);
      if (Math.abs(padSteer) > Math.abs(steer)) steer = padSteer;

      // Right stick X → smooth analog cab look left/right
      const padLook = deadzoneAxis(pad.axes[2] ?? 0, 0.12);
      if (Math.abs(padLook) > Math.abs(look)) look = padLook;
      if (padLook !== 0) this.lookHeld = true;

      // RT (button 7 / axis 5) and LT (button 6 / axis 4): dual-pedal drive
      const rt = readTrigger(pad, 7, 5);
      const lt = readTrigger(pad, 6, 4);
      const pedals = applyAnalogPedals(rt, lt, speed, {
        throttle,
        brake,
        wantForward,
        wantReverse,
      });
      throttle = pedals.throttle;
      brake = pedals.brake;
      wantForward = pedals.wantForward;
      wantReverse = pedals.wantReverse;

      // A (0) or RB (5) → handbrake (matches driftmaster)
      if (pressed[0] || pressed[5]) handbrake = true;

      // B (1) or LB (4) → shift D/R; D-pad Up (12) = D, D-pad Down (13) = R
      if (justPressed(1) || justPressed(4)) gearToggle = true;
      if (justPressed(12)) wantForward = true;
      if (justPressed(13)) wantReverse = true;

      // Y (3) → camera toggle; Select/Back (8) → restart (matches driftmaster)
      if (justPressed(3)) cameraToggle = true;
      if (justPressed(8)) restart = true;
    }

    this.state.steer = steer;
    this.state.throttle = throttle;
    this.state.brake = brake;
    this.state.handbrake = handbrake;
    this.state.look = Math.max(-1, Math.min(1, look));
    this.state.cameraToggle = cameraToggle;
    this.state.restart = restart;
    this.state.gearToggle = gearToggle;
    this.state.wantReverse = wantReverse;
    this.state.wantForward = wantForward;
    this.state.muteToggle = muteToggle;
    this.state.gamepadConnected = connected;

    // Stay where the drag left the view; swing back only once the pointer is released.
    if (this.viewPointers.size === 0) this.lookDrag *= 0.86;
    return this.state;
  }

  private consume(flag: "cameraPressed" | "restartPressed" | "gearPressed" | "mutePressed"): boolean {
    const value = this[flag];
    this[flag] = false;
    return value;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
      event.preventDefault();
    }
    if (event.code === "KeyC" && !event.repeat) this.cameraPressed = true;
    if (event.code === "KeyR" && !event.repeat) this.restartPressed = true;
    if (event.code === "KeyG" && !event.repeat) this.gearPressed = true;
    if (event.code === "KeyM" && !event.repeat) this.mutePressed = true;
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  /** Camera gestures since the last call: drag in pixels, zoom as a distance factor. */
  takeCameraGesture(): { dx: number; dy: number; zoom: number; reset: boolean } {
    const gesture = this.gesture;
    this.gesture = { dx: 0, dy: 0, zoom: 1, reset: false };
    return gesture;
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    this.viewPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  private onPointerMove = (event: PointerEvent): void => {
    const point = this.viewPointers.get(event.pointerId);
    if (!point) return;
    const spread = this.pointerSpread();
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    point.x = event.clientX;
    point.y = event.clientY;
    if (this.viewPointers.size === 1) {
      this.lookDrag = Math.max(-1, Math.min(1, this.lookDrag - dx * 0.005));
      this.gesture.dx += dx;
      this.gesture.dy += dy;
    } else if (this.viewPointers.size === 2) {
      const next = this.pointerSpread();
      if (spread > 10 && next > 10) this.gesture.zoom *= spread / next;
    }
  };

  private onPointerUp = (event: PointerEvent): void => {
    this.viewPointers.delete(event.pointerId);
  };

  private onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    // Lines / pages (Firefox) to pixels; capped so one notch is a modest step on any mouse.
    const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1);
    this.gesture.zoom *= Math.exp(Math.max(-120, Math.min(120, pixels)) * 0.0012);
  };

  private pointerSpread(): number {
    const [a, b] = [...this.viewPointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private bindSteerSwipe(el: HTMLElement): void {
    const pointers = new Map<number, { startX: number; currentX: number }>();

    const updateSteer = () => {
      let maxDelta = 0;
      for (const p of pointers.values()) {
        const delta = p.currentX - p.startX;
        if (Math.abs(delta) > Math.abs(maxDelta)) maxDelta = delta;
      }
      const sensitivity = 80;
      this.touchSteer = Math.max(-1, Math.min(1, maxDelta / sensitivity));
      this.updateSteerVisual();
    };

    el.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { startX: event.clientX, currentX: event.clientX });
      this.steerPad?.classList.add("active");
      updateSteer();
    });

    el.addEventListener("pointermove", (event) => {
      const p = pointers.get(event.pointerId);
      if (p) {
        p.currentX = event.clientX;
        updateSteer();
      }
    });

    const release = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size === 0) {
        this.touchSteer = 0;
        this.steerPad?.classList.remove("active");
        this.updateSteerVisual();
      } else {
        updateSteer();
      }
    };

    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
  }

  private bindDriveSwipe(el: HTMLElement): void {
    const pointers = new Map<number, { startY: number; currentY: number; startX: number }>();

    const updateDrive = () => {
      let maxDelta = 0;
      for (const p of pointers.values()) {
        const delta = p.startY - p.currentY;
        if (Math.abs(delta) > Math.abs(maxDelta)) maxDelta = delta;
      }
      // Longer travel than before (60px → 150px) so small swipes stay in creep range.
      const normalized = Math.max(-1, Math.min(1, maxDelta / TOUCH_THROTTLE_TRAVEL_PX));
      const magnitude = Math.abs(normalized);
      const curved = mapTouchThrottle(magnitude);

      if (normalized > TOUCH_THROTTLE_DEADZONE) {
        this.touchForward = true;
        this.touchReverse = false;
        this.touchThrottle = curved;
      } else if (normalized < -TOUCH_THROTTLE_DEADZONE) {
        this.touchForward = false;
        this.touchReverse = true;
        this.touchThrottle = curved;
      } else {
        this.touchForward = false;
        this.touchReverse = false;
        this.touchThrottle = 0;
      }

      this.updateDriveVisual(normalized);
    };

    el.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      this.drivePadHeight = el.clientHeight || 160;
      pointers.set(event.pointerId, {
        startY: event.clientY,
        currentY: event.clientY,
        startX: event.clientX,
      });
      this.drivePad?.classList.add("active");
      updateDrive();
    });

    el.addEventListener("pointermove", (event) => {
      const p = pointers.get(event.pointerId);
      if (p) {
        p.currentY = event.clientY;
        updateDrive();
      }
    });

    const release = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size === 0) {
        this.touchForward = false;
        this.touchReverse = false;
        this.touchThrottle = 0;
        this.drivePad?.classList.remove("active");
        this.updateDriveVisual(0);
      } else {
        updateDrive();
      }
    };

    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
  }

  private updateSteerVisual(): void {
    if (!this.steerWheelIndicator) return;
    const angle = this.touchSteer * 90;
    this.steerWheelIndicator.style.transform = `rotate(${angle}deg)`;
  }

  private updateDriveVisual(normalized: number): void {
    if (!this.driveIndicator) return;
    const maxOffset = this.drivePadHeight / 2 - 30;
    this.driveIndicator.style.transform = `translate(-50%, calc(-50% + ${-normalized * maxOffset}px))`;
    this.driveIndicator.classList.toggle("forward", normalized > TOUCH_THROTTLE_DEADZONE);
    this.driveIndicator.classList.toggle("reverse", normalized < -TOUCH_THROTTLE_DEADZONE);
  }
}
