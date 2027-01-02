import * as THREE from "three";
import { keep } from "./keep";
import { surface } from "./surfaces";

/**
 * Close-up cockpit parts: instrument cluster and steering wheel.
 * Both are built in a "face" frame that looks at the driver: +X is the driver's right, +Y up and
 * +Z towards the driver, so text and gauges read the normal way round.
 */

const FONT = "'Barlow Condensed', sans-serif";
/** Dial scale from zero to full, as clockwise angles from three o'clock. */
const DIAL_START = Math.PI * 0.78;
const DIAL_SPAN = Math.PI * 1.44;
const DIAL_RADIUS = 0.0735;
export const SPEED_MAX = 120;
export const RPM_MAX = 3000;

function canvas2d(w: number, h: number): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context missing");
  return ctx;
}

function canvasTexture(ctx: CanvasRenderingContext2D): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(ctx.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

/** Z rotation in the face frame for a needle showing `fraction` of full scale. */
export function needleAngle(fraction: number): number {
  return -(DIAL_START + DIAL_SPAN * THREE.MathUtils.clamp(fraction, 0, 1));
}

/** Tileable normal map of fine pebbled leather. A normal map has mipmaps, so it does not shimmer like a bump map. */
export function leatherNormalMap(cells: number, strength: number, perforated = false): THREE.DataTexture {
  const size = 256;
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const px = new Float32Array(cells * cells);
  const py = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) {
    px[i] = random();
    py[i] = random();
  }
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells;
      const v = (y / size) * cells;
      let first = 9;
      let second = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(u) + i;
          const cy = Math.floor(v) + j;
          const k = ((cy + cells) % cells) * cells + ((cx + cells) % cells);
          const d = Math.hypot(cx + px[k] - u, cy + py[k] - v);
          if (d < first) [first, second] = [d, first];
          else if (d < second) second = d;
        }
      }
      // Rounded pebbles with narrow creases between them.
      let h = Math.min(1, (second - first) * 2.6) ** 0.6;
      if (perforated) {
        const hole = Math.hypot(((x / 32) % 1) - 0.5, ((y / 32) % 1) - 0.5);
        h = h * 0.5 - (hole < 0.2 ? 2.4 : 0);
      }
      height[y * size + x] = h;
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (i: number, j: number) => height[((j + size) % size) * size + ((i + size) % size)];
      const nx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const ny = (at(x, y - 1) - at(x, y + 1)) * strength;
      const n = 1 / Math.hypot(nx, ny, 1);
      const o = (y * size + x) * 4;
      data[o] = (nx * n * 0.5 + 0.5) * 255;
      data[o + 1] = (ny * n * 0.5 + 0.5) * 255;
      data[o + 2] = (n * 0.5 + 0.5) * 255;
      data[o + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 16;
  texture.needsUpdate = true;
  return texture;
}

/** Closed outline of a rounded rectangle, counter-clockwise. */
function roundedOutline(w: number, h: number, r: number): THREE.Vector2[] {
  const points: THREE.Vector2[] = [];
  const centers = [
    [w / 2 - r, h / 2 - r],
    [-w / 2 + r, h / 2 - r],
    [-w / 2 + r, -h / 2 + r],
    [w / 2 - r, -h / 2 + r],
  ];
  centers.forEach(([cx, cy], corner) => {
    for (let i = 0; i <= 8; i++) {
      const a = (corner + i / 8) * (Math.PI / 2);
      points.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  });
  return points;
}

/** Moulded part: a smooth cushion over `outline`, rising to `height` (+Z) with rounded edges. */
function moulded(outline: THREE.Vector2[], height: number, material: THREE.Material, flatness = 8): THREE.Mesh {
  const rings = 14;
  const n = outline.length;
  const position: number[] = [0, 0, height];
  const uv: number[] = [0, 0];
  const index: number[] = [];
  for (let k = 1; k <= rings; k++) {
    const s = 1 - (1 - k / rings) ** 2.2;
    const z = height * Math.sqrt(Math.max(0, 1 - s ** flatness));
    for (const p of outline) {
      position.push(p.x * s, p.y * s, z);
      uv.push(p.x * s, p.y * s);
    }
  }
  for (let i = 0; i < n; i++) index.push(0, 1 + i, 1 + ((i + 1) % n));
  for (let k = 0; k < rings - 1; k++) {
    for (let i = 0; i < n; i++) {
      const a = 1 + k * n + i;
      const b = 1 + k * n + ((i + 1) % n);
      index.push(a, a + n, b + n, a, b + n, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

function repeated(texture: THREE.Texture, x: number, y: number): THREE.Texture {
  const copy = texture.clone();
  copy.repeat.set(x, y);
  copy.needsUpdate = true;
  return copy;
}

// ---------------------------------------------------------------------------------------------
// Instrument cluster
// ---------------------------------------------------------------------------------------------

interface DialSpec {
  max: number;
  numeral: number;
  major: number;
  minor: number;
  unit: string;
  bands: Array<{ from: number; to: number; color: string }>;
  small: { left: string; right: string; icon: "fuel" | "air"; value: number };
}

function drawDial(ctx: CanvasRenderingContext2D, spec: DialSpec): void {
  const size = ctx.canvas.width;
  const c = size / 2;
  const r = c * 0.985;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#050607";
  ctx.fillRect(0, 0, size, size);
  // Matt black face, slightly lighter where light falls in from below the hood
  const face = ctx.createLinearGradient(0, 0, 0, size);
  face.addColorStop(0, "#040506");
  face.addColorStop(0.45, "#0b0d10");
  face.addColorStop(1, "#15181c");
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  // Turned inner disc
  const disc = ctx.createRadialGradient(c, c * 0.9, r * 0.05, c, c, r * 0.55);
  disc.addColorStop(0, "#191d22");
  disc.addColorStop(0.96, "#0d1013");
  disc.addColorStop(1, "#23282e");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.52, 0, Math.PI * 2);
  ctx.fill();

  const angle = (value: number) => DIAL_START + DIAL_SPAN * (value / spec.max);
  for (const band of spec.bands) {
    ctx.strokeStyle = band.color;
    ctx.lineWidth = r * 0.035;
    ctx.beginPath();
    ctx.arc(c, c, r * 0.925, angle(band.from), angle(band.to));
    ctx.stroke();
  }
  const tick = (value: number, inner: number, width: number, color: string) => {
    const a = angle(value);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r * inner, c + Math.sin(a) * r * inner);
    ctx.lineTo(c + Math.cos(a) * r * 0.945, c + Math.sin(a) * r * 0.945);
    ctx.stroke();
  };
  const count = Math.round(spec.max / spec.minor);
  for (let i = 0; i <= count; i++) {
    const value = i * spec.minor;
    const isNumeral = value % spec.numeral === 0;
    const isMajor = value % spec.major === 0;
    tick(value, isNumeral ? 0.8 : isMajor ? 0.85 : 0.895, r * (isNumeral ? 0.02 : isMajor ? 0.013 : 0.007), isMajor ? "#f4f6f7" : "#b9c0c6");
  }
  ctx.fillStyle = "#f6f7f8";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${r * 0.185}px ${FONT}`;
  for (let value = 0; value <= spec.max; value += spec.numeral) {
    const a = angle(value);
    ctx.fillText(String(value), c + Math.cos(a) * r * 0.665, c + Math.sin(a) * r * 0.665);
  }
  ctx.font = `500 ${r * 0.095}px ${FONT}`;
  ctx.fillStyle = "#aab2b9";
  ctx.fillText(spec.unit, c, c - r * 0.3);

  // Small printed gauge in the gap at the bottom
  const gy = c + r * 0.86;
  const gr = r * 0.36;
  const from = Math.PI * 1.2;
  const to = Math.PI * 1.8;
  ctx.strokeStyle = "#dfe3e6";
  ctx.lineWidth = r * 0.01;
  ctx.beginPath();
  ctx.arc(c, gy, gr, from, to);
  ctx.stroke();
  for (let i = 0; i <= 4; i++) {
    const a = from + ((to - from) * i) / 4;
    const long = i % 2 === 0 ? 0.8 : 0.88;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * gr * long, gy + Math.sin(a) * gr * long);
    ctx.lineTo(c + Math.cos(a) * gr, gy + Math.sin(a) * gr);
    ctx.stroke();
  }
  ctx.strokeStyle = "#e0301e";
  ctx.beginPath();
  ctx.arc(c, gy, gr * 0.94, from, from + (to - from) * 0.14);
  ctx.stroke();
  ctx.fillStyle = "#c9cfd4";
  ctx.font = `500 ${r * 0.08}px ${FONT}`;
  ctx.fillText(spec.small.left, c - gr * 0.98, gy - gr * 0.38);
  ctx.fillText(spec.small.right, c + gr * 0.98, gy - gr * 0.38);
  const needle = from + (to - from) * spec.small.value;
  ctx.strokeStyle = "#ff5a34";
  ctx.lineWidth = r * 0.016;
  ctx.beginPath();
  ctx.moveTo(c + Math.cos(needle) * gr * 0.25, gy + Math.sin(needle) * gr * 0.25);
  ctx.lineTo(c + Math.cos(needle) * gr * 0.9, gy + Math.sin(needle) * gr * 0.9);
  ctx.stroke();
  // Pictogram
  ctx.strokeStyle = "#c9cfd4";
  ctx.fillStyle = "#c9cfd4";
  ctx.lineWidth = r * 0.012;
  const s = r * 0.05;
  if (spec.small.icon === "fuel") {
    ctx.strokeRect(c - s * 0.8, gy - s * 0.2, s * 1.1, s * 1.7);
    ctx.fillRect(c - s * 0.5, gy, s * 0.5, s * 0.5);
    ctx.beginPath();
    ctx.moveTo(c + s * 0.3, gy + s * 0.5);
    ctx.lineTo(c + s * 0.8, gy + s * 0.5);
    ctx.lineTo(c + s * 0.8, gy - s * 0.1);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(c, gy + s * 0.6, s * 0.75, 0, Math.PI * 2);
    ctx.moveTo(c - s * 1.25, gy);
    ctx.arc(c, gy + s * 0.6, s * 1.35, Math.PI * 1.15, Math.PI * 0.85, true);
    ctx.stroke();
  }
}

/** Bezel swept round the dial: chrome lip and a dark funnel down to the face. */
function ring(profile: Array<[number, number]>, material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(r, z)),
    96,
  );
  geometry.rotateX(Math.PI / 2);
  return new THREE.Mesh(geometry, material);
}

function buildNeedle(): THREE.Group {
  const needle = new THREE.Group();
  const length = DIAL_RADIUS * 0.86;
  const shape = new THREE.Shape();
  shape.moveTo(-0.014, -0.0017);
  shape.lineTo(length, -0.00045);
  shape.lineTo(length, 0.00045);
  shape.lineTo(-0.014, 0.0017);
  shape.closePath();
  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.0008, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: 0xff3a14, emissive: 0xff2c08, emissiveIntensity: 0.75, roughness: 0.45 }),
  );
  needle.add(blade);
  return needle;
}

export interface ClusterBuild {
  group: THREE.Group;
  speedNeedle: THREE.Object3D;
  rpmNeedle: THREE.Object3D;
}

/** Two recessed analogue dials with physical needles either side of the driver display. */
export function buildInstrumentCluster(displayTexture: THREE.Texture): ClusterBuild {
  const group = new THREE.Group();
  group.rotation.y = Math.PI;

  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe3e7, metalness: 1, roughness: 0.16 });
  const satinBlack = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, metalness: 0.1, roughness: 0.55, side: THREE.DoubleSide });
  const gloss = new THREE.MeshStandardMaterial({ color: 0x050607, metalness: 0, roughness: 0.12 });
  // Adds only its reflections on top of what is behind it, like clear glass.
  const glass = new THREE.MeshStandardMaterial({
    color: 0x000000,
    metalness: 0,
    roughness: 0.06,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Dash panel the dials are sunk into
  const panel = moulded(roundedOutline(0.456, 0.19, 0.03), 0.006, gloss, 40);
  panel.position.z = 0.002;
  group.add(panel);

  const specs: DialSpec[] = [
    {
      max: SPEED_MAX,
      numeral: 20,
      major: 10,
      minor: 2,
      unit: "km/h",
      bands: [],
      small: { left: "0", right: "12", icon: "air", value: 0.7 },
    },
    {
      max: RPM_MAX / 100,
      numeral: 5,
      major: 5,
      minor: 1,
      unit: "r/min x100",
      bands: [
        { from: 10, to: 15, color: "#2fb457" },
        { from: 23, to: 30, color: "#d8291b" },
      ],
      small: { left: "E", right: "F", icon: "fuel", value: 0.78 },
    },
  ];
  const needles: THREE.Object3D[] = [];
  const redraw: Array<() => void> = [];
  specs.forEach((spec, i) => {
    const dial = new THREE.Group();
    dial.position.set(i === 0 ? -0.1335 : 0.1335, 0.001, 0);
    group.add(dial);

    const ctx = canvas2d(1024, 1024);
    drawDial(ctx, spec);
    const texture = canvasTexture(ctx);
    redraw.push(() => {
      drawDial(ctx, spec);
      texture.needsUpdate = true;
    });
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(DIAL_RADIUS, 96),
      new THREE.MeshStandardMaterial({
        map: texture,
        emissive: 0xffffff,
        emissiveMap: texture,
        emissiveIntensity: 0.42,
        roughness: 0.85,
      }),
    );
    face.position.z = 0.0095;
    dial.add(face);
    dial.add(
      ring([[DIAL_RADIUS - 0.0012, 0.0096], [DIAL_RADIUS + 0.0012, 0.0225]], satinBlack),
      ring(
        [
          [DIAL_RADIUS + 0.001, 0.0222],
          [DIAL_RADIUS + 0.0018, 0.0242],
          [DIAL_RADIUS + 0.0034, 0.0248],
          [DIAL_RADIUS + 0.005, 0.0236],
          [DIAL_RADIUS + 0.0062, 0.0195],
          [DIAL_RADIUS + 0.0066, 0.006],
        ],
        chrome,
      ),
    );

    const needle = buildNeedle();
    needle.position.z = 0.0135;
    needle.rotation.z = needleAngle(0);
    dial.add(needle);
    needles.push(needle);
    const cap = ring([[0, 0.0195], [0.0075, 0.019], [0.0098, 0.0172], [0.0102, 0.0098]], satinBlack);
    const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.0088, 0.0005, 10, 48), chrome);
    capRing.position.z = 0.0186;
    dial.add(cap, capRing);

    // Slightly domed glass
    const cover = ring([[0, 0.0238], [0.03, 0.0236], [0.055, 0.0229], [DIAL_RADIUS + 0.001, 0.0219]], glass);
    cover.renderOrder = 3;
    dial.add(cover);
  });

  // Driver display between the dials
  const frame = moulded(roundedOutline(0.1, 0.156, 0.008), 0.008, satinBlack, 40);
  frame.position.z = 0.006;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0905, 0.1465),
    new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: displayTexture,
      emissiveIntensity: 1,
      roughness: 0.14,
    }),
  );
  screen.position.z = 0.0148;
  group.add(frame, screen);

  // The web font may arrive after the first drawing.
  void document.fonts?.load(`600 40px ${FONT}`).then(() => redraw.forEach((draw) => draw()));

  return { group, speedNeedle: needles[0], rpmNeedle: needles[1] };
}

// ---------------------------------------------------------------------------------------------
// Steering wheel
// ---------------------------------------------------------------------------------------------

type Icon = "plus" | "minus" | "prev" | "next" | "phone" | "voice" | "up" | "down" | "ok" | "back" | "cruise" | "distance";

function iconTexture(icon: Icon): THREE.CanvasTexture {
  const ctx = canvas2d(128, 128);
  ctx.strokeStyle = ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 9;
  ctx.lineCap = ctx.lineJoin = "round";
  const line = (...points: number[]) => {
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  };
  const triangle = (...p: number[]) => {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(p[2], p[3]);
    ctx.lineTo(p[4], p[5]);
    ctx.closePath();
    ctx.fill();
  };
  switch (icon) {
    case "plus":
      line(64, 36, 64, 92);
      line(36, 64, 92, 64);
      break;
    case "minus":
      line(36, 64, 92, 64);
      break;
    case "prev":
      triangle(66, 38, 66, 90, 34, 64);
      triangle(94, 38, 94, 90, 62, 64);
      break;
    case "next":
      triangle(62, 38, 62, 90, 94, 64);
      triangle(34, 38, 34, 90, 66, 64);
      break;
    case "phone":
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.arc(86, 42, 48, Math.PI * 0.56, Math.PI * 0.94);
      ctx.stroke();
      ctx.lineWidth = 20;
      line(41, 50, 45, 60);
      line(68, 83, 78, 87);
      break;
    case "voice":
      ctx.beginPath();
      ctx.roundRect(53, 30, 22, 42, 11);
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(64, 62, 21, 0, Math.PI);
      ctx.stroke();
      line(64, 84, 64, 98);
      break;
    case "up":
      line(40, 76, 64, 50, 88, 76);
      break;
    case "down":
      line(40, 52, 64, 78, 88, 52);
      break;
    case "ok":
      ctx.font = `600 58px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("OK", 64, 67);
      break;
    case "back":
      line(52, 38, 34, 56, 52, 74);
      ctx.beginPath();
      ctx.moveTo(36, 56);
      ctx.lineTo(74, 56);
      ctx.arc(74, 73, 17, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(56, 90);
      ctx.stroke();
      break;
    case "cruise":
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(64, 72, 32, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
      line(64, 72, 82, 52);
      break;
    case "distance":
      ctx.lineWidth = 7;
      ctx.strokeRect(34, 44, 30, 26);
      line(74, 84, 98, 84);
      line(74, 68, 98, 68);
      line(74, 52, 98, 52);
      break;
  }
  return canvasTexture(ctx);
}

/** Round enamel badge with a crown above V8 lettering. */
function badgeTexture(): THREE.CanvasTexture {
  const size = 512;
  const ctx = canvas2d(size, size);
  const c = size / 2;
  const enamel = ctx.createRadialGradient(c, c * 0.7, 20, c, c, c);
  enamel.addColorStop(0, "#1d3f78");
  enamel.addColorStop(1, "#07142c");
  ctx.fillStyle = enamel;
  ctx.fillRect(0, 0, size, size);
  const metal = ctx.createLinearGradient(0, 90, 0, 420);
  metal.addColorStop(0, "#ffffff");
  metal.addColorStop(0.48, "#c3cad1");
  metal.addColorStop(0.52, "#8b949d");
  metal.addColorStop(1, "#eef1f4");
  ctx.fillStyle = ctx.strokeStyle = metal;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(c, c, 212, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(c - 84, 196);
  ctx.lineTo(c - 104, 112);
  ctx.lineTo(c - 52, 150);
  ctx.lineTo(c, 88);
  ctx.lineTo(c + 52, 150);
  ctx.lineTo(c + 104, 112);
  ctx.lineTo(c + 84, 196);
  ctx.closePath();
  ctx.fill();
  ctx.font = "italic 800 218px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("V8", c - 6, 318);
  return canvasTexture(ctx);
}

const RIM_RADIUS = 0.175;
const RIM_TUBE = 0.0162;

/** Leather-wrapped wheel. Rotate the returned group about Z to steer. */
export function buildSteeringWheel(): THREE.Group {
  const wheel = new THREE.Group();
  const face = new THREE.Group();
  face.rotation.y = Math.PI;
  wheel.add(face);

  const grain = keep("wheel grain", () => leatherNormalMap(22, 1.5));
  const holes = keep("wheel holes", () => leatherNormalMap(22, 1.3, true));
  const leather = (map: THREE.Texture, color: number, roughness: number) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, normalMap: map, normalScale: new THREE.Vector2(0.55, 0.55) });
  const softTouch = leather(keep("soft touch", () => repeated(grain, 34, 34)), 0x17181a, 0.62);
  const shell = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.5, metalness: 0.05 });
  const keyMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.42, metalness: 0.05 });
  const satin = new THREE.MeshStandardMaterial({ color: 0xb4b8bc, roughness: 0.3, metalness: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe4e8eb, roughness: 0.12, metalness: 1 });

  // Rim: smooth hide top and bottom, perforated grips at a quarter to three
  const arc = (from: number, to: number, tube: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(RIM_RADIUS, tube, 28, Math.ceil((to - from) * 40), to - from),
      material,
    );
    mesh.rotation.z = from;
    mesh.scale.z = 1.14;
    face.add(mesh);
  };
  const grip = 0.62;
  const smoothHide = leather(keep("smooth hide", () => repeated(grain, 22, 3)), 0x3a2219, 0.5);
  const gripHide = leather(keep("grip hide", () => repeated(holes, 9, 4)), 0x24150f, 0.6);
  arc(grip, Math.PI - grip, RIM_TUBE, smoothHide);
  arc(Math.PI + grip, Math.PI * 2 - grip, RIM_TUBE, smoothHide);
  arc(-grip, grip, RIM_TUBE + 0.0006, gripHide);
  arc(Math.PI - grip, Math.PI + grip, RIM_TUBE + 0.0006, gripHide);
  // Sewn joints between the hides
  const joint = new THREE.TorusGeometry(RIM_TUBE + 0.0004, 0.0009, 8, 40);
  for (const a of [grip, Math.PI - grip, Math.PI + grip, -grip]) {
    const seam = new THREE.Mesh(joint, shell);
    seam.position.set(Math.cos(a) * RIM_RADIUS, Math.sin(a) * RIM_RADIUS, 0);
    seam.rotation.set(Math.PI / 2, a, 0, "ZXY");
    seam.scale.y = 1.12;
    face.add(seam);
  }
  // Slanted stitching along the inside of the rim, just on the driver's side
  const stitches = 168;
  const thread = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.0006, 0.0034, 3, 6),
    new THREE.MeshStandardMaterial({ color: 0x8f7a5c, roughness: 0.9 }),
    stitches,
  );
  const pose = new THREE.Object3D();
  const tilt = 0.62;
  for (let i = 0; i < stitches; i++) {
    const a = (i / stitches) * Math.PI * 2;
    const radius = RIM_RADIUS - Math.cos(tilt) * (RIM_TUBE + 0.0006);
    pose.position.set(Math.cos(a) * radius, Math.sin(a) * radius, Math.sin(tilt) * RIM_TUBE * 1.17);
    pose.rotation.set(0, 0, a + 0.5);
    pose.updateMatrix();
    thread.setMatrixAt(i, pose.matrix);
  }
  face.add(thread);

  // Airbag cover with a parting gap to the shell behind it
  const outline = new THREE.Path();
  outline.moveTo(0.074, 0.05);
  outline.quadraticCurveTo(0, 0.069, -0.074, 0.05);
  outline.quadraticCurveTo(-0.09, 0.044, -0.088, 0.018);
  outline.quadraticCurveTo(-0.078, -0.045, -0.052, -0.074);
  outline.quadraticCurveTo(-0.044, -0.084, -0.03, -0.086);
  outline.quadraticCurveTo(0, -0.091, 0.03, -0.086);
  outline.quadraticCurveTo(0.044, -0.084, 0.052, -0.074);
  outline.quadraticCurveTo(0.078, -0.045, 0.088, 0.018);
  outline.quadraticCurveTo(0.09, 0.044, 0.074, 0.05);
  const pad = outline.getPoints(14).slice(0, -1);
  const back = moulded(pad.map((p) => p.clone().multiplyScalar(1.045)), 0.022, shell, 10);
  back.position.z = -0.014;
  const airbag = moulded(pad, 0.031, softTouch, 5);
  airbag.position.z = 0.001;
  face.add(back, airbag);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.054, 0.05, 40), shell);
  column.rotation.x = Math.PI / 2;
  column.position.z = -0.034;
  face.add(column);

  // Badge
  const badge = new THREE.Mesh(
    new THREE.CircleGeometry(0.0205, 64),
    new THREE.MeshStandardMaterial({ map: keep("wheel badge", () => badgeTexture()), roughness: 0.2, metalness: 0.35 }),
  );
  badge.position.set(0, 0.006, 0.0336);
  const badgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.0212, 0.0017, 14, 64), chrome);
  badgeRing.position.set(0, 0.006, 0.0326);
  face.add(badge, badgeRing);

  const keys: Icon[][] = [
    ["plus", "prev", "phone", "minus", "next", "voice"],
    ["up", "ok", "cruise", "down", "back", "distance"],
  ];
  [-1, 1].forEach((side, s) => {
    const spoke = new THREE.Group();
    spoke.position.set(side * 0.124, 0.012, 0);
    spoke.rotation.z = side * 0.05;
    face.add(spoke);
    const arm = moulded(roundedOutline(0.092, 0.064, 0.012), 0.019, shell, 12);
    arm.position.z = -0.013;
    const plate = moulded(roundedOutline(0.082, 0.056, 0.01), 0.004, satin, 16);
    plate.position.z = 0.0045;
    const well = moulded(roundedOutline(0.066, 0.0465, 0.007), 0.0016, shell, 24);
    well.position.set(side * -0.0015, 0, 0.0078);
    spoke.add(arm, plate, well);
    keys[s].forEach((icon, i) => {
      const x = side * -0.0015 + ((i % 3) - 1) * 0.0213;
      const y = i < 3 ? 0.0112 : -0.0112;
      const key = moulded(roundedOutline(0.0199, 0.0208, 0.0032), 0.0034, keyMat, 10);
      key.position.set(x, y, 0.0088);
      const print = new THREE.Mesh(
        new THREE.PlaneGeometry(0.0155, 0.0155),
        new THREE.MeshBasicMaterial({
          map: keep(`icon ${icon}`, () => iconTexture(icon)),
          color: icon === "phone" ? 0x63d68c : 0xd9e0e6,
          transparent: true,
          depthWrite: false,
        }),
      );
      print.position.set(x, y, 0.0127);
      spoke.add(key, print);
    });
    // Twin lower spokes with a satin inlay
    const lower = new THREE.Group();
    lower.position.set(side * 0.062, -0.118, 0);
    lower.rotation.z = side * 0.42;
    const limb = moulded(roundedOutline(0.034, 0.1, 0.01), 0.018, shell, 10);
    limb.position.z = -0.012;
    const inlay = moulded(roundedOutline(0.016, 0.082, 0.006), 0.0035, satin, 12);
    inlay.position.z = 0.0042;
    lower.add(limb, inlay);
    face.add(lower);
  });
  return wheel;
}

// ---------------------------------------------------------------------------------------------
// Reflections
// ---------------------------------------------------------------------------------------------

/** What the inside of the cab reflects: bright windows in a dark leather box. */
export function cabReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const flat = (r: number, g: number, b: number) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(5, 4, 5), flat(0.3, 0.27, 0.25)));
  const pane = (w: number, h: number, x: number, y: number, z: number, turn: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    scene.add(mesh);
  };
  const sky = flat(2.6, 2.9, 3.3);
  const horizon = flat(1.1, 1.15, 1.1);
  pane(4.2, 1.1, 0, 0.95, 2.4, 0, sky);
  pane(4.2, 0.35, 0, 0.22, 2.4, 0, horizon);
  for (const side of [-1, 1]) {
    pane(2.2, 1, side * 2.4, 0.9, 0.5, Math.PI / 2, sky);
    pane(2.2, 0.3, side * 2.4, 0.25, 0.5, Math.PI / 2, horizon);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.025).texture;
  pmrem.dispose();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return texture;
}

/** Swap the open-sky reflections for the cab's own on everything inside it. */
export function applyCabReflections(cab: THREE.Object3D, texture: THREE.Texture, turn: THREE.Euler): void {
  cab.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    // The sun shadow map is far too coarse for close-ups: its edges would crawl over the dash.
    o.receiveShadow = false;
    for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      material.envMap = texture;
      material.envMapIntensity = 1.1;
      // The roof and doors keep most of the low sun out.
      if (!material.defines?.INTERIOR) surface(material, { INTERIOR: 0.28 });
      material.envMapRotation = turn;
    }
  });
}
