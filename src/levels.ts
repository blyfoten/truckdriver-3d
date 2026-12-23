import type { LevelDef, Obstacle } from "./types";

function wall(
  x: number,
  z: number,
  heading: number,
  halfL: number,
  halfW: number,
  height = 2.4,
): Obstacle {
  return { kind: "obb", x, z, heading, halfL, halfW, height, visual: "wall" };
}

function barrier(x: number, z: number, heading: number, halfL: number, halfW = 0.28): Obstacle {
  return { kind: "obb", x, z, heading, halfL, halfW, height: 0.95, visual: "barrier" };
}

function bollard(x: number, z: number): Obstacle {
  return { kind: "circle", x, z, radius: 0.22, height: 1.05, visual: "bollard" };
}

function parkedTrailer(
  x: number,
  z: number,
  heading: number,
  color = 0x8b939c,
): Obstacle {
  return {
    kind: "obb",
    x,
    z,
    heading,
    halfW: 1.28,
    halfL: 6.7,
    height: 4.0,
    visual: "trailer",
    color,
  };
}

function van(x: number, z: number, heading: number): Obstacle {
  return {
    kind: "obb",
    x,
    z,
    heading,
    halfW: 1.05,
    halfL: 2.7,
    height: 2.3,
    visual: "van",
    color: 0xd8d2c4,
  };
}

function container(x: number, z: number, heading: number, color: number): Obstacle {
  return {
    kind: "obb",
    x,
    z,
    heading,
    halfW: 1.22,
    halfL: 3.05,
    height: 2.6,
    visual: "container",
    color,
  };
}

function boundsWalls(minX: number, maxX: number, minZ: number, maxZ: number): Obstacle[] {
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const hx = (maxX - minX) * 0.5;
  const hz = (maxZ - minZ) * 0.5;
  return [
    wall(cx, maxZ, 0, 0.38, hx + 0.4, 4.0),
    wall(cx, minZ, 0, 0.38, hx + 0.4, 4.0),
    wall(maxX, cz, Math.PI / 2, 0.38, hz + 0.4, 4.0),
    wall(minX, cz, Math.PI / 2, 0.38, hz + 0.4, 4.0),
  ];
}

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: "Öppen gårdsplan",
    blurb: "Lär dig speglarna. Backa rakt mot kaj 3 med en liten sidoförskjutning.",
    parTime: 55,
    spawn: { x: 3.4, z: -4.5, heading: Math.PI, trailerHeading: Math.PI },
    dock: { x: 0, z: 23.4, heading: Math.PI, bay: 3, width: 4.3 },
    bounds: { minX: -26, maxX: 26, minZ: -34, maxZ: 28 },
    warehouse: { side: "north", depth: 8, bays: 5, activeBay: 3 },
    obstacles: [
      ...boundsWalls(-26, 26, -34, 28),
      parkedTrailer(-16.5, 8, Math.PI, 0x6f7b86),
      parkedTrailer(17.2, 6, Math.PI, 0x9aa3ad),
      container(-18, -12, 0.1, 0x3d6b4f),
      container(19, -14, -0.05, 0x8a3b32),
      bollard(-8, 18),
      bollard(8, 18),
    ],
    guides: [
      { x: 0, z: 8, heading: Math.PI, length: 28, width: 0.18 },
      { x: -2.3, z: 16, heading: Math.PI, length: 14, width: 0.12 },
      { x: 2.3, z: 16, heading: Math.PI, length: 14, width: 0.12 },
    ],
  },
  {
    id: 2,
    name: "Vinkelbackning 90°",
    blurb: "Klassisk 90-gradersbackning in i gränden mellan två uppställda trailers.",
    parTime: 80,
    spawn: { x: -10, z: -6.5, heading: 0, trailerHeading: 0 },
    dock: { x: 20.6, z: 2.2, heading: -Math.PI / 2, bay: 2, width: 4.0 },
    bounds: { minX: -24, maxX: 25, minZ: -24, maxZ: 22 },
    warehouse: { side: "east", depth: 8, bays: 4, activeBay: 2 },
    obstacles: [
      ...boundsWalls(-24, 25, -24, 22),
      parkedTrailer(11.5, 6.55, -Math.PI / 2, 0x7d8791),
      parkedTrailer(11.5, -2.15, -Math.PI / 2, 0x5f6b76),
      parkedTrailer(-16, 10, 0, 0x8e979f),
      container(-18, -6, Math.PI / 2, 0x2f5d7a),
      bollard(4.2, 6.4),
      bollard(4.2, -2.0),
      barrier(-2, 16, 0, 6),
    ],
    guides: [
      { x: 8, z: 2.2, heading: -Math.PI / 2, length: 16, width: 0.16 },
      { x: 14, z: 4.15, heading: -Math.PI / 2, length: 12, width: 0.1 },
      { x: 14, z: 0.25, heading: -Math.PI / 2, length: 12, width: 0.1 },
    ],
  },
  {
    id: 3,
    name: "Trång industriport",
    blurb: "Passera porten mellan pollare, undvik skåpbilen och backa in med liten marginal.",
    parTime: 95,
    spawn: { x: 0.4, z: -9.2, heading: 0, trailerHeading: 0 },
    dock: { x: -1.2, z: 20.6, heading: Math.PI, bay: 4, width: 3.7 },
    bounds: { minX: -20, maxX: 20, minZ: -22, maxZ: 25 },
    warehouse: { side: "north", depth: 8, bays: 5, activeBay: 4 },
    obstacles: [
      ...boundsWalls(-20, 20, -22, 25),
      wall(-11.2, 1.2, 0, 0.28, 8.6, 2.2),
      wall(11.4, 1.2, 0, 0.28, 8.4, 2.2),
      bollard(-2.85, 1.2),
      bollard(2.85, 1.2),
      bollard(-2.85, 3.4),
      bollard(2.85, 3.4),
      van(9.4, -4.5, 0.05),
      parkedTrailer(-13.5, 12, Math.PI, 0x707a84),
      container(13.8, 12.5, 0, 0x6a4030),
      barrier(-8, -8, 0.4, 3.2),
      bollard(-5.4, 16.5),
      bollard(3.2, 16.5),
    ],
    guides: [
      { x: 0, z: 1.2, heading: 0, length: 5.2, width: 0.14 },
      { x: -1.2, z: 12, heading: Math.PI, length: 14, width: 0.12 },
    ],
  },
  {
    id: 4,
    name: "Mästarprovet",
    blurb: "S-kurva, snäv gård och sned lastkaj. Ett omtag för mycket syns direkt.",
    parTime: 120,
    spawn: { x: -11.5, z: -4.8, heading: 0.05, trailerHeading: 0.02 },
    dock: { x: 12.8, z: 18.4, heading: Math.PI - 0.48, bay: 1, width: 3.55 },
    bounds: { minX: -22, maxX: 22, minZ: -22, maxZ: 24 },
    warehouse: { side: "north", depth: 8, bays: 4, activeBay: 1 },
    obstacles: [
      ...boundsWalls(-22, 22, -22, 24),
      barrier(-6.5, -8, 0.15, 7.2),
      barrier(5.8, -2.5, -0.55, 6.4),
      barrier(-4.2, 5.5, 0.7, 6.0),
      barrier(7.4, 10.2, -0.2, 5.2),
      parkedTrailer(-15.5, 8, 0.1, 0x66717b),
      parkedTrailer(16.2, 4, Math.PI, 0x7a848e),
      van(-8.5, 14.5, 1.2),
      container(2, -16, 0, 0x345e48),
      bollard(-1.2, -1.5),
      bollard(1.6, 3.2),
      bollard(3.8, 8.4),
      bollard(9.6, 14.8),
      bollard(15.6, 15.2),
    ],
    guides: [
      { x: -8, z: -10, heading: 0.2, length: 8, width: 0.12 },
      { x: 0, z: 2, heading: 0.7, length: 8, width: 0.12 },
      { x: 8, z: 12, heading: -0.4, length: 8, width: 0.12 },
    ],
  },
];

export function getLevel(id: number): LevelDef {
  const level = LEVELS.find((item) => item.id === id);
  if (!level) return LEVELS[0];
  return level;
}
