import * as THREE from "three";
import { SUN_DIR } from "./atmosphere";
import { photo } from "./photos";
import { surface } from "./surfaces";
import type { LevelDef } from "./types";

type Rand = () => number;

/** Collects flat cards into one geometry. */
class Cards {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];
  readonly index: number[] = [];

  /** Grid of points; `at(u, v)` gives position, and the normal points away from the trunk. */
  grid(
    nu: number,
    nv: number,
    at: (u: number, v: number) => THREE.Vector3,
    uvAt: (u: number, v: number) => [number, number],
    normalAt: (p: THREE.Vector3) => THREE.Vector3,
    shade: (u: number, v: number) => number,
  ): void {
    const first = this.position.length / 3;
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const u = i / nu;
        const v = j / nv;
        const p = at(u, v);
        this.position.push(p.x, p.y, p.z);
        this.normal.push(...normalAt(p).toArray());
        this.uv.push(...uvAt(u, v));
        const s = shade(u, v);
        this.color.push(s, s, s);
        if (i < nu && j < nv) {
          const a = first + i * (nv + 1) + j;
          const b = a + nv + 1;
          this.index.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    geometry.setIndex(this.index);
    return geometry;
  }
}

/** Trunk as a tapered tube through the given points, with bark running along it. */
function addTube(cards: Cards, from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, sides: number, rows = 1): void {
  const axis = to.clone().sub(from);
  const length = axis.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
  const center = new THREE.Vector3();
  cards.grid(
    rows,
    sides,
    (u, v) => {
      const a = v * Math.PI * 2;
      // Roots spread a little at the ground.
      const r = THREE.MathUtils.lerp(r0, r1, u) * (u === 0 && from.y < 0.1 ? 1.35 : 1);
      return new THREE.Vector3(Math.cos(a) * r, 0, -Math.sin(a) * r).applyQuaternion(q).addScaledVector(axis, u).add(from);
    },
    (u, v) => [v * Math.max(1, Math.round(r0 * 6)), (u * length) / 1.4],
    (p) => {
      const along = THREE.MathUtils.clamp(p.clone().sub(from).dot(axis) / (length * length), 0, 1);
      center.copy(from).addScaledVector(axis, along);
      return p.clone().sub(center).normalize();
    },
    () => 1,
  );
}

interface TreeShape {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
}

/** A spruce about 15 m tall: whorls of drooping boughs, each a folded card with a scanned look. */
function spruceShape(rand: Rand): TreeShape {
  const H = 13.5 + rand() * 3;
  const cards = new Cards();
  const whorls = 21;
  const up = new THREE.Vector3(0, 1, 0);
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1);
    const y = 1.3 + (H - 1.9) * Math.pow(t, 0.92);
    const reach = (3.3 * Math.pow(1 - t, 0.82) + 0.42) * (0.85 + rand() * 0.25);
    const count = t > 0.85 ? 4 : 6;
    const turn = rand() * Math.PI * 2;
    for (let b = 0; b < count; b++) {
      const angle = turn + ((b + (rand() - 0.5) * 0.5) / count) * Math.PI * 2;
      const length = reach * (0.78 + rand() * 0.4);
      const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const across = new THREE.Vector3(-out.z, 0, out.x);
      const rise = THREE.MathUtils.lerp(-0.12, 0.62, t) + (rand() - 0.5) * 0.16;
      const droop = THREE.MathUtils.lerp(0.42, 0.1, t);
      const half = length * 0.3;
      const fold = 0.5 + rand() * 0.25;
      const cell = Math.floor(rand() * 4);
      const roll = (rand() - 0.5) * 0.5;
      const y0 = y + (rand() - 0.5) * 0.3;
      const uvAt = (u: number, v: number): [number, number] => [
        (cell % 2) * 0.5 + 0.004 + u * 0.48,
        1 - ((cell >> 1) * 0.5 + 0.03 + v * 0.44),
      ];
      const spine = (u: number) =>
        out
          .clone()
          .multiplyScalar(u * length)
          .addScaledVector(up, y0 + (rise * u - droop * u * u + 0.14 * u * u * u) * length);
      const normalAt = (p: THREE.Vector3) => new THREE.Vector3(p.x, 0.55 * Math.hypot(p.x, p.z) + 0.5, p.z).normalize();
      const shade = (u: number, v: number) => 0.34 + 0.66 * Math.pow(u, 0.7) - Math.abs(v - 0.5) * 0.1;
      cards.grid(
        3,
        2,
        (u, v) => {
          const s = (v - 0.5) * 2;
          return spine(u)
            .addScaledVector(across, s * half)
            .addScaledVector(up, (-Math.abs(s) * fold + s * roll) * half);
        },
        uvAt,
        normalAt,
        shade,
      );
      // Twigs hanging under the bough, so that it is not a line when seen from the side.
      if (b % 2 === 0) {
        cards.grid(
          2,
          1,
          (u, v) => spine(u * 0.96).addScaledVector(up, (v - 0.35) * -half * 1.15),
          (u, v) => [uvAt(u, 0)[0], 1 - ((cell >> 1) * 0.5 + 0.25 + v * 0.2)],
          normalAt,
          (u) => 0.25 + 0.5 * u,
        );
      }
    }
  }
  // Leading shoot
  for (const turn of [0, Math.PI / 2]) {
    const across = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
    cards.grid(
      1,
      1,
      (u, v) => new THREE.Vector3(0, H - 1.5 + u * 2, 0).addScaledVector(across, (v - 0.5) * 0.75),
      (u, v) => [0.1 + u * 0.38, 1 - (0.03 + v * 0.44)],
      () => new THREE.Vector3(across.z, 0.6, across.x).normalize(),
      () => 0.95,
    );
  }
  const trunk = new Cards();
  addTube(trunk, new THREE.Vector3(), new THREE.Vector3(0, H, 0), 0.2, 0.02, 7, 2);
  return { trunk: trunk.build(), foliage: cards.build() };
}

/** A birch or beech about 14 m tall, thin enough in late autumn to see the sky through. */
function leafyShape(rand: Rand): TreeShape {
  const H = 12 + rand() * 4;
  const wood = new Cards();
  const cards = new Cards();
  const lean = new THREE.Vector3((rand() - 0.5) * 1.1, H, (rand() - 0.5) * 1.1);
  addTube(wood, new THREE.Vector3(), lean, 0.19, 0.03, 7, 3);
  const center = new THREE.Vector3(lean.x * 0.6, H * 0.64, lean.z * 0.6);
  const limbs = 17;
  for (let i = 0; i < limbs; i++) {
    const t = 0.27 + (0.72 * (i + rand() * 0.6)) / limbs;
    const start = lean.clone().multiplyScalar(t);
    const angle = i * 2.4 + rand() * 0.8;
    const length = 3.5 * Math.sin(Math.PI * Math.min(1, 0.22 + (1 - t) * 1.05)) * (0.75 + rand() * 0.45) + 0.5;
    const rise = 0.55 + t * 0.9 + rand() * 0.3;
    const dir = new THREE.Vector3(Math.cos(angle), rise, Math.sin(angle)).normalize();
    const end = start.clone().addScaledVector(dir, length);
    addTube(wood, start, end, 0.055 * (1.3 - t), 0.012, 4);
    const sprays = 8;
    for (let s = 0; s < sprays; s++) {
      const base = start.clone().lerp(end, 0.25 + (0.68 * s) / (sprays - 1));
      const along = dir
        .clone()
        .add(new THREE.Vector3(rand() - 0.5, rand() * 0.5 - 0.5, rand() - 0.5).multiplyScalar(2.4))
        .normalize();
      const size = 1.0 + rand() * 0.75;
      const roll = rand() * Math.PI;
      const side = new THREE.Vector3(0, 1, 0).cross(along).normalize().applyAxisAngle(along, roll);
      const bend = new THREE.Vector3().crossVectors(along, side);
      const cell = Math.floor(rand() * 4);
      cards.grid(
        2,
        1,
        (u, v) =>
          base
            .clone()
            .addScaledVector(along, u * size)
            .addScaledVector(side, (v - 0.5) * size * 0.69)
            .addScaledVector(bend, Math.sin(u * Math.PI) * size * 0.16),
        (u, v) => [(cell % 2) * 0.5 + 0.004 + u * 0.365, 1 - ((cell >> 1) * 0.5 + 0.008 + v * 0.48)],
        (p) => p.clone().sub(center).add(new THREE.Vector3(0, 1.2, 0)).normalize(),
        (u) => 0.55 + 0.45 * u,
      );
    }
  }
  return { trunk: wood.build(), foliage: cards.build() };
}

const SPRUCE_TINTS = [0x7c9060, 0x6c8458, 0x8a9660, 0x5f7650];
const AUTUMN_TINTS = [0xf2a01c, 0xe87f12, 0xd65c10, 0xf6b92a, 0xc24510, 0xdc9422, 0xa8861e];

/** Forest all round the yard, denser and darker further out. Everything is drawn in a few calls. */
export function buildForest(level: LevelDef, rand: Rand, density: number): THREE.Group {
  const group = new THREE.Group();
  group.name = "forest";
  const { minX, maxX, minZ, maxZ } = level.bounds;
  const places: Array<{ x: number; z: number; spruce: boolean; scale: number }> = [];
  const wanted = Math.round(330 * density);
  const sunFlat = Math.hypot(SUN_DIR.x, SUN_DIR.z);
  for (let tries = 0; tries < 6000 && places.length < wanted; tries++) {
    // Most trees stand close to the wall, where they are seen.
    const out = 5.5 + Math.pow(rand(), 1.6) * 62;
    const w = maxX - minX + out * 2;
    const d = maxZ - minZ + out * 2;
    let s = rand() * (w + d) * 2;
    let x: number;
    let z: number;
    if (s < w) [x, z] = [minX - out + s, minZ - out];
    else if ((s -= w) < w) [x, z] = [minX - out + s, maxZ + out];
    else if ((s -= w) < d) [x, z] = [minX - out, minZ - out + s];
    else [x, z] = [maxX + out, minZ - out + (s - d)];

    // The warehouse goes through the wall.
    const wh = level.warehouse;
    if (wh.side === "north" && z > maxZ && z < maxZ + 15 && Math.abs(x - (minX + maxX) / 2) < 26) continue;
    if (wh.side === "east" && x > maxX && x < maxX + 15 && Math.abs(z - (minZ + maxZ) / 2) < 26) continue;
    // A glade towards the sun lets long stripes of light into the yard.
    const cx = x - (minX + maxX) / 2;
    const cz = z - (minZ + maxZ) / 2;
    const toSun = (cx * SUN_DIR.x + cz * SUN_DIR.z) / (Math.hypot(cx, cz) * sunFlat);
    if (toSun > 0.55 && rand() < 0.68) continue;
    const gap = 2.3 + out * 0.03;
    if (places.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < gap * gap)) continue;
    places.push({ x, z, spruce: rand() < 0.5, scale: 0.72 + rand() * 0.55 });
  }

  const barkMaterial = (color: number) =>
    new THREE.MeshStandardMaterial({ map: photo("bark-color"), color, roughness: 0.95, metalness: 0 });
  const leafMaterial = (sheet: "spruce" | "branch", glow: number) =>
    surface(
      new THREE.MeshStandardMaterial({
        map: photo(sheet),
        vertexColors: true,
        side: THREE.DoubleSide,
        alphaTest: 0.42,
        alphaToCoverage: true,
        roughness: 0.85,
        metalness: 0,
        envMapIntensity: 0.75,
      }),
      { FOLIAGE: glow, SHARPEN_ALPHA: "" },
    );
  const kinds = [
    { spruce: true, shapes: [0, 1, 2].map(() => spruceShape(rand)), bark: barkMaterial(0xb09a86), leaf: leafMaterial("spruce", 0.35) },
    { spruce: false, shapes: [0, 1, 2].map(() => leafyShape(rand)), bark: barkMaterial(0xffffff), leaf: leafMaterial("branch", 1) },
  ];
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  for (const kind of kinds) {
    const own = places.filter((p) => p.spruce === kind.spruce);
    kind.shapes.forEach((shape, n) => {
      const mine = own.filter((_, i) => i % kind.shapes.length === n);
      const trunk = new THREE.InstancedMesh(shape.trunk, kind.bark, mine.length);
      const foliage = new THREE.InstancedMesh(shape.foliage, kind.leaf, mine.length);
      mine.forEach((place, i) => {
        turn.setFromAxisAngle(axis, rand() * Math.PI * 2);
        const wide = place.scale * (0.92 + rand() * 0.2);
        matrix.compose(new THREE.Vector3(place.x, -0.1, place.z), turn, new THREE.Vector3(wide, place.scale, wide));
        trunk.setMatrixAt(i, matrix);
        foliage.setMatrixAt(i, matrix);
        const tints = kind.spruce ? SPRUCE_TINTS : AUTUMN_TINTS;
        tint.set(tints[Math.floor(rand() * tints.length)]).multiplyScalar(0.8 + rand() * 0.35);
        foliage.setColorAt(i, tint);
      });
      trunk.castShadow = foliage.castShadow = true;
      trunk.receiveShadow = true;
      group.add(trunk, foliage);
    });
  }
  return group;
}

/** A leaf with a fold along the middle, so that it catches the light. */
function leafCard(cards: Cards, at: THREE.Matrix4, cell: number, size: number): void {
  const normal = new THREE.Vector3(0, 1, 0).transformDirection(at);
  cards.grid(
    1,
    2,
    (u, v) =>
      new THREE.Vector3((u - 0.5) * size, Math.abs(v - 0.5) * size * 0.28 + 0.004, (v - 0.5) * size * 0.62).applyMatrix4(at),
    (u, v) => [((cell % 4) + 0.19 + v * 0.62) / 4, 1 - ((cell >> 2) + 1 - u * 0.96) / 2],
    () => normal,
    () => 1,
  );
}

function leafMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: photo("leaf"),
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: 0.5,
    alphaToCoverage: true,
    roughness: 0.62,
    metalness: 0,
  });
}

const LITTER_TINTS = [0xf09a2c, 0xd8661c, 0xb0541e, 0xf6c040, 0x9a5a2c, 0xe08028];

/** Loose leaves on the asphalt: drifts along the walls and a few everywhere. */
export function buildLeaves(level: LevelDef, rand: Rand, density: number): THREE.Mesh {
  const { minX, maxX, minZ, maxZ } = level.bounds;
  const cards = new Cards();
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  const count = Math.round(7000 * density);
  for (let i = 0; i < count; i++) {
    let x = minX + rand() * (maxX - minX);
    let z = minZ + rand() * (maxZ - minZ);
    if (i % 4 !== 0) {
      const off = 0.45 + Math.pow(rand(), 2.2) * 5;
      const side = Math.floor(rand() * 4);
      if (side === 0) x = minX + off;
      else if (side === 1) x = maxX - off;
      else if (side === 2) z = minZ + off;
      else z = maxZ - off;
    }
    const size = 0.12 + rand() * 0.13;
    matrix.makeRotationFromEuler(new THREE.Euler((rand() - 0.5) * 0.5, rand() * 6.3, (rand() - 0.5) * 0.5));
    matrix.setPosition(x, 0.012 + rand() * 0.02, z);
    const first = cards.color.length;
    leafCard(cards, matrix, Math.floor(rand() * 8), size);
    tint.set(LITTER_TINTS[Math.floor(rand() * LITTER_TINTS.length)]).multiplyScalar(0.7 + rand() * 0.6);
    for (let c = first; c < cards.color.length; c++) cards.color[c] = tint.toArray()[(c - first) % 3];
  }
  const mesh = new THREE.Mesh(cards.build(), leafMaterial());
  mesh.receiveShadow = true;
  mesh.name = "leaves";
  return mesh;
}

/** A few leaves drifting down around the camera. */
export class FallingLeaves {
  readonly mesh: THREE.InstancedMesh;
  private readonly seeds: Array<{ x: number; z: number; phase: number; speed: number; spin: THREE.Vector3 }> = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly at = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(count: number) {
    const cards = new Cards();
    leafCard(cards, new THREE.Matrix4(), 2, 0.17);
    this.mesh = new THREE.InstancedMesh(cards.build(), leafMaterial(), count);
    this.mesh.frustumCulled = false;
    const tint = new THREE.Color();
    for (let i = 0; i < count; i++) {
      this.seeds.push({
        x: Math.random() * 44,
        z: Math.random() * 44,
        phase: Math.random() * 100,
        speed: 0.55 + Math.random() * 0.5,
        spin: new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).multiplyScalar(2.2),
      });
      this.mesh.setColorAt(i, tint.set(AUTUMN_TINTS[i % AUTUMN_TINTS.length]));
    }
  }

  update(time: number, around: THREE.Vector3): void {
    const wrap = (v: number, centre: number) => centre - 22 + ((((v - centre + 22) % 44) + 44) % 44);
    this.seeds.forEach((s, i) => {
      const t = time * s.speed + s.phase;
      const fall = (t * 0.9) % 12;
      this.at.set(
        wrap(s.x + Math.sin(t * 1.3) * 0.9 + time * 0.25, around.x),
        12 - fall,
        wrap(s.z + Math.cos(t * 1.1) * 0.9 + time * 0.2, around.z),
      );
      this.euler.set(t * s.spin.x, t * s.spin.y, t * s.spin.z);
      this.matrix.compose(this.at, this.turn.setFromEuler(this.euler), this.one);
      this.mesh.setMatrixAt(i, this.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
