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
      probe: window.__mirrorProbe ?? null,
    };
  });
}

async function waitForMirrorProbe(page) {
  await page.waitForFunction(
    () => window.__mirrorProbe && typeof window.__mirrorProbe.ok === "boolean",
    { timeout: 10000 },
  );
  return page.evaluate(() => window.__mirrorProbe);
}

function assertMirrorSides(probe, label) {
  if (!probe?.ok) {
    throw new Error(
      `${label}: mirror side geometry failed ` +
        `leftOnDriverLeft=${probe?.leftOnDriverLeft} rightOnDriverRight=${probe?.rightOnDriverRight} ` +
        `leftLooksOutward=${probe?.leftLooksOutward} rightLooksOutward=${probe?.rightLooksOutward} ` +
        `leftLateral=${probe?.leftLateral} rightLateral=${probe?.rightLateral} ` +
        `leftLookLateral=${probe?.leftLookLateral} rightLookLateral=${probe?.rightLookLateral}`,
    );
  }
}

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
  // CHROME_ARGS="--use-angle=gl-egl --ignore-gpu-blocklist" uses the real GPU (much faster).
  args: process.env.CHROME_ARGS?.split(" ") ?? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const results = { gamepad: null, desktop: null, mobile: null, mirrorSides: null };

try {
  // --- Desktop cab mirrors + left/right side geometry ---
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
    const probe = await waitForMirrorProbe(page);
    assertMirrorSides(probe, "desktop");
    results.mirrorSides = probe;
    const desktopPath = path.join(outDir, "cab-mirrors-desktop.png");
    await page.screenshot({ path: desktopPath, fullPage: false });
    results.desktop = {
      path: desktopPath,
      hud: await readHud(page),
      mirrors: await measureMirrors(page),
      probe,
    };
    await context.close();
  }

  // --- Trailer swung toward driver-left: left mirror should show more trailer ---
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await waitForWebGL(page);
    await startCabLevel(page);
    // Color poles: magenta on driver-left, cyan on driver-right. After horizontal
    // mirror flip the left housing must still be dominated by magenta (left pole),
    // not cyan — proving the left camera sees the left flank.
    const colorCheck = await page.evaluate(() => {
      const game = window.__game;
      if (!game?.placeMirrorSideMarkers || !game?.sampleMirrorAverage) {
        throw new Error("mirror marker/sample hooks missing");
      }
      // Compare against the same view without poles, so the yard scenery cancels out.
      game.setTrailerArticulation(0);
      const baseLeft = game.sampleMirrorAverage("left", "full");
      const baseRight = game.sampleMirrorAverage("right", "full");
      const minus = (a, b) => ({ r: a.r - b.r, g: a.g - b.g, b: a.b - b.b });
      game.placeMirrorSideMarkers();
      // Re-render mirrors once with markers visible.
      game.setTrailerArticulation(0);
      // Full RT averages: rearward lookAt mirrors screen X, so flank poles land in
      // the "inner" unflipped half — full-frame magenta/cyan bias is the robust signal.
      const left = minus(game.sampleMirrorAverage("left", "full"), baseLeft);
      const right = minus(game.sampleMirrorAverage("right", "full"), baseRight);
      // Magenta = high R+B, low G. Cyan = high G+B, low R.
      const leftMagenta = left.r + left.b - 2 * left.g;
      const leftCyan = left.g + left.b - 2 * left.r;
      const rightMagenta = right.r + right.b - 2 * right.g;
      const rightCyan = right.g + right.b - 2 * right.r;
      return {
        left,
        right,
        leftMagenta,
        leftCyan,
        rightMagenta,
        rightCyan,
        // Left cam must prefer magenta (driver-left pole); right cam cyan (driver-right).
        leftSeesMagenta: leftMagenta > leftCyan + 8 && leftMagenta > rightMagenta,
        rightSeesCyan: rightCyan > rightMagenta + 8 && rightCyan > leftCyan,
      };
    });
    if (!colorCheck.leftSeesMagenta || !colorCheck.rightSeesCyan) {
      throw new Error(
        `Mirror color side check failed (left should see magenta pole, right cyan): ${JSON.stringify(colorCheck)}`,
      );
    }

    await page.evaluate(() => window.__game.setTrailerArticulation(-0.6));
    await page.waitForFunction(() => {
      const t = document.querySelector("#hud-art")?.textContent?.trim() ?? "";
      const n = Number.parseFloat(t.replace(/[^\d.-]/g, ""));
      return Number.isFinite(n) && n < -15;
    }, { timeout: 5000 });
    const probe = await waitForMirrorProbe(page);
    assertMirrorSides(probe, "articulated");
    const artText = await page.evaluate(() => document.querySelector("#hud-art")?.textContent?.trim());
    const angledPath = path.join(outDir, "cab-mirrors-trailer-left-swing.png");
    await page.screenshot({ path: angledPath, fullPage: false });
    results.articulated = {
      path: angledPath,
      hud: await readHud(page),
      probe,
      art: artText,
      colorCheck,
    };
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
    const probe = await waitForMirrorProbe(page);
    assertMirrorSides(probe, "mobile-landscape");
    const mobilePath = path.join(outDir, "cab-mirrors-mobile-landscape.png");
    await page.screenshot({ path: mobilePath, fullPage: false });
    results.mobile = {
      path: mobilePath,
      hud: await readHud(page),
      mirrors: await measureMirrors(page),
      probe,
    };
    await context.close();
  }

  // --- Tablet portrait (phones must be turned, see below) ---
  {
    const context = await browser.newContext({
      viewport: { width: 820, height: 1180 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await waitForWebGL(page);
    await startCabLevel(page);
    await page.waitForTimeout(1500);
    const probe = await waitForMirrorProbe(page);
    assertMirrorSides(probe, "tablet-portrait");
    const portraitPath = path.join(outDir, "cab-mirrors-tablet-portrait.png");
    await page.screenshot({ path: portraitPath, fullPage: false });
    results.portrait = { path: portraitPath, hud: await readHud(page), probe };
    await context.close();
  }

  // --- Phone portrait: the level waits behind "turn your phone", and starts once turned ---
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await waitForWebGL(page);
    await page.locator(".level-card").first().click();
    await page.locator(".rotate-screen").waitFor({ state: "visible", timeout: 10000 });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.locator(".rotate-screen").waitFor({ state: "hidden", timeout: 10000 });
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
