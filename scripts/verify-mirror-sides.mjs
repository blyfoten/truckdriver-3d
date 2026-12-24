/**
 * Unit checks for cab / Hyttvy left–right mirror geometry.
 * Run: node scripts/verify-mirror-sides.mjs
 *
 * Cab convention (src/cabInterior.ts): local +X = driver's LEFT when looking +Z.
 * Three.js Y-up right-handed: tractor.rotation.y = heading maps local +X to
 *   (cos(heading), -sin(heading)) === headingRight(heading) in src/math.ts.
 * Therefore the left mirror camera must sit at positive driver-left lateral,
 * and the right mirror at negative lateral.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

let failed = 0;
function assert(name, cond) {
  if (!cond) {
    console.error("FAIL:", name);
    failed += 1;
  } else {
    console.log("ok:", name);
  }
}

function headingForward(heading) {
  return { x: Math.sin(heading), z: Math.cos(heading) };
}

function headingRight(heading) {
  return { x: Math.cos(heading), z: -Math.sin(heading) };
}

/** Local point after tractor yaw about Y (Three.js). */
function localToWorld(x, z, heading, ox = 0, oz = 0) {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  return {
    x: ox + x * c + z * s,
    z: oz + -x * s + z * c,
  };
}

function lateralFromOrigin(world, heading, ox = 0, oz = 0) {
  const left = headingRight(heading);
  return (world.x - ox) * left.x + (world.z - oz) * left.z;
}

// --- Pure math: driver-left axis is headingRight ---
{
  const h = 0;
  const left = headingRight(h);
  const fwd = headingForward(h);
  assert("heading 0 forward is +Z", Math.abs(fwd.x) < 1e-9 && Math.abs(fwd.z - 1) < 1e-9);
  assert("heading 0 driver-left is +X", Math.abs(left.x - 1) < 1e-9 && Math.abs(left.z) < 1e-9);
}

{
  const h = Math.PI;
  const left = headingRight(h);
  assert("heading π driver-left is −X", Math.abs(left.x + 1) < 1e-9 && Math.abs(left.z) < 1e-9);
}

// --- Anchor local X signs must match cab (+X left, −X right) ---
{
  const leftLocalX = 1.92;
  const rightLocalX = -1.92;
  for (const heading of [0, Math.PI / 2, Math.PI, -0.7]) {
    const leftW = localToWorld(leftLocalX, 2.0, heading, 3, -4);
    const rightW = localToWorld(rightLocalX, 2.0, heading, 3, -4);
    const leftLat = lateralFromOrigin(leftW, heading, 3, -4);
    const rightLat = lateralFromOrigin(rightW, heading, 3, -4);
    assert(`left anchor on driver-left @ h=${heading.toFixed(2)}`, leftLat > 1.5);
    assert(`right anchor on driver-right @ h=${heading.toFixed(2)}`, rightLat < -1.5);
  }
}

// --- Source: truckMesh anchors use cab-correct signs ---
{
  const mesh = fs.readFileSync(path.join(root, "src/truckMesh.ts"), "utf8");
  const leftMatch = mesh.match(/leftMirrorAnchor\.position\.set\(\s*([-\d.]+)/);
  const rightMatch = mesh.match(/rightMirrorAnchor\.position\.set\(\s*([-\d.]+)/);
  assert("leftMirrorAnchor local X found", Boolean(leftMatch));
  assert("rightMirrorAnchor local X found", Boolean(rightMatch));
  const leftX = Number(leftMatch?.[1]);
  const rightX = Number(rightMatch?.[1]);
  assert(`leftMirrorAnchor at +X (driver-left), got ${leftX}`, leftX > 0);
  assert(`rightMirrorAnchor at −X (driver-right), got ${rightX}`, rightX < 0);
}

// --- lookAt outward splay: left sideSign -1 looks along driver-left from +X mount ---
{
  const heading = 0;
  const side = -1; // left
  const cam = { x: 1.92, z: 0.5 };
  const backYaw = heading + Math.PI + side * 0.22;
  const lateral = headingRight(heading);
  const target = {
    x: cam.x + Math.sin(backYaw) * 14 + lateral.x * side * 1.35,
    z: cam.z + Math.cos(backYaw) * 14 + lateral.z * side * 1.35,
  };
  const dir = { x: target.x - cam.x, z: target.z - cam.z };
  const lookLat = dir.x * lateral.x + dir.z * lateral.z;
  assert("left mirror lookAt has positive driver-left component", lookLat > 0);
}

{
  const heading = 0;
  const side = 1; // right
  const cam = { x: -1.92, z: 0.5 };
  const backYaw = heading + Math.PI + side * 0.22;
  const lateral = headingRight(heading);
  const target = {
    x: cam.x + Math.sin(backYaw) * 14 + lateral.x * side * 1.35,
    z: cam.z + Math.cos(backYaw) * 14 + lateral.z * side * 1.35,
  };
  const dir = { x: target.x - cam.x, z: target.z - cam.z };
  const lookLat = dir.x * lateral.x + dir.z * lateral.z;
  assert("right mirror lookAt has negative driver-left component", lookLat < 0);
}

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\nAll mirror-side assertions passed.");
