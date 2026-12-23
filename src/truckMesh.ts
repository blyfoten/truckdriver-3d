import * as THREE from "three";
import { TRACTOR, TRAILER, DOLLY, dollyKingpinPosition, hitchPosition } from "./physics";
import { trailerSideTexture } from "./textures";
import type { RigState, RigType } from "./types";
import { loadRigConfig } from "./rigConfig";

export interface TruckVisual {
  root: THREE.Group;
  tractor: THREE.Group;
  trailer: THREE.Group;
  dolly: THREE.Group;
  steerWheel: THREE.Object3D;
  frontWheels: THREE.Object3D[];
  rollingWheels: THREE.Object3D[];
  dollyWheels: THREE.Object3D[];
  leftMirrorAnchor: THREE.Object3D;
  rightMirrorAnchor: THREE.Object3D;
  cabInterior: THREE.Group;
  /** Exterior cab panels that occlude the interior; hide while rendering cab camera. */
  cabShell: THREE.Group;
  reverseLights: THREE.Mesh[];
  brakeLights: THREE.Mesh[];
  rigType: RigType;
}

function mat(color: number, extras: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.62,
    metalness: 0.18,
    ...extras,
  });
}

function box(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

function wheel(radius: number, width: number): THREE.Group {
  const group = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16),
    mat(0x1a1c1e, { roughness: 0.9, metalness: 0.05 }),
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 12),
    mat(0xb8bec6, { metalness: 0.7, roughness: 0.35 }),
  );
  rim.rotation.z = Math.PI / 2;
  group.add(tire, rim);
  return group;
}

export function createTruckVisual(): TruckVisual {
  const rigConfig = loadRigConfig();
  const rigType = rigConfig.rigType;

  const root = new THREE.Group();
  const tractor = new THREE.Group();
  const trailer = new THREE.Group();
  const dolly = new THREE.Group();
  const cabInterior = new THREE.Group();
  root.add(tractor, trailer, dolly);

  const cabPaint = mat(0x1b4f7a, { metalness: 0.35, roughness: 0.42 });
  const dark = mat(0x1c2128, { roughness: 0.7 });
  const chassis = mat(0x2a2e33, { metalness: 0.4, roughness: 0.55 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x9ec4dc,
    transparent: true,
    opacity: 0.12,
    roughness: 0.08,
    metalness: 0.2,
  });
  const chrome = mat(0xc5ccd3, { metalness: 0.85, roughness: 0.25 });
  const rubber = mat(0x222426, { roughness: 0.95 });

  const bodyLen = TRACTOR.rearOverhang + TRACTOR.wheelbase + TRACTOR.frontOverhang;
  const bodyCenterZ = bodyLen * 0.5 - TRACTOR.rearOverhang;

  tractor.add(box(2.35, 0.28, bodyLen - 0.2, chassis, 0, 0.62, bodyCenterZ));
  tractor.add(box(2.48, 0.55, 1.7, dark, 0, 0.95, -0.15));

  const cabZ = TRACTOR.wheelbase - 0.15;
  const cabShell = new THREE.Group();
  cabShell.add(box(2.46, 0.72, 2.2, cabPaint, 0, 1.42, cabZ));
  cabShell.add(box(2.5, 0.16, 2.24, cabPaint, 0, 2.96, cabZ));
  cabShell.add(box(0.1, 1.5, 2.15, cabPaint, -1.2, 2.2, cabZ));
  cabShell.add(box(0.1, 1.5, 2.15, cabPaint, 1.2, 2.2, cabZ));
  cabShell.add(box(2.42, 1.5, 0.1, cabPaint, 0, 2.2, cabZ - 1.08));
  cabShell.add(box(2.42, 0.42, 0.1, cabPaint, 0, 1.55, cabZ + 1.08));
  cabShell.add(box(2.28, 1.15, 0.05, glass, 0, 2.28, cabZ + 1.12, false));
  cabShell.add(box(0.05, 0.95, 1.35, glass, -1.26, 2.25, cabZ + 0.05, false));
  cabShell.add(box(0.05, 0.95, 1.35, glass, 1.26, 2.25, cabZ + 0.05, false));
  tractor.add(cabShell);

  tractor.add(box(0.55, 0.22, 0.08, chrome, -0.72, 1.18, cabZ + 1.16, false));
  tractor.add(box(0.55, 0.22, 0.08, chrome, 0.72, 1.18, cabZ + 1.16, false));
  tractor.add(box(0.38, 0.16, 0.1, mat(0xf2e6b0, { emissive: 0x665522, emissiveIntensity: 0.4 }), -0.85, 1.42, cabZ + 1.16, false));
  tractor.add(box(0.38, 0.16, 0.1, mat(0xf2e6b0, { emissive: 0x665522, emissiveIntensity: 0.4 }), 0.85, 1.42, cabZ + 1.16, false));
  tractor.add(box(0.18, 1.4, 0.18, dark, -1.05, 2.0, cabZ - 1.05));
  tractor.add(box(0.55, 0.18, 0.7, dark, 0, 1.15, TRACTOR.hitchOffset));
  tractor.add(box(0.12, 1.6, 0.12, chrome, 1.05, 2.15, cabZ - 0.95));

  const leftArm = box(0.7, 0.06, 0.06, dark, -1.58, 2.38, cabZ + 0.92);
  const rightArm = box(0.7, 0.06, 0.06, dark, 1.58, 2.38, cabZ + 0.92);
  tractor.add(leftArm, rightArm);
  tractor.add(box(0.08, 0.48, 0.32, dark, -1.95, 2.28, cabZ + 0.92));
  tractor.add(box(0.08, 0.48, 0.32, dark, 1.95, 2.28, cabZ + 0.92));

  const leftMirrorAnchor = new THREE.Object3D();
  leftMirrorAnchor.position.set(-2.02, 2.28, cabZ + 0.92);
  const rightMirrorAnchor = new THREE.Object3D();
  rightMirrorAnchor.position.set(2.02, 2.28, cabZ + 0.92);
  tractor.add(leftMirrorAnchor, rightMirrorAnchor);

  buildScaniaCabInterior(cabInterior, cabZ, chrome, dark);
  tractor.add(cabInterior);
  const steerWheel = cabInterior.userData.steerWheel as THREE.Object3D;

  const frontWheels: THREE.Object3D[] = [];
  const rollingWheels: THREE.Object3D[] = [];
  const fl = wheel(0.52, 0.32);
  const fr = wheel(0.52, 0.32);
  fl.position.set(-1.12, 0.52, TRACTOR.wheelbase);
  fr.position.set(1.12, 0.52, TRACTOR.wheelbase);
  tractor.add(fl, fr);
  frontWheels.push(fl, fr);
  rollingWheels.push(fl, fr);

  // Single rear drive axle (no tandem bogie).
  {
    const rl = wheel(0.52, 0.38);
    const rr = wheel(0.52, 0.38);
    rl.position.set(-1.1, 0.52, 0);
    rr.position.set(1.1, 0.52, 0);
    tractor.add(rl, rr);
    rollingWheels.push(rl, rr);
  }

  const trailerPaint = new THREE.MeshStandardMaterial({
    map: trailerSideTexture("#d5dbe1"),
    roughness: 0.55,
    metalness: 0.12,
  });
  const trailerDark = mat(0x3a424c);
  const reverseLights: THREE.Mesh[] = [];
  const brakeLights: THREE.Mesh[] = [];
  const dollyWheels: THREE.Object3D[] = [];

  if (rigType === "dolly") {
    // Cargo box (skåp) on the rigid truck — sits behind the cab, clear of cab camera / mirrors.
    const cabRearZ = cabZ - 1.12;
    const skapRearZ = -TRACTOR.rearOverhang + 0.28;
    const skapLen = Math.max(2.4, cabRearZ - skapRearZ - 0.12);
    const skapCenterZ = cabRearZ - skapLen * 0.5 - 0.06;
    const skapH = 2.85;
    const skapPaint = new THREE.MeshStandardMaterial({
      map: trailerSideTexture("#d5dbe1"),
      roughness: 0.55,
      metalness: 0.12,
    });
    tractor.add(box(2.48, skapH, skapLen, skapPaint, 0, 0.7 + skapH * 0.5, skapCenterZ));
    tractor.add(box(2.5, 0.16, skapLen, trailerDark, 0, 0.62, skapCenterZ));
    // Rear doors / bumper on the truck skåp
    tractor.add(box(1.05, 1.35, 0.06, mat(0xc8ced4), -0.58, 1.55, skapRearZ + 0.02, false));
    tractor.add(box(1.05, 1.35, 0.06, mat(0xc8ced4), 0.58, 1.55, skapRearZ + 0.02, false));
    tractor.add(box(2.35, 0.14, 0.12, chrome, 0, 0.52, skapRearZ + 0.08));
    tractor.add(box(0.28, 0.12, 0.06, mat(0xaa2222, { emissive: 0x330000, emissiveIntensity: 0.3 }), -0.85, 1.05, skapRearZ - 0.01, false));
    tractor.add(box(0.28, 0.12, 0.06, mat(0xaa2222, { emissive: 0x330000, emissiveIntensity: 0.3 }), 0.85, 1.05, skapRearZ - 0.01, false));

    dolly.add(box(0.18, 0.14, DOLLY.drawbarLength, chrome, 0, 0.72, -DOLLY.drawbarLength * 0.5));
    dolly.add(box(0.14, 0.12, 0.12, dark, 0, 0.72, 0));
    dolly.add(box(2.2, 0.12, 0.65, chassis, 0, 0.58, -DOLLY.drawbarLength));
    dolly.add(box(0.32, 0.18, 0.32, dark, 0, 0.72, -DOLLY.drawbarLength));

    const dollyWheelL = wheel(0.42, 0.28);
    const dollyWheelR = wheel(0.42, 0.28);
    dollyWheelL.position.set(-1.0, 0.42, -DOLLY.drawbarLength);
    dollyWheelR.position.set(1.0, 0.42, -DOLLY.drawbarLength);
    dolly.add(dollyWheelL, dollyWheelR);
    dollyWheels.push(dollyWheelL, dollyWheelR);

    const dollyTrailerLen = DOLLY.trailerLength + DOLLY.trailerRearOverhang;
    const dollyTrailerCenterZ = -dollyTrailerLen * 0.5;
    const dollyTrailerH = 3.45;
    trailer.add(box(2.5, dollyTrailerH, dollyTrailerLen, trailerPaint, 0, 0.7 + dollyTrailerH * 0.5, dollyTrailerCenterZ));
    trailer.add(box(2.52, 0.18, dollyTrailerLen, trailerDark, 0, 0.62, dollyTrailerCenterZ));
    trailer.add(box(2.3, 0.12, 0.12, chrome, 0, 0.48, -dollyTrailerLen + 0.2));
    trailer.add(box(0.18, 0.14, 0.9, chrome, 0, 0.72, 0.3));
    trailer.add(box(0.9, 0.7, 0.08, mat(0x8b1e1e, { emissive: 0x330808, emissiveIntensity: 0.3 }), -0.7, 1.15, -dollyTrailerLen - 0.02, false));
    trailer.add(box(0.9, 0.7, 0.08, mat(0x8b1e1e, { emissive: 0x330808, emissiveIntensity: 0.3 }), 0.7, 1.15, -dollyTrailerLen - 0.02, false));

    const revL = box(0.28, 0.12, 0.06, mat(0xf4f1d0, { emissive: 0x222211, emissiveIntensity: 0.2 }), -0.95, 1.05, -dollyTrailerLen - 0.03, false);
    const revR = box(0.28, 0.12, 0.06, mat(0xf4f1d0, { emissive: 0x222211, emissiveIntensity: 0.2 }), 0.95, 1.05, -dollyTrailerLen - 0.03, false);
    const brL = box(0.28, 0.12, 0.06, mat(0xaa2222, { emissive: 0x330000, emissiveIntensity: 0.3 }), -0.62, 1.05, -dollyTrailerLen - 0.03, false);
    const brR = box(0.28, 0.12, 0.06, mat(0xaa2222, { emissive: 0x330000, emissiveIntensity: 0.3 }), 0.62, 1.05, -dollyTrailerLen - 0.03, false);
    trailer.add(revL, revR, brL, brR);
    reverseLights.push(revL, revR);
    brakeLights.push(brL, brR);

    // Single trailer axle (no multi-axle bogie).
    {
      const z = -DOLLY.trailerLength;
      const rl = wheel(0.5, 0.34);
      const rr = wheel(0.5, 0.34);
      rl.position.set(-1.12, 0.5, z);
      rr.position.set(1.12, 0.5, z);
      trailer.add(rl, rr);
      rollingWheels.push(rl, rr);
    }

    tractor.add(box(0.55, 0.18, 0.7, dark, 0, 1.15, TRACTOR.hitchOffset));
    tractor.add(box(0.22, 0.14, 0.4, chrome, 0, 0.78, TRACTOR.hitchOffset - 0.2));
  } else {
    const trailerLen = TRAILER.kingpinToFront + TRAILER.kingpinToRear;
    const trailerCenterZ = -(TRAILER.kingpinToRear - TRAILER.kingpinToFront) * 0.5;

    const trailerH = TRACTOR.hitchOffset < -0.05 ? 2.55 : 3.55;
    trailer.add(box(2.5, trailerH, trailerLen, trailerPaint, 0, 0.7 + trailerH * 0.5, trailerCenterZ));
    trailer.add(box(2.52, 0.18, trailerLen, trailerDark, 0, 0.62, trailerCenterZ));
    trailer.add(box(2.3, 0.12, 0.12, chrome, 0, 0.48, -TRAILER.kingpinToRear + 0.2));
    trailer.add(box(0.9, 0.7, 0.08, mat(0x8b1e1e, { emissive: 0x330808, emissiveIntensity: 0.3 }), -0.7, 1.15, -TRAILER.kingpinToRear - 0.02, false));
    trailer.add(box(0.9, 0.7, 0.08, mat(0x8b1e1e, { emissive: 0x330808, emissiveIntensity: 0.3 }), 0.7, 1.15, -TRAILER.kingpinToRear - 0.02, false));

    const revL = box(0.28, 0.12, 0.06, mat(0xf4f1d0, { emissive: 0x222211, emissiveIntensity: 0.2 }), -0.95, 1.05, -TRAILER.kingpinToRear - 0.03, false);
    const revR = box(0.28, 0.12, 0.06, mat(0xf4f1d0, { emissive: 0x222211, emissiveIntensity: 0.2 }), 0.95, 1.05, -TRAILER.kingpinToRear - 0.03, false);
    const brL = box(0.28, 0.12, 0.06, mat(0xaa2222, { emissive: 0x330000, emissiveIntensity: 0.3 }), -0.62, 1.05, -TRAILER.kingpinToRear - 0.03, false);
    const brR = box(0.28, 0.12, 0.06, mat(0xaa2222, { emissive: 0x330000, emissiveIntensity: 0.3 }), 0.62, 1.05, -TRAILER.kingpinToRear - 0.03, false);
    trailer.add(revL, revR, brL, brR);
    reverseLights.push(revL, revR);
    brakeLights.push(brL, brR);

    const legZ = -Math.min(1.6, TRAILER.kingpinToAxle * 0.28);
    trailer.add(box(0.12, 0.7, 0.12, rubber, -0.7, 0.4, legZ));
    trailer.add(box(0.12, 0.7, 0.12, rubber, 0.7, 0.4, legZ));

    if (TRACTOR.hitchOffset < -0.05) {
      const drawbarLen = Math.abs(TRACTOR.hitchOffset) + 0.55;
      tractor.add(box(0.22, 0.16, drawbarLen, chrome, 0, 0.78, TRACTOR.hitchOffset * 0.45));
      tractor.add(box(0.36, 0.22, 0.36, dark, 0, 0.82, TRACTOR.hitchOffset));
      trailer.add(box(0.18, 0.14, 1.1, chrome, 0, 0.78, 0.35));
    }

    // Single trailer axle as standard (no tandem/tridem bogie).
    {
      const z = -TRAILER.kingpinToAxle;
      const rl = wheel(0.5, 0.34);
      const rr = wheel(0.5, 0.34);
      rl.position.set(-1.12, 0.5, z);
      rr.position.set(1.12, 0.5, z);
      trailer.add(rl, rr);
      rollingWheels.push(rl, rr);
    }
  }

  dolly.visible = rigType === "dolly";

  return {
    root,
    tractor,
    trailer,
    dolly,
    steerWheel,
    frontWheels,
    rollingWheels,
    dollyWheels,
    leftMirrorAnchor,
    rightMirrorAnchor,
    cabInterior,
    cabShell,
    reverseLights,
    brakeLights,
    rigType,
  };
}

/** Scania-inspired LHD cab: wide windshield framing, left wheel, gauges, angled console. */
function buildScaniaCabInterior(
  cabInterior: THREE.Group,
  cabZ: number,
  chrome: THREE.MeshStandardMaterial,
  dark: THREE.MeshStandardMaterial,
): void {
  const upper = mat(0x3a2c24, { roughness: 0.78 });
  const lower = mat(0xc4b59a, { roughness: 0.72 });
  const lowerDeep = mat(0xa8987c, { roughness: 0.75 });
  const dashTop = mat(0x2a1f1a, { roughness: 0.7 });
  const gaugeFace = mat(0x0c0e10, { roughness: 0.35 });
  const gaugeRim = mat(0x4a5058, { metalness: 0.55, roughness: 0.4 });
  const needleMat = mat(0xd94530, { emissive: 0x661508, emissiveIntensity: 0.35 });
  const screenMat = mat(0x101820, { roughness: 0.25, emissive: 0x1a3344, emissiveIntensity: 0.45 });
  const ventMat = mat(0x2a2622, { roughness: 0.55 });
  const silver = mat(0xb8bec6, { metalness: 0.7, roughness: 0.35 });
  const floorMat = mat(0x2c2824, { roughness: 0.9 });
  const seatMat = mat(0x4a3c32, { roughness: 0.65 });

  cabInterior.add(box(2.4, 0.05, 1.85, floorMat, 0, 1.46, cabZ + 0.05, false));
  cabInterior.add(box(2.4, 1.15, 0.06, upper, 0, 2.05, cabZ - 1.05, false));

  // Low tan dash — panoramic windshield above
  cabInterior.add(box(2.35, 0.18, 0.48, lower, 0, 1.52, cabZ + 0.7, false));
  cabInterior.add(box(2.32, 0.05, 0.6, lowerDeep, 0, 1.44, cabZ + 0.48, false));
  cabInterior.add(box(2.3, 0.08, 0.32, dashTop, 0, 1.7, cabZ + 0.95, false));

  const clusterX = -0.62;
  cabInterior.add(box(0.72, 0.32, 0.1, dashTop, clusterX, 1.72, cabZ + 0.82, false));
  cabInterior.add(box(0.64, 0.26, 0.04, gaugeFace, clusterX, 1.72, cabZ + 0.88, false));
  const speedoRim = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 18), gaugeRim);
  speedoRim.position.set(clusterX - 0.16, 1.72, cabZ + 0.91);
  cabInterior.add(speedoRim);
  const speedoNeedle = box(0.01, 0.08, 0.01, needleMat, clusterX - 0.16, 1.72, cabZ + 0.92, false);
  speedoNeedle.rotation.z = 0.55;
  cabInterior.add(speedoNeedle);
  const tachoRim = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.01, 8, 16), gaugeRim);
  tachoRim.position.set(clusterX + 0.16, 1.72, cabZ + 0.91);
  cabInterior.add(tachoRim);
  const tachoNeedle = box(0.008, 0.065, 0.008, needleMat, clusterX + 0.16, 1.72, cabZ + 0.92, false);
  tachoNeedle.rotation.z = -0.35;
  cabInterior.add(tachoNeedle);
  cabInterior.add(box(0.14, 0.12, 0.02, screenMat, clusterX, 1.72, cabZ + 0.92, false));

  const centerConsole = new THREE.Group();
  centerConsole.position.set(0.05, 1.55, cabZ + 0.58);
  centerConsole.rotation.y = 0.32;
  centerConsole.add(box(0.34, 0.38, 0.3, lower, 0, 0.06, 0, false));
  centerConsole.add(box(0.28, 0.16, 0.03, screenMat, 0, 0.22, 0.13, false));
  centerConsole.add(box(0.3, 0.025, 0.035, silver, 0, 0.13, 0.13, false));
  for (let i = 0; i < 4; i++) {
    centerConsole.add(box(0.055, 0.03, 0.03, dark, -0.09 + i * 0.065, 0.02, 0.11, false));
  }
  centerConsole.add(box(0.22, 0.035, 0.09, ventMat, 0, -0.1, 0.07, false));
  centerConsole.add(box(0.08, 0.03, 0.08, silver, -0.07, -0.18, 0.03, false));
  centerConsole.add(box(0.08, 0.03, 0.08, silver, 0.07, -0.18, 0.03, false));
  cabInterior.add(centerConsole);

  cabInterior.add(box(0.95, 0.14, 0.36, lower, 0.8, 1.56, cabZ + 0.78, false));
  cabInterior.add(box(0.7, 0.06, 0.06, ventMat, 0.8, 1.68, cabZ + 0.95, false));
  cabInterior.add(box(0.55, 0.1, 0.24, lowerDeep, 0.85, 1.48, cabZ + 0.62, false));
  for (const vx of [0.55, 1.05]) {
    cabInterior.add(box(0.12, 0.06, 0.04, ventMat, vx, 1.68, cabZ + 0.98, false));
    cabInterior.add(box(0.14, 0.012, 0.012, silver, vx, 1.72, cabZ + 1.0, false));
  }

  cabInterior.add(box(0.06, 0.45, 0.8, lower, -1.2, 1.65, cabZ + 0.05, false));
  cabInterior.add(box(0.045, 0.09, 0.28, dark, -1.18, 1.78, cabZ + 0.28, false));

  cabInterior.add(box(0.09, 1.2, 0.09, upper, -1.28, 2.35, cabZ + 1.0, false));
  cabInterior.add(box(0.09, 1.2, 0.09, upper, 1.28, 2.35, cabZ + 1.0, false));
  cabInterior.add(box(0.03, 0.85, 0.03, silver, -1.22, 2.3, cabZ + 1.0, false));
  cabInterior.add(box(0.03, 0.85, 0.03, silver, 1.22, 2.3, cabZ + 1.0, false));

  cabInterior.add(box(0.04, 0.9, 1.25, glassTint(), -1.34, 2.32, cabZ + 0.08, false));
  cabInterior.add(box(0.04, 0.9, 1.25, glassTint(), 1.34, 2.32, cabZ + 0.08, false));

  cabInterior.add(box(2.3, 0.08, 0.4, upper, 0, 3.05, cabZ + 0.55, false));
  cabInterior.add(box(2.25, 0.04, 1.35, mat(0x332820, { roughness: 0.8 }), 0, 3.1, cabZ - 0.2, false));
  cabInterior.add(box(0.3, 0.03, 0.14, dark, 0.18, 3.0, cabZ + 0.68, false));

  cabInterior.add(box(0.42, 0.45, 0.38, seatMat, -0.52, 1.78, cabZ - 0.45, false));
  cabInterior.add(box(0.42, 0.45, 0.38, seatMat, 0.52, 1.78, cabZ - 0.45, false));
  cabInterior.add(box(0.42, 0.6, 0.09, seatMat, -0.52, 2.15, cabZ - 0.58, false));
  cabInterior.add(box(0.42, 0.6, 0.09, seatMat, 0.52, 2.15, cabZ - 0.58, false));

  const steerWheel = new THREE.Group();
  const rimMat = mat(0x2a221c, { roughness: 0.4 });
  const spokeMat = mat(0x3a342e, { roughness: 0.5 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.024, 10, 28), rimMat);
  const spokeH = box(0.4, 0.018, 0.018, spokeMat, 0, 0, 0, false);
  const spokeV = box(0.018, 0.018, 0.34, spokeMat, 0, 0, 0, false);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14), chrome);
  hub.rotation.x = Math.PI / 2;
  const hubCap = new THREE.Mesh(new THREE.CircleGeometry(0.045, 14), mat(0xc8cdd2, { metalness: 0.6, roughness: 0.35 }));
  hubCap.position.z = 0.02;
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), mat(0x1a1a1a));
  badge.position.z = 0.022;
  steerWheel.add(rim, spokeH, spokeV, hub, hubCap, badge);
  steerWheel.add(box(0.06, 0.06, 0.36, dark, 0, -0.02, -0.2, false));
  steerWheel.position.set(-0.62, 1.68, cabZ + 0.42);
  steerWheel.rotation.x = -0.48;
  cabInterior.add(steerWheel);
  cabInterior.userData.steerWheel = steerWheel;
}

function glassTint(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x9ec4dc,
    transparent: true,
    opacity: 0.18,
    roughness: 0.08,
    metalness: 0.15,
    depthWrite: false,
  });
}

export function updateTruckVisual(visual: TruckVisual, state: RigState, distance: number, braking: boolean): void {
  visual.tractor.position.set(state.x, 0, state.z);
  visual.tractor.rotation.y = state.heading;

  if (state.rigType === "dolly") {
    const hitch = hitchPosition(state);
    visual.dolly.position.set(hitch.x, 0, hitch.z);
    visual.dolly.rotation.y = state.dollyHeading;
    visual.dolly.visible = true;

    const kingpin = dollyKingpinPosition(state);
    visual.trailer.position.set(kingpin.x, 0, kingpin.z);
    visual.trailer.rotation.y = state.trailerHeading;
  } else {
    const hitchX = state.x + Math.sin(state.heading) * TRACTOR.hitchOffset;
    const hitchZ = state.z + Math.cos(state.heading) * TRACTOR.hitchOffset;
    visual.trailer.position.set(hitchX, 0, hitchZ);
    visual.trailer.rotation.y = state.trailerHeading;
    visual.dolly.visible = false;
  }

  // Steering wheel: unchanged — positive steer rotates clockwise (right) from the driver.
  visual.steerWheel.rotation.z = -state.steer * 7.5;
  // Front tires: invert yaw so wheels point the same way the truck turns
  // (A / left → counter-clockwise from above; D / right → clockwise).
  for (const w of visual.frontWheels) {
    w.rotation.y = -state.steer;
  }
  const spin = distance / 0.52;
  for (const w of visual.rollingWheels) {
    w.children[0].rotation.x = spin;
    w.children[1].rotation.x = spin;
  }
  for (const w of visual.dollyWheels) {
    w.children[0].rotation.x = spin;
    w.children[1].rotation.x = spin;
  }

  const reversing = state.gear === "R" && Math.abs(state.speed) > 0.05;
  for (const light of visual.reverseLights) {
    const material = light.material as THREE.MeshStandardMaterial;
    material.emissiveIntensity = reversing ? 1.4 : 0.15;
  }
  for (const light of visual.brakeLights) {
    const material = light.material as THREE.MeshStandardMaterial;
    material.emissiveIntensity = braking ? 1.6 : 0.25;
  }
}

export function disposeTruckVisual(visual: TruckVisual): void {
  visual.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const material = obj.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material.dispose();
    }
  });
}

export function createParkedTrailerMesh(color: number): THREE.Group {
  const group = new THREE.Group();
  const hex = `#${color.toString(16).padStart(6, "0")}`;
  const body = new THREE.MeshStandardMaterial({
    map: trailerSideTexture(hex),
    roughness: 0.6,
    metalness: 0.1,
  });
  group.add(box(2.5, 3.5, 13.3, body, 0, 2.3, 0));
  group.add(box(2.52, 0.2, 13.3, mat(0x333940), 0, 0.6, 0));
  for (const z of [-4.2, -5.5]) {
    const rl = wheel(0.5, 0.32);
    const rr = wheel(0.5, 0.32);
    rl.position.set(-1.12, 0.5, z);
    rr.position.set(1.12, 0.5, z);
    group.add(rl, rr);
  }
  group.add(box(0.12, 0.75, 0.12, mat(0x222426), -0.7, 0.4, 4.6));
  group.add(box(0.12, 0.75, 0.12, mat(0x222426), 0.7, 0.4, 4.6));
  return group;
}
