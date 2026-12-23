/**
 * Lightweight assertion script for dual-pedal LT/RT mapping.
 * Run: node scripts/verify-drive-pedals.mjs
 *
 * Mirrors src/drivePedals.ts (kept in sync manually for zero-build Node checks).
 */
const MOVE_EPS = 0.12;

function applyAnalogPedals(rt, lt, speed, base) {
  let { throttle, brake, wantForward, wantReverse } = base;
  if (rt > 0.04) {
    if (speed < -MOVE_EPS) brake = Math.max(brake, rt);
    else {
      wantForward = true;
      throttle = Math.max(throttle, rt);
    }
  }
  if (lt > 0.04) {
    if (speed > MOVE_EPS) brake = Math.max(brake, lt);
    else {
      wantReverse = true;
      throttle = Math.max(throttle, lt);
    }
  }
  return { throttle, brake, wantForward, wantReverse };
}

const empty = { throttle: 0, brake: 0, wantForward: false, wantReverse: false };
let failed = 0;

function assert(name, cond) {
  if (!cond) {
    console.error("FAIL:", name);
    failed += 1;
  } else {
    console.log("ok:", name);
  }
}

{
  const r = applyAnalogPedals(0, 0.8, 0, empty);
  assert("LT stopped → wantReverse", r.wantReverse === true);
  assert("LT stopped → throttle", r.throttle >= 0.79);
  assert("LT stopped → no brake", r.brake === 0);
}

{
  const r = applyAnalogPedals(0, 0.9, 1.5, empty);
  assert("LT forward → brake", r.brake >= 0.89);
  assert("LT forward → no reverse", r.wantReverse === false);
  assert("LT forward → no throttle", r.throttle === 0);
}

{
  const r = applyAnalogPedals(0, 0.7, -0.5, empty);
  assert("LT reverse → wantReverse", r.wantReverse === true);
  assert("LT reverse → throttle", r.throttle >= 0.69);
}

{
  const r = applyAnalogPedals(0.85, 0, 0, empty);
  assert("RT stopped → wantForward", r.wantForward === true);
  assert("RT stopped → throttle", r.throttle >= 0.84);
}

{
  const r = applyAnalogPedals(0.9, 0, -1.2, empty);
  assert("RT reverse → brake", r.brake >= 0.89);
  assert("RT reverse → no forward", r.wantForward === false);
}

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\nAll drive-pedal assertions passed.");
