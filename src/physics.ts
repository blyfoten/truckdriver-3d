import { clamp, headingForward, wrapAngle } from "./math";
import type { Gear, RigState } from "./types";

export const TRACTOR = {
  wheelbase: 3.75,
  width: 2.52,
  rearOverhang: 1.02,
  frontOverhang: 1.38,
  hitchOffset: 0.38,
  maxSteer: 0.7,
  steerRate: 1.45,
  steerReturn: 2.1,
  maxSpeedD: 7.2,
  maxSpeedR: 3.6,
  accel: 3.4,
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

export const JACKKNIFE_LIMIT = (83 * Math.PI) / 180;
export const JACKKNIFE_WARN = (62 * Math.PI) / 180;

export function tractorLength(): number {
  return TRACTOR.rearOverhang + TRACTOR.wheelbase + TRACTOR.frontOverhang;
}

export function trailerLength(): number {
  return TRAILER.kingpinToFront + TRAILER.kingpinToRear;
}

export function hitchPosition(state: RigState): { x: number; z: number } {
  const f = headingForward(state.heading);
  return {
    x: state.x + f.x * TRACTOR.hitchOffset,
    z: state.z + f.z * TRACTOR.hitchOffset,
  };
}

export function trailerAxle(state: RigState): { x: number; z: number } {
  const hitch = hitchPosition(state);
  const f = headingForward(state.trailerHeading);
  return {
    x: hitch.x - f.x * TRAILER.kingpinToAxle,
    z: hitch.z - f.z * TRAILER.kingpinToAxle,
  };
}

export function trailerRear(state: RigState): { x: number; z: number } {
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

export function trailerCenter(state: RigState): { x: number; z: number } {
  const hitch = hitchPosition(state);
  const f = headingForward(state.trailerHeading);
  const offset = trailerLength() * 0.5 - TRAILER.kingpinToFront;
  return { x: hitch.x - f.x * offset, z: hitch.z - f.z * offset };
}

export function articulation(state: RigState): number {
  return wrapAngle(state.heading - state.trailerHeading);
}

export function createRig(x: number, z: number, heading: number, trailerHeading: number): RigState {
  return {
    x,
    z,
    heading,
    trailerHeading,
    steer: 0,
    speed: 0,
    gear: "D",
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
    next.speed *= 0.35;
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

  if (input.handbrake || input.brake > 0.05) {
    const brake = input.handbrake ? 1 : input.brake;
    if (Math.abs(next.speed) < 0.08) next.speed = 0;
    else accel = -Math.sign(next.speed) * TRACTOR.brake * brake;
  } else if (input.throttle > 0.04) {
    accel = driveSign * TRACTOR.accel * input.throttle;
  } else {
    if (Math.abs(next.speed) < 0.05) next.speed = 0;
    else accel = -Math.sign(next.speed) * TRACTOR.drag;
  }

  next.speed += accel * dt;
  if (next.gear === "D") next.speed = clamp(next.speed, -0.4, maxSpeed);
  else next.speed = clamp(next.speed, -maxSpeed, 0.4);

  if (input.handbrake && Math.abs(next.speed) < 0.35) next.speed = 0;

  const steps = 3;
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    stepKinematics(next, h);
  }
  return next;
}

function stepKinematics(state: RigState, dt: number): void {
  const v = state.speed;
  const headingRate = (v * Math.tan(state.steer)) / TRACTOR.wheelbase;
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

  const art = wrapAngle(state.heading - state.trailerHeading);
  if (Math.abs(art) > JACKKNIFE_LIMIT) {
    state.trailerHeading = wrapAngle(state.heading - Math.sign(art) * JACKKNIFE_LIMIT);
    if (Math.abs(v) > 0.15) state.speed *= 0.35;
  }
}

export function gearLabel(gear: Gear): string {
  return gear === "D" ? "D  Fram" : "R  Back";
}
