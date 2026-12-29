import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const IGNORED = new Set(["uuid", "id", "name", "version", "userData", "_listeners"]);

/** Same string = the two materials look exactly alike. */
function materialKey(material: THREE.Material): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(material)) {
    if (IGNORED.has(key)) continue;
    if (value instanceof THREE.Texture) parts.push(`${key}:${value.uuid}`);
    else if (value instanceof THREE.Color) parts.push(`${key}:${value.toArray().join()}`);
    else parts.push(`${key}:${JSON.stringify(value)}`);
  }
  return parts.join("|");
}

/** Split boxes with a material per side into one mesh per side, so that the sides can be joined too. */
function splitSides(root: THREE.Object3D, skip: Set<THREE.Object3D>): void {
  const found: THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>[] = [];
  const visit = (object: THREE.Object3D): void => {
    if (skip.has(object) || !object.visible) return;
    if (object instanceof THREE.Mesh && Array.isArray(object.material) && object.geometry.index) found.push(object);
    object.children.forEach(visit);
  };
  root.children.forEach(visit);
  for (const mesh of found) {
    if (mesh.children.length > 0 || !mesh.parent) continue;
    for (const { start, count, materialIndex } of mesh.geometry.groups) {
      const side = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) side.setAttribute(name, attribute);
      side.setIndex([...mesh.geometry.index!.array.slice(start, start + count)]);
      const part = new THREE.Mesh(side, mesh.material[materialIndex ?? 0]);
      part.position.copy(mesh.position);
      part.quaternion.copy(mesh.quaternion);
      part.scale.copy(mesh.scale);
      part.castShadow = mesh.castShadow;
      part.receiveShadow = mesh.receiveShadow;
      part.renderOrder = mesh.renderOrder;
      mesh.parent.add(part);
    }
    mesh.removeFromParent();
  }
}

/**
 * Join meshes under `root` that never move relative to it and look alike, so the whole lot is
 * drawn in a few calls instead of hundreds. Objects in `moving`, and everything below them, are
 * left alone, as are hidden, instanced and see-through ones (those are sorted by distance).
 */
export function mergeStatic(root: THREE.Object3D, moving: Iterable<THREE.Object3D> = []): void {
  const skip = new Set(moving);
  const keys = new Map<THREE.Material, string>();
  const buckets = new Map<string, { first: THREE.Mesh; meshes: THREE.Mesh[] }>();

  splitSides(root, skip);
  root.updateWorldMatrix(true, true);
  const visit = (object: THREE.Object3D): void => {
    if (skip.has(object) || !object.visible) return;
    for (const child of object.children) visit(child);
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || object === root) return;
    // Something moving hangs from it.
    if (object.children.length > 0) return;
    const material: THREE.Material | THREE.Material[] = object.material;
    if (Array.isArray(material) || material.transparent || object.matrixWorld.determinant() <= 0) return;
    const geometry: THREE.BufferGeometry = object.geometry;
    if (geometry.drawRange.count !== Infinity || Object.keys(geometry.morphAttributes).length > 0) return;
    let key = keys.get(material);
    if (!key) keys.set(material, (key = materialKey(material)));
    const layout = Object.entries(geometry.attributes)
      .map(([name, a]) => `${name}${a.itemSize}${a.array.constructor.name}${a.normalized}`)
      .sort();
    const full = [key, layout, geometry.index !== null, object.castShadow, object.receiveShadow, object.renderOrder].join("#");
    const bucket = buckets.get(full);
    if (bucket) bucket.meshes.push(object);
    else buckets.set(full, { first: object, meshes: [object] });
  };
  for (const child of root.children) visit(child);

  const toRoot = root.matrixWorld.clone().invert();
  for (const { first, meshes } of buckets.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((mesh) =>
      mesh.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld)),
    );
    const geometry = mergeGeometries(parts);
    if (!geometry) continue;
    const merged = new THREE.Mesh(geometry, first.material);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    merged.renderOrder = first.renderOrder;
    for (const mesh of meshes) mesh.removeFromParent();
    root.add(merged);
  }
}
