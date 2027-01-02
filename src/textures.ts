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
  canvas.width = 2048;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");
  const rand = seededRandom(77);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 2048, 512);
  // Panels that bulge ever so slightly, with a joint and rivets between them.
  const panel = 128;
  for (let x = 0; x < 2048; x += panel) {
    const shade = ctx.createLinearGradient(x, 0, x + panel, 0);
    const v = 0.02 + rand() * 0.03;
    shade.addColorStop(0, `rgba(0,0,0,${v})`);
    shade.addColorStop(0.5, "rgba(255,255,255,0.05)");
    shade.addColorStop(1, `rgba(0,0,0,${v})`);
    ctx.fillStyle = shade;
    ctx.fillRect(x, 0, panel, 512);
  }
  // Livery
  ctx.fillStyle = "#1c4468";
  ctx.beginPath();
  ctx.moveTo(0, 318);
  ctx.lineTo(1180, 318);
  ctx.bezierCurveTo(1480, 318, 1600, 150, 2048, 96);
  ctx.lineTo(2048, 214);
  ctx.bezierCurveTo(1660, 250, 1500, 384, 1180, 384);
  ctx.lineTo(0, 384);
  ctx.fill();
  ctx.strokeStyle = "#d9a72c";
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(0, 400);
  ctx.lineTo(1190, 400);
  ctx.bezierCurveTo(1520, 400, 1690, 268, 2048, 234);
  ctx.stroke();
  for (let x = 0; x < 2048; x += panel) {
    ctx.fillStyle = "rgba(0,0,0,0.30)";
    ctx.fillRect(x, 0, 2, 512);
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.fillRect(x + 2, 0, 2, 512);
    for (let y = 10; y < 512; y += 22) {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(x + 7, y, 3, 3);
      ctx.fillRect(x - 8, y, 3, 3);
    }
  }
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(0, 486, 2048, 26);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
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
