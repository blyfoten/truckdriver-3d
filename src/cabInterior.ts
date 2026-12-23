import * as THREE from "three";
import {
  createBlueGlowDecalTexture,
  createCenterSwitchesTexture,
  createCreamTrimTextures,
  createInfotainmentBezelTexture,
  createLeatherTextures,
  createLiveCabDisplays,
  createPhoneScreenTexture,
  createSpeakerGrilleTexture,
  createSteeringEmblemTexture,
  createThumbPodTexture,
  type LiveCabDisplays,
} from "./cabTextures";

export interface CabInteriorBuild {
  group: THREE.Group;
  steerWheel: THREE.Object3D;
  displays: LiveCabDisplays;
}

/**
 * Helper: rounded rectangle THREE.Shape centered at (0, 0).
 */
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

/**
 * Helper: beveled slab facing -Z (front face at z = 0, extrudes into +Z).
 */
function beveledSlab(
  w: number,
  h: number,
  depth: number,
  radius: number,
  bevel: number,
  material: THREE.Material,
): THREE.Mesh {
  const geom = new THREE.ExtrudeGeometry(roundedRectShape(w, h, radius), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  const mesh = new THREE.Mesh(geom, material);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Helper: plane facing the driver (-Z) so canvas text & gauges read left-to-right.
 */
function driverPlane(w: number, h: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.rotation.y = Math.PI;
  return mesh;
}

/**
 * Helper: louvered air vent assembly with satin-chrome outer bezel (facing -Z).
 */
function buildAirVent(
  w: number,
  h: number,
  slatCount: number,
  vertical: boolean,
  chromeMat: THREE.Material,
  darkMat: THREE.Material,
  creamMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  // Outer cream sculpted collar
  const outer = beveledSlab(w + 0.022, h + 0.022, 0.018, 0.014, 0.004, creamMat);
  outer.position.z = 0.002;
  g.add(outer);

  // Satin-chrome bevel bezel
  const bezel = beveledSlab(w + 0.008, h + 0.008, 0.014, 0.01, 0.003, chromeMat);
  bezel.position.z = -0.003;
  g.add(bezel);

  // Deep dark vent recess
  const recess = new THREE.Mesh(new THREE.BoxGeometry(w - 0.008, h - 0.008, 0.016), darkMat);
  recess.position.z = 0.001;
  g.add(recess);

  // Crisp louvers
  const slatMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.42,
    metalness: 0.25,
  });
  for (let i = 0; i < slatCount; i++) {
    const t = (i + 0.5) / slatCount - 0.5;
    const slat = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.014, 0.0045, 0.012),
      slatMat,
    );
    slat.position.set(0, t * (h - 0.018), -0.005);
    slat.rotation.x = 0.22;
    g.add(slat);
  }
  // Vertical center vane & chrome adjuster tab
  const vane = new THREE.Mesh(
    new THREE.BoxGeometry(vertical ? 0.005 : w * 0.06, vertical ? h * 0.72 : h * 0.65, 0.014),
    darkMat,
  );
  vane.position.set(0, 0, -0.006);
  g.add(vane);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.009, 0.008), chromeMat);
  tab.position.set(0, 0, -0.011);
  g.add(tab);

  return g;
}

/**
 * Builds the luxury two-tone Scania Next Gen S/R cab interior.
 *
 * Coordinate space (tractor local):
 *   +X = driver's LEFT (screen-left when looking toward +Z)
 *   -X = passenger's RIGHT (screen-right)
 *   +Y = UP
 *   +Z = FORWARD (windshield)
 *   -Z = BACKWARD (toward camera at y=2.26, z=cabZ-0.34)
 */
export function buildScaniaCabInterior(cabZ: number): CabInteriorBuild {
  const group = new THREE.Group();
  const displays = createLiveCabDisplays();

  // --- LUXURY TWO-TONE MATERIALS ---
  const leatherStitched = createLeatherTextures("#5b3f35", true, 3, 1);
  const leatherPlain = createLeatherTextures("#563b32", false, 2, 2);
  const leatherDark = createLeatherTextures("#3f2a23", false, 2, 2);
  const creamTex = createCreamTrimTextures();
  const speakerTex = createSpeakerGrilleTexture();
  const switchesTex = createCenterSwitchesTexture();
  const infoBezelTex = createInfotainmentBezelTexture();

  const brownLeatherStitched = new THREE.MeshStandardMaterial({
    map: leatherStitched.map,
    bumpMap: leatherStitched.bumpMap,
    bumpScale: 0.0045,
    roughness: 0.62,
    metalness: 0.05,
  });

  const brownLeather = new THREE.MeshStandardMaterial({
    map: leatherPlain.map,
    bumpMap: leatherPlain.bumpMap,
    bumpScale: 0.0038,
    roughness: 0.64,
    metalness: 0.05,
  });

  const darkLeather = new THREE.MeshStandardMaterial({
    map: leatherDark.map,
    bumpMap: leatherDark.bumpMap,
    bumpScale: 0.003,
    roughness: 0.5,
    metalness: 0.08,
  });

  const creamTrim = new THREE.MeshStandardMaterial({
    map: creamTex.map,
    bumpMap: creamTex.bumpMap,
    bumpScale: 0.002,
    roughness: 0.56,
    metalness: 0.04,
  });

  const creamWarm = new THREE.MeshStandardMaterial({
    color: 0xd4c4aa,
    bumpMap: creamTex.bumpMap,
    bumpScale: 0.0018,
    roughness: 0.6,
    metalness: 0.04,
  });

  const darkCharcoal = new THREE.MeshStandardMaterial({
    color: 0x191d23,
    roughness: 0.45,
    metalness: 0.14,
  });

  const pianoBlack = new THREE.MeshStandardMaterial({
    color: 0x0e1116,
    roughness: 0.22,
    metalness: 0.22,
  });

  const satinChrome = new THREE.MeshStandardMaterial({
    color: 0xd8dfe6,
    metalness: 0.86,
    roughness: 0.22,
  });

  const brightChrome = new THREE.MeshStandardMaterial({
    color: 0xeef3f8,
    metalness: 0.94,
    roughness: 0.1,
  });

  const woodTrim = new THREE.MeshStandardMaterial({
    color: 0x3b2218,
    roughness: 0.24,
    metalness: 0.12,
  });

  const speakerMat = new THREE.MeshStandardMaterial({
    map: speakerTex.map,
    emissive: 0x4488ff,
    emissiveMap: speakerTex.emissiveMap,
    emissiveIntensity: 1.05,
    roughness: 0.5,
    metalness: 0.2,
  });

  const floorCarpet = new THREE.MeshStandardMaterial({
    color: 0x26211e,
    roughness: 0.94,
    metalness: 0.02,
  });

  // =========================================================================
  // 1. CAB SHELL ENCLOSURE (Floor, Rear Bulkhead, Ceiling, Overhead Header)
  // =========================================================================
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.06, 2.05), floorCarpet);
  floor.position.set(0, 1.36, cabZ - 0.05);
  group.add(floor);

  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(2.44, 1.72, 0.08), brownLeather);
  rearWall.position.set(0, 2.22, cabZ - 1.04);
  group.add(rearWall);

  // Full roof headliner extending backward above camera
  const headliner = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.06, 1.72), brownLeather);
  headliner.position.set(0, 2.94, cabZ - 0.18);
  group.add(headliner);

  // Sculpted chocolate-brown leather overhead header console across top of windshield
  const headerBeam = beveledSlab(2.34, 0.30, 0.24, 0.02, 0.012, brownLeatherStitched);
  headerBeam.position.set(0, 2.81, cabZ + 0.58);
  group.add(headerBeam);

  // Subtle dark rubber windshield top gasket
  const topGasket = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.025, 0.04), darkCharcoal);
  topGasket.position.set(0, 2.665, cabZ + 0.69);
  group.add(topGasket);

  // Dark tinted translucent sun-visor band across upper windshield
  const sunVisorMat = new THREE.MeshPhysicalMaterial({
    color: 0x162432,
    transparent: true,
    opacity: 0.56,
    roughness: 0.12,
    metalness: 0.15,
    depthWrite: false,
  });
  const sunVisor = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.085, 0.012), sunVisorMat);
  sunVisor.position.set(0, 2.625, cabZ + 0.72);
  group.add(sunVisor);

  // Subtle exterior sunvisor wing tips visible at upper corners
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.02), darkCharcoal);
    wing.position.set(side * 0.86, 2.64, cabZ + 0.84);
    group.add(wing);
  }

  // Top-right Exterior Front/Curb Convex Mirror hanging outside upper windshield (signature photo detail!)
  const curbMirrorGroup = new THREE.Group();
  const curbArmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 2.75, cabZ + 0.80),
    new THREE.Vector3(-0.61, 2.66, cabZ + 0.87),
    new THREE.Vector3(-0.56, 2.61, cabZ + 0.88),
  ]);
  const curbArm = new THREE.Mesh(
    new THREE.TubeGeometry(curbArmCurve, 12, 0.012, 10, false),
    darkCharcoal,
  );
  curbMirrorGroup.add(curbArm);

  // Convex chrome-silver mirror glass facing the driver (-Z) inside a solid aerodynamic dark housing
  const curbPivot = new THREE.Group();
  curbPivot.position.set(-0.55, 2.59, cabZ + 0.89);
  curbPivot.rotation.set(0.26, 0.28, -0.14);

  const curbShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.082, 22, 16),
    darkCharcoal,
  );
  curbShell.scale.set(1.24, 0.82, 0.46);
  curbShell.position.z = 0.012;
  curbPivot.add(curbShell);

  const curbGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.075, 28),
    brightChrome,
  );
  curbGlass.scale.set(1.22, 0.78, 1);
  curbGlass.rotation.y = Math.PI;
  curbGlass.position.z = -0.028;
  curbPivot.add(curbGlass);

  const curbBezel = new THREE.Mesh(
    new THREE.TorusGeometry(0.077, 0.006, 10, 28),
    darkCharcoal,
  );
  curbBezel.scale.set(1.22, 0.79, 1);
  curbBezel.position.z = -0.025;
  curbPivot.add(curbBezel);

  curbMirrorGroup.add(curbPivot);
  group.add(curbMirrorGroup);

  // =========================================================================
  // 2. SLOPED A-PILLARS + METALLIC GRAB HANDLES + WINDSHIELD WIPER
  // =========================================================================
  for (const side of [-1, 1]) {
    // Sloped brown-leather A-pillar from lower corner (x=±1.14, y=1.66) to roof (x=±1.00, y=2.78)
    const pStart = new THREE.Vector3(side * 1.14, 1.66, cabZ + 0.50);
    const pEnd = new THREE.Vector3(side * 1.00, 2.78, cabZ + 0.68);
    const pMid = pStart.clone().add(pEnd).multiplyScalar(0.5);
    const pDir = pEnd.clone().sub(pStart);
    const pLen = pDir.length();

    const pillarGroup = new THREE.Group();
    pillarGroup.position.copy(pMid);
    pillarGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pDir.clone().normalize());

    // Sculpted brown-leather pillar body
    const pillarCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.052, pLen, 12),
      brownLeather,
    );
    pillarCore.scale.set(0.95, 1, 1.25);
    pillarGroup.add(pillarCore);

    // Dark outer rubber windshield frame gasket on outer-front edge
    const gasket = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, pLen, 0.032),
      darkCharcoal,
    );
    gasket.position.set(side * 0.038, 0, 0.036);
    pillarGroup.add(gasket);

    // Secondary slim outer side-window pillar frame (like Scania quarter window trim)
    const sideFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, pLen, 0.04),
      darkCharcoal,
    );
    sideFrame.position.set(side * 0.072, 0, -0.02);
    pillarGroup.add(sideFrame);

    // Curved ergonomic metallic & dark-grip interior Grab Handle on lower-inner A-pillar (clear of mirrors!)
    const hSign = -side; // points inward toward cabin
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hSign * 0.036, -0.38, -0.02),
      new THREE.Vector3(hSign * 0.070, -0.30, -0.045),
      new THREE.Vector3(hSign * 0.075, -0.17, -0.050),
      new THREE.Vector3(hSign * 0.070, -0.04, -0.045),
      new THREE.Vector3(hSign * 0.036, 0.04, -0.02),
    ]);
    const handleSilver = new THREE.Mesh(
      new THREE.TubeGeometry(handleCurve, 18, 0.011, 10, false),
      satinChrome,
    );
    pillarGroup.add(handleSilver);

    // Dark rubberized grip sleeve on the middle portion of the grab handle
    const gripCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hSign * 0.069, -0.28, -0.045),
      new THREE.Vector3(hSign * 0.076, -0.17, -0.051),
      new THREE.Vector3(hSign * 0.069, -0.06, -0.045),
    ]);
    const handleGrip = new THREE.Mesh(
      new THREE.TubeGeometry(gripCurve, 14, 0.0135, 10, false),
      darkCharcoal,
    );
    pillarGroup.add(handleGrip);

    // End mounting collars
    for (const hy of [-0.38, 0.04]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.024, 10), darkCharcoal);
      collar.rotation.z = Math.PI / 2;
      collar.position.set(hSign * 0.04, hy, -0.022);
      pillarGroup.add(collar);
    }

    group.add(pillarGroup);

    // Subtle tinted side window glass extending backward from A-pillar
    const sideGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.96, 1.25),
      new THREE.MeshPhysicalMaterial({
        color: 0xa4c6dc,
        transparent: true,
        opacity: 0.12,
        roughness: 0.06,
        metalness: 0.1,
        depthWrite: false,
      }),
    );
    sideGlass.position.set(side * 1.17, 2.24, cabZ - 0.12);
    group.add(sideGlass);

    // Upper side roof rail above side window
    const roofRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.55), brownLeather);
    roofRail.position.set(side * 1.12, 2.86, cabZ - 0.14);
    group.add(roofRail);
  }

  // Windshield lower dark cowl & wiper resting on passenger side
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.045, 0.12), darkCharcoal);
  cowl.position.set(0, 1.94, cabZ + 0.78);
  group.add(cowl);

  // Curved resting windshield wiper blade on the right (passenger) side
  const wiperCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, 1.975, cabZ + 0.76),
    new THREE.Vector3(-0.46, 1.99, cabZ + 0.77),
    new THREE.Vector3(-0.80, 1.978, cabZ + 0.76),
  ]);
  const wiperBlade = new THREE.Mesh(
    new THREE.TubeGeometry(wiperCurve, 14, 0.0065, 8, false),
    pianoBlack,
  );
  group.add(wiperBlade);
  const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.012, 0.012), darkCharcoal);
  wiperArm.position.set(-0.34, 1.97, cabZ + 0.765);
  wiperArm.rotation.z = 0.05;
  group.add(wiperArm);

  // Small sleek dash-mounted toll/telematics pod (just like in the photo, kept low!)
  const tollPod = new THREE.Group();
  tollPod.position.set(0.14, 2.085, cabZ + 0.65);
  tollPod.rotation.y = -0.14;
  const tollBody = beveledSlab(0.095, 0.085, 0.045, 0.022, 0.006, darkCharcoal);
  tollPod.add(tollBody);
  const tollScreen = driverPlane(
    0.058,
    0.026,
    new THREE.MeshStandardMaterial({
      color: 0xff8a2a,
      emissive: 0xff7018,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );
  tollScreen.position.set(0, 0.006, -0.007);
  tollPod.add(tollScreen);
  const tollStand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.04, 10), darkCharcoal);
  tollStand.position.set(0, -0.055, 0.02);
  tollPod.add(tollStand);
  group.add(tollPod);

  // =========================================================================
  // 3. DRIVER COCKPIT — INSTRUMENT BINNACLE & LEFT AIR VENT
  // =========================================================================
  const binnacleGroup = new THREE.Group();
  binnacleGroup.position.set(0.54, 1.95, cabZ + 0.50);

  // Curved stitched chocolate-brown leather top hood over cluster & left vent
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(-0.34, 0.05);
  hoodShape.quadraticCurveTo(-0.31, 0.135, -0.18, 0.145);
  hoodShape.lineTo(0.24, 0.142);
  hoodShape.quadraticCurveTo(0.36, 0.135, 0.42, 0.08);
  hoodShape.lineTo(0.42, 0.045);
  hoodShape.quadraticCurveTo(0.34, 0.095, 0.23, 0.105);
  hoodShape.lineTo(-0.18, 0.108);
  hoodShape.quadraticCurveTo(-0.28, 0.098, -0.31, 0.04);
  hoodShape.closePath();
  const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  const hoodMesh = new THREE.Mesh(hoodGeo, brownLeatherStitched);
  hoodMesh.position.set(0, 0.022, -0.02);
  binnacleGroup.add(hoodMesh);

  // Deep leather dashboard deck behind hood toward windshield
  const driverDeck = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.045, 0.34), brownLeatherStitched);
  driverDeck.position.set(0.08, 0.105, 0.19);
  driverDeck.rotation.x = 0.06;
  binnacleGroup.add(driverDeck);

  // Sculpted cream fascia surround framing the instrument cluster + left vent (recessed behind display plane!)
  const clusterSurround = beveledSlab(0.76, 0.24, 0.06, 0.026, 0.008, creamTrim);
  clusterSurround.position.set(0.06, -0.01, 0.014);
  binnacleGroup.add(clusterSurround);

  // Recessed dark binnacle cavity
  const clusterCavity = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.196, 0.02), pianoBlack);
  clusterCavity.position.set(-0.02, -0.014, 0.008);
  binnacleGroup.add(clusterCavity);

  // Satin-chrome sculpted trim frame around the instrument cluster opening
  const clusterTrimTop = new THREE.Mesh(new THREE.BoxGeometry(0.465, 0.008, 0.012), satinChrome);
  clusterTrimTop.position.set(-0.02, 0.084, -0.002);
  const clusterTrimBot = new THREE.Mesh(new THREE.BoxGeometry(0.465, 0.008, 0.012), satinChrome);
  clusterTrimBot.position.set(-0.02, -0.112, -0.002);
  binnacleGroup.add(clusterTrimTop, clusterTrimBot);

  // LIVE Instrument Cluster Display Plane (proud of surround front face at z=-0.005 so zero clipping!)
  const clusterMat = new THREE.MeshStandardMaterial({
    map: displays.clusterTexture,
    emissive: 0xffffff,
    emissiveMap: displays.clusterTexture,
    emissiveIntensity: 0.94,
    roughness: 0.16,
    metalness: 0.08,
  });
  const clusterScreen = driverPlane(0.44, 0.188, clusterMat);
  clusterScreen.position.set(-0.02, -0.014, -0.005);
  binnacleGroup.add(clusterScreen);

  // 3D satin-chrome gauge bezel rings aligned exactly with canvas dial centers (206/1024 and 818/1024)
  for (const dx of [-0.02 + 0.1315, -0.02 - 0.1315]) {
    const dialBezel = new THREE.Mesh(new THREE.TorusGeometry(0.0725, 0.0038, 10, 32), satinChrome);
    dialBezel.position.set(dx, -0.017, -0.008);
    binnacleGroup.add(dialBezel);
  }

  // Left vertical louvered air vent (to the driver's left of the cluster, +X!)
  const leftVent = buildAirVent(0.095, 0.145, 6, true, satinChrome, darkCharcoal, creamTrim);
  leftVent.position.set(0.32, -0.005, -0.004);
  leftVent.rotation.y = 0.12;
  binnacleGroup.add(leftVent);

  // Lower driver knee bolster & steering column dash skirt (cream + lower dark trim)
  const driverSkirt = beveledSlab(0.84, 0.24, 0.14, 0.02, 0.008, creamWarm);
  driverSkirt.position.set(0.06, -0.22, 0.04);
  binnacleGroup.add(driverSkirt);

  // Subtle left-of-center-stack rocker switch pods (between steering column and center stack)
  const subSwitchPanel = beveledSlab(0.16, 0.11, 0.02, 0.008, 0.003, darkCharcoal);
  subSwitchPanel.position.set(-0.28, -0.185, -0.015);
  binnacleGroup.add(subSwitchPanel);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.036, 0.012), pianoBlack);
      sw.position.set(-0.335 + col * 0.036, -0.162 - row * 0.046, -0.022);
      binnacleGroup.add(sw);
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.005, 0.004),
        new THREE.MeshBasicMaterial({ color: row === 0 && col === 0 ? 0xff7040 : 0x90c8f0 }),
      );
      led.position.set(-0.335 + col * 0.036, -0.151 - row * 0.046, -0.029);
      binnacleGroup.add(led);
    }
  }

  group.add(binnacleGroup);

  // =========================================================================
  // 4. ANGLED WRAP-AROUND CENTER STACK (Scania Signature Cockpit!)
  // =========================================================================
  const centerStack = new THREE.Group();
  centerStack.position.set(0.08, 1.85, cabZ + 0.44);
  // Negative Y rotation angles the -Z front face ergonomically toward the driver (+X)!
  centerStack.rotation.y = -0.23;

  // Main sculpted cream/sand center stack fascia with rounded bevels
  const stackBody = beveledSlab(0.46, 0.34, 0.14, 0.028, 0.01, creamTrim);
  stackBody.position.set(0, 0, 0);
  centerStack.add(stackBody);

  // Stitched chocolate-brown leather cap sweeping cleanly over top of the center stack
  const stackCap = beveledSlab(0.48, 0.046, 0.24, 0.018, 0.008, brownLeatherStitched);
  stackCap.position.set(0.005, 0.182, -0.012);
  stackCap.rotation.z = 0.085; // slopes gently downward toward passenger side (-X), exact Scania profile!
  centerStack.add(stackCap);

  // Parking Brake Lever & upper-left mini switch cluster (left side of center stack: +X!)
  const brakeRecess = beveledSlab(0.072, 0.135, 0.016, 0.008, 0.002, darkCharcoal);
  brakeRecess.position.set(0.168, 0.068, -0.008);
  centerStack.add(brakeRecess);

  // Chunky ergonomic Scania parking brake handle sticking out cleanly toward driver
  const brakeStem = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.052, 0.036), darkCharcoal);
  brakeStem.position.set(0.158, 0.062, -0.028);
  brakeStem.rotation.x = 0.25;
  centerStack.add(brakeStem);
  const brakeGrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.026, 0.028), brownLeather);
  brakeGrip.position.set(0.158, 0.042, -0.045);
  centerStack.add(brakeGrip);
  const brakeStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.005, 0.004),
    new THREE.MeshBasicMaterial({ color: 0xe84838 }),
  );
  brakeStripe.position.set(0.158, 0.042, -0.06);
  centerStack.add(brakeStripe);

  // LIVE Infotainment / Navigation & Dock-Assist Touchscreen (center-upper)
  const infoFrame = beveledSlab(0.245, 0.145, 0.016, 0.01, 0.003, pianoBlack);
  infoFrame.position.set(0.008, 0.068, -0.009);
  centerStack.add(infoFrame);

  const navMat = new THREE.MeshStandardMaterial({
    map: displays.navTexture,
    emissive: 0xffffff,
    emissiveMap: displays.navTexture,
    emissiveIntensity: 0.85,
    roughness: 0.15,
    metalness: 0.08,
  });
  const navScreen = driverPlane(0.156, 0.118, navMat);
  navScreen.position.set(0.008, 0.072, -0.014);
  centerStack.add(navScreen);

  // Left & Right infotainment tactile button strips + chrome rotary knobs
  const bezelMat = new THREE.MeshStandardMaterial({
    map: infoBezelTex.map,
    emissive: 0xffffff,
    emissiveMap: infoBezelTex.emissiveMap,
    emissiveIntensity: 0.75,
    roughness: 0.4,
  });
  const infoLeftBtns = driverPlane(0.038, 0.125, bezelMat);
  infoLeftBtns.position.set(0.106, 0.068, -0.014);
  const infoRightBtns = driverPlane(0.038, 0.125, bezelMat);
  infoRightBtns.position.set(-0.09, 0.068, -0.014);
  centerStack.add(infoLeftBtns, infoRightBtns);

  for (const kx of [0.106, -0.09]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.014, 16), darkCharcoal);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, 0.022, -0.018);
    const kRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0018, 8, 18), satinChrome);
    kRing.position.set(kx, 0.022, -0.023);
    centerStack.add(knob, kRing);
  }

  // Right vertical louvered air vent on the far-right edge of the angled center stack (-X!)
  const centerVent = buildAirVent(0.078, 0.148, 6, true, satinChrome, darkCharcoal, creamTrim);
  centerVent.position.set(-0.168, 0.056, -0.008);
  centerStack.add(centerVent);

  // Lower Center Stack: HVAC Climate Control + 2 rows of 8 backlit Scania switches!
  const lowerBankMat = new THREE.MeshStandardMaterial({
    map: switchesTex.map,
    emissive: 0xffffff,
    emissiveMap: switchesTex.emissiveMap,
    emissiveIntensity: 0.85,
    roughness: 0.38,
    metalness: 0.15,
  });
  const lowerBankBezel = beveledSlab(0.32, 0.145, 0.014, 0.01, 0.003, darkCharcoal);
  lowerBankBezel.position.set(0.03, -0.088, -0.008);
  centerStack.add(lowerBankBezel);

  const lowerBankFace = driverPlane(0.305, 0.134, lowerBankMat);
  lowerBankFace.position.set(0.03, -0.088, -0.014);
  centerStack.add(lowerBankFace);

  // 3D protruding HVAC rotary dials for tactile depth
  for (const hx of [0.132, 0.03, -0.072]) {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.012, 16), darkCharcoal);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(hx, -0.044, -0.018);
    const dRing = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0018, 8, 18), satinChrome);
    dRing.position.set(hx, -0.044, -0.023);
    centerStack.add(dial, dRing);
  }

  // Small dark cubby pocket on lower-right corner of center stack
  const miniCubby = beveledSlab(0.068, 0.068, 0.018, 0.008, 0.002, pianoBlack);
  miniCubby.position.set(-0.168, -0.098, -0.006);
  centerStack.add(miniCubby);

  group.add(centerStack);

  // =========================================================================
  // 5. LOWER CENTER CONSOLE / TUNNEL TABLE + CUPHOLDERS + BLUE LED CUBBY
  // =========================================================================
  const tunnelGroup = new THREE.Group();
  tunnelGroup.position.set(-0.08, 1.59, cabZ + 0.34);

  // Sculpted cream base pedestal & angled cupholder/phone tray on driver side (+X)
  const trayShape = new THREE.Shape();
  trayShape.moveTo(-0.28, -0.14);
  trayShape.lineTo(0.24, -0.14);
  trayShape.quadraticCurveTo(0.30, -0.14, 0.30, -0.08);
  trayShape.lineTo(0.26, 0.12);
  trayShape.quadraticCurveTo(0.24, 0.17, 0.16, 0.17);
  trayShape.lineTo(-0.22, 0.17);
  trayShape.quadraticCurveTo(-0.29, 0.17, -0.30, 0.10);
  trayShape.lineTo(-0.30, -0.08);
  trayShape.quadraticCurveTo(-0.30, -0.14, -0.28, -0.14);

  const tableBaseGeo = new THREE.ExtrudeGeometry(trayShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
  });
  const tableBase = new THREE.Mesh(tableBaseGeo, creamTrim);
  tableBase.rotation.x = Math.PI / 2;
  tableBase.position.set(0, 0.03, 0);
  tunnelGroup.add(tableBase);

  // Chocolate-brown stitched leather inset top on the right half of the center tunnel table
  const leatherTopShape = roundedRectShape(0.30, 0.25, 0.032);
  const leatherTopGeo = new THREE.ExtrudeGeometry(leatherTopShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  const leatherTop = new THREE.Mesh(leatherTopGeo, brownLeatherStitched);
  leatherTop.rotation.x = Math.PI / 2;
  leatherTop.position.set(-0.11, 0.044, -0.01);
  tunnelGroup.add(leatherTop);

  // Passenger-side corner cupholder recess on the center table
  for (const [cx, cz, r] of [
    [-0.22, 0.08, 0.034],
    [0.10, -0.03, 0.033],
    [0.18, -0.05, 0.032],
  ] as const) {
    const cupWell = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.88, 0.036, 18), pianoBlack);
    cupWell.position.set(cx, 0.036, cz);
    const cupRing = new THREE.Mesh(new THREE.TorusGeometry(r + 0.002, 0.0035, 8, 20), satinChrome);
    cupRing.rotation.x = Math.PI / 2;
    cupRing.position.set(cx, 0.052, cz);
    tunnelGroup.add(cupWell, cupRing);
  }

  // Blue ambient-lit smartphone resting neatly inside the angled lower cubby!
  const phoneTray = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.022, 0.095), pianoBlack);
  phoneTray.position.set(0.16, 0.044, 0.065);
  phoneTray.rotation.y = -0.22;
  tunnelGroup.add(phoneTray);

  const phoneTex = createPhoneScreenTexture();
  const phoneGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.112, 0.066),
    new THREE.MeshStandardMaterial({
      map: phoneTex,
      emissive: 0xffffff,
      emissiveMap: phoneTex,
      emissiveIntensity: 0.9,
      roughness: 0.15,
    }),
  );
  phoneGlow.rotation.x = -Math.PI / 2;
  phoneGlow.rotation.z = 0.22;
  phoneGlow.position.set(0.16, 0.056, 0.065);
  tunnelGroup.add(phoneGlow);

  // Subtle decorative scent bottle on rear corner of table (charming detail from photo!)
  const bottleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.044, 14), woodTrim);
  bottleBody.position.set(-0.04, 0.065, 0.11);
  const bottleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.016, 12), darkCharcoal);
  bottleCap.position.set(-0.04, 0.094, 0.11);
  tunnelGroup.add(bottleBody, bottleCap);

  // Under-table support pedestal down to floor
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.28), darkLeather);
  pedestal.position.set(0.02, -0.15, 0.04);
  tunnelGroup.add(pedestal);

  // Soft diffused blue ambient LED glow pool on the passenger footwell carpet (no harsh edges!)
  const glowDecalTex = createBlueGlowDecalTexture();
  const footwellGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82, 0.56),
    new THREE.MeshBasicMaterial({
      map: glowDecalTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  footwellGlow.rotation.x = -Math.PI / 2;
  footwellGlow.position.set(-0.44, -0.195, 0.10);
  tunnelGroup.add(footwellGlow);

  group.add(tunnelGroup);

  // =========================================================================
  // 6. PASSENGER SIDE DASHBOARD (Sweeping Stitched Leather + Cream Inlay)
  // =========================================================================
  const passGroup = new THREE.Group();
  passGroup.position.set(-0.62, 1.82, cabZ + 0.56);

  // Upper stitched chocolate-brown leather deck (drops cleanly below center stack!)
  const passUpperDeck = beveledSlab(1.04, 0.072, 0.30, 0.018, 0.008, brownLeatherStitched);
  passUpperDeck.position.set(0, 0.105, 0.01);
  passGroup.add(passUpperDeck);

  // Subtle dark leather seam groove along front leather edge
  const seamGroove = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.005, 0.005), darkLeather);
  seamGroove.position.set(0, 0.086, -0.001);
  passGroup.add(seamGroove);

  // Sculpted cream/sand horizontal fascia panel (middle strip)
  const passCreamFascia = beveledSlab(0.96, 0.115, 0.09, 0.02, 0.007, creamTrim);
  passCreamFascia.position.set(-0.02, 0.01, 0.015);
  passGroup.add(passCreamFascia);

  // Recessed folding passenger table / glovebox drawer panel in the middle of the cream fascia
  const gloveDoor = beveledSlab(0.44, 0.082, 0.014, 0.01, 0.003, creamWarm);
  gloveDoor.position.set(-0.02, 0.012, 0.002);
  passGroup.add(gloveDoor);

  // Sleek dark + satin-chrome latch handle in the center of the passenger glovebox
  const gloveLatch = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.02, 0.012), darkCharcoal);
  gloveLatch.position.set(-0.02, 0.022, -0.003);
  const gloveLatchTrim = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.006, 0.008), satinChrome);
  gloveLatchTrim.position.set(-0.02, 0.032, -0.004);
  passGroup.add(gloveLatch, gloveLatchTrim);

  // Two horizontal slatted air vents with satin-chrome surrounds on left & right of passenger panel!
  const passVentL = buildAirVent(0.115, 0.068, 4, false, satinChrome, darkCharcoal, creamTrim);
  passVentL.position.set(0.32, 0.012, 0.002);
  const passVentR = buildAirVent(0.115, 0.068, 4, false, satinChrome, darkCharcoal, creamTrim);
  passVentR.position.set(-0.36, 0.012, 0.002);
  passGroup.add(passVentL, passVentR);

  // Lower chocolate-brown leather dashboard trim below cream fascia
  const passLower = beveledSlab(1.02, 0.105, 0.14, 0.018, 0.008, brownLeather);
  passLower.position.set(0, -0.095, 0.025);
  passGroup.add(passLower);

  // Deep passenger footwell backing panel & closed right kick panel (zero background gaps!)
  const passFirewall = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.44, 0.08), darkLeather);
  passFirewall.position.set(-0.04, -0.28, 0.14);
  passGroup.add(passFirewall);
  const rightKick = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.42), darkLeather);
  rightKick.position.set(-0.52, -0.24, -0.04);
  passGroup.add(rightKick);

  group.add(passGroup);

  // =========================================================================
  // 7. LEFT & RIGHT LUXURY DOOR CARDS + BLUE-LIT HONEYCOMB SPEAKERS
  // =========================================================================
  for (const side of [-1, 1]) {
    const door = new THREE.Group();
    door.position.set(side * 1.12, 1.66, cabZ + 0.24);

    // Upper chocolate-brown stitched leather door window sill
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.96), brownLeatherStitched);
    sill.position.set(0, 0.16, 0);
    door.add(sill);

    // Window & mirror electric switch cluster inset on top of door sill
    const winPod = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.016, 0.18), darkCharcoal);
    winPod.position.set(-side * 0.025, 0.212, 0.14);
    door.add(winPod);
    for (let k = 0; k < 4; k++) {
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.024), satinChrome);
      btn.position.set(-side * 0.025, 0.218, 0.08 + k * 0.036);
      door.add(btn);
    }

    // Cream sculpted middle & lower door panel
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.96), creamTrim);
    doorPanel.position.set(side * 0.02, -0.08, 0);
    door.add(doorPanel);

    // Sculpted diagonal chocolate-brown leather door armrest / pull handle
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-side * 0.05, 0.11, 0.28),
      new THREE.Vector3(-side * 0.075, 0.04, 0.08),
      new THREE.Vector3(-side * 0.068, -0.01, -0.22),
    ]);
    const armrest = new THREE.Mesh(
      new THREE.TubeGeometry(armCurve, 16, 0.032, 10, false),
      brownLeather,
    );
    door.add(armrest);

    // Satin-chrome interior door release handle
    const releaseHandle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.026, 0.095), satinChrome);
    releaseHandle.position.set(-side * 0.05, 0.10, 0.26);
    door.add(releaseHandle);

    // Hexagonal Honeycomb Speaker Grille with glowing blue LED accent!
    // Angled slightly toward the cabin so it reads vividly in bottom-left & bottom-right corners!
    const speakerHolder = new THREE.Group();
    speakerHolder.position.set(-side * 0.048, -0.03, 0.28);
    // Face inward toward the camera
    speakerHolder.rotation.y = side > 0 ? Math.PI * 0.62 : -Math.PI * 0.62;
    const spkBezel = beveledSlab(0.185, 0.145, 0.016, 0.018, 0.004, creamWarm);
    speakerHolder.add(spkBezel);
    const spkGrille = driverPlane(0.165, 0.125, speakerMat);
    spkGrille.position.z = -0.004;
    speakerHolder.add(spkGrille);
    door.add(speakerHolder);

    group.add(door);
  }

  // =========================================================================
  // 8. SCULPTED SCANIA LUXURY STEERING WHEEL (Hero Foreground Element!)
  // =========================================================================
  const steerColumnGroup = new THREE.Group();
  steerColumnGroup.position.set(0.56, 1.90, cabZ + 0.26);
  // Positive rotation.x tilts top forward (+Z) and bottom toward driver's lap (-Z)
  steerColumnGroup.rotation.x = 0.42;
  group.add(steerColumnGroup);

  // Stationary steering column shroud going into dashboard (+Z)
  const columnShroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.068, 0.28, 16),
    darkCharcoal,
  );
  columnShroud.rotation.x = Math.PI / 2;
  columnShroud.position.set(0, -0.005, 0.15);
  steerColumnGroup.add(columnShroud);

  // Left indicator/wiper stalk (+X) & Right Opticruise/retarder stalk (-X)
  for (const sSide of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.14, 10), darkCharcoal);
    stalk.rotation.z = Math.PI / 2;
    stalk.position.set(sSide * 0.105, 0.025, 0.068);
    stalk.rotation.y = -sSide * 0.22;
    steerColumnGroup.add(stalk);

    const stalkTip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.011, 0.036, 10), darkCharcoal);
    stalkTip.rotation.z = Math.PI / 2;
    stalkTip.position.set(sSide * 0.165, 0.025, 0.054);
    stalkTip.rotation.y = -sSide * 0.22;
    steerColumnGroup.add(stalkTip);

    const tipRing = new THREE.Mesh(new THREE.TorusGeometry(0.0115, 0.0018, 6, 14), satinChrome);
    tipRing.rotation.y = Math.PI / 2;
    tipRing.position.set(sSide * 0.152, 0.025, 0.058);
    steerColumnGroup.add(tipRing);
  }

  // Rotating Steering Wheel Group (spins cleanly around local Z!)
  const steerWheel = new THREE.Group();
  steerColumnGroup.add(steerWheel);

  const wheelRadius = 0.175;
  // Thick luxury chocolate-brown leather outer rim
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(wheelRadius, 0.0195, 16, 48),
    brownLeather,
  );
  steerWheel.add(rim);

  // Subtle ergonomic 10-and-2 thumb bolsters along upper-left & upper-right rim
  for (const angle of [Math.PI * 0.22, Math.PI * 0.78]) {
    const bolster = new THREE.Mesh(
      new THREE.TorusGeometry(wheelRadius, 0.0225, 12, 16, Math.PI * 0.16),
      darkLeather,
    );
    bolster.rotation.z = angle - Math.PI * 0.08;
    steerWheel.add(bolster);
  }

  // Inner satin-chrome accent ring along bottom arc of the rim
  const lowerRimTrim = new THREE.Mesh(
    new THREE.TorusGeometry(wheelRadius - 0.017, 0.0035, 8, 24, Math.PI * 0.44),
    satinChrome,
  );
  lowerRimTrim.rotation.z = Math.PI * 1.28;
  steerWheel.add(lowerRimTrim);

  // Sculpted cream trapezoidal airbag center hub (exact Scania Next Gen shape!)
  const hubShape = new THREE.Shape();
  hubShape.moveTo(-0.072, 0.048);
  hubShape.quadraticCurveTo(0, 0.068, 0.072, 0.048);
  hubShape.quadraticCurveTo(0.088, 0.036, 0.080, -0.018);
  hubShape.quadraticCurveTo(0.066, -0.074, 0.038, -0.086);
  hubShape.quadraticCurveTo(0, -0.094, -0.038, -0.086);
  hubShape.quadraticCurveTo(-0.066, -0.074, -0.080, -0.018);
  hubShape.quadraticCurveTo(-0.088, 0.036, -0.072, 0.048);

  const hubGeo = new THREE.ExtrudeGeometry(hubShape, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 4,
    curveSegments: 12,
  });
  const hubPad = new THREE.Mesh(hubGeo, creamTrim);
  hubPad.position.set(0, -0.006, -0.024);
  steerWheel.add(hubPad);

  // Rear dark hub backing connecting wheel to steering shaft
  const hubBack = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.054, 0.042, 20), darkCharcoal);
  hubBack.rotation.x = Math.PI / 2;
  hubBack.position.set(0, -0.005, 0.022);
  steerWheel.add(hubBack);

  // Scania-style Griffin/Crown Shield Emblem right in the center of the airbag pad!
  const emblemTex = createSteeringEmblemTexture();
  const emblemMat = new THREE.MeshStandardMaterial({
    map: emblemTex,
    transparent: true,
    roughness: 0.25,
    metalness: 0.55,
  });
  const emblem = driverPlane(0.056, 0.062, emblemMat);
  emblem.position.set(0, 0.006, -0.037);
  steerWheel.add(emblem);

  // Left & Right sculpted cream horizontal spokes + backlit dark thumb-button pods!
  const leftPodTex = createThumbPodTexture("left");
  const rightPodTex = createThumbPodTexture("right");
  const botPodTex = createThumbPodTexture("bottom");

  for (const sSide of [-1, 1]) {
    // Cream outer spoke bridge from hub to rim
    const spoke = beveledSlab(0.115, 0.056, 0.022, 0.012, 0.005, creamTrim);
    spoke.position.set(sSide * 0.118, 0.006, -0.006);
    spoke.rotation.z = -sSide * 0.06;
    steerWheel.add(spoke);

    // Satin-chrome upper & lower spoke accent trim strips
    const sChromeTop = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.006, 0.006), satinChrome);
    sChromeTop.position.set(sSide * 0.115, 0.036, -0.012);
    sChromeTop.rotation.z = -sSide * 0.06;
    steerWheel.add(sChromeTop);

    // Backlit multi-function thumb switch pod (left=+X -> leftPodTex, right=-X -> rightPodTex)
    const podTex = sSide > 0 ? leftPodTex : rightPodTex;
    const podMat = new THREE.MeshStandardMaterial({
      map: podTex,
      emissive: 0xffffff,
      emissiveMap: podTex,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const podBody = beveledSlab(0.068, 0.044, 0.012, 0.008, 0.002, darkCharcoal);
    podBody.position.set(sSide * 0.118, 0.008, -0.016);
    podBody.rotation.z = -sSide * 0.06;
    steerWheel.add(podBody);

    const podFace = driverPlane(0.064, 0.040, podMat);
    podFace.position.set(sSide * 0.118, 0.008, -0.019);
    podFace.rotation.z = -sSide * 0.06;
    steerWheel.add(podFace);

    // Twin angled lower spokes with glossy walnut wood + satin-chrome accents (signature luxury detail!)
    const lowerSpoke = beveledSlab(0.034, 0.105, 0.018, 0.008, 0.004, woodTrim);
    lowerSpoke.position.set(sSide * 0.064, -0.112, -0.004);
    lowerSpoke.rotation.z = sSide * 0.36;
    steerWheel.add(lowerSpoke);

    const lowerChrome = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.096, 0.006), satinChrome);
    lowerChrome.position.set(sSide * 0.052, -0.110, -0.011);
    lowerChrome.rotation.z = sSide * 0.36;
    steerWheel.add(lowerChrome);
  }

  // Bottom cruise-control thumb button pod centered at 6 o'clock of hub (proud of airbag bezel!)
  const botPodMat = new THREE.MeshStandardMaterial({
    map: botPodTex,
    emissive: 0xffffff,
    emissiveMap: botPodTex,
    emissiveIntensity: 0.42,
    roughness: 0.35,
  });
  const botPodBody = beveledSlab(0.072, 0.032, 0.014, 0.008, 0.002, darkCharcoal);
  botPodBody.position.set(0, -0.078, -0.034);
  steerWheel.add(botPodBody);
  const botPodFace = driverPlane(0.068, 0.028, botPodMat);
  botPodFace.position.set(0, -0.078, -0.037);
  steerWheel.add(botPodFace);

  // =========================================================================
  // 9. TWIN LUXURY SEATS (Behind camera, visible if looking far left/right)
  // =========================================================================
  for (const sx of [0.54, -0.54]) {
    const seatCushion = beveledSlab(0.46, 0.14, 0.46, 0.04, 0.015, brownLeather);
    seatCushion.position.set(sx, 1.54, cabZ - 0.84);
    const seatBack = beveledSlab(0.44, 0.78, 0.12, 0.05, 0.018, brownLeather);
    seatBack.position.set(sx, 2.02, cabZ - 0.94);
    const seatStripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 0.02), creamWarm);
    seatStripe.position.set(sx, 2.00, cabZ - 0.81);
    group.add(seatCushion, seatBack, seatStripe);
  }

  // =========================================================================
  // 10. BALANCED CAB INTERIOR LIGHTING (Warm Daylight + Cool Blue Ambient)
  // =========================================================================
  // Soft warm daylight entering from upper windshield illuminating the brown leather & cream trim
  const windshieldFill = new THREE.PointLight(0xfff5e8, 2.2, 4.6, 1.4);
  windshieldFill.position.set(0.05, 2.38, cabZ + 0.12);
  group.add(windshieldFill);

  // Soft overhead dome bounce so the steering wheel hub & center stack read crisply
  const domeFill = new THREE.PointLight(0xf6efe6, 1.25, 3.6, 1.5);
  domeFill.position.set(0.18, 2.52, cabZ - 0.18);
  group.add(domeFill);

  // Subtle cool-blue luxury ambient footwell glow under center console & passenger footwell
  const blueAmbient = new THREE.PointLight(0x3b82ff, 0.85, 1.7, 1.8);
  blueAmbient.position.set(-0.32, 1.52, cabZ + 0.36);
  group.add(blueAmbient);

  return { group, steerWheel, displays };
}
