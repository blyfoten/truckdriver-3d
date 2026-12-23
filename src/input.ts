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
  private touchBrake = 0;
  private touchReverse = false;
  private touchForward = false;
  private lookDrag = 0;
  private dragging = false;
  private lastX = 0;
  cameraPressed = false;
  restartPressed = false;
  gearPressed = false;
  mutePressed = false;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
  }

  bindTouch(root: HTMLElement): void {
    const steer = root.querySelector<HTMLElement>("[data-steer]");
    const gas = root.querySelector<HTMLElement>("[data-gas]");
    const reverse = root.querySelector<HTMLElement>("[data-reverse]");
    const brake = root.querySelector<HTMLElement>("[data-brake]");
    if (steer) this.bindSteer(steer);
    if (gas) this.bindHold(gas, (on) => {
      this.touchThrottle = on ? 1 : 0;
      this.touchForward = on;
    });
    if (reverse) this.bindHold(reverse, (on) => {
      this.touchReverse = on;
      this.touchThrottle = on ? 1 : this.touchThrottle;
    });
    if (brake) this.bindHold(brake, (on) => {
      this.touchBrake = on ? 1 : 0;
    });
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
    this.state.brake = this.touchBrake;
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

  private bindSteer(el: HTMLElement): void {
    const update = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      this.touchSteer = Math.max(-1, Math.min(1, (x - 0.5) * 2));
    };
    el.addEventListener("pointerdown", (event) => {
      el.setPointerCapture(event.pointerId);
      update(event);
    });
    el.addEventListener("pointermove", (event) => {
      if (el.hasPointerCapture(event.pointerId)) update(event);
    });
    const clear = () => {
      this.touchSteer = 0;
    };
    el.addEventListener("pointerup", clear);
    el.addEventListener("pointercancel", clear);
  }

  private bindHold(el: HTMLElement, set: (on: boolean) => void): void {
    const on = (event: PointerEvent) => {
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      set(true);
    };
    const off = () => set(false);
    el.addEventListener("pointerdown", on);
    el.addEventListener("pointerup", off);
    el.addEventListener("pointercancel", off);
  }
}
