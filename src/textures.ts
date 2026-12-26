import * as THREE from "three";

function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function asphaltTexture(): THREE.CanvasTexture {
  return canvasTexture(
    512,
    (ctx, size) => {
      ctx.fillStyle = "#464c54";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 65; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = 18 + Math.random() * 44;
        const tint = Math.random() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(10,12,16,0.05)";
        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            const cx = x + ox;
            const cy = y + oy;
            if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
            const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
            g.addColorStop(0, tint);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
          }
        }
      }
      for (let i = 0; i < 12000; i++) {
        const n = 44 + Math.random() * 62;
        ctx.fillStyle = `rgba(${n},${n + 2},${n + 5},${0.16 + Math.random() * 0.22})`;
        ctx.fillRect(Math.random() * size, Math.random() * size, 1.4, 1.4);
      }
      ctx.strokeStyle = "rgba(18,20,24,0.22)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 16; i++) {
        ctx.beginPath();
        const sx = Math.random() * size;
        const sy = Math.random() * size;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (Math.random() - 0.5) * 90, sy + (Math.random() - 0.5) * 90);
        ctx.stroke();
      }
    },
    18,
  );
}

export function concreteTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = "#95999e";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 3200; i++) {
        const n = 126 + Math.random() * 42;
        ctx.fillStyle = `rgba(${n},${n},${n - 3},0.25)`;
        ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
      }
      ctx.strokeStyle = "rgba(50,54,60,0.22)";
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);
    },
    4,
  );
}

export function warehouseCladdingTexture(): THREE.CanvasTexture {
  return canvasTexture(
    512,
    (ctx, size) => {
      ctx.fillStyle = "#c4bfb6";
      ctx.fillRect(0, 0, size, size);
      for (let x = 0; x < size; x += 16) {
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fillRect(x, 0, 4, size);
        ctx.fillStyle = "rgba(35,40,48,0.14)";
        ctx.fillRect(x + 8, 0, 5, size);
      }
      ctx.fillStyle = "#2b4258";
      ctx.fillRect(0, 128, size, 34);
      ctx.fillStyle = "#d9a224";
      ctx.fillRect(0, 162, size, 8);
      const grime = ctx.createLinearGradient(0, size - 80, 0, size);
      grime.addColorStop(0, "rgba(30,32,36,0)");
      grime.addColorStop(1, "rgba(30,32,36,0.28)");
      ctx.fillStyle = grime;
      ctx.fillRect(0, size - 80, size, 80);
    },
    2,
  );
}

export function containerTexture(hexColor: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    ctx.fillRect(x, 0, 5, 256);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(x + 8, 0, 6, 256);
  }
  ctx.strokeStyle = "rgba(0,0,0,0.28)";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function stripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#e6b828" : "#181a1e";
    ctx.fillRect(i * 16, 0, 16, 32);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function baySignTexture(bay: number, active: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");
  ctx.fillStyle = active ? "#e0a81e" : "#28313b";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = active ? "#fff2c0" : "#5a6674";
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = active ? "#14181e" : "#dce3ea";
  ctx.font = "bold 78px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(bay), 128, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function trailerSideTexture(color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  for (let x = 16; x < 512; x += 28) {
    ctx.fillRect(x, 0, 2, 256);
  }
  ctx.fillStyle = "rgba(0,0,0,0.06)";
  for (let x = 18; x < 512; x += 28) {
    ctx.fillRect(x, 0, 1.5, 256);
  }
  ctx.fillStyle = "#1f4e78";
  ctx.fillRect(0, 168, 512, 24);
  ctx.fillStyle = "#e0b034";
  ctx.fillRect(0, 192, 512, 7);
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.fillRect(0, 218, 512, 38);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Sleek aerodynamic rounded truck mirror housing frame (transparent glass cutout)
 * for the live left/right rear-view mirror overlay.
 */
export function mirrorHousingTexture(): THREE.CanvasTexture {
  // Portrait truck mirror housing (taller than wide) matching overlay + RT aspect.
  const w = 360;
  const h = 580;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");

  ctx.clearRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#2f353e");
  grad.addColorStop(0.5, "#191d23");
  grad.addColorStop(1, "#0f1216");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 36);
  ctx.fill();

  ctx.strokeStyle = "rgba(208, 218, 230, 0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 34);
  ctx.stroke();

  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.roundRect(20, 20, w - 40, h - 40, 22);
  ctx.fill();

  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = "rgba(10, 12, 16, 0.9)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(20, 20, w - 40, h - 40, 22);
  ctx.stroke();

  const gleam = ctx.createLinearGradient(20, 20, 20, 90);
  gleam.addColorStop(0, "rgba(220,240,255,0.16)");
  gleam.addColorStop(1, "rgba(220,240,255,0)");
  ctx.fillStyle = gleam;
  ctx.beginPath();
  ctx.roundRect(22, 22, w - 44, 68, 16);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * High-resolution procedural Nordic sunlit sky dome texture with atmospheric
 * scattering, sun halo, wispy cirrus streaks, and layered sunlit cumulus clouds.
 */
export function realisticSkyTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");

  const rand = seededRandom(202604);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, "#123b74");
  skyGrad.addColorStop(0.24, "#245ea6");
  skyGrad.addColorStop(0.40, "#4686ce");
  skyGrad.addColorStop(0.465, "#74aee0");
  skyGrad.addColorStop(0.496, "#bedaf0");
  skyGrad.addColorStop(0.506, "#e6eef2");
  skyGrad.addColorStop(0.53, "#7f927f");
  skyGrad.addColorStop(0.60, "#4a5c46");
  skyGrad.addColorStop(1.0, "#242c26");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Warm sun disk & wide atmospheric scattering halo
  const sunX = w * 0.64;
  const sunY = h * 0.36;
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 310);
  sunHalo.addColorStop(0.0, "rgba(255, 254, 244, 1.0)");
  sunHalo.addColorStop(0.07, "rgba(255, 248, 224, 0.85)");
  sunHalo.addColorStop(0.24, "rgba(255, 236, 198, 0.32)");
  sunHalo.addColorStop(0.58, "rgba(255, 225, 185, 0.09)");
  sunHalo.addColorStop(1.0, "rgba(255, 225, 185, 0)");
  ctx.fillStyle = sunHalo;
  ctx.fillRect(sunX - 310, sunY - 310, 620, 620);

  // Delicate high-altitude wispy cirrus streaks
  for (let i = 0; i < 42; i++) {
    const cx = rand() * w;
    const cy = h * (0.09 + rand() * 0.22);
    const len = 140 + rand() * 340;
    const thick = 8 + rand() * 20;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, len * 0.5);
    g.addColorStop(0, "rgba(255, 255, 255, 0.18)");
    g.addColorStop(0.5, "rgba(240, 248, 255, 0.08)");
    g.addColorStop(1, "rgba(240, 248, 255, 0)");
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, thick / (len * 0.5));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, len * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const drawCloudBank = (cx: number, cy: number, span: number, height: number, alpha: number) => {
    const puffs = 16 + Math.floor(rand() * 14);
    const puffData: Array<{ dx: number; dy: number; r: number }> = [];
    for (let p = 0; p < puffs; p++) {
      const t = (p / (puffs - 1)) * 2 - 1;
      const arch = Math.max(0.15, 1 - t * t * 0.85);
      const dx = t * span * 0.5 + (rand() - 0.5) * span * 0.14;
      const dy = -arch * height * (0.35 + rand() * 0.65) + height * 0.28;
      const r = height * (0.36 + arch * 0.42 + rand() * 0.22);
      puffData.push({ dx, dy, r });
    }

    for (const wrap of [-w, 0, w]) {
      for (const p of puffData) {
        const px = cx + wrap + p.dx;
        const py = cy + p.dy + p.r * 0.22;
        if (px < -p.r || px > w + p.r) continue;
        const g = ctx.createRadialGradient(px, py, p.r * 0.08, px, py, p.r);
        g.addColorStop(0, `rgba(154, 176, 202, ${0.44 * alpha})`);
        g.addColorStop(0.65, `rgba(170, 190, 212, ${0.22 * alpha})`);
        g.addColorStop(1, "rgba(170, 190, 212, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const p of puffData) {
        const px = cx + wrap + p.dx;
        const py = cy + p.dy - p.r * 0.1;
        if (px < -p.r || px > w + p.r) continue;
        const g = ctx.createRadialGradient(px - p.r * 0.12, py - p.r * 0.18, p.r * 0.05, px, py, p.r * 0.94);
        g.addColorStop(0, `rgba(255, 254, 250, ${0.84 * alpha})`);
        g.addColorStop(0.55, `rgba(246, 250, 255, ${0.46 * alpha})`);
        g.addColorStop(1, "rgba(246, 250, 255, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, p.r * 0.94, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // Well-spaced, sunlit puffy cumulus clouds with crisp blue sky gleaming between them!
  for (let i = 0; i < 10; i++) {
    const cx = ((i + 0.35 + (rand() - 0.5) * 0.45) / 10) * w;
    drawCloudBank(cx, h * (0.432 + (i % 3) * 0.012), 110 + rand() * 75, 22 + rand() * 18, 0.92);
  }
  for (let i = 0; i < 8; i++) {
    const cx = ((i + 0.65 + (rand() - 0.5) * 0.4) / 8) * w;
    drawCloudBank(cx, h * (0.345 + (i % 2) * 0.045), 140 + rand() * 95, 34 + rand() * 28, 0.95);
  }

  const mist = ctx.createLinearGradient(0, h * 0.486, 0, h * 0.508);
  mist.addColorStop(0, "rgba(216, 234, 248, 0)");
  mist.addColorStop(0.8, "rgba(232, 240, 246, 0.32)");
  mist.addColorStop(1, "rgba(216, 226, 224, 0.16)");
  ctx.fillStyle = mist;
  ctx.fillRect(0, h * 0.486, w, h * 0.024);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Weathered precast concrete perimeter wall texture with expansion joints,
 * formwork tie-holes, rain streaks, damp base grime, and optional street-art graffiti.
 */
export function concreteWallTexture(variant: "plain" | "graffitiA" | "graffitiB"): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");

  const seed = variant === "plain" ? 701 : variant === "graffitiA" ? 809 : 919;
  const rand = seededRandom(seed);

  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, "#9ca1a6");
  baseGrad.addColorStop(0.74, "#888d91");
  baseGrad.addColorStop(1, "#6b6e70");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 85; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 30 + rand() * 110;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const dark = rand() > 0.45;
    g.addColorStop(0, dark ? "rgba(38,42,46,0.12)" : "rgba(235,236,232,0.09)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 14000; i++) {
    const n = 95 + Math.floor(rand() * 80);
    ctx.fillStyle = `rgba(${n},${n},${n - 3},${0.14 + rand() * 0.16})`;
    ctx.fillRect(rand() * w, rand() * h, 1.8, 1.8);
  }

  // Vertical precast slab seams & formwork tie-rod dimples
  for (let px = 0; px < w; px += 256) {
    ctx.fillStyle = "rgba(24, 28, 32, 0.56)";
    ctx.fillRect(px, 0, 4, h);
    ctx.fillStyle = "rgba(232, 234, 232, 0.28)";
    ctx.fillRect(px + 4, 0, 2, h);

    for (const ty of [130, 340]) {
      for (const tx of [px + 68, px + 188]) {
        ctx.fillStyle = "rgba(28, 32, 36, 0.54)";
        ctx.beginPath();
        ctx.arc(tx, ty, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(218, 220, 218, 0.35)";
        ctx.beginPath();
        ctx.arc(tx + 1.5, ty + 1.5, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Rainwater runoff streaks from top coping
  for (let i = 0; i < 65; i++) {
    const x = rand() * w;
    const len = 55 + rand() * 210;
    const g = ctx.createLinearGradient(x, 0, x, len);
    g.addColorStop(0, "rgba(26, 30, 32, 0.35)");
    g.addColorStop(1, "rgba(26, 30, 32, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 2 + rand() * 5, len);
  }

  // Damp base splash-stain & mossy weathering at wall base
  const bottomGrime = ctx.createLinearGradient(0, h - 108, 0, h);
  bottomGrime.addColorStop(0, "rgba(32, 36, 30, 0)");
  bottomGrime.addColorStop(0.55, "rgba(34, 38, 32, 0.32)");
  bottomGrime.addColorStop(1, "rgba(20, 24, 20, 0.64)");
  ctx.fillStyle = bottomGrime;
  ctx.fillRect(0, h - 108, w, 108);

  if (variant === "graffitiA") {
    paintWildstylePiece(ctx, 295, 290, "NORD", ["#22d3ee", "#2563eb", "#c026d3"], "#facc15", "#a3e635", rand);
    paintSprayCrown(ctx, 185, 190, "#facc15");
    paintSprayTag(ctx, 790, 265, "STHLM '26", "#f43f5e", rand);
    paintSprayArrow(ctx, 640, 355, "#38bdf8");
  } else if (variant === "graffitiB") {
    paintWildstylePiece(ctx, 512, 288, "V8 KRAFT", ["#fb923c", "#ef4444", "#eab308"], "#0f172a", "#2dd4bf", rand);
    paintSprayCrown(ctx, 320, 172, "#38bdf8");
    paintSprayTag(ctx, 145, 325, "FLOW", "#a3e635", rand);
    paintSprayTag(ctx, 880, 215, "TRUCK", "#f472b6", rand);
  }

  if (variant !== "plain") {
    ctx.fillStyle = "rgba(130, 134, 136, 0.08)";
    for (let i = 0; i < 3600; i++) {
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function paintWildstylePiece(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  word: string,
  fillStops: [string, string, string],
  shadowColor: string,
  accentColor: string,
  rand: () => number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.045);

  const cloud = ctx.createRadialGradient(0, 0, 25, 0, 0, 260);
  cloud.addColorStop(0, "rgba(15, 23, 42, 0.36)");
  cloud.addColorStop(0.65, "rgba(30, 41, 59, 0.14)");
  cloud.addColorStop(1, "rgba(15, 23, 42, 0)");
  ctx.fillStyle = cloud;
  ctx.beginPath();
  ctx.ellipse(0, 0, 275, 118, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.74;
  for (let i = 0; i < 18; i++) {
    const bx = (rand() - 0.5) * 440;
    const by = (rand() - 0.5) * 165;
    const br = 4 + rand() * 14;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.95;

  ctx.font = "italic 900 124px 'Barlow Condensed', Impact, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  for (let d = 14; d >= 2; d -= 2) {
    ctx.fillStyle = d > 10 ? "#090b10" : shadowColor;
    ctx.fillText(word, d * 0.9, d * 1.15);
  }

  ctx.strokeStyle = "#0b0e14";
  ctx.lineWidth = 22;
  ctx.strokeText(word, 0, 0);

  const fillGrad = ctx.createLinearGradient(0, -64, 0, 62);
  fillGrad.addColorStop(0, fillStops[0]);
  fillGrad.addColorStop(0.52, fillStops[1]);
  fillGrad.addColorStop(1, fillStops[2]);
  ctx.fillStyle = fillGrad;
  ctx.fillText(word, 0, 0);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
  ctx.lineWidth = 3.5;
  ctx.strokeText(word, -3, -4);

  ctx.fillStyle = fillStops[2];
  ctx.globalAlpha = 0.72;
  for (let i = 0; i < 11; i++) {
    const dx = (rand() - 0.5) * 340;
    const dLen = 18 + rand() * 58;
    ctx.fillRect(dx, 44, 3 + rand() * 2.5, dLen);
  }
  ctx.restore();
}

function paintSprayCrown(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.18);
  ctx.strokeStyle = "#0c0f14";
  ctx.lineWidth = 10;
  ctx.lineJoin = "round";
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-36, 20);
  ctx.lineTo(-42, -16);
  ctx.lineTo(-16, 4);
  ctx.lineTo(0, -28);
  ctx.lineTo(16, 4);
  ctx.lineTo(42, -16);
  ctx.lineTo(36, 20);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function paintSprayArrow(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.1);
  ctx.strokeStyle = "#0b0e14";
  ctx.lineWidth = 10;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-55, -8);
  ctx.lineTo(20, -8);
  ctx.lineTo(20, -22);
  ctx.lineTo(62, 0);
  ctx.lineTo(20, 22);
  ctx.lineTo(20, 8);
  ctx.lineTo(-55, 8);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function paintSprayTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
  rand: () => number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.08 + rand() * 0.14);
  ctx.font = "italic 700 48px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = "rgba(10, 12, 16, 0.85)";
  ctx.lineWidth = 9;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/**
 * Natural Nordic meadow / grass & pine-floor texture surrounding the industrial yard.
 */
export function grassTerrainTexture(): THREE.CanvasTexture {
  return canvasTexture(
    512,
    (ctx, size) => {
      const rand = seededRandom(4242);
      ctx.fillStyle = "#4d6442";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 90; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 22 + rand() * 68;
        const tint = rand() > 0.5 ? "rgba(106,132,74,0.22)" : "rgba(42,60,36,0.24)";
        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            const cx = x + ox;
            const cy = y + oy;
            if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
            const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
            g.addColorStop(0, tint);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
          }
        }
      }
      for (let i = 0; i < 6500; i++) {
        const gCol = 72 + Math.floor(rand() * 48);
        ctx.fillStyle = `rgba(${gCol - 18},${gCol + 14},${gCol - 28},0.22)`;
        ctx.fillRect(rand() * size, rand() * size, 2, 3);
      }
    },
    18,
  );
}
