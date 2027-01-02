import * as THREE from "three";
import { applyAnalogPedals } from "./drivePedals";
import { deadzoneAxis, type InputState } from "./input";
import { TRACTOR } from "./physics";
import type { RigState } from "./types";

export interface VrMenuItem {
  label: string;
  note?: string;
  run: () => void;
}

export interface VrMenu {
  title: string;
  lines: string[];
  items: VrMenuItem[];
}

const PANEL_W = 1024;
const ITEM_H = 84;
const PANEL_PX_PER_M = 1000;
/** Driver's eyes in tractor space (+X = driver's left, +Z = forward); z is relative to the front axle. */
const EYE = new THREE.Vector3(0.56, 2.3, -0.57);
/** Set back a little from the real ones, so the windscreen pillars do not hide them. */
const MIRROR = { x: 1.66, y: 2.34, leftZ: 0.5, rightZ: 0.22, width: 0.42, height: 0.42 / 0.62 };

/** Lean of the right controller (radians) for full lock; about as far as a wrist turns with ease. */
const FULL_LEAN = (40 * Math.PI) / 180;
/** How crooked a grip the "centre" button accepts as straight ahead. */
const MAX_LEAN_OFFSET = (25 * Math.PI) / 180;

function canvasTexture(width: number, height: number): [CanvasRenderingContext2D, THREE.CanvasTexture] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context missing");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return [ctx, texture];
}

function flatMaterial(params: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, ...params });
}

/**
 * The driver's seat in a WebXR headset: camera, real side mirrors, controllers and the panels
 * that replace the page's menus, which a headset does not show.
 */
export class VrCockpit {
  active = false;
  readonly camera = new THREE.PerspectiveCamera(80, 1, 0.05, 360);
  /** Follows the tractor; everything VR-only lives in here. */
  readonly cab = new THREE.Group();
  /** Set for one frame when the player asks for the menu while driving. */
  menuPressed = false;

  private readonly seat = new THREE.Group();
  /** Cancels where the headset happened to be when the seat was centred. */
  private readonly centring = new THREE.Group();
  private readonly mirrors: THREE.Group[] = [];
  private readonly controllers: THREE.XRTargetRaySpace[] = [];
  private readonly pressedOn: (VrMenu | null)[] = [null, null];
  /** Menu row each controller pointed at last frame; only a change moves the highlight. */
  private readonly pointedAt: (number | null)[] = [null, null];
  private readonly raycaster = new THREE.Raycaster();

  private menu: VrMenu | null = null;
  private selected = 0;
  /** Hands usually rest pointing somewhere at the menu; that alone must not pick a row. */
  private justOpened = false;
  private readonly panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly panelCtx: CanvasRenderingContext2D;
  private readonly strip: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly stripCtx: CanvasRenderingContext2D;
  private stripText = "";
  private readonly fade: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;

  private needsCentring = false;
  private rightHand: THREE.Object3D | null = null;
  /** Last known lean of the right controller; kept while the headset loses sight of it. */
  private lean = 0;
  private straightLean = 0;
  /** Controls held since a menu closed must be let go before they drive the truck. */
  private waitForRelease = false;
  private held = new Set<string>();
  private readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, mirrorTextures: [left: THREE.Texture, right: THREE.Texture]) {
    this.renderer = renderer;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local");
    renderer.xr.setFoveation(1);

    this.cab.visible = false;
    this.cab.add(this.seat);
    this.seat.rotation.y = Math.PI; // Cameras look along -Z, the truck along +Z.
    this.seat.add(this.centring);
    this.centring.add(this.camera);

    mirrorTextures.forEach((texture, i) => {
      const mirror = this.buildMirror(texture, i === 0 ? 1 : -1);
      mirror.name = i === 0 ? "vr-mirror-left" : "vr-mirror-right";
      this.mirrors.push(mirror);
      this.cab.add(mirror);
    });

    const [panelCtx, panelTex] = canvasTexture(PANEL_W, 1024);
    this.panelCtx = panelCtx;
    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(PANEL_W / PANEL_PX_PER_M, 1024 / PANEL_PX_PER_M),
      flatMaterial({ map: panelTex, transparent: true, depthTest: false }),
    );
    this.panel.position.set(0, 0.02, -1.05);
    this.panel.renderOrder = 900;
    this.panel.visible = false;
    this.seat.add(this.panel);

    const [stripCtx, stripTex] = canvasTexture(1024, 80);
    this.stripCtx = stripCtx;
    this.strip = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.05), flatMaterial({ map: stripTex, transparent: true }));
    this.strip.position.set(0, 0.24, -0.98);
    this.strip.rotation.x = 0.2;
    this.seat.add(this.strip);

    this.fade = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 12, 8),
      flatMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, side: THREE.BackSide }),
    );
    this.fade.renderOrder = 1000;
    this.camera.add(this.fade);

    for (let i = 0; i < 2; i++) this.addController(i);
  }

  static async supported(): Promise<boolean> {
    try {
      return (await navigator.xr?.isSessionSupported("immersive-vr")) ?? false;
    } catch {
      return false;
    }
  }

  /** Must be called from a click. */
  async enter(onEnd: () => void): Promise<void> {
    const session = await navigator.xr!.requestSession("immersive-vr");
    await this.renderer.xr.setSession(session);
    // Added after three.js's own listener, so the page's canvas is already back when this runs.
    session.addEventListener("end", () => {
      this.active = false;
      this.cab.visible = false;
      this.menu = null;
      onEnd();
    });
    // The headset's own "recentre" button moves the space under us.
    this.renderer.xr.getReferenceSpace()?.addEventListener("reset", () => {
      this.needsCentring = true;
    });
    this.active = true;
    this.cab.visible = true;
    this.needsCentring = true;
    this.fadeIn();
  }

  exit(): void {
    void this.renderer.xr.getSession()?.end();
  }

  get menuOpen(): boolean {
    return this.menu !== null;
  }

  openMenu(menu: VrMenu): void {
    this.menu = menu;
    this.selected = 0;
    this.justOpened = true;
    this.panel.visible = true;
    this.strip.visible = false;
    this.drawPanel();
  }

  closeMenu(): void {
    this.menu = null;
    this.panel.visible = false;
    this.strip.visible = true;
    this.waitForRelease = true;
  }

  /** Cut to black and back, in place of a camera flight. */
  fadeIn(): void {
    this.fade.material.opacity = 1;
  }

  recentre(): void {
    this.needsCentring = true;
  }

  setStatus(text: string, warn: boolean): void {
    const key = `${warn}${text}`;
    if (key === this.stripText) return;
    this.stripText = key;
    const ctx = this.stripCtx;
    ctx.clearRect(0, 0, 1024, 80);
    ctx.fillStyle = "rgba(10, 14, 20, 0.78)";
    ctx.beginPath();
    ctx.roundRect(0, 0, 1024, 80, 24);
    ctx.fill();
    ctx.fillStyle = warn ? "#ffb14a" : "#eef3f7";
    ctx.font = "600 46px 'Barlow Condensed', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 512, 43, 980);
    this.strip.material.map!.needsUpdate = true;
  }

  /** Short buzz in both controllers. */
  buzz(strength: number, ms: number): void {
    for (const pad of this.xrPads()) {
      const actuators = (pad.gamepad as unknown as { hapticActuators?: { pulse?: (s: number, ms: number) => void }[] })
        .hapticActuators;
      actuators?.[0]?.pulse?.(strength, ms);
    }
  }

  update(dt: number, rig: RigState): void {
    this.cab.position.set(rig.x, 0, rig.z);
    this.cab.rotation.y = rig.heading;
    // The wheelbase can be changed in the rig editor, and the cab moves with the front axle.
    const axle = TRACTOR.wheelbase;
    this.seat.position.set(EYE.x, EYE.y, axle + EYE.z);
    this.mirrors.forEach((mirror, i) => {
      const x = i === 0 ? MIRROR.x : -MIRROR.x;
      const z = i === 0 ? MIRROR.leftZ : MIRROR.rightZ;
      mirror.position.set(x, MIRROR.y, axle + z);
      mirror.children[0].rotation.y = Math.atan2(EYE.x - x, EYE.z - z);
    });
    if (this.needsCentring) this.centre();
    this.cab.updateMatrixWorld(true);

    this.fade.material.opacity = Math.max(0, this.fade.material.opacity - dt * 1.6);
    this.fade.visible = this.fade.material.opacity > 0;

    this.controllers.forEach((controller, i) => {
      controller.children[0].visible = this.menuOpen;
      const hit = this.pointedItem(controller);
      if (hit !== null && hit !== this.pointedAt[i] && !this.justOpened) this.select(hit);
      this.pointedAt[i] = hit;
    });
    this.justOpened = false;
  }

  /** Read the headset controllers into the ordinary input state, and run the menu buttons. */
  sample(state: InputState, speed: number): void {
    const steer = this.leanSteer();
    let rt = 0;
    let lt = 0;
    let handbrake = false;
    let stickY = 0;
    const down = new Set<string>();

    for (const { gamepad, handedness } of this.xrPads()) {
      // "xr-standard": 0 trigger, 1 grip, 4 A/X, 5 B/Y; the stick is on axes 2 and 3.
      const y = gamepad.axes[3] ?? 0;
      if (Math.abs(y) > Math.abs(stickY)) stickY = y;
      const trigger = gamepad.buttons[0]?.value ?? 0;
      if (handedness === "left") {
        lt = Math.max(lt, trigger);
      } else {
        // Stick forward (negative) drives forward, back reverses; the triggers do the same.
        const drive = -deadzoneAxis(y, 0.12);
        rt = Math.max(rt, trigger, drive);
        lt = Math.max(lt, -drive);
      }
      if (gamepad.buttons[1]?.pressed) handbrake = true;
      if (gamepad.buttons[4]?.pressed) down.add("ok");
      if (gamepad.buttons[5]?.pressed) down.add("menu");
    }
    // An ordinary game controller: driving is already in `state`, only the menu buttons are new.
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad?.connected || pad.mapping === ("xr-standard" as string)) continue;
      if (pad.buttons[this.menuOpen ? 0 : 2]?.pressed) down.add("ok");
      if (pad.buttons[9]?.pressed) down.add("menu");
      if (pad.buttons[12]?.pressed) stickY = -1;
      if (pad.buttons[13]?.pressed) stickY = 1;
      const y = pad.axes[1] ?? 0;
      if (Math.abs(y) > Math.abs(stickY)) stickY = y;
    }
    if (stickY < -0.6) down.add("up");
    if (stickY > 0.6) down.add("down");
    const pressed = (name: string) => down.has(name) && !this.held.has(name);

    this.menuPressed = false;
    const menu = this.menu;
    if (menu) {
      if (pressed("up")) this.select((this.selected + menu.items.length - 1) % menu.items.length);
      if (pressed("down")) this.select((this.selected + 1) % menu.items.length);
    }
    const run = menu && pressed("ok") ? menu.items[this.selected].run : null;
    if (!menu && pressed("ok")) {
      this.recentre();
      this.straightLean = Math.max(-MAX_LEAN_OFFSET, Math.min(MAX_LEAN_OFFSET, this.lean));
    }
    if (pressed("menu")) this.menuPressed = true;
    this.held = down;

    if (Math.abs(steer) > Math.abs(state.steer)) state.steer = steer;
    const pedals = applyAnalogPedals(rt, lt, speed, state);
    state.throttle = pedals.throttle;
    state.brake = pedals.brake;
    state.wantForward = pedals.wantForward;
    state.wantReverse = pedals.wantReverse;
    state.handbrake ||= handbrake;
    // The head looks around; there is no overhead view in VR.
    state.look = 0;
    state.cameraToggle = false;

    if (this.waitForRelease) {
      if (state.throttle > 0.05 || state.brake > 0.05) {
        state.throttle = state.brake = 0;
        state.wantForward = state.wantReverse = false;
      } else {
        this.waitForRelease = false;
      }
    }
    run?.();
  }

  /** -1..1 from how far the right controller leans to the side, however it is pitched or turned. */
  private leanSteer(): number {
    const hand = this.rightHand;
    if (!hand) return 0;
    if (hand.visible) {
      const sideways = new THREE.Vector3(1, 0, 0).applyQuaternion(hand.quaternion);
      this.lean = Math.asin(Math.max(-1, Math.min(1, -sideways.y)));
    }
    return deadzoneAxis(Math.max(-1, Math.min(1, (this.lean - this.straightLean) / FULL_LEAN)), 0.1);
  }

  private xrPads(): { gamepad: Gamepad; handedness: XRHandedness }[] {
    const pads = [];
    for (const source of this.renderer.xr.getSession()?.inputSources ?? []) {
      if (source.gamepad?.mapping === ("xr-standard" as string)) {
        pads.push({ gamepad: source.gamepad, handedness: source.handedness });
      }
    }
    return pads;
  }

  /** Put the driver's seat where the head is now, facing where it faces (level). */
  private centre(): void {
    const space = this.renderer.xr.getReferenceSpace();
    const pose = space && this.renderer.xr.getFrame()?.getViewerPose(space);
    if (!pose) return;
    this.needsCentring = false;
    const { position: p, orientation: q } = pose.transform;
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
    this.centring.rotation.y = -Math.atan2(-ahead.x, -ahead.z);
    this.centring.position.set(p.x, p.y, p.z).applyEuler(this.centring.rotation).negate();
  }

  private buildMirror(texture: THREE.Texture, side: number): THREE.Group {
    const mount = new THREE.Group();
    const group = new THREE.Group();
    mount.add(group);
    const plastic = new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.6 });
    for (const y of [-0.24, 0.24]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.04), plastic);
      arm.position.set(-side * 0.22, y, 0.24);
      mount.add(arm);
    }
    const glass = new THREE.PlaneGeometry(MIRROR.width, MIRROR.height);
    const uv = glass.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); // A mirror swaps left and right.
    group.add(new THREE.Mesh(glass, flatMaterial({ map: texture, toneMapped: true })));
    const casing = new THREE.Mesh(
      new THREE.BoxGeometry(MIRROR.width + 0.05, MIRROR.height + 0.05, 0.07),
      plastic,
    );
    casing.position.z = -0.04;
    group.add(casing);
    return mount;
  }

  private addController(index: number): void {
    const controller = this.renderer.xr.getController(index);
    const ray = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1.2)]),
      new THREE.LineBasicMaterial({ color: 0xe0b13a, depthTest: false, transparent: true, fog: false }),
    );
    ray.renderOrder = 950;
    controller.add(ray);
    controller.addEventListener("connected", ({ data }) => {
      if (data.handedness === "right" && data.gamepad) this.rightHand = controller;
    });
    controller.addEventListener("disconnected", () => {
      if (this.rightHand === controller) this.rightHand = null;
    });
    // Count only clicks that began on this menu: the trigger is also a pedal, and is usually
    // held down when the result comes up.
    controller.addEventListener("selectstart", () => {
      this.pressedOn[index] = this.menu;
      const item = this.pointedItem(controller);
      if (item !== null) this.select(item);
    });
    controller.addEventListener("select", () => {
      const menu = this.menu;
      if (!menu || this.pressedOn[index] !== menu) return;
      const item = this.pointedItem(controller);
      if (item !== null) menu.items[item].run();
    });
    this.controllers.push(controller);
    this.centring.add(controller);
  }

  private pointedItem(controller: THREE.Object3D): number | null {
    if (!this.menu || !controller.visible) return null;
    controller.updateWorldMatrix(true, false);
    this.raycaster.setFromXRController(controller as THREE.XRTargetRaySpace);
    const uv = this.raycaster.intersectObject(this.panel)[0]?.uv;
    if (!uv) return null;
    const row = Math.floor(((1 - uv.y) * 1024 - this.itemsTop(this.menu)) / ITEM_H);
    return row >= 0 && row < this.menu.items.length ? row : null;
  }

  private select(index: number): void {
    if (index === this.selected) return;
    this.selected = index;
    this.drawPanel();
  }

  private itemsTop(menu: VrMenu): number {
    return this.panelTop(menu) + 124 + menu.lines.length * 46;
  }

  /** The card is centred in its canvas, so short menus sit at eye height too. */
  private panelTop(menu: VrMenu): number {
    return (1024 - (124 + menu.lines.length * 46 + menu.items.length * ITEM_H + 28)) / 2;
  }

  private drawPanel(): void {
    const menu = this.menu;
    if (!menu) return;
    const ctx = this.panelCtx;
    const top = this.panelTop(menu);
    ctx.clearRect(0, 0, PANEL_W, 1024);
    ctx.fillStyle = "rgba(12, 18, 26, 0.94)";
    ctx.beginPath();
    ctx.roundRect(0, top, PANEL_W, 1024 - top * 2, 28);
    ctx.fill();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = "#e0b13a";
    ctx.font = "700 68px 'Barlow Condensed', sans-serif";
    ctx.fillText(menu.title.toUpperCase(), 48, top + 68, PANEL_W - 96);
    ctx.fillStyle = "#b7c2cc";
    ctx.font = "500 34px 'IBM Plex Sans', sans-serif";
    menu.lines.forEach((line, i) => ctx.fillText(line, 48, top + 134 + i * 46, PANEL_W - 96));
    menu.items.forEach((item, i) => {
      const y = this.itemsTop(menu) + i * ITEM_H;
      const on = i === this.selected;
      ctx.fillStyle = on ? "#e0b13a" : "#1c2733";
      ctx.beginPath();
      ctx.roundRect(36, y + 5, PANEL_W - 72, ITEM_H - 10, 14);
      ctx.fill();
      ctx.fillStyle = on ? "#121820" : "#eef3f7";
      ctx.font = "600 40px 'Barlow Condensed', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(item.label, 62, y + ITEM_H / 2 + 2, 520);
      if (item.note) {
        ctx.font = "500 28px 'IBM Plex Sans', sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(item.note, PANEL_W - 62, y + ITEM_H / 2 + 2, 400);
      }
    });
    this.panel.material.map!.needsUpdate = true;
  }
}
