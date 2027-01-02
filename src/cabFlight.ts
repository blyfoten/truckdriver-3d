import * as THREE from "three";
import { TRACTOR } from "./physics";

/** Seconds for one flight between the cab and the overhead camera. */
export const FLIGHT_TIME = 1.9;

/** Side glass in tractor space: +X is driver-left, +Z forward (see truckMesh.ts). */
const GLASS_X = 1.2;

export type FlightRoute = "window" | "windshield";

interface Pose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

/**
 * Camera flight between the overhead view and the driver's eye: in through a side window, out
 * through the windshield. `progress` runs 0 (overhead) to 1 (eye), and turning round mid-flight
 * retraces the same route. Everything near the cab is in tractor space, so the truck may drive.
 */
export class CabFlight {
  /** The camera is behind the glass, so the interior replaces the exterior shell. */
  inside: boolean;
  private progress: number;
  private readonly route: FlightRoute;
  private toCab: boolean;
  private readonly side: 1 | -1;

  /** `side` picks the side window: +1 driver-left, -1 driver-right. */
  constructor(route: FlightRoute, toCab: boolean, side: 1 | -1) {
    this.route = route;
    this.toCab = toCab;
    this.side = side;
    this.progress = toCab ? 0 : 1;
    this.inside = !toCab;
  }

  reverse(toCab: boolean): void {
    this.toCab = toCab;
  }

  /** Returns true when the flight has arrived. */
  advance(dt: number): boolean {
    this.progress = THREE.MathUtils.clamp(this.progress + (this.toCab ? dt : -dt) / FLIGHT_TIME, 0, 1);
    return this.progress === (this.toCab ? 1 : 0);
  }

  /** Poses `cam` and returns how far (0..1) its field of view is towards the cab camera's. */
  apply(cam: THREE.Camera, tractor: THREE.Object3D, overhead: Pose, eye: Pose): number {
    tractor.updateWorldMatrix(true, false);
    const local = (p: THREE.Vector3) => tractor.worldToLocal(p.clone());
    // The rig editor can change the wheelbase, which moves the cab.
    const cabZ = TRACTOR.wheelbase - 0.15;
    const windshieldZ = cabZ + 1.09;
    const via =
      this.route === "window"
        ? [new THREE.Vector3(this.side * GLASS_X, 2.46, cabZ + 0.12), new THREE.Vector3(this.side * 2.7, 3.5, cabZ + 0.3)]
        : [new THREE.Vector3(0, 2.42, windshieldZ), new THREE.Vector3(0, 3.5, windshieldZ + 2.4)];
    const curve = new THREE.CatmullRomCurve3([local(eye.position), ...via, local(overhead.position)], false, "centripetal");
    curve.arcLengthDivisions = 300;
    const length = curve.getLength();

    // Distance to the eye shrinks by a constant ratio, which looks like constant speed on screen.
    const e = THREE.MathUtils.smootherstep(this.progress, 0, 1);
    const near = 2;
    const distance = near * ((length / near + 1) ** (1 - e) - 1);
    // Rounding can put the last step a hair outside the curve, which has no points there.
    const p = curve.getPointAt(THREE.MathUtils.clamp(distance / length, 0, 1));
    this.inside = this.route === "window" ? Math.abs(p.x) < GLASS_X : p.y < 3 && p.z < windshieldZ - (p.y - 2.46) * 0.18;
    cam.position.copy(tractor.localToWorld(p));

    // Look at the cab on the way, and straight ahead near the driver's seat.
    const look = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(cam.position, eye.position, new THREE.Vector3(0, 1, 0)),
    );
    const smoothstep = THREE.MathUtils.smoothstep;
    if (this.route === "window") {
      cam.quaternion.copy(overhead.quaternion).slerp(look, smoothstep(this.progress, 0, 0.45));
      cam.quaternion.slerp(eye.quaternion, 1 - smoothstep(distance, 0.3, 3.4));
    } else {
      cam.quaternion.copy(eye.quaternion).slerp(overhead.quaternion, smoothstep(distance, 1.6, Math.min(20, length)));
    }
    return 1 - smoothstep(distance, 0, 12);
  }
}
