import * as THREE from "three";
import { SUN_DIR } from "./atmosphere";
import { photo } from "./photos";

/** Shared by all patched materials. */
export const surfaceUniforms = {
  time: { value: 0 },
  reflection: { value: null as THREE.Texture | null },
  reflectionMatrix: { value: new THREE.Matrix4() },
  reflectionOn: { value: 0 },
  /** minX, minZ, maxX, maxZ of the yard, where leaves gather along the walls. */
  yard: { value: new THREE.Vector4(-26, -34, 26, 28) },
  leafGround: { value: null as THREE.Texture | null },
  concrete: { value: null as THREE.Texture | null },
};

const NOISE = /* glsl */ `
float hash21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float noise2( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash21( i ), hash21( i + vec2( 1, 0 ) ), f.x ), mix( hash21( i + vec2( 0, 1 ) ), hash21( i + vec2( 1, 1 ) ), f.x ), f.y );
}
#ifdef SIMPLE
float fbm( vec2 p ) { return noise2( p ) * 0.66 + noise2( p * 2.9 + 7.1 ) * 0.34; }
#else
float fbm( vec2 p ) { return noise2( p ) * 0.55 + noise2( p * 2.3 + 7.1 ) * 0.28 + noise2( p * 5.1 + 3.7 ) * 0.17; }
#endif
`;

const VERTEX_UV = /* glsl */ `
#include <uv_vertex>
vSurfacePos = position;
#ifdef GRIME
  // Height above the ground also before the parts of a vehicle have been joined.
  vSurfacePos.y = ( modelMatrix * vec4( position, 1.0 ) ).y;
#endif
#ifdef SPRAY
{
  // Lies on a wall: the concrete photo has to fall in the same place as on the wall itself.
  vec3 onWall = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
  vSurfacePos = onWall;
  vec3 out_ = abs( mat3( modelMatrix ) * normal );
  vNormalMapUv = vec2( out_.x > out_.z ? onWall.z : onWall.x, onWall.y ) * SPRAY;
}
#endif
#ifdef BOX_UV
{
  // Photo laid flat on each side of a box, in metres, whatever the size of the box.
  vec3 side = abs( normal );
  vec2 flat_ = side.y > 0.6 ? position.xz : ( side.x > side.z ? vec2( position.z, position.y ) : vec2( position.x, position.y ) );
  flat_ *= BOX_UV;
  #if defined( USE_MAP ) && ! defined( KEEP_MAP_UV )
    vMapUv = flat_;
  #endif
  #ifdef USE_NORMALMAP
    vNormalMapUv = flat_;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv = flat_;
  #endif
}
#endif
`;

const VERTEX_MOVE = /* glsl */ `
#include <begin_vertex>
#if defined( FOLIAGE ) && defined( USE_INSTANCING )
{
  float phase = instanceMatrix[ 3 ].x * 0.37 + instanceMatrix[ 3 ].z * 0.23;
  float reach = position.y * 0.0045 + length( position.xz ) * 0.012;
  transformed.x += sin( surfaceTime * 1.1 + phase ) * reach + sin( surfaceTime * 2.7 + phase + position.z * 2.0 ) * reach * 0.3;
  transformed.z += cos( surfaceTime * 0.9 + phase * 1.3 ) * reach * 0.8;
}
#endif
#ifdef ASPHALT
  vReflectPos = reflectionMatrix * modelMatrix * vec4( position, 1.0 );
#endif
`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vSurfacePos;
#ifdef SPRAY
  uniform sampler2D concrete;
#endif
#ifdef ASPHALT
  varying vec4 vReflectPos;
  uniform sampler2D reflection;
  uniform sampler2D leafGround;
  uniform float reflectionOn;
  uniform vec4 yard;
  float surfaceWet = 0.0;
  float surfaceLeaf = 0.0;
#endif
${NOISE}
`;

const FRAGMENT_COLOR = /* glsl */ `
#include <color_fragment>
#ifdef SHARPEN_ALPHA
{
  // Small mipmaps blur leaves into nothing: keep far trees as dense as near ones.
  vec2 texel = vMapUv * vec2( textureSize( map, 0 ) );
  float level = max( 0.0, 0.5 * log2( max( dot( dFdx( texel ), dFdx( texel ) ), dot( dFdy( texel ), dFdy( texel ) ) ) ) );
  diffuseColor.a *= 1.0 + level * 0.2;
}
#endif
#ifdef GRIME
{
  // Road dirt: thickest at the bottom, thrown up in streaks.
  float low = 1.0 - smoothstep( 0.0, GRIME, vSurfacePos.y );
  float side = vSurfacePos.x + vSurfacePos.z;
  float n = fbm( vec2( side * 1.7, vSurfacePos.y * 2.3 ) );
  float streak = noise2( vec2( side * 9.0, vSurfacePos.y * 0.55 ) );
  float dirt = clamp( low * low * ( 0.45 + n ) + max( n - 0.42, 0.0 ) * 0.35 + max( streak - 0.5, 0.0 ) * 0.5 * ( 0.25 + low ), 0.0, 1.0 ) * GRIME_AMOUNT;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.085, 0.064, 0.047 ), dirt );
  surfaceDirt = dirt;
}
#endif
#ifdef DUST
{
  // Dry mud on parts that roll: fixed to the part, not to the ground.
  float n = fbm( vSurfacePos.yz * 5.0 + vSurfacePos.x * 3.0 );
  surfaceDirt = clamp( 0.35 + ( n - 0.4 ) * 1.6, 0.0, 1.0 ) * DUST;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.11, 0.085, 0.063 ), surfaceDirt );
}
#endif
#ifdef SPRAY
{
  // Comes premultiplied and undecoded, so that its soft edges mix cleanly.
  diffuseColor.rgb = sRGBTransferEOTF( vec4( min( diffuseColor.rgb / max( diffuseColor.a, 0.004 ), 1.0 ), 1.0 ) ).rgb;
  // Paint skips the pores and lies thin on the rough; where it is thick it covers nearly all.
  float here = dot( texture2D( concrete, vNormalMapUv ).rgb, vec3( 0.333 ) );
  float about = dot( texture2D( concrete, vNormalMapUv, 5.0 ).rgb, vec3( 0.333 ) );
  float grain = here / max( about, 0.01 ) - 1.0;
  float worn = fbm( vSurfacePos.xy * 2.3 + vSurfacePos.z * 2.1 );
  float fine = noise2( vec2( vSurfacePos.x + vSurfacePos.z, vSurfacePos.y ) * 95.0 );
  float cover = diffuseColor.a;
  cover -= ( 1.0 - cover * 0.72 ) * clamp( 0.16 + ( fine - 0.5 ) * 0.7 - grain * 1.6, 0.0, 1.0 ) * step( 0.004, cover );
  cover *= 1.0 - smoothstep( 0.56, 0.86, worn + ( fine - 0.5 ) * 0.22 - grain * 0.7 ) * 0.6;
  diffuseColor.a = clamp( cover, 0.0, 0.97 );
  diffuseColor.rgb *= clamp( 1.0 + grain * 1.5, 0.35, 1.35 ) * 0.86;
}
#endif
#ifdef WALL
{
  float side = vSurfacePos.x + vSurfacePos.z;
  float n = fbm( vec2( side * 0.55, vSurfacePos.y * 0.7 ) );
  float damp = smoothstep( 1.1 + n * 0.9, 0.0, vSurfacePos.y );
  float streak = smoothstep( 0.52, 0.95, noise2( vec2( side * 2.6, vSurfacePos.y * 0.22 ) ) ) * smoothstep( 0.4, 3.9, vSurfacePos.y );
  diffuseColor.rgb *= 0.80 + n * 0.42;
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.42, 0.41, 0.36 ), clamp( damp * 0.8 + streak * 0.55, 0.0, 1.0 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.075, 0.088, 0.030 ), damp * smoothstep( 0.45, 0.75, fbm( vec2( side * 2.4, vSurfacePos.y * 3.1 ) ) ) * 0.75 );
}
#endif
#ifdef ASPHALT
{
  vec2 p = vSurfacePos.xz;
  float broad = fbm( p * 0.085 + 11.0 );
  float fine = fbm( p * 0.62 );
  // A second, larger copy of the photo hides that it repeats.
  diffuseColor.rgb = mix( diffuseColor.rgb, texture2D( map, p * 0.057 + 0.31 ).rgb * diffuse, 0.45 );
  diffuseColor.rgb *= 0.72 + broad * 0.62;
  #ifndef SIMPLE
  // Oil and rubber where trucks stand.
  diffuseColor.rgb *= 1.0 - 0.35 * smoothstep( 0.62, 0.82, fbm( p * 0.33 + 31.0 ) );
  #endif
  float edge = min( min( p.x - yard.x, yard.z - p.x ), min( p.y - yard.y, yard.w - p.y ) );
  float damp = smoothstep( 0.52, 0.66, broad + ( fine - 0.5 ) * 0.22 );
  surfaceWet = smoothstep( 0.60, 0.685, broad + ( fine - 0.5 ) * 0.20 );
  diffuseColor.rgb *= 1.0 - 0.38 * damp;
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.50, 0.47, 0.43 ), surfaceWet );
  // Leaf litter blown up against the walls.
  surfaceLeaf = smoothstep( 0.38, 0.72, ( 1.0 - smoothstep( 0.3, 3.6, edge ) ) * ( 0.25 + fine * 1.3 ) );
  vec3 litter = texture2D( leafGround, p * 0.45 ).rgb;
  diffuseColor.rgb = mix( diffuseColor.rgb, litter * vec3( 1.25, 0.86, 0.55 ), surfaceLeaf );
  surfaceWet *= 1.0 - surfaceLeaf;
  surfaceDirt = damp;
}
#endif
#ifdef FOREST_FLOOR
  diffuseColor.rgb = mix( diffuseColor.rgb, texture2D( map, vMapUv * 0.23 ).rgb * diffuse, 0.5 );
  diffuseColor.rgb *= 0.55 + fbm( vSurfacePos.xy * 0.12 ) * 0.95;
#endif
`;

const FRAGMENT_ROUGH = /* glsl */ `
#include <roughnessmap_fragment>
#if defined( GRIME ) || defined( DUST )
  roughnessFactor = mix( roughnessFactor, 0.92, surfaceDirt );
#endif
#ifdef ASPHALT
  roughnessFactor = mix( roughnessFactor, 0.52, surfaceDirt * 0.75 );
  roughnessFactor = mix( roughnessFactor, 0.9, surfaceLeaf );
  roughnessFactor = mix( roughnessFactor, 0.035, surfaceWet );
#endif
`;

const FRAGMENT_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
#ifdef ASPHALT
{
  // Still water, with the slightest breeze on it.
  vec2 p = vSurfacePos.xz;
  vec3 water = normalize( vec3( ( noise2( p * 3.1 + surfaceTime * 0.35 ) - 0.5 ) * 0.006, 1.0, ( noise2( p * 3.7 - surfaceTime * 0.3 ) - 0.5 ) * 0.006 ) );
  normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( water, 0.0 ) ).xyz ), surfaceWet * 0.97 ) );
}
#endif
`;

const FRAGMENT_LIGHT = /* glsl */ `
#include <lights_fragment_end>
#ifdef FOLIAGE
{
  // Leaves glow when the sun is behind them.
  vec3 sunView = normalize( ( viewMatrix * vec4( SUN_DIR_W, 0.0 ) ).xyz );
  float through = pow( max( dot( -geometryViewDir, sunView ), 0.0 ), 3.0 );
  reflectedLight.directDiffuse += diffuseColor.rgb * SUN_TINT * ( 0.10 + 1.15 * through ) * FOLIAGE;
}
#endif
`;

const FRAGMENT_OUT = /* glsl */ `
#ifdef ASPHALT
if ( reflectionOn > 0.5 && surfaceWet > 0.01 ) {
  vec2 ripple = normal.xy * 0.0 + ( vec2( noise2( vSurfacePos.xz * 3.1 + surfaceTime * 0.35 ), noise2( vSurfacePos.zx * 3.7 - surfaceTime * 0.3 ) ) - 0.5 ) * 0.0022;
  vec2 seen = vReflectPos.xy / vReflectPos.w + ripple;
  // The mirrored picture is smaller than the screen: four samples hide its pixels.
  vec2 px = 0.75 / vec2( textureSize( reflection, 0 ) );
  vec3 mirrored = 0.25 * ( texture2D( reflection, seen + px ).rgb + texture2D( reflection, seen - px ).rgb
    + texture2D( reflection, seen + vec2( px.x, -px.y ) ).rgb + texture2D( reflection, seen + vec2( -px.x, px.y ) ).rgb );
  float facing = clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 );
  // Stronger from above than real water, so that it reads as water in the top view.
  float fresnel = 0.17 + 0.83 * pow( 1.0 - facing, 3.0 );
  outgoingLight = mix( outgoingLight - totalSpecular * 0.85 * surfaceWet, mirrored, clamp( fresnel * 1.15, 0.0, 0.9 ) * surfaceWet ) + reflectedLight.directSpecular * surfaceWet * 0.4;
}
#endif
#include <opaque_fragment>
`;

function patch(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.surfaceTime = surfaceUniforms.time;
  Object.assign(shader.uniforms, {
    reflection: surfaceUniforms.reflection,
    reflectionMatrix: surfaceUniforms.reflectionMatrix,
    reflectionOn: surfaceUniforms.reflectionOn,
    yard: surfaceUniforms.yard,
    leafGround: surfaceUniforms.leafGround,
    concrete: surfaceUniforms.concrete,
  });
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nvarying vec3 vSurfacePos;\nuniform float surfaceTime;\n#ifdef ASPHALT\nuniform mat4 reflectionMatrix;\nvarying vec4 vReflectPos;\n#endif",
    )
    .replace("#include <uv_vertex>", VERTEX_UV)
    .replace("#include <begin_vertex>", VERTEX_MOVE);
  const sun = `vec3(${SUN_DIR.toArray().map((v) => v.toFixed(4)).join()})`;
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>\n#define SUN_DIR_W ${sun}\n#define SUN_TINT vec3(2.9, 1.9, 1.0)\nuniform float surfaceTime;\nfloat surfaceDirt = 0.0;\n${FRAGMENT_HEAD}`,
    )
    .replace("#include <color_fragment>", FRAGMENT_COLOR)
    .replace("#include <roughnessmap_fragment>", FRAGMENT_ROUGH)
    .replace("#include <normal_fragment_maps>", FRAGMENT_NORMAL)
    .replace("#include <lights_fragment_end>", FRAGMENT_LIGHT)
    .replace("#include <opaque_fragment>", FRAGMENT_OUT)
    .replace(
      "#include <lights_fragment_begin>",
      `#ifdef INTERIOR\n${THREE.ShaderChunk.lights_fragment_begin.replace(
        "getDirectionalLightInfo( directionalLight, directLight );",
        "getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= INTERIOR;",
      )}\n#else\n#include <lights_fragment_begin>\n#endif`,
    );
  // Crossed cards have no front and back: both sides use the rounded normals of the whole tree.
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <normal_fragment_begin>",
    `#ifdef FOLIAGE\n${THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0")}\n#else\n#include <normal_fragment_begin>\n#endif`,
  );
}

/** Turn on extra shader features. They are set as defines, so mergeStatic can tell materials apart. */
export function surface<T extends THREE.MeshStandardMaterial>(material: T, features: Record<string, number | string>): T {
  material.defines = { ...material.defines };
  for (const [name, value] of Object.entries(features)) {
    material.defines[name] = typeof value === "number" ? value.toFixed(4) : value;
  }
  material.onBeforeCompile = patch;
  return material;
}

export function asphaltMaterial(simple: boolean): THREE.MeshStandardMaterial {
  surfaceUniforms.leafGround.value = photo("leaves-ground-color");
  return surface(
    new THREE.MeshStandardMaterial({
      map: photo("asphalt-color"),
      normalMap: photo("asphalt-normal"),
      roughnessMap: photo("asphalt-arm"),
      color: 0xd2cdc6,
      normalScale: new THREE.Vector2(0.9, 0.9),
    }),
    { BOX_UV: 1 / 4.5, ASPHALT: "", ...(simple ? { SIMPLE: "" } : {}) },
  );
}

export function concreteMaterial(color = 0xcfcac2, wall = false): THREE.MeshStandardMaterial {
  return surface(
    new THREE.MeshStandardMaterial({
      map: photo("concrete-color"),
      normalMap: photo("concrete-normal"),
      roughnessMap: photo("concrete-arm"),
      color,
    }),
    wall ? { BOX_UV: 1 / 3, WALL: "" } : { BOX_UV: 1 / 2.2 },
  );
}

export function sheetMaterial(color: number): THREE.MeshStandardMaterial {
  return surface(
    new THREE.MeshStandardMaterial({
      map: photo("sheet-color"),
      normalMap: photo("sheet-normal"),
      color,
      roughness: 0.5,
      metalness: 0.15,
    }),
    { BOX_UV: 1 / 2.4, GRIME: 2.6, GRIME_AMOUNT: 0.6 },
  );
}

export function containerMaterial(color: number): THREE.MeshStandardMaterial {
  return surface(
    new THREE.MeshStandardMaterial({
      map: photo("container-color"),
      normalMap: photo("container-normal"),
      color: new THREE.Color(color).multiplyScalar(2.1),
      roughness: 0.55,
      metalness: 0.1,
    }),
    { BOX_UV: 1 / 2.6, GRIME: 1.5, GRIME_AMOUNT: 0.85 },
  );
}

/** An even coat of dry mud, for wheels. */
export function dust(root: THREE.Object3D, amount: number): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial) surface(object.material, { DUST: amount });
  });
}

/** Road dirt on the outside of a vehicle whose parts are placed in metres above the ground. */
export function weather(root: THREE.Object3D, skip: Iterable<THREE.Object3D>, top = 1.9, amount = 0.6): void {
  const skipped = new Set(skip);
  const visit = (object: THREE.Object3D): void => {
    if (skipped.has(object)) return;
    if (object instanceof THREE.Mesh) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material instanceof THREE.MeshStandardMaterial && !material.transparent && material.emissiveIntensity * material.emissive.getHex() === 0) {
          surface(material, { GRIME: top, GRIME_AMOUNT: amount * (material.userData.grime ?? 1) });
        }
      }
    }
    object.children.forEach(visit);
  };
  visit(root);
}
