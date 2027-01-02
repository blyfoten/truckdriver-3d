import * as THREE from "three";

const kept = new Map<string, unknown>();

/**
 * Makes textures the first time and hands out the same ones after that. The rig editor rebuilds
 * the truck for every step of a slider, and its painted textures never change.
 */
export function keep<T extends THREE.Texture | Record<string, THREE.Texture>>(key: string, make: () => T): T {
  const known = kept.get(key);
  if (known) return known as T;
  const made = make();
  // Not thrown away with the truck; see disposeMaterial.
  for (const texture of made instanceof THREE.Texture ? [made] : Object.values(made)) texture.userData.shared = true;
  kept.set(key, made);
  return made;
}
