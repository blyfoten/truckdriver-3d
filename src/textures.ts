import * as THREE from "three";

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
      // Subtle aggregate blotches
      for (let i = 0; i < 65; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = 18 + Math.random() * 44;
        const g = ctx.createRadialGradient(x, y, 2, x, y, r);
        g.addColorStop(0, Math.random() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(10,12,16,0.05)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // Fine mineral speckle
      for (let i = 0; i < 12000; i++) {
        const n = 44 + Math.random() * 62;
        ctx.fillStyle = `rgba(${n},${n + 2},${n + 5},${0.16 + Math.random() * 0.22})`;
        ctx.fillRect(Math.random() * size, Math.random() * size, 1.4, 1.4);
      }
      // Subtle hairline cracks & expansion seams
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
      // Corrugated vertical steel ribs
      for (let x = 0; x < size; x += 16) {
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fillRect(x, 0, 4, size);
        ctx.fillStyle = "rgba(35,40,48,0.14)";
        ctx.fillRect(x + 8, 0, 5, size);
      }
      // Horizontal architectural accent band & lower plinth grime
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
  // Subtle panel seams
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  for (let x = 16; x < 512; x += 28) {
    ctx.fillRect(x, 0, 2, 256);
  }
  ctx.fillStyle = "rgba(0,0,0,0.06)";
  for (let x = 18; x < 512; x += 28) {
    ctx.fillRect(x, 0, 1.5, 256);
  }
  // Nordic logistics stripe
  ctx.fillStyle = "#1f4e78";
  ctx.fillRect(0, 168, 512, 24);
  ctx.fillStyle = "#e0b034";
  ctx.fillRect(0, 192, 512, 7);
  // Lower rub rail shadow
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
  const w = 512;
  const h = 340;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas saknas");

  ctx.clearRect(0, 0, w, h);

  // Outer sculpted matte-charcoal mirror shell
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#2f353e");
  grad.addColorStop(0.5, "#191d23");
  grad.addColorStop(1, "#0f1216");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 28);
  ctx.fill();

  // Subtle satin-silver outer highlight rim
  ctx.strokeStyle = "rgba(208, 218, 230, 0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 26);
  ctx.stroke();

  // Cut out inner mirror glass window
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.roundRect(22, 22, w - 44, h - 44, 16);
  ctx.fill();

  // Restore composite to draw crisp inner bezel & subtle wide-angle divider line
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = "rgba(10, 12, 16, 0.9)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(22, 22, w - 44, h - 44, 16);
  ctx.stroke();

  // Subtle glass reflection gleam at top edge
  const gleam = ctx.createLinearGradient(22, 22, 22, 76);
  gleam.addColorStop(0, "rgba(220,240,255,0.16)");
  gleam.addColorStop(1, "rgba(220,240,255,0)");
  ctx.fillStyle = gleam;
  ctx.beginPath();
  ctx.roundRect(24, 24, w - 48, 52, 12);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
