import * as THREE from "three";
import { forestLight, photo } from "./photos";

/** Towards the sun: low over the forest, so that it lights the docks (which face -Z and -X). */
export const SUN_DIR = new THREE.Vector3(-0.72, 0.43, -0.62).normalize();
export const SUN_COLOR = new THREE.Color(1, 0.69, 0.42);

/** Direction of the sun in the panorama, as an angle in the ground plane. */
const SUN_IN_PHOTO = (0.6 - 0.5) * Math.PI * 2;
const SKY_TURN = SUN_IN_PHOTO - Math.atan2(SUN_DIR.z, SUN_DIR.x);
/** The picture holds this share of the sphere, from straight up and downwards. */
const PHOTO_CROP = 0.625;

const vec3 = (x: number, y: number, z: number) => `vec3(${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)})`;

/** Thin morning mist: thickest near the ground, glowing towards the sun. */
const MIST = /* glsl */ `
vec3 mistColor( vec3 dir ) {
  float toSun = max( dot( normalize( vec3( dir.x, 0.0, dir.z ) + 1e-5 ), ${vec3(SUN_DIR.x / Math.hypot(SUN_DIR.x, SUN_DIR.z), 0, SUN_DIR.z / Math.hypot(SUN_DIR.x, SUN_DIR.z))} ), 0.0 );
  return mix( vec3( 0.42, 0.34, 0.28 ), vec3( 1.5, 0.80, 0.36 ), pow( toSun, 5.0 ) );
}
`;

/**
 * Replace three.js' own fog by mist with a height and a sun side. It is mixed in before the tone
 * mapping, as light, so that it looks the same in the mirrors, in VR and through the image pipeline.
 */
export function installMist(): void {
  const chunk = THREE.ShaderChunk as Record<string, string>;
  chunk.fog_pars_vertex = "#ifdef USE_FOG\n varying vec3 vMistRay;\n#endif";
  chunk.fog_vertex = "#ifdef USE_FOG\n vMistRay = mvPosition.xyz * mat3( viewMatrix );\n#endif";
  chunk.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vMistRay;\n${MIST}\n#endif`;
  chunk.fog_fragment = "";
  chunk.tonemapping_fragment = /* glsl */ `
#ifdef USE_FOG
{
  float mistLength = length( vMistRay );
  float top = cameraPosition.y + vMistRay.y;
  float a = cameraPosition.y * 0.09, b = top * 0.09;
  // Mean of exp(-h) along the ray.
  float density = abs( b - a ) < 0.01 ? exp( -a ) : ( exp( -a ) - exp( -b ) ) / ( b - a );
  float mist = 1.0 - exp( -max( mistLength - 9.0, 0.0 ) * ( 0.0058 * density + 0.0012 ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, mistColor( vMistRay ), mist );
}
#endif
${chunk.tonemapping_fragment}`;
  // Film look: soft highlights, slightly cool shadows, warm light.
  chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }",
    /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
  color = ACESFilmicToneMapping( color );
  float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = mix( vec3( l ), color, 1.08 );
  color = mix( color, color * color * ( 3.0 - 2.0 * color ), 0.22 );
  color *= mix( vec3( 1.01, 1.0, 0.975 ), vec3( 1.03, 1.0, 0.95 ), smoothstep( 0.0, 0.55, l ) );
  return color;
}`,
  );
}

/**
 * The photo was taken under the trees, but the yard is a clearing: branches give way to open sky
 * with thin clouds higher up. Puddles seen from above show this part.
 */
const OPEN_SKY = /* glsl */ `
float skyHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float skyNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( skyHash( i ), skyHash( i + vec2( 1, 0 ) ), f.x ), mix( skyHash( i + vec2( 0, 1 ) ), skyHash( i + vec2( 1, 1 ) ), f.x ), f.y );
}
vec3 openSky( vec3 c, vec3 dir ) {
  vec2 p = dir.xz / ( max( dir.y, 0.0 ) + 0.25 );
  p = mat2( 0.8, 0.6, -0.6, 0.8 ) * p * vec2( 1.5, 3.4 );
  float cloud = skyNoise( p ) * 0.5 + skyNoise( p * 2.1 + 5.0 ) * 0.28 + skyNoise( p * 4.3 + 9.0 ) * 0.14 + skyNoise( p * 9.0 ) * 0.08;
  vec3 sky = mix( vec3( 0.62, 0.66, 0.70 ), vec3( 0.20, 0.36, 0.60 ), smoothstep( 0.2, 0.95, dir.y ) );
  sky = mix( sky, vec3( 0.95, 0.84, 0.74 ), smoothstep( 0.42, 0.78, cloud ) * 0.7 );
  c = mix( c, max( c, sky ), smoothstep( 0.16, 0.28, dir.y ) );
  return mix( c, sky, smoothstep( 0.22, 0.38, dir.y ) );
}
`;

function skyMaterial(lighting: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: !lighting,
    fog: false,
    uniforms: { view: { value: lighting ? forestLight() : photo("forest-view") } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = mat3( modelMatrix ) * position;
        // Always around the camera and behind everything else.
        gl_Position = projectionMatrix * vec4( mat3( modelViewMatrix ) * position, 1.0 );
        ${lighting ? "" : "gl_Position.z = gl_Position.w * 0.99999;"}
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D view;
      varying vec3 vDir;
      ${MIST}
      ${OPEN_SKY}
      void main() {
        vec3 dir = normalize( vDir );
        float u = ( atan( dir.z, dir.x ) + ${SKY_TURN.toFixed(5)} ) / 6.2831853 + 0.5;
        float v = acos( clamp( dir.y, -1.0, 1.0 ) ) / 3.1415927;
        ${
          lighting
            ? "vec3 c = texture2D( view, vec2( u, 1.0 - v ) ).rgb; c *= vec3( 1.20, 0.98, 0.76 ); c = openSky( c, dir );"
            : `vec3 c = texture2D( view, vec2( u, 1.0 - min( v / ${PHOTO_CROP}, 0.999 ) ) ).rgb;
        // The photo is an ordinary picture: give the brightest parts back some of their strength.
        float peak = max( c.r, max( c.g, c.b ) );
        c *= vec3( 1.10, 0.97, 0.84 ) * ( 0.95 + 2.6 * pow( peak, 7.0 ) );
        c = openSky( c, dir );
        c = mix( c, mistColor( dir ), 0.62 * exp( -max( dir.y, 0.0 ) * 6.5 ) );`
        }
        gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function createSky(): THREE.Mesh {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMaterial(false));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.name = "sky";
  return sky;
}

/** Reflections and soft light from the forest all around. */
export function createForestReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), skyMaterial(true));
  dome.frustumCulled = false;
  scene.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0, 0.1, 100).texture;
  pmrem.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return texture;
}

/** Shadow frustum fitted to the yard as seen from the low sun. */
export function setupSun(sun: THREE.DirectionalLight, shadowMap: number): void {
  sun.color.copy(SUN_COLOR);
  sun.intensity = 6.4;
  sun.position.copy(SUN_DIR).multiplyScalar(110);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(shadowMap);
  Object.assign(sun.shadow.camera, { near: 5, far: 230, left: -54, right: 54, top: 36, bottom: -28 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.2;
}
