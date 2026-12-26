/**
 * Verifies:
 * 1) Every level × default/max-length rig spawns with zero wall hits and positive clearance.
 * 2) Articulation clamps allow ±120° fifth-wheel and ±85° drawbar, with scaled warnings.
 *
 * Run: npx tsx scripts/verify-spawn-articulation.ts
 */
import { LEVELS } from "../src/levels";
import { buildLevelColliders } from "../src/levelColliders";
import {
  DRAWBAR_LIMIT,
  DRAWBAR_WARN,
  JACKKNIFE_LIMIT,
  JACKKNIFE_WARN,
  createRig,
  dollyArticulation,
  articulation,
  integrateRig,
  type DriveInput,
} from "../src/physics";
import {
  PRESETS,
  RIG_LIMITS,
  applyRigConfig,
  defaultRigConfig,
  type RigConfig,
} from "../src/rigConfig";
import {
  SPAWN_CLEARANCE,
  createFittedRig,
  fitRigSpawn,
  minRigClearance,
  rigHitsWorld,
  spawnPoseClear,
} from "../src/spawnFit";
import type { RigType } from "../src/types";

const DEG = 180 / Math.PI;
let failures = 0;

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failures += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

function maxLengthConfig(rigType: RigType): RigConfig {
  return {
    rigType,
    wheelbase: RIG_LIMITS.wheelbase.max,
    hitchFromRearAxle: RIG_LIMITS.hitchFromRearAxle.max,
    trailerAxleLength: RIG_LIMITS.trailerAxleLength.max,
    trailerRearOverhang: RIG_LIMITS.trailerRearOverhang.max,
    maxSteerDeg: RIG_LIMITS.maxSteerDeg.max,
    tireTracks: true,
    drawbarLength: RIG_LIMITS.drawbarLength.max,
    dollyTrailerLength: RIG_LIMITS.dollyTrailerLength.max,
    dollyTrailerOverhang: RIG_LIMITS.dollyTrailerOverhang.max,
  };
}

function idleInput(): DriveInput {
  return {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: true,
    gearToggle: false,
    wantReverse: false,
    wantForward: false,
  };
}

console.log("=== Spawn clearance (all levels × default + max-length) ===");

const spawnCases: Array<{ label: string; config: RigConfig }> = [
  { label: "default", config: defaultRigConfig() },
  ...PRESETS.map((p) => ({
    label: `preset:${p.id}`,
    config: { ...p.config, tireTracks: true } as RigConfig,
  })),
  { label: "max-semi", config: maxLengthConfig("semitrailer") },
  { label: "max-dolly", config: maxLengthConfig("dolly") },
];

for (const level of LEVELS) {
  const colliders = buildLevelColliders(level);
  for (const { label, config } of spawnCases) {
    applyRigConfig(config);
    const fitted = fitRigSpawn(level, config.rigType);
    const rig = createRig(
      fitted.x,
      fitted.z,
      fitted.heading,
      fitted.trailerHeading,
      config.rigType,
    );
    const hits = rigHitsWorld(rig, colliders, 0);
    const clear = spawnPoseClear(rig, colliders, level, SPAWN_CLEARANCE);
    const gap = minRigClearance(rig, colliders);
    assert(
      !hits && clear && gap >= SPAWN_CLEARANCE - 0.02,
      `level ${level.id} ${label}: no hit, clearance ${gap.toFixed(2)}m (need ≥${SPAWN_CLEARANCE})` +
        ` spawn=(${fitted.x.toFixed(2)},${fitted.z.toFixed(2)})`,
    );

    // createFittedRig must match.
    const viaHelper = createFittedRig(level, config.rigType);
    assert(
      Math.abs(viaHelper.x - fitted.x) < 1e-6 && Math.abs(viaHelper.z - fitted.z) < 1e-6,
      `level ${level.id} ${label}: createFittedRig matches fitRigSpawn`,
    );
  }
}

console.log("\n=== Articulation limits & warnings ===");

assert(
  Math.abs(JACKKNIFE_LIMIT * DEG - 120) < 0.01,
  `JACKKNIFE_LIMIT is 120° (got ${(JACKKNIFE_LIMIT * DEG).toFixed(1)})`,
);
assert(
  Math.abs(DRAWBAR_LIMIT * DEG - 85) < 0.01,
  `DRAWBAR_LIMIT is 85° (got ${(DRAWBAR_LIMIT * DEG).toFixed(1)})`,
);
assert(
  JACKKNIFE_WARN < JACKKNIFE_LIMIT && JACKKNIFE_WARN > (80 * Math.PI) / 180,
  `JACKKNIFE_WARN (${(JACKKNIFE_WARN * DEG).toFixed(0)}°) between 80° and limit`,
);
assert(
  DRAWBAR_WARN < DRAWBAR_LIMIT && DRAWBAR_WARN > (50 * Math.PI) / 180,
  `DRAWBAR_WARN (${(DRAWBAR_WARN * DEG).toFixed(0)}°) between 50° and drawbar limit`,
);

// Semi fifth-wheel: force articulation past 90° up to the clamp.
applyRigConfig({ ...PRESETS.find((p) => p.id === "standard")!.config, tireTracks: true });
{
  let rig = createRig(0, 0, 0, 0, "semitrailer");
  rig.gear = "R";
  rig.speed = -2.5;
  rig.steer = 0.65;
  for (let i = 0; i < 240; i++) {
    rig = integrateRig(rig, {
      ...idleInput(),
      handbrake: false,
      throttle: 0.85,
      steer: 1,
      wantReverse: true,
    }, 1 / 60);
  }
  const artDeg = Math.abs(articulation(rig)) * DEG;
  assert(artDeg > 90, `semi fifth-wheel can exceed 90° (got ${artDeg.toFixed(1)}°)`);
  assert(
    artDeg <= 120.5,
    `semi fifth-wheel clamps at ~120° (got ${artDeg.toFixed(1)}°)`,
  );
}

// Dolly: drawbar ±85° and fifth-wheel ±120°.
applyRigConfig({ ...PRESETS.find((p) => p.id === "dolly")!.config, tireTracks: true });
{
  let rig = createRig(0, 0, 0, 0, "dolly");
  // Directly pose near limits then step to confirm clamps hold without NaN.
  rig.dollyHeading = (84 * Math.PI) / 180;
  rig.trailerHeading = rig.dollyHeading - (118 * Math.PI) / 180;
  rig.gear = "R";
  rig.speed = -1.2;
  for (let i = 0; i < 90; i++) {
    rig = integrateRig(
      rig,
      { ...idleInput(), handbrake: false, throttle: 0.7, steer: 1, wantReverse: true },
      1 / 60,
    );
  }
  const drawbarDeg = Math.abs(dollyArticulation(rig)) * DEG;
  const fifthDeg = Math.abs(articulation(rig)) * DEG;
  assert(
    Number.isFinite(rig.x) && Number.isFinite(rig.heading) && Number.isFinite(rig.dollyHeading),
    "dolly kinematics stay finite past 90°",
  );
  assert(drawbarDeg <= 85.5, `drawbar clamps at ~85° (got ${drawbarDeg.toFixed(1)}°)`);
  assert(fifthDeg <= 120.5, `dolly fifth-wheel clamps at ~120° (got ${fifthDeg.toFixed(1)}°)`);
  assert(
    drawbarDeg > 70 || fifthDeg > 90,
    `dolly reaches high articulation (drawbar ${drawbarDeg.toFixed(1)}°, fifth ${fifthDeg.toFixed(1)}°)`,
  );
}

// Direct clamp probe: set past limit and integrate one idle step.
applyRigConfig({ ...PRESETS.find((p) => p.id === "standard")!.config, tireTracks: true });
{
  let rig = createRig(0, 0, 0, (130 * Math.PI) / 180, "semitrailer");
  rig = integrateRig(rig, idleInput(), 1 / 60);
  const artDeg = Math.abs(articulation(rig)) * DEG;
  assert(
    artDeg <= 120.5 && artDeg >= 119,
    `semi snaps into ±120° clamp from 130° (got ${artDeg.toFixed(1)}°)`,
  );
}

applyRigConfig({ ...PRESETS.find((p) => p.id === "dolly")!.config, tireTracks: true });
{
  let rig = createRig(0, 0, 0, 0, "dolly");
  rig.dollyHeading = (95 * Math.PI) / 180;
  rig.trailerHeading = (-130 * Math.PI) / 180;
  rig = integrateRig(rig, idleInput(), 1 / 60);
  const drawbarDeg = Math.abs(dollyArticulation(rig)) * DEG;
  const fifthDeg = Math.abs(articulation(rig)) * DEG;
  assert(
    drawbarDeg <= 85.5 && drawbarDeg >= 84,
    `drawbar snaps into ±85° (got ${drawbarDeg.toFixed(1)}°)`,
  );
  assert(
    fifthDeg <= 120.5,
    `dolly fifth-wheel snaps into ±120° (got ${fifthDeg.toFixed(1)}°)`,
  );
}

// Drawbar-style semi hitch uses 85° limit.
applyRigConfig({
  ...PRESETS.find((p) => p.id === "standard")!.config,
  hitchFromRearAxle: 1.45,
  trailerAxleLength: 4.6,
  trailerRearOverhang: 1.3,
  tireTracks: true,
});
{
  let rig = createRig(0, 0, 0, (100 * Math.PI) / 180, "semitrailer");
  rig = integrateRig(rig, idleInput(), 1 / 60);
  const artDeg = Math.abs(articulation(rig)) * DEG;
  assert(
    artDeg <= 85.5 && artDeg >= 84,
    `center-axle/drawbar hitch clamps at ±85° (got ${artDeg.toFixed(1)}°)`,
  );
}

console.log(`\n${failures === 0 ? "ALL PASSED" : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
