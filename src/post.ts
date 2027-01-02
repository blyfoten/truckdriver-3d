import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { SUN_DIR } from "./atmosphere";

const VERTEX = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const DEPTH = /* glsl */ `
uniform sampler2D depthMap;
uniform float near;
uniform float far;
float viewDepth( vec2 uv ) {
  float z = texture2D( depthMap, uv ).x * 2.0 - 1.0;
  return 2.0 * near * far / ( far + near - z * ( far - near ) );
}
`;

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, toneMapped = false): FullScreenQuad {
  return new FullScreenQuad(
    new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, toneMapped, depthTest: false, depthWrite: false }),
  );
}

const uniformsOf = (quad: FullScreenQuad) => (quad.material as THREE.ShaderMaterial).uniforms;

export interface LensSettings {
  /** Distance in metres that is sharp; null = everything is. */
  focus: number | null;
  /** How fast things blur outside it. */
  blur: number;
}

/**
 * The camera: draws the scene as light (not colours), adds contact shadows, a soft glow round
 * bright things, sun shafts through the trees and depth of field, and then "develops" the picture.
 */
export class Lens {
  ambientOcclusion = true;
  private readonly scene: THREE.WebGLRenderTarget;
  private readonly occlusion: THREE.WebGLRenderTarget;
  private readonly occlusionSoft: THREE.WebGLRenderTarget;
  private readonly focused: THREE.WebGLRenderTarget;
  private readonly shafts: THREE.WebGLRenderTarget;
  private readonly glow: THREE.WebGLRenderTarget[] = [];
  private readonly glowUp: THREE.WebGLRenderTarget[] = [];
  private readonly size = new THREE.Vector2();
  private readonly sun = new THREE.Vector3();

  private readonly aoPass = pass(
    /* glsl */ `
    varying vec2 vUv;
    ${DEPTH}
    uniform vec2 tanHalf;
    uniform vec2 pixel;
    vec3 at( vec2 uv ) { float d = viewDepth( uv ); return vec3( ( uv * 2.0 - 1.0 ) * tanHalf * d, -d ); }
    void main() {
      vec3 p = at( vUv );
      float d = -p.z;
      if ( d > 75.0 ) { gl_FragColor = vec4( 1.0 ); return; }
      // Smallest step on each side, so that edges of objects keep their own normal.
      vec3 r = at( vUv + vec2( pixel.x, 0.0 ) ) - p, l = p - at( vUv - vec2( pixel.x, 0.0 ) );
      vec3 t = at( vUv + vec2( 0.0, pixel.y ) ) - p, b = p - at( vUv - vec2( 0.0, pixel.y ) );
      vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( t.z ) < abs( b.z ) ? t : b ) );
      float radius = d < 2.5 ? 0.16 : 0.85;
      vec2 reach = min( vec2( radius / d ) / tanHalf * 0.5, vec2( 0.10 ) );
      float turn = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
      float sum = 0.0;
      for ( int i = 0; i < 12; i ++ ) {
        float k = ( float( i ) + 0.5 ) / 12.0;
        float a = turn + float( i ) * 2.3999632;
        vec3 v = at( vUv + vec2( cos( a ), sin( a ) ) * reach * sqrt( k ) ) - p;
        float vv = dot( v, v );
        float vn = dot( v, n ) - 0.012 * d * 0.25 - 0.004;
        float f = max( 0.0, 1.0 - vv / ( radius * radius ) );
        sum += f * f * max( 0.0, vn / sqrt( vv + 1e-4 ) );
      }
      float ao = clamp( 1.0 - sum / 12.0 * 3.4, 0.0, 1.0 );
      gl_FragColor = vec4( vec3( mix( ao, 1.0, smoothstep( 35.0, 75.0, d ) ) ), 1.0 );
    }`,
    { depthMap: { value: null }, near: { value: 0.1 }, far: { value: 100 }, tanHalf: { value: new THREE.Vector2() }, pixel: { value: new THREE.Vector2() } },
  );

  private readonly aoBlur = pass(
    /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D map;
    uniform vec2 pixel;
    ${DEPTH}
    void main() {
      float d = viewDepth( vUv ), sum = 0.0, weight = 0.0;
      for ( int x = -2; x <= 2; x ++ ) for ( int y = -2; y <= 2; y ++ ) {
        vec2 uv = vUv + vec2( x, y ) * pixel;
        float w = 1.0 / ( 1.0 + abs( viewDepth( uv ) - d ) * 14.0 / ( 0.3 + d * 0.15 ) );
        sum += texture2D( map, uv ).r * w; weight += w;
      }
      gl_FragColor = vec4( vec3( sum / weight ), 1.0 );
    }`,
    { map: { value: null }, pixel: { value: new THREE.Vector2() }, depthMap: { value: null }, near: { value: 0.1 }, far: { value: 100 } },
  );

  private readonly focusPass = pass(
    /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D map;
    uniform float focus;
    uniform float blur;
    uniform float aspect;
    ${DEPTH}
    float circle( float d ) { return clamp( ( abs( d - focus ) - 0.12 * focus ) / d * blur, 0.0, 1.0 ) * 0.011; }
    void main() {
      float own = viewDepth( vUv );
      float size = circle( own );
      vec3 sum = min( texture2D( map, vUv ).rgb, 12.0 ); float weight = 1.0;
      for ( int i = 0; i < 72; i ++ ) {
        float r = sqrt( ( float( i ) + 0.5 ) / 72.0 ) * 0.011;
        float a = float( i ) * 2.3999632 ;
        vec2 uv = vUv + vec2( cos( a ), sin( a ) * aspect ) * r;
        float d = viewDepth( uv );
        float c = circle( d );
        // Something sharp in front of or beside the blur must not leak into it.
        if ( d > own ) c = min( c, size * 1.2 );
        float w = smoothstep( r - 0.0022, r + 0.0006, c );
        sum += min( texture2D( map, uv ).rgb, 12.0 ) * w; weight += w;
      }
      gl_FragColor = vec4( sum / weight, 1.0 );
    }`,
    { map: { value: null }, focus: { value: 10 }, blur: { value: 1 }, aspect: { value: 1 }, depthMap: { value: null }, near: { value: 0.1 }, far: { value: 100 } },
  );

  private readonly downPass = pass(
    /* glsl */ `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 pixel; uniform float first;
    vec3 tap( vec2 o ) {
      vec3 c = min( texture2D( map, vUv + o * pixel ).rgb, 24.0 );
      if ( first > 0.5 ) { float l = max( c.r, max( c.g, c.b ) ); c *= max( l - 0.95, 0.0 ) / max( l, 1e-4 ); c /= 1.0 + l * 0.12; }
      return c;
    }
    void main() {
      vec3 c = tap( vec2( 0.0 ) ) * 4.0 + tap( vec2( -1.0, -1.0 ) ) + tap( vec2( 1.0, -1.0 ) ) + tap( vec2( -1.0, 1.0 ) ) + tap( vec2( 1.0, 1.0 ) );
      gl_FragColor = vec4( c / 8.0, 1.0 );
    }`,
    { map: { value: null }, pixel: { value: new THREE.Vector2() }, first: { value: 0 } },
  );

  private readonly upPass = pass(
    /* glsl */ `
    varying vec2 vUv; uniform sampler2D map; uniform sampler2D finer; uniform vec2 pixel;
    void main() {
      vec3 c = vec3( 0.0 );
      for ( int x = -1; x <= 1; x ++ ) for ( int y = -1; y <= 1; y ++ )
        c += texture2D( map, vUv + vec2( x, y ) * pixel ).rgb * ( x == 0 ? 2.0 : 1.0 ) * ( y == 0 ? 2.0 : 1.0 );
      gl_FragColor = vec4( texture2D( finer, vUv ).rgb + c / 16.0, 1.0 );
    }`,
    { map: { value: null }, finer: { value: null }, pixel: { value: new THREE.Vector2() } },
  );

  private readonly shaftPass = pass(
    /* glsl */ `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 sun; uniform float strength; uniform float aspect;
    void main() {
      vec2 toSun = sun - vUv;
      vec3 sum = vec3( 0.0 );
      float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
      float weight = 0.0;
      for ( int i = 0; i < 28; i ++ ) {
        float k = ( float( i ) + jitter ) / 28.0;
        vec2 uv = vUv + toSun * k * 0.85;
        float inside = step( 0.0, uv.x ) * step( uv.x, 1.0 ) * step( 0.0, uv.y ) * step( uv.y, 1.0 );
        float w = 1.0 - k * 0.6;
        sum += texture2D( map, clamp( uv, 0.0, 1.0 ) ).rgb * w * inside; weight += w;
      }
      float near = exp( -length( toSun * vec2( aspect, 1.0 ) ) * 1.5 );
      gl_FragColor = vec4( sum / weight * strength * near, 1.0 );
    }`,
    { map: { value: null }, sun: { value: new THREE.Vector2() }, strength: { value: 0 }, aspect: { value: 1 } },
  );

  private readonly develop = pass(
    /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D map, occlusion, glow, shafts;
    uniform float aoOn, time, aspect;
    void main() {
      vec3 c = texture2D( map, vUv ).rgb;
      if ( aoOn > 0.5 ) {
        float ao = texture2D( occlusion, vUv ).r;
        // Lit surfaces keep more of their light; shade in autumn is warm.
        float l = dot( c, vec3( 0.3, 0.6, 0.1 ) );
        ao = mix( ao, 1.0, smoothstep( 0.5, 2.5, l ) );
        c *= mix( vec3( 1.0 ), pow( vec3( ao ), vec3( 0.92, 1.0, 1.08 ) ), 0.95 );
      }
      c += texture2D( glow, vUv ).rgb * 0.085;
      c += texture2D( shafts, vUv ).rgb * vec3( 1.0, 0.78, 0.52 );
      vec2 q = ( vUv - 0.5 ) * vec2( mix( 1.0, aspect, 0.4 ), 1.0 );
      c *= 1.0 - 0.42 * smoothstep( 0.18, 0.95, dot( q, q ) * 1.7 );
      gl_FragColor = vec4( c, 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // A little film grain also hides banding in the mist.
      float grain = fract( sin( dot( gl_FragCoord.xy + fract( time ) * 61.0, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
      gl_FragColor.rgb += grain * 0.014;
    }`,
    {
      map: { value: null }, occlusion: { value: null }, glow: { value: null }, shafts: { value: null },
      aoOn: { value: 1 }, time: { value: 0 }, aspect: { value: 1 },
    },
    true,
  );

  private readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const light = { type: THREE.HalfFloatType, depthBuffer: false };
    this.scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.scene.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.occlusion = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.occlusionSoft = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.focused = new THREE.WebGLRenderTarget(1, 1, light);
    this.shafts = new THREE.WebGLRenderTarget(1, 1, light);
    for (let i = 0; i < 6; i++) this.glow.push(new THREE.WebGLRenderTarget(1, 1, light));
    for (let i = 0; i < 5; i++) this.glowUp.push(new THREE.WebGLRenderTarget(1, 1, light));
  }

  private resize(): void {
    this.renderer.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    if (this.scene.width === w && this.scene.height === h) return;
    const part = (n: number) => [Math.max(1, Math.ceil(w / n)), Math.max(1, Math.ceil(h / n))] as const;
    this.scene.setSize(w, h);
    this.focused.setSize(w, h);
    this.occlusion.setSize(...part(2));
    this.occlusionSoft.setSize(...part(2));
    this.shafts.setSize(...part(4));
    this.glow.forEach((target, i) => target.setSize(...part(2 ** (i + 1))));
    this.glowUp.forEach((target, i) => target.setSize(...part(2 ** (i + 1))));
  }

  private draw(quad: FullScreenQuad, target: THREE.WebGLRenderTarget | null, values: Record<string, unknown>): void {
    const uniforms = uniformsOf(quad);
    for (const [name, value] of Object.entries(values)) {
      const current = uniforms[name].value;
      if (current instanceof THREE.Vector2 && Array.isArray(value)) current.set(value[0], value[1]);
      else uniforms[name].value = value;
    }
    this.renderer.setRenderTarget(target);
    quad.render(this.renderer);
  }

  render(world: THREE.Scene, camera: THREE.PerspectiveCamera, lens: LensSettings, time: number): void {
    const { renderer } = this;
    this.resize();
    const { width: w, height: h } = this.scene;
    renderer.setRenderTarget(this.scene);
    renderer.render(world, camera);
    // The passes cover everything they draw on.
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    const depth = { depthMap: this.scene.depthTexture, near: camera.near, far: camera.far };

    if (this.ambientOcclusion) {
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
      const pixel = [1 / this.occlusion.width, 1 / this.occlusion.height];
      this.draw(this.aoPass, this.occlusion, { ...depth, tanHalf: [tan * camera.aspect, tan], pixel });
      this.draw(this.aoBlur, this.occlusionSoft, { ...depth, map: this.occlusion.texture, pixel });
    }

    let picture = this.scene.texture;
    if (lens.focus !== null && lens.blur > 0) {
      this.draw(this.focusPass, this.focused, { ...depth, map: picture, focus: lens.focus, blur: lens.blur, aspect: w / h });
      picture = this.focused.texture;
    }

    let from: THREE.Texture = picture;
    let size: readonly [number, number] = [w, h];
    this.glow.forEach((target, i) => {
      this.draw(this.downPass, target, { map: from, pixel: [1 / size[0], 1 / size[1]], first: i === 0 ? 1 : 0 });
      from = target.texture;
      size = [target.width, target.height];
    });

    this.sun.copy(SUN_DIR).setY(0.16).normalize().multiplyScalar(100).add(camera.getWorldPosition(new THREE.Vector3()));
    const ahead = this.sun.clone().applyMatrix4(camera.matrixWorldInverse).z < 0;
    this.sun.project(camera);
    const off = Math.max(Math.abs(this.sun.x), Math.abs(this.sun.y));
    const strength = ahead ? 0.55 * THREE.MathUtils.clamp(2.1 - off, 0, 1) : 0;
    this.draw(this.shaftPass, this.shafts, {
      map: this.glow[1].texture,
      sun: [this.sun.x * 0.5 + 0.5, this.sun.y * 0.5 + 0.5],
      strength,
      aspect: w / h,
    });

    let wide = this.glow[5];
    for (let i = 4; i >= 0; i--) {
      this.draw(this.upPass, this.glowUp[i], {
        map: wide.texture,
        finer: this.glow[i].texture,
        pixel: [1 / wide.width, 1 / wide.height],
      });
      wide = this.glowUp[i];
    }

    this.draw(this.develop, null, {
      map: picture,
      occlusion: this.occlusionSoft.texture,
      glow: wide.texture,
      shafts: this.shafts.texture,
      aoOn: this.ambientOcclusion ? 1 : 0,
      time,
      aspect: w / h,
    });
    renderer.autoClear = autoClear;
  }
}

/** What a puddle shows: the world from a camera mirrored in the ground. */
export class GroundReflection {
  readonly matrix = new THREE.Matrix4();
  readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 });
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly look = new THREE.Vector3();
  private readonly size = new THREE.Vector2();
  private readonly seenFrom = new THREE.Vector3(Infinity, 0, 0);
  private age = 0;

  /**
   * Whether the last picture can be used once more. It is looked up with the camera it was drawn
   * with, so a small movement does not show; a cut or a fast flight does.
   */
  stillGood(from: THREE.PerspectiveCamera, every: number): boolean {
    this.age += 1;
    return this.age < every && this.seenFrom.distanceToSquared(from.position) < 0.25;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, from: THREE.PerspectiveCamera, scale: number): void {
    this.age = 0;
    this.seenFrom.copy(from.position);
    renderer.getDrawingBufferSize(this.size);
    const w = Math.ceil(this.size.x * scale);
    const h = Math.ceil(this.size.y * scale);
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const eye = new THREE.Vector3().setFromMatrixPosition(from.matrixWorld);
    const e = from.matrixWorld.elements;
    this.camera.position.set(eye.x, -eye.y, eye.z);
    this.look.set(eye.x - e[8], -(eye.y - e[9]), eye.z - e[10]);
    this.camera.up.set(e[4], -e[5], e[6]);
    this.camera.lookAt(this.look);
    this.camera.projectionMatrix.copy(from.projectionMatrix);
    this.camera.projectionMatrixInverse.copy(from.projectionMatrixInverse);
    this.camera.updateMatrixWorld();
    this.matrix
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(this.camera.projectionMatrix)
      .multiply(this.camera.matrixWorldInverse);
    renderer.setRenderTarget(this.target);
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(null);
  }
}
