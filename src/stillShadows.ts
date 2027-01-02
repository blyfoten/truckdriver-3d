import * as THREE from "three";

/** Layers that no ordinary camera sees. */
const STAMP_LAYER = 30;
const NOTHING_LAYER = 31;

/**
 * Shadows of everything that stands still. They are drawn once and kept; each frame's shadow map
 * then starts as a copy of them, so that only the truck has to be drawn again instead of a forest.
 */
export class StillShadows {
  private still: THREE.WebGLRenderTarget | null = null;
  private casters: THREE.Object3D[] = [];
  private readonly stamp: THREE.Mesh;
  private readonly depth = { value: null as THREE.Texture | null };
  private readonly nowhere = new THREE.WebGLRenderTarget(1, 1);
  private readonly blind = new THREE.PerspectiveCamera();
  private readonly scene: THREE.Scene;
  private readonly sun: THREE.DirectionalLight;

  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight) {
    this.scene = scene;
    this.sun = sun;
    sun.layers.enable(NOTHING_LAYER);
    sun.shadow.camera.layers.enableAll();
    this.blind.layers.set(NOTHING_LAYER);

    this.stamp = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ shadowSide: THREE.DoubleSide }),
    );
    this.stamp.customDepthMaterial = new THREE.ShaderMaterial({
      uniforms: { stillDepth: this.depth },
      vertexShader: "void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
      fragmentShader: `uniform highp sampler2D stillDepth;
        void main() { gl_FragColor = vec4( 1.0 ); gl_FragDepth = texelFetch( stillDepth, ivec2( gl_FragCoord.xy ), 0 ).r; }`,
      depthFunc: THREE.AlwaysDepth,
    });
    this.stamp.castShadow = true;
    this.stamp.frustumCulled = false;
    this.stamp.layers.set(STAMP_LAYER);
    this.stamp.visible = false;
    scene.add(this.stamp);
    // Must be the first thing drawn into the shadow map.
    scene.children.unshift(scene.children.pop()!);
  }

  /** Forget the kept shadows, for a new yard or another shadow size. */
  clear(): void {
    for (const object of this.casters) object.castShadow = true;
    this.casters = [];
    this.still?.depthTexture?.dispose();
    this.still?.dispose();
    this.still = null;
    this.stamp.visible = false;
  }

  /** Draw the shadows of everything in `world`. */
  draw(renderer: THREE.WebGLRenderer, world: THREE.Object3D, moving: THREE.Object3D[]): void {
    this.clear();
    const { shadow } = this.sun;
    const size = shadow.mapSize.x;
    this.still = new THREE.WebGLRenderTarget(size, size);
    // No comparison, so that the stamp can read the plain depth.
    this.still.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    this.still.depthTexture.minFilter = this.still.depthTexture.magFilter = THREE.NearestFilter;

    const live = shadow.map;
    const shown = moving.filter((object) => object.visible);
    for (const object of shown) object.visible = false;
    shadow.map = this.still;
    shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(this.nowhere);
    renderer.render(this.scene, this.blind);
    renderer.setRenderTarget(target);
    shadow.map = live;
    for (const object of shown) object.visible = true;

    world.traverse((object) => {
      if (!object.castShadow) return;
      object.castShadow = false;
      this.casters.push(object);
    });
    this.depth.value = this.still.depthTexture;
    this.stamp.visible = true;
  }

  /** The editor shows the truck alone. */
  show(on: boolean): void {
    this.stamp.visible = on && this.still !== null;
  }

  get ready(): boolean {
    return this.still !== null;
  }
}
