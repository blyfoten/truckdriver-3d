import {
  obstacleHitsObb,
  tractorObb,
  trailerObb,
  dollyObb,
} from "./collision";
import { buildLevelColliders } from "./levelColliders";
import { headingForward } from "./math";
import { createRig } from "./physics";
import type { LevelDef, Obstacle, RigState, RigType, SpawnDef } from "./types";

/** Minimum gap (meters) between any rig OBB and world obstacles at spawn. */
export const SPAWN_CLEARANCE = 0.55;

const SHIFT_STEP = 0.2;
const MAX_SHIFT = 32;

/**
 * Place the rig so the full articulated length clears walls/obstacles.
 * Shifts the tractor forward along spawn heading (and straightens a kinked
 * trailer if needed) until every unit has positive clearance.
 */
export function fitRigSpawn(
  level: LevelDef,
  rigType: RigType,
  clearance: number = SPAWN_CLEARANCE,
): SpawnDef {
  const colliders = buildLevelColliders(level);
  const base = level.spawn;
  const forward = headingForward(base.heading);
  const trailerOptions = uniqueAngles([base.trailerHeading, base.heading]);

  for (const trailerHeading of trailerOptions) {
    for (let shift = 0; shift <= MAX_SHIFT + 1e-6; shift += SHIFT_STEP) {
      const x = base.x + forward.x * shift;
      const z = base.z + forward.z * shift;
      const rig = createRig(x, z, base.heading, trailerHeading, rigType);
      if (spawnPoseClear(rig, colliders, level, clearance)) {
        return { x, z, heading: base.heading, trailerHeading };
      }
    }
  }

  // Last resort: largest forward shift with a straight trailer.
  const fallbackShift = MAX_SHIFT;
  return {
    x: base.x + forward.x * fallbackShift,
    z: base.z + forward.z * fallbackShift,
    heading: base.heading,
    trailerHeading: base.heading,
  };
}

export function createFittedRig(level: LevelDef, rigType: RigType): RigState {
  const spawn = fitRigSpawn(level, rigType);
  return createRig(spawn.x, spawn.z, spawn.heading, spawn.trailerHeading, rigType);
}

/** True when every rig segment clears inflated obstacles and stays in bounds. */
export function spawnPoseClear(
  state: RigState,
  colliders: Obstacle[],
  level: LevelDef,
  clearance: number = SPAWN_CLEARANCE,
): boolean {
  if (rigHitsWorld(state, colliders, clearance)) return false;
  return rigInsideBounds(state, level.bounds, clearance);
}

export function rigHitsWorld(
  state: RigState,
  obstacles: Obstacle[],
  clearance: number = 0,
): boolean {
  const inflated = clearance > 0 ? obstacles.map((o) => inflateObstacle(o, clearance)) : obstacles;
  const parts = rigParts(state);
  for (const part of parts) {
    for (const obstacle of inflated) {
      if (obstacleHitsObb(part, obstacle)) return true;
    }
  }
  return false;
}

/** Smallest positive clearance to any obstacle (0 if overlapping). */
export function minRigClearance(state: RigState, obstacles: Obstacle[]): number {
  // Probe by binary-searching the largest margin that still clears.
  if (rigHitsWorld(state, obstacles, 0)) return 0;
  let lo = 0;
  let hi = 4;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    if (rigHitsWorld(state, obstacles, mid)) hi = mid;
    else lo = mid;
  }
  return lo;
}

function rigParts(state: RigState) {
  const parts = [tractorObb(state), trailerObb(state)];
  if (state.rigType === "dolly") parts.splice(1, 0, dollyObb(state));
  return parts;
}

function inflateObstacle(obstacle: Obstacle, margin: number): Obstacle {
  if (obstacle.kind === "circle") {
    return { ...obstacle, radius: obstacle.radius + margin };
  }
  return {
    ...obstacle,
    halfW: obstacle.halfW + margin,
    halfL: obstacle.halfL + margin,
  };
}

function rigInsideBounds(
  state: RigState,
  bounds: LevelDef["bounds"],
  clearance: number,
): boolean {
  const pad = clearance + 0.4; // perimeter wall half-thickness ≈ 0.38
  const minX = bounds.minX + pad;
  const maxX = bounds.maxX - pad;
  const minZ = bounds.minZ + pad;
  const maxZ = bounds.maxZ - pad;
  for (const part of rigParts(state)) {
    const extent = Math.hypot(part.halfW, part.halfL);
    if (
      part.x - extent < minX ||
      part.x + extent > maxX ||
      part.z - extent < minZ ||
      part.z + extent > maxZ
    ) {
      // Tight OBB corner test against axis-aligned yard (walls are axis-aligned).
      const corners = obbCorners(part);
      for (const c of corners) {
        if (c.x < minX || c.x > maxX || c.z < minZ || c.z > maxZ) return false;
      }
    }
  }
  return true;
}

function obbCorners(obb: { x: number; z: number; heading: number; halfW: number; halfL: number }) {
  const fx = Math.sin(obb.heading);
  const fz = Math.cos(obb.heading);
  const rx = Math.cos(obb.heading);
  const rz = -Math.sin(obb.heading);
  const signs: Array<[number, number]> = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];
  return signs.map(([sw, sl]) => ({
    x: obb.x + rx * obb.halfW * sw + fx * obb.halfL * sl,
    z: obb.z + rz * obb.halfW * sw + fz * obb.halfL * sl,
  }));
}

function uniqueAngles(values: number[]): number[] {
  const out: number[] = [];
  for (const v of values) {
    if (!out.some((o) => Math.abs(wrapSmall(o - v)) < 1e-4)) out.push(v);
  }
  return out;
}

function wrapSmall(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}
