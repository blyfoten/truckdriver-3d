import * as THREE from "three";
import { TRACTOR, TRAILER, DOLLY, tractorLength } from "./physics";
import type { RigConfig } from "./rigConfig";

export class EditorMarks {
  readonly group = new THREE.Group();

  rebuild(config: RigConfig): void {
    this.clear();
    const rearAxleZ = 0;
    const frontAxleZ = TRACTOR.wheelbase;
    const hitchZ = TRACTOR.hitchOffset;
    const noseZ = TRACTOR.wheelbase + TRACTOR.frontOverhang;
    const tailZ = -TRACTOR.rearOverhang;

    // Axle & coupling vertical ticks aligned pixel-perfectly to rig coordinates (rig.z = 0)
    this.tick(rearAxleZ, 0xf0c14a, "Bakaxel", 0.95);
    this.tick(frontAxleZ, 0xf0c14a, "Framaxel", 0.95);
    this.tick(hitchZ, 0xf06b5a, "Koppling", 1.72);

    // Lower dimension track (below tires, crystal clear)
    this.dimension(rearAxleZ, frontAxleZ, -0.55, `${config.wheelbase.toFixed(2)} m`, 0xf0c14a);
    this.dimension(
      Math.min(rearAxleZ, hitchZ),
      Math.max(rearAxleZ, hitchZ),
      4.55,
      `${config.hitchFromRearAxle.toFixed(2)} m`,
      0xf06b5a,
    );
    this.dimension(tailZ, noseZ, -1.35, `Lastbil ${tractorLength().toFixed(2)} m`, 0xb0becb);

    if (config.rigType === "dolly") {
      const dollyAxleZ = hitchZ - DOLLY.drawbarLength;
      const trailerAxleZ = dollyAxleZ - DOLLY.trailerLength;
      const trailerRearZ = dollyAxleZ - DOLLY.trailerLength - DOLLY.trailerRearOverhang;

      this.tick(dollyAxleZ, 0xc49bff, "Dolly", 1.05);
      this.tick(trailerAxleZ, 0x7cd4f0, "Släpaxel", 0.95);
      this.tick(trailerRearZ, 0xdce4ec, "Bak", 1.72);

      this.dimension(dollyAxleZ, hitchZ, -0.55, `${config.drawbarLength.toFixed(2)} m`, 0xc49bff);
      this.dimension(trailerAxleZ, dollyAxleZ, 4.55, `${config.dollyTrailerLength.toFixed(2)} m`, 0x7cd4f0);
      this.dimension(trailerRearZ, trailerAxleZ, 5.25, `${config.dollyTrailerOverhang.toFixed(2)} m`, 0xdce4ec);
    } else {
      const trailerAxleZ = hitchZ - TRAILER.kingpinToAxle;
      const trailerRearZ = hitchZ - TRAILER.kingpinToRear;

      this.tick(trailerAxleZ, 0x7cd4f0, "Släpaxel", 0.95);
      this.tick(trailerRearZ, 0xdce4ec, "Bak", 1.72);

      this.dimension(trailerAxleZ, hitchZ, 4.55, `${config.trailerAxleLength.toFixed(2)} m`, 0x7cd4f0);
      this.dimension(trailerRearZ, trailerAxleZ, 5.25, `${config.trailerRearOverhang.toFixed(2)} m`, 0xdce4ec);
    }
  }

  private tick(z: number, color: number, label: string, height: number): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, height, 0.035), mat);
    post.position.set(-1.52, height * 0.5, z);
    this.group.add(post);

    // Subtle ground indicator dot at exact Z
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat);
    dot.position.set(-1.52, 0.05, z);
    this.group.add(dot);

    this.group.add(this.labelSprite(label, -1.7, height + 0.28, z, color));
  }

  private dimension(z0: number, z1: number, y: number, text: string, color: number): void {
    const length = Math.abs(z1 - z0);
    if (length < 0.04) return;
    const mat = new THREE.MeshBasicMaterial({ color });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, length), mat);
    bar.position.set(-1.52, y, (z0 + z1) * 0.5);
    const capA = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.03), mat);
    const capB = capA.clone();
    capA.position.set(-1.52, y, z0);
    capB.position.set(-1.52, y, z1);
    this.group.add(bar, capA, capB);
    this.group.add(this.labelSprite(text, -1.7, y + (y < 0 ? -0.34 : 0.34), (z0 + z1) * 0.5, color));
  }

  private labelSprite(text: string, x: number, y: number, z: number, color: number): THREE.Sprite {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 76;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const hex = `#${color.toString(16).padStart(6, "0")}`;
      ctx.font = "700 30px 'Barlow Condensed', 'IBM Plex Sans', sans-serif";
      const metrics = ctx.measureText(text);
      const padX = 24;
      const pillW = Math.min(canvas.width - 12, Math.max(110, metrics.width + padX * 2));
      const pillH = 52;
      const px = (canvas.width - pillW) * 0.5;
      const py = (canvas.height - pillH) * 0.5;

      // Crisp dark pill backdrop for high readability over sky & asphalt
      ctx.fillStyle = "rgba(12, 18, 26, 0.88)";
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 12);
      ctx.fill();
      ctx.strokeStyle = hex;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = hex;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.5 + 1);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
    );
    sprite.position.set(x, y, z);
    sprite.scale.set(2.35, 0.56, 1);
    return sprite;
  }

  private clear(): void {
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const material = obj.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
        if (obj instanceof THREE.Sprite) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });
    }
  }
}
