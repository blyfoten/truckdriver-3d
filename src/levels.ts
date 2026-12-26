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
    blurb: "Du står tvärs mot kajen. Kör fram en bit och backa runt hörnet till kaj 3.",
    parTime: 75,
    // Facing -X, i.e. 90° to the dock, with the dock on the driver's (left) side.
    spawn: { x: 2, z: -6, heading: -Math.PI / 2, trailerHeading: -Math.PI / 2 },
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
    parTime: 85,
    spawn: { x: -13, z: -14, heading: 0, trailerHeading: 0 },
    dock: { x: 20.6, z: 2.2, heading: -Math.PI / 2, bay: 2, width: 4.0 },
    bounds: { minX: -32, maxX: 25, minZ: -32, maxZ: 32 },
    warehouse: { side: "east", depth: 8, bays: 4, activeBay: 2 },
    obstacles: [
      ...boundsWalls(-32, 25, -32, 32),
      parkedTrailer(13.2, 7.4, -Math.PI / 2, 0x7d8791),
      parkedTrailer(13.2, -3.0, -Math.PI / 2, 0x5f6b76),
      parkedTrailer(-27, 8, 0, 0x8e979f),
      container(-27, -10, 0, 0x2f5d7a),
      bollard(5.6, 6.6),
      bollard(5.6, -2.2),
      barrier(14, 22, Math.PI / 2, 6),
    ],
    guides: [
      { x: 8, z: 2.2, heading: -Math.PI / 2, length: 22, width: 0.16 },
      { x: 13, z: 4.2, heading: -Math.PI / 2, length: 14, width: 0.1 },
      { x: 13, z: 0.2, heading: -Math.PI / 2, length: 14, width: 0.1 },
    ],
  },
  {
    id: 3,
    name: "Trång industriport",
    blurb: "Backa genom porten mellan pollarna och hela vägen in till kaj 4.",
    parTime: 100,
    spawn: { x: 4, z: -16, heading: -Math.PI / 2, trailerHeading: -Math.PI / 2 },
    dock: { x: -1.2, z: 20.6, heading: Math.PI, bay: 4, width: 3.7 },
    bounds: { minX: -30, maxX: 26, minZ: -36, maxZ: 25 },
    warehouse: { side: "north", depth: 8, bays: 5, activeBay: 4 },
    obstacles: [
      ...boundsWalls(-30, 26, -36, 25),
      wall(-17, 2.3, 0, 0.28, 12.7, 2.2),
      wall(13.95, 2.3, 0, 0.28, 11.75, 2.2),
      bollard(-3.9, 1.2),
      bollard(1.7, 1.2),
      bollard(-3.9, 3.4),
      bollard(1.7, 3.4),
      van(12, -4.5, 0.05),
      parkedTrailer(-13.5, 12, Math.PI, 0x707a84),
      container(13.8, 12.5, 0, 0x6a4030),
      barrier(-19, -4, Math.PI / 2, 3.2),
      bollard(-5.4, 16.5),
      bollard(3.2, 16.5),
    ],
    guides: [
      { x: -1.2, z: 7, heading: Math.PI, length: 26, width: 0.14 },
      { x: -3.05, z: 14, heading: Math.PI, length: 12, width: 0.1 },
      { x: 0.65, z: 14, heading: Math.PI, length: 12, width: 0.1 },
    ],
  },
  {
    id: 4,
    name: "Mästarprovet",
    blurb: "In genom grinden, förbi kajen och backa in på blindsidan mellan två trailers.",
    parTime: 115,
    // Facing +X: the dock ends up on the passenger (right) side, a blind-side reverse.
    spawn: { x: -22, z: -10, heading: Math.PI / 2, trailerHeading: Math.PI / 2 },
    dock: { x: 0, z: 22, heading: Math.PI, bay: 3, width: 3.7 },
    bounds: { minX: -44, maxX: 36, minZ: -30, maxZ: 27 },
    warehouse: { side: "north", depth: 8, bays: 5, activeBay: 3 },
    obstacles: [
      ...boundsWalls(-44, 36, -30, 27),
      // Entrance gate
      wall(-15, 10, Math.PI / 2, 0.28, 16.4, 2.2),
      wall(-15, -21.8, Math.PI / 2, 0.28, 8, 2.2),
      bollard(-14, -7),
      bollard(-14, -13.2),
      // Neighbours docked on both sides of the free bay
      parkedTrailer(-6, 14.6, Math.PI, 0x6f7b86),
      parkedTrailer(6, 14.6, Math.PI, 0x9aa3ad),
      parkedTrailer(12, 14.6, Math.PI, 0x7d8791),
      bollard(-3.6, 7),
      bollard(3.6, 7),
      // Containers along the far side limit how wide you can swing
      container(-6, -27.6, Math.PI / 2, 0x2f5d7a),
      container(1, -27.6, Math.PI / 2, 0x8a3b32),
      container(8, -27.6, Math.PI / 2, 0x3d6b4f),
      van(31, 14, Math.PI),
    ],
    guides: [
      { x: 0, z: 9, heading: Math.PI, length: 22, width: 0.16 },
      { x: -1.85, z: 15, heading: Math.PI, length: 13, width: 0.1 },
      { x: 1.85, z: 15, heading: Math.PI, length: 13, width: 0.1 },
    ],
  },
];

export function getLevel(id: number): LevelDef {
  const level = LEVELS.find((item) => item.id === id);
  if (!level) return LEVELS[0];
  return level;
}
