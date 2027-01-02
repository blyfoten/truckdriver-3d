import * as THREE from "three";
import { GameAudio } from "./audio";
import { CabFlight, type FlightRoute } from "./cabFlight";
import { applyCabReflections, cabReflections } from "./cabCockpit";
import { evaluateDock } from "./docking";
import { Drivetrain } from "./drivetrain";
import { Input } from "./input";
import { LEVELS, getLevel } from "./levels";
import { clamp, damp, formatTime, headingForward, headingRight, starsLabel, wrapAngle } from "./math";
import {
  JACKKNIFE_LIMIT,
  JACKKNIFE_WARN,
  TRACTOR,
  articulation,
  createRig,
  gearLabel,
  semiArticulationLimit,
  semiArticulationWarn,
  tractorCenter,
  trailerRear,
} from "./physics";
import { Leaderboard } from "./leaderboard";
import { cabRadio } from "./cabTextures";
import { Radio } from "./radio";
import { PENALTY, Run, rankedRig } from "./run";
import {
  loadBest,
  loadBirdView,
  loadCameraMode,
  loadMute,
  saveBest,
  saveBirdView,
  saveCameraMode,
  saveMute,
} from "./storage";
import { EditorMarks } from "./editorMarks";
import {
  PRESETS,
  RIG_LIMITS,
  applyRigConfig,
  loadRigConfig,
  saveRigConfig,
  type RigConfig,
} from "./rigConfig";
import { TireTracks } from "./tracks";
import { createForestReflections, createSky, setupSun } from "./atmosphere";
import { FallingLeaves } from "./forest";
import { GroundReflection, Lens, type LensSettings } from "./post";
import { QUALITY, guessQuality, pixelRatio, saveQualityChoice, type Quality, type QualityChoice, type QualitySettings } from "./quality";
import { StillShadows } from "./stillShadows";
import { surfaceUniforms } from "./surfaces";
import { mirrorHousingTexture } from "./textures";
import { createTruckVisual, disposeTruckVisual, mergeTruckVisual, updateTruckVisual, type TruckVisual } from "./truckMesh";
import type { BirdView, CameraMode, GamePhase, LevelDef, RigState, ScoreState } from "./types";
import { VrCockpit } from "./vr";
import { buildYard, disposeYard, updateDockZone, type YardBuild } from "./yard";

/** Level intro: hold over the dock, pan to the truck; in cab view a CabFlight follows. Seconds. */
const INTRO_HOLD = 1.6;
const INTRO_PAN = 1.5;

/** Automatic overhead view, and how far the player may move away from it. */
const BIRD_DEFAULT: BirdView = { yaw: 0, tilt: Math.atan2(38, 21), zoom: 1 };
const BIRD_TILT = { min: 0.45, max: 1.5 };
const BIRD_ZOOM = { min: 0.2, max: 1.6 };
const BIRD_DIR = birdDirection(BIRD_DEFAULT);

/** Unit vector from the point being watched to the overhead camera. */
function birdDirection(view: BirdView): THREE.Vector3 {
  const flat = Math.cos(view.tilt);
  return new THREE.Vector3(Math.sin(view.yaw) * flat, Math.sin(view.tilt), -Math.cos(view.yaw) * flat);
}

function smooth(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Touch device with a phone-sized screen; tablets are roomy enough to play upright. */
const IS_PHONE =
  window.matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 600;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cabCam: THREE.PerspectiveCamera;
  private readonly birdCam: THREE.PerspectiveCamera;
  private readonly leftMirrorCam: THREE.PerspectiveCamera;
  private readonly rightMirrorCam: THREE.PerspectiveCamera;
  private readonly sideCam: THREE.OrthographicCamera;
  private readonly leftRT: THREE.WebGLRenderTarget;
  private readonly rightRT: THREE.WebGLRenderTarget;
  private readonly overlayScene = new THREE.Scene();
  private readonly overlayCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
  private readonly input: Input;
  private readonly audio = new GameAudio();
  private readonly drivetrain = new Drivetrain();
  private lastFrame = performance.now();
  private readonly hud: HTMLElement;
  private truck: TruckVisual;
  private yard: YardBuild | null = null;
  private level: LevelDef = LEVELS[0];
  /** The attempt being driven; outside a level, the truck standing in the menu or editor. */
  private run = new Run(LEVELS[0], "semitrailer");
  private readonly leaderboard: Leaderboard;
  private phase: GamePhase = "menu";
  private cameraMode: CameraMode = loadCameraMode();
  /** Seconds into the level intro, or null when it is not running. */
  private introTime: number | null = null;
  /** Controls have been held since before the intro, so they must not skip it. */
  private introControlsHeld = false;
  /** Running flight between the cab and the overhead camera. */
  private flight: CabFlight | null = null;
  /** Free camera for the level intro, cab flights and the finish shot. */
  private readonly cineCam = new THREE.PerspectiveCamera(50, 1, 0.06, 380);
  private readonly birdFocus = new THREE.Vector3();
  private birdDistance = 0;
  private birdView: BirdView = loadBirdView(BIRD_DEFAULT);
  /** Smoothed copy of birdView that the camera actually uses. */
  private birdNow: BirdView = { ...this.birdView };
  private yardLevelId = LEVELS[0].id;
  private lookYaw = 0;
  private collisionFlash = 0;
  private distance = 0;
  private braking = false;
  private muted = loadMute();
  private rigConfig: RigConfig = loadRigConfig();
  private editorReturn: "menu" | "playing" = "menu";
  private readonly tracks = new TireTracks();
  private readonly marks = new EditorMarks();
  private readonly editorGround = new THREE.Group();
  private leftMirrorMesh: THREE.Mesh;
  private rightMirrorMesh: THREE.Mesh;
  private mirrorFrameL: THREE.Mesh;
  private mirrorFrameR: THREE.Mesh;
  private readonly sky = createSky();
  private readonly mist = new THREE.Fog(0xffffff);
  private readonly fallingLeaves: FallingLeaves;
  private readonly lens: Lens;
  private readonly puddles = new GroundReflection();
  private quality: Quality;
  private qualityChoice: QualityChoice;
  /** Level the yard was built for; an automatic step-down rebuilds it at the next start. */
  private yardQuality: Quality;
  /** Frame times since the last check, for stepping the graphics down on a slow machine. */
  /** Where the truck was when the shadows were last drawn. */
  private shadowPose = "";
  private mirrorTurn = 0;
  private slowFrames = { count: 0, time: 0 };
  private readonly cabEnv: THREE.Texture;
  /** Turns the cab reflections with the truck; shared by all cab materials. */
  private readonly cabEnvTurn = new THREE.Euler();
  private lastGamepadConnected = false;
  private readonly vr: VrCockpit;
  private readonly sun = new THREE.DirectionalLight();
  private readonly stillShadows = new StillShadows(this.scene, this.sun);
  private cameraModeBeforeVr: CameraMode = "cab";
  private vrFrame = 0;

  private readonly root: HTMLElement;

  constructor(root: HTMLElement, quality: Quality, choice: QualityChoice) {
    this.root = root;
    this.quality = quality;
    this.qualityChoice = choice;
    this.yardQuality = quality;
    this.root.innerHTML = shellHtml();
    const canvas = this.root.querySelector("canvas");
    this.hud = this.root.querySelector("#hud") as HTMLElement;
    if (!canvas) throw new Error("Canvas saknas");

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(pixelRatio(quality));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Drawn once per frame in render(), not again for each mirror.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.lens = new Lens(this.renderer);
    this.lens.ambientOcclusion = QUALITY[quality].ambientOcclusion;
    this.fallingLeaves = new FallingLeaves(Math.round(110 * QUALITY[quality].leaves));
    this.cabEnv = cabReflections(this.renderer);

    this.cabCam = new THREE.PerspectiveCamera(72, 1, 0.06, 360);
    this.birdCam = new THREE.PerspectiveCamera(50, 1, 0.2, 380);
    // Portrait truck mirrors (taller than wide) — match RT / housing / overlay aspect.
    const mirrorAspect = 0.62;
    this.leftMirrorCam = new THREE.PerspectiveCamera(62, mirrorAspect, 0.12, 260);
    this.rightMirrorCam = new THREE.PerspectiveCamera(62, mirrorAspect, 0.12, 260);
    this.sideCam = new THREE.OrthographicCamera(-12, 12, 6, -6, 0.1, 80);

    // Mirrors hold light, not finished colours, so that they match the view through the windscreen.
    const rtOpts = { type: THREE.HalfFloatType, samples: quality === "low" ? 2 : 4 };
    this.leftRT = new THREE.WebGLRenderTarget(420, 680, rtOpts);
    this.rightRT = new THREE.WebGLRenderTarget(420, 680, rtOpts);

    const housingTex = mirrorHousingTexture();
    this.leftMirrorMesh = this.makeMirrorQuad(this.leftRT.texture, true);
    this.rightMirrorMesh = this.makeMirrorQuad(this.rightRT.texture, true);
    this.mirrorFrameL = this.makeMirrorFrame(housingTex);
    this.mirrorFrameR = this.makeMirrorFrame(housingTex);
    this.overlayScene.add(this.leftMirrorMesh, this.mirrorFrameL, this.rightMirrorMesh, this.mirrorFrameR);
    this.overlayCam.position.z = 1;

    this.vr = new VrCockpit(this.renderer, [this.leftRT.texture, this.rightRT.texture]);
    this.scene.add(this.vr.cab);
    void this.offerVr();

    this.input = new Input(canvas);
    this.input.bindTouch(this.root);
    this.truck = createTruckVisual();
    applyCabReflections(this.truck.cabInterior, this.cabEnv, this.cabEnvTurn);
    mergeTruckVisual(this.truck);
    this.scene.add(this.truck.root);
    this.scene.add(this.tracks.group);
    this.scene.add(this.marks.group);
    this.buildEditorGround();
    this.scene.add(this.editorGround);
    this.tracks.enabled = this.rigConfig.tireTracks;
    this.setupLights();
    this.leaderboard = new Leaderboard(this.root);
    this.bindUi();
    this.audio.setMuted(this.muted);
    this.yard = buildYard(LEVELS[0], QUALITY[this.quality]);
    this.scene.add(this.yard.group);
    this.rig = createRig(
      LEVELS[0].spawn.x,
      LEVELS[0].spawn.z,
      LEVELS[0].spawn.heading,
      LEVELS[0].spawn.trailerHeading,
      this.rigConfig.rigType,
    );
    updateTruckVisual(this.truck, this.rig, 0, false);
    this.showMenu();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    // Test/verification hooks (scripts/verify-mirrors-and-gamepad.mjs).
    (window as unknown as { __game?: Game }).__game = this;
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /**
   * Force trailer articulation relative to tractor heading (verification / debug).
   * Positive radians = trailer rear toward driver-right; negative = toward driver-left.
   */
  setTrailerArticulation(radians: number): void {
    this.rig.trailerHeading = wrapAngle(this.rig.heading - radians);
    if (this.rig.rigType === "dolly") {
      this.rig.dollyHeading = wrapAngle(this.rig.heading - radians * 0.45);
    } else {
      this.rig.dollyHeading = this.rig.trailerHeading;
    }
    updateTruckVisual(this.truck, this.rig, this.distance, false);
    this.updateCameras(0, 0);
    this.updateHud();
  }

  /**
   * Place saturated color poles beside the tractor for mirror side verification.
   * Magenta = driver-left, cyan = driver-right (cab +X / −X).
   */
  placeMirrorSideMarkers(): { left: { x: number; z: number }; right: { x: number; z: number } } {
    const existing = this.scene.getObjectByName("__mirrorSideMarkers");
    if (existing) this.scene.remove(existing);
    const group = new THREE.Group();
    group.name = "__mirrorSideMarkers";

    const heading = this.rig.heading;
    const forward = headingForward(heading);
    const driverLeft = headingRight(heading);
    // Just aft of the cab, wide of each flank so each mirror sees mainly its own pole.
    const along = -2.2;
    const lateral = 4.8;
    const left = {
      x: this.rig.x + forward.x * along + driverLeft.x * lateral,
      z: this.rig.z + forward.z * along + driverLeft.z * lateral,
    };
    const right = {
      x: this.rig.x + forward.x * along - driverLeft.x * lateral,
      z: this.rig.z + forward.z * along - driverLeft.z * lateral,
    };

    const mk = (color: number, pos: { x: number; z: number }) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 3.2, 0.9),
        new THREE.MeshBasicMaterial({ color, fog: false }),
      );
      mesh.position.set(pos.x, 1.6, pos.z);
      group.add(mesh);
    };
    mk(0xff00aa, left); // magenta — driver-left
    mk(0x00e5ff, right); // cyan — driver-right
    this.scene.add(group);
    return { left, right };
  }

  /**
   * Average RGB in a mirror render target (0..255).
   * `half`: "outer" = away from truck (screen-left of left RT / screen-right of right RT
   * before HUD flip), "inner" = toward truck, "full" = entire RT.
   */
  sampleMirrorAverage(
    side: "left" | "right",
    half: "full" | "outer" | "inner" = "full",
  ): { r: number; g: number; b: number; n: number } {
    const rt = side === "left" ? this.leftRT : this.rightRT;
    const w = rt.width;
    const h = rt.height;
    const buf = new Uint16Array(w * h * 4);
    const byte = (half: number) => 255 * Math.min(1, Math.max(0, THREE.DataUtils.fromHalfFloat(half))) ** (1 / 2.2);
    this.truck.cabInterior.visible = false;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.scene, side === "left" ? this.leftMirrorCam : this.rightMirrorCam);
    this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    this.renderer.setRenderTarget(null);
    this.truck.cabInterior.visible = this.insideCab();

    // WebGL RT origin is bottom-left; x increases rightward in camera view (unflipped).
    // Outer flank in camera space: left cam → lower x (world driver-left); right cam → higher x.
    let x0 = 0;
    let x1 = w;
    if (half === "outer") {
      if (side === "left") {
        x0 = 0;
        x1 = Math.floor(w * 0.45);
      } else {
        x0 = Math.floor(w * 0.55);
        x1 = w;
      }
    } else if (half === "inner") {
      if (side === "left") {
        x0 = Math.floor(w * 0.55);
        x1 = w;
      } else {
        x0 = 0;
        x1 = Math.floor(w * 0.45);
      }
    }

    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = 0; y < h; y++) {
      for (let x = x0; x < x1; x++) {
        const o = (y * w + x) * 4;
        r += byte(buf[o]!);
        g += byte(buf[o + 1]!);
        b += byte(buf[o + 2]!);
        n += 1;
      }
    }
    return { r: r / n, g: g / n, b: b / n, n };
  }

  private setupLights(): void {
    this.scene.background = new THREE.Color(0x12171d);
    this.scene.environment = createForestReflections(this.renderer);
    this.scene.environmentIntensity = 0.8;
    this.scene.add(this.sky, this.fallingLeaves.mesh);
    setupSun(this.sun, QUALITY[this.quality].shadowMap);
    this.scene.add(this.sun, new THREE.HemisphereLight(0xd8d6dc, 0x8a5c3a, 0.12));
  }

  /** Change the graphics level. `rebuild` also plants the right number of trees and leaves. */
  private setQuality(quality: Quality, rebuild: boolean): void {
    this.quality = quality;
    const settings = QUALITY[quality];
    this.renderer.setPixelRatio(pixelRatio(quality));
    this.lens.ambientOcclusion = settings.ambientOcclusion;
    this.sun.shadow.mapSize.setScalar(settings.shadowMap);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.stillShadows.clear();
    this.slowFrames = { count: 0, time: 0 };
    if (rebuild && this.yard) {
      this.yardQuality = quality;
      this.scene.remove(this.yard.group);
      this.stillShadows.clear();
      disposeYard(this.yard);
      this.yard = buildYard(getLevel(this.yardLevelId), settings);
      this.scene.add(this.yard.group);
    }
    this.resize();
  }

  /** Under about 32 frames per second for three seconds: one step simpler graphics. */
  private watchSpeed(elapsed: number): void {
    if (this.qualityChoice !== "auto" || this.quality === "low" || this.vr.active || this.phase !== "playing") return;
    // Long gaps are level builds and hidden tabs.
    if (elapsed > 0.5) return;
    this.slowFrames.count += 1;
    this.slowFrames.time += elapsed;
    if (this.slowFrames.time < 3) return;
    const mean = this.slowFrames.time / this.slowFrames.count;
    this.slowFrames = { count: 0, time: 0 };
    if (mean > 1 / 32) this.setQuality(this.quality === "high" ? "medium" : "low", false);
  }

  private makeMirrorQuad(texture: THREE.Texture, flip: boolean): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({ map: texture });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    if (flip) mesh.scale.x = -1;
    return mesh;
  }

  private makeMirrorFrame(texture: THREE.Texture): THREE.Mesh {
    return new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }),
    );
  }

  private bindUi(): void {
    this.root.querySelector("#btn-camera")?.addEventListener("click", () => {
      this.input.cameraPressed = true;
    });
    const zoomBy = (factor: number) => this.adjustBirdView({ zoom: this.birdView.zoom * factor });
    this.root.querySelector("#btn-zoom-in")?.addEventListener("click", () => zoomBy(0.8));
    this.root.querySelector("#btn-zoom-out")?.addEventListener("click", () => zoomBy(1.25));
    this.root.querySelector("#btn-view-reset")?.addEventListener("click", () => this.resetBirdView());
    this.root.querySelector("#btn-restart")?.addEventListener("click", () => {
      this.input.restartPressed = true;
    });
    this.root.querySelector("#btn-gear")?.addEventListener("click", () => {
      this.input.gearPressed = true;
    });
    const graphics = this.root.querySelector<HTMLSelectElement>("#sel-quality");
    if (graphics) {
      graphics.value = this.qualityChoice;
      graphics.addEventListener("change", () => {
        this.qualityChoice = graphics.value as QualityChoice;
        saveQualityChoice(this.qualityChoice);
        this.setQuality(this.qualityChoice === "auto" ? guessQuality() : this.qualityChoice, true);
      });
    }
    this.root.querySelector("#btn-radio")?.addEventListener("click", () => {
      this.input.radioPressed = true;
    });
    this.root.querySelector("#btn-mute")?.addEventListener("click", () => {
      this.input.mutePressed = true;
    });
    const rotate = this.root.querySelector<HTMLElement>("#btn-rotate");
    if (rotate) {
      rotate.hidden = !document.documentElement.requestFullscreen;
      rotate.addEventListener("click", () => void this.enterLandscape());
    }
    this.root.querySelector("#btn-rotate-menu")?.addEventListener("click", () => this.showMenu());
    // Taps on the "turn your phone" screen must not skip the intro waiting behind it.
    this.root.querySelector(".rotate-screen")?.addEventListener("pointerdown", (event) => event.stopPropagation());
    this.root.querySelector("#btn-menu")?.addEventListener("click", () => this.showMenu());
    this.root.querySelector("#btn-scores")?.addEventListener("click", () =>
      this.leaderboard.open(this.level.id, rankedRig(this.rigConfig)),
    );
    this.root.querySelector("#btn-editor")?.addEventListener("click", () => this.openEditor());
    this.root.querySelector("#btn-editor-menu")?.addEventListener("click", () => this.openEditor());
    this.root.querySelector("#btn-editor-back")?.addEventListener("click", () => this.closeEditor());
    this.root.querySelector("#btn-editor-drive")?.addEventListener("click", () => this.proveRig());
    this.root.addEventListener("pointerdown", () => {
      this.introTime = null;
    });
    const bindSlider = (id: string, key: keyof RigConfig) => {
      this.root.querySelector<HTMLInputElement>(id)?.addEventListener("input", (event) => {
        const value = Number((event.target as HTMLInputElement).value);
        this.applyEditorConfig({ ...this.rigConfig, [key]: value });
      });
    };
    bindSlider("#rig-wheelbase", "wheelbase");
    bindSlider("#rig-hitch", "hitchFromRearAxle");
    bindSlider("#rig-axle", "trailerAxleLength");
    bindSlider("#rig-overhang", "trailerRearOverhang");
    bindSlider("#rig-steer", "maxSteerDeg");
    bindSlider("#rig-drawbar", "drawbarLength");
    bindSlider("#rig-dolly-trailer", "dollyTrailerLength");
    bindSlider("#rig-dolly-overhang", "dollyTrailerOverhang");
    this.root.querySelector<HTMLInputElement>("#rig-tracks")?.addEventListener("change", (event) => {
      const checked = (event.target as HTMLInputElement).checked;
      this.applyEditorConfig({ ...this.rigConfig, tireTracks: checked });
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = PRESETS.find((item) => item.id === btn.dataset.preset);
        if (!preset) return;
        this.applyEditorConfig({ ...preset.config, tireTracks: this.rigConfig.tireTracks });
      });
    });
  }

  /** Show "Kör i VR" where there is a headset; /vr also says so when there is none. */
  private async offerVr(): Promise<void> {
    const button = this.root.querySelector<HTMLButtonElement>("#btn-vr");
    const note = this.root.querySelector<HTMLElement>("#vr-note");
    if (!button || !note) return;
    const asked = new URLSearchParams(location.search).has("vr");
    const refresh = async () => {
      const supported = await VrCockpit.supported();
      button.hidden = !supported;
      note.hidden = supported || !asked;
      note.textContent = "Inget VR-headset hittades. Öppna sidan i headsetets webbläsare, eller anslut headsetet till datorn.";
    };
    button.addEventListener("click", () => void this.enterVr());
    navigator.xr?.addEventListener("devicechange", () => void refresh());
    await refresh();
  }

  private async enterVr(): Promise<void> {
    void this.audio.resume();
    try {
      await this.vr.enter(() => this.leaveVr());
    } catch (error) {
      console.warn("VR kunde inte startas", error);
      const note = this.root.querySelector<HTMLElement>("#vr-note");
      if (note) {
        note.hidden = false;
        note.textContent = "VR kunde inte startas. Kontrollera att headsetet är på och försök igen.";
      }
      return;
    }
    this.cameraModeBeforeVr = this.cameraMode;
    this.cameraMode = "cab";
    this.introTime = null;
    this.flight = null;
    this.setVrQuality(true);
    this.showVrLevels();
  }

  private leaveVr(): void {
    this.cameraMode = this.cameraModeBeforeVr;
    this.setVrQuality(false);
    this.resize();
  }

  /** A headset draws everything twice at 72+ frames per second, so shadows and mirrors get lighter. */
  private setVrQuality(vr: boolean): void {
    this.sun.shadow.mapSize.setScalar(vr ? 1024 : QUALITY[this.quality].shadowMap);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.stillShadows.clear();
    for (const target of [this.leftRT, this.rightRT]) target.setSize(vr ? 310 : 420, vr ? 500 : 680);
    this.vrFrame = 0;
  }

  private showVrLevels(): void {
    this.vr.openMenu({
      title: "Backa Lastbil 3D",
      lines: [
        "Luta höger handkontroll: styr · Höger spak: framåt / bakåt",
        "Grepp: handbroms · A/X: centrera säte och styrning · B/Y: meny",
      ],
      items: [
        ...LEVELS.map((level) => {
          const best = loadBest(level.id);
          return {
            label: `${level.id}. ${level.name}`,
            note: best ? `${formatTime(best.time)} ${starsLabel(best.stars)}` : undefined,
            run: () => void this.startLevel(level.id),
          };
        }),
        { label: "Avsluta VR", run: () => this.vr.exit() },
      ],
    });
  }

  private showVrPause(): void {
    this.vr.openMenu({
      title: "Paus",
      lines: [`Bana ${this.level.id} · ${this.level.name} · Mål: kaj ${this.level.dock.bay}`],
      items: [
        { label: "Fortsätt", run: () => this.vr.closeMenu() },
        { label: "Omstart", run: () => void this.startLevel(this.level.id) },
        {
          label: this.audio.radio.on ? "Stäng av radion" : "Sätt på radion",
          run: () => {
            this.audio.radio.switch(!this.audio.radio.on);
            this.showVrPause();
          },
        },
        { label: "Banor", run: () => this.showMenu() },
        { label: "Avsluta VR", run: () => this.vr.exit() },
      ],
    });
  }

  private updateVrStatus(): void {
    const art = Math.abs(articulation(this.rig));
    const warnAt = this.rig.rigType === "dolly" ? JACKKNIFE_WARN : semiArticulationWarn();
    const dock = evaluateDock(this.rig, this.level.dock);
    const { time, omtag, collisions } = this.score;
    if (this.collisionFlash > 0) this.vr.setStatus(`Kollision · +${PENALTY.collision} s`, true);
    else if (dock.inside) this.vr.setStatus("I läge – håll still", false);
    else if (art > warnAt) this.vr.setStatus("Ledvinkel hög", true);
    else {
      this.vr.setStatus(
        `Mål: kaj ${this.level.dock.bay}  ·  ${formatTime(time)}  ·  Omtag ${omtag}  ·  Kollisioner ${collisions}`,
        false,
      );
    }
  }

  private showMenu(): void {
    this.phase = "menu";
    this.introTime = null;
    this.flight = null;
    this.marks.group.visible = false;
    this.editorGround.visible = false;
    this.tracks.group.visible = true;
    if (this.yard) this.yard.group.visible = true;
    this.root.classList.remove("playing", "complete", "editor");
    this.root.classList.add("menu");
    mergeTruckVisual(this.truck);
    const list = this.root.querySelector("#level-list");
    if (list) {
      list.innerHTML = LEVELS.map((level) => {
        const best = loadBest(level.id);
        const bestText = best
          ? `Bästa ${formatTime(best.time)} · ${best.omtag} omtag · ${starsLabel(best.stars)}`
          : "Inget rekord ännu";
        return `<button class="level-card" data-level="${level.id}">
          <span class="level-num">Bana ${level.id}</span>
          <strong>${level.name}</strong>
          <em>${level.blurb}</em>
          <small>${bestText}</small>
          <small class="world-best"></small>
        </button>`;
      }).join("");
      list.querySelectorAll<HTMLButtonElement>("[data-level]").forEach((btn) => {
        btn.addEventListener("click", () => {
          void this.startLevel(Number(btn.dataset.level));
        });
      });
    }
    void this.leaderboard.best(rankedRig(this.rigConfig)).then((best) => {
      for (const [level, entry] of best) {
        const line = list?.querySelector(`[data-level="${level}"] .world-best`);
        if (line) line.textContent = Leaderboard.label(entry);
      }
    });
    if (this.vr.active) this.showVrLevels();
  }

  /** Fullscreen + landscape where the browser allows it (Android). Needs a tap to be granted. */
  private async enterLandscape(): Promise<void> {
    if (!IS_PHONE || !document.documentElement.requestFullscreen) return;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      }
      // Missing from TypeScript's DOM types.
      await (screen.orientation as unknown as { lock?: (to: string) => Promise<void> }).lock?.("landscape");
    } catch {
      // Refused: the "turn your phone" screen takes over in portrait.
    }
  }

  private async startLevel(id: number): Promise<void> {
    if (this.phase !== "playing" && !this.vr.active) void this.enterLandscape();
    await this.audio.resume();
    this.level = getLevel(id);
    if (!this.yard || this.yardLevelId !== this.level.id || this.yardQuality !== this.quality) {
      if (this.yard) {
        this.scene.remove(this.yard.group);
        this.stillShadows.clear();
        disposeYard(this.yard);
      }
      this.yard = buildYard(this.level, QUALITY[this.quality]);
      this.yardLevelId = this.level.id;
      this.yardQuality = this.quality;
      this.scene.add(this.yard.group);
    }
    // Shift long rigs forward so the trailer never spawns through concrete walls.
    this.run = new Run(this.level, this.rigConfig.rigType);
    this.collisionFlash = 0;
    this.distance = 0;
    this.lookYaw = 0;
    this.drivetrain.reset();
    this.birdDistance = 0;
    this.introTime = this.vr.active ? null : 0;
    this.introControlsHeld = true;
    this.flight = null;
    this.phase = "playing";
    this.tracks.reset();
    this.tracks.group.visible = true;
    this.marks.group.visible = false;
    this.editorGround.visible = false;
    if (this.yard) this.yard.group.visible = true;
    this.root.classList.remove("menu", "complete", "editor");
    this.root.classList.add("playing");
    if (this.vr.active) {
      this.vr.closeMenu();
      this.vr.fadeIn();
      this.vrFrame = 0;
    }
    // Not done while editing, where every step of a slider builds a new truck.
    mergeTruckVisual(this.truck);
    this.truck.cabInterior.visible = true;
    const initialDock = evaluateDock(this.rig, this.level.dock);
    updateTruckVisual(this.truck, this.rig, 0, false, initialDock);
  }

  private openEditor(): void {
    this.editorReturn = this.phase === "playing" || this.phase === "complete" ? "playing" : "menu";
    this.phase = "editor";
    this.introTime = null;
    this.flight = null;
    this.root.classList.remove("menu", "playing", "complete");
    this.root.classList.add("editor");
    if (this.yard) this.yard.group.visible = false;
    this.editorGround.visible = true;
    this.marks.group.visible = true;
    this.tracks.group.visible = false;
    this.rig = createRig(0, 0, 0, 0, this.rigConfig.rigType);
    this.rebuildTruck();
    this.syncEditorUi();
    this.marks.rebuild(this.rigConfig);
    updateTruckVisual(this.truck, this.rig, 0, false);
  }

  private closeEditor(): void {
    this.marks.group.visible = false;
    this.editorGround.visible = false;
    this.tracks.group.visible = true;
    if (this.yard) this.yard.group.visible = true;
    if (this.editorReturn === "playing") void this.startLevel(this.level.id);
    else this.showMenu();
  }

  private proveRig(): void {
    this.marks.group.visible = false;
    this.editorGround.visible = false;
    this.tracks.group.visible = true;
    if (this.yard) this.yard.group.visible = true;
    void this.startLevel(this.level.id || 1);
  }

  private rebuildTruck(): void {
    this.scene.remove(this.truck.root);
    disposeTruckVisual(this.truck);
    this.truck = createTruckVisual();
    applyCabReflections(this.truck.cabInterior, this.cabEnv, this.cabEnvTurn);
    this.scene.add(this.truck.root);
  }

  private applyEditorConfig(next: RigConfig): void {
    this.rigConfig = applyRigConfig(next);
    saveRigConfig(this.rigConfig);
    this.tracks.enabled = this.rigConfig.tireTracks;
    this.rebuildTruck();
    this.rig = createRig(0, 0, 0, 0, this.rigConfig.rigType);
    updateTruckVisual(this.truck, this.rig, 0, false);
    this.marks.rebuild(this.rigConfig);
    this.syncEditorUi();
  }

  private syncEditorUi(): void {
    setInput("#rig-wheelbase", this.rigConfig.wheelbase);
    setInput("#rig-hitch", this.rigConfig.hitchFromRearAxle);
    setInput("#rig-axle", this.rigConfig.trailerAxleLength);
    setInput("#rig-overhang", this.rigConfig.trailerRearOverhang);
    setInput("#rig-steer", this.rigConfig.maxSteerDeg);
    setInput("#rig-drawbar", this.rigConfig.drawbarLength);
    setInput("#rig-dolly-trailer", this.rigConfig.dollyTrailerLength);
    setInput("#rig-dolly-overhang", this.rigConfig.dollyTrailerOverhang);
    setText("#val-wheelbase", `${this.rigConfig.wheelbase.toFixed(2)} m`);
    setText("#val-hitch", `${this.rigConfig.hitchFromRearAxle.toFixed(2)} m`);
    setText("#val-axle", `${this.rigConfig.trailerAxleLength.toFixed(2)} m`);
    setText("#val-overhang", `${this.rigConfig.trailerRearOverhang.toFixed(2)} m`);
    setText("#val-steer", `${this.rigConfig.maxSteerDeg.toFixed(0)}°`);
    setText("#val-drawbar", `${this.rigConfig.drawbarLength.toFixed(2)} m`);
    setText("#val-dolly-trailer", `${this.rigConfig.dollyTrailerLength.toFixed(2)} m`);
    setText("#val-dolly-overhang", `${this.rigConfig.dollyTrailerOverhang.toFixed(2)} m`);
    const tracks = this.root.querySelector<HTMLInputElement>("#rig-tracks");
    if (tracks) tracks.checked = this.rigConfig.tireTracks;
    this.root.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
      const preset = PRESETS.find((item) => item.id === btn.dataset.preset);
      btn.classList.toggle("selected", preset?.config.rigType === this.rigConfig.rigType);
    });
    this.root.classList.toggle("dolly-mode", this.rigConfig.rigType === "dolly");
  }

  private buildEditorGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 64),
      new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.92 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -4;
    ground.receiveShadow = true;
    this.editorGround.add(ground);
    const grid = new THREE.GridHelper(56, 56, 0x5c6d7e, 0x353f4a);
    grid.position.set(0, 0.01, -4);
    this.editorGround.add(grid);
    this.editorGround.visible = false;
    this.marks.group.visible = false;
  }

  private frame(): void {
    const now = performance.now();
    const elapsed = (now - this.lastFrame) / 1000;
    const dt = Math.min(0.05, elapsed);
    this.lastFrame = now;
    const input = this.input.sample({ speed: this.rig.speed });
    if (this.vr.active) {
      this.vr.sample(input, this.rig.speed);
      if (this.vr.menuPressed && this.phase === "playing") {
        if (this.vr.menuOpen) this.vr.closeMenu();
        else this.showVrPause();
      }
    }

    if (input.muteToggle) {
      this.muted = !this.muted;
      this.audio.setMuted(this.muted);
      saveMute(this.muted);
    }

    if (input.radioToggle) this.audio.radio.switch(!this.audio.radio.on);

    // A phone held upright shows "turn your phone" instead; the level waits behind it.
    const upright =
      this.phase === "playing" && IS_PHONE && window.innerHeight > window.innerWidth && !this.vr.active;
    this.root.classList.toggle("rotate", upright);
    const waiting = upright || (this.vr.active && this.vr.menuOpen);
    if (this.phase === "playing" && !waiting) {
      if (input.cameraToggle) {
        this.cameraMode = this.cameraMode === "cab" ? "bird" : "cab";
        saveCameraMode(this.cameraMode);
        this.flyCamera();
        this.introTime = null;
      }
      if (input.restart) void this.startLevel(this.level.id);
      if (this.flight?.advance(Math.min(0.1, elapsed))) this.flight = null;
      this.updateIntro(elapsed, input);
      this.updateBirdView(dt, input.look);
      this.updatePlay(dt, input);
    }

    if (this.yard) {
      this.yard.marker.visible =
        this.phase === "playing" && (this.introTime !== null || this.cameraMode === "bird" || this.vr.active);
      this.yard.marker.position.y = 6.2 + Math.sin(now * 0.004) * 0.6;
      this.yard.marker.rotation.y = now * 0.001;
    }

    if (input.gamepadConnected !== this.lastGamepadConnected) {
      this.lastGamepadConnected = input.gamepadConnected;
      this.root.classList.toggle("gamepad", input.gamepadConnected);
    }
    const bird = this.cameraMode === "bird";
    setText(
      ".hint",
      input.gamepadConnected
        ? `Handkontroll: LS styr · RT gas · LT broms/back · B/LB växel · A handbroms · RS ${bird ? "rotera vy" : "titta"} · Y kamera · Select omstart`
        : bird
          ? "W/S gas · A/D styr · C kamera · Dra: rotera · Scroll: zooma · Dubbelklick: återställ · R omstart"
          : "W/S gas · A/D styr · C kamera · Q/E titta · Space broms · N radio · R omstart · Handkontroll stöds",
    );

    this.updateCameras(dt, input.look);
    surfaceUniforms.time.value = (now / 1000) % 3600;
    if (this.fallingLeaves.mesh.visible) {
      const eye = this.vr.active ? this.truck.tractor.position : this.activeCamera().position;
      this.fallingLeaves.update(now / 1000, eye);
    }
    this.watchSpeed(elapsed);
    if (this.vr.active) {
      this.vr.update(dt, this.rig);
      this.updateVrStatus();
      this.renderVr();
    } else {
      this.render();
    }
    this.updateHud();
    this.audio.update(dt, {
      rpm: this.drivetrain.rpm,
      load: this.drivetrain.load,
      speed: this.rig.speed,
      reversing: this.rig.gear === "R" && this.rig.speed < -0.05,
      braking: this.braking,
      inCab: this.insideCab(),
      playing: this.phase === "playing",
      radio: this.phase === "playing" || this.phase === "complete",
    });
  }

  private updateIntro(elapsed: number, input: ReturnType<Input["sample"]>): void {
    if (this.introTime === null) return;
    // Clamp long hitches (level build, background tab) so the dock shot is never skipped.
    this.introTime += Math.min(0.25, elapsed);
    const driving = input.throttle > 0.05 || input.brake > 0.05 || Math.abs(input.steer) > 0.05 || input.handbrake;
    if (!driving) this.introControlsHeld = false;
    if (driving && this.introControlsHeld) {
      // Restarted with the throttle down: stand still until it is let go.
      input.throttle = input.brake = input.steer = 0;
      input.handbrake = input.wantForward = input.wantReverse = false;
    }
    if (driving && !this.introControlsHeld) {
      this.introTime = null;
    } else if (this.introTime >= INTRO_HOLD + INTRO_PAN) {
      this.introTime = null;
      if (this.cameraMode === "cab") this.startFlight("window");
    }
  }

  /** Fly to the view that cameraMode was just switched to. */
  private flyCamera(): void {
    const toCab = this.cameraMode === "cab";
    if (this.flight) this.flight.reverse(toCab);
    else if (toCab) this.startFlight("window");
    // During the level intro the camera is still outside, so there is no cab to leave.
    else if (this.introTime === null) this.startFlight("windshield");
  }

  private startFlight(route: FlightRoute): void {
    // Use the window facing the overhead camera, or the driver's when it is straight behind.
    const left = headingRight(this.rig.heading);
    const lateral =
      (this.birdCam.position.x - this.rig.x) * left.x + (this.birdCam.position.z - this.rig.z) * left.z;
    this.flight = new CabFlight(route, route === "window", lateral < -2 ? -1 : 1);
  }

  private get rig(): RigState {
    return this.run.rig;
  }

  private set rig(rig: RigState) {
    this.run.rig = rig;
  }

  private get score(): ScoreState {
    return this.run.score;
  }

  private updatePlay(dt: number, input: ReturnType<Input["sample"]>): void {
    if (!this.yard) return;
    // In VR a hand is never perfectly straight, so steering alone does not start the clock.
    const steering = Math.abs(input.steer) > 0.05 && !this.vr.active;
    const movingInput = input.throttle > 0.05 || input.brake > 0.05 || steering || input.handbrake;
    const from = this.rig;
    const { hit, blocked, dock } = this.run.step(input, dt, movingInput);
    if (hit) {
      this.audio.collision();
      this.vr.buzz(0.8, 180);
    }
    if (blocked) this.collisionFlash = 0.45;
    else {
      this.distance += Math.hypot(this.rig.x - from.x, this.rig.z - from.z);
      if (Math.abs(this.rig.speed) > 0.05) this.tracks.stamp(this.rig);
    }
    this.collisionFlash = Math.max(0, this.collisionFlash - dt);

    updateDockZone(this.yard, dock);
    if (this.run.finished) this.completeLevel();

    // Selecting the opposite gear while rolling brakes first, see integrateRig.
    const opposing = this.rig.gear === "D" ? this.rig.speed < -0.05 : this.rig.speed > 0.05;
    const braking = input.brake > 0.05 || input.handbrake || (opposing && input.throttle > 0.03);
    this.braking = braking;
    this.drivetrain.update(dt, this.rig.speed, this.rig.gear, braking ? 0 : input.throttle);
    updateTruckVisual(this.truck, this.rig, this.distance, braking, dock, this.drivetrain.rpm);
  }

  private showVrResult(stars: number, note = ""): void {
    const { time, omtag, collisions } = this.score;
    const last = this.level.id >= LEVELS.length;
    const run = this.run;
    const rig = rankedRig(this.rigConfig);
    const { name } = this.leaderboard;
    // There is no keyboard in the headset, so the name has to have been written on the page before.
    const save = rig && name && !note && run.recording() !== null;
    this.vr.openMenu({
      title: `I kaj!  ${starsLabel(stars)}`,
      lines: [`Tid ${formatTime(time)} · Omtag ${omtag} · Kollisioner ${collisions}`, ...(note ? [note] : [])],
      items: [
        { label: last ? "Till bana 1" : "Nästa bana", run: () => void this.startLevel(last ? 1 : this.level.id + 1) },
        { label: "Kör igen", run: () => void this.startLevel(this.level.id) },
        ...(save
          ? [
              {
                label: `Spara på topplistan som ${name}`,
                run: () => {
                  this.showVrResult(stars, "Sparar …");
                  void this.leaderboard.saveInVr(run, rig).then((verdict) => {
                    if (this.vr.active && this.phase === "complete" && this.run === run) this.showVrResult(stars, verdict);
                  });
                },
              },
            ]
          : []),
        { label: "Banor", run: () => this.showMenu() },
        { label: "Avsluta VR", run: () => this.vr.exit() },
      ],
    });
  }

  private completeLevel(): void {
    this.phase = "complete";
    this.flight = null;
    this.root.classList.remove("playing");
    this.root.classList.add("complete");
    const stars = this.run.stars;
    const best = saveBest(this.level.id, {
      time: this.score.time,
      omtag: this.score.omtag,
      collisions: this.score.collisions,
      stars,
    });
    this.audio.success();
    if (this.vr.active) this.showVrResult(stars);
    const panel = this.root.querySelector("#complete-panel");
    if (panel) {
      const { omtag, collisions } = this.score;
      const added = [
        omtag ? `${omtag * PENALTY.omtag} s för omtag` : "",
        collisions ? `${collisions * PENALTY.collision} s för kollisioner` : "",
      ].filter(Boolean);
      panel.innerHTML = `
        <p class="eyebrow">Lastkaj ${this.level.dock.bay}</p>
        <h2>${this.level.name}</h2>
        <div class="stars">${starsLabel(stars)}</div>
        <dl>
          <div><dt>Tid</dt><dd>${formatTime(this.score.time)}</dd></div>
          <div><dt>Omtag</dt><dd>${this.score.omtag}</dd></div>
          <div><dt>Kollisioner</dt><dd>${this.score.collisions}</dd></div>
        </dl>
        ${added.length ? `<p class="best">Körtid ${formatTime(this.run.driven)} + ${added.join(" + ")}</p>` : ""}
        <p class="best">Personbästa: ${formatTime(best.time)} · ${best.omtag} omtag</p>
        <div class="complete-actions">
          <button id="btn-again-live">Kör igen</button>
          <button id="btn-next-live">${this.level.id < LEVELS.length ? "Nästa bana" : "Till bana 1"}</button>
          <button id="btn-menu-live" class="ghost">Banor</button>
        </div>
      `;
      panel.querySelector("#btn-again-live")?.addEventListener("click", () => void this.startLevel(this.level.id));
      panel.querySelector("#btn-next-live")?.addEventListener("click", () => {
        const next = this.level.id < LEVELS.length ? this.level.id + 1 : 1;
        void this.startLevel(next);
      });
      panel.querySelector("#btn-menu-live")?.addEventListener("click", () => this.showMenu());
      this.leaderboard.mountResult(panel as HTMLElement, this.run, rankedRig(this.rigConfig));
    }
  }

  private updateCameras(dt: number, look: number): void {
    const targetLook = this.cameraMode === "cab" ? clamp(look, -1, 1) * 0.95 : 0;
    this.lookYaw = damp(this.lookYaw, targetLook, 8, dt);

    // Centered panoramic Scania cab perspective matching luxury cockpit framing.
    // lookAt keeps a right-handed camera (det > 0); interior +X is driver-left.
    const eyeF = TRACTOR.wheelbase - 0.49;
    const lateral = 0;
    // Local +X is driver-left, so looking right (+) turns towards a smaller heading.
    const yaw = this.rig.heading - this.lookYaw;
    const cabX = this.rig.x + Math.sin(this.rig.heading) * eyeF + Math.cos(this.rig.heading) * lateral;
    const cabZ = this.rig.z + Math.cos(this.rig.heading) * eyeF - Math.sin(this.rig.heading) * lateral;
    this.cabCam.matrixAutoUpdate = true;
    this.cabCam.matrixWorldAutoUpdate = true;
    this.cabCam.up.set(0, 1, 0);
    this.cabCam.position.set(cabX, 2.26, cabZ);
    // Gentle downward tilt (~9.2°) frames full panoramic windshield above + full luxury cockpit below.
    this.cabCam.lookAt(
      cabX + Math.sin(yaw) * 14,
      -0.02,
      cabZ + Math.cos(yaw) * 14,
    );

    const outdoors = this.phase !== "editor";
    this.sky.visible = outdoors;
    this.fallingLeaves.mesh.visible = outdoors;
    this.scene.fog = outdoors ? this.mist : null;

    this.cabEnvTurn.y = this.rig.heading;
    this.fitBirdCam(dt);
    this.updateCineCam();

    // sideSign: -1 left / +1 right in placeMirrorCam yaw math. Local +X is driver-left
    // (headingRight), so left cam uses sideSign -1 to splay outward along +X.
    this.placeMirrorCam(this.leftMirrorCam, this.truck.leftMirrorAnchor, -1);
    this.placeMirrorCam(this.rightMirrorCam, this.truck.rightMirrorAnchor, 1);
    this.publishMirrorProbe();

    const flying = this.phase === "playing" && this.flight !== null;
    this.truck.cabInterior.visible = flying || this.insideCab();
    for (const blind of this.truck.windowBlinds) blind.visible = !flying;

    if (this.phase === "editor") {
      const w = this.root.clientWidth || 1;
      const h = this.root.clientHeight || 1;
      const aspect = w / h;
      const noseZ = TRACTOR.wheelbase + TRACTOR.frontOverhang;
      const rearZ =
        this.rigConfig.rigType === "dolly"
          ? TRACTOR.hitchOffset -
            this.rigConfig.drawbarLength -
            this.rigConfig.dollyTrailerLength -
            this.rigConfig.dollyTrailerOverhang
          : TRACTOR.hitchOffset -
            this.rigConfig.trailerAxleLength -
            this.rigConfig.trailerRearOverhang;
      const rigLen = Math.max(10, noseZ - rearZ);
      const midZ = (rearZ + noseZ) * 0.5;

      // Keep rig cleanly centered in the open canvas area beside the right-hand editor card (desktop)
      // or above the bottom drawer (mobile), with pure perpendicular side-elevation alignment.
      const panelFrac = w > 900 ? Math.min(0.36, 405 / w) : 0;
      const halfW = Math.max(8.5, (rigLen + 3.4) / (2 * (1 - panelFrac)));
      const halfH = Math.max(4.6, halfW / aspect);
      const finalHalfW = halfH * aspect;

      this.sideCam.left = -finalHalfW;
      this.sideCam.right = finalHalfW;
      this.sideCam.top = halfH;
      this.sideCam.bottom = -halfH;
      this.sideCam.updateProjectionMatrix();

      const zShift = panelFrac * finalHalfW;
      const yBase = w > 900 ? 2.15 : 0.65;
      this.sideCam.position.set(-22, yBase + 0.12, midZ + zShift);
      this.sideCam.lookAt(0, yBase, midZ + zShift);
    }
  }

  private insideCab(): boolean {
    if (this.vr.active) return true;
    if (this.phase !== "playing" || this.introTime !== null) return false;
    return this.flight ? this.flight.inside : this.cameraMode === "cab";
  }

  private updateBirdView(dt: number, look: number): void {
    const gesture = this.input.takeCameraGesture();
    if (this.cameraMode !== "bird" || this.introTime !== null) return;
    if (gesture.reset) this.resetBirdView();
    // Q/E and the right stick set `look`; a drag also feeds it, but the drag itself is exact.
    const turn = gesture.dx !== 0 ? gesture.dx * 0.006 : this.input.lookHeld ? look * dt * 1.4 : 0;
    if (turn !== 0 || gesture.dy !== 0 || gesture.zoom !== 1) {
      this.adjustBirdView({
        yaw: this.birdView.yaw + turn,
        tilt: this.birdView.tilt + gesture.dy * 0.005,
        zoom: this.birdView.zoom * gesture.zoom,
      });
    }
  }

  private adjustBirdView(change: Partial<BirdView>): void {
    const view = { ...this.birdView, ...change };
    view.tilt = clamp(view.tilt, BIRD_TILT.min, BIRD_TILT.max);
    view.zoom = clamp(view.zoom, BIRD_ZOOM.min, BIRD_ZOOM.max);
    this.birdView = view;
    saveBirdView(view);
  }

  private resetBirdView(): void {
    // Unwind whole turns so the camera takes the short way back.
    this.birdNow.yaw = wrapAngle(this.birdNow.yaw);
    this.adjustBirdView(BIRD_DEFAULT);
  }

  /** Overhead camera that keeps the whole rig and the dock in the part of the screen the HUD leaves free. */
  private fitBirdCam(dt: number): void {
    const w = this.root.clientWidth || 1;
    const h = this.root.clientHeight || 1;
    const nose = tractorCenter(this.rig);
    const fwd = headingForward(this.rig.heading);
    const rear = trailerRear(this.rig);
    const out = headingForward(this.level.dock.heading);
    const points = [
      [nose.x + fwd.x * 3.5, nose.z + fwd.z * 3.5],
      [this.rig.x, this.rig.z],
      [rear.x, rear.z],
      [this.level.dock.x - out.x * 2, this.level.dock.z - out.z * 2],
    ].map(([x, z]) => new THREE.Vector3(x, 0.5, z));

    const ease = this.birdDistance === 0 ? 1 : 1 - Math.exp(-12 * dt);
    for (const key of ["yaw", "tilt", "zoom"] as const) {
      this.birdNow[key] += (this.birdView[key] - this.birdNow[key]) * ease;
    }
    const zoom = this.birdNow.zoom;
    const dir = birdDirection(this.birdNow);
    const right = new THREE.Vector3(-Math.cos(this.birdNow.yaw), 0, -Math.sin(this.birdNow.yaw));
    const up = new THREE.Vector3().crossVectors(dir, right);
    const a = points.map((p) => p.dot(right));
    const b = points.map((p) => p.dot(up));
    const g = points.map((p) => p.dot(dir));
    const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) * 0.5;
    const half = (v: number[]) => (Math.max(...v) - Math.min(...v)) * 0.5;

    const touch = this.input.isTouch;
    const hudBottom = (this.root.querySelector<HTMLElement>(".hud-top")?.offsetHeight ?? 0) + 40;
    const bottomReserve = touch && h > w ? 230 : 105;
    const yTop = 1 - (2 * hudBottom) / h;
    const yBottom = -1 + (2 * bottomReserve) / h;
    const xLimit = touch && w > h ? 0.62 : 0.86;
    const tanV = Math.tan((this.birdCam.fov * Math.PI) / 360);
    const tanH = tanV * (w / h);
    const depth = Math.max(...g) - mid(g);
    const distance = clamp(
      depth + 2 + Math.max(half(a) / (tanH * xLimit), half(b) / (tanV * Math.max(0.25, (yTop - yBottom) * 0.5))),
      26,
      125,
    );
    const focus = new THREE.Vector3()
      .addScaledVector(right, mid(a))
      .addScaledVector(up, mid(b))
      .addScaledVector(dir, mid(g));
    // Zooming in moves the focus from "rig and dock" to the rig itself.
    const rigMiddle = points[0].clone().add(points[2]).multiplyScalar(0.5);
    focus.lerp(rigMiddle, clamp((1 - zoom) * 2.2, 0, 1));

    const k = this.birdDistance === 0 ? 1 : 1 - Math.exp(-2.5 * dt);
    this.birdFocus.lerp(focus, k);
    this.birdDistance += (distance - this.birdDistance) * k;
    const range = Math.min(170, this.birdDistance * zoom);
    // Aim off-centre so the subject lands in the middle of the area the HUD leaves free.
    const aim = this.birdFocus.clone().addScaledVector(up, -((yTop + yBottom) * 0.5) * range * tanV);
    this.birdCam.position.copy(aim).addScaledVector(dir, range);
    this.birdCam.lookAt(aim);
  }

  /** Behind the menu: the rig in the evening sun, seen from low down and slowly drifting. */
  private updateMenuCam(): void {
    const w = this.root.clientWidth || 1;
    const h = this.root.clientHeight || 1;
    const fwd = headingForward(this.rig.heading);
    const middle = trailerRear(this.rig);
    const nose = new THREE.Vector3(this.rig.x + fwd.x * 3, 1.9, this.rig.z + fwd.z * 3);
    const angle = this.rig.heading + 0.72 + Math.sin(performance.now() * 0.00009) * 0.2;
    const range = w > h ? 15 : 20;
    const { minX, maxX, minZ, maxZ } = this.level.bounds;
    const cam = this.cineCam;
    cam.position.set(
      clamp(nose.x + Math.sin(angle) * range, minX + 1, maxX - 1),
      1.75,
      clamp(nose.z + Math.cos(angle) * range, minZ + 1, maxZ - 1),
    );
    const target = nose.lerp(new THREE.Vector3(middle.x, 1.9, middle.z), 0.3);
    // The menu covers the right part of a wide screen.
    const view = target.clone().sub(cam.position);
    if (w > 900 && w > h) target.add(new THREE.Vector3(-view.z, 0, view.x).normalize().multiplyScalar(view.length() * 0.15));
    else target.y -= view.length() * 0.12;
    cam.lookAt(target);
    this.setCineFov(w > h ? 42 : 55);
  }

  private updateCineCam(): void {
    if (this.phase === "menu") {
      this.updateMenuCam();
      return;
    }
    const cam = this.cineCam;
    const dock = this.level.dock;
    const out = headingForward(dock.heading);
    if (this.phase === "complete") {
      // Slow swing in front of the docked rig.
      const angle = dock.heading - 0.75 + Math.sin(performance.now() * 0.00025) * 0.35;
      cam.position.set(dock.x + out.x * 9 + Math.sin(angle) * 23, 11, dock.z + out.z * 9 + Math.cos(angle) * 23);
      cam.lookAt(dock.x + out.x * 9, 1, dock.z + out.z * 9);
      this.setCineFov(50);
      return;
    }
    if (this.flight) {
      const zoom = this.flight.apply(cam, this.truck.tractor, this.birdCam, this.cabCam);
      this.setCineFov(this.birdCam.fov + (this.cabCam.fov - this.birdCam.fov) * zoom);
      return;
    }
    if (this.introTime === null) return;

    const target = new THREE.Vector3(dock.x + out.x * 5, 1, dock.z + out.z * 5);
    cam.position.copy(target).addScaledVector(BIRD_DIR, 34 - Math.min(this.introTime, INTRO_HOLD) * 2);
    cam.lookAt(target);
    const pan = smooth((this.introTime - INTRO_HOLD) / INTRO_PAN);
    cam.position.lerp(this.birdCam.position, pan);
    cam.quaternion.slerp(this.birdCam.quaternion, pan);
    this.setCineFov(this.birdCam.fov);
  }

  private setCineFov(fov: number): void {
    this.cineCam.fov = fov;
    this.cineCam.aspect = this.birdCam.aspect;
    this.cineCam.updateProjectionMatrix();
  }

  private placeMirrorCam(cam: THREE.PerspectiveCamera, anchor: THREE.Object3D, side: number): void {
    const world = new THREE.Vector3();
    anchor.getWorldPosition(world);
    cam.position.copy(world);
    // Rigid with the cab: aim rearward from tractor heading (not trailer articulation).
    // side: -1 = driver-left mirror, +1 = driver-right. Lateral offset uses headingRight
    // (local +X = driver-left); with side=-1 the 0.22 rad yaw dominates and looks outward
    // along driver-left from a camera mounted at local +X.
    const heading = this.rig.heading;
    const backYaw = heading + Math.PI + side * 0.22;
    const lateral = headingRight(heading);
    cam.lookAt(
      world.x + Math.sin(backYaw) * 14 + lateral.x * side * 1.35,
      0.55,
      world.z + Math.cos(backYaw) * 14 + lateral.z * side * 1.35,
    );
  }

  /** Expose mirror geometry for scripts/verify-mirrors-and-gamepad.mjs */
  private publishMirrorProbe(): void {
    const heading = this.rig.heading;
    const forward = headingForward(heading);
    // Local +X after tractor yaw = driver-left (cab / Hyttvy convention).
    const driverLeft = headingRight(heading);
    const left = this.leftMirrorCam.position;
    const right = this.rightMirrorCam.position;
    const originX = this.rig.x;
    const originZ = this.rig.z;
    const leftLateral = (left.x - originX) * driverLeft.x + (left.z - originZ) * driverLeft.z;
    const rightLateral = (right.x - originX) * driverLeft.x + (right.z - originZ) * driverLeft.z;
    const leftAlong = (left.x - originX) * forward.x + (left.z - originZ) * forward.z;
    const rightAlong = (right.x - originX) * forward.x + (right.z - originZ) * forward.z;

    const leftDir = new THREE.Vector3();
    const rightDir = new THREE.Vector3();
    this.leftMirrorCam.getWorldDirection(leftDir);
    this.rightMirrorCam.getWorldDirection(rightDir);
    const leftLookLateral = leftDir.x * driverLeft.x + leftDir.z * driverLeft.z;
    const rightLookLateral = rightDir.x * driverLeft.x + rightDir.z * driverLeft.z;

    const probe = {
      heading,
      leftCam: { x: left.x, y: left.y, z: left.z },
      rightCam: { x: right.x, y: right.y, z: right.z },
      leftLateral,
      rightLateral,
      leftAlong,
      rightAlong,
      leftLookLateral,
      rightLookLateral,
      // Left housing must sit on driver-left (+lateral); right on driver-right (−lateral).
      leftOnDriverLeft: leftLateral > 0.5,
      rightOnDriverRight: rightLateral < -0.5,
      // Each cam should look somewhat outward along its own side (not across the cab).
      leftLooksOutward: leftLookLateral > 0,
      rightLooksOutward: rightLookLateral < 0,
      ok:
        leftLateral > 0.5 &&
        rightLateral < -0.5 &&
        leftLookLateral > 0 &&
        rightLookLateral < 0,
    };
    (window as unknown as { __mirrorProbe?: typeof probe }).__mirrorProbe = probe;
  }

  /** Shadows only change when the truck moves; the rest of the world is drawn once. */
  private updateShadows(): void {
    const outdoors = this.phase !== "editor";
    if (outdoors && !this.stillShadows.ready && this.yard) {
      this.stillShadows.draw(this.renderer, this.yard.group, [this.truck.root, this.vr.cab, this.editorGround]);
      this.shadowPose = "";
    }
    this.stillShadows.show(outdoors);
    const { x, z, heading, trailerHeading, dollyHeading, steer } = this.rig;
    const pose = [outdoors, this.truck.root.uuid, this.truck.merged, this.distance, x, z, heading, trailerHeading, dollyHeading, steer].join();
    if (pose === this.shadowPose) return;
    this.shadowPose = pose;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private renderVr(): void {
    const { renderer, truck, vr } = this;
    this.updateShadows();

    // One mirror per frame. They are ordinary renders, so the headset's stereo camera is set aside.
    const left = this.vrFrame % 2 === 0;
    const headset = renderer.getRenderTarget();
    renderer.xr.enabled = false;
    truck.cabInterior.visible = false;
    truck.sideMirrors.visible = false;
    vr.cab.visible = false;
    renderer.setRenderTarget(left ? this.leftRT : this.rightRT);
    renderer.render(this.scene, left ? this.leftMirrorCam : this.rightMirrorCam);
    renderer.setRenderTarget(headset);
    renderer.xr.enabled = true;
    truck.cabInterior.visible = true;
    vr.cab.visible = true;

    truck.cabShell.visible = false;
    renderer.render(this.scene, vr.camera);
    truck.cabShell.visible = true;
    truck.sideMirrors.visible = true;
    this.vrFrame += 1;
  }

  private render(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    this.updateShadows();
    const showMirrors =
      this.phase === "playing" && this.cameraMode === "cab" && this.introTime === null && !this.flight;

    if (showMirrors) {
      this.truck.cabInterior.visible = false;
      this.mirrorTurn += 1;
      const both = !QUALITY[this.quality].mirrorsTakeTurns;
      if (both || this.mirrorTurn % 2 === 0) {
        this.renderer.setRenderTarget(this.leftRT);
        this.renderer.render(this.scene, this.leftMirrorCam);
      }
      if (both || this.mirrorTurn % 2 === 1) {
        this.renderer.setRenderTarget(this.rightRT);
        this.renderer.render(this.scene, this.rightMirrorCam);
      }
      this.renderer.setRenderTarget(null);
      this.truck.cabInterior.visible = true;
    }

    const cam = this.activeCamera();
    const settings = QUALITY[this.quality];
    if (cam instanceof THREE.PerspectiveCamera) this.renderReflection(cam, settings);

    // Hide opaque exterior cab shell so the interior panoramic windshield reads correctly.
    const hideShell = this.insideCab();
    if (hideShell) this.truck.cabShell.visible = false;
    this.renderer.autoClear = true;
    if (settings.post && cam instanceof THREE.PerspectiveCamera) {
      this.lens.render(this.scene, cam, this.lensSettings(cam), surfaceUniforms.time.value);
    } else {
      this.renderer.render(this.scene, cam);
    }
    surfaceUniforms.reflectionOn.value = 0;
    if (hideShell) this.truck.cabShell.visible = true;

    if (showMirrors) {
      this.layoutMirrors(w, h);
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.overlayScene, this.overlayCam);
      this.renderer.autoClear = true;
    }
  }

  private activeCamera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    if (this.phase === "editor") return this.sideCam;
    if (this.phase !== "playing" || this.introTime !== null || this.flight !== null) return this.cineCam;
    return this.cameraMode === "bird" ? this.birdCam : this.cabCam;
  }

  /** Puddles show the world from below; what lies on the ground would be in the way. */
  private renderReflection(cam: THREE.PerspectiveCamera, { reflections, reflectionEvery }: QualitySettings): void {
    if (!this.yard) return;
    surfaceUniforms.reflectionOn.value = 1;
    if (this.puddles.stillGood(cam, reflectionEvery)) return;
    surfaceUniforms.reflectionOn.value = 0;
    const hidden = [...this.yard.ground, this.yard.marker, this.truck.cabInterior, this.tracks.group].filter((o) => o.visible);
    for (const object of hidden) object.visible = false;
    cam.updateMatrixWorld();
    this.puddles.render(this.renderer, this.scene, cam, reflections);
    for (const object of hidden) object.visible = true;
    surfaceUniforms.reflection.value = this.puddles.target.texture;
    surfaceUniforms.reflectionMatrix.value.copy(this.puddles.matrix);
    surfaceUniforms.reflectionOn.value = 1;
  }

  /** Shallow focus where the picture is for looking at; everything is sharp while driving. */
  private lensSettings(cam: THREE.PerspectiveCamera): LensSettings {
    if (this.phase === "menu") {
      const fwd = headingForward(this.rig.heading);
      return { focus: cam.position.distanceTo(new THREE.Vector3(this.rig.x + fwd.x * 3.5, 1.7, this.rig.z + fwd.z * 3.5)), blur: 0.95 };
    }
    if (this.phase === "complete") {
      const out = headingForward(this.level.dock.heading);
      const focus = cam.position.distanceTo(new THREE.Vector3(this.level.dock.x + out.x * 9, 1, this.level.dock.z + out.z * 9));
      return { focus, blur: 0.55 };
    }
    return { focus: null, blur: 0 };
  }

  private layoutMirrors(w: number, h: number): void {
    // Real truck side mirrors are portrait (taller than wide). Glass / RT / camera share
    // the same aspect so the mirror image is never stretched.
    const glassAspect = 0.62; // must match PerspectiveCamera + WebGLRenderTarget
    const narrow = w < 700;
    const short = h < 520;
    const captionReservePx = 18;

    const rootRect = this.root.getBoundingClientRect();
    const hudTopEl = this.root.querySelector<HTMLElement>(".hud-top");
    const hudVisible = Boolean(hudTopEl) && !this.hud.classList.contains("hidden");
    const hudRect = hudVisible ? hudTopEl!.getBoundingClientRect() : null;
    const hudBottomPx = hudRect ? Math.max(0, hudRect.bottom - rootRect.top) : 8;
    const hudLeftPx = hudRect ? Math.max(0, hudRect.left - rootRect.left) : w * 0.5;
    const hudRightPx = hudRect ? Math.min(w, hudRect.right - rootRect.left) : w * 0.5;
    const sideGutterPx = Math.min(hudLeftPx, w - hudRightPx);

    // Target large housings; height budget is the usual limiter on short landscape.
    let mirrorWPx = Math.min(narrow ? w * 0.28 : w * 0.18, narrow ? 168 : 280);
    // Flank a compact centered HUD when side gutters fit the housings (desktop + landscape).
    const canFlank = Boolean(hudRect) && sideGutterPx >= Math.min(mirrorWPx, 96) + 8;
    if (canFlank) {
      mirrorWPx = Math.min(mirrorWPx, sideGutterPx - 8);
    }
    let mirrorHPx = mirrorWPx / glassAspect;

    // Flanking: mirrors share the HUD's vertical band but sit in free side gutters.
    // Stacked (full-width HUD): entire glass + labels go below the HUD bar.
    const topClearPx = canFlank ? captionReservePx + 4 : hudBottomPx + 4 + captionReservePx;
    const bottomClearPx = short ? h * (this.input.isTouch ? 0.38 : 0.3) : narrow ? h * 0.24 : h * 0.12;
    const availHPx = Math.max(72, h - topClearPx - bottomClearPx);
    if (mirrorHPx > availHPx) {
      mirrorHPx = availHPx;
      mirrorWPx = mirrorHPx * glassAspect;
      if (canFlank) mirrorWPx = Math.min(mirrorWPx, sideGutterPx - 8);
      mirrorHPx = mirrorWPx / glassAspect;
    }
    const minW = Math.min(canFlank ? sideGutterPx - 8 : 120, w * 0.3);
    if (mirrorWPx < minW && minW > 40) {
      mirrorWPx = minW;
      mirrorHPx = Math.min(mirrorWPx / glassAspect, availHPx);
      mirrorWPx = mirrorHPx * glassAspect;
    }

    const mw = (mirrorWPx / w) * 2;
    const mh = (mirrorHPx / h) * 2;
    const edgePad = narrow ? 0.01 : 0.014;
    const leftX = -1 + mw * 0.5 + edgePad;
    const rightX = 1 - mw * 0.5 - edgePad;

    // NDC: +1 = top. Glass top in px → center y.
    const glassTopPx = topClearPx;
    const y = 1 - (2 * glassTopPx) / h - mh * 0.5;

    // Equal inset on both axes so glass pixel aspect stays locked to RT / camera. The opening in
    // mirrorHousingTexture is 0.89 x 0.93: the glass reaches in under the frame on all four sides,
    // but not so far that its corners stick out past the rounded outside.
    const glassInset = 0.935;
    const glassScaleX = mw * glassInset;
    const glassScaleY = mh * glassInset;
    this.leftMirrorMesh.scale.set(-glassScaleX, glassScaleY, 1);
    this.rightMirrorMesh.scale.set(-glassScaleX, glassScaleY, 1);
    this.leftMirrorMesh.position.set(leftX, y, 0);
    this.rightMirrorMesh.position.set(rightX, y, 0);
    this.mirrorFrameL.scale.set(mw, mh, 1);
    this.mirrorFrameR.scale.set(mw, mh, 1);
    this.mirrorFrameL.position.set(leftX, y, 0.01);
    this.mirrorFrameR.position.set(rightX, y, 0.01);

    (window as unknown as { __mirrorLayout?: Record<string, number | boolean> }).__mirrorLayout = {
      leftX,
      rightX,
      y,
      mw,
      mh,
      mirrorWPx,
      mirrorHPx,
      canFlank,
    };

    // Pin captions just above each housing; never overlap the top HUD.
    const caption = this.root.querySelector<HTMLElement>(".mirrors-caption");
    if (caption) {
      const topNdc = y + mh * 0.5;
      const topPct = ((1 - topNdc) / 2) * 100;
      const minTopPx = canFlank ? 4 : hudBottomPx + 2;
      caption.style.top = `max(${minTopPx}px, calc(${topPct.toFixed(2)}% - 16px))`;
      caption.style.paddingLeft = `${((leftX - mw * 0.5 + 1) / 2) * 100}%`;
      caption.style.paddingRight = `${((1 - (rightX + mw * 0.5)) / 2) * 100}%`;
    }
  }

  private updateHud(): void {
    const art = articulation(this.rig);
    const artDeg = (art * 180) / Math.PI;
    const steerDeg = (this.rig.steer * 180) / Math.PI;
    // Dolly HUD tracks dolly↔trailer fifth-wheel; semi uses hitch-type warn/limit.
    const artWarn = this.rig.rigType === "dolly" ? JACKKNIFE_WARN : semiArticulationWarn();
    const artLimit =
      this.rig.rigType === "dolly" ? JACKKNIFE_LIMIT : semiArticulationLimit();
    const jack = Math.abs(art) > artWarn;
    const jackHard = Math.abs(art) > artLimit - 0.08;
    this.hud.classList.toggle("hidden", this.phase !== "playing");
    const intro = this.phase === "playing" && this.introTime !== null;
    this.root.classList.toggle("intro", intro);
    this.root.classList.toggle("cab", this.cameraMode === "cab" && this.phase === "playing" && !intro && !this.flight);
    this.root.classList.toggle("bird", this.cameraMode === "bird" || this.phase === "menu");
    this.root.classList.toggle("hit", this.collisionFlash > 0);
    this.root.classList.toggle("jack", jack);

    setText("#hud-level", `Bana ${this.level.id} · ${this.level.name}`);
    setText("#intro-title", `Bana ${this.level.id} · ${this.level.name}`);
    setText("#intro-goal", `Mål: kaj ${this.level.dock.bay}`);
    setText("#hud-time", formatTime(this.score.time));
    setText("#hud-omtag", String(this.score.omtag));
    setText("#hud-hits", String(this.score.collisions));
    setText("#hud-gear", gearLabel(this.rig.gear));
    setText("#hud-steer", `${steerDeg.toFixed(0)}°`);
    setText("#hud-art", `${artDeg.toFixed(0)}°`);
    setText("#hud-cam", this.cameraMode === "cab" ? "Hyttvy" : "Ovanifrån");
    setText("#btn-mute", this.muted ? "Ljud av" : "Ljud på");
    setText("#btn-radio", this.audio.radio.on ? "Radio på" : "Radio av");
    cabRadio.title = this.audio.radio.playing ? Radio.title : "";
    const warn = this.root.querySelector("#hud-warn");
    if (warn) {
      warn.textContent = jackHard ? "Saxningsgräns" : jack ? "Ledvinkel hög" : "";
    }
    const dock = evaluateDock(this.rig, this.level.dock);
    setText("#hud-dock", dock.inside ? "I läge – håll still" : `Kaj ${dock.distance.toFixed(1)} m`);
  }

  private resize(): void {
    // The headset decides the size while it is on.
    if (this.renderer.xr.isPresenting) return;
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cabCam.aspect = w / h;
    this.birdCam.aspect = w / h;
    this.cabCam.updateProjectionMatrix();
    this.birdCam.updateProjectionMatrix();
  }
}

function setText(selector: string, value: string): void {
  const el = document.querySelector(selector);
  if (el) el.textContent = value;
}

function setInput(selector: string, value: number): void {
  const el = document.querySelector<HTMLInputElement>(selector);
  if (el) el.value = String(value);
}

function sliderHtml(
  id: string,
  label: string,
  range: { min: number; max: number; step: number },
): string {
  const valueId = id.replace("rig-", "val-");
  return `<label class="slider-row">
    <span>${label}</span>
    <strong id="${valueId}"></strong>
    <input id="${id}" type="range" min="${range.min}" max="${range.max}" step="${range.step}" />
  </label>`;
}

function shellHtml(): string {
  return `
    <canvas id="view"></canvas>
    <div id="flash"></div>
    <header id="hud" class="hidden">
      <div class="hud-top">
        <div>
          <div class="brand">Backa Lastbil 3D</div>
          <div id="hud-level" class="muted"></div>
        </div>
        <div class="stats">
          <div><span>Tid</span><strong id="hud-time">0:00.0</strong></div>
          <div><span>Omtag</span><strong id="hud-omtag">0</strong></div>
          <div><span>Kollisioner</span><strong id="hud-hits">0</strong></div>
        </div>
        <div class="hud-actions">
          <button id="btn-camera">Kamera</button>
          <button id="btn-gear" class="wide-only">Växel</button>
          <button id="btn-restart">Omstart</button>
          <button id="btn-mute">Ljud på</button>
          <button id="btn-radio">Radio på</button>
          <button id="btn-editor">Ekipage</button>
          <button id="btn-menu" class="ghost">Banor</button>
        </div>
      </div>
      <div class="hud-drive">
        <div><span>Växel</span><strong id="hud-gear">D  Fram</strong></div>
        <div class="wide-only"><span>Styrvinkel</span><strong id="hud-steer">0°</strong></div>
        <div><span>Ledvinkel</span><strong id="hud-art">0°</strong></div>
        <div class="wide-only"><span>Kamera</span><strong id="hud-cam">Hyttvy</strong></div>
        <div class="dock-stat"><span>Lastkaj</span><strong id="hud-dock">Kaj</strong></div>
      </div>
      <div id="hud-warn" class="warn"></div>
    </header>
    <div class="view-controls">
      <button id="btn-zoom-in" aria-label="Zooma in" title="Zooma in">+</button>
      <button id="btn-zoom-out" aria-label="Zooma ut" title="Zooma ut">−</button>
      <button id="btn-view-reset" aria-label="Återställ vy" title="Återställ vy">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
      </button>
    </div>
    <div class="mirrors-caption cab-only"><span>Vänster spegel</span><span>Höger spegel</span></div>
    <div class="touch">
      <div class="touch-zone steer-zone" data-steer aria-label="Styr: dra åt vänster eller höger">
        <div class="pad">
          <svg class="arrow to-neg" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 4L6 12l10 8z" /></svg>
          <div class="knob"></div>
          <svg class="arrow to-pos" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l10 8-10 8z" /></svg>
        </div>
      </div>
      <div class="touch-zone drive-zone" data-drive aria-label="Gas: dra uppåt för fram, nedåt för back">
        <div class="pad">
          <svg class="arrow to-neg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16L12 6l8 10z" /></svg>
          <div class="knob"></div>
          <svg class="arrow to-pos" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8 10 8-10z" /></svg>
        </div>
      </div>
    </div>
    <div class="intro-banner"><strong id="intro-goal"></strong><span id="intro-title"></span><small>Tryck för att hoppa över</small></div>
    <div class="rotate-screen">
      <svg viewBox="0 0 64 64" aria-hidden="true"><rect x="22" y="8" width="20" height="36" rx="3" /><path d="M50 30a20 20 0 0 1-16 24M40 49l-7 5 5 7" /></svg>
      <strong>Vrid telefonen</strong>
      <span>Spelet körs i liggande läge. Händer inget? Stäng av rotationslåset.</span>
      <div class="complete-actions">
        <button id="btn-rotate">Vrid skärmen</button>
        <button id="btn-rotate-menu" class="ghost">Banor</button>
      </div>
    </div>
    <p class="hint">W/S gas · A/D styr · C kamera · Q/E titta · Space broms · N radio · R omstart · Handkontroll stöds</p>
    <section class="menu-screen">
      <div class="menu-card">
        <p class="eyebrow">Industrigård · Sverige</p>
        <h1>Backa Lastbil 3D</h1>
        <p>Backa ekipaget till lastkajen. Använd sidospeglarna, håll koll på ledvinkeln och klara banan med så få omtag som möjligt.</p>
        <div id="level-list" class="level-list"></div>
        <button id="btn-scores" class="editor-launch">Topplista</button>
        <button id="btn-vr" class="editor-launch" hidden>Kör i VR</button>
        <p id="vr-note" hidden></p>
        <button id="btn-editor-menu" class="editor-launch">Redigera ekipage</button>
        <label class="quality-row">Grafik
          <select id="sel-quality">
            <option value="auto">Automatisk</option>
            <option value="high">Hög</option>
            <option value="medium">Mellan</option>
            <option value="low">Låg</option>
          </select>
        </label>
        <p class="credits">Foton av skog, asfalt och betong: <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a>, CC0. Motorljud: <a href="https://freesound.org/s/276477/" target="_blank" rel="noopener">Diesel V8 Engine Start</a> av vanishing_points, <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener">CC BY-NC 4.0</a>, klippt och bearbetat. Radio: ”One Clean Line”, gjord med Suno.</p>
      </div>
    </section>
    <section class="editor-screen">
      <div class="editor-card">
        <p class="eyebrow">Sidovy · mått i meter</p>
        <h2>Redigera ekipage</h2>
        <p class="editor-help">Dra i reglagen. Geometri, fysik och kollision uppdateras direkt.</p>
        <div class="preset-row">
          ${PRESETS.map((preset) => `<button data-preset="${preset.id}">${preset.name}</button>`).join("")}
        </div>
        ${sliderHtml("rig-wheelbase", "Axelavstånd lastbil", RIG_LIMITS.wheelbase)}
        ${sliderHtml("rig-hitch", "Kopplingspunkt / överhäng", RIG_LIMITS.hitchFromRearAxle)}
        <p class="editor-note">Negativt = vändskiva framför bakaxeln. Positivt = dragstång bakom bakaxeln.</p>
        <div class="semi-only-sliders">
          ${sliderHtml("rig-axle", "Dragets / släpets längd", RIG_LIMITS.trailerAxleLength)}
          ${sliderHtml("rig-overhang", "Släpets bakre överhäng", RIG_LIMITS.trailerRearOverhang)}
        </div>
        <div class="dolly-only-sliders">
          ${sliderHtml("rig-drawbar", "Dragstångslängd", RIG_LIMITS.drawbarLength)}
          ${sliderHtml("rig-dolly-trailer", "Släpets axelavstånd", RIG_LIMITS.dollyTrailerLength)}
          ${sliderHtml("rig-dolly-overhang", "Släpets bakre överhäng", RIG_LIMITS.dollyTrailerOverhang)}
        </div>
        ${sliderHtml("rig-steer", "Max styrvinkel", RIG_LIMITS.maxSteerDeg)}
        <label class="tracks-toggle"><input id="rig-tracks" type="checkbox" /> Däckspår på asfalten</label>
        <div class="complete-actions">
          <button id="btn-editor-drive">Provkör / Tillbaka till banan</button>
          <button id="btn-editor-back" class="ghost">Tillbaka</button>
        </div>
      </div>
    </section>
    <section class="complete-screen">
      <div id="complete-panel" class="complete-card"></div>
    </section>
  `;
}
