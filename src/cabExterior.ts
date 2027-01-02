import * as THREE from "three";
import { keep } from "./keep";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Outside of the cab. The whole body is one curved surface, S(s, v): `s` runs around the cab in
 * metres from the middle of the front (+ = driver's left), `v` up the front and back over the
 * roof. Every panel, window and lamp is a piece cut out of that surface, so they all follow the
 * same curves, and the gaps between them are real.
 */

interface Ring { y: number; front: number; half: number; corner: number }

/** v, height, front relative to the front wall, half width, corner radius. v = height up to the roof. */
const PROFILE: [number, number, number, number, number][] = [
  [0.4, 0.4, 0.06, 1.2, 0.26],
  [0.55, 0.55, 0.15, 1.235, 0.28],
  [0.95, 0.95, 0.2, 1.25, 0.29],
  [1.3, 1.3, 0.18, 1.255, 0.28],
  [1.9, 1.9, 0.135, 1.258, 0.27],
  [2.05, 2.05, 0.11, 1.258, 0.27],
  [2.5, 2.5, 0.03, 1.25, 0.27],
  [3.0, 3.0, -0.07, 1.235, 0.28],
  [3.2, 3.19, -0.14, 1.225, 0.3],
  [3.45, 3.41, -0.27, 1.205, 0.34],
  [3.75, 3.62, -0.49, 1.17, 0.4],
  [4.05, 3.77, -0.77, 1.1, 0.46],
  [4.35, 3.85, -1.07, 0.98, 0.46],
  [4.55, 3.872, -1.27, 0.88, 0.44],
  [4.8, 3.876, -1.5, 0.72, 0.42],
];
const TOP = 4.8;
const CROWN = 0.075;
/** Where the corner starts and ends along s. */
const FLAT = 0.96;
const TURN = 1.4;

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function ring(v: number): Ring {
  let i = 0;
  while (i < PROFILE.length - 2 && v > PROFILE[i + 1][0]) i += 1;
  const p = [PROFILE[Math.max(0, i - 1)], PROFILE[i], PROFILE[i + 1], PROFILE[Math.min(PROFILE.length - 1, i + 2)]];
  const t = (v - p[1][0]) / (p[2][0] - p[1][0]);
  const value = (k: number): number => {
    const span = p[2][0] - p[1][0];
    const m1 = ((p[2][k] - p[0][k]) / (p[2][0] - p[0][0])) * span;
    const m2 = ((p[3][k] - p[1][k]) / (p[3][0] - p[1][0])) * span;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[1][k] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p[2][k] + (t3 - t2) * m2;
  };
  return { y: value(1), front: value(2), half: value(3), corner: value(4) };
}

/** A place on the surface; `t` is |s|. */
interface Spot { s: number; t: number; x: number; y: number; z: number }
/** Distance to the edge in metres, positive inside. */
type Region = (p: Spot) => number;

/** Rounded rectangle, positive inside. */
function rect(u: number, w: number, cu: number, cw: number, hu: number, hw: number, r: number): number {
  const a = Math.abs(u - cu) - hu + r;
  const b = Math.abs(w - cw) - hw + r;
  return r - Math.hypot(Math.max(a, 0), Math.max(b, 0)) - Math.min(Math.max(a, b), 0);
}

/** Thick line from a to b, positive inside. */
function bar(u: number, w: number, a: [number, number], b: [number, number], r: number): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((u - a[0]) * dx + (w - a[1]) * dy) / (dx * dx + dy * dy)));
  return r - Math.hypot(u - a[0] - dx * t, w - a[1] - dy * t);
}

interface PanelOptions {
  /** Distance out from the surface, metres. */
  out?: number | ((p: Spot) => number);
  /** Thickness of the edge, seen in gaps and openings. */
  depth?: number;
  step?: number;
  s?: [number, number];
  v?: [number, number];
  cast?: boolean;
}

/**
 * The cut-out pieces in the order they are made. The cab always has the same shape, while the rig
 * editor rebuilds the truck for every step of a slider.
 */
const shapes: THREE.BufferGeometry[] = [];

class CabSurface {
  private made = 0;
  /** z of the back wall. */
  readonly back: number;
  readonly end: number;

  private readonly frontZ: number;

  constructor(frontZ: number, rearZ: number) {
    this.frontZ = frontZ;
    this.back = rearZ;
    this.end = TURN + (frontZ + 0.13 - CROWN - 0.27 - rearZ);
  }

  private at(s: number, v: number, target: THREE.Vector3): THREE.Vector3 {
    const { y, front, half, corner } = ring(v);
    const t = Math.abs(s);
    const nose = this.frontZ + front;
    const cornerZ = nose - CROWN - corner;
    let x: number;
    let z: number;
    if (t <= TURN) {
      const angle = Math.max(0, (t - FLAT) / (TURN - FLAT)) * Math.PI * 0.5;
      x = t < FLAT ? (t / FLAT) * (half - corner) : half - corner + corner * Math.sin(angle);
      z = nose - corner + corner * Math.cos(angle) - CROWN * (x / half) ** 2;
    } else {
      x = half;
      z = cornerZ - ((t - TURN) / (this.end - TURN)) * (cornerZ - this.back);
    }
    // The cab narrows a little towards the front.
    x -= 0.022 * (x / half) * smooth(cornerZ - 0.8, cornerZ + 0.15, z);
    return target.set(s < 0 ? -x : x, y, z);
  }

  /** Point `out` metres outside the surface, and the direction out. */
  place(s: number, v: number, out = 0): { position: THREE.Vector3; normal: THREE.Vector3 } {
    const e = 0.004;
    const position = this.at(s, v, new THREE.Vector3());
    const along = this.at(Math.min(this.end, s + e), v, new THREE.Vector3()).sub(this.at(Math.max(-this.end, s - e), v, new THREE.Vector3()));
    const up = this.at(s, Math.min(TOP, v + e), new THREE.Vector3()).sub(this.at(s, v - e, new THREE.Vector3()));
    const normal = along.cross(up).normalize();
    return { position: position.addScaledVector(normal, out), normal };
  }

  /** The part of the surface where `inside` is positive, as a mesh with real edges. */
  panel(inside: Region, material: THREE.Material, options: PanelOptions = {}): THREE.Mesh {
    const geometry = (shapes[this.made] ??= this.cutOut(inside, options));
    this.made += 1;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = options.cast ?? false;
    mesh.receiveShadow = true;
    return mesh;
  }

  private cutOut(inside: Region, options: PanelOptions): THREE.BufferGeometry {
    const { out = 0, depth = 0, step = 0.045, s: [s0, s1] = [-this.end, this.end], v: [v0, v1] = [0.4, TOP] } = options;
    const columns = Math.max(1, Math.ceil((s1 - s0) / step));
    const rows = Math.max(1, Math.ceil((v1 - v0) / step));
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    const add = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number): number => {
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(u, v);
      return uvs.length / 2 - 1;
    };
    const spot = new THREE.Vector3();
    const field = (s: number, v: number): number => {
      this.at(s, v, spot);
      return inside({ s, t: Math.abs(s), x: spot.x, y: spot.y, z: spot.z });
    };
    const vertex = (s: number, v: number): number => {
      const { position, normal } = this.place(s, v);
      const far = typeof out === "number" ? out : out({ s, t: Math.abs(s), x: position.x, y: position.y, z: position.z });
      return add(position.addScaledVector(normal, far), normal, s, v);
    };
    type Corner = { s: number; v: number; f: number; id: number };
    const grid: Corner[] = [];
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const s = s0 + ((s1 - s0) * i) / columns;
        const v = v0 + ((v1 - v0) * j) / rows;
        grid.push({ s, v, f: field(s, v), id: -1 });
      }
    }
    const idOf = (c: Corner): number => (c.id < 0 ? (c.id = vertex(c.s, c.v)) : c.id);
    const cuts = new Map<Corner, Map<Corner, Corner>>();
    const cut = (a: Corner, b: Corner): Corner => {
      const known = cuts.get(a)?.get(b) ?? cuts.get(b)?.get(a);
      if (known) return known;
      // Two steps towards the edge: the distance is not quite straight between the corners.
      let t = a.f / (a.f - b.f);
      const f = field(a.s + (b.s - a.s) * t, a.v + (b.v - a.v) * t);
      if (f > 0 && f < a.f) t += ((1 - t) * f) / (f - b.f);
      else if (f < 0 && f > b.f) t *= a.f / (a.f - f);
      const made: Corner = { s: a.s + (b.s - a.s) * t, v: a.v + (b.v - a.v) * t, f: 0, id: -1 };
      if (!cuts.has(a)) cuts.set(a, new Map());
      cuts.get(a)!.set(b, made);
      return made;
    };
    const rim: [Corner, Corner][] = [];
    const triangle = (corners: [Corner, Corner, Corner]): void => {
      const kept: Corner[] = [];
      let leaves: Corner | null = null;
      let returns: Corner | null = null;
      for (let k = 0; k < 3; k++) {
        const a = corners[k];
        const b = corners[(k + 1) % 3];
        if (a.f > 0) kept.push(a);
        if (a.f > 0 && b.f <= 0) kept.push((leaves = cut(a, b)));
        if (a.f <= 0 && b.f > 0) kept.push((returns = cut(b, a)));
      }
      for (let k = 2; k < kept.length; k++) index.push(idOf(kept[0]), idOf(kept[k - 1]), idOf(kept[k]));
      if (leaves && returns) rim.push([leaves, returns]);
    };
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const a = grid[j * (columns + 1) + i];
        const b = grid[j * (columns + 1) + i + 1];
        const c = grid[(j + 1) * (columns + 1) + i + 1];
        const d = grid[(j + 1) * (columns + 1) + i];
        if (a.f <= 0 && b.f <= 0 && c.f <= 0 && d.f <= 0) continue;
        triangle([a, b, c]);
        triangle([a, c, d]);
      }
    }
    if (depth > 0) {
      const p = (id: number) => new THREE.Vector3().fromArray(positions, id * 3);
      const n = (id: number) => new THREE.Vector3().fromArray(normals, id * 3);
      for (const [a, b] of rim) {
        const pa = p(idOf(a));
        const pb = p(idOf(b));
        const na = n(idOf(a));
        const nb = n(idOf(b));
        const wall = pb.clone().sub(pa).cross(na).normalize();
        const q = [
          add(pa, wall, a.s, a.v),
          add(pb, wall, b.s, b.v),
          add(pb.clone().addScaledVector(nb, -depth), wall, b.s, b.v),
          add(pa.clone().addScaledVector(na, -depth), wall, a.s, a.v),
        ];
        // Seen from whichever side the gap is on.
        index.push(q[0], q[1], q[2], q[0], q[2], q[3], q[2], q[1], q[0], q[3], q[2], q[0]);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    return geometry;
  }

  /** Flat pieces that close the body: the back wall and the middle of the roof. */
  closing(material: THREE.Material): THREE.Mesh[] {
    const wall = new THREE.Shape();
    const side: THREE.Vector2[] = [];
    for (let v = 1; v <= TOP + 1e-6; v += 0.1) {
      const p = this.at(this.end, Math.min(v, TOP), new THREE.Vector3());
      side.push(new THREE.Vector2(p.x, p.y));
    }
    wall.setFromPoints([...side, ...side.map((p) => new THREE.Vector2(-p.x, p.y)).reverse()]);
    const back = new THREE.ShapeGeometry(wall);
    back.rotateY(Math.PI);
    back.translate(0, 0, this.back);
    const roof = new THREE.Shape();
    const edge: THREE.Vector2[] = [];
    for (let i = 0; i <= 80; i++) {
      const p = this.at(-this.end + (2 * this.end * i) / 80, TOP, new THREE.Vector3());
      edge.push(new THREE.Vector2(p.x, -p.z));
    }
    roof.setFromPoints(edge);
    const top = new THREE.ShapeGeometry(roof);
    top.rotateX(-Math.PI / 2);
    top.translate(0, ring(TOP).y, 0);
    return [back, top].map((geometry) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    });
  }
}

export function roundedBox(w: number, h: number, d: number, r: number, material: THREE.Material, x: number, y: number, z: number, cast = true): THREE.Mesh {
  const geometry = mergeVertices(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)));
  geometry.clearGroups();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

function plain(color: number, roughness: number, metalness: number, extras: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extras });
}

/** Honeycomb behind the grille; one tile is two cells wide. */
function honeycombTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#6a6f76";
  ctx.fillRect(0, 0, 128, 128);
  const cell = (x: number, y: number): void => {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) ctx.lineTo(x + Math.cos((k * Math.PI) / 3) * 37, y + Math.sin((k * Math.PI) / 3) * 55);
    ctx.fillStyle = "#050607";
    ctx.fill();
  };
  for (const [x, y] of [[32, 32], [32, 160], [32, -96], [96, 96], [96, -32], [-32, 96], [-32, -32], [160, 32]]) cell(x, y);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / 0.05, 1 / 0.034);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function plateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 110;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f2f2ee";
  ctx.fillRect(0, 0, 512, 110);
  ctx.fillStyle = "#1c3f94";
  ctx.fillRect(0, 0, 44, 110);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("S", 22, 94);
  ctx.strokeStyle = "#16181a";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 104);
  ctx.fillStyle = "#16181a";
  ctx.font = "bold 88px 'Barlow Condensed', sans-serif";
  ctx.fillText("BKL 03D", 284, 86);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function badgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "italic 900 124px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#dfe5ea";
  ctx.strokeText("V8", 128, 108);
  ctx.fillStyle = "#b3161b";
  ctx.fillText("V8", 128, 108);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export interface CabExteriorOptions {
  cabZ: number;
  /** z of the front axle. */
  axleZ: number;
  paint: THREE.Material;
  chrome: THREE.Material;
}

/** Fills `shell`; what goes in `blinds` stands in for the interior and is hidden when that is shown. */
export function buildCabExterior(parent: THREE.Group, blinds: THREE.Object3D[], { cabZ: z, axleZ: axle, paint, chrome }: CabExteriorOptions): void {
  // Built around the cab's own middle, so that the pieces fit wherever the wheelbase puts it.
  const shell = new THREE.Group();
  shell.position.z = z;
  parent.add(shell);
  const cabZ = 0;
  const axleZ = axle - z;
  const cab = new CabSurface(cabZ + 1.16, cabZ - 1.06);
  const add = (...args: Parameters<CabSurface["panel"]>): void => void shell.add(cab.panel(...args));
  const gap = 0.005;

  const black = plain(0x0b0d10, 0.16, 0.1); // Gloss trim.
  black.userData.grime = 0.18;
  const plastic = plain(0x191c20, 0.62, 0.05);
  const liner = plain(0x0a0b0d, 0.95, 0, { side: THREE.DoubleSide });
  const mesh = plain(0xffffff, 0.5, 0.35, { map: keep("honeycomb", () => honeycombTexture()) });
  mesh.userData.grime = 0.2;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x10181c, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.42, envMapIntensity: 1.6, depthWrite: false });
  const lens = new THREE.MeshPhysicalMaterial({ color: 0xdfe8ee, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, depthWrite: false });
  const smoked = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.3, metalness: 0, transparent: true, opacity: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.15 });
  const lamp = plain(0xfff6e2, 0.3, 0, { emissive: 0xffe6b0, emissiveIntensity: 0.75 });
  const daylight = plain(0xffffff, 0.3, 0, { emissive: 0xeaf6ff, emissiveIntensity: 1 });
  const amber = plain(0xf4a020, 0.3, 0, { emissive: 0xe07a08, emissiveIntensity: 0.9 });

  // --- Where things are ---
  const arch: Region = ({ y, z }) => 0.68 - Math.hypot(z - axleZ, y - 0.52);
  const windshield: Region = ({ t, y }) => rect(t, y, 0, 2.5, 1.265 - (y - 2.5) * 0.03, 0.475, 0.1);
  const onSide = (t: number): number => t - TURN + 0.1;
  const doorBack = axleZ - 0.28;
  const doorFront = axleZ + 0.78;
  const door: Region = ({ t, y, z }) => Math.min(rect(z, y, (doorBack + doorFront) / 2, 2.1, (doorFront - doorBack) / 2, 0.86, 0.09), onSide(t));
  // The sill drops towards the front, where the driver looks down at the mirror.
  const window: Region = ({ t, y, z }) => {
    const sill = 2.03 - 0.11 * smooth(axleZ + 0.15, axleZ + 0.5, z);
    return Math.min(rect(z, y, (doorBack + doorFront) / 2 + 0.005, (sill + 2.86) / 2, (doorFront - doorBack) / 2 - 0.085, (2.86 - sill) / 2, 0.09), onSide(t));
  };
  const grille: Region = ({ t, y }) => rect(t, y, 0, 1.605, 0.94 + (y - 1.605) * 0.3, 0.325, 0.07);
  const intake: Region = ({ t, y }) => rect(t, y, 0, 0.8, 0.66 + (y - 0.8) * 0.25, 0.14, 0.05);
  const headlight: Region = ({ t, y }) => rect(t, y - (t - 1.05) * 0.16, 1.06, 1.02, 0.25, 0.115, 0.05);
  const fog: Region = ({ t, y }) => rect(t, y, 1.02, 0.66, 0.13, 0.055, 0.05);
  const step = (y0: number): Region => ({ t, y, z }) => Math.min(rect(z, y, axleZ + 0.81, y0, 0.1, 0.085, 0.03), onSide(t));
  const steps = [step(0.64), step(0.98)];
  const locker: Region = ({ t, y, z }) => Math.min(rect(z, y, cab.back + 0.33, 1.42, 0.24, 0.27, 0.05), onSide(t));
  const without = (region: Region, holes: Region[], space = gap): Region => (p) => {
    let d = region(p);
    for (const hole of holes) d = Math.min(d, -hole(p) - space);
    return d;
  };

  // --- Painted body ---
  const lowerEdge = 1.2;
  const body: Region = (p) => Math.min(Math.max(p.y - lowerEdge - gap, Math.min(p.y - 0.98, axleZ - 0.2 - p.z)), -arch(p));
  add(without(body, [windshield, door, grille, locker]), paint, { depth: 0.035, cast: true });
  const bumper: Region = (p) => Math.min(lowerEdge - gap - p.y, p.y - 0.43, p.z - axleZ, -arch(p));
  add(without(bumper, [headlight, intake, fog, ...steps]), paint, { depth: 0.045, v: [0.4, 1.25], cast: true });
  for (const side of [-1, 1]) {
    const s: [number, number] = side > 0 ? [TURN - 0.12, cab.end] : [-cab.end, -TURN + 0.12];
    add(without((p) => door(p) - gap, [window], 0), paint, { depth: 0.03, s, v: [1.2, 3], cast: true });
    add((p) => locker(p) - gap, paint, { depth: 0.03, s, v: [1.1, 1.75] });
    // Black frame, glass, and the plastic lip over the wheel.
    add((p) => Math.min(window(p), 0.032 - window(p)), black, { out: -0.012, depth: 0.02, s, v: [1.85, 2.95] });
    add(window, glass, { out: -0.02, s, v: [1.85, 2.95] });
    add((p) => Math.min(arch(p) + 0.05, 0.004 - arch(p), p.y - 0.46), plastic, { out: 0.016, depth: 0.05, s, v: [0.42, 1.35], cast: true });
    for (const opening of steps) {
      add((p) => opening(p) + 0.01, liner, { out: -0.13, s, v: [0.45, 1.2] });
    }
    // Door handle in its recess, and the side indicator.
    const handle: Region = ({ y, z }) => rect(z, y, doorBack + 0.15, 1.83, 0.1, 0.034, 0.03);
    add(handle, black, { out: 0.002, s, v: [1.75, 1.92], step: 0.012 });
    add(({ y, z }) => rect(z, y, doorBack + 0.15, 1.838, 0.088, 0.014, 0.013), plastic, { out: 0.026, depth: 0.024, s, v: [1.78, 1.9], step: 0.01 });
    add(({ y, z }) => rect(z, y, axleZ - 0.42, 1.3, 0.05, 0.018, 0.016), amber, { out: 0.012, depth: 0.012, s, v: [1.25, 1.35], step: 0.012 });
    // Gloss panel behind the door window, so the glass seems to go on.
    add((p) => Math.min(rect(p.z, p.y, cab.back + 0.27, 2.44, 0.16, 0.42, 0.08), onSide(p.t)), black, { out: 0.004, depth: 0.006, s, v: [1.95, 2.95] });
  }
  // Dark behind every gap and opening. The windows stay open.
  const behind = without((p) => Math.max(body(p), bumper(p)) + 0.02, [windshield, window], -0.03);
  add(without(behind, [headlight, ...steps], 0), liner, { out: -0.04, step: 0.07, v: [0.45, TOP] });
  for (const piece of cab.closing(paint)) shell.add(piece);

  // --- Windscreen ---
  add((p) => Math.min(windshield(p) - 0.004, 0.05 - windshield(p)), black, { out: -0.01, s: [-TURN, TURN], v: [1.98, 3.02] });
  add((p) => windshield(p) - 0.004, glass, { out: -0.008, s: [-TURN, TURN], v: [1.98, 3.02] });
  for (const x of [-0.62, 0.38]) {
    add(({ s, y }) => bar(s, y, [x, 2.06], [x + 0.7, 2.115], 0.009), plastic, { out: 0.02, depth: 0.018, step: 0.012, s: [x - 0.03, x + 0.74], v: [2.03, 2.15] });
    add(({ s, y }) => bar(s, y, [x - 0.04, 2.0], [x + 0.34, 2.088], 0.013), plastic, { out: 0.034, depth: 0.014, step: 0.014, s: [x - 0.07, x + 0.38], v: [1.97, 2.12] });
  }
  // Smoked visor: hinged at the top, standing out at the bottom.
  add(({ t, y }) => rect(t, y, 0, 3.0, 1.2, 0.1, 0.05), smoked, { out: ({ y }) => 0.03 + (3.1 - y) * 0.85, s: [-TURN, TURN], v: [2.88, 3.12] });
  for (const s of [-0.95, -0.32, 0.32, 0.95]) {
    add((p) => rect(p.s, p.y, s, 3.2, 0.065, 0.016, 0.014), Math.abs(s) > 0.5 ? amber : daylight, { out: 0.014, depth: 0.014, step: 0.012, s: [s - 0.08, s + 0.08], v: [3.16, 3.26] });
  }

  // --- Front ---
  add((p) => grille(p) + 0.02, mesh, { out: -0.045, s: [-1.15, 1.15], v: [1.22, 1.98] });
  add((p) => Math.min(grille(p) - gap, 0.03 - grille(p)), black, { out: 0.004, depth: 0.04, step: 0.02, s: [-1.15, 1.15], v: [1.24, 1.97] });
  for (let i = 0; i < 5; i++) {
    const y = 1.365 + i * 0.118;
    // Blades lean: the top edge stands out and catches the light.
    add((p) => Math.min(rect(p.t, p.y, 0, y, 1.2, 0.04, 0.008), grille(p) - 0.018), black, { out: (p) => (p.y - y) * 0.5, depth: 0.03, step: 0.022, s: [-1.15, 1.15], v: [y - 0.05, y + 0.05] });
    add((p) => Math.min(rect(p.t, p.y, 0, y + 0.035, 1.2, 0.005, 0.004), grille(p) - 0.022), chrome, { out: 0.0215, depth: 0.006, step: 0.01, s: [-1.15, 1.15], v: [y + 0.02, y + 0.05] });
  }
  add((p) => intake(p) + 0.02, mesh, { out: -0.06, s: [-0.9, 0.9], v: [0.6, 1.0] });
  for (const y of [0.745, 0.855]) {
    add((p) => Math.min(rect(p.t, p.y, 0, y, 1, 0.024, 0.01), intake(p) - 0.006), black, { out: -0.01, depth: 0.03, step: 0.022, s: [-0.9, 0.9], v: [y - 0.04, y + 0.04] });
  }
  // Plastic chin under the bumper.
  add((p) => Math.min(p.y - 0.4, 0.5 - p.y, p.z - axleZ - 0.66), plastic, { out: 0.012, depth: 0.04, s: [-cab.end, cab.end], v: [0.4, 0.52], cast: true });

  const stand = (object: THREE.Object3D, s: number, v: number, out: number): void => {
    const { position, normal } = cab.place(s, v, out);
    object.position.copy(position);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    shell.add(object);
  };
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.112, 0.012), plain(0xffffff, 0.5, 0, { map: keep("plate", () => plateTexture()) }));
  plate.castShadow = false;
  stand(plate, 0, 0.56, 0.02);
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), plain(0xffffff, 0.25, 0.7, { map: keep("grille badge", () => badgeTexture()), alphaTest: 0.5 }));
  badge.material.userData.grime = 0;
  stand(badge, -0.72, 1.66, 0.045);

  // --- Lamps ---
  for (const side of [-1, 1]) {
    const s: [number, number] = side > 0 ? [0.75, TURN] : [-TURN, -0.75];
    add((p) => headlight(p) + 0.03, black, { out: -0.085, s, v: [0.82, 1.24] });
    add((p) => headlight(p) - 0.003, lens, { out: -0.002, s, v: [0.85, 1.22], step: 0.03 });
    // Daylight running light: along the top and down the outer end.
    add((p) => Math.min(headlight(p) - 0.014, Math.max(0.034 - headlight(p), -1), Math.max(p.y - (p.t - 1.05) * 0.16 - 1.085, p.t - 1.262)), daylight, { out: -0.03, depth: 0.02, step: 0.014, s, v: [0.85, 1.22] });
    for (const [at, radius] of [[0.915, 0.062], [1.075, 0.062]] as const) {
      const v = 1.005 + (at - 1.05) * 0.16;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.72, 0.06, 28, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd4dce4, metalness: 0.95, roughness: 0.14, side: THREE.DoubleSide }));
      const eye = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.74, 20, 12), lamp);
      eye.scale.z = 0.5;
      stand(bowl, side * at, v, -0.05);
      stand(eye, side * at, v, -0.068);
    }
    add((p) => rect(p.t, p.y - (p.t - 1.05) * 0.16, 1.2, 1.0, 0.045, 0.05, 0.02), amber, { out: -0.06, step: 0.02, s, v: [0.88, 1.18] });
    add((p) => fog(p) + 0.015, black, { out: -0.05, s, v: [0.55, 0.78] });
    for (const at of [0.96, 1.07]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 10), at < 1 ? lamp : lens);
      eye.scale.z = 0.5;
      stand(eye, side * at, 0.66, -0.035);
    }
    // Aluminium treads in the step openings.
    for (const y of [0.57, 0.91]) shell.add(roundedBox(0.13, 0.022, 0.19, 0.008, chrome, side * 1.12, y, axleZ + 0.805, false));
    // Fairing that closes the space to the body behind.
    shell.add(roundedBox(0.05, 2.35, 0.24, 0.024, paint, side * 1.225, 2.24, cab.back - 0.09));
  }

  // --- What shows through the glass from outside ---
  const inside = new THREE.Group();
  const cloth = plain(0x17130f, 0.9, 0);
  const leather = plain(0x3a2a20, 0.7, 0);
  inside.add(roundedBox(2.3, 1.75, 0.05, 0.02, cloth, 0, 2.2, cab.back + 0.55, false));
  inside.add(roundedBox(2.3, 0.05, 2, 0.02, cloth, 0, 1.3, cabZ, false), roundedBox(2.3, 0.05, 1.4, 0.02, cloth, 0, 3.02, cabZ + 0.1, false));
  inside.add(roundedBox(2.2, 0.5, 0.42, 0.1, cloth, 0, 1.74, cabZ + 0.82, false));
  for (const side of [-1, 1]) {
    inside.add(roundedBox(0.52, 0.78, 0.17, 0.08, leather, side * 0.62, 2.0, cabZ - 0.12, false));
    inside.add(roundedBox(0.3, 0.22, 0.12, 0.05, leather, side * 0.62, 2.52, cabZ - 0.14, false));
  }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.018, 8, 28), cloth);
  wheel.position.set(0.58, 2.0, cabZ + 0.5);
  wheel.rotation.x = -0.9;
  inside.add(wheel);
  blinds.push(inside);
  shell.add(inside);
}

/** Mirror arms and housings as seen from outside. */
export function buildSideMirrors(group: THREE.Group, cabZ: number, paint: THREE.Material, dark: THREE.Material): void {
  const silver = plain(0xd4dce4, 0.06, 1);
  silver.userData.grime = 0;
  for (const side of [-1, 1]) {
    const z = cabZ + 0.92;
    for (const [y, reach] of [[2.66, 0.5], [2.02, 0.5]]) {
      const arm = roundedBox(reach, 0.05, 0.09, 0.024, dark, side * (1.2 + reach / 2), y, z + 0.02);
      arm.rotation.y = side * 0.12;
      group.add(arm);
    }
    // Two heads, each with a painted cap, a dark rim and glass facing backwards.
    for (const [y, h] of [[2.42, 0.5], [2.03, 0.24]]) {
      const head = roundedBox(0.27, h, 0.15, 0.06, dark, side * 1.66, y, z);
      const cap = roundedBox(0.262, h - 0.02, 0.1, 0.048, paint, side * 1.66, y, z + 0.034);
      const glass = roundedBox(0.225, h - 0.045, 0.012, 0.005, silver, side * 1.66, y, z - 0.074, false);
      group.add(head, cap, glass);
    }
  }
}
