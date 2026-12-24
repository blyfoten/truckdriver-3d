/**
 * Verifies touch throttle curve + yard-gear speed caps.
 * Run: npx tsx scripts/verify-throttle-gearing.ts
 */
import {
  TOUCH_THROTTLE_DEADZONE,
  TOUCH_THROTTLE_POWER,
  TOUCH_THROTTLE_TRAVEL_PX,
  mapTouchThrottle,
} from "../src/input";
import {
  TRACTOR,
  createRig,
  integrateRig,
  type DriveInput,
} from "../src/physics";

let failures = 0;

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failures += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

console.log("=== Touch throttle curve ===");
assert(TOUCH_THROTTLE_TRAVEL_PX >= 140, `swipe travel ≥140px (got ${TOUCH_THROTTLE_TRAVEL_PX})`);
assert(
  TOUCH_THROTTLE_POWER >= 1.8 && TOUCH_THROTTLE_POWER <= 2.2,
  `power curve in 1.8–2.2 (got ${TOUCH_THROTTLE_POWER})`,
);
assert(mapTouchThrottle(TOUCH_THROTTLE_DEADZONE) === 0, "deadzone → 0 throttle");
assert(mapTouchThrottle(0) === 0, "zero swipe → 0");

const mid = mapTouchThrottle(0.5);
assert(mid > 0 && mid < 0.35, `half swipe stays soft for creep (got ${mid.toFixed(3)})`);
assert(mapTouchThrottle(1) >= 0.99, `full travel → ~1 (got ${mapTouchThrottle(1).toFixed(3)})`);

// Quadratic-ish: at ~30% swipe after deadzone, output should be well below linear.
const low = mapTouchThrottle(0.3);
assert(low < 0.12, `light swipe (~30%) stays very low (got ${low.toFixed(3)})`);

console.log("\n=== Yard gearing (max speeds / accel) ===");
assert(TRACTOR.maxSpeedD <= 5.05 && TRACTOR.maxSpeedD >= 4.5, `maxSpeedD ~5.0 (got ${TRACTOR.maxSpeedD})`);
assert(TRACTOR.maxSpeedR <= 2.25 && TRACTOR.maxSpeedR >= 1.8, `maxSpeedR ~2.2 (got ${TRACTOR.maxSpeedR})`);
assert(TRACTOR.accel <= 2.6 && TRACTOR.accel >= 2.0, `accel ~2.45 (got ${TRACTOR.accel})`);
assert(
  TRACTOR.maxSpeedD < 7.0 && TRACTOR.maxSpeedR < 3.5,
  "speeds lower than previous 7.2 / 3.6 yard gear",
);

function drive(partial: Partial<DriveInput>): DriveInput {
  return {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    gearToggle: false,
    wantReverse: false,
    wantForward: false,
    ...partial,
  };
}

console.log("\n=== Full-throttle speed caps ===");
{
  let rig = createRig(0, 0, 0, 0, "semitrailer");
  for (let i = 0; i < 300; i++) {
    rig = integrateRig(rig, drive({ throttle: 1, wantForward: true }), 1 / 60);
  }
  assert(
    Math.abs(rig.speed - TRACTOR.maxSpeedD) < 0.05,
    `D full throttle settles at maxSpeedD (got ${rig.speed.toFixed(2)})`,
  );
}

{
  let rig = createRig(0, 0, 0, 0, "semitrailer");
  for (let i = 0; i < 300; i++) {
    rig = integrateRig(rig, drive({ throttle: 1, wantReverse: true }), 1 / 60);
  }
  assert(
    Math.abs(rig.speed + TRACTOR.maxSpeedR) < 0.05,
    `R full throttle settles at -maxSpeedR (got ${rig.speed.toFixed(2)})`,
  );
}

console.log("\n=== Creep band at light throttle ===");
{
  let rig = createRig(0, 0, 0, 0, "semitrailer");
  for (let i = 0; i < 240; i++) {
    rig = integrateRig(rig, drive({ throttle: 0.25, wantForward: true }), 1 / 60);
  }
  assert(
    rig.speed > 0.15 && rig.speed < TRACTOR.maxSpeedD * 0.45,
    `25% throttle creeps slowly (got ${rig.speed.toFixed(2)} m/s)`,
  );
}

console.log(`\n${failures === 0 ? "ALL PASSED" : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
