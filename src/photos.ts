import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

/** Scanned surfaces and the forest panorama; sources and licences are in CREDITS.md. */
const files = import.meta.glob<string>("./assets/world/*", { eager: true, query: "?url", import: "default" });
const url = (file: string): string => files[`./assets/world/${file}`];

const NAMES = [
  "asphalt-color", "asphalt-normal", "asphalt-arm",
  "leaves-ground-color", "leaves-ground-normal",
  "concrete-color", "concrete-normal", "concrete-arm",
  "sheet-color", "sheet-normal",
  "container-color", "container-normal", "container-arm",
  "bark-color", "spruce", "branch", "leaf", "forest-view",
] as const;
export type PhotoName = (typeof NAMES)[number];

const photos = new Map<PhotoName, THREE.Texture>();
let light: THREE.DataTexture | null = null;

export function photo(name: PhotoName): THREE.Texture {
  const texture = photos.get(name);
  if (!texture) throw new Error(`Bilden ${name} är inte laddad`);
  return texture;
}

/** High dynamic range version of the panorama, for lighting only. */
export function forestLight(): THREE.DataTexture {
  if (!light) throw new Error("Ljuset är inte laddat");
  return light;
}

/** Fetch everything before the first frame. `progress` runs from 0 to 1. */
export async function loadPhotos(maxTexture: number, progress: (done: number) => void): Promise<void> {
  const small = maxTexture < 2048;
  let done = 0;
  const step = () => progress(++done / (NAMES.length + 1));

  const loadOne = async (name: PhotoName): Promise<void> => {
    const file = name === "forest-view" && small ? "forest-view-small.webp" : `${name}.webp`;
    const response = await fetch(url(file));
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    const options: ImageBitmapOptions = {
      imageOrientation: "flipY",
      premultiplyAlpha: "none",
      colorSpaceConversion: "none",
    };
    let bitmap = await createImageBitmap(await response.blob(), options);
    if (name !== "forest-view" && bitmap.width > maxTexture) {
      const full = bitmap;
      const scale = maxTexture / full.width;
      // Already flipped once.
      bitmap = await createImageBitmap(full, {
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
        resizeWidth: maxTexture,
        resizeHeight: Math.round(full.height * scale),
        resizeQuality: "high",
      });
      full.close();
    }
    const texture = new THREE.Texture(bitmap);
    texture.flipY = false;
    texture.userData.shared = true;
    texture.anisotropy = 8;
    if (!/-(normal|arm)$/.test(name)) texture.colorSpace = THREE.SRGBColorSpace;
    if (name === "forest-view") {
      // Wraps round at the back; mipmaps would show as a seam there.
      texture.wrapS = THREE.RepeatWrapping;
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
    } else {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    }
    texture.needsUpdate = true;
    photos.set(name, texture);
    step();
  };

  await Promise.all([
    ...NAMES.map(loadOne),
    new HDRLoader().loadAsync(url("forest-light.hdr")).then((texture) => {
      texture.wrapS = THREE.RepeatWrapping;
      light = texture;
      step();
    }),
  ]);
}
