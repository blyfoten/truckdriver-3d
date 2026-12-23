import * as THREE from "three";
import { headingForward } from "./math";
import {
  asphaltTexture,
  baySignTexture,
  concreteTexture,
  concreteWallTexture,
  containerTexture,
  grassTerrainTexture,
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
  rotors: THREE.Object3D[];
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function meshBox(
  w: number,
  h: number,
  d: number,
  material: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  cast = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildYard(level: LevelDef): YardBuild {
  const group = new THREE.Group();
  const rotors: THREE.Object3D[] = [];

  const asphalt = new THREE.MeshStandardMaterial({
    map: asphaltTexture(),
    roughness: 0.84,
    color: 0x626a74,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const concrete = new THREE.MeshStandardMaterial({
    map: concreteTexture(),
    roughness: 0.88,
    metalness: 0.05,
  });
  const wallPlainMat = new THREE.MeshStandardMaterial({
    map: concreteWallTexture("plain"),
    roughness: 0.9,
    metalness: 0.04,
  });
  const wallGrafAMat = new THREE.MeshStandardMaterial({
    map: concreteWallTexture("graffitiA"),
    roughness: 0.86,
    metalness: 0.04,
  });
  const wallGrafBMat = new THREE.MeshStandardMaterial({
    map: concreteWallTexture("graffitiB"),
    roughness: 0.86,
    metalness: 0.04,
  });
  const wallCapMat = new THREE.MeshStandardMaterial({
    color: 0xaab0b6,
    roughness: 0.82,
    metalness: 0.06,
  });
  const warehouseMat = new THREE.MeshStandardMaterial({
    map: warehouseCladdingTexture(),
    roughness: 0.64,
    metalness: 0.2,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x242a32, roughness: 0.65, metalness: 0.15 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8b95a0, roughness: 0.42, metalness: 0.65 });
  const stripe = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.55 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd6ae2a, roughness: 0.5 });

  const spanX = level.bounds.maxX - level.bounds.minX + 12;
  const spanZ = level.bounds.maxZ - level.bounds.minZ + 12;
  const yardMidX = (level.bounds.minX + level.bounds.maxX) * 0.5;
  const yardMidZ = (level.bounds.minZ + level.bounds.maxZ) * 0.5;

  // Yard asphalt pad (thin box so cab-camera winding never hides asphalt)
  const ground = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.08, spanZ), asphalt);
  ground.position.set(yardMidX, -0.04, yardMidZ);
  ground.receiveShadow = true;
  group.add(ground);

  // Expansive Nordic meadow / woodland terrain outside the yard
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 360),
    new THREE.MeshStandardMaterial({
      map: grassTerrainTexture(),
      roughness: 0.96,
      metalness: 0.01,
    }),
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(yardMidX, -0.1, yardMidZ);
  outerGround.receiveShadow = true;
  group.add(outerGround);

  addWarehouse(group, level, warehouseMat, darkMat, concrete, stripe);
  addDockHardware(group, level, stripe, yellow, darkMat);

  const colliders: Obstacle[] = [...level.obstacles];
  addWarehouseColliders(level, colliders);
  addDockColliders(level, colliders);

  let wallCounter = 0;
  for (const obstacle of level.obstacles) {
    if (obstacle.kind === "obb" && (obstacle.visual === "wall" || obstacle.visual === "fence")) {
      group.add(
        buildConcreteWallMesh(
          obstacle,
          wallCounter++,
          wallPlainMat,
          wallGrafAMat,
          wallGrafBMat,
          wallCapMat,
          steelMat,
        ),
      );
    } else {
      group.add(obstacleMesh(obstacle, wallPlainMat, concrete, stripe, darkMat));
    }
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

  addLamps(group, level, concrete);
  addSurroundingScenery(group, level, rotors);

  return { group, dockZone, dockMat, colliders, rotors };
}

/**
 * Builds a realistic segmented precast concrete wall with expansion pilasters,
 * top concrete coping, curb plinth, optional security wire top, and tasteful graffiti spans.
 */
function buildConcreteWallMesh(
  obstacle: Extract<Obstacle, { kind: "obb" }>,
  wallIdx: number,
  plainMat: THREE.Material,
  grafAMat: THREE.Material,
  grafBMat: THREE.Material,
  capMat: THREE.Material,
  steelMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(obstacle.x, 0, obstacle.z);
  group.rotation.y = obstacle.heading;

  const w = obstacle.halfW * 2;
  const l = obstacle.halfL * 2;
  const h = obstacle.height;

  // In this codebase, wall() defines walls stretched along local X (width = w, thickness = l)
  const alongX = w >= l;
  const totalLen = alongX ? w : l;
  const thick = alongX ? l : w;
  const segTarget = 12.0;
  const segCount = Math.max(1, Math.round(totalLen / segTarget));
  const segLen = totalLen / segCount;

  // Precast concrete wall segments (mix of weathered plain concrete and street-art graffiti panels)
  for (let i = 0; i < segCount; i++) {
    const pos = -totalLen * 0.5 + (i + 0.5) * segLen;
    // Place graffiti naturally on select panels (including visible forward/side spans!)
    const hash = (wallIdx * 7 + i * 3) % 5;
    const faceMat = hash === 1 ? grafAMat : hash === 3 ? grafBMat : plainMat;

    const mats = alongX
      ? [capMat, capMat, capMat, capMat, faceMat, faceMat]
      : [faceMat, faceMat, capMat, capMat, capMat, capMat];

    const seg = meshBox(
      alongX ? segLen : thick,
      h,
      alongX ? thick : segLen,
      mats,
      alongX ? pos : 0,
      h * 0.5,
      alongX ? 0 : pos,
      true,
    );
    group.add(seg);
  }

  // Precast concrete top coping cap + lower curb plinth
  group.add(
    meshBox(
      alongX ? totalLen + 0.16 : thick + 0.18,
      0.16,
      alongX ? thick + 0.18 : totalLen + 0.16,
      capMat,
      0,
      h + 0.08,
      0,
      false,
    ),
  );
  group.add(
    meshBox(
      alongX ? totalLen + 0.12 : thick + 0.22,
      0.24,
      alongX ? thick + 0.22 : totalLen + 0.12,
      capMat,
      0,
      0.12,
      0,
      false,
    ),
  );

  // Structural vertical concrete pilasters aligned cleanly to panel seams (framing graffiti murals!)
  const pilCount = segCount + 1;
  for (let i = 0; i < pilCount; i++) {
    const p = -totalLen * 0.5 + i * segLen;
    group.add(
      meshBox(
        alongX ? 0.44 : thick + 0.24,
        h + 0.18,
        alongX ? thick + 0.24 : 0.44,
        capMat,
        alongX ? p : 0,
        (h + 0.18) * 0.5,
        alongX ? 0 : p,
        true,
      ),
    );

    // Tall perimeter walls (>= 3.2m): add galvanized steel angled security fence arms on pilasters
    if (h >= 3.2) {
      const post = meshBox(
        0.055,
        0.62,
        0.055,
        steelMat,
        alongX ? p : 0,
        h + 0.42,
        alongX ? 0 : p,
        false,
      );
      group.add(post);
    }
  }

  // Horizontal steel security wire strands along top of tall perimeter walls
  if (h >= 3.2) {
    for (const wy of [h + 0.34, h + 0.50, h + 0.66]) {
      group.add(
        meshBox(
          alongX ? totalLen : 0.025,
          0.025,
          alongX ? 0.025 : totalLen,
          steelMat,
          0,
          wy,
          0,
          false,
        ),
      );
    }
  }

  return group;
}

/**
 * Adds lush Scandinavian pine/spruce forest, birch trees, rolling distant hills,
 * neighboring logistics roofs, and gently spinning distant wind turbines outside the yard!
 */
function addSurroundingScenery(group: THREE.Group, level: LevelDef, rotors: THREE.Object3D[]): void {
  const rand = seeded(level.id * 9973 + 101);
  const { minX, maxX, minZ, maxZ } = level.bounds;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.94 });
  const birchBarkMat = new THREE.MeshStandardMaterial({ color: 0xdedbd4, roughness: 0.85 });
  const pineMats = [
    new THREE.MeshStandardMaterial({ color: 0x264831, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0x2f5638, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0x203e2c, roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: 0x3b633c, roughness: 0.86 }),
  ];
  const birchLeafMat = new THREE.MeshStandardMaterial({ color: 0x678a44, roughness: 0.84 });

  const makeSpruce = (x: number, z: number, scale: number) => {
    const tree = new THREE.Group();
    tree.position.set(x, -0.08, z);

    const trunkH = 3.0 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16 * scale, 0.28 * scale, trunkH, 7),
      trunkMat,
    );
    trunk.position.y = trunkH * 0.5;
    tree.add(trunk);

    const foliageMat = pineMats[Math.floor(rand() * pineMats.length)];
    // Natural layered Nordic spruce silhouette with soft irregular bough clusters
    const tiers: Array<[number, number, number]> = [
      [2.2 * scale, 3.3 * scale, 3.6 * scale],
      [1.9 * scale, 3.0 * scale, 5.4 * scale],
      [1.5 * scale, 2.8 * scale, 7.1 * scale],
      [1.1 * scale, 2.4 * scale, 8.6 * scale],
      [0.65 * scale, 1.9 * scale, 9.8 * scale],
    ];
    for (const [r, h, y] of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 11), foliageMat);
      cone.position.set((rand() - 0.5) * 0.18 * scale, y, (rand() - 0.5) * 0.18 * scale);
      cone.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI, (rand() - 0.5) * 0.06);
      tree.add(cone);
    }
    group.add(tree);
  };

  const makeBirch = (x: number, z: number, scale: number) => {
    const tree = new THREE.Group();
    tree.position.set(x, -0.08, z);
    const trunkH = 4.8 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.10 * scale, 0.16 * scale, trunkH, 7),
      birchBarkMat,
    );
    trunk.position.y = trunkH * 0.5;
    tree.add(trunk);

    for (const [ox, oy, oz, r] of [
      [0, 5.8, 0, 1.85],
      [0.95, 5.0, 0.55, 1.35],
      [-0.85, 5.2, -0.45, 1.45],
      [0.2, 6.9, -0.3, 1.2],
    ] as const) {
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(r * scale, 1), birchLeafMat);
      crown.position.set(ox * scale, oy * scale, oz * scale);
      tree.add(crown);
    }
    group.add(tree);
  };

  // Ring of lush Nordic forest encircling the yard outside all 4 perimeter walls
  const margin = 8.5;
  const ringCount = 92;
  for (let i = 0; i < ringCount; i++) {
    const angle = (i / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.05;
    const distBand = rand() < 0.55 ? 4 + rand() * 14 : 18 + rand() * 34;
    // Project point outside the rectangular yard bounds
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const halfX = (maxX - minX) * 0.5 + margin;
    const halfZ = (maxZ - minZ) * 0.5 + margin;
    const scaleToEdge = Math.min(
      Math.abs(dirX) > 0.001 ? halfX / Math.abs(dirX) : 999,
      Math.abs(dirZ) > 0.001 ? halfZ / Math.abs(dirZ) : 999,
    );
    const px = cx + dirX * (scaleToEdge + distBand);
    const pz = cz + dirZ * (scaleToEdge + distBand);

    // Keep clear of warehouse back footprint so trees don't poke through the warehouse roof
    if (
      (level.warehouse.side === "north" && pz > maxZ - 2 && pz < maxZ + 12 && Math.abs(px - cx) < 22) ||
      (level.warehouse.side === "east" && px > maxX - 2 && px < maxX + 12 && Math.abs(pz - cz) < 22)
    ) {
      continue;
    }

    const scale = 0.85 + rand() * 0.72;
    if (rand() < 0.22) makeBirch(px, pz, scale);
    else makeSpruce(px, pz, scale);
  }

  // Soft distant rolling Nordic hills ringing the far horizon (guaranteed clear of all yard bounds!)
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x4b6450, roughness: 0.95, metalness: 0.0 });
  const farHillMat = new THREE.MeshStandardMaterial({ color: 0x627c70, roughness: 0.96, metalness: 0.0 });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (rand() - 0.5) * 0.14;
    const hillW = 24 + rand() * 20;
    const r = 128 + hillW * 0.4 + rand() * 26;
    const hillH = 8 + rand() * 13;
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      i % 2 === 0 ? hillMat : farHillMat,
    );
    hill.scale.set(hillW, hillH, hillW * (0.65 + rand() * 0.35));
    hill.position.set(cx + Math.cos(a) * r, -0.5, cz + Math.sin(a) * r);
    group.add(hill);
  }

  // Neighboring sunlit industrial estate buildings & silos in the distance
  const neighborWall = new THREE.MeshStandardMaterial({ color: 0xc8c3ba, roughness: 0.78 });
  const neighborRoof = new THREE.MeshStandardMaterial({ color: 0x384654, roughness: 0.65 });
  const siloMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.42, metalness: 0.45 });

  for (const [nx, nz, nw, nh, nd] of [
    [cx - 64, cz - 48, 26, 9.5, 16],
    [cx + 68, cz - 42, 22, 8.5, 18],
    [cx - 58, cz + 44, 24, 10.5, 15],
  ] as const) {
    group.add(meshBox(nw, nh, nd, neighborWall, nx, nh * 0.5 - 0.1, nz, false));
    group.add(meshBox(nw + 0.6, 0.5, nd + 0.6, neighborRoof, nx, nh + 0.1, nz, false));
  }
  // Distant stainless storage silos
  for (const [sx, sz] of [[cx + 56, cz - 54], [cx + 63, cz - 54]] as const) {
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 13.5, 16), siloMat);
    silo.position.set(sx, 6.7, sz);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(2.9, 2.2, 16), siloMat);
    dome.position.set(sx, 14.5, sz);
    group.add(silo, dome);
  }

  // Two sleek Nordic white wind turbines in the far distance with gently spinning blades!
  const turbineMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.35, metalness: 0.15 });
  const redTipMat = new THREE.MeshStandardMaterial({ color: 0xd83428, roughness: 0.45 });
  for (const [tx, tz, rotY] of [
    [cx - 32, cz - 88, 0.25],
    [cx + 46, cz - 96, 0.35],
  ] as const) {
    const turb = new THREE.Group();
    turb.position.set(tx, -0.1, tz);
    turb.rotation.y = rotY;

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.45, 42, 12), turbineMat);
    tower.position.y = 21;
    turb.add(tower);

    const nacelle = meshBox(2.2, 2.2, 5.2, turbineMat, 0, 42.2, 0.4, false);
    turb.add(nacelle);

    const rotor = new THREE.Group();
    rotor.position.set(0, 42.2, 3.1);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.2, 12), turbineMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.8;
    rotor.add(nose);

    for (let b = 0; b < 3; b++) {
      const bladeWrap = new THREE.Group();
      bladeWrap.rotation.z = (b / 3) * Math.PI * 2;
      const blade = meshBox(0.82, 17.5, 0.24, turbineMat, 0, 9.2, 0, false);
      const tip = meshBox(0.55, 2.2, 0.25, redTipMat, 0, 17.4, 0, false);
      bladeWrap.add(blade, tip);
      rotor.add(bladeWrap);
    }
    rotor.rotation.z = rand() * Math.PI * 2;
    turb.add(rotor);
    rotors.push(rotor);
    group.add(turb);
  }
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

function addLamps(group: THREE.Group, level: LevelDef, concrete: THREE.Material): void {
  const positions = [
    [level.bounds.minX + 3.5, level.bounds.minZ + 3.5],
    [level.bounds.maxX - 3.5, level.bounds.minZ + 3.5],
    [level.bounds.minX + 3.5, level.bounds.maxZ - 5.5],
    [level.bounds.maxX - 3.5, level.bounds.maxZ - 5.5],
  ];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x56606b, metalness: 0.55, roughness: 0.38 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.4, roughness: 0.5 });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: 0xffd890,
    emissiveIntensity: 0.9,
  });

  for (const [x, z] of positions) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.75, 10), concrete);
    base.position.set(x, 0.375, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 8.4, 10), poleMat);
    pole.position.set(x, 4.4, z);
    pole.castShadow = true;
    const arm = meshBox(1.3, 0.1, 0.14, poleMat, x, 8.55, z, false);
    const head = meshBox(1.1, 0.16, 0.42, headMat, x, 8.64, z, false);
    const lens = meshBox(0.95, 0.05, 0.34, lensMat, x, 8.54, z, false);
    group.add(base, pole, arm, head, lens);
  }
}
