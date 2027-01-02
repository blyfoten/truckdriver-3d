import { rigCollides } from "./collision";
import { evaluateDock, scoreStars } from "./docking";
import { buildLevelColliders } from "./levelColliders";
import { integrateRig, type DriveInput } from "./physics";
import { PRESETS, applyRigConfig, type RigConfig } from "./rigConfig";
import { createFittedRig } from "./spawnFit";
import type { DockStatus, LevelDef, Obstacle, RigState, RigType, ScoreState } from "./types";

/**
 * One attempt at a level: driving, clock, penalties and docking, without any graphics. The game
 * plays it and the leaderboard server plays the recording of it again, so both must get the same
 * result from the same numbers. That is why pedals, steering and time are rounded to whole steps.
 */

/** Clock steps per second. */
const TICKS = 10000;
const MAX_FRAME = 500;
const PEDAL = 100;
/** Seconds in the dock, standing still, before the level counts as done. */
const HOLD = 0.55 * TICKS;
/** Metres to move away from an obstacle before it can be hit anew. */
const COLLISION_RELEASE = 0.4;
/** Seconds added to the clock. */
export const PENALTY = { omtag: 5, collision: 20 };

export function penalties({ omtag, collisions }: { omtag: number; collisions: number }): number {
  return omtag * PENALTY.omtag + collisions * PENALTY.collision;
}

/** Longer attempts can be finished, but not saved. */
export const MAX_SECONDS = 600;
const MAX_BYTES = 640 * 1024;
const MAX_FRAMES = 160000;

const HANDBRAKE = 1;
const GEAR = 2;
const REVERSE = 4;
const FORWARD = 8;

/** What is sent to the server: how the rig stood when the clock started, and every frame after that. */
export interface Recording {
  /** Steering angle in 1/10000 rad. */
  steer: number;
  reverse: boolean;
  /** Base64. Per frame: 9 bits of time and a flag; when that is set, four bytes with the new controls. */
  frames: string;
}

export interface Step {
  /** Drove into something it was not already leaning on. */
  hit: boolean;
  blocked: boolean;
  dock: DockStatus;
}

export class Run {
  rig: RigState;
  score: ScoreState = { time: 0, omtag: 0, collisions: 0, started: false, lastMotion: "none" };
  finished = false;
  readonly level: LevelDef;
  private readonly colliders: Obstacle[];
  private ticks = 0;
  private lost = 0;
  private held = 0;
  private hitAt: { x: number; z: number } | null = null;
  private opening = { steer: 0, reverse: false };
  private bytes: number[] = [];
  private controls = "";

  constructor(level: LevelDef, rigType: RigType) {
    this.level = level;
    this.colliders = buildLevelColliders(level);
    this.rig = createFittedRig(level, rigType);
  }

  /** Seconds at the wheel, without penalties. */
  get driven(): number {
    return this.ticks / TICKS;
  }

  get stars(): number {
    return scoreStars(this.score.omtag, this.score.collisions, this.score.time, this.level.parTime);
  }

  /** `mayStart`: whether the driver has touched something that starts the clock. */
  step(input: DriveInput, dt: number, mayStart: boolean): Step {
    const exact = dt * TICKS + this.lost;
    const ticks = Math.min(MAX_FRAME, Math.max(0, Math.round(exact)));
    this.lost = Math.max(-1, Math.min(1, exact - ticks));
    const share = (value: number, min: number): number => Math.round(Math.max(min, Math.min(1, value)) * PEDAL);
    const pedals = [share(input.throttle, 0), share(input.brake, 0), share(input.steer, -1)] as const;
    const flags =
      (input.handbrake ? HANDBRAKE : 0) | (input.gearToggle ? GEAR : 0) | (input.wantReverse ? REVERSE : 0) | (input.wantForward ? FORWARD : 0);
    if (mayStart && !this.score.started) {
      const steer = Math.round(this.rig.steer * TICKS);
      this.begin(steer, this.rig.gear === "R");
    }
    if (this.score.started) this.record(ticks, pedals, flags);
    return this.advance(ticks, this.score.started ? pedals : [0, 0, pedals[2]], flags);
  }

  private begin(steer: number, reverse: boolean): void {
    this.opening = { steer, reverse };
    this.rig.steer = steer / TICKS;
    this.rig.gear = reverse ? "R" : "D";
    this.score.started = true;
  }

  private record(ticks: number, pedals: readonly [number, number, number], flags: number): void {
    if (this.bytes.length > MAX_BYTES || this.finished) return;
    const controls = `${pedals.join()},${flags}`;
    const changed = controls !== this.controls;
    this.controls = controls;
    this.bytes.push(ticks & 255, (ticks >> 8) | (changed ? 128 : 0));
    if (changed) this.bytes.push(pedals[0], pedals[1], pedals[2] + PEDAL, flags);
  }

  private advance(ticks: number, [throttle, brake, steer]: readonly [number, number, number], flags: number): Step {
    const score = this.score;
    const before = this.rig;
    const next = integrateRig(
      before,
      {
        throttle: throttle / PEDAL,
        brake: brake / PEDAL,
        steer: steer / PEDAL,
        handbrake: (flags & HANDBRAKE) !== 0,
        gearToggle: (flags & GEAR) !== 0,
        wantReverse: (flags & REVERSE) !== 0,
        wantForward: (flags & FORWARD) !== 0,
      },
      ticks / TICKS,
    );
    let hit = false;
    const blocked = rigCollides(next, this.colliders);
    if (blocked) {
      this.rig = { ...before, speed: 0, steer: next.steer, gear: next.gear };
      // Leaning on the same obstacle is one collision, not a new one every moment.
      hit = !this.hitAt;
      if (hit) score.collisions += 1;
      this.hitAt = { x: before.x, z: before.z };
    } else {
      this.rig = next;
      if (this.hitAt && Math.hypot(next.x - this.hitAt.x, next.z - this.hitAt.z) > COLLISION_RELEASE) this.hitAt = null;
    }
    if (score.started) this.ticks += ticks;

    if (this.rig.speed > 0.35) {
      if (score.lastMotion === "reverse") score.omtag += 1;
      score.lastMotion = "forward";
    } else if (this.rig.speed < -0.35) {
      score.lastMotion = "reverse";
    }
    score.time = this.driven + penalties(score);

    const dock = evaluateDock(this.rig, this.level.dock);
    this.held = dock.inside && dock.stopped ? this.held + ticks : 0;
    if (this.held > HOLD) this.finished = true;
    return { hit, blocked, dock };
  }

  /** Null when the attempt is not one that can be saved. */
  recording(): Recording | null {
    if (!this.finished || this.ticks > MAX_SECONDS * TICKS || this.bytes.length > MAX_BYTES) return null;
    let text = "";
    for (let i = 0; i < this.bytes.length; i += 4096) text += String.fromCharCode(...this.bytes.slice(i, i + 4096));
    return { ...this.opening, frames: btoa(text) };
  }

  /** Drives a recording from the start. Look at `finished` afterwards. */
  static replay(level: LevelDef, rigType: RigType, recording: Recording): Run {
    const run = new Run(level, rigType);
    const limit = applied.maxSteer * TICKS;
    run.begin(Math.max(-limit, Math.min(limit, recording.steer)), recording.reverse);
    const text = atob(recording.frames);
    let pedals: [number, number, number] = [0, 0, 0];
    let flags = 0;
    let at = 0;
    for (let frame = 0; at + 1 < text.length && frame < MAX_FRAMES && !run.finished && run.ticks <= MAX_SECONDS * TICKS; frame++) {
      const high = text.charCodeAt(at + 1);
      const ticks = Math.min(MAX_FRAME, text.charCodeAt(at) | ((high & 127) << 8));
      at += 2;
      // No screen shows this many frames per second; only a made-up recording has them.
      if (frame > 2000 && run.ticks < frame * 10) break;
      if (high & 128) {
        if (at + 3 >= text.length) break;
        const value = (i: number): number => text.charCodeAt(at + i);
        pedals = [Math.min(PEDAL, value(0)), Math.min(PEDAL, value(1)), Math.min(2 * PEDAL, value(2)) - PEDAL];
        flags = value(3);
        at += 4;
      }
      run.advance(ticks, pedals, flags);
    }
    return run;
  }
}

/** Times are only comparable between equal rigs, so there is a list for each standard one. */
export const RANKED_RIGS = PRESETS.map(({ id, name }) => ({ id, name }));

const applied = { maxSteer: 1 };

/** Sets the truck up like the preset; returns its type, or null when there is no such preset. */
export function usePreset(id: string): RigType | null {
  const preset = PRESETS.find((item) => item.id === id);
  if (!preset) return null;
  applyRigConfig({ ...preset.config, tireTracks: true });
  applied.maxSteer = (preset.config.maxSteerDeg * Math.PI) / 180;
  return preset.config.rigType;
}

/** The standard rig this one equals, or null when it has been changed in the editor. */
export function rankedRig(config: RigConfig): string | null {
  const shared = ["rigType", "wheelbase", "hitchFromRearAxle", "maxSteerDeg"] as const;
  const own =
    config.rigType === "dolly"
      ? (["drawbarLength", "dollyTrailerLength", "dollyTrailerOverhang"] as const)
      : (["trailerAxleLength", "trailerRearOverhang"] as const);
  return PRESETS.find((preset) => [...shared, ...own].every((key) => preset.config[key] === config[key]))?.id ?? null;
}
