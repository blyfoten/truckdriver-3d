import * as THREE from "three";
import { headingForward, headingRight } from "./math";
import { TRACTOR, trailerAxle, dollyAxlePosition } from "./physics";
import type { RigState } from "./types";

/** Ring buffer size; at eight wheel tracks this is about 300 m of driving. */
const MAX_SEGMENTS = 9600;
const VERTS = 4;
/** Tractor travel between samples. Samples are joined, so this only affects how smooth curves are. */
const SAMPLE_SPACING = 0.25;
const TRACK_HALF_WIDTH = 0.18;
const TRACK_Y = 0.025;

interface Edge {
  lx: number;
  lz: number;
  rx: number;
  rz: number;
}

/**
 * Tyre marks as continuous ribbons, one per wheel track. Each segment starts on the exact edge
 * where the previous one ended, so there are no gaps whatever the speed or frame rate.
 * The oldest segments are overwritten when the buffer is full.
 */
export class TireTracks {
  readonly group = new THREE.Group();
  enabled = true;
  private last: { x: number; z: number } | null = null;
  private edges: Edge[] = [];
  private next = 0;
  private used = 0;
  private readonly positions: THREE.BufferAttribute;
  private readonly geometry = new THREE.BufferGeometry();

  constructor() {
    this.positions = new THREE.BufferAttribute(new Float32Array(MAX_SEGMENTS * VERTS * 3), 3);
    this.positions.setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(MAX_SEGMENTS * VERTS * 2);
    const index = new Uint16Array(MAX_SEGMENTS * 6);
    for (let i = 0; i < MAX_SEGMENTS; i++) {
      // Vertex order: old left, old right, new left, new right.
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
      const v = i * VERTS;
      index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6);
    }
    this.geometry.setAttribute("position", this.positions);
    this.geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    this.geometry.setIndex(new THREE.BufferAttribute(index, 1));
    this.geometry.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(
      this.geometry,
      new THREE.MeshBasicMaterial({
        map: softEdgeTexture(),
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        // Forward and reverse driving wind the ribbon in opposite directions.
        side: THREE.DoubleSide,
      }),
    );
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  /** Number of ribbon segments currently drawn. */
  get count(): number {
    return this.used;
  }

  reset(): void {
    this.last = null;
    this.edges = [];
    this.next = 0;
    this.used = 0;
    this.geometry.setDrawRange(0, 0);
  }

  stamp(state: RigState): void {
    if (!this.enabled) return;
    if (this.last && Math.hypot(state.x - this.last.x, state.z - this.last.z) < SAMPLE_SPACING) return;
    this.last = { x: state.x, z: state.z };

    const edges: Edge[] = [];
    const fwd = headingForward(state.heading);
    pushAxle(edges, state.x, state.z, state.heading, 1.18);
    pushAxle(
      edges,
      state.x + fwd.x * TRACTOR.wheelbase,
      state.z + fwd.z * TRACTOR.wheelbase,
      state.heading,
      1.18,
      state.heading - state.steer,
    );
    if (state.rigType === "dolly") {
      const dolly = dollyAxlePosition(state);
      pushAxle(edges, dolly.x, dolly.z, state.dollyHeading, 1.0);
    }
    const axle = trailerAxle(state);
    pushAxle(edges, axle.x, axle.z, state.trailerHeading, 1.18);

    if (this.edges.length === edges.length) {
      for (let i = 0; i < edges.length; i++) this.addSegment(this.edges[i], edges[i]);
      this.geometry.setDrawRange(0, this.used * 6);
      this.positions.needsUpdate = true;
    }
    this.edges = edges;
  }

  private addSegment(from: Edge, to: Edge): void {
    const offset = this.next * VERTS * 3;
    this.positions.array.set(
      [
        from.lx, TRACK_Y, from.lz,
        from.rx, TRACK_Y, from.rz,
        to.lx, TRACK_Y, to.lz,
        to.rx, TRACK_Y, to.rz,
      ],
      offset,
    );
    this.positions.addUpdateRange(offset, VERTS * 3);
    this.next = (this.next + 1) % MAX_SEGMENTS;
    this.used = Math.min(MAX_SEGMENTS, this.used + 1);
  }
}

/** Contact edges of the left and right wheel of an axle. `wheelHeading` differs on steered axles. */
function pushAxle(
  out: Edge[],
  x: number,
  z: number,
  heading: number,
  halfTrack: number,
  wheelHeading = heading,
): void {
  const axle = headingRight(heading);
  const across = headingRight(wheelHeading);
  for (const side of [1, -1]) {
    const cx = x + axle.x * halfTrack * side;
    const cz = z + axle.z * halfTrack * side;
    out.push({
      lx: cx + across.x * TRACK_HALF_WIDTH,
      lz: cz + across.z * TRACK_HALF_WIDTH,
      rx: cx - across.x * TRACK_HALF_WIDTH,
      rz: cz - across.z * TRACK_HALF_WIDTH,
    });
  }
}

/** Dark rubber that fades out towards both edges of the ribbon. */
function softEdgeTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const edge = Math.min(i, size - 1 - i) / (size * 0.22);
    data.set([18, 20, 23, Math.round(255 * Math.min(1, edge))], i * 4);
  }
  const texture = new THREE.DataTexture(data, size, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
