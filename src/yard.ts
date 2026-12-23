import * as THREE from "three";
import { headingForward } from "./math";
import {
  asphaltTexture,
  baySignTexture,
  concreteTexture,
  containerTexture,
  stripeTexture,
  warehouseCladdingTexture,
} from "./textures";
import { createParkedTrailerMesh } from "./truckMesh";
import type { DockStatus, LevelDef, Obstacle } from "./types";

export interface YardBuild {
  group: THREE.Group;
  dockZone: THREE.Mesh;
  dockMat: THREE.MeshStandardMaterial;
  colliders: Obstacle[];
}

function meshBox(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildYard(level: LevelDef): YardBuild {
  const group = new THREE.Group();
  const asphalt = new THREE.MeshStandardMaterial({
    map: asphaltTexture(),
    roughness: 0.85,
    color: 0x5c646e,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const concrete = new THREE.MeshStandardMaterial({
    map: concreteTexture(),
    roughness: 0.88,
    metalness: 0.05,
  });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6c737f, roughness: 0.78, metalness: 0.08 });
  const warehouseMat = new THREE.MeshStandardMaterial({
    map: warehouseCladdingTexture(),
    roughness: 0.65,
    metalness: 0.2,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x242a32, roughness: 0.65, metalness: 0.15 });
  const stripe = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.55 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd6ae2a, roughness: 0.5 });

  const spanX = level.bounds.maxX - level.bounds.minX + 18;
  const spanZ = level.bounds.maxZ - level.bounds.minZ + 18;
  // Thin box (not a single-sided plane) so cab-camera winding can never hide asphalt.
  const ground = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.08, spanZ), asphalt);
  ground.position.set(
    (level.bounds.minX + level.bounds.maxX) * 0.5,
    -0.04,
    (level.bounds.minZ + level.bounds.maxZ) * 0.5,
  );
  ground.receiveShadow = true;
  group.add(ground);

  addWarehouse(group, level, warehouseMat, darkMat, concrete, stripe);
  addDockHardware(group, level, stripe, yellow, darkMat);

  const colliders: Obstacle[] = [...level.obstacles];
  addWarehouseColliders(level, colliders);
  addDockColliders(level, colliders);

  for (const obstacle of level.obstacles) {
    group.add(obstacleMesh(obstacle, wallMat, concrete, stripe, darkMat));
  }

  for (const guide of level.guides) {
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(guide.width, guide.length),
      new THREE.MeshStandardMaterial({ color: 0xe8d27a, roughness: 0.7, side: THREE.DoubleSide }),
    );
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = -guide.heading;
    line.position.set(guide.x, 0.02, guide.z);
    group.add(line);
  }

  const dockMat = new THREE.MeshStandardMaterial({
    color: 0xd08a22,
    transparent: true,
    opacity: 0.55,
    emissive: 0x8a4e08,
    emissiveIntensity: 0.35,
    roughness: 0.6,
  });
  const dockZone = new THREE.Mesh(new THREE.PlaneGeometry(level.dock.width, 4.4), dockMat);
  dockZone.rotation.x = -Math.PI / 2;
  const back = headingForward(level.dock.heading);
  dockZone.position.set(
    level.dock.x - back.x * 2.1,
    0.03,
    level.dock.z - back.z * 2.1,
  );
  dockZone.rotation.z = -level.dock.heading;
  group.add(dockZone);

  const outline = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.5, 24),
    new THREE.MeshBasicMaterial({ color: 0xf0c14a, side: THREE.DoubleSide }),
  );
  outline.rotation.x = -Math.PI / 2;
  outline.position.set(level.dock.x, 0.04, level.dock.z);
  group.add(outline);

  addLamps(group, level);

  return { group, dockZone, dockMat, colliders };
}

export function updateDockZone(build: YardBuild, status: DockStatus): void {
  const t = status.aligned;
  const amber = new THREE.Color(0xd08a22);
  const green = new THREE.Color(0x3fbf6a);
  build.dockMat.color.copy(amber).lerp(green, t);
  build.dockMat.emissive.copy(new THREE.Color(0x8a4e08).lerp(new THREE.Color(0x1d7a3a), t));
  build.dockMat.opacity = 0.42 + t * 0.28;
}

function addWarehouse(
  group: THREE.Group,
  level: LevelDef,
  warehouseMat: THREE.Material,
  darkMat: THREE.Material,
  concrete: THREE.Material,
  stripe: THREE.Material,
): void {
  const facade = warehouseFacade(level);
  const building = new THREE.Group();
  const width = Math.max(28, level.warehouse.bays * 6.2);
  building.add(meshBox(width, 9.2, level.warehouse.depth, warehouseMat, 0, 4.6, level.warehouse.depth * 0.5));
  building.add(meshBox(width + 0.4, 0.4, level.warehouse.depth + 0.4, darkMat, 0, 9.3, level.warehouse.depth * 0.5));

  const bayW = 4.6;
  const start = -((level.warehouse.bays - 1) * 6.0) / 2;
  for (let i = 0; i < level.warehouse.bays; i++) {
    const bay = i + 1;
    const x = start + i * 6.0;
    const active = bay === level.warehouse.activeBay;
    building.add(meshBox(bayW, 4.6, 0.3, darkMat, x, 2.4, 0.05));
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.65),
      new THREE.MeshBasicMaterial({ map: baySignTexture(bay, active) }),
    );
    sign.position.set(x, 5.3, -0.02);
    building.add(sign);
    if (active) {
      building.add(meshBox(0.28, 1.1, 0.7, stripe, x - bayW * 0.5 - 0.2, 0.55, -0.45));
      building.add(meshBox(0.28, 1.1, 0.7, stripe, x + bayW * 0.5 + 0.2, 0.55, -0.45));
    }
    building.add(meshBox(bayW + 0.4, 0.12, 1.6, concrete, x, 0.06, -0.7));
  }

  building.position.set(facade.x, 0, facade.z);
  building.rotation.y = facade.rot;
  group.add(building);
}

function warehouseFacade(level: LevelDef): { x: number; z: number; rot: number } {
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

function addDockHardware(
  group: THREE.Group,
  level: LevelDef,
  stripe: THREE.Material,
  yellow: THREE.Material,
  darkMat: THREE.Material,
): void {
  const f = headingForward(level.dock.heading);
  const rx = Math.cos(level.dock.heading);
  const rz = -Math.sin(level.dock.heading);
  const hw = level.dock.width * 0.5;
  for (const side of [-1, 1]) {
    const bumper = meshBox(0.28, 0.38, 0.7, stripe, 0, 0.28, 0);
    bumper.position.set(
      level.dock.x + rx * side * (hw + 0.15) + f.x * 0.15,
      0.28,
      level.dock.z + rz * side * (hw + 0.15) + f.z * 0.15,
    );
    bumper.rotation.y = level.dock.heading;
    group.add(bumper);
  }
  const plate = meshBox(level.dock.width, 0.08, 1.1, yellow, 0, 0.05, 0);
  plate.position.set(level.dock.x + f.x * 0.4, 0.05, level.dock.z + f.z * 0.4);
  plate.rotation.y = level.dock.heading;
  group.add(plate);
  const door = meshBox(level.dock.width - 0.3, 4.2, 0.12, darkMat, 0, 2.2, 0);
  door.position.set(level.dock.x + f.x * 0.85, 2.2, level.dock.z + f.z * 0.85);
  door.rotation.y = level.dock.heading;
  group.add(door);
}

function addDockColliders(level: LevelDef, colliders: Obstacle[]): void {
  const f = headingForward(level.dock.heading);
  const rx = Math.cos(level.dock.heading);
  const rz = -Math.sin(level.dock.heading);
  const hw = level.dock.width * 0.5;
  for (const side of [-1, 1]) {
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

function obstacleMesh(
  obstacle: Obstacle,
  wallMat: THREE.Material,
  concrete: THREE.Material,
  stripe: THREE.Material,
  darkMat: THREE.Material,
): THREE.Object3D {
  if (obstacle.kind === "circle") {
    const group = new THREE.Group();
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(obstacle.radius, obstacle.radius * 1.05, obstacle.height, 12),
      stripe,
    );
    post.position.set(obstacle.x, obstacle.height * 0.5, obstacle.z);
    post.castShadow = true;
    group.add(post);
    return group;
  }

  if (obstacle.visual === "trailer") {
    const mesh = createParkedTrailerMesh(obstacle.color ?? 0x8b939c);
    mesh.position.set(obstacle.x, 0, obstacle.z);
    mesh.rotation.y = obstacle.heading;
    return mesh;
  }

  const group = new THREE.Group();
  group.position.set(obstacle.x, 0, obstacle.z);
  group.rotation.y = obstacle.heading;
  const w = obstacle.halfW * 2;
  const l = obstacle.halfL * 2;
  const h = obstacle.height;

  if (obstacle.visual === "van") {
    group.add(meshBox(w, h * 0.72, l, new THREE.MeshStandardMaterial({ color: obstacle.color ?? 0xd8d2c4, roughness: 0.55 }), 0, h * 0.42, 0));
    group.add(meshBox(w * 0.92, h * 0.28, l * 0.38, new THREE.MeshStandardMaterial({ color: 0x7aa0b8, transparent: true, opacity: 0.45 }), 0, h * 0.72, l * 0.22));
    return group;
  }
  if (obstacle.visual === "container") {
    const hex = `#${(obstacle.color ?? 0x3d6b4f).toString(16).padStart(6, "0")}`;
    group.add(
      meshBox(
        w,
        h,
        l,
        new THREE.MeshStandardMaterial({ map: containerTexture(hex), roughness: 0.58, metalness: 0.25 }),
        0,
        h * 0.5,
        0,
      ),
    );
    return group;
  }
  if (obstacle.visual === "barrier") {
    group.add(meshBox(w, h, l, concrete, 0, h * 0.5, 0));
    group.add(meshBox(w + 0.04, 0.12, l + 0.04, stripe, 0, h * 0.72, 0));
    return group;
  }
  if (obstacle.visual === "fence" || obstacle.visual === "wall") {
    group.add(meshBox(w, h, l, wallMat, 0, h * 0.5, 0));
    return group;
  }
  group.add(meshBox(w, h, l, darkMat, 0, h * 0.5, 0));
  return group;
}

function addLamps(group: THREE.Group, level: LevelDef): void {
  const positions = [
    [level.bounds.minX + 4, level.bounds.minZ + 4],
    [level.bounds.maxX - 4, level.bounds.minZ + 4],
    [level.bounds.minX + 4, level.bounds.maxZ - 6],
    [level.bounds.maxX - 4, level.bounds.maxZ - 6],
  ];
  for (const [x, z] of positions) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 7.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x4a515a, metalness: 0.5, roughness: 0.4 }),
    );
    pole.position.set(x, 3.6, z);
    pole.castShadow = true;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.12, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0x887744, emissiveIntensity: 0.6 }),
    );
    head.position.set(x, 7.15, z);
    group.add(pole, head);
  }
}
