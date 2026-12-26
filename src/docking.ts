import { clamp, headingForward, headingRight, wrapAngle } from "./math";
import { trailerRear } from "./physics";
import type { DockDef, DockStatus, RigState } from "./types";

export function evaluateDock(state: RigState, dock: DockDef): DockStatus {
  const rear = trailerRear(state);
  const f = headingForward(dock.heading);
  const r = headingRight(dock.heading);
  const dx = rear.x - dock.x;
  const dz = rear.z - dock.z;
  const along = dx * f.x + dz * f.z;
  const lateral = dx * r.x + dz * r.z;
  const angle = wrapAngle(state.trailerHeading - dock.heading);
  const distance = Math.hypot(dx, dz);
  const pos = 1 - clamp((Math.abs(along) + Math.abs(lateral) * 0.8) / 4.5, 0, 1);
  const ang = 1 - clamp(Math.abs(angle) / 0.45, 0, 1);
  const aligned = clamp(pos * 0.65 + ang * 0.35, 0, 1);
  const inside =
    along > -0.75 &&
    along < 1.05 &&
    Math.abs(lateral) < dock.width * 0.28 &&
    Math.abs(angle) < 0.14;
  const stopped = Math.abs(state.speed) < 0.18;
  return { distance, lateral, angle, aligned, inside, stopped };
}

export function scoreStars(omtag: number, collisions: number, time: number, parTime: number): number {
  if (omtag === 0 && collisions === 0 && time <= parTime) return 3;
  if (omtag <= 3 && collisions <= 2) return 2;
  return 1;
}
