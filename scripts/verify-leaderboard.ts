/**
 * The leaderboard server: accepts what was really driven, works out the time itself and refuses
 * everything else. Run: npx tsx scripts/verify-leaderboard.ts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LEVELS } from "../src/levels";
import { headingForward } from "../src/math";
import { createRig, trailerRear, type DriveInput } from "../src/physics";
import { PRESETS } from "../src/rigConfig";
import { Run, penalties, rankedRig, usePreset, type Recording } from "../src/run";
import type { LevelDef } from "../src/types";
// @ts-expect-error plain JavaScript
import { cleanName, createApp } from "../server/server.js";

let failed = 0;
const check = (name: string, ok: boolean, info = ""): void => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name} ${info}`);
  if (!ok) failed += 1;
};
const still: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, gearToggle: false, wantReverse: false, wantForward: false };
let seed = 11;
const rand = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

/** Level 1 with the truck already lined up in front of the dock, so that it can simply reverse in. */
function easyLevel(): LevelDef {
  const level = LEVELS[0];
  const { heading } = level.dock;
  const f = headingForward(heading);
  usePreset("dolly");
  const rear = trailerRear(createRig(0, 0, heading, heading, "dolly"));
  return { ...level, spawn: { x: level.dock.x - rear.x + f.x * 5, z: level.dock.z - rear.z + f.z * 5, heading, trailerHeading: heading } };
}
const easy = easyLevel();

function reverseIn(throttle: number, rig = "dolly", wobble = 0, nudge = 0): Run {
  const run = new Run(easy, usePreset(rig)!);
  run.rig.x += nudge;
  seed = 11;
  let inside = false;
  for (let i = 0; i < 20000 && !run.finished; i++) {
    const input = inside ? { ...still, brake: 1 } : { ...still, throttle, wantReverse: true, steer: wobble * Math.sin(i / 9) };
    inside = run.step(input, 1 / 60 + (rand() - 0.5) * 0.004, true).dock.inside || inside;
  }
  return run;
}

// --- The recording gives exactly the same drive ---
for (const preset of PRESETS) {
  let same = true;
  let hits = 0;
  let turns = 0;
  for (const level of LEVELS) {
    const type = usePreset(preset.id)!;
    const run = new Run(level, type);
    for (let i = 0; i < 40; i++) run.step({ ...still, steer: 0.7 }, 0.0167, false); // turns the wheel before the clock starts
    let input = still;
    for (let i = 0; i < 9000; i++) {
      if (i % 70 === 0) {
        const back = rand() < 0.5;
        input = { throttle: rand(), brake: rand() < 0.15 ? rand() : 0, steer: rand() * 2 - 1, handbrake: rand() < 0.05, gearToggle: false, wantReverse: back, wantForward: !back };
      }
      run.step({ ...input, gearToggle: rand() < 0.002 }, 0.004 + rand() * 0.05, true);
    }
    const state = JSON.stringify([run.rig, run.score]);
    run.finished = true; // So that it can be written down.
    usePreset(PRESETS.find((item) => item !== preset)!.id);
    usePreset(preset.id);
    const again = Run.replay(level, type, run.recording()!);
    same &&= JSON.stringify([again.rig, again.score]) === state || again.finished;
    hits += run.score.collisions;
    turns += run.score.omtag;
  }
  check(`${preset.id}: random driving replays exactly`, same && hits > 5 && turns > 5, `${hits} collisions, ${turns} omtag`);
}

// --- Penalties ---
{
  const run = new Run(LEVELS[0], usePreset("dolly")!);
  let ok = true;
  for (let i = 0; i < 6000; i++) {
    const back = Math.floor(i / 240) % 2 === 0;
    run.step({ ...still, throttle: 1, wantReverse: back, wantForward: !back }, 1 / 60, true);
    const { time, omtag, collisions } = run.score;
    ok &&= Math.abs(time - run.driven - omtag * 5 - collisions * 20) < 1e-9;
  }
  check("5 s per omtag and 20 s per collision, at once", ok && run.score.omtag > 2 && run.score.collisions > 0, JSON.stringify(run.score));
}

const good = reverseIn(1);
const tiny = reverseIn(1, "dolly", 0.2);
const moved = reverseIn(1, "dolly", 0.2, 1e-10);
check("finishes", good.finished && good.stars === 3, `${good.score.time} s`);
check("rounding in another browser does not matter", moved.finished && moved.score.time === tiny.score.time);
check("a standard rig is recognised", PRESETS.every((p) => rankedRig({ ...p.config, tireTracks: false }) === p.id));
check("a changed rig is not ranked", rankedRig({ ...PRESETS[1].config, tireTracks: true, drawbarLength: 2 }) === null);
check("names are cleaned", cleanName("  A\u0000\u202e   b  ") === "A b" && cleanName("x".repeat(50)).length === 20 && cleanName(5) === "" && cleanName("\u200b") === "");

// --- The server ---
const dataDir = mkdtempSync(join(tmpdir(), "truckdriver-scores-"));
const file = join(dataDir, "scores.json");
const app = createApp({ dataDir, rules: "r1", levels: [easy] });
await new Promise<void>((done) => app.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${(app.address() as AddressInfo).port}/api/scores`;
let visitor = 0;
const send = async (body: unknown, address = `test-${visitor++}`): Promise<{ status: number; data: any }> => {
  const response = await fetch(url, { method: "POST", headers: { "x-real-ip": address }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
};
const entry = (run: Run, name: string, extra: object = {}) => ({ level: easy.id, rig: "dolly", name, rules: "r1", recording: run.recording(), ...extra });
const refuses = async (name: string, body: unknown, status: number, code: string): Promise<void> => {
  const { status: got, data } = await send(body);
  check(`refuses ${name}`, got === status && data.error === code, `${got} ${data.error}`);
};

const slow = reverseIn(0.5);
let answer = await send(entry(slow, "Anna", { time: 1 }));
check("the server's time counts, not a claimed one", answer.status === 200 && Math.abs(answer.data.time - slow.score.time) < 0.001 && answer.data.time > 1, `${answer.data.time} s`);
answer = await send(entry(good, " <b>Bo</b> "));
check("a faster time goes first", answer.data.rank === 1 && answer.data.boards["1-dolly"][0].name === "<b>Bo</b>");
answer = await send(entry(good, "ANNA"));
check("a better time replaces the old one; first come stays ahead", answer.data.improved && answer.data.rank === 2 && answer.data.boards["1-dolly"].length === 2);
answer = await send(entry(slow, "anna"));
check("a worse time changes nothing", !answer.data.improved && answer.data.best < answer.data.time && answer.data.rank === 2);
const semi = reverseIn(1, "standard");
answer = await send(entry(semi, "Anna", { rig: "standard" }));
check("each rig has its own list", semi.finished && answer.data.boards["1-standard"].length === 1 && answer.data.boards["1-dolly"].length === 2);

// Entries from before the penalties changed: 3 s per collision in the time, nothing for omtag.
const now = readFileSync(file, "utf8");
writeFileSync(file, JSON.stringify({ "1-dolly": [{ name: "Gammal", time: 2, omtag: 3, collisions: 0, stars: 2 }, { name: "Krock", time: 13, omtag: 1, collisions: 1, stars: 2 }, { name: "Ren", time: 9, omtag: 0, collisions: 0, stars: 3 }] }));
answer = await send(entry(slow, "Ny"));
const list = answer.data.boards["1-dolly"].map((item: any) => `${item.name} ${item.time}`).join();
check("old entries get the new penalties", list.endsWith("Ren 9,Gammal 17,Krock 35") && list.startsWith("Ny"), list);
const kept = JSON.parse(readFileSync(file, "utf8"))["1-dolly"].find((item: any) => item.name === "Krock");
check("... only once", kept.driven === 10 && kept.time === kept.driven + penalties(kept) && (await send(entry(slow, "Ny"))).data.boards["1-dolly"][3].time === 35);
for (const name of ["A", "B", "C"]) answer = await send(entry(slow, name));
check("shows five per list, keeps the rest", answer.data.boards["1-dolly"].length === 5 && JSON.parse(readFileSync(file, "utf8"))["1-dolly"].length === 7);
check("each entry tells omtag and collisions", answer.data.boards["1-dolly"].every((item: any) => Number.isInteger(item.omtag) && Number.isInteger(item.collisions)));
writeFileSync(file, now);

const recording = good.recording()!;
const bytes = Buffer.from(recording.frames, "base64");
const change = (edit: (b: Buffer) => Buffer): Recording => ({ ...recording, frames: edit(Buffer.from(bytes)).toString("base64") });
await refuses("a recording that stops too early", entry(good, "Fusk", { recording: change((b) => b.subarray(0, b.length / 2)) }), 422, "unfinished");
await refuses("a recording with time taken out", entry(good, "Fusk", { recording: change((b) => Buffer.concat([b.subarray(0, 60), b.subarray(260)])) }), 422, "unfinished");
await refuses("an empty recording", entry(good, "Fusk", { recording: { ...recording, frames: "" } }), 422, "unfinished");
await refuses("a recording from another rig", entry(good, "Fusk", { rig: "standard", recording: change((b) => b.subarray(0, 300)) }), 422, "unfinished");
await refuses("nonsense frames", entry(good, "Fusk", { recording: { ...recording, frames: "åäö" } }), 400, "recording");
await refuses("no recording", entry(good, "Fusk", { recording: null }), 400, "recording");
await refuses("nonsense steering", entry(good, "Fusk", { recording: { ...recording, steer: "1e9" } }), 400, "recording");
await refuses("an unknown level", entry(good, "Fusk", { level: 99 }), 400, "board");
await refuses("an unknown rig", entry(good, "Fusk", { rig: "__proto__" }), 400, "board");
await refuses("an empty name", entry(good, " \u200b "), 400, "name");
await refuses("other rules", entry(good, "Fusk", { rules: "r0" }), 409, "version");
await refuses("broken JSON", "{", 400, "json");
await refuses("JSON that is no entry", "null", 400, "json");
check("refused entries are not saved", !readFileSync(file, "utf8").includes("Fusk"));

const started = performance.now();
await refuses("an endless recording", entry(good, "Fusk", { recording: { ...recording, frames: "AAAA".repeat(220000) } }), 422, "unfinished");
check("... without keeping others waiting", performance.now() - started < 4000, `${Math.round(performance.now() - started)} ms`);
const big = await fetch(url, { method: "POST", body: "x".repeat(1100 * 1024) }).then((r) => r.status, () => 413);
check("refuses too much data", big === 413);

let last = 0;
for (let i = 0; i < 11; i++) last = (await send("{", "same")).status;
check("limits entries from one address", last === 429);

writeFileSync(file, "{ damaged");
check("a damaged file is reported, not overwritten", (await send(entry(good, "Cia"))).status === 500 && readFileSync(file, "utf8") === "{ damaged");
app.close();
app.closeAllConnections();
rmSync(dataDir, { recursive: true });
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
