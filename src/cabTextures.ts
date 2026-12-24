import * as THREE from "three";
import type { DockStatus, RigState } from "./types";
import { articulation, JACKKNIFE_LIMIT, JACKKNIFE_WARN, semiArticulationWarn } from "./physics";

export interface LiveCabDisplays {
  clusterTexture: THREE.CanvasTexture;
  navTexture: THREE.CanvasTexture;
  update(rig: RigState, dock: DockStatus | null, braking: boolean): void;
  dispose(): void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context missing");
  return [canvas, ctx];
}

/** Deterministic PRNG so procedural textures are fast and consistent. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Rich espresso/chocolate leather texture with subtle pebble grain
 * and optional cream saddle-stitching seam along the edge.
 */
export function createLeatherTextures(
  baseHex: string,
  stitched = false,
  repeatX = 2,
  repeatY = 2,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const [cMap, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(stitched ? 4011 : 1337);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);

  // Subtle tonal mottling (natural hide variation)
  for (let i = 0; i < 45; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 35 + rand() * 85;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const bright = rand() > 0.5;
    grad.addColorStop(0, bright ? "rgba(255,235,215,0.045)" : "rgba(18,8,4,0.055)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine organic leather pebble cells
  for (let i = 0; i < 5200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 1.6 + rand() * 2.8;
    const ry = 1.4 + rand() * 2.4;
    const rot = rand() * Math.PI;
    const shade = rand();
    ctx.fillStyle = shade > 0.5 ? "rgba(255,235,215,0.032)" : "rgba(12,6,3,0.045)";
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();

    const bVal = Math.floor(110 + shade * 42);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.beginPath();
    bCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine crease lines
  ctx.strokeStyle = "rgba(15,8,4,0.06)";
  bCtx.strokeStyle = "rgba(65,65,65,0.22)";
  ctx.lineWidth = 1;
  bCtx.lineWidth = 1.2;
  for (let i = 0; i < 60; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 18 + rand() * 55;
    const a = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    bCtx.stroke();
  }

  if (stitched) {
    // Subtle French seam groove + cream double stitching along near edge
    const seamY = size - 40;
    ctx.strokeStyle = "rgba(20,10,6,0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, seamY);
    ctx.lineTo(size, seamY);
    ctx.stroke();

    bCtx.strokeStyle = "#303030";
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.moveTo(0, seamY);
    bCtx.lineTo(size, seamY);
    bCtx.stroke();

    for (const sy of [seamY - 10, seamY + 10]) {
      ctx.strokeStyle = "#d9c8ac";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(size, sy);
      ctx.stroke();

      bCtx.strokeStyle = "#e8e8e8";
      bCtx.lineWidth = 2.8;
      bCtx.setLineDash([12, 8]);
      bCtx.beginPath();
      bCtx.moveTo(0, sy);
      bCtx.lineTo(size, sy);
      bCtx.stroke();
    }
    ctx.setLineDash([]);
    bCtx.setLineDash([]);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

/**
 * Soft-touch sand/cream automotive dashboard grain texture.
 */
export function createCreamTrimTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const [cMap, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(9001);

  ctx.fillStyle = "#dfd2bc";
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 1.4;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? "rgba(255,250,240,0.08)" : "rgba(110,92,70,0.06)";
    ctx.fillRect(x, y, r, r);
    const v = Math.floor(118 + rand() * 26);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, r, r);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  return { map, bumpMap };
}

/**
 * Honeycomb door speaker grille with recessed blue LED ambient glow.
 */
export function createSpeakerGrilleTexture(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 256;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cEm, eCtx] = makeCanvas(w, h);

  // Dark acoustic mesh backdrop with blue ambient glow peeking from upper-center
  const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.34, 8, w * 0.5, h * 0.48, w * 0.58);
  bgGrad.addColorStop(0, "#3b7eff");
  bgGrad.addColorStop(0.45, "#1b3a80");
  bgGrad.addColorStop(1, "#2a2723");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const emGrad = eCtx.createRadialGradient(w * 0.5, h * 0.32, 6, w * 0.5, h * 0.45, w * 0.52);
  emGrad.addColorStop(0, "#4d94ff");
  emGrad.addColorStop(0.55, "#153688");
  emGrad.addColorStop(1, "#000000");
  eCtx.fillStyle = emGrad;
  eCtx.fillRect(0, 0, w, h);

  // Draw crisp cream/metallic honeycomb lattice over the glow
  const r = 13;
  const dx = r * 1.732;
  const dy = r * 1.5;

  const drawHexLattice = (c: CanvasRenderingContext2D, stroke: string, lineWidth: number) => {
    c.strokeStyle = stroke;
    c.lineWidth = lineWidth;
    for (let row = -1; row < h / dy + 2; row++) {
      for (let col = -1; col < w / dx + 2; col++) {
        const cx = col * dx + (row % 2 === 0 ? 0 : dx * 0.5);
        const cy = row * dy;
        c.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k + Math.PI / 6;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (k === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.closePath();
        c.stroke();
      }
    }
  };

  drawHexLattice(ctx, "#cfc0a8", 3.2);
  drawHexLattice(eCtx, "#000000", 4.5);

  // Outer bezel frame
  ctx.strokeStyle = "#9c8d78";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  eCtx.strokeStyle = "#000000";
  eCtx.lineWidth = 16;
  eCtx.strokeRect(5, 5, w - 10, h - 10);

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

/**
 * Glowing smartphone display resting inside the lower console blue-lit cubby.
 */
export function createPhoneScreenTexture(): THREE.CanvasTexture {
  const w = 160;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, "#102860");
  grad.addColorStop(0.5, "#1e56c8");
  grad.addColorStop(1, "#0b1838");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Glossy glass sheen
  ctx.fillStyle = "rgba(180,220,255,0.14)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(0, h * 0.65);
  ctx.closePath();
  ctx.fill();

  // Subtle lock-screen clock
  ctx.fillStyle = "rgba(225,242,255,0.9)";
  ctx.font = "700 34px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("18:14", w / 2, 74);
  ctx.fillStyle = "rgba(150,205,255,0.75)";
  ctx.font = "600 13px sans-serif";
  ctx.fillText("SCANIA CONNECT", w / 2, 102);

  // Subtle glowing bottom indicator bar
  ctx.fillStyle = "rgba(200,230,255,0.55)";
  ctx.beginPath();
  ctx.roundRect(46, h - 18, w - 92, 5, 3);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial ambient blue LED floor/footwell glow decal (no hard edges).
 */
export function createBlueGlowDecalTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(70,145,255,0.75)");
  grad.addColorStop(0.42, "rgba(38,95,230,0.34)");
  grad.addColorStop(0.75, "rgba(20,50,150,0.08)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Steering wheel central Scania-inspired Griffin/Crown shield emblem.
 */
export function createSteeringEmblemTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Satin chrome shield outline
  const drawShield = (scale: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 108 * scale);
    ctx.bezierCurveTo(cx + 85 * scale, cy - 104 * scale, cx + 102 * scale, cy - 68 * scale, cx + 96 * scale, cy + 5 * scale);
    ctx.bezierCurveTo(cx + 88 * scale, cy + 68 * scale, cx + 40 * scale, cy + 102 * scale, cx, cy + 114 * scale);
    ctx.bezierCurveTo(cx - 40 * scale, cy + 102 * scale, cx - 88 * scale, cy + 68 * scale, cx - 96 * scale, cy + 5 * scale);
    ctx.bezierCurveTo(cx - 102 * scale, cy - 68 * scale, cx - 85 * scale, cy - 104 * scale, cx, cy - 108 * scale);
    ctx.closePath();
  };

  const chromeGrad = ctx.createLinearGradient(0, 16, size, size - 16);
  chromeGrad.addColorStop(0, "#f2f5f8");
  chromeGrad.addColorStop(0.5, "#a6b0ba");
  chromeGrad.addColorStop(1, "#e2e8ee");
  drawShield(1.0);
  ctx.fillStyle = chromeGrad;
  ctx.fill();

  drawShield(0.88);
  const innerGrad = ctx.createRadialGradient(cx, cy - 20, 10, cx, cy, 98);
  innerGrad.addColorStop(0, "#233c63");
  innerGrad.addColorStop(1, "#0c182c");
  ctx.fillStyle = innerGrad;
  ctx.fill();

  // Inner circle ring
  ctx.strokeStyle = "#d8e0e8";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy + 8, 56, 0, Math.PI * 2);
  ctx.stroke();

  // Stylized crowned griffin silhouette in chrome/gold
  ctx.fillStyle = "#e8edf2";
  ctx.beginPath();
  ctx.arc(cx - 4, cy + 10, 26, 0.2, Math.PI * 1.65);
  ctx.lineTo(cx + 28, cy - 12);
  ctx.lineTo(cx + 18, cy + 4);
  ctx.lineTo(cx + 34, cy + 10);
  ctx.lineTo(cx + 12, cy + 20);
  ctx.closePath();
  ctx.fill();

  // Golden crown above
  ctx.fillStyle = "#e2b84a";
  ctx.beginPath();
  ctx.moveTo(cx - 24, cy - 22);
  ctx.lineTo(cx - 28, cy - 42);
  ctx.lineTo(cx - 12, cy - 30);
  ctx.lineTo(cx, cy - 48);
  ctx.lineTo(cx + 12, cy - 30);
  ctx.lineTo(cx + 28, cy - 42);
  ctx.lineTo(cx + 24, cy - 22);
  ctx.closePath();
  ctx.fill();

  // Subtle top text arc
  ctx.fillStyle = "#dce4ec";
  ctx.font = "700 20px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("NORDIC V8", cx, cy - 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Steering wheel thumb-button cluster texture (left, right, or bottom pod).
 */
export function createThumbPodTexture(kind: "left" | "right" | "bottom"): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const [canvas, ctx] = makeCanvas(w, h);

  ctx.fillStyle = "#16191f";
  ctx.fillRect(0, 0, w, h);

  // Outer silver bezel inset
  ctx.strokeStyle = "#8a929c";
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  const drawBtn = (x: number, y: number, bw: number, bh: number, label: string, accent = "#e6eef8") => {
    ctx.fillStyle = "#222730";
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 8);
    ctx.fill();
    ctx.strokeStyle = "#3a424e";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = "600 22px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + bw / 2, y + bh / 2 + 1);
  };

  if (kind === "left") {
    drawBtn(16, 18, 66, 56, "VOL+", "#dce8f8");
    drawBtn(16, 86, 66, 56, "VOL-", "#dce8f8");
    drawBtn(94, 18, 68, 56, "◄", "#8fd3ff");
    drawBtn(172, 18, 68, 56, "►", "#8fd3ff");
    drawBtn(94, 86, 68, 56, "📞", "#6ce098");
    drawBtn(172, 86, 68, 56, "MIC", "#dce8f8");
  } else if (kind === "right") {
    drawBtn(16, 18, 68, 56, "▲", "#dce8f8");
    drawBtn(16, 86, 68, 56, "▼", "#dce8f8");
    drawBtn(94, 42, 68, 76, "OK", "#8fd3ff");
    drawBtn(172, 18, 68, 56, "MENU", "#dce8f8");
    drawBtn(172, 86, 68, 56, "BACK", "#f0b868");
  } else {
    drawBtn(16, 26, 50, 108, "CRZ", "#78d8ff");
    drawBtn(74, 26, 50, 108, "RES", "#dce8f8");
    drawBtn(132, 26, 50, 108, "SET", "#dce8f8");
    drawBtn(190, 26, 50, 108, "OFF", "#f09080");
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Center stack lower HVAC climate control + backlit Scania rocker switch bank texture.
 */
export function createCenterSwitchesTexture(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 320;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cEm, eCtx] = makeCanvas(w, h);

  ctx.fillStyle = "#14171c";
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, w, h);

  // Top half: Climate Control (HVAC) strip
  ctx.fillStyle = "#1d222a";
  ctx.beginPath();
  ctx.roundRect(12, 12, w - 24, 102, 10);
  ctx.fill();
  ctx.strokeStyle = "#48505c";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Three HVAC rotary dials
  for (const [dx, title] of [[78, "TEMP"], [256, "AUTO"], [434, "FAN"]] as const) {
    ctx.fillStyle = "#101318";
    ctx.beginPath();
    ctx.arc(dx, 64, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#b8c0c8";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#242a34";
    ctx.beginPath();
    ctx.arc(dx, 64, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e8eff8";
    ctx.font = "700 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, dx, 64);

    // Subtle red/blue temp arc on left dial
    if (title === "TEMP") {
      ctx.strokeStyle = "#4aa8ff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(dx, 64, 39, Math.PI * 0.78, Math.PI * 1.45);
      ctx.stroke();
      ctx.strokeStyle = "#ff5a42";
      ctx.beginPath();
      ctx.arc(dx, 64, 39, Math.PI * 1.55, Math.PI * 2.22);
      ctx.stroke();

      eCtx.strokeStyle = "#2b78cc";
      eCtx.lineWidth = 3;
      eCtx.beginPath();
      eCtx.arc(dx, 64, 39, Math.PI * 0.78, Math.PI * 1.45);
      eCtx.stroke();
      eCtx.strokeStyle = "#cc3824";
      eCtx.beginPath();
      eCtx.arc(dx, 64, 39, Math.PI * 1.55, Math.PI * 2.22);
      eCtx.stroke();
    }
  }

  // Digital climate LCD readout between dials
  ctx.fillStyle = "#08141e";
  ctx.fillRect(132, 34, 80, 60);
  ctx.fillStyle = "#76d8ff";
  ctx.font = "700 24px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("21.5°", 172, 60);
  ctx.font = "600 12px sans-serif";
  ctx.fillStyle = "#88c0d8";
  ctx.fillText("A/C ON", 172, 82);

  eCtx.fillStyle = "#4cb8e8";
  eCtx.font = "700 24px 'Barlow Condensed', sans-serif";
  eCtx.textAlign = "center";
  eCtx.fillText("21.5°", 172, 60);

  // Small HVAC status buttons right of AUTO
  ctx.fillStyle = "#0d141c";
  ctx.fillRect(302, 34, 82, 60);
  ctx.fillStyle = "#e0a838";
  ctx.font = "700 14px sans-serif";
  ctx.fillText("DEFROST", 343, 55);
  ctx.fillStyle = "#62d688";
  ctx.fillText("ECO", 343, 78);

  eCtx.fillStyle = "#c08820";
  eCtx.font = "700 14px sans-serif";
  eCtx.textAlign = "center";
  eCtx.fillText("DEFROST", 343, 55);
  eCtx.fillStyle = "#3aa860";
  eCtx.fillText("ECO", 343, 78);

  // Bottom half: Two neat rows of 8 Scania backlit rocker switches
  const row1: Array<[string, string, string]> = [
    ["⚠", "#ff4838", "#ff3020"],
    ["DIFF", "#f0b848", "#c88820"],
    ["AXLE", "#d8e6f4", "#7098c0"],
    ["WORK", "#78d8ff", "#4098cc"],
    ["BEAC", "#f8c040", "#c89020"],
    ["MIRR", "#d8e6f4", "#6890b8"],
    ["HILL", "#68e08c", "#38a85c"],
    ["TC", "#f0b848", "#b07818"],
  ];
  const row2: Array<[string, string, string]> = [
    ["FOG", "#d8e6f4", "#6890b8"],
    ["CAB", "#d8e6f4", "#6890b8"],
    ["TRL", "#78d8ff", "#3888b8"],
    ["PTO", "#d8e6f4", "#5a7c9c"],
    ["SUSP", "#f0b848", "#b07818"],
    ["LOCK", "#ff6858", "#c03020"],
    ["CAM", "#78d8ff", "#3890c8"],
    ["AUX", "#d8e6f4", "#5a7c9c"],
  ];

  const drawSwitchRow = (items: Array<[string, string, string]>, topY: number) => {
    const gap = 8;
    const sw = (w - 24 - gap * (items.length - 1)) / items.length;
    const sh = 82;
    items.forEach(([label, color, glow], i) => {
      const x = 12 + i * (sw + gap);
      ctx.fillStyle = "#20252d";
      ctx.beginPath();
      ctx.roundRect(x, topY, sw, sh, 6);
      ctx.fill();
      ctx.strokeStyle = "#39414d";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Top indicator bar
      ctx.fillStyle = color;
      ctx.fillRect(x + 12, topY + 10, sw - 24, 5);
      eCtx.fillStyle = glow;
      eCtx.fillRect(x + 12, topY + 10, sw - 24, 5);

      // Icon/text
      ctx.fillStyle = color;
      ctx.font = "700 15px 'Barlow Condensed', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, x + sw / 2, topY + sh * 0.56);

      eCtx.fillStyle = glow;
      eCtx.font = "700 15px 'Barlow Condensed', sans-serif";
      eCtx.textAlign = "center";
      eCtx.textBaseline = "middle";
      eCtx.fillText(label, x + sw / 2, topY + sh * 0.56);
    });
  };

  drawSwitchRow(row1, 130);
  drawSwitchRow(row2, 224);

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

/**
 * Infotainment left & right tactile button strips flanking the live navigation screen.
 */
export function createInfotainmentBezelTexture(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 128;
  const h = 320;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cEm, eCtx] = makeCanvas(w, h);

  ctx.fillStyle = "#171a20";
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, w, h);

  const labels = ["NAV", "MEDIA", "PHONE", "CAM", "TRUCK"];
  labels.forEach((lbl, idx) => {
    const y = 16 + idx * 44;
    ctx.fillStyle = "#262c35";
    ctx.beginPath();
    ctx.roundRect(14, y, w - 28, 34, 6);
    ctx.fill();
    ctx.strokeStyle = "#444c58";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#dce8f6";
    ctx.font = "600 16px 'Barlow Condensed', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(lbl, w / 2, y + 18);

    eCtx.fillStyle = "#5280a8";
    eCtx.font = "600 16px 'Barlow Condensed', sans-serif";
    eCtx.textAlign = "center";
    eCtx.textBaseline = "middle";
    eCtx.fillText(lbl, w / 2, y + 18);
  });

  // Bottom rotary volume/tune knob
  ctx.fillStyle = "#101318";
  ctx.beginPath();
  ctx.arc(w / 2, 276, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#bcc5cf";
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.fillStyle = "#282e38";
  ctx.beginPath();
  ctx.arc(w / 2, 276, 22, 0, Math.PI * 2);
  ctx.fill();

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

/**
 * Live dynamic CanvasTextures for:
 *  1) Scania dual-dial + central TFT digital instrument cluster
 *  2) Center-stack infotainment GPS / Dock-Alignment radar display
 */
export function createLiveCabDisplays(): LiveCabDisplays {
  const [cCluster, kCtx] = makeCanvas(1024, 440);
  const clusterTexture = new THREE.CanvasTexture(cCluster);
  clusterTexture.colorSpace = THREE.SRGBColorSpace;
  clusterTexture.anisotropy = 8;

  const [cNav, nCtx] = makeCanvas(512, 340);
  const navTexture = new THREE.CanvasTexture(cNav);
  navTexture.colorSpace = THREE.SRGBColorSpace;
  navTexture.anisotropy = 8;

  let lastDraw = -1;

  const drawCluster = (rig: RigState, dock: DockStatus | null, braking: boolean) => {
    const w = cCluster.width;
    const h = cCluster.height;
    kCtx.fillStyle = "#080c12";
    kCtx.fillRect(0, 0, w, h);

    // Subtle dark brushed metallic cluster backdrop
    const bg = kCtx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#121822");
    bg.addColorStop(0.5, "#0a0e14");
    bg.addColorStop(1, "#06080c");
    kCtx.fillStyle = bg;
    kCtx.fillRect(0, 0, w, h);

    const kmh = Math.abs(rig.speed) * 3.6;
    const rpmNorm = Math.min(1, 0.22 + (kmh / 32) * 0.55 + (rig.gear === "R" ? 0.08 : 0));

    // --- LEFT DIAL: SPEEDOMETER (0 - 120 km/h) ---
    drawAnalogDial(kCtx, 206, 228, 174, {
      minAngle: Math.PI * 0.78,
      maxAngle: Math.PI * 2.22,
      valueNorm: Math.min(1, kmh / 120),
      majorSteps: 6,
      maxLabel: 120,
      unit: "km/h",
      accentArc: null,
    });

    // --- RIGHT DIAL: TACHOMETER (0 - 30 x100 RPM) ---
    drawAnalogDial(kCtx, 818, 228, 174, {
      minAngle: Math.PI * 0.78,
      maxAngle: Math.PI * 2.22,
      valueNorm: rpmNorm,
      majorSteps: 6,
      maxLabel: 30,
      unit: "x100 rpm",
      accentArc: { greenStart: 0.3, greenEnd: 0.58, redStart: 0.78 },
    });

    // --- CENTRAL TFT DRIVER INFORMATION DISPLAY ---
    const tx = 398;
    const ty = 46;
    const tw = 228;
    const th = 348;
    const tftGrad = kCtx.createLinearGradient(tx, ty, tx, ty + th);
    tftGrad.addColorStop(0, "#18334e");
    tftGrad.addColorStop(0.45, "#0d1f33");
    tftGrad.addColorStop(1, "#081422");
    kCtx.fillStyle = tftGrad;
    kCtx.beginPath();
    kCtx.roundRect(tx, ty, tw, th, 14);
    kCtx.fill();
    kCtx.strokeStyle = "#4d78a0";
    kCtx.lineWidth = 3;
    kCtx.stroke();

    // Top status bar on TFT
    kCtx.fillStyle = "rgba(130,200,255,0.16)";
    kCtx.fillRect(tx + 6, ty + 6, tw - 12, 34);
    kCtx.fillStyle = "#b8dcf8";
    kCtx.font = "600 18px 'Barlow Condensed', sans-serif";
    kCtx.textAlign = "left";
    kCtx.fillText("SCANIA OPTICRUISE", tx + 16, ty + 29);
    kCtx.textAlign = "right";
    kCtx.fillText("8.4 bar", tx + tw - 16, ty + 29);

    // Big Gear Badge + Digital Speed
    const isRev = rig.gear === "R";
    kCtx.fillStyle = isRev ? "#e88828" : "#3cc878";
    kCtx.beginPath();
    kCtx.roundRect(tx + 18, ty + 54, 72, 78, 10);
    kCtx.fill();
    kCtx.fillStyle = "#081018";
    kCtx.font = "700 56px 'Barlow Condensed', sans-serif";
    kCtx.textAlign = "center";
    kCtx.textBaseline = "middle";
    kCtx.fillText(rig.gear, tx + 54, ty + 96);

    kCtx.fillStyle = "#f2f8ff";
    kCtx.font = "700 62px 'Barlow Condensed', sans-serif";
    kCtx.textAlign = "right";
    kCtx.fillText(kmh.toFixed(0), tx + tw - 22, ty + 88);
    kCtx.fillStyle = "#88b4d8";
    kCtx.font = "600 18px sans-serif";
    kCtx.fillText("km/h", tx + tw - 22, ty + 124);

    // Articulation Angle Bar
    const art = articulation(rig);
    const artDeg = (art * 180) / Math.PI;
    const warnLimit = rig.rigType === "dolly" ? JACKKNIFE_WARN : semiArticulationWarn();
    const warn = Math.abs(art) > warnLimit;
    const gaugeMaxDeg = (JACKKNIFE_LIMIT * 180) / Math.PI;
    kCtx.fillStyle = "#98bdd8";
    kCtx.font = "600 17px 'Barlow Condensed', sans-serif";
    kCtx.textAlign = "left";
    kCtx.fillText("LEDVINKEL", tx + 18, ty + 160);
    kCtx.textAlign = "right";
    kCtx.fillStyle = warn ? "#ff8844" : "#eef6ff";
    kCtx.fillText(`${artDeg.toFixed(0)}°`, tx + tw - 18, ty + 160);

    // Bar background — full scale matches fifth-wheel hard stop (±120°).
    const bx = tx + 18;
    const by = ty + 174;
    const bw = tw - 36;
    kCtx.fillStyle = "#09121c";
    kCtx.fillRect(bx, by, bw, 16);
    kCtx.fillStyle = "#2b4258";
    kCtx.fillRect(bx + bw / 2 - 1, by - 3, 2, 22);
    const ratio = Math.max(-1, Math.min(1, artDeg / gaugeMaxDeg));
    kCtx.fillStyle = warn ? "#ff6b35" : "#4ec2ff";
    if (ratio >= 0) kCtx.fillRect(bx + bw / 2, by + 2, (bw / 2) * ratio, 12);
    else kCtx.fillRect(bx + bw / 2 + (bw / 2) * ratio, by + 2, -(bw / 2) * ratio, 12);

    // Dock distance readout
    kCtx.fillStyle = "rgba(10,20,34,0.75)";
    kCtx.beginPath();
    kCtx.roundRect(tx + 14, ty + 206, tw - 28, 66, 8);
    kCtx.fill();
    kCtx.fillStyle = "#8ab0cc";
    kCtx.font = "600 16px 'Barlow Condensed', sans-serif";
    kCtx.textAlign = "left";
    kCtx.fillText("LASTKAJ", tx + 26, ty + 228);
    kCtx.fillStyle = dock?.inside ? "#5ce68a" : "#f2c652";
    kCtx.font = "700 28px 'Barlow Condensed', sans-serif";
    kCtx.textAlign = "left";
    const dockTxt = dock
      ? dock.inside
        ? "I LÄGE – OK"
        : `${dock.distance.toFixed(1)} m`
      : "REDO";
    kCtx.fillText(dockTxt, tx + 26, ty + 256);

    // Bottom telltale icons (brakes, lights, fuel)
    const icons: Array<[string, string]> = [
      [braking ? "((P))" : "●", braking ? "#ff4a3a" : "#3a5670"],
      ["≡D", "#54e08a"],
      ["AIR OK", "#78c8f8"],
      ["⛽ 78%", "#d8e6f4"],
    ];
    icons.forEach(([txt, col], idx) => {
      kCtx.fillStyle = col;
      kCtx.font = "700 17px 'Barlow Condensed', sans-serif";
      kCtx.textAlign = "center";
      kCtx.fillText(txt, tx + 32 + idx * 54, ty + th - 26);
    });

    clusterTexture.needsUpdate = true;
  };

  const drawNav = (rig: RigState, dock: DockStatus | null) => {
    const w = cNav.width;
    const h = cNav.height;

    // Dark map background (inspired by the green/dark Scania GPS screen in the photo)
    const grad = nCtx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#102820");
    grad.addColorStop(0.55, "#143028");
    grad.addColorStop(1, "#0c1d24");
    nCtx.fillStyle = grad;
    nCtx.fillRect(0, 0, w, h);

    // Subtle map grid & yard roads
    nCtx.strokeStyle = "rgba(120,210,165,0.14)";
    nCtx.lineWidth = 1.5;
    for (let x = 24; x < w; x += 48) {
      nCtx.beginPath();
      nCtx.moveTo(x, 42);
      nCtx.lineTo(x, h - 42);
      nCtx.stroke();
    }
    for (let y = 52; y < h - 42; y += 44) {
      nCtx.beginPath();
      nCtx.moveTo(0, y);
      nCtx.lineTo(w, y);
      nCtx.stroke();
    }

    // Stylized yard lanes
    nCtx.strokeStyle = "rgba(180,220,200,0.22)";
    nCtx.lineWidth = 18;
    nCtx.beginPath();
    nCtx.moveTo(70, h - 44);
    nCtx.lineTo(256, 170);
    nCtx.lineTo(430, 74);
    nCtx.stroke();

    // Top bar
    nCtx.fillStyle = "rgba(8,14,20,0.88)";
    nCtx.fillRect(0, 0, w, 40);
    nCtx.fillStyle = "#d8f0e4";
    nCtx.font = "700 20px 'Barlow Condensed', sans-serif";
    nCtx.textAlign = "left";
    nCtx.textBaseline = "middle";
    nCtx.fillText("LASTKAJ ASSIST · 360°", 16, 21);
    nCtx.textAlign = "right";
    nCtx.fillStyle = "#78e0a8";
    nCtx.fillText(rig.gear === "R" ? "BACKKAMERA" : "NAVIGERING", w - 16, 21);

    // Top-down live articulated truck + trailer schematic in center of nav screen!
    const cx = w * 0.5;
    const cy = h * 0.54;
    const art = articulation(rig);

    nCtx.save();
    nCtx.translate(cx, cy);

    // Backing guide cone
    const guideColor = dock?.inside ? "rgba(80,240,140,0.35)" : "rgba(240,190,60,0.28)";
    nCtx.fillStyle = guideColor;
    nCtx.beginPath();
    nCtx.moveTo(-26, 28);
    nCtx.lineTo(26, 28);
    nCtx.lineTo(44, 108);
    nCtx.lineTo(-44, 108);
    nCtx.closePath();
    nCtx.fill();

    // Trailer (rotated by articulation relative to tractor!)
    nCtx.save();
    nCtx.translate(0, 12);
    nCtx.rotate(art);
    nCtx.fillStyle = "#cfe4f2";
    nCtx.strokeStyle = "#4fa8d8";
    nCtx.lineWidth = 3;
    nCtx.beginPath();
    nCtx.roundRect(-18, -4, 36, 94, 5);
    nCtx.fill();
    nCtx.stroke();
    // Rear dock-marker red lights
    nCtx.fillStyle = rig.gear === "R" ? "#fff2a8" : "#ff4438";
    nCtx.fillRect(-15, 86, 10, 5);
    nCtx.fillRect(5, 86, 10, 5);
    nCtx.restore();

    // Tractor cab pointing UP
    nCtx.fillStyle = "#2b74b0";
    nCtx.strokeStyle = "#98dcff";
    nCtx.lineWidth = 3;
    nCtx.beginPath();
    nCtx.roundRect(-19, -46, 38, 52, 7);
    nCtx.fill();
    nCtx.stroke();

    // Steered front wheels indicator
    for (const wx of [-22, 22]) {
      nCtx.save();
      nCtx.translate(wx, -32);
      nCtx.rotate(rig.steer);
      nCtx.fillStyle = "#f2c650";
      nCtx.fillRect(-3.5, -9, 7, 18);
      nCtx.restore();
    }
    nCtx.restore();

    // Dock alignment gauge on left & right HUD strips
    const alignedPct = Math.round((dock?.aligned ?? 0) * 100);
    nCtx.fillStyle = "rgba(8,14,20,0.88)";
    nCtx.fillRect(0, h - 42, w, 42);
    nCtx.fillStyle = "#a8c4d8";
    nCtx.font = "600 18px 'Barlow Condensed', sans-serif";
    nCtx.textAlign = "left";
    nCtx.fillText(`INRIKTNING: ${alignedPct}%`, 16, h - 20);
    nCtx.textAlign = "right";
    nCtx.fillStyle = dock?.inside ? "#5ee88c" : "#f2c450";
    nCtx.fillText(
      dock ? `AVSTÅND ${dock.distance.toFixed(1)} m` : "VÄLJ BANA",
      w - 16,
      h - 20,
    );

    navTexture.needsUpdate = true;
  };

  return {
    clusterTexture,
    navTexture,
    update(rig, dock, braking) {
      const now = performance.now();
      // Update displays smoothly at ~20 Hz (zero impact on FPS!)
      if (now - lastDraw < 48) return;
      lastDraw = now;
      drawCluster(rig, dock, braking);
      drawNav(rig, dock);
    },
    dispose() {
      clusterTexture.dispose();
      navTexture.dispose();
    },
  };
}

function drawAnalogDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  opts: {
    minAngle: number;
    maxAngle: number;
    valueNorm: number;
    majorSteps: number;
    maxLabel: number;
    unit: string;
    accentArc: { greenStart: number; greenEnd: number; redStart: number } | null;
  },
): void {
  // Dial face radial gradient
  const grad = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
  grad.addColorStop(0, "#152232");
  grad.addColorStop(0.75, "#0a1018");
  grad.addColorStop(1, "#05070b");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Outer satin chrome bezel ring
  const ringGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  ringGrad.addColorStop(0, "#dce4ec");
  ringGrad.addColorStop(0.5, "#5c6874");
  ringGrad.addColorStop(1, "#b8c4d0");
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle glowing inner cyan ring
  ctx.strokeStyle = "rgba(90,185,245,0.45)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 16, opts.minAngle, opts.maxAngle);
  ctx.stroke();

  const span = opts.maxAngle - opts.minAngle;

  // Optional eco-green & redline arcs on tachometer
  if (opts.accentArc) {
    ctx.strokeStyle = "#34c86c";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      r - 24,
      opts.minAngle + span * opts.accentArc.greenStart,
      opts.minAngle + span * opts.accentArc.greenEnd,
    );
    ctx.stroke();

    ctx.strokeStyle = "#e83828";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 24, opts.minAngle + span * opts.accentArc.redStart, opts.maxAngle);
    ctx.stroke();
  }

  // Minor & major ticks + numerals
  const totalTicks = opts.majorSteps * 4;
  for (let i = 0; i <= totalTicks; i++) {
    const t = i / totalTicks;
    const a = opts.minAngle + t * span;
    const isMajor = i % 4 === 0;
    const rOut = r - 18;
    const rIn = isMajor ? r - 38 : r - 28;
    ctx.strokeStyle = isMajor ? "#eef6ff" : "rgba(180,210,235,0.55)";
    ctx.lineWidth = isMajor ? 3.5 : 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
    ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
    ctx.stroke();

    if (isMajor) {
      const val = Math.round(t * opts.maxLabel);
      const rTxt = r - 60;
      ctx.fillStyle = "#e8f2fc";
      ctx.font = "700 24px 'Barlow Condensed', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(val), cx + Math.cos(a) * rTxt, cy + Math.sin(a) * rTxt);
    }
  }

  // Unit text
  ctx.fillStyle = "#88b2d4";
  ctx.font = "600 18px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(opts.unit, cx, cy + r * 0.52);

  // Illuminated orange-red needle
  const na = opts.minAngle + Math.max(0, Math.min(1, opts.valueNorm)) * span;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(na);
  ctx.shadowColor = "#ff4420";
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#ff4c2a";
  ctx.beginPath();
  ctx.moveTo(-18, -5);
  ctx.lineTo(r - 24, -1.6);
  ctx.lineTo(r - 24, 1.6);
  ctx.lineTo(-18, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Metallic center needle cap
  const capGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 20);
  capGrad.addColorStop(0, "#d4dce4");
  capGrad.addColorStop(0.5, "#3a424c");
  capGrad.addColorStop(1, "#12161c");
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 20, 0, Math.PI * 2);
  ctx.fill();
}
