import { PENALTY } from "./run";
import type { BestRecord, BirdView, CameraMode } from "./types";

/** "best2": the level layouts changed, so records from the old layouts are not comparable. */
const PREFIX = "backa-lastbil-3d:best2:";

export function loadBest(levelId: number): BestRecord | null {
  try {
    const raw = localStorage.getItem(PREFIX + levelId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BestRecord;
    if (typeof parsed.time !== "number") return null;
    // Saved before an omtag cost time: add it, so that the record can be compared and beaten.
    if (parsed.collisions === undefined) parsed.time += parsed.omtag * PENALTY.omtag;
    return parsed;
  } catch {
    return null;
  }
}

/** Keeps the fastest run, and the most stars ever. */
export function saveBest(levelId: number, record: BestRecord): BestRecord {
  const prev = loadBest(levelId);
  const next = { ...(prev && prev.time <= record.time ? prev : record), stars: Math.max(prev?.stars ?? 0, record.stars) };
  localStorage.setItem(PREFIX + levelId, JSON.stringify({ ...next, collisions: next.collisions ?? 0 }));
  return next;
}

export function loadMute(): boolean {
  return localStorage.getItem("backa-lastbil-3d:mute") === "1";
}

export function saveMute(muted: boolean): void {
  localStorage.setItem("backa-lastbil-3d:mute", muted ? "1" : "0");
}

const CAMERA_KEY = "backa-lastbil-3d:camera";

export function loadCameraMode(): CameraMode {
  return localStorage.getItem(CAMERA_KEY) === "bird" ? "bird" : "cab";
}

export function saveCameraMode(mode: CameraMode): void {
  localStorage.setItem(CAMERA_KEY, mode);
}

const BIRD_KEY = "backa-lastbil-3d:bird";

export function loadBirdView(fallback: BirdView): BirdView {
  try {
    const saved = JSON.parse(localStorage.getItem(BIRD_KEY) ?? "null") as BirdView | null;
    const valid = saved && [saved.yaw, saved.tilt, saved.zoom].every((v) => Number.isFinite(v));
    return valid ? { yaw: saved.yaw, tilt: saved.tilt, zoom: saved.zoom } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}

export function saveBirdView(view: BirdView): void {
  localStorage.setItem(BIRD_KEY, JSON.stringify(view));
}
