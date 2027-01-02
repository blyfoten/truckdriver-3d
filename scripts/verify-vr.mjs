/**
 * VR mode with a simulated Quest 3 (iwer): entering, seat, menus, driving, pausing, leaving.
 * Run with preview server on :4173
 */
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.env.ARTIFACT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });
const BASE = process.env.APP_URL || "http://127.0.0.1:4173/";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name} ${detail}`);
  if (!ok) failed += 1;
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: (process.env.CHROME_ARGS || "").split(" ").filter(Boolean),
});

// /vr on a computer without a headset: the normal menu, with an explanation.
{
  const page = await browser.newPage();
  await page.goto(new URL("vr/", BASE).href, { waitUntil: "domcontentloaded" });
  await page.waitForURL("**/?vr");
  await page.locator("#vr-note").waitFor({ state: "visible" });
  check("no headset: note shown, no VR button", !(await page.locator("#btn-vr").isVisible()));
  await page.close();
}

const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
page.on("pageerror", (e) => check(`page error: ${e.message}`, false));
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 200)));
await page.addInitScript({ path: path.join(root, "node_modules/iwer/build/iwer.min.js") });
await page.addInitScript(() => {
  const device = new window.IWER.XRDevice(window.IWER.metaQuest3, { stereoEnabled: true });
  device.installRuntime({ forceInstall: true });
  device.position.set(0.3, 1.5, 0.2);
  const yaw = 0.7; // Sitting turned away from the room's own "forward".
  device.quaternion.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
  window.__xr = device;
});
await page.goto(BASE, { waitUntil: "domcontentloaded" });
page.setDefaultTimeout(8000);
const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: path.join(outDir, `vr-${name}.png`) });
const state = () =>
  page.evaluate(() => {
    const g = window.__game;
    return {
      vr: g.vr.active, phase: g.phase, level: g.level.id, menu: g.vr.menu?.title ?? null,
      speed: g.rig.speed, steer: g.rig.steer, z: g.rig.z, camera: g.cameraMode, time: g.score.time,
    };
  });
const press = async (hand, id) => {
  await page.evaluate(([h, i]) => window.__xr.controllers[h].updateButtonValue(i, 1), [hand, id]);
  await wait(200);
  await page.evaluate(([h, i]) => window.__xr.controllers[h].updateButtonValue(i, 0), [hand, id]);
  await wait(200);
};
const hold = (hand, id, value) =>
  page.evaluate(([h, i, v]) => window.__xr.controllers[h].updateButtonValue(i, v), [hand, id, value]);
const stick = (hand, x, y) =>
  page.evaluate(([h, a, b]) => window.__xr.controllers[h].updateAxes("thumbstick", a, b), [hand, x, y]);

// The pictures of the world are loaded first.
await page.waitForFunction(() => window.__game);
await page.evaluate(() => (window.__game.cameraMode = "bird"));
await page.locator("#btn-vr").click();
await page.waitForFunction(() => window.__game.vr.active);
await wait(1500);
let s = await state();
check("in VR with the level menu", s.vr && s.menu === "Backa Lastbil 3D" && s.camera === "cab");

const seat = await page.evaluate(() => {
  const { vr, rig } = window.__game;
  const e = vr.camera.matrixWorld.elements;
  const eyes = window.__game.renderer.xr.getCamera().cameras.map((c) => c.matrixWorld.elements);
  const dx = (eyes[0][12] + eyes[1][12]) / 2 - rig.x;
  const dz = (eyes[0][14] + eyes[1][14]) / 2 - rig.z;
  const [sin, cos] = [Math.sin(rig.heading), Math.cos(rig.heading)];
  return { left: dx * cos - dz * sin, height: e[13], ahead: -(e[8] * sin + e[10] * cos) };
});
check(
  "head is in the driver's seat, facing forward",
  Math.abs(seat.left - 0.56) < 0.02 && Math.abs(seat.height - 2.3) < 0.02 && seat.ahead > 0.999,
  JSON.stringify(seat),
);
await shot("menu");

// Point at "level 2" with the right controller and pull the trigger.
await page.evaluate(() => {
  const xr = window.__xr;
  xr.position.set(0, 1.6, 0);
  xr.quaternion.set(0, 0, 0, 1);
  window.__game.vr.recentre();
});
await wait(300);
await page.evaluate(() => {
  const { vr } = window.__game;
  const y = 0.02 + (512 - (vr.itemsTop(vr.menu) + 84 * 1.5)) / 1000;
  const from = { x: 0.2, y: -0.4, z: -0.3 };
  const to = { x: -from.x, y: y - from.y, z: -1.05 - from.z };
  const c = window.__xr.controllers.right;
  c.position.set(from.x, 1.6 + from.y, from.z);
  const yaw = Math.atan2(-to.x, -to.z);
  const pitch = Math.atan2(to.y, Math.hypot(to.x, to.z));
  const [sy, cy, sp, cp] = [Math.sin(yaw / 2), Math.cos(yaw / 2), Math.sin(pitch / 2), Math.cos(pitch / 2)];
  c.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
});
await wait(400);
check("pointing highlights a level", (await page.evaluate(() => window.__game.vr.selected)) === 1);
await press("right", "trigger");
await page.evaluate(() => window.__xr.controllers.right.quaternion.set(-0.6, 0, 0, 0.8)); // Aim at the floor.
await wait(1200);
s = await state();
check("trigger picks it", s.phase === "playing" && s.level === 2 && s.menu === null, JSON.stringify(s));
await shot("driving");
for (const [name, yaw, pitch] of [["left", 0.95, 0], ["right", -1.1, 0], ["down", 0, -0.55]]) {
  await page.evaluate(([y, p]) => {
    const [sy, cy, sp, cp] = [Math.sin(y / 2), Math.cos(y / 2), Math.sin(p / 2), Math.cos(p / 2)];
    window.__xr.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
  }, [yaw, pitch]);
  await wait(250);
  await shot(name);
}
await page.evaluate(() => window.__xr.quaternion.set(0, 0, 0, 1));

// Lean the right controller (degrees, right = positive), pitched up like a joystick.
const lean = (deg, pitch = 0.6) =>
  page.evaluate(([a, p]) => {
    const [sr, cr, sp, cp] = [Math.sin(-a / 2), Math.cos(a / 2), Math.sin(p / 2), Math.cos(p / 2)];
    window.__xr.controllers.right.quaternion.set(cr * sp, -sr * sp, sr * cp, cr * cp);
  }, [(deg * Math.PI) / 180, pitch]);
const wanted = () => page.evaluate(() => window.__game.input.state.steer);
await lean(0);
await wait(200);
check("upright controller steers straight", Math.abs(await wanted()) < 0.01);
await lean(45, 0);
await wait(200);
check("leaning right gives full right", (await wanted()) > 0.95, `${await wanted()}`);
await lean(-20);
await wait(200);
const half = await wanted();
check("leaning a little left gives a little left", half < -0.2 && half > -0.7, `${half}`);
s = await state();
check("leaning alone does not start the clock", s.time === 0);
await press("right", "a-button");
check("A makes the current grip straight ahead", Math.abs(await wanted()) < 0.01, `${await wanted()}`);
await lean(0);
await press("right", "a-button");

await lean(30);
await stick("right", 0, 0.8);
await wait(1200);
s = await state();
check("stick back reverses while leaning right steers right", s.speed < -0.2 && s.steer > 0.1, `${s.speed} ${s.steer}`);
await lean(0);
await press("right", "b-button");
s = await state();
check("B pauses", s.menu === "Paus");
const still = s;
await wait(500);
s = await state();
check("nothing moves while paused", s.z === still.z && s.time === still.time);
await page.evaluate(() => (window.__game.rig.speed = 0));
await press("right", "b-button");
await wait(400);
s = await state();
check("held stick does not drive on after the pause", s.menu === null && Math.abs(s.speed) < 0.02, `${s.speed}`);
await stick("right", 0, 0);
await wait(200);
await stick("right", 0, -0.8);
await wait(700);
s = await state();
check("stick forward drives forward", s.speed > 0.1, `${s.speed}`);

await stick("right", 0, 0);
await hold("right", "trigger", 0.8);
await wait(200);
await page.evaluate(() => window.__game.completeLevel());
await wait(300);
await hold("right", "trigger", 0);
await wait(300);
s = await state();
check("letting go of the pedal does not click the result", s.phase === "complete" && s.menu?.startsWith("I kaj!"));
await shot("result");
await press("right", "a-button");
await wait(300);
s = await state();
check("A starts the next level", s.phase === "playing" && s.level === 3, JSON.stringify(s));

const cost = await page.evaluate(async () => {
  const { info } = window.__game.renderer;
  info.autoReset = false;
  const frames = 10;
  const from = { ...info.render };
  info.reset();
  await new Promise((done) => {
    let n = 0;
    const session = window.__game.renderer.xr.getSession();
    const tick = () => (++n >= frames ? done() : session.requestAnimationFrame(tick));
    session.requestAnimationFrame(tick);
  });
  const r = { calls: Math.round(info.render.calls / frames), triangles: Math.round(info.render.triangles / frames) };
  info.autoReset = true;
  return r;
});
check("few enough draw calls for a standalone headset", cost.calls < 700, JSON.stringify(cost));

await page.evaluate(() => window.__game.vr.exit());
await wait(800);
s = await state();
check("leaving VR restores the page and camera", !s.vr && s.camera === "bird" && s.phase === "playing");
await shot("after");
await browser.close();
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
