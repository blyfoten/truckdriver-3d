import { TRACTOR, TRAILER } from "./physics";

export interface RigConfig {
  wheelbase: number;
  hitchFromRearAxle: number;
  trailerAxleLength: number;
  trailerRearOverhang: number;
  maxSteerDeg: number;
  tireTracks: boolean;
}

export interface RigPreset {
  id: string;
  name: string;
  blurb: string;
  config: Omit<RigConfig, "tireTracks">;
}

export const RIG_LIMITS = {
  wheelbase: { min: 3.0, max: 6.5, step: 0.05 },
  hitchFromRearAxle: { min: -1.2, max: 2.2, step: 0.05 },
  trailerAxleLength: { min: 3.0, max: 10.5, step: 0.05 },
  trailerRearOverhang: { min: 0.8, max: 3.5, step: 0.05 },
  maxSteerDeg: { min: 30, max: 55, step: 1 },
};

export const PRESETS: RigPreset[] = [
  {
    id: "standard",
    name: "Standard semitrailer",
    blurb: "Vändskiva strax framför bakaxeln och långt släp.",
    config: {
      wheelbase: 3.75,
      hitchFromRearAxle: -0.4,
      trailerAxleLength: 8.05,
      trailerRearOverhang: 3.2,
      maxSteerDeg: 40,
    },
  },
  {
    id: "city",
    name: "Kort stadsbil",
    blurb: "Kort axelavstånd, kort släp och stor styrvinkel.",
    config: {
      wheelbase: 3.2,
      hitchFromRearAxle: -0.25,
      trailerAxleLength: 5.4,
      trailerRearOverhang: 1.6,
      maxSteerDeg: 48,
    },
  },
  {
    id: "drawbar",
    name: "Dragstångssläp med överhäng",
    blurb: "Kopplingen sitter bakom bakaxeln och slår ut i kurvan.",
    config: {
      wheelbase: 4.2,
      hitchFromRearAxle: 1.45,
      trailerAxleLength: 4.6,
      trailerRearOverhang: 1.3,
      maxSteerDeg: 42,
    },
  },
];

const STORAGE_KEY = "backa-lastbil-3d:rig";

export function defaultRigConfig(): RigConfig {
  return { ...PRESETS[0].config, tireTracks: true };
}

export function clampRigConfig(config: RigConfig): RigConfig {
  return {
    wheelbase: clampRange(config.wheelbase, RIG_LIMITS.wheelbase),
    hitchFromRearAxle: clampRange(config.hitchFromRearAxle, RIG_LIMITS.hitchFromRearAxle),
    trailerAxleLength: clampRange(config.trailerAxleLength, RIG_LIMITS.trailerAxleLength),
    trailerRearOverhang: clampRange(config.trailerRearOverhang, RIG_LIMITS.trailerRearOverhang),
    maxSteerDeg: clampRange(config.maxSteerDeg, RIG_LIMITS.maxSteerDeg),
    tireTracks: Boolean(config.tireTracks),
  };
}

export function applyRigConfig(config: RigConfig): RigConfig {
  const next = clampRigConfig(config);
  TRACTOR.wheelbase = next.wheelbase;
  TRACTOR.hitchOffset = -next.hitchFromRearAxle;
  TRACTOR.rearOverhang = Math.max(1.02, next.hitchFromRearAxle + 0.4);
  TRACTOR.maxSteer = (next.maxSteerDeg * Math.PI) / 180;
  TRAILER.kingpinToAxle = next.trailerAxleLength;
  TRAILER.kingpinToRear = next.trailerAxleLength + next.trailerRearOverhang;
  TRAILER.kingpinToFront = next.hitchFromRearAxle > 0.15 ? 0.55 : 0.92;
  return next;
}

export function loadRigConfig(): RigConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return applyRigConfig(defaultRigConfig());
    const parsed = JSON.parse(raw) as RigConfig;
    return applyRigConfig({ ...defaultRigConfig(), ...parsed });
  } catch {
    return applyRigConfig(defaultRigConfig());
  }
}

export function saveRigConfig(config: RigConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clampRigConfig(config)));
}

function clampRange(value: number, range: { min: number; max: number }): number {
  return Math.max(range.min, Math.min(range.max, value));
}
