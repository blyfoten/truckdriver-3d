import * as THREE from "three";
import { mergeStatic } from "./mergeStatic";
import { headingForward } from "./math";
import { buildForest, buildLeaves } from "./forest";
import { photo } from "./photos";
import type { QualitySettings } from "./quality";
import { asphaltMaterial, concreteMaterial, containerMaterial, sheetMaterial, surface, surfaceUniforms, weather } from "./surfaces";
import { baySignTexture, graffitiTexture, stripeTexture } from "./textures";
import { createParkedTrailerMesh, disposeMaterial } from "./truckMesh";
import { buildLevelColliders, warehouseFacade } from "./levelColliders";
import type { DockStatus, LevelDef, Obstacle } from "./types";

export interface YardBuild {
  group: THREE.Group;
  dockZone: THREE.Mesh;
  dockMat: THREE.MeshStandardMaterial;
  colliders: Obstacle[];
  /** Everything lying on the ground; left out of what puddles reflect. */
  ground: THREE.Object3D[];
  /** Arrow above the dock, shown in the overhead views only. */
  marker: THREE.Object3D;
}

export function disposeYard(yard: YardBuild): void {
  yard.group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
    obj.geometry.dispose();
    disposeMaterial(obj.material);
  });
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

export function buildYard(level: LevelDef, quality: QualitySettings): YardBuild {
  const group = new THREE.Group();
  const rand = seeded(level.id * 9973 + 101);

  const { minX, maxX, minZ, maxZ } = level.bounds;
  surfaceUniforms.yard.value.set(minX, minZ, maxX, maxZ);
  const asphalt = asphaltMaterial(!quality.post);
  const concrete = concreteMaterial();
  const wallPlainMat = concreteMaterial(0xdcdcdc, true);
  const wallCapMat = concreteMaterial(0xcfcfcf, true);
  const graffiti = (["graffitiA", "graffitiB"] as const).map(
    (variant) =>
      new THREE.MeshStandardMaterial({
        map: graffitiTexture(variant),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        roughness: 0.8,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
  );
  // Falu red, as on any Swedish building that wants to be seen against a forest.
  const warehouseMat = sheetMaterial(0x8e3a2a);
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
  // Moved in the geometry: the shader finds puddles and leaves by position in the yard.
  ground.geometry.translate(yardMidX, -0.04, yardMidZ);
  ground.receiveShadow = true;
  group.add(ground);

  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    surface(
      new THREE.MeshStandardMaterial({
        map: photo("leaves-ground-color"),
        normalMap: photo("leaves-ground-normal"),
        color: 0xc4935f,
        roughness: 0.95,
        metalness: 0,
      }),
      { FOREST_FLOOR: "" },
    ),
  );
  const floorUv = outerGround.geometry.getAttribute("uv");
  for (let i = 0; i < floorUv.count; i++) floorUv.setXY(i, floorUv.getX(i) * 140, floorUv.getY(i) * 140);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(yardMidX, -0.1, yardMidZ);
  outerGround.receiveShadow = true;
  group.add(outerGround);

  addWarehouse(group, level, warehouseMat, darkMat, concrete, stripe);
  addDockHardware(group, level, stripe, yellow, darkMat);

  const colliders: Obstacle[] = buildLevelColliders(level);

  let wallCounter = 0;
  for (const obstacle of level.obstacles) {
    if (obstacle.kind === "obb" && (obstacle.visual === "wall" || obstacle.visual === "fence")) {
      group.add(
        buildConcreteWallMesh(
          obstacle,
          wallCounter++,
          wallPlainMat,
          graffiti,
          wallCapMat,
          steelMat,
        ),
      );
    } else {
      group.add(obstacleMesh(obstacle, wallPlainMat, concrete, stripe, darkMat));
    }
  }

  const lines = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    color: 0xe8c65a,
    roughness: 0.6,
    map: wornPaintTexture(),
    alphaTest: 0.35,
    alphaToCoverage: true,
  });
  for (const guide of level.guides) {
    const shape = new THREE.PlaneGeometry(guide.width, guide.length);
    const uv = shape.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * guide.width, (uv.getY(i) * guide.length) / 4);
    const line = new THREE.Mesh(shape, paint);
    line.receiveShadow = true;
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = guide.heading;
    line.position.set(guide.x, 0.02, guide.z);
    lines.add(line);
  }
  group.add(lines);

  // Painted target zone on the asphalt in front of the dock, where the trailer should end up.
  const zoneLength = 11;
  const dockMat = new THREE.MeshStandardMaterial({
    color: 0xd08a22,
    transparent: true,
    opacity: 0.5,
    emissive: 0x8a4e08,
    emissiveIntensity: 0.6,
    roughness: 0.6,
    depthWrite: false,
  });
  const dockZone = new THREE.Mesh(new THREE.PlaneGeometry(level.dock.width - 0.4, zoneLength), dockMat);
  const out = headingForward(level.dock.heading);
  dockZone.rotation.x = -Math.PI / 2;
  dockZone.rotation.z = level.dock.heading;
  dockZone.position.set(
    level.dock.x + out.x * (zoneLength * 0.5 - 0.6),
    0.015,
    level.dock.z + out.z * (zoneLength * 0.5 - 0.6),
  );
  group.add(dockZone);

  const marker = new THREE.Group();
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xffc23d, fog: false });
  const head = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 4), markerMat);
  head.rotation.x = Math.PI;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 0.8), markerMat);
  shaft.position.y = 2.1;
  marker.add(head, shaft);
  marker.position.set(level.dock.x + out.x * 5, 6.5, level.dock.z + out.z * 5);
  marker.visible = false;
  group.add(marker);

  addLamps(group, level, concrete);
  const leaves = buildLeaves(level, rand, quality.leaves);
  const forest = buildForest(level, rand, quality.trees);
  group.add(leaves, forest);

  const flat = [ground, outerGround, leaves, dockZone, lines];
  mergeStatic(group, [marker, forest, ...flat]);
  mergeStatic(lines);
  return { group, dockZone, dockMat, colliders, ground: flat, marker };
}

/**
 * Builds a realistic segmented precast concrete wall with expansion pilasters,
 * top concrete coping, curb plinth, optional security wire top, and tasteful graffiti spans.
 */
function buildConcreteWallMesh(
  obstacle: Extract<Obstacle, { kind: "obb" }>,
  wallIdx: number,
  plainMat: THREE.Material,
  graffiti: THREE.Material[],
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
    const seg = meshBox(alongX ? segLen : thick, h, alongX ? thick : segLen, plainMat, alongX ? pos : 0, h * 0.5, alongX ? 0 : pos);
    group.add(seg);
    // Street art on some panels, on both sides of the wall.
    const hash = (wallIdx * 7 + i * 3) % 5;
    const art = hash === 1 ? graffiti[0] : hash === 3 ? graffiti[1] : null;
    if (art && h > 1.5) {
      for (const side of [-1, 1]) {
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(segLen - 0.6, h * 2.6), h - 0.5), art);
        const off = side * (thick * 0.5 + 0.012);
        sheet.position.set(alongX ? pos : off, h * 0.5 + 0.1, alongX ? off : pos);
        sheet.rotation.y = (alongX ? 0 : Math.PI / 2) + (side < 0 ? Math.PI : 0);
        sheet.receiveShadow = true;
        group.add(sheet);
      }
    }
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

/** Yellow road paint worn through by tyres. */
function wornPaintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 64, 1024);
  const rand = seeded(5);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 1500; i++) {
    const big = rand() < 0.06;
    ctx.fillStyle = `rgba(0,0,0,${0.3 + rand() * 0.6})`;
    ctx.fillRect(rand() * 64, rand() * 1024, big ? 14 : 2 + rand() * 4, big ? 20 + rand() * 30 : 2 + rand() * 9);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function updateDockZone(build: YardBuild, status: DockStatus): void {
  const t = status.aligned;
  const amber = new THREE.Color(0xd08a22);
  const green = new THREE.Color(0x3fbf6a);
  build.dockMat.color.copy(amber).lerp(green, t);
  build.dockMat.emissive.copy(new THREE.Color(0x8a4e08).lerp(new THREE.Color(0x1d7a3a), t));
  build.dockMat.opacity = 0.45 + t * 0.25;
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
  const door = surface(
    new THREE.MeshStandardMaterial({ map: photo("sheet-color"), normalMap: photo("sheet-normal"), color: 0x59626a, roughness: 0.45, metalness: 0.3 }),
    { BOX_UV: 1 / 3.1, GRIME: 1.8, GRIME_AMOUNT: 0.7 },
  );
  const frame = new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.4, metalness: 0.7 });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x40301c, emissive: 0xffa54a, emissiveIntensity: 0.9, roughness: 0.15 });
  const warm = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffb45e, emissiveIntensity: 7 });
  const building = new THREE.Group();
  const width = Math.max(28, level.warehouse.bays * 6.2);
  building.add(meshBox(width, 9.2, level.warehouse.depth, warehouseMat, 0, 4.6, level.warehouse.depth * 0.5));
  building.add(meshBox(width + 0.4, 0.4, level.warehouse.depth + 0.4, darkMat, 0, 9.3, level.warehouse.depth * 0.5));
  building.add(meshBox(width + 0.06, 0.9, 0.12, concrete, 0, 0.45, -0.03));
  // White corners and a row of lit windows under the eaves.
  for (const side of [-1, 1]) building.add(meshBox(0.28, 9.1, 0.28, frame, side * (width * 0.5 - 0.1), 4.55, 0.04));
  for (let x = -width * 0.5 + 2.6; x < width * 0.5 - 2; x += 3.1) {
    building.add(meshBox(1.7, 0.85, 0.1, frame, x, 7.7, 0, false));
    building.add(meshBox(1.5, 0.66, 0.1, windowMat, x, 7.7, -0.03, false));
  }
  for (const x of [-width * 0.3, width * 0.12, width * 0.34]) {
    building.add(meshBox(1.6, 1.1, 1.6, steel, x, 10, level.warehouse.depth * 0.5));
  }

  const bayW = 4.6;
  const start = -((level.warehouse.bays - 1) * 6.0) / 2;
  for (let i = 0; i < level.warehouse.bays; i++) {
    const bay = i + 1;
    const x = start + i * 6.0;
    const active = bay === level.warehouse.activeBay;
    building.add(meshBox(bayW, 4.6, 0.3, door, x, 2.4, 0.05));
    for (const side of [-1, 1]) building.add(meshBox(0.16, 4.7, 0.36, darkMat, x + side * (bayW * 0.5 + 0.06), 2.4, 0.03));
    building.add(meshBox(bayW + 0.28, 0.18, 0.36, darkMat, x, 4.76, 0.03));
    // Lamp over the door
    building.add(meshBox(0.5, 0.07, 0.55, darkMat, x, 6.32, -0.25));
    building.add(meshBox(0.36, 0.05, 0.3, warm, x, 6.26, -0.32, false));
    building.add(lampGlow(x, 4.6, -0.14, 5.2, 4.2));
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.65),
      new THREE.MeshBasicMaterial({ map: baySignTexture(bay, active) }),
    );
    sign.position.set(x, 5.3, -0.05);
    sign.rotation.y = Math.PI;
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

/** Light from a lamp on the wall below it, painted as a soft warm patch: far cheaper than a real lamp. */
function lampGlow(x: number, y: number, z: number, width: number, height: number): THREE.Mesh {
  glowTexture ??= (() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas saknas");
    const light = ctx.createRadialGradient(64, 18, 2, 64, 30, 78);
    light.addColorStop(0, "rgba(255,180,96,0.9)");
    light.addColorStop(0.35, "rgba(255,160,78,0.30)");
    light.addColorStop(1, "rgba(255,140,60,0)");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.userData.shared = true;
    return texture;
  })();
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: glowTexture, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  glow.position.set(x, y, z);
  glow.rotation.y = Math.PI;
  return glow;
}
let glowTexture: THREE.CanvasTexture | null = null;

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
  // Dock leveller and rubber-framed shelter between the trailer's stop position and the facade
  // (the facade is 1.2 m behind the dock point; the trailer floor is at about 1.2 m).
  const at = (back: number, lateral: number, y: number, mesh: THREE.Mesh) => {
    mesh.position.set(level.dock.x - f.x * back + rx * lateral, y, level.dock.z - f.z * back + rz * lateral);
    mesh.rotation.y = level.dock.heading;
    group.add(mesh);
  };
  const w = level.dock.width;
  at(1.0, 0, 0.55, meshBox(w - 0.3, 1.1, 0.4, darkMat, 0, 0, 0));
  at(0.98, 0, 1.13, meshBox(w - 0.5, 0.06, 0.44, yellow, 0, 0, 0));
  for (const side of [-1, 1]) at(0.95, side * (w * 0.5 + 0.05), 2.4, meshBox(0.35, 4.6, 0.5, darkMat, 0, 0, 0));
  at(0.95, 0, 4.6, meshBox(w + 0.45, 0.5, 0.5, darkMat, 0, 0, 0));
  // Guide lights that stay readable in the mirrors
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x59e38a });
  for (const side of [-1, 1]) at(0.68, side * (w * 0.5 + 0.05), 3.4, meshBox(0.16, 0.5, 0.06, lampMat, 0, 0, 0, false));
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
    weather(mesh, [], 2.0, 0.75);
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
    group.add(buildVan(w, h, l, obstacle.color ?? 0xd8d2c4));
    return group;
  }
  if (obstacle.visual === "container") {
    const color = obstacle.color ?? 0x3d6b4f;
    const steel = surface(
      new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.62), roughness: 0.6, metalness: 0.15 }),
      { GRIME: 1.5, GRIME_AMOUNT: 0.85 },
    );
    group.add(meshBox(w - 0.08, h - 0.1, l - 0.08, containerMaterial(color), 0, h * 0.5, 0));
    // Frame, corner castings and door gear
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(meshBox(0.14, h, 0.14, steel, sx * (w * 0.5 - 0.07), h * 0.5, sz * (l * 0.5 - 0.07)));
      }
      for (const y of [0.08, h - 0.07]) group.add(meshBox(0.12, 0.14, l, steel, sx * (w * 0.5 - 0.06), y, 0));
    }
    for (const sz of [-1, 1]) for (const y of [0.08, h - 0.07]) group.add(meshBox(w, 0.14, 0.12, steel, 0, y, sz * (l * 0.5 - 0.06)));
    for (const x of [-0.75, -0.3, 0.3, 0.75]) group.add(meshBox(0.04, h - 0.3, 0.05, steel, x, h * 0.5, l * 0.5 + 0.01, false));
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

/** A delivery van: a rounded side profile pulled out to the width of the car. */
function buildVan(w: number, h: number, l: number, color: number): THREE.Group {
  const van = new THREE.Group();
  const half = l * 0.5;
  const body = new THREE.Shape();
  body.moveTo(-half + 0.05, 0.38);
  body.lineTo(half - 0.1, 0.38);
  body.quadraticCurveTo(half, 0.45, half, 0.8);
  body.quadraticCurveTo(half - 0.02, 1.12, half - 0.3, 1.2);
  body.lineTo(half - 0.85, 1.36);
  body.lineTo(half - 1.62, h - 0.16);
  body.quadraticCurveTo(half - 1.75, h, half - 2.1, h);
  body.lineTo(-half + 0.28, h);
  body.quadraticCurveTo(-half + 0.06, h - 0.03, -half + 0.03, h - 0.3);
  body.closePath();
  const bevel = 0.07;
  const shell = new THREE.ExtrudeGeometry(body, {
    depth: w - bevel * 2 - 0.1,
    bevelThickness: bevel,
    bevelSize: 0.05,
    bevelSegments: 4,
    curveSegments: 10,
  });
  shell.translate(0, 0, -(w - bevel * 2 - 0.1) / 2);
  shell.rotateY(-Math.PI / 2);
  const paint = surface(
    new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08 }),
    { GRIME: 1.2, GRIME_AMOUNT: 0.7 },
  );
  const hull = new THREE.Mesh(shell, paint);
  hull.castShadow = hull.receiveShadow = true;
  van.add(hull);

  const glass = new THREE.MeshStandardMaterial({ color: 0x0c1114, roughness: 0.05, metalness: 0.5 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.75 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xb4bac0, roughness: 0.35, metalness: 0.8 });
  // Windscreen, along the slope between bonnet and roof
  const from = new THREE.Vector2(half - 0.9, 1.42);
  const to = new THREE.Vector2(half - 1.56, h - 0.2);
  const slope = to.clone().sub(from);
  const screen = meshBox(w - 0.34, slope.length() - 0.06, 0.05, glass, 0, (from.y + to.y) / 2 + 0.03, (from.x + to.x) / 2 + 0.04, false);
  screen.rotation.x = Math.atan2(slope.x, slope.y);
  van.add(screen);
  const sideWindow = new THREE.Shape();
  sideWindow.moveTo(half - 1.15, 1.4);
  sideWindow.lineTo(half - 1.66, h - 0.3);
  sideWindow.lineTo(half - 2.35, h - 0.3);
  sideWindow.lineTo(half - 2.35, 1.4);
  const sx = w * 0.5 - 0.045;
  for (const side of [-1, 1]) {
    const pane = new THREE.Mesh(new THREE.ExtrudeGeometry(sideWindow, { depth: 0.02, bevelEnabled: false }), glass);
    pane.geometry.rotateY(-Math.PI / 2);
    pane.position.x = side > 0 ? sx + 0.02 : -sx;
    van.add(pane);
    van.add(meshBox(0.02, 1.3, 0.015, plastic, side * sx, 1.1, half - 2.42, false));
    van.add(meshBox(0.03, 0.16, l - 1.9, plastic, side * sx, 0.62, -0.1, false));
    van.add(meshBox(0.12, 0.26, 0.1, plastic, side * (w * 0.5 + 0.04), 1.5, half - 1.2));
    van.add(meshBox(0.32, 0.17, 0.08, new THREE.MeshStandardMaterial({ color: 0xf3f0e6, roughness: 0.12, metalness: 0.4 }), side * (w * 0.5 - 0.3), 0.92, half + 0.02, false));
    van.add(meshBox(0.14, 0.5, 0.06, new THREE.MeshStandardMaterial({ color: 0x8c1414, roughness: 0.25 }), side * (w * 0.5 - 0.16), 1.15, -half + 0.0, false));
    for (const z of [half - 0.95, -half + 1.0]) {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24), plastic);
      arch.rotation.z = Math.PI / 2;
      arch.position.set(side * (sx - 0.02), 0.4, z);
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 28), rubber);
      tyre.rotation.z = Math.PI / 2;
      tyre.position.set(side * (sx - 0.08), 0.34, z);
      tyre.castShadow = true;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.25, 20), rim);
      disc.rotation.z = Math.PI / 2;
      disc.position.copy(tyre.position);
      van.add(arch, tyre, disc);
    }
  }
  van.add(meshBox(w - 0.14, 0.24, 0.12, plastic, 0, 0.5, half));
  van.add(meshBox(w - 0.14, 0.2, 0.12, plastic, 0, 0.5, -half + 0.02));
  van.add(meshBox(0.9, 0.2, 0.05, plastic, 0, 0.9, half + 0.02, false));
  return van;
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
