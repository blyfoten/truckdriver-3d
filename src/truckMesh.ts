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
  tractor.add(box(2.46, 0.72, 2.2, cabPaint, 0, 1.42, cabZ));
  tractor.add(box(2.5, 0.16, 2.24, cabPaint, 0, 2.96, cabZ));
  tractor.add(box(0.1, 1.5, 2.15, cabPaint, -1.2, 2.2, cabZ));
  tractor.add(box(0.1, 1.5, 2.15, cabPaint, 1.2, 2.2, cabZ));
  tractor.add(box(2.42, 1.5, 0.1, cabPaint, 0, 2.2, cabZ - 1.08));
  tractor.add(box(2.42, 0.42, 0.1, cabPaint, 0, 1.55, cabZ + 1.08));
  tractor.add(box(2.16, 0.92, 0.05, glass, 0, 2.22, cabZ + 1.12, false));
  tractor.add(box(0.05, 0.78, 1.2, glass, -1.26, 2.2, cabZ + 0.12, false));
  tractor.add(box(0.05, 0.78, 1.2, glass, 1.26, 2.2, cabZ + 0.12, false));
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

  const dashMat = mat(0x1a1f26, { roughness: 0.85 });
  const dashAccent = mat(0x252b34, { roughness: 0.75 });
  const gaugeMat = mat(0x0a0c0e, { roughness: 0.3 });
  const gaugeRim = mat(0x3a4048, { metalness: 0.4, roughness: 0.5 });
  const needleMat = mat(0xd94530, { emissive: 0x661508, emissiveIntensity: 0.3 });
  const ventMat = mat(0x1c2228, { roughness: 0.7 });

  cabInterior.add(box(2.3, 0.08, 1.75, mat(0x252a31), 0, 1.52, cabZ + 0.08, false));
  cabInterior.add(box(2.3, 0.42, 0.75, dashMat, 0, 1.75, cabZ + 0.72, false));
  cabInterior.add(box(2.28, 0.14, 0.18, dashAccent, 0, 2.0, cabZ + 0.98, false));
  cabInterior.add(box(2.26, 0.08, 0.5, dashMat, 0, 1.5, cabZ + 0.6, false));

  const clusterBg = box(0.65, 0.35, 0.06, gaugeMat, -0.42, 1.88, cabZ + 0.88, false);
  cabInterior.add(clusterBg);
  cabInterior.add(box(0.68, 0.38, 0.02, gaugeRim, -0.42, 1.88, cabZ + 0.86, false));
  const speedoRim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 16), gaugeRim);
  speedoRim.position.set(-0.52, 1.88, cabZ + 0.9);
  cabInterior.add(speedoRim);
  const speedoNeedle = box(0.008, 0.08, 0.008, needleMat, -0.52, 1.88, cabZ + 0.91, false);
  speedoNeedle.rotation.z = 0.4;
  cabInterior.add(speedoNeedle);
  const tachoRim = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.01, 8, 14), gaugeRim);
  tachoRim.position.set(-0.32, 1.88, cabZ + 0.9);
  cabInterior.add(tachoRim);
  const tachoNeedle = box(0.006, 0.065, 0.006, needleMat, -0.32, 1.88, cabZ + 0.91, false);
  tachoNeedle.rotation.z = -0.3;
  cabInterior.add(tachoNeedle);

  for (let i = 0; i < 3; i++) {
    const vent = box(0.12, 0.06, 0.04, ventMat, 0.1 + i * 0.16, 1.92, cabZ + 0.98, false);
    cabInterior.add(vent);
  }
  cabInterior.add(box(0.35, 0.22, 0.08, dashAccent, 0.5, 1.72, cabZ + 0.9, false));

  cabInterior.add(box(0.1, 1.38, 0.1, dark, -1.14, 2.22, cabZ + 1.02, false));
  cabInterior.add(box(0.1, 1.38, 0.1, dark, 1.14, 2.22, cabZ + 1.02, false));
  cabInterior.add(box(2.32, 0.1, 0.1, dark, 0, 2.88, cabZ + 1.02, false));
  cabInterior.add(box(2.28, 0.06, 1.68, mat(0x28303a), 0, 2.9, cabZ, false));
  cabInterior.add(box(0.08, 0.08, 1.4, dark, -1.08, 1.56, cabZ + 0.2, false));
  cabInterior.add(box(0.08, 0.08, 1.4, dark, 1.08, 1.56, cabZ + 0.2, false));

  const steerWheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 10, 24), mat(0x1a1a1a, { roughness: 0.45 }));
  const spokeH = box(0.38, 0.018, 0.018, mat(0x2a2a2a), 0, 0, 0, false);
  const spokeV = box(0.018, 0.018, 0.32, mat(0x2a2a2a), 0, 0, 0, false);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 12), chrome);
  hub.rotation.x = Math.PI / 2;
  const hubCap = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), mat(0x222222));
  hubCap.position.z = 0.018;
  steerWheel.add(rim, spokeH, spokeV, hub, hubCap);
  const steerColumn = box(0.06, 0.06, 0.38, dark, 0, 0, -0.22, false);
  steerWheel.add(steerColumn);
  steerWheel.position.set(-0.42, 1.92, cabZ + 0.6);
  steerWheel.rotation.x = -0.62;
  cabInterior.add(steerWheel);
  tractor.add(cabInterior);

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
    reverseLights,
    brakeLights,
    rigType,
  };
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
