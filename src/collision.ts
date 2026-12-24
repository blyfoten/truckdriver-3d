import { headingForward, headingRight } from "./math";
import {
  TRACTOR,
  TRAILER,
  DOLLY,
  JACKKNIFE_LIMIT,
  DRAWBAR_LIMIT,
  semiArticulationLimit,
  tractorCenter,
  tractorLength,
  trailerCenter,
  trailerLength,
  dollyCenter,
  dollyTrailerFrontOverhang,
} from "./physics";
import type { CircleObs, Obb, Obstacle, RigState } from "./types";

/** Only count body self-hits near the articulation hard stops so >90° pivot stays playable. */
const DRAWBAR_SELF_HIT = DRAWBAR_LIMIT - 0.12;

export function tractorObb(state: RigState): Obb {
  const c = tractorCenter(state);
  return {
    x: c.x,
    z: c.z,
    heading: state.heading,
    halfW: TRACTOR.width * 0.5,
    halfL: tractorLength() * 0.5,
  };
}

export function dollyObb(state: RigState): Obb {
  const c = dollyCenter(state);
  return {
    x: c.x,
    z: c.z,
    heading: state.dollyHeading,
    halfW: DOLLY.width * 0.5,
    halfL: DOLLY.drawbarLength * 0.5 + 0.3,
  };
}

export function trailerObb(state: RigState): Obb {
  const c = trailerCenter(state);
  if (state.rigType === "dolly") {
    const len = dollyTrailerFrontOverhang() + DOLLY.trailerLength + DOLLY.trailerRearOverhang;
    return {
      x: c.x,
      z: c.z,
      heading: state.trailerHeading,
      halfW: TRAILER.width * 0.5,
      halfL: len * 0.5,
    };
  }
  return {
    x: c.x,
    z: c.z,
    heading: state.trailerHeading,
    halfW: TRAILER.width * 0.5,
    halfL: trailerLength() * 0.5,
  };
}

function obbAxes(obb: Obb): [{ x: number; z: number }, { x: number; z: number }] {
  return [headingRight(obb.heading), headingForward(obb.heading)];
}

function projectObb(obb: Obb, axis: { x: number; z: number }): { min: number; max: number } {
  const [right, forward] = obbAxes(obb);
  const c = obb.x * axis.x + obb.z * axis.z;
  const r =
    Math.abs(right.x * axis.x + right.z * axis.z) * obb.halfW +
    Math.abs(forward.x * axis.x + forward.z * axis.z) * obb.halfL;
  return { min: c - r, max: c + r };
}

export function obbOverlap(a: Obb, b: Obb): boolean {
  const axes = [...obbAxes(a), ...obbAxes(b)];
  for (const axis of axes) {
    const pa = projectObb(a, axis);
    const pb = projectObb(b, axis);
    if (pa.max < pb.min || pb.max < pa.min) return false;
  }
  return true;
}

export function obbCircleOverlap(obb: Obb, circle: CircleObs): boolean {
  const f = headingForward(obb.heading);
  const r = headingRight(obb.heading);
  const dx = circle.x - obb.x;
  const dz = circle.z - obb.z;
  const localX = dx * r.x + dz * r.z;
  const localZ = dx * f.x + dz * f.z;
  const cx = Math.max(-obb.halfW, Math.min(obb.halfW, localX));
  const cz = Math.max(-obb.halfL, Math.min(obb.halfL, localZ));
  const ex = localX - cx;
  const ez = localZ - cz;
  return ex * ex + ez * ez <= circle.radius * circle.radius;
}

export function obstacleHitsObb(obb: Obb, obstacle: Obstacle): boolean {
  if (obstacle.kind === "obb") return obbOverlap(obb, obstacle);
  return obbCircleOverlap(obb, obstacle);
}

export function rigCollides(state: RigState, obstacles: Obstacle[]): boolean {
  const tractor = tractorObb(state);
  const trailer = trailerObb(state);

  if (state.rigType === "dolly") {
    const dolly = dollyObb(state);

    if (
      obbOverlap(tractor, dolly) &&
      Math.abs(wrapSafe(state.heading, state.dollyHeading)) > DRAWBAR_SELF_HIT
    ) {
      return true;
    }

    if (
      obbOverlap(dolly, trailer) &&
      Math.abs(wrapSafe(state.dollyHeading, state.trailerHeading)) > JACKKNIFE_LIMIT - 0.18
    ) {
      return true;
    }

    for (const obstacle of obstacles) {
      if (obstacleHitsObb(tractor, obstacle) ||
          obstacleHitsObb(dolly, obstacle) ||
          obstacleHitsObb(trailer, obstacle)) {
        return true;
      }
    }
  } else {
    const selfHitGate = semiArticulationLimit() - 0.18;
    if (
      obbOverlap(tractor, trailer) &&
      Math.abs(wrapSafe(state.heading, state.trailerHeading)) > selfHitGate
    ) {
      return true;
    }
    for (const obstacle of obstacles) {
      if (obstacleHitsObb(tractor, obstacle) || obstacleHitsObb(trailer, obstacle)) {
        return true;
      }
    }
  }
  return false;
}

function wrapSafe(heading1: number, heading2: number): number {
  let a = heading1 - heading2;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
