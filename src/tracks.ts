import * as THREE from "three";
import { headingForward, headingRight } from "./math";
import { TRACTOR, trailerAxle, dollyAxlePosition } from "./physics";
import type { RigState } from "./types";

export class TireTracks {
  readonly group = new THREE.Group();
  enabled = true;
  private lastX = 0;
  private lastZ = 0;
  private count = 0;
  private readonly material = new THREE.MeshBasicMaterial({
    color: 0x121417,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  reset(): void {
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    this.count = 0;
    this.lastX = 0;
    this.lastZ = 0;
  }

  stamp(state: RigState): void {
    if (!this.enabled) return;
    const dx = state.x - this.lastX;
    const dz = state.z - this.lastZ;
    if (this.count > 0 && dx * dx + dz * dz < 0.06) return;
    this.lastX = state.x;
    this.lastZ = state.z;
    // Single rear drive axle at state origin + single front steer axle.
    this.dropPair(state.x, state.z, state.heading, 1.18);
    const fwd = headingForward(state.heading);
    this.dropPair(
      state.x + fwd.x * TRACTOR.wheelbase,
      state.z + fwd.z * TRACTOR.wheelbase,
      state.heading,
      1.18,
    );

    if (state.rigType === "dolly") {
      const dollyAxle = dollyAxlePosition(state);
      this.dropPair(dollyAxle.x, dollyAxle.z, state.dollyHeading, 1.0);
    }

    const axle = trailerAxle(state);
    this.dropPair(axle.x, axle.z, state.trailerHeading, 1.18);

    const maxTracks = state.rigType === "dolly" ? 650 : 520;
    if (this.group.children.length > maxTracks) {
      const old = this.group.children[0];
      this.group.remove(old);
      if (old instanceof THREE.Mesh) old.geometry.dispose();
    }
  }

  private dropPair(x: number, z: number, heading: number, halfTrack: number): void {
    const right = headingRight(heading);
    this.drop(x + right.x * halfTrack, z + right.z * halfTrack, heading);
    this.drop(x - right.x * halfTrack, z - right.z * halfTrack, heading);
  }

  private drop(x: number, z: number, heading: number): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.72), this.material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -heading;
    mesh.position.set(x, 0.025, z);
    this.group.add(mesh);
    this.count += 1;
  }
}
