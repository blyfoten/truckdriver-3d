import { clamp, headingForward, wrapAngle } from "./math";
import type { Gear, RigState, RigType } from "./types";

export const TRACTOR = {
  wheelbase: 3.75,
  width: 2.52,
  rearOverhang: 1.02,
  frontOverhang: 1.38,
  hitchOffset: 0.38,
  maxSteer: 0.7,
  steerRate: 1.45,
  steerReturn: 2.1,
  // Yard / low-gear feel: calm even at 100% throttle (m/s).
  maxSpeedD: 5.0,
  maxSpeedR: 2.2,
  accel: 2.45,
  brake: 7.5,
  drag: 1.6,
};

export const TRAILER = {
  width: 2.52,
  kingpinToFront: 0.92,
  kingpinToRear: 12.55,
  kingpinToAxle: 8.05,
  height: 4.02,
};

export const DOLLY = {
  drawbarLength: 2.8,
  width: 2.4,
  axleLength: 0.6,
  trailerLength: 7.5,
  trailerRearOverhang: 2.2,
};

/** Semi / dolly fifth-wheel hard stop (±120°). */
export const JACKKNIFE_LIMIT = (120 * Math.PI) / 180;
/** Ledvinkel warning — scales with the new fifth-wheel limit. */
export const JACKKNIFE_WARN = (90 * Math.PI) / 180;
/** Drawbar / dragstång hard stop (tractor↔dolly and center-axle hitch), ±85°. */
export const DRAWBAR_LIMIT = (85 * Math.PI) / 180;
/** Drawbar warning threshold. */
export const DRAWBAR_WARN = (64 * Math.PI) / 180;
/** @deprecated Prefer DRAWBAR_LIMIT — kept for older call sites. */
export const DOLLY_JACKKNIFE_LIMIT = DRAWBAR_LIMIT;

export function tractorLength(): number {
  return TRACTOR.rearOverhang + TRACTOR.wheelbase + TRACTOR.frontOverhang;
}

export function trailerLength(): number {
  return TRAILER.kingpinToFront + TRAILER.kingpinToRear;
}

export function dollyTrailerFrontOverhang(): number {
  return Math.min(1.15, DOLLY.drawbarLength * 0.48);
}

export function dollyTotalLength(): number {
  return DOLLY.drawbarLength + DOLLY.trailerLength + DOLLY.trailerRearOverhang;
}

export function hitchPosition(state: RigState): { x: number; z: number } {
  const f = headingForward(state.heading);
  return {
    x: state.x + f.x * TRACTOR.hitchOffset,
    z: state.z + f.z * TRACTOR.hitchOffset,
  };
}

export function dollyAxlePosition(state: RigState): { x: number; z: number } {
  const hitch = hitchPosition(state);
  const f = headingForward(state.dollyHeading);
  return {
    x: hitch.x - f.x * DOLLY.drawbarLength,
    z: hitch.z - f.z * DOLLY.drawbarLength,
  };
}

export function dollyKingpinPosition(state: RigState): { x: number; z: number } {
  return dollyAxlePosition(state);
}

export function trailerAxle(state: RigState): { x: number; z: number } {
  if (state.rigType === "dolly") {
    const kingpin = dollyKingpinPosition(state);
    const f = headingForward(state.trailerHeading);
    return {
      x: kingpin.x - f.x * DOLLY.trailerLength,
      z: kingpin.z - f.z * DOLLY.trailerLength,
    };
  }
  const hitch = hitchPosition(state);
  const f = headingForward(state.trailerHeading);
  return {
    x: hitch.x - f.x * TRAILER.kingpinToAxle,
    z: hitch.z - f.z * TRAILER.kingpinToAxle,
  };
}

export function trailerRear(state: RigState): { x: number; z: number } {
  if (state.rigType === "dolly") {
    const kingpin = dollyKingpinPosition(state);
    const f = headingForward(state.trailerHeading);
    const rearOffset = DOLLY.trailerLength + DOLLY.trailerRearOverhang;
    return {
      x: kingpin.x - f.x * rearOffset,
      z: kingpin.z - f.z * rearOffset,
    };
  }
  const hitch = hitchPosition(state);
  const f = headingForward(state.trailerHeading);
  return {
    x: hitch.x - f.x * TRAILER.kingpinToRear,
    z: hitch.z - f.z * TRAILER.kingpinToRear,
  };
}

export function tractorCenter(state: RigState): { x: number; z: number } {
  const f = headingForward(state.heading);
  const offset = tractorLength() * 0.5 - TRACTOR.rearOverhang;
  return { x: state.x + f.x * offset, z: state.z + f.z * offset };
}

export function dollyCenter(state: RigState): { x: number; z: number } {
  const hitch = hitchPosition(state);
  const f = headingForward(state.dollyHeading);
  const offset = DOLLY.drawbarLength * 0.5;
  return { x: hitch.x - f.x * offset, z: hitch.z - f.z * offset };
}

export function trailerCenter(state: RigState): { x: number; z: number } {
  if (state.rigType === "dolly") {
    const kingpin = dollyKingpinPosition(state);
    const f = headingForward(state.trailerHeading);
    const front = dollyTrailerFrontOverhang();
    const rear = DOLLY.trailerLength + DOLLY.trailerRearOverhang;
    const offset = (rear - front) * 0.5;
    return { x: kingpin.x - f.x * offset, z: kingpin.z - f.z * offset };
  }
  const hitch = hitchPosition(state);
  const f = headingForward(state.trailerHeading);
  const offset = trailerLength() * 0.5 - TRAILER.kingpinToFront;
  return { x: hitch.x - f.x * offset, z: hitch.z - f.z * offset };
}

export function articulation(state: RigState): number {
  if (state.rigType === "dolly") {
    return wrapAngle(state.dollyHeading - state.trailerHeading);
  }
  return wrapAngle(state.heading - state.trailerHeading);
}

export function dollyArticulation(state: RigState): number {
  return wrapAngle(state.heading - state.dollyHeading);
}

export function createRig(x: number, z: number, heading: number, trailerHeading: number, rigType: RigType = "semitrailer"): RigState {
  return {
    x,
    z,
    heading,
    trailerHeading,
    dollyHeading: rigType === "dolly" ? heading : trailerHeading,
    steer: 0,
    speed: 0,
    gear: "D",
    rigType,
  };
}

export interface DriveInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  gearToggle: boolean;
  wantReverse: boolean;
  wantForward: boolean;
}

export function integrateRig(state: RigState, input: DriveInput, dt: number): RigState {
  const next: RigState = { ...state };

  if (input.gearToggle) {
    next.gear = next.gear === "D" ? "R" : "D";
  }
  if (input.wantReverse && next.gear !== "R") {
    next.gear = "R";
  }
  if (input.wantForward && next.gear !== "D") {
    next.gear = "D";
  }

  const steerTarget = clamp(input.steer, -1, 1) * TRACTOR.maxSteer;
  if (Math.abs(input.steer) > 0.02) {
    const delta = steerTarget - next.steer;
    const step = TRACTOR.steerRate * dt;
    next.steer += clamp(delta, -step, step);
  } else {
    const step = TRACTOR.steerReturn * dt;
    if (Math.abs(next.steer) <= step) next.steer = 0;
    else next.steer -= Math.sign(next.steer) * step;
  }
  next.steer = clamp(next.steer, -TRACTOR.maxSteer, TRACTOR.maxSteer);

  const maxSpeed = next.gear === "D" ? TRACTOR.maxSpeedD : TRACTOR.maxSpeedR;
  const driveSign = next.gear === "D" ? 1 : -1;
  let accel = 0;

  if (input.handbrake || input.brake > 0.04) {
    const brake = input.handbrake ? 1 : input.brake;
    if (Math.abs(next.speed) < 0.08) next.speed = 0;
    else accel = -Math.sign(next.speed) * TRACTOR.brake * brake;
  } else if (input.throttle > 0.03) {
    // Mild power shaping so partial throttle (touch/gamepad) stays in a creep band.
    const shaped = Math.pow(clamp(input.throttle, 0, 1), 1.3);
    const targetSpeed = maxSpeed * (0.1 + 0.9 * shaped);
    const speedInGear = next.speed * driveSign;
    if (speedInGear < -0.05) {
      // Still rolling the other way: brake to a stop before pulling away in the new gear.
      accel = driveSign * TRACTOR.brake * Math.max(0.35, shaped);
    } else if (speedInGear > targetSpeed + 0.12) {
      accel = -driveSign * TRACTOR.drag * 0.85;
    } else {
      accel = driveSign * TRACTOR.accel * (0.2 + 0.8 * shaped);
    }
  } else {
    if (Math.abs(next.speed) < 0.05) next.speed = 0;
    else accel = -Math.sign(next.speed) * TRACTOR.drag;
  }

  next.speed += accel * dt;
  next.speed = clamp(next.speed, -TRACTOR.maxSpeedR, TRACTOR.maxSpeedD);

  if (input.handbrake && Math.abs(next.speed) < 0.35) next.speed = 0;

  const steps = 4;
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    if (next.rigType === "dolly") {
      stepDollyKinematics(next, h);
    } else {
      stepKinematics(next, h);
    }
  }
  return next;
}

/** Roll the rig `metres` along its current steering angle (no engine model). Used by the level solver. */
export function rollRig(state: RigState, metres: number): RigState {
  const next: RigState = { ...state, speed: Math.sign(metres) };
  const steps = Math.max(1, Math.ceil(Math.abs(metres) / 0.05));
  const dt = Math.abs(metres) / steps;
  for (let i = 0; i < steps; i++) {
    next.speed = Math.sign(metres);
    if (next.rigType === "dolly") stepDollyKinematics(next, dt);
    else stepKinematics(next, dt);
  }
  next.speed = 0;
  return next;
}

function stepKinematics(state: RigState, dt: number): void {
  const v = state.speed;
  // Positive steer (D / swipe right) → negative headingRate → clockwise from above
  // (driver's right). Negated so A+W swings the nose counter-clockwise.
  const headingRate = -(v * Math.tan(state.steer)) / TRACTOR.wheelbase;
  const f = headingForward(state.heading);

  const hitchVx =
    v * f.x + TRACTOR.hitchOffset * headingRate * Math.cos(state.heading);
  const hitchVz =
    v * f.z - TRACTOR.hitchOffset * headingRate * Math.sin(state.heading);

  const trailerRate =
    (hitchVx * Math.cos(state.trailerHeading) - hitchVz * Math.sin(state.trailerHeading)) /
    TRAILER.kingpinToAxle;

  state.x += v * f.x * dt;
  state.z += v * f.z * dt;
  state.heading = wrapAngle(state.heading + headingRate * dt);
  state.trailerHeading = wrapAngle(state.trailerHeading + trailerRate * dt);
  state.dollyHeading = state.trailerHeading;

  const art = wrapAngle(state.heading - state.trailerHeading);
  const artLimit = semiArticulationLimit();
  if (Math.abs(art) > artLimit) {
    state.trailerHeading = wrapAngle(state.heading - Math.sign(art) * artLimit);
    state.dollyHeading = state.trailerHeading;
    if (Math.abs(v) > 0.15) state.speed *= 0.35;
  }
}

/** Fifth-wheel ahead of rear axle → ±120°; hitch behind (dragstång/center-axle) → ±85°. */
export function semiArticulationLimit(): number {
  return TRACTOR.hitchOffset < -0.05 ? DRAWBAR_LIMIT : JACKKNIFE_LIMIT;
}

/** Soft warning threshold matching the active tractor↔trailer hitch type. */
export function semiArticulationWarn(): number {
  return TRACTOR.hitchOffset < -0.05 ? DRAWBAR_WARN : JACKKNIFE_WARN;
}

function stepDollyKinematics(state: RigState, dt: number): void {
  const v = state.speed;
  // Same sign as stepKinematics: positive steer (D) → clockwise from above.
  const headingRate = -(v * Math.tan(state.steer)) / TRACTOR.wheelbase;
  const f = headingForward(state.heading);

  const hitchVx =
    v * f.x + TRACTOR.hitchOffset * headingRate * Math.cos(state.heading);
  const hitchVz =
    v * f.z - TRACTOR.hitchOffset * headingRate * Math.sin(state.heading);

  const dollyRate =
    (hitchVx * Math.cos(state.dollyHeading) - hitchVz * Math.sin(state.dollyHeading)) /
    DOLLY.drawbarLength;

  const dollyAxleVx =
    hitchVx - DOLLY.drawbarLength * dollyRate * Math.cos(state.dollyHeading);
  const dollyAxleVz =
    hitchVz + DOLLY.drawbarLength * dollyRate * Math.sin(state.dollyHeading);

  const trailerRate =
    (dollyAxleVx * Math.cos(state.trailerHeading) - dollyAxleVz * Math.sin(state.trailerHeading)) /
    DOLLY.trailerLength;

  state.x += v * f.x * dt;
  state.z += v * f.z * dt;
  state.heading = wrapAngle(state.heading + headingRate * dt);
  state.dollyHeading = wrapAngle(state.dollyHeading + dollyRate * dt);
  state.trailerHeading = wrapAngle(state.trailerHeading + trailerRate * dt);

  // Drawbar (dragstång): tractor ↔ dolly, ±85°.
  const dollyArt = wrapAngle(state.heading - state.dollyHeading);
  if (Math.abs(dollyArt) > DRAWBAR_LIMIT) {
    state.dollyHeading = wrapAngle(state.heading - Math.sign(dollyArt) * DRAWBAR_LIMIT);
    if (Math.abs(v) > 0.15) state.speed *= 0.5;
  }

  // Dolly fifth-wheel: dolly ↔ trailer, ±120°.
  const trailerArt = wrapAngle(state.dollyHeading - state.trailerHeading);
  if (Math.abs(trailerArt) > JACKKNIFE_LIMIT) {
    state.trailerHeading = wrapAngle(state.dollyHeading - Math.sign(trailerArt) * JACKKNIFE_LIMIT);
    if (Math.abs(v) > 0.15) state.speed *= 0.5;
  }
}

export function gearLabel(gear: Gear): string {
  return gear === "D" ? "D  Fram" : "R  Back";
}
