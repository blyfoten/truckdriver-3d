/** How much the graphics may cost. "high" adds the whole image pipeline in post.ts. */
export type Quality = "high" | "medium" | "low";

export interface QualitySettings {
  /** Ambient occlusion, bloom, sun shafts and depth of field. */
  post: boolean;
  ambientOcclusion: boolean;
  /** Sharpness of what puddles mirror, as a share of the picture's. */
  reflections: number;
  /** Draw the mirrored world every n:th frame. */
  reflectionEvery: number;
  shadowMap: number;
  maxPixelRatio: number;
  /** Share of the screen's own sharpness that is drawn. */
  sharpness: number;
  /** Update one mirror per frame instead of both. */
  mirrorsTakeTurns: boolean;
  /** Largest texture side; bigger photos are scaled down when loaded. */
  maxTexture: number;
  trees: number;
  leaves: number;
}

export const QUALITY: Record<Quality, QualitySettings> = {
  high: { post: true, ambientOcclusion: true, reflections: 0.5, reflectionEvery: 1, shadowMap: 4096, maxPixelRatio: 2, sharpness: 1, mirrorsTakeTurns: false, maxTexture: 8192, trees: 1, leaves: 1 },
  medium: { post: true, ambientOcclusion: false, reflections: 0.4, reflectionEvery: 2, shadowMap: 2048, maxPixelRatio: 1.25, sharpness: 1, mirrorsTakeTurns: true, maxTexture: 8192, trees: 0.8, leaves: 0.6 },
  low: { post: false, ambientOcclusion: false, reflections: 0.3, reflectionEvery: 3, shadowMap: 1536, maxPixelRatio: 2, sharpness: 0.85, mirrorsTakeTurns: true, maxTexture: 1024, trees: 0.42, leaves: 0.35 },
};

const KEY = "backa-lastbil-3d:quality";

export function pixelRatio(quality: Quality): number {
  const { maxPixelRatio, sharpness } = QUALITY[quality];
  return Math.min(window.devicePixelRatio, maxPixelRatio) * sharpness;
}

export type QualityChoice = Quality | "auto";

export function loadQualityChoice(): QualityChoice {
  // ?grafik=high tries a level without saving it.
  const asked = new URLSearchParams(location.search).get("grafik");
  for (const value of [asked, safeRead()]) {
    if (value === "high" || value === "medium" || value === "low" || value === "auto") return value;
  }
  return "auto";
}

export function saveQualityChoice(choice: QualityChoice): void {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // Private browsing: the choice lasts until the page is closed.
  }
}

function safeRead(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Starting point for "auto"; the game then steps down if the frame rate is too low. */
export function guessQuality(): Quality {
  const headset = /OculusBrowser|Quest|Pico/i.test(navigator.userAgent);
  return headset || window.matchMedia("(pointer: coarse)").matches ? "low" : "high";
}
