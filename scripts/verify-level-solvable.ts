/**
 * Proves that every level can be finished with zero "omtag" (forward, then one reverse)
 * by both preset rigs, using the game's own kinematics, collision and dock test.
 *
 * The kinematics are reversible, so a reverse into the dock equals driving forward out of
 * it. We drive forward from the spawn and forward from the docked pose, find the closest
 * pair of poses, and optimise until the two paths meet.
 *
 * Run: npx tsx scripts/verify-level-solvable.ts [levelId] [presetId]
 */
import { rigCollides } from "../src/collision";
import { evaluateDock } from "../src/docking";
import { buildLevelColliders } from "../src/levelColliders";
import { LEVELS } from "../src/levels";
import { headingForward, wrapAngle } from "../src/math";
import { DRAWBAR_WARN, TRACTOR, articulation, createRig, dollyArticulation, rollRig, trailerRear } from "../src/physics";
import { PRESETS, applyRigConfig } from "../src/rigConfig";
import { createFittedRig } from "../src/spawnFit";
import type { LevelDef, Obstacle, RigState, RigType } from "../src/types";

type Segment = { steer: number; len: number };
type Node = { rig: RigState; path: Segment[] };

const BUDGET_MS = Number(process.env.SOLVE_MS ?? 10000);
const STEP = 0.6;
const MAX_ART = 1.15;

let seed = 7;
function rand(): number {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function valid(rig: RigState, colliders: Obstacle[]): boolean {
  if (Math.abs(articulation(rig)) > MAX_ART) return false;
  if (rig.rigType === "dolly" && Math.abs(dollyArticulation(rig)) > Math.min(MAX_ART, DRAWBAR_WARN)) return false;
  return !rigCollides(rig, colliders);
}

/** Drive forward along the segments. Null when it hits something or folds too far. */
function follow(start: RigState, path: Segment[], colliders: Obstacle[], visit?: (rig: RigState, i: number, len: number) => void): RigState | null {
  let rig = { ...start };
  for (let i = 0; i < path.length; i++) {
    rig.steer = path[i].steer * TRACTOR.maxSteer;
    let done = 0;
    while (done < path[i].len - 1e-9) {
      const d = Math.min(STEP, path[i].len - done);
      rig = rollRig(rig, d);
      done += d;
      if (!valid(rig, colliders)) return null;
      visit?.(rig, i, done);
    }
  }
  return rig;
}

function mismatch(a: RigState, b: RigState): number {
  const angle = (p: number, q: number) => Math.abs(wrapAngle(p - q)) * 6;
  return (
    Math.hypot(a.x - b.x, a.z - b.z) +
    angle(a.heading, b.heading) +
    angle(a.trailerHeading, b.trailerHeading) +
    (a.rigType === "dolly" ? angle(a.dollyHeading, b.dollyHeading) : 0)
  );
}

function explore(start: RigState, colliders: Obstacle[], until: number): Node[] {
  const nodes: Node[] = [];
  while (performance.now() < until) {
    const path: Segment[] = Array.from({ length: 4 }, () => ({ steer: rand() < 0.25 ? 0 : rand() * 2 - 1, len: 1 + rand() * 10 }));
    follow(start, path, colliders, (rig, i, len) => {
      nodes.push({ rig, path: [...path.slice(0, i), { steer: path[i].steer, len }] });
    });
  }
  return nodes;
}

function dockedPose(level: LevelDef, rigType: RigType): RigState {
  const h = level.dock.heading;
  const rig = createRig(0, 0, h, h, rigType);
  const rear = trailerRear(rig);
  const f = headingForward(h);
  rig.x = level.dock.x + f.x * 0.3 - rear.x;
  rig.z = level.dock.z + f.z * 0.3 - rear.z;
  return rig;
}

function solve(level: LevelDef, rigType: RigType): { ok: boolean; gap: number; forward: number; reverse: number } {
  const colliders = buildLevelColliders(level);
  const t0 = performance.now();
  const spawn = createFittedRig(level, rigType);
  const docked = dockedPose(level, rigType);
  const status = evaluateDock(docked, level.dock);
  if (!status.inside || rigCollides(docked, colliders)) throw new Error("docked pose is not free");

  const out = explore(spawn, colliders, t0 + BUDGET_MS * 0.2);
  const back = explore(docked, colliders, t0 + BUDGET_MS * 0.4);
  // Bucket on position so only nearby poses are compared.
  const cell = 2;
  const key = (x: number, z: number) => Math.round(x / cell) * 1000 + Math.round(z / cell);
  const grid = new Map<number, Node[]>();
  for (const n of back) {
    const k = key(n.rig.x, n.rig.z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k)!.push(n);
  }
  const pairs: Array<{ a: Node; b: Node; cost: number }> = [];
  for (let i = 0; i < out.length && performance.now() < t0 + BUDGET_MS * 0.6; i++) {
    const a = out[Math.floor(rand() * out.length)];
    let best: Node | null = null;
    let cost = Infinity;
    for (const b of grid.get(key(a.rig.x, a.rig.z)) ?? []) {
      const c = mismatch(a.rig, b.rig);
      if (c < cost) [best, cost] = [b, c];
    }
    if (best) pairs.push({ a, b: best, cost });
  }
  pairs.sort((p, q) => p.cost - q.cost);

  let result = { ok: false, gap: Infinity, forward: 0, reverse: 0 };
  const total = (p: Segment[]) => p.reduce((sum, seg) => sum + seg.len, 0);
  for (const pair of pairs) {
    if (performance.now() > t0 + BUDGET_MS) break;
    const joined = joinPaths(spawn, docked, pair.a.path, pair.b.path);
    if (joined.gap >= Math.min(0.05, result.gap)) continue;
    // The joined paths moved a little, so they must be collision-checked again.
    if (!follow(spawn, joined.A, colliders) || !follow(docked, joined.B, colliders)) continue;
    result = { ok: true, gap: joined.gap, forward: total(joined.A), reverse: total(joined.B) };
    break;
  }
  if (!result.ok && pairs.length) result.gap = pairs[0].cost;
  return result;
}

function residual(a: RigState, b: RigState): number[] {
  const out = [a.x - b.x, a.z - b.z, 6 * wrapAngle(a.heading - b.heading), 6 * wrapAngle(a.trailerHeading - b.trailerHeading)];
  if (a.rigType === "dolly") out.push(6 * wrapAngle(a.dollyHeading - b.dollyHeading));
  return out;
}

/** Damped Gauss-Newton on every steering angle and length until both paths end in the same pose. */
function joinPaths(spawn: RigState, docked: RigState, pathA: Segment[], pathB: Segment[]) {
  const split = pathA.length;
  let params = [...pathA, ...pathB].flatMap((seg) => [seg.steer, seg.len / 10]);
  const unpack = (p: number[]): Segment[] =>
    Array.from({ length: p.length / 2 }, (_, i) => ({
      steer: Math.max(-1, Math.min(1, p[i * 2])),
      len: Math.max(0.1, p[i * 2 + 1] * 10),
    }));
  const drive = (start: RigState, path: Segment[]) =>
    path.reduce((rig, seg) => rollRig({ ...rig, steer: seg.steer * TRACTOR.maxSteer }, seg.len), start);
  const evaluate = (p: number[]) => {
    const path = unpack(p);
    return residual(drive(spawn, path.slice(0, split)), drive(docked, path.slice(split)));
  };
  const norm = (r: number[]) => Math.hypot(...r);
  let r = evaluate(params);
  for (let iter = 0; iter < 8 && norm(r) > 0.01; iter++) {
    const J = params.map((_, k) => {
      const p = params.slice();
      const h = p[k] > 0.5 ? -1e-3 : 1e-3;
      p[k] += h;
      return evaluate(p).map((v, i) => (v - r[i]) / h);
    });
    const n = r.length;
    const M = Array.from({ length: n }, (_, i) =>
      [...Array.from({ length: n }, (_, j) => J.reduce((sum, col) => sum + col[i] * col[j], 0) + (i === j ? 0.05 : 0)), r[i]],
    );
    for (let c = 0; c < n; c++) {
      for (let row = 0; row < n; row++) {
        if (row === c) continue;
        const f = M[row][c] / M[c][c];
        for (let q = c; q <= n; q++) M[row][q] -= f * M[c][q];
      }
    }
    const y = M.map((row, i) => row[n] / row[i]);
    const next = params.map((v, k) => v - J[k].reduce((sum, g, i) => sum + g * y[i], 0));
    const nr = evaluate(next);
    if (norm(nr) >= norm(r)) break;
    params = next;
    r = nr;
  }
  const path = unpack(params);
  return { gap: norm(r), A: path.slice(0, split), B: path.slice(split) };
}

const onlyLevel = Number(process.argv[2] ?? 0);
const onlyPreset = process.argv[3];
let failures = 0;
for (const level of LEVELS) {
  if (onlyLevel && level.id !== onlyLevel) continue;
  for (const preset of PRESETS) {
    if (onlyPreset && preset.id !== onlyPreset) continue;
    applyRigConfig({ ...preset.config, tireTracks: true });
    const r = solve(level, preset.config.rigType);
    if (!r.ok) failures += 1;
    console.log(
      `${r.ok ? "ok" : "FAIL"}: level ${level.id} ${preset.id}: gap ${r.gap.toFixed(3)}, ` +
        `${r.forward.toFixed(0)} m forward + ${r.reverse.toFixed(0)} m reverse (par ${level.parTime}s)`,
    );
  }
}
process.exit(failures ? 1 : 0);
