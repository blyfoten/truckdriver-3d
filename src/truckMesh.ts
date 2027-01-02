import * as THREE from "three";
import { IDLE_RPM } from "./drivetrain";
import { buildScaniaCabInterior } from "./cabInterior";
import { mergeStatic } from "./mergeStatic";
import type { LiveCabDisplays } from "./cabTextures";
import {
  TRACTOR,
  TRAILER,
  DOLLY,
  dollyKingpinPosition,
  dollyTrailerFrontOverhang,
  hitchPosition,
} from "./physics";
import { dust, weather } from "./surfaces";
import { trailerSideTexture } from "./textures";
import type { DockStatus, RigState, RigType } from "./types";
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
  cabDisplays: LiveCabDisplays;
  /** Exterior cab panels that occlude the interior; hide while rendering cab camera. */
  cabShell: THREE.Group;
  /** Opaque panels behind the side windows; hide them when the interior is shown from outside. */
  windowBlinds: THREE.Object3D[];
  /** Mirrors as seen from outside; VR puts its own, working ones in their place. */
  sideMirrors: THREE.Group;
  reverseLights: THREE.Mesh[];
  brakeLights: THREE.Mesh[];
  rigType: RigType;
  merged: boolean;
}

function mat(color: number, extras: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.58,
    metalness: 0.18,
    ...extras,
  });
}

function trailerBoxMaterials(colorHex: string): THREE.Material[] {
  const side = new THREE.MeshStandardMaterial({
    map: trailerSideTexture(colorHex),
    roughness: 0.48,
    metalness: 0.16,
  });
  const roof = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.44,
    metalness: 0.2,
  });
  const end = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.52,
    metalness: 0.14,
  });
  const bottom = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.85 });
  // BoxGeometry face order: [+X (side), -X (side), +Y (roof), -Y (bottom), +Z (front), -Z (rear)]
  return [side, side, roof, bottom, end, end];
}

function box(
  w: number,
  h: number,
  d: number,
  material: THREE.Material | THREE.Material[],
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

/**
 * Detailed heavy-truck wheel (single wide steer tire or dual drive/trailer tires)
 * with rounded sidewall bevel, recessed Alcoa brushed-aluminum rim, dark hub, and lug studs.
 */
function wheel(radius: number, width: number, dual = false): THREE.Group {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);

  const tireMat = mat(0x24211e, { roughness: 0.95, metalness: 0 });
  const rimMat = mat(0xcad2da, { metalness: 0.84, roughness: 0.24 });
  const hubMat = mat(0x282d34, { metalness: 0.55, roughness: 0.4 });
  const lugMat = mat(0xe4eaf0, { metalness: 0.9, roughness: 0.2 });

  const addSingleTire = (offsetX: number, w: number, outerSide: number) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, w, 24), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.x = offsetX;
    tire.castShadow = true;
    spin.add(tire);

    // Subtle rounded shoulder torus on outer & inner tire walls
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.83, radius * 0.16, 8, 22),
        tireMat,
      );
      shoulder.rotation.y = Math.PI / 2;
      shoulder.position.x = offsetX + s * (w * 0.42);
      spin.add(shoulder);
    }

    // Recessed brushed-aluminum Alcoa rim
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, w + 0.014, 20), rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.x = offsetX;
    spin.add(rim);

    // Deep rim dish ring + hubcap + 8 lug nuts on visible outer face
    if (outerSide !== 0) {
      const dish = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.48, radius * 0.055, 8, 20),
        rimMat,
      );
      dish.rotation.y = Math.PI / 2;
      dish.position.x = offsetX + outerSide * (w * 0.5 + 0.008);
      spin.add(dish);

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.24, radius * 0.28, 0.07, 14),
        hubMat,
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.x = offsetX + outerSide * (w * 0.48 + 0.02);
      spin.add(hub);

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.032, 6), lugMat);
        lug.rotation.z = Math.PI / 2;
        lug.position.set(
          offsetX + outerSide * (w * 0.5 + 0.015),
          Math.sin(a) * radius * 0.34,
          Math.cos(a) * radius * 0.34,
        );
        spin.add(lug);
      }
    }
  };

  if (dual) {
    const singleW = width * 0.46;
    const gap = width * 0.08;
    addSingleTire(-(singleW * 0.5 + gap * 0.5), singleW, -1);
    addSingleTire(singleW * 0.5 + gap * 0.5, singleW, 1);
  } else {
    addSingleTire(0, width, 1);
    // Add mirror hub detail on opposite face too so left & right wheels both show outer rims!
    const dish = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.48, radius * 0.055, 8, 20),
      rimMat,
    );
    dish.rotation.y = Math.PI / 2;
    dish.position.x = -(width * 0.5 + 0.008);
    spin.add(dish);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.24, radius * 0.28, 0.07, 14),
      hubMat,
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.x = -(width * 0.48 + 0.02);
    spin.add(hub);
  }

  return root;
}

/**
 * Curved black rubber/composite mudguard fender arcing cleanly over a wheel axle.
 */
function addWheelFender(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  fenderMat: THREE.Material,
  includeMudflap = true,
): void {
  const arch = new THREE.Mesh(
    // Angle 0 points forwards and a quarter turn points up, once the cylinder lies on its side.
    new THREE.CylinderGeometry(radius, radius, width, 16, 1, true, Math.PI * 0.04, Math.PI * 0.92),
    new THREE.MeshStandardMaterial({
      color: (fenderMat as THREE.MeshStandardMaterial).color,
      roughness: 0.72,
      metalness: 0.12,
      side: THREE.DoubleSide,
    }),
  );
  arch.rotation.z = Math.PI / 2;
  arch.position.set(x, y, z);
  parent.add(arch);

  // Mudflap hanging cleanly behind the fender
  if (includeMudflap) {
    const flap = box(width * 0.94, radius * 0.72, 0.028, fenderMat, x, y - radius * 0.34, z - radius * 0.97, false);
    parent.add(flap);
  }
}

/**
 * Realistic Thermo King / Carrier front refrigeration unit mounted high on the front wall of a trailer/skåp.
 */
function addReeferUnit(
  parent: THREE.Group,
  frontZ: number,
  topY: number,
  chrome: THREE.Material,
  dark: THREE.Material,
): void {
  const whiteShell = mat(0xe6ebf0, { roughness: 0.35, metalness: 0.14 });
  const unitZ = frontZ + 0.20;
  const unitY = topY - 0.62;
  parent.add(box(1.62, 0.92, 0.38, whiteShell, 0, unitY, unitZ));
  // Dark condenser intake grille
  parent.add(box(1.18, 0.44, 0.04, dark, 0, unitY + 0.08, unitZ + 0.18, false));
  for (let i = 0; i < 4; i++) {
    parent.add(box(1.14, 0.025, 0.05, chrome, 0, unitY + 0.22 - i * 0.095, unitZ + 0.19, false));
  }
  // Small blue/green status LED bar
  parent.add(
    box(
      0.16,
      0.045,
      0.04,
      mat(0x38d878, { emissive: 0x20a858, emissiveIntensity: 0.85 }),
      -0.62,
      unitY - 0.26,
      unitZ + 0.18,
      false,
    ),
  );
}

/**
 * Adds rear cargo doors, stainless vertical locking rods, aluminum perimeter trim,
 * dock buffers, rear underrun bumper, and tail/brake/reverse lights to any box body.
 */
function addCargoBoxHardware(
  parent: THREE.Group,
  opts: {
    width: number;
    height: number;
    length: number;
    deckY: number;
    centerZ: number;
    frontZ: number;
    rearZ: number;
    chrome: THREE.Material;
    dark: THREE.Material;
    chassis: THREE.Material;
    amberLight: THREE.Material;
    reverseLights?: THREE.Mesh[];
    brakeLights?: THREE.Mesh[];
  },
): void {
  const { width, height, length, deckY, centerZ, rearZ, chrome, dark, chassis, amberLight } = opts;
  const topY = deckY + height;
  const hw = width * 0.5;

  // Anodized aluminum top & bottom side cant rails
  for (const side of [-1, 1]) {
    parent.add(box(0.05, 0.08, length + 0.02, chrome, side * (hw - 0.01), topY - 0.03, centerZ, false));
    parent.add(box(0.05, 0.12, length + 0.02, chrome, side * (hw - 0.01), deckY + 0.05, centerZ, false));
    // Vertical aluminum front & rear corner posts
    parent.add(box(0.08, height, 0.08, chrome, side * (hw - 0.02), deckY + height * 0.5, opts.frontZ - 0.02, false));
    parent.add(box(0.08, height, 0.08, chrome, side * (hw - 0.02), deckY + height * 0.5, rearZ + 0.02, false));

    // Amber LED side-marker lights along bottom rail
    const markerCount = Math.max(2, Math.floor(length / 2.6));
    for (let i = 0; i < markerCount; i++) {
      const mz = rearZ + 0.8 + (i / Math.max(1, markerCount - 1)) * (length - 1.6);
      parent.add(box(0.03, 0.045, 0.11, amberLight, side * (hw + 0.01), deckY + 0.04, mz, false));
    }
  }

  // Steel longitudinal chassis frame rails underneath cargo deck
  for (const rx of [-0.52, 0.52]) {
    parent.add(box(0.11, 0.22, length - 0.35, chassis, rx, deckY - 0.11, centerZ));
  }

  // Rear twin door seam & 4 vertical stainless locking bars
  parent.add(box(0.025, height - 0.14, 0.03, dark, 0, deckY + height * 0.5, rearZ - 0.01, false));
  for (const rodX of [-0.88, -0.34, 0.34, 0.88]) {
    parent.add(box(0.028, height - 0.24, 0.035, chrome, rodX, deckY + height * 0.5, rearZ - 0.025, false));
    parent.add(box(0.08, 0.04, 0.045, dark, rodX, deckY + 0.65, rearZ - 0.035, false));
  }

  // Rubber rear dock buffers + heavy rear underrun bumper beam
  for (const bx of [-0.95, 0.95]) {
    parent.add(box(0.16, 0.32, 0.12, dark, bx, deckY - 0.02, rearZ - 0.05));
  }
  parent.add(box(2.38, 0.14, 0.12, chrome, 0, 0.52, rearZ + 0.08));
  for (const sx of [-0.75, 0.75]) {
    parent.add(box(0.08, 0.58, 0.1, chassis, sx, 0.80, rearZ + 0.12));
  }

  // Rear light bar housing with brake, tail, amber turn, and reverse lamps
  parent.add(box(2.42, 0.22, 0.1, dark, 0, 0.88, rearZ + 0.02, false));
  const revL = box(0.24, 0.11, 0.05, mat(0xf6f2d8, { emissive: 0x262614, emissiveIntensity: 0.2 }), -0.96, 0.88, rearZ - 0.035, false);
  const revR = box(0.24, 0.11, 0.05, mat(0xf6f2d8, { emissive: 0x262614, emissiveIntensity: 0.2 }), 0.96, 0.88, rearZ - 0.035, false);
  const brL = box(0.32, 0.11, 0.05, mat(0xc42424, { emissive: 0x440404, emissiveIntensity: 0.35 }), -0.62, 0.88, rearZ - 0.035, false);
  const brR = box(0.32, 0.11, 0.05, mat(0xc42424, { emissive: 0x440404, emissiveIntensity: 0.35 }), 0.62, 0.88, rearZ - 0.035, false);
  parent.add(revL, revR, brL, brR);
  opts.reverseLights?.push(revL, revR);
  opts.brakeLights?.push(brL, brR);

  // Red/yellow ECE-70 rear warning reflector plates on rear doors
  const warnPlate = mat(0xd83228, { roughness: 0.35, metalness: 0.2 });
  parent.add(box(0.54, 0.16, 0.02, warnPlate, -0.78, deckY + 0.26, rearZ - 0.02, false));
  parent.add(box(0.54, 0.16, 0.02, warnPlate, 0.78, deckY + 0.26, rearZ - 0.02, false));
}

/**
 * Adds European aluminum side underrun protection rails (cykelskydd) between two Z bounds.
 */
function addSideUnderrunRails(
  parent: THREE.Group,
  zFront: number,
  zRear: number,
  chrome: THREE.Material,
  chassis: THREE.Material,
): void {
  const len = zFront - zRear;
  if (len < 0.75) return;
  const midZ = (zFront + zRear) * 0.5;
  for (const side of [-1, 1]) {
    parent.add(box(0.05, 0.11, len, chrome, side * 1.18, 0.66, midZ, false));
    parent.add(box(0.05, 0.11, len, chrome, side * 1.18, 0.44, midZ, false));
    // Support struts up to chassis
    for (const sz of [zRear + 0.28, zFront - 0.28]) {
      parent.add(box(0.05, 0.62, 0.06, chassis, side * 1.12, 0.76, sz, false));
    }
  }
}

/**
 * Builds the detailed exterior Scania Next Gen R/S Series cab shell.
 * Kept inside `cabShell` so the interior cab camera hides it cleanly without occlusion.
 */
function buildExteriorScaniaCab(
  cabShell: THREE.Group,
  cabZ: number,
  cabPaint: THREE.Material,
  dark: THREE.Material,
  chrome: THREE.Material,
  glass: THREE.Material,
  windowBlinds: THREE.Object3D[],
): void {
  const frontZ = cabZ + 1.16;
  const rearZ = cabZ - 1.06;
  const cabLen = frontZ - rearZ;
  const cabW = 2.46;

  const drlMat = mat(0xffffff, { emissive: 0xeaf6ff, emissiveIntensity: 1.15 });
  const headlightMat = mat(0xfff4d6, { emissive: 0xffdf90, emissiveIntensity: 0.85 });
  const amberMat = mat(0xf4a828, { emissive: 0xd87c10, emissiveIntensity: 0.9 });
  const grilleDark = mat(0x14171c, { roughness: 0.5, metalness: 0.25 });

  // 1. Sculpted lower bumper + aerodynamic lower air-dam chin
  cabShell.add(box(cabW, 0.44, 0.36, cabPaint, 0, 0.74, frontZ - 0.04));
  cabShell.add(box(cabW - 0.08, 0.16, 0.22, dark, 0, 0.48, frontZ - 0.02));
  // Lower bumper center mesh intake & footstep recess
  cabShell.add(box(1.22, 0.24, 0.08, grilleDark, 0, 0.74, frontZ + 0.13, false));
  cabShell.add(box(1.16, 0.04, 0.1, chrome, 0, 0.66, frontZ + 0.14, false));

  // Modern angular Scania headlights + LED DRL brow + lower fog lamps
  for (const sx of [-0.90, 0.90]) {
    cabShell.add(box(0.42, 0.22, 0.1, dark, sx, 0.80, frontZ + 0.12, false));
    cabShell.add(box(0.36, 0.14, 0.11, headlightMat, sx, 0.80, frontZ + 0.13, false));
    cabShell.add(box(0.38, 0.032, 0.115, drlMat, sx, 0.89, frontZ + 0.132, false));
    // Lower fog light in bumper corner
    cabShell.add(box(0.18, 0.08, 0.08, headlightMat, sx * 0.98, 0.56, frontZ + 0.12, false));
  }

  // 2. Main lower cab body (doors, fenders, entry steps, sleeper sides)
  // Upper door & cowl beltline section
  cabShell.add(box(cabW, 0.96, cabLen, cabPaint, 0, 1.46, (frontZ + rearZ) * 0.5));
  // Lower side skirts & wheel arch cutouts behind front wheel
  for (const side of [-1, 1]) {
    // Flared front wheel arch fender wrapping cleanly over front steer axle (z = TRACTOR.wheelbase)
    addWheelFender(cabShell, side * 1.12, 0.52, TRACTOR.wheelbase, 0.61, 0.42, dark, true);
    // Painted arch lip above front tire
    cabShell.add(box(0.12, 0.16, 1.32, cabPaint, side * 1.22, 1.10, TRACTOR.wheelbase));
    // Recessed aluminum cab entry steps (2 steps right below door!)
    cabShell.add(box(0.14, 0.42, 0.64, dark, side * 1.16, 0.74, TRACTOR.wheelbase + 0.28));
    cabShell.add(box(0.16, 0.04, 0.56, chrome, side * 1.18, 0.58, TRACTOR.wheelbase + 0.28, false));
    cabShell.add(box(0.16, 0.04, 0.56, chrome, side * 1.18, 0.84, TRACTOR.wheelbase + 0.28, false));
    // Side body crease, door shut-line, and chrome door handle
    cabShell.add(box(0.02, 1.15, 0.02, dark, side * (cabW * 0.5 + 0.005), 1.65, cabZ - 0.14, false));
    cabShell.add(box(0.04, 0.05, 0.18, chrome, side * (cabW * 0.5 + 0.015), 1.46, cabZ - 0.02, false));
    // Side orange repeater indicator near wheel arch
    cabShell.add(box(0.03, 0.05, 0.12, amberMat, side * (cabW * 0.5 + 0.01), 1.12, TRACTOR.wheelbase + 0.52, false));
  }

  // 3. Iconic Scania Next Gen Front T-Grille (layered dark mesh + satin chrome horizontal ribs)
  cabShell.add(box(1.92, 0.92, 0.12, grilleDark, 0, 1.46, frontZ + 0.02, false));
  for (let i = 0; i < 4; i++) {
    const w = 1.84 - i * 0.12;
    const y = 1.76 - i * 0.18;
    cabShell.add(box(w, 0.095, 0.15, cabPaint, 0, y, frontZ + 0.04, false));
    cabShell.add(box(w - 0.06, 0.022, 0.16, chrome, 0, y + 0.052, frontZ + 0.048, false));
  }
  // Upper Scania badge strip right below windshield
  cabShell.add(box(1.24, 0.075, 0.08, chrome, 0, 1.94, frontZ + 0.05, false));

  // 4. Upper Cab Greenhouse (Sloped Windshield + Contoured Side Windows + Rear Sleeper Wall)
  // Rear sleeper bulkhead & side rear pillars (B/C pillars)
  cabShell.add(box(cabW, 1.18, 0.82, cabPaint, 0, 2.50, rearZ + 0.41));
  // Dark sleeper side accent panel
  for (const side of [-1, 1]) {
    cabShell.add(box(0.03, 0.62, 0.52, dark, side * (cabW * 0.5 + 0.005), 2.48, rearZ + 0.42, false));
  }

  // Slim sloped front A-pillars & upper roof brow
  for (const side of [-1, 1]) {
    const pillar = box(0.12, 1.06, 0.14, cabPaint, side * 1.17, 2.46, frontZ - 0.10);
    pillar.rotation.x = -0.18;
    cabShell.add(pillar);

    // Side window tinted glass + dark rubber frame. The blind hides the empty cab behind the glass.
    for (const edge of [-1, 1]) {
      cabShell.add(box(0.06, 0.07, 1.24, dark, side * 1.21, 2.445 + edge * 0.395, cabZ + 0.28, false));
      cabShell.add(box(0.06, 0.86, 0.06, dark, side * 1.21, 2.44, cabZ + 0.28 + edge * 0.59, false));
    }
    const blind = box(0.04, 0.8, 1.2, dark, side * 1.21, 2.44, cabZ + 0.28, false);
    windowBlinds.push(blind);
    cabShell.add(blind);
    cabShell.add(box(0.07, 0.74, 1.14, glass, side * 1.22, 2.46, cabZ + 0.28, false));
  }

  // Sloped panoramic windshield glass + resting wipers
  const windGlass = box(2.24, 1.04, 0.06, glass, 0, 2.46, frontZ - 0.07, false);
  windGlass.rotation.x = -0.18;
  cabShell.add(windGlass);
  const windFrameTop = box(2.44, 0.26, 0.34, cabPaint, 0, 3.04, frontZ - 0.20);
  cabShell.add(windFrameTop);
  // Twin exterior windshield wipers at cowl
  for (const wx of [-0.45, 0.42]) {
    cabShell.add(box(0.68, 0.03, 0.04, dark, wx, 2.04, frontZ + 0.04, false));
  }

  // 5. Roof, Aerodynamic Sun Visor, Marker Lights & Highline/Topline Curved Roof Air Deflector!
  cabShell.add(box(cabW - 0.04, 0.24, cabLen - 0.18, cabPaint, 0, 3.10, (frontZ + rearZ) * 0.5 - 0.06));

  // Aerodynamic curved dark sun visor protruding cleanly above windshield with twin white/amber markers
  const visor = box(2.42, 0.18, 0.28, dark, 0, 2.94, frontZ + 0.06);
  visor.rotation.x = 0.22;
  cabShell.add(visor);
  for (const mx of [-0.94, -0.32, 0.32, 0.94]) {
    cabShell.add(box(0.16, 0.045, 0.06, Math.abs(mx) > 0.5 ? amberMat : drlMat, mx, 2.97, frontZ + 0.19, false));
  }

  // Sculpted Highline Roof Air Deflector (sweeps smoothly from windshield header up to 3.88 m trailer height!)
  const spoilerShape = new THREE.Shape();
  spoilerShape.moveTo(0, 0);
  spoilerShape.lineTo(1.68, 0);
  spoilerShape.quadraticCurveTo(1.22, 0.58, 0.18, 0.72);
  spoilerShape.lineTo(0, 0.72);
  spoilerShape.closePath();
  const spoilerGeo = new THREE.ExtrudeGeometry(spoilerShape, {
    depth: 2.30,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  // ExtrudeGeometry is in XY extruded along +Z. Rotate Y by -PI/2 so X becomes +Z (forward), Z becomes -X (width)
  spoilerGeo.rotateY(-Math.PI / 2);
  spoilerGeo.translate(1.15, 3.18, rearZ + 0.06);
  const spoilerMesh = new THREE.Mesh(spoilerGeo, cabPaint);
  spoilerMesh.castShadow = true;
  spoilerMesh.receiveShadow = true;
  cabShell.add(spoilerMesh);

  // Twin side air-deflector extenders behind B-pillars
  for (const side of [-1, 1]) {
    cabShell.add(box(0.08, 1.95, 0.24, cabPaint, side * 1.20, 2.38, rearZ - 0.08));
    // Roof chrome air horn
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.06, 0.42, 10), chrome);
    horn.rotation.x = Math.PI / 2;
    horn.position.set(side * 0.88, 3.24, cabZ + 0.52);
    cabShell.add(horn);
  }
}

export function createTruckVisual(): TruckVisual {
  const rigConfig = loadRigConfig();
  const rigType = rigConfig.rigType;

  const root = new THREE.Group();
  const tractor = new THREE.Group();
  const trailer = new THREE.Group();
  const dolly = new THREE.Group();
  root.add(tractor, trailer, dolly);

  const cabPaint = new THREE.MeshPhysicalMaterial({
    color: 0x0f3f68,
    metalness: 0.5,
    roughness: 0.38,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const dark = mat(0x1b2026, { roughness: 0.65, metalness: 0.12 });
  const chassis = mat(0x282d34, { metalness: 0.45, roughness: 0.48 });
  const aluminum = mat(0xc4ccd4, { metalness: 0.78, roughness: 0.28 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x385870,
    transparent: true,
    opacity: 0.52,
    roughness: 0.08,
    metalness: 0.35,
  });
  const chrome = mat(0xd4dce4, { metalness: 0.88, roughness: 0.2 });
  const rubber = mat(0x202224, { roughness: 0.92 });
  const amberLight = mat(0xf6aa28, { emissive: 0xd87c10, emissiveIntensity: 0.8 });

  const cabZ = TRACTOR.wheelbase - 0.15;
  const cabRearZ = cabZ - 1.06;
  const bodyLen = TRACTOR.rearOverhang + TRACTOR.wheelbase + TRACTOR.frontOverhang;
  const bodyCenterZ = bodyLen * 0.5 - TRACTOR.rearOverhang;

  // --- DETAILED TRACTOR CHASSIS FRAME ---
  for (const rx of [-0.46, 0.46]) {
    tractor.add(box(0.14, 0.28, bodyLen - 0.15, chassis, rx, 0.76, bodyCenterZ));
  }
  // Crossmembers along frame
  tractor.add(box(0.96, 0.18, 0.24, chassis, 0, 0.76, TRACTOR.wheelbase));
  tractor.add(box(0.96, 0.24, 0.32, chassis, 0, 0.76, 0));
  tractor.add(box(1.24, 0.26, 0.22, chassis, 0, 0.76, -TRACTOR.rearOverhang + 0.14));

  // Side chassis equipment between front axle and rear axle (scales dynamically with wheelbase!)
  const midSpan = cabRearZ - 0.72;
  if (midSpan > 0.75) {
    const tankLen = Math.min(2.05, midSpan - 0.28);
    const tankZ = 0.68 + midSpan * 0.5;
    // Left side: Polished aluminum diesel fuel tank with stainless straps
    tractor.add(box(0.56, 0.54, tankLen, aluminum, -0.88, 0.72, tankZ));
    for (const sOff of [-tankLen * 0.32, tankLen * 0.32]) {
      tractor.add(box(0.59, 0.57, 0.05, dark, -0.88, 0.72, tankZ + sOff, false));
    }
    // Right side: Exhaust DPF muffler box + AdBlue tank + battery box
    tractor.add(box(0.52, 0.52, tankLen * 0.54, dark, 0.88, 0.72, tankZ + tankLen * 0.22));
    tractor.add(box(0.46, 0.44, tankLen * 0.36, aluminum, 0.86, 0.68, tankZ - tankLen * 0.28));
  }

  // Rear drive axle quarter-fenders & rear mudflaps
  for (const side of [-1, 1]) {
    addWheelFender(tractor, side * 1.06, 0.52, 0, 0.59, 0.58, dark, true);
  }
  // Catwalk deck plate behind cab (in semitrailer mode)
  if (rigType !== "dolly") {
    tractor.add(box(1.68, 0.05, Math.max(0.5, cabRearZ - 0.3), aluminum, 0, 0.94, (cabRearZ + 0.2) * 0.5));
    // Rear tractor tail light beam
    tractor.add(box(2.2, 0.14, 0.12, dark, 0, 0.66, -TRACTOR.rearOverhang + 0.04, false));
    for (const lx of [-0.88, 0.88]) {
      tractor.add(
        box(0.32, 0.09, 0.06, mat(0xb82020, { emissive: 0x380404, emissiveIntensity: 0.4 }), lx, 0.66, -TRACTOR.rearOverhang - 0.02, false),
      );
    }
  }

  // --- EXTERIOR SCANIA CAB SHELL ---
  const cabShell = new THREE.Group();
  const windowBlinds: THREE.Object3D[] = [];
  buildExteriorScaniaCab(cabShell, cabZ, cabPaint, dark, chrome, glass, windowBlinds);
  tractor.add(cabShell);

  // --- AERODYNAMIC EXTERIOR SIDE MIRRORS (visible in both exterior & side views!) ---
  const sideMirrors = new THREE.Group();
  tractor.add(sideMirrors);
  for (const side of [-1, 1]) {
    const mirrorBaseZ = cabZ + 0.92;
    // Upper & lower tubular mirror arms
    sideMirrors.add(box(0.56, 0.045, 0.045, dark, side * 1.48, 2.56, mirrorBaseZ));
    sideMirrors.add(box(0.52, 0.045, 0.045, dark, side * 1.46, 2.02, mirrorBaseZ));
    // Sculpted aerodynamic main + lower wide-angle mirror casing
    sideMirrors.add(box(0.11, 0.58, 0.26, dark, side * 1.78, 2.34, mirrorBaseZ));
    sideMirrors.add(box(0.10, 0.18, 0.22, dark, side * 1.78, 1.94, mirrorBaseZ));
    // Reflective glass face on rear of exterior mirror casing
    sideMirrors.add(box(0.02, 0.52, 0.21, chrome, side * 1.78, 2.34, mirrorBaseZ - 0.13, false));
  }

  // Cab / Hyttvy convention (see cabInterior.ts): +X = driver's LEFT, -X = driver's RIGHT.
  // Mirror cameras must mount on those sides so HUD "Vänster"/"Höger" show the matching flank.
  const leftMirrorAnchor = new THREE.Object3D();
  leftMirrorAnchor.position.set(1.92, 2.28, cabZ + 0.92);
  const rightMirrorAnchor = new THREE.Object3D();
  rightMirrorAnchor.position.set(-1.92, 2.28, cabZ + 0.92);
  tractor.add(leftMirrorAnchor, rightMirrorAnchor);

  // --- SCULPTED SCANIA CAB INTERIOR ---
  const cabBuild = buildScaniaCabInterior(cabZ);
  const cabInterior = cabBuild.group;
  const steerWheel = cabBuild.steerWheel;
  const cabDisplays = cabBuild.displays;
  tractor.add(cabInterior);

  // --- TRACTOR WHEELS ---
  const frontWheels: THREE.Object3D[] = [];
  const rollingWheels: THREE.Object3D[] = [];
  const fl = wheel(0.52, 0.34, false);
  const fr = wheel(0.52, 0.34, false);
  fl.position.set(-1.08, 0.52, TRACTOR.wheelbase);
  fr.position.set(1.08, 0.52, TRACTOR.wheelbase);
  tractor.add(fl, fr);
  frontWheels.push(fl, fr);
  rollingWheels.push(fl, fr);

  // Rear drive axle (realistic dual tires!)
  {
    const rl = wheel(0.52, 0.54, true);
    const rr = wheel(0.52, 0.54, true);
    rl.position.set(-1.02, 0.52, 0);
    rr.position.set(1.02, 0.52, 0);
    tractor.add(rl, rr);
    rollingWheels.push(rl, rr);
  }

  const trailerPaint = trailerBoxMaterials("#dce2e8");
  const reverseLights: THREE.Mesh[] = [];
  const brakeLights: THREE.Mesh[] = [];
  const dollyWheels: THREE.Object3D[] = [];

  if (rigType === "dolly") {
    // =========================================================================
    // 1) RIGID SWEDISH DISTRIBUTION TRUCK CARGO BOX (SKÅP)
    // =========================================================================
    const skapFrontZ = cabRearZ - 0.22;
    const skapRearZ = -TRACTOR.rearOverhang + 0.10;
    const skapLen = Math.max(2.4, skapFrontZ - skapRearZ);
    const skapCenterZ = (skapFrontZ + skapRearZ) * 0.5;
    const skapDeckY = 1.18;
    const skapH = 2.76; // top = 3.94 m, matching the trailer roof cleanly!

    const skapPaint = trailerBoxMaterials("#dce2e8");
    tractor.add(box(2.50, skapH, skapLen, skapPaint, 0, skapDeckY + skapH * 0.5, skapCenterZ));
    addCargoBoxHardware(tractor, {
      width: 2.50,
      height: skapH,
      length: skapLen,
      deckY: skapDeckY,
      centerZ: skapCenterZ,
      frontZ: skapFrontZ,
      rearZ: skapRearZ,
      chrome: aluminum,
      dark,
      chassis,
      amberLight,
    });
    // Side underrun rails between cab & rear drive axle on the rigid truck
    addSideUnderrunRails(tractor, TRACTOR.wheelbase - 0.85, 0.72, aluminum, chassis);

    // Rear drawbar coupling beam & heavy VBG towing jaw at hitchOffset
    tractor.add(box(0.92, 0.22, 0.26, chassis, 0, 0.78, TRACTOR.hitchOffset + 0.14));
    tractor.add(box(0.24, 0.20, 0.30, dark, 0, 0.78, TRACTOR.hitchOffset));
    tractor.add(box(0.08, 0.28, 0.08, chrome, 0, 0.82, TRACTOR.hitchOffset));

    // =========================================================================
    // 2) SWEDISH A-FRAME DOLLY (V-Drawbar + Subframe + Dual Axle + Fifth Wheel!)
    // =========================================================================
    const dLen = DOLLY.drawbarLength;
    const barEndZ = -dLen + 0.58;
    const barStartY = 0.78;
    const barEndY = 0.76;

    // Twin angled A-frame steel drawbar beams converging cleanly to the towing eye at (0, 0.78, 0)
    for (const side of [-1, 1]) {
      const start = new THREE.Vector3(0, barStartY, 0);
      const end = new THREE.Vector3(side * 0.54, barEndY, barEndZ);
      const delta = end.clone().sub(start);
      const beamLen = delta.length();
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, beamLen), chassis);
      beam.position.copy(start).addScaledVector(delta, 0.5);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), delta.clone().normalize());
      beam.castShadow = true;
      dolly.add(beam);
    }
    // Towing eye ring at hitch pin (z = 0) & cross-brace on A-frame
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.025, 8, 16), chrome);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(0, barStartY, 0);
    dolly.add(eye);
    dolly.add(box(0.72, 0.09, 0.10, chassis, 0, barEndY, barEndZ + 0.45));

    // Coiled air/brake hoses running cleanly along top of drawbar
    const redHose = mat(0xc42828, { roughness: 0.55 });
    const yelHose = mat(0xe0a820, { roughness: 0.55 });
    dolly.add(box(0.04, 0.04, dLen * 0.78, redHose, -0.06, barStartY + 0.09, -dLen * 0.42, false));
    dolly.add(box(0.04, 0.04, dLen * 0.78, yelHose, 0.06, barStartY + 0.09, -dLen * 0.42, false));

    // Heavy steel dolly axle subframe & fifth-wheel turntable saddle directly under trailer front!
    dolly.add(box(1.52, 0.22, 1.18, chassis, 0, 0.80, -dLen));
    dolly.add(box(1.96, 0.16, 0.22, chassis, 0, 0.48, -dLen)); // axle beam
    // Fifth-wheel mounting pedestals + circular steel fifth-wheel saddle at y = 1.12 m!
    dolly.add(box(1.12, 0.20, 0.58, dark, 0, 0.98, -dLen));
    const fifthWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.09, 20), dark);
    fifthWheel.position.set(0, 1.12, -dLen);
    dolly.add(fifthWheel);
    const fifthWheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.02, 8, 20), chrome);
    fifthWheelRing.rotation.x = Math.PI / 2;
    fifthWheelRing.position.set(0, 1.16, -dLen);
    dolly.add(fifthWheelRing);

    // Realistic dual-tire dolly wheels (r = 0.46 m -> top at 0.92 m, well clear under 1.18 m trailer deck!)
    const dollyWheelL = wheel(0.46, 0.48, true);
    const dollyWheelR = wheel(0.46, 0.48, true);
    dollyWheelL.position.set(-0.98, 0.46, -dLen);
    dollyWheelR.position.set(0.98, 0.46, -dLen);
    dolly.add(dollyWheelL, dollyWheelR);
    dollyWheels.push(dollyWheelL, dollyWheelR);

    // Sculpted mudguards wrapping neatly over dolly wheels
    for (const side of [-1, 1]) {
      addWheelFender(dolly, side * 0.98, 0.46, -dLen, 0.52, 0.52, dark, true);
    }

    // =========================================================================
    // 3) SEMITRAILER MOUNTED PROPERLY ON TOP OF THE DOLLY FIFTH WHEEL!
    // =========================================================================
    const frontOverhang = dollyTrailerFrontOverhang();
    const rearLen = DOLLY.trailerLength + DOLLY.trailerRearOverhang;
    const dollyTrailerLen = frontOverhang + rearLen;
    const dollyTrailerCenterZ = (frontOverhang - rearLen) * 0.5;
    const trailerDeckY = 1.18; // sits cleanly on top of the 1.12 m dolly fifth wheel!
    const dollyTrailerH = 2.76; // top = 3.94 m, level with the rigid truck skåp!

    trailer.add(
      box(2.50, dollyTrailerH, dollyTrailerLen, trailerPaint, 0, trailerDeckY + dollyTrailerH * 0.5, dollyTrailerCenterZ),
    );
    addReeferUnit(trailer, frontOverhang, trailerDeckY + dollyTrailerH, chrome, dark);
    addCargoBoxHardware(trailer, {
      width: 2.50,
      height: dollyTrailerH,
      length: dollyTrailerLen,
      deckY: trailerDeckY,
      centerZ: dollyTrailerCenterZ,
      frontZ: frontOverhang,
      rearZ: -rearLen,
      chrome: aluminum,
      dark,
      chassis,
      amberLight,
      reverseLights,
      brakeLights,
    });

    // Kingpin collar engaging directly into the dolly's fifth wheel at z = 0
    const kingpin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 14), dark);
    kingpin.position.set(0, 1.12, 0);
    trailer.add(kingpin);

    // Crank-down landing gear legs tucked cleanly behind the dolly clearance zone
    const legZ = -Math.min(2.35, DOLLY.trailerLength * 0.34);
    for (const lx of [-0.78, 0.78]) {
      trailer.add(box(0.11, 0.72, 0.11, dark, lx, 0.72, legZ));
      trailer.add(box(0.20, 0.05, 0.24, chassis, lx, 0.36, legZ));
    }
    trailer.add(box(1.56, 0.06, 0.06, chassis, 0, 0.62, legZ));

    // Side underrun protection bars + pallet box between landing legs and rear trailer axle
    addSideUnderrunRails(trailer, legZ - 0.35, -DOLLY.trailerLength + 0.82, aluminum, chassis);
    if (DOLLY.trailerLength > 4.6) {
      const boxZ = (legZ - DOLLY.trailerLength) * 0.52;
      trailer.add(box(2.18, 0.48, 1.35, dark, 0, 0.80, boxZ));
    }

    // Rear trailer axle (realistic dual tires + curved mudguards!)
    {
      const z = -DOLLY.trailerLength;
      const rl = wheel(0.50, 0.52, true);
      const rr = wheel(0.50, 0.52, true);
      rl.position.set(-1.02, 0.50, z);
      rr.position.set(1.02, 0.50, z);
      trailer.add(rl, rr);
      rollingWheels.push(rl, rr);
      for (const side of [-1, 1]) {
        addWheelFender(trailer, side * 1.02, 0.50, z, 0.56, 0.56, dark, true);
      }
    }
  } else {
    // =========================================================================
    // STANDARD SEMITRAILER OR DRAWBAR TRAILER
    // =========================================================================
    const isDrawbar = TRACTOR.hitchOffset < -0.05;

    if (isDrawbar) {
      // Drawbar coupling on rear of rigid truck
      const skapFrontZ = cabRearZ - 0.22;
      const skapRearZ = -TRACTOR.rearOverhang + 0.12;
      const skapLen = Math.max(2.0, skapFrontZ - skapRearZ);
      const skapCenterZ = (skapFrontZ + skapRearZ) * 0.5;
      const skapDeckY = 1.18;
      const skapH = 2.60;
      tractor.add(box(2.48, skapH, skapLen, trailerBoxMaterials("#dce2e8"), 0, skapDeckY + skapH * 0.5, skapCenterZ));
      addCargoBoxHardware(tractor, {
        width: 2.48,
        height: skapH,
        length: skapLen,
        deckY: skapDeckY,
        centerZ: skapCenterZ,
        frontZ: skapFrontZ,
        rearZ: skapRearZ,
        chrome: aluminum,
        dark,
        chassis,
        amberLight,
      });

      const drawbarLen = Math.abs(TRACTOR.hitchOffset) + 0.45;
      tractor.add(box(0.24, 0.18, 0.28, dark, 0, 0.78, TRACTOR.hitchOffset));
      trailer.add(box(0.16, 0.13, Math.min(1.3, drawbarLen), chassis, 0, 0.78, 0.35));
    } else {
      // Fifth-wheel saddle mounted cleanly on tractor frame at hitchOffset
      tractor.add(box(1.16, 0.18, 0.74, dark, 0, 1.00, TRACTOR.hitchOffset));
      const fifthWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.08, 20), dark);
      fifthWheel.position.set(0, 1.12, TRACTOR.hitchOffset);
      tractor.add(fifthWheel);
    }

    const trailerLen = TRAILER.kingpinToFront + TRAILER.kingpinToRear;
    const trailerCenterZ = -(TRAILER.kingpinToRear - TRAILER.kingpinToFront) * 0.5;
    const trailerDeckY = 1.18;
    const trailerH = isDrawbar ? 2.60 : 2.78;

    trailer.add(
      box(2.50, trailerH, trailerLen, trailerPaint, 0, trailerDeckY + trailerH * 0.5, trailerCenterZ),
    );
    addReeferUnit(trailer, TRAILER.kingpinToFront, trailerDeckY + trailerH, chrome, dark);
    addCargoBoxHardware(trailer, {
      width: 2.50,
      height: trailerH,
      length: trailerLen,
      deckY: trailerDeckY,
      centerZ: trailerCenterZ,
      frontZ: TRAILER.kingpinToFront,
      rearZ: -TRAILER.kingpinToRear,
      chrome: aluminum,
      dark,
      chassis,
      amberLight,
      reverseLights,
      brakeLights,
    });

    // Landing gear legs
    const legZ = -Math.min(2.15, TRAILER.kingpinToAxle * 0.28);
    for (const lx of [-0.78, 0.78]) {
      trailer.add(box(0.11, 0.72, 0.11, rubber, lx, 0.72, legZ));
      trailer.add(box(0.20, 0.05, 0.24, chassis, lx, 0.36, legZ));
    }
    trailer.add(box(1.56, 0.06, 0.06, chassis, 0, 0.62, legZ));

    // Side underrun bars + under-chassis pallet box
    addSideUnderrunRails(trailer, legZ - 0.35, -TRAILER.kingpinToAxle + 0.82, aluminum, chassis);
    if (TRAILER.kingpinToAxle > 4.6) {
      const boxZ = (legZ - TRAILER.kingpinToAxle) * 0.52;
      trailer.add(box(2.18, 0.48, 1.45, dark, 0, 0.80, boxZ));
    }

    // Rear trailer axle (dual tires + curved mudguards)
    {
      const z = -TRAILER.kingpinToAxle;
      const rl = wheel(0.50, 0.52, true);
      const rr = wheel(0.50, 0.52, true);
      rl.position.set(-1.02, 0.50, z);
      rr.position.set(1.02, 0.50, z);
      trailer.add(rl, rr);
      rollingWheels.push(rl, rr);
      for (const side of [-1, 1]) {
        addWheelFender(trailer, side * 1.02, 0.50, z, 0.56, 0.56, dark, true);
      }
    }
  }

  dolly.visible = rigType === "dolly";
  const clean = [cabInterior, ...frontWheels, ...rollingWheels, ...dollyWheels];
  for (const part of [tractor, trailer, dolly]) weather(part, clean, 3.4, 0.6);
  for (const part of [...frontWheels, ...rollingWheels, ...dollyWheels]) dust(part, 0.28);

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
    cabDisplays,
    cabShell,
    windowBlinds,
    merged: false,
    sideMirrors,
    reverseLights,
    brakeLights,
    rigType,
  };
}

export function updateTruckVisual(
  visual: TruckVisual,
  state: RigState,
  distance: number,
  braking: boolean,
  dock: DockStatus | null = null,
  rpm = IDLE_RPM,
): void {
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

  // Steering wheel inside tilted column group: +Z rotation turns top toward -X (driver's RIGHT / clockwise).
  visual.steerWheel.rotation.z = state.steer * 7.5;
  // Front tires: invert yaw so wheels point the same way the truck turns
  // (A / left → counter-clockwise from above; D / right → clockwise).
  for (const w of visual.frontWheels) {
    w.rotation.y = -state.steer;
  }
  const spin = distance / 0.52;
  for (const w of visual.rollingWheels) {
    w.children[0].rotation.x = spin;
  }
  for (const w of visual.dollyWheels) {
    w.children[0].rotation.x = spin;
  }

  const reversing = state.gear === "R" && Math.abs(state.speed) > 0.05;
  for (const light of visual.reverseLights) {
    const material = light.material as THREE.MeshStandardMaterial;
    material.emissiveIntensity = reversing ? 1.45 : 0.15;
  }
  for (const light of visual.brakeLights) {
    const material = light.material as THREE.MeshStandardMaterial;
    material.emissiveIntensity = braking ? 1.65 : 0.3;
  }

  if (visual.cabInterior.visible) {
    visual.cabDisplays.update(state, dock, braking, rpm);
  }
}

/** Join the parts that never move; the truck must have its final materials. */
export function mergeTruckVisual(visual: TruckVisual): void {
  if (visual.merged) return;
  visual.merged = true;
  const { tractor, trailer, dolly, cabInterior, cabShell, sideMirrors, steerWheel, cabDisplays } = visual;
  const wheels = [...visual.frontWheels, ...visual.rollingWheels, ...visual.dollyWheels];
  const lights = [...visual.reverseLights, ...visual.brakeLights];
  const needles = [cabDisplays.speedNeedle, cabDisplays.rpmNeedle].filter((needle) => needle !== null);
  mergeStatic(tractor, [cabInterior, cabShell, sideMirrors, ...wheels, ...lights]);
  mergeStatic(trailer, [...wheels, ...lights]);
  mergeStatic(dolly, [...wheels, ...lights]);
  mergeStatic(cabInterior, [steerWheel, ...needles]);
  mergeStatic(cabShell, visual.windowBlinds);
  mergeStatic(sideMirrors);
  mergeStatic(steerWheel);
  for (const wheel of new Set(wheels)) {
    // The first child is the part that rolls.
    mergeStatic(wheel, [wheel.children[0]]);
    mergeStatic(wheel.children[0]);
  }
}

/** Dispose materials together with the textures they own. */
export function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  for (const item of Array.isArray(material) ? material : [material]) {
    for (const [key, value] of Object.entries(item)) {
      // The reflection map is shared by every truck that gets built.
      if (key !== "envMap" && value instanceof THREE.Texture && !value.userData.shared) value.dispose();
    }
    item.dispose();
  }
}

export function disposeTruckVisual(visual: TruckVisual): void {
  visual.cabDisplays.dispose();
  visual.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      disposeMaterial(obj.material);
    }
  });
}

export function createParkedTrailerMesh(color: number): THREE.Group {
  const group = new THREE.Group();
  const hex = `#${color.toString(16).padStart(6, "0")}`;
  const body = trailerBoxMaterials(hex);
  const dark = mat(0x22262c, { roughness: 0.72 });
  const chassis = mat(0x2a2f36, { metalness: 0.42, roughness: 0.5 });
  const aluminum = mat(0xc4ccd4, { metalness: 0.75, roughness: 0.3 });
  const amber = mat(0xf0a424, { emissive: 0xb8680c, emissiveIntensity: 0.5 });

  const deckY = 1.18;
  const h = 2.76;
  const len = 13.3;
  group.add(box(2.50, h, len, body, 0, deckY + h * 0.5, 0));
  addReeferUnit(group, len * 0.5, deckY + h, aluminum, dark);
  addCargoBoxHardware(group, {
    width: 2.50,
    height: h,
    length: len,
    deckY,
    centerZ: 0,
    frontZ: len * 0.5,
    rearZ: -len * 0.5,
    chrome: aluminum,
    dark,
    chassis,
    amberLight: amber,
  });

  for (const z of [-4.1, -5.45]) {
    const rl = wheel(0.50, 0.50, true);
    const rr = wheel(0.50, 0.50, true);
    rl.position.set(-1.02, 0.50, z);
    rr.position.set(1.02, 0.50, z);
    group.add(rl, rr);
  }
  addSideUnderrunRails(group, 3.8, -3.2, aluminum, chassis);
  for (const lx of [-0.78, 0.78]) {
    group.add(box(0.11, 0.72, 0.11, dark, lx, 0.72, 4.4));
    group.add(box(0.20, 0.05, 0.24, chassis, lx, 0.36, 4.4));
  }
  return group;
}
