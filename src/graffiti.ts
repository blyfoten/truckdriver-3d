import * as THREE from "three";
import { keep } from "./keep";
import { photo } from "./photos";
import { surface, surfaceUniforms } from "./surfaces";

/**
 * Graffiti, painted the way it is done with cans: a soft fill, a block shadow, outlines and
 * highlights on top, mist and drips. No fonts: every letter is a few strokes of the arm.
 * The sheets are 10.4 x 3.5 m, so a pixel is about 5 mm of wall.
 */
const W = 2048;
const H = 688;

type Ctx = CanvasRenderingContext2D;
interface Dab { x: number; y: number; r: number }
interface Letter { dabs: Dab[]; bottom: number }

/** Strokes in a box of height 1, y down. A leading 1 means a curve through the points, 0 straight lines. */
const LETTERS: Record<string, number[][]> = {
  A: [[0, 0, 1, 0.34, 0, 0.72, 1], [0, 0.08, 0.68, 0.64, 0.64]],
  "Ä": [[0, 0, 1, 0.34, 0.1, 0.72, 1], [0, 0.08, 0.7, 0.64, 0.68], [0, 0.08, -0.33, 0.11, -0.32], [0, 0.58, -0.33, 0.61, -0.32]],
  B: [[0, 0.02, 1, 0, 0], [1, 0, 0, 0.46, 0.02, 0.56, 0.24, 0.42, 0.45, 0.04, 0.48], [1, 0.04, 0.48, 0.5, 0.52, 0.66, 0.76, 0.48, 0.98, 0.02, 1]],
  C: [[1, 0.66, 0.16, 0.4, 0, 0.08, 0.28, 0.06, 0.72, 0.38, 1, 0.68, 0.84]],
  D: [[0, 0.04, 1, 0, 0], [1, 0, 0, 0.44, 0.06, 0.7, 0.48, 0.48, 0.92, 0.04, 1]],
  E: [[0, 0.62, 0, 0, 0.02, 0.03, 1, 0.64, 0.97], [0, 0.02, 0.5, 0.52, 0.48]],
  F: [[0, 0.64, 0, 0, 0.03, 0.04, 1], [0, 0.02, 0.48, 0.52, 0.45]],
  H: [[0, 0.02, 0, 0, 1], [0, 0.62, 0, 0.64, 1], [0, 0, 0.53, 0.64, 0.47]],
  J: [[0, 0.16, 0, 0.64, 0], [1, 0.5, 0, 0.5, 0.66, 0.3, 1, 0, 0.78]],
  K: [[0, 0, 0, 0.03, 1], [0, 0.62, 0, 0.04, 0.56], [0, 0.22, 0.42, 0.68, 1]],
  L: [[0, 0.04, 0, 0, 0.97, 0.56, 1]],
  M: [[0, 0, 1, 0.08, 0, 0.42, 0.62, 0.76, 0, 0.86, 1]],
  N: [[0, 0, 1, 0.03, 0, 0.62, 1, 0.66, 0]],
  O: [[1, 0.36, 0, 0.05, 0.3, 0.06, 0.74, 0.38, 1, 0.7, 0.7, 0.68, 0.26, 0.36, 0]],
  R: [[0, 0, 1, 0.02, 0], [1, 0.02, 0, 0.5, 0.03, 0.62, 0.28, 0.42, 0.5, 0.04, 0.54], [0, 0.28, 0.54, 0.66, 1]],
  S: [[1, 0.64, 0.14, 0.38, 0, 0.08, 0.18, 0.28, 0.45, 0.6, 0.68, 0.38, 1, 0, 0.88]],
  T: [[0, 0, 0.03, 0.72, 0], [0, 0.37, 0.02, 0.33, 1]],
  U: [[1, 0, 0, 0.03, 0.6, 0.3, 1, 0.62, 0.64, 0.66, 0]],
  V: [[0, 0, 0, 0.34, 1, 0.72, 0]],
  W: [[0, 0, 0, 0.2, 1, 0.46, 0.34, 0.68, 1, 0.94, 0]],
  "8": [[1, 0.6, 0.18, 0.34, 0, 0.1, 0.22, 0.36, 0.47, 0.64, 0.74, 0.34, 1, 0.04, 0.74, 0.34, 0.47, 0.6, 0.18]],
  "2": [[1, 0.04, 0.2, 0.34, 0, 0.58, 0.26, 0.3, 0.66, 0, 1], [0, 0, 1, 0.62, 0.97]],
  "6": [[1, 0.56, 0.02, 0.16, 0.34, 0.04, 0.76, 0.32, 1, 0.6, 0.76, 0.34, 0.54, 0.08, 0.7]],
  "'": [[0, 0.1, 0, 0.02, 0.2]],
  "-": [[0, 0, 0.55, 0.4, 0.5]],
  // Not letters, but drawn with the same arm.
  crown: [[0, 0.06, 1, 0, 0.2, 0.38, 0.66, 0.66, 0, 0.95, 0.66, 1.32, 0.18, 1.24, 1, 0.06, 0.98]],
  arrow: [[1, 0, 0.3, 1.1, 0.62, 2.4, 0.5, 3.5, 0.34], [0, 3.1, 0, 3.62, 0.32, 3.2, 0.8]],
  line: [[1, 0, 0.5, 1.6, 0.2, 3.2, 0.34, 4.6, 0]],
};

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sheet(scale: number): Ctx {
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");
  ctx.scale(scale, scale);
  return ctx;
}

/** Evenly spaced points along a stroke. */
function trace(stroke: number[], step: number): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 1; i < stroke.length; i += 2) points.push([stroke[i], stroke[i + 1]]);
  const out: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    const count = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      const at = (a: number, b: number, c: number, d: number): number =>
        stroke[0] ? 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t) : b + (c - b) * t;
      out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

class Painter {
  readonly ctx: Ctx;
  private readonly scale: number;
  private readonly rand: () => number;

  constructor(scale: number, seed: number) {
    this.scale = scale;
    this.ctx = sheet(scale);
    this.rand = random(seed);
  }

  private around(spread: number): number {
    return (this.rand() + this.rand() + this.rand() - 1.5) * spread;
  }

  /** The dabs of paint that make up a letter. */
  private letter(glyph: string, x: number, y: number, size: number, radius: number, lean: number, turn: number): Letter {
    const dabs: Dab[] = [];
    const phase = this.rand() * 6;
    for (const stroke of LETTERS[glyph]) {
      const points = trace(stroke, 3 / size);
      points.forEach(([px, py], i) => {
        // The arm never moves evenly.
        const wave = Math.sin(i * 0.045 + phase) * 0.11 + Math.sin(i * 0.017 + phase * 2) * 0.08;
        const lx = (px - 0.35) * size + (0.5 - py) * size * lean;
        const ly = (py - 0.5) * size;
        dabs.push({ x: x + lx * Math.cos(turn) - ly * Math.sin(turn), y: y + lx * Math.sin(turn) + ly * Math.cos(turn), r: radius * (1 + wave) });
      });
    }
    return { dabs, bottom: Math.max(...dabs.map((dab) => dab.y + dab.r)) };
  }

  /** `chisel`: angular letters, as if cut with a flat nib, instead of round ones. */
  private shape(letter: Letter, grow: number, chisel: boolean): Path2D {
    const path = new Path2D();
    for (const { x, y, r } of letter.dabs) {
      const s = r + grow;
      if (chisel) {
        path.moveTo(x - s * 0.72, y - s * 0.98);
        path.lineTo(x + s * 1.12, y - s * 0.84);
        path.lineTo(x + s * 0.72, y + s * 0.98);
        path.lineTo(x - s * 1.12, y + s * 0.84);
      } else {
        path.moveTo(x + s, y);
        path.arc(x, y, s, 0, Math.PI * 2);
      }
      path.closePath();
    }
    return path;
  }

  /** Fills with the soft edge of a spray can: only the blurred shadow of the shape is seen. */
  private mist(ctx: Ctx, path: Path2D, color: string, soft: number, alpha = 1): void {
    const away = W * 2 * this.scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = color;
    ctx.shadowBlur = soft * 2 * this.scale;
    ctx.shadowOffsetX = away;
    // The offset is in pixels whatever way the sheet is turned, so the shape is moved in pixels too.
    const { a, b, c, d, e, f } = ctx.getTransform();
    ctx.setTransform(a, b, c, d, e - away, f);
    ctx.fillStyle = "#000";
    ctx.fill(path);
    ctx.restore();
  }

  /** Droplets that miss the line. */
  private specks(ctx: Ctx, dabs: Dab[], color: string, count: number, reach: number): void {
    ctx.save();
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const dab = dabs[Math.floor(this.rand() * dabs.length)];
      const angle = this.rand() * Math.PI * 2;
      const from = dab.r * 0.9 + Math.abs(this.around(reach));
      const size = 0.5 + this.rand() ** 4 * 2.4;
      ctx.globalAlpha = 0.25 + this.rand() * 0.6;
      ctx.beginPath();
      ctx.arc(dab.x + Math.cos(angle) * from, dab.y + Math.sin(angle) * from, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Where the can stood still too long the paint runs. */
  private drip(x: number, y: number, color: string, length: number, width: number): void {
    const path = new Path2D();
    let px = x;
    for (let d = 0; d <= length; d += 2) {
      const t = d / length;
      px += this.around(0.25);
      const r = width * (0.5 - 0.22 * t) + (t > 0.94 ? width * 0.16 : 0);
      path.moveTo(px + r, y + d);
      path.arc(px, y + d, r, 0, Math.PI * 2);
    }
    this.mist(this.ctx, path, color, 0.6, 0.95);
  }

  private dripFrom(letter: Letter, color: string, longest: number, width: number): void {
    const low = letter.dabs.filter((dab) => dab.y + dab.r > letter.bottom - 14);
    const dab = low[Math.floor(this.rand() * low.length)];
    this.drip(dab.x + this.around(dab.r), dab.y + dab.r * 0.6, color, longest * (0.25 + 0.75 * this.rand()), width);
  }

  private word(text: string, x: number, y: number, size: number, radius: number, advance: number, lean: number, bounce: number): Letter[] {
    let at = x;
    return [...text].flatMap((glyph, i) => {
      if (glyph === " ") {
        at += size * 0.42;
        return [];
      }
      const box = Math.max(...LETTERS[glyph].flatMap((stroke) => stroke.slice(1).filter((_, k) => k % 2 === 0)));
      const big = size * (1 + this.around(bounce));
      const letter = this.letter(glyph, at + size * 0.35, y + (i % 2 ? 1 : -1) * size * bounce * 0.35, big, radius, lean, this.around(bounce * 0.6));
      at += box * size + advance;
      return [letter];
    });
  }

  piece(text: string, x: number, y: number, look: {
    size: number; radius: number; advance: number; chisel: boolean; lean: number;
    /** Mist behind the letters. */
    cloud?: string;
    glow: string; block: string; line: string; fill: [string, string, string];
    /** Rolled on in one flat colour, without highlights. */
    flat?: boolean;
  }): void {
    const { ctx } = this;
    const { chisel, radius, size } = look;
    const letters = this.word(text, x, y, size, radius, look.advance, look.lean, 0.1);
    const all = letters.flatMap((letter) => letter.dabs);

    // A quick uneven background, from a fat cap held far from the wall.
    for (let i = 0; look.cloud && i < 46; i++) {
      const dab = all[Math.floor((i / 46) * all.length)];
      const blob = new Path2D();
      blob.ellipse(dab.x + this.around(90), dab.y + this.around(110), 50 + this.rand() * 60, 34 + this.rand() * 44, this.rand() * 3, 0, Math.PI * 2);
      this.mist(ctx, blob, look.cloud, 16, 0.2 + this.rand() * 0.22);
    }
    if (look.cloud) this.specks(ctx, all, look.cloud, 2600, 210);

    for (const letter of letters) this.mist(ctx, this.shape(letter, 27, chisel), look.glow, 4.5, 0.92);
    this.specks(ctx, all.map((dab) => ({ ...dab, r: dab.r + 27 })), look.glow, 1500, 34);

    for (const letter of letters) {
      const block = new Path2D();
      for (let d = 2; d <= 30; d += 2) {
        block.addPath(this.shape({ ...letter, dabs: letter.dabs.filter((_, i) => i % 2 === 0) }, 7, chisel), new DOMMatrix([1, 0, 0, 1, d * 0.85, d]));
      }
      this.mist(ctx, block, look.block, 2.2, 0.97);
    }

    for (const letter of letters) {
      const top = Math.min(...letter.dabs.map((dab) => dab.y)) - radius;
      const body = this.shape(letter, 5, chisel);
      const layer = sheet(this.scale);
      this.mist(layer, body, look.fill[1], 2);
      // Fades: the next colour dusted over the first, from above and from below.
      layer.globalCompositeOperation = "source-atop";
      for (const [color, from, to] of [[look.fill[0], top, top + size * 0.5], [look.fill[2], letter.bottom, letter.bottom - size * 0.42]] as const) {
        for (let i = 0; i < 26; i++) {
          const t = this.rand() ** 1.6;
          const dab = letter.dabs[Math.floor(this.rand() * letter.dabs.length)];
          const puff = new Path2D();
          puff.ellipse(dab.x + this.around(radius * 2), from + (to - from) * t, 62, 30, this.around(0.5), 0, Math.PI * 2);
          this.mist(layer, puff, color, 15, 0.62 - t * 0.38);
        }
      }
      const extras = look.flat ? 0 : 7;
      // Passes of the can show as faint bands, and dots as bubbles.
      for (let i = 0; i < 15; i++) {
        const dab = letter.dabs[Math.floor(this.rand() * letter.dabs.length)];
        const band = new Path2D();
        band.ellipse(dab.x, dab.y + this.around(radius), 70, 5 + this.rand() * 7, 0.5 + this.around(0.3), 0, Math.PI * 2);
        this.mist(layer, band, this.rand() < 0.5 ? "#fff" : look.block, 7, 0.1);
      }
      for (let i = 0; i < extras; i++) {
        const dab = letter.dabs[Math.floor(this.rand() * letter.dabs.length)];
        const dot = new Path2D();
        dot.arc(dab.x + this.around(radius * 1.4), dab.y + this.around(radius), 3 + this.rand() * 9, 0, Math.PI * 2);
        this.mist(layer, dot, look.fill[0], 1.6, 0.8);
      }

      const outline = sheet(this.scale);
      this.mist(outline, this.shape(letter, 10, chisel), look.line, 1.8);
      outline.globalCompositeOperation = "destination-out";
      // Not quite the same middle, so that the line swells and thins like a hand-held one.
      outline.translate(this.around(3), this.around(3));
      this.mist(outline, this.shape(letter, -1.5, chisel), "#000", 1.6);

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.drawImage(outline.canvas, 0, 0);
      ctx.restore();
      this.specks(ctx, letter.dabs.map((dab) => ({ ...dab, r: dab.r + 7 })), look.line, 170, 13);

      // Highlights along the upper left of the strokes.
      const shine = new Path2D();
      const from = Math.floor(letter.dabs.length * 0.04);
      const until = Math.floor(letter.dabs.length * (0.2 + this.rand() * 0.12));
      for (let i = from; i < until; i++) {
        const { x: dx, y: dy, r } = letter.dabs[i];
        const t = (i - from) / (until - from);
        const thick = 1.2 + 3.2 * Math.sin(Math.PI * t);
        shine.moveTo(dx, dy);
        shine.arc(dx - r * 0.42, dy - r * 0.4, thick, 0, Math.PI * 2);
      }
      if (!look.flat) this.mist(ctx, shine, "#fff", 1.4, 0.92);
      if (this.rand() < 0.8) this.dripFrom(letter, look.line, 120, 6);
      if (this.rand() < 0.5) this.dripFrom(letter, look.fill[2], 80, 5);
    }

    if (look.flat) return;
    // A star of light on one letter.
    const first = letters[Math.floor(this.rand() * letters.length)].dabs[0];
    const star = new Path2D();
    for (const [rx, ry] of [[30, 2], [2, 30]]) star.ellipse(first.x - radius * 0.5, first.y - radius * 0.6, rx, ry, 0, 0, Math.PI * 2);
    this.mist(ctx, star, "#fff", 1.5);
  }

  /** One colour, one go, no outline: a signature. */
  tag(text: string, x: number, y: number, size: number, width: number, color: string, turn = -0.07): void {
    const { ctx } = this;
    const symbol = text in LETTERS && text.length > 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    const letters = symbol ? [this.letter(text, 0, 0, size, width / 2, 0, 0)] : this.word(text, 0, 0, size, width / 2, size * 0.13, 0.26, 0.26);
    const dabs = letters.flatMap((letter) => letter.dabs);
    for (const letter of letters) {
      this.mist(ctx, this.shape(letter, width * 0.55, false), color, width * 0.6, 0.2);
      this.mist(ctx, this.shape(letter, -width * 0.1, false), color, width * 0.17, 0.96);
    }
    this.specks(ctx, dabs, color, dabs.length * 0.9, width * 1.5);
    for (const letter of letters) if (this.rand() < 0.45) this.dripFrom(letter, color, size * 0.75, width * 0.42);
    ctx.restore();
  }

  /** Where the owner has rolled grey paint over older tags. */
  cover(x: number, y: number, w: number, h: number): void {
    const patch = new Path2D();
    for (let i = 0; i * 34 < h; i++) patch.rect(x + this.around(26), y + i * 34, w + this.around(40), 37);
    this.mist(this.ctx, patch, "#8f8d86", 1.2, 0.84);
  }
}

const SHEETS: ((p: Painter) => void)[] = [
  (p) => {
    p.tag("STHLM '26", 1480, 235, 92, 12, "#14161a", -0.1);
    p.piece("NORD", 250, 335, {
      size: 330, radius: 52, advance: 62, chisel: false, lean: 0.08,
      cloud: "#39b9c9", glow: "#e9e4d2", block: "#1b1640", line: "#0d0c14", fill: ["#7be0ee", "#2f6fe0", "#b32bb0"],
    });
    p.tag("crown", 1560, 110, 74, 11, "#f2c21c", -0.12);
    p.tag("arrow", 1420, 480, 88, 12, "#d3283c", -0.05);
  },
  (p) => {
    p.tag("FLOW", 30, 150, 74, 10, "#2146a8", -0.14);
    // Chrome and black, the quickest to paint and the most common along any railway.
    p.piece("V8 KRAFT", 330, 330, {
      size: 250, radius: 33, advance: 38, chisel: true, lean: 0.14,
      cloud: "#8d1f1d", glow: "#d8362a", block: "#111114", line: "#0b0b0d", fill: ["#e9edf0", "#b4bcc4", "#727b86"],
    });
    p.tag("TRUCK", 1660, 600, 84, 9, "#14161a", -0.06);
  },
  (p) => {
    p.cover(240, 190, 560, 290);
    p.tag("TRUCK", 300, 330, 170, 17, "#15171b", -0.08);
    p.tag("line", 320, 480, 92, 13, "#15171b", -0.03);
    p.tag("V8", 1010, 260, 210, 24, "#b92331", 0.03);
    p.tag("FLOW", 1330, 430, 150, 14, "#e8e6dd", -0.12);
    p.tag("crown", 1420, 250, 62, 9, "#e8e6dd", -0.16);
    p.tag("K-26", 1790, 190, 84, 9, "#2a6b3c", -0.05);
    p.tag("NORD", 90, 590, 78, 9, "#2f55b8", 0.02);
  },
  (p) => {
    // What is left of an older piece shows above the new one.
    p.tag("WOLF", 200, 185, 250, 74, "#e08a2e", -0.02);
    p.tag("WOLF", 215, 170, 250, 20, "#e9a3ad", -0.02);
    const green = { chisel: true, flat: true, glow: "#15171a", block: "#0c0d0f", line: "#0b0c0e", fill: ["#45b04a", "#2f9e3c", "#258a35"] as [string, string, string] };
    p.piece("BAJEN", 98, 385, { ...green, cloud: "#d98a94", size: 312, radius: 52, advance: 58, lean: -0.03 });
    p.piece("ÄR", 1590, 225, { ...green, size: 150, radius: 22, advance: 36, lean: -0.03 });
    p.piece("BÄST", 1470, 510, { ...green, size: 158, radius: 23, advance: 32, lean: -0.03 });
    p.tag("HK", 560, 250, 62, 9, "#14161a", -0.06);
  },
];

/** One material per motif. `sharp`: full size, for anything but phones and headsets. */
export function graffitiMaterials(sharp: boolean): THREE.Material[] {
  const scale = sharp ? 1 : 0.5;
  surfaceUniforms.concrete.value = photo("concrete-color");
  return SHEETS.map((paint, i) => {
    const map = keep(`graffiti-${i}-${scale}`, () => {
      const painter = new Painter(scale, 809 + i * 110);
      paint(painter);
      const texture = new THREE.CanvasTexture(painter.ctx.canvas);
      // Undone in the shader. Without it the edges pick up black from the empty wall around them.
      texture.premultiplyAlpha = true;
      texture.anisotropy = 8;
      return texture;
    });
    return surface(
      new THREE.MeshStandardMaterial({
        map,
        normalMap: photo("concrete-normal"),
        transparent: true,
        depthWrite: false,
        roughness: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      { SPRAY: 1 / 3, WALL: "" },
    );
  });
}
