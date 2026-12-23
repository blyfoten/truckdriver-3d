import type { BestRecord } from "./types";

const PREFIX = "backa-lastbil-3d:best:";

export function loadBest(levelId: number): BestRecord | null {
  try {
    const raw = localStorage.getItem(PREFIX + levelId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BestRecord;
    if (typeof parsed.time !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveBest(levelId: number, record: BestRecord): BestRecord {
  const prev = loadBest(levelId);
  const next: BestRecord = prev
    ? {
        time: Math.min(prev.time, record.time),
        omtag: Math.min(prev.omtag, record.omtag),
        stars: Math.max(prev.stars, record.stars),
      }
    : record;
  localStorage.setItem(PREFIX + levelId, JSON.stringify(next));
  return next;
}

export function loadMute(): boolean {
  return localStorage.getItem("backa-lastbil-3d:mute") === "1";
}

export function saveMute(muted: boolean): void {
  localStorage.setItem("backa-lastbil-3d:mute", muted ? "1" : "0");
}
