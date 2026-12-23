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

    this.tick(rearAxleZ, 0xf0c14a, "Bakaxel");
    this.tick(frontAxleZ, 0xf0c14a, "Framaxel");
    this.tick(hitchZ, 0xe25b4a, "Koppling");

    this.dimension(rearAxleZ, frontAxleZ, 0.18, `${config.wheelbase.toFixed(2)} m`, 0xf0c14a);
    this.dimension(
      Math.min(rearAxleZ, hitchZ),
      Math.max(rearAxleZ, hitchZ),
      5.15,
      `${config.hitchFromRearAxle.toFixed(2)} m`,
      0xe25b4a,
    );
    this.dimension(tailZ, noseZ, -1.15, `${tractorLength().toFixed(2)} m`, 0x9aa7b2);

    if (config.rigType === "dolly") {
      const dollyAxleZ = hitchZ - DOLLY.drawbarLength;
      const trailerAxleZ = dollyAxleZ - DOLLY.trailerLength;
      const trailerRearZ = dollyAxleZ - DOLLY.trailerLength - DOLLY.trailerRearOverhang;

      this.tick(dollyAxleZ, 0xb088e0, "Dolly");
      this.tick(trailerAxleZ, 0x7ec8e3, "Släpaxel");
      this.tick(trailerRearZ, 0xd5dbe1, "Bak");

      this.dimension(dollyAxleZ, hitchZ, 0.18, `${config.drawbarLength.toFixed(2)} m`, 0xb088e0);
      this.dimension(trailerAxleZ, dollyAxleZ, 3.8, `${config.dollyTrailerLength.toFixed(2)} m`, 0x7ec8e3);
      this.dimension(trailerRearZ, trailerAxleZ, 5.15, `${config.dollyTrailerOverhang.toFixed(2)} m`, 0xd5dbe1);
    } else {
      const trailerAxleZ = hitchZ - TRAILER.kingpinToAxle;
      const trailerRearZ = hitchZ - TRAILER.kingpinToRear;

      this.tick(trailerAxleZ, 0x7ec8e3, "Släpaxel");
      this.tick(trailerRearZ, 0xd5dbe1, "Bak");

      this.dimension(trailerAxleZ, hitchZ, 0.18, `${config.trailerAxleLength.toFixed(2)} m`, 0x7ec8e3);
      this.dimension(trailerRearZ, trailerAxleZ, 5.15, `${config.trailerRearOverhang.toFixed(2)} m`, 0xd5dbe1);
    }
  }

  private tick(z: number, color: number, label: string): void {
    const mat = new THREE.MeshBasicMaterial({ color });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 0.04), mat);
    post.position.set(-1.7, 0.7, z);
    this.group.add(post);
    this.group.add(this.labelSprite(label, -2.35, 1.55, z, color));
  }

  private dimension(z0: number, z1: number, y: number, text: string, color: number): void {
    const length = Math.abs(z1 - z0);
    if (length < 0.04) return;
    const mat = new THREE.MeshBasicMaterial({ color });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, length), mat);
    bar.position.set(-1.55, y, (z0 + z1) * 0.5);
    const capA = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.03), mat);
    const capB = capA.clone();
    capA.position.set(-1.55, y, z0);
    capB.position.set(-1.55, y, z1);
    this.group.add(bar, capA, capB);
    this.group.add(this.labelSprite(text, -2.55, y + 0.28, (z0 + z1) * 0.5, color));
  }

  private labelSprite(text: string, x: number, y: number, z: number, color: number): THREE.Sprite {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 256, 64);
      ctx.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
      ctx.font = "bold 28px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 128, 32);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.position.set(x, y, z);
    sprite.scale.set(1.8, 0.45, 1);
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
