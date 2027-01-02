export type Gear = "D" | "R";
export type CameraMode = "cab" | "bird";
/** Player adjustment of the overhead camera, relative to the automatic framing. */
export interface BirdView {
  /** Orbit angle around the yard; 0 = dock side up. */
  yaw: number;
  /** Elevation above the horizon (radians). */
  tilt: number;
  /** Distance multiplier; 1 = automatic framing of rig and dock. */
  zoom: number;
}
export type GamePhase = "menu" | "playing" | "complete" | "editor";

export interface Vec2 {
  x: number;
  z: number;
}

export interface Obb {
  x: number;
  z: number;
  heading: number;
  halfW: number;
  halfL: number;
}

export interface CircleObs {
  x: number;
  z: number;
  radius: number;
}

export type ObstacleVisual =
  | "wall"
  | "barrier"
  | "bollard"
  | "trailer"
  | "van"
  | "container"
  | "bumper"
  | "fence"
  | "crate";

export interface ObbObstacle extends Obb {
  kind: "obb";
  height: number;
  visual: ObstacleVisual;
  color?: number;
  label?: string;
}

export interface CircleObstacle extends CircleObs {
  kind: "circle";
  height: number;
  visual: ObstacleVisual;
  color?: number;
}

export type Obstacle = ObbObstacle | CircleObstacle;

export interface DockDef {
  x: number;
  z: number;
  heading: number;
  bay: number;
  width: number;
}

export interface SpawnDef {
  x: number;
  z: number;
  heading: number;
  trailerHeading: number;
}

export interface LevelDef {
  id: number;
  name: string;
  blurb: string;
  parTime: number;
  spawn: SpawnDef;
  dock: DockDef;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  warehouse: {
    side: "north" | "east" | "south" | "west";
    depth: number;
    bays: number;
    activeBay: number;
  };
  obstacles: Obstacle[];
  guides: Array<{ x: number; z: number; heading: number; length: number; width: number }>;
}

export type RigType = "semitrailer" | "dolly";

export interface RigState {
  x: number;
  z: number;
  heading: number;
  trailerHeading: number;
  dollyHeading: number;
  steer: number;
  speed: number;
  gear: Gear;
  rigType: RigType;
}

export interface ScoreState {
  time: number;
  omtag: number;
  collisions: number;
  started: boolean;
  lastMotion: "none" | "forward" | "reverse";
}

export interface BestRecord {
  time: number;
  omtag: number;
  stars: number;
  /** Missing in records from before an omtag cost time. */
  collisions?: number;
}

export interface DockStatus {
  distance: number;
  lateral: number;
  angle: number;
  aligned: number;
  inside: boolean;
  stopped: boolean;
}
