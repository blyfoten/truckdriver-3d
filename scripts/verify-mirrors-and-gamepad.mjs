/**
 * Headless verification: cab-view mirror screenshots + mocked LT reverse.
 * Run with preview server on :4173
 */
import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.ARTIFACT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });

const BASE = process.env.APP_URL || "http://127.0.0.1:4173/";

async function waitForWebGL(page) {
  await page.waitForSelector("#app canvas", { timeout: 20000 });
  await page.waitForTimeout(800);
}

async function startCabLevel(page) {
  // Click first level card if on menu
  const card = page.locator(".level-card").first();
  if (await card.count()) {
    await card.click();
    await page.waitForTimeout(1200);
  }
  // Ensure cab camera
  const cam = page.locator("#hud-cam");
  const label = (await cam.textContent())?.trim();
  if (label && label !== "Hyttvy") {
    await page.locator("#btn-camera").click();
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(
    () => {
      const app = document.getElementById("app");
      return Boolean(app?.classList.contains("playing") && app?.classList.contains("cab"));
    },
    { timeout: 15000 },
  );
}

function installMockGamepad(page, { lt = 0, rt = 0 } = {}) {
  return page.evaluate(
    ({ lt, rt }) => {
      const button = (value) => ({
        pressed: value > 0.1,
        touched: value > 0.05,
        value,
      });
      const pad = {
        id: "Mock DualSense",
        index: 0,
        connected: true,
        mapping: "standard",
        timestamp: performance.now(),
        axes: [0, 0, 0, 0, lt, rt],
        buttons: Array.from({ length: 17 }, (_, i) => {
          if (i === 6) return button(lt);
          if (i === 7) return button(rt);
          return button(0);
        }),
        vibrationActuator: null,
      };
      navigator.getGamepads = () => [pad, null, null, null];
      window.dispatchEvent(new Event("gamepadconnected"));
    },
    { lt, rt },
  );
}

async function readHud(page) {
  return page.evaluate(() => ({
    gear: document.querySelector("#hud-gear")?.textContent?.trim() ?? "",
    cam: document.querySelector("#hud-cam")?.textContent?.trim() ?? "",
    art: document.querySelector("#hud-art")?.textContent?.trim() ?? "",
    hasCab: document.getElementById("app")?.classList.contains("cab") ?? false,
  }));
}

async function measureMirrors(page) {
  return page.evaluate(() => {
    const app = document.getElementById("app");
    const canvas = app?.querySelector("canvas");
    const caption = document.querySelector(".mirrors-caption");
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    // Infer overlay layout from caption padding + known NDC math is hard;
    // instead expose last layout via a debug hook if present, else measure caption.
    const cs = caption ? getComputedStyle(caption) : null;
    return {
      canvasW: Math.round(rect.width),
      canvasH: Math.round(rect.height),
      captionTop: cs?.top ?? null,
      captionDisplay: cs?.display ?? null,
      debug: window.__mirrorLayout ?? null,
    };
  });
}

const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const results = { gamepad: null, desktop: null, mobile: null };

try {
  // --- Desktop cab mirrors ---
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await waitForWebGL(page);
    await startCabLevel(page);
    await page.waitForTimeout(1500);
    const desktopPath = path.join(outDir, "cab-mirrors-desktop.png");
    await page.screenshot({ path: desktopPath, fullPage: false });
    results.desktop = { path: desktopPath, hud: await readHud(page), mirrors: await measureMirrors(page) };
    await context.close();
  }

  // --- Mobile landscape cab mirrors ---
  {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await waitForWebGL(page);
    await startCabLevel(page);
    await page.waitForTimeout(1500);
    const mobilePath = path.join(outDir, "cab-mirrors-mobile-landscape.png");
    await page.screenshot({ path: mobilePath, fullPage: false });
    results.mobile = { path: mobilePath, hud: await readHud(page), mirrors: await measureMirrors(page) };
    await context.close();
  }

  // --- Mobile portrait ---
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await waitForWebGL(page);
    await startCabLevel(page);
    await page.waitForTimeout(1500);
    const portraitPath = path.join(outDir, "cab-mirrors-mobile-portrait.png");
    await page.screenshot({ path: portraitPath, fullPage: false });
    results.portrait = { path: portraitPath, hud: await readHud(page) };
    await context.close();
  }

  // --- Mock LT → reverse gear + motion ---
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await waitForWebGL(page);
    await startCabLevel(page);
    // Ensure the game loop has focus / a few frames before sampling pads.
    await page.locator("#view").click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);

    // Expose rig speed/gear for sampling
    await page.evaluate(() => {
      window.__gameProbe = () => {
        const gear = document.querySelector("#hud-gear")?.textContent?.trim() ?? "";
        return { gear };
      };
    });

    const before = await page.evaluate(() => window.__gameProbe());
    await installMockGamepad(page, { lt: 1, rt: 0 });

    // Hold LT for ~2s of game frames (reinstall so timestamp/values stay fresh).
    for (let i = 0; i < 50; i++) {
      await installMockGamepad(page, { lt: 1, rt: 0 });
      await page.waitForTimeout(40);
    }

    const after = await page.evaluate(() => window.__gameProbe());
    const gearIsReverse = /R/.test(after.gear) && /Back/i.test(after.gear);
    results.gamepad = {
      before,
      after,
      gearIsReverse,
      ok: gearIsReverse,
    };

    if (!gearIsReverse) {
      throw new Error(`LT mock did not shift to reverse. before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
    }
    await context.close();
  }

  console.log(JSON.stringify(results, null, 2));
  console.log("\nVerification OK");
} finally {
  await browser.close();
}
