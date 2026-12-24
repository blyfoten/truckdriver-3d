import type { LevelDef, Obstacle } from "./types";

/** Yard colliders used by physics (level obstacles + warehouse facade + dock bumpers). */
export function buildLevelColliders(level: LevelDef): Obstacle[] {
  const colliders: Obstacle[] = [...level.obstacles];
  addWarehouseColliders(level, colliders);
  addDockColliders(level, colliders);
  return colliders;
}

function addWarehouseColliders(level: LevelDef, colliders: Obstacle[]): void {
  const facade = warehouseFacade(level);
  const heading = facade.rot;
  const width = Math.max(28, level.warehouse.bays * 6.2);
  colliders.push({
    kind: "obb",
    x: facade.x + Math.sin(heading) * 0.45,
    z: facade.z + Math.cos(heading) * 0.45,
    heading,
    halfW: width * 0.5,
    halfL: 0.4,
    height: 9,
    visual: "wall",
  });
}

function addDockColliders(level: LevelDef, colliders: Obstacle[]): void {
  const heading = level.dock.heading;
  const f = { x: Math.sin(heading), z: Math.cos(heading) };
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);
  const hw = level.dock.width * 0.5;
  for (const side of [-1, 1] as const) {
    colliders.push({
      kind: "obb",
      x: level.dock.x + rx * side * (hw + 0.15) + f.x * 0.15,
      z: level.dock.z + rz * side * (hw + 0.15) + f.z * 0.15,
      heading: level.dock.heading,
      halfW: 0.16,
      halfL: 0.38,
      height: 0.4,
      visual: "bumper",
    });
  }
}

/** Same facade placement as yard visuals / colliders. */
export function warehouseFacade(level: LevelDef): { x: number; z: number; rot: number } {
  const rot = level.dock.heading + Math.PI;
  const rearX = Math.sin(rot);
  const rearZ = Math.cos(rot);
  const start = -((level.warehouse.bays - 1) * 6.0) / 2;
  const activeLocalX = start + (level.warehouse.activeBay - 1) * 6.0;
  const rightX = Math.cos(rot);
  const rightZ = -Math.sin(rot);
  return {
    x: level.dock.x + rearX * 1.2 - rightX * activeLocalX,
    z: level.dock.z + rearZ * 1.2 - rightZ * activeLocalX,
    rot,
  };
}
