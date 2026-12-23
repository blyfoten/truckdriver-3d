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
  };

  private keys = new Set<string>();
  private touchSteer = 0;
  private touchThrottle = 0;
  private touchReverse = false;
  private touchForward = false;
  private lookDrag = 0;
  private dragging = false;
  private lastX = 0;
  cameraPressed = false;
  restartPressed = false;
  gearPressed = false;
  mutePressed = false;

  private steerWheelIndicator: HTMLElement | null = null;
  private driveIndicator: HTMLElement | null = null;
  private drivePadHeight = 160;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
  }

  bindTouch(root: HTMLElement): void {
    root.addEventListener("contextmenu", (e) => e.preventDefault());

    const steerPad = root.querySelector<HTMLElement>("[data-steer]");
    const drivePad = root.querySelector<HTMLElement>("[data-drive]");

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

  sample(): InputState {
    const left = this.keys.has("KeyA") || this.keys.has("ArrowLeft");
    const right = this.keys.has("KeyD") || this.keys.has("ArrowRight");
    const keySteer = (right ? 1 : 0) - (left ? 1 : 0);
    const up = this.keys.has("KeyW") || this.keys.has("ArrowUp");
    const down = this.keys.has("KeyS") || this.keys.has("ArrowDown");
    const lookLeft = this.keys.has("KeyQ");
    const lookRight = this.keys.has("KeyE");

    this.state.steer = Math.abs(this.touchSteer) > 0.04 ? this.touchSteer : keySteer;
    this.state.wantReverse = down || this.touchReverse;
    this.state.wantForward = (up && !down) || this.touchForward;
    this.state.throttle = up || down || this.touchReverse || this.touchForward ? 1 : this.touchThrottle;
    if (this.touchThrottle > 0 && !this.touchReverse && !this.touchForward) this.state.throttle = this.touchThrottle;
    this.state.brake = 0;
    this.state.handbrake = this.keys.has("Space");
    this.state.look = (lookRight ? 1 : 0) - (lookLeft ? 1 : 0) + this.lookDrag;
    this.state.cameraToggle = this.consume("cameraPressed");
    this.state.restart = this.consume("restartPressed");
    this.state.gearToggle = this.consume("gearPressed");
    this.state.muteToggle = this.consume("mutePressed");
    this.lookDrag *= 0.86;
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

  private onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    this.dragging = true;
    this.lastX = event.clientX;
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = event.clientX - this.lastX;
    this.lastX = event.clientX;
    this.lookDrag = Math.max(-1, Math.min(1, this.lookDrag + dx * 0.01));
  };

  private onPointerUp = (): void => {
    this.dragging = false;
  };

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
      const sensitivity = 60;
      const normalized = Math.max(-1, Math.min(1, maxDelta / sensitivity));

      if (normalized > 0.08) {
        this.touchForward = true;
        this.touchReverse = false;
        this.touchThrottle = Math.min(1, normalized);
      } else if (normalized < -0.08) {
        this.touchForward = false;
        this.touchReverse = true;
        this.touchThrottle = Math.min(1, -normalized);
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
    const centerY = this.drivePadHeight / 2 - 4;
    const maxOffset = (this.drivePadHeight / 2) - 20;
    const offset = -normalized * maxOffset;
    this.driveIndicator.style.top = `${centerY + offset}px`;
    this.driveIndicator.classList.toggle("forward", normalized > 0.08);
    this.driveIndicator.classList.toggle("reverse", normalized < -0.08);
  }
}
