import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges static sibling THREE.Mesh children that share the same single Material
 * inside a parent Object3D into one draw call per material.
 * Dynamic meshes passed in `exclude` are left untouched.
 */
export function mergeStaticMeshes(root: THREE.Object3D, exclude?: Set<THREE.Object3D>): void {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<
    THREE.Material,
    { meshes: THREE.Mesh[]; castShadow: boolean; receiveShadow: boolean }
  >();

  const collect = (node: THREE.Object3D) => {
    if (exclude?.has(node)) return;
    if (node instanceof THREE.Mesh && !Array.isArray(node.material)) {
      // Only merge direct/nested static non-instanced meshes with standard BufferGeometry
      if (!(node instanceof THREE.InstancedMesh) && node.geometry.attributes.position) {
        let bucket = buckets.get(node.material);
        if (!bucket) {
          bucket = { meshes: [], castShadow: false, receiveShadow: false };
          buckets.set(node.material, bucket);
        }
        bucket.meshes.push(node);
        if (node.castShadow) bucket.castShadow = true;
        if (node.receiveShadow) bucket.receiveShadow = true;
      }
      return;
    }
    for (const child of node.children) {
      collect(child);
    }
  };

  for (const child of [...root.children]) {
    collect(child);
  }

  for (const [mat, bucket] of buckets.entries()) {
    if (bucket.meshes.length < 2) continue;

    // Ensure matching attribute layout (non-indexed, position + normal + optional uv)
    const allHaveUv = bucket.meshes.every((m) => Boolean(m.geometry.attributes.uv));
    const prepared: THREE.BufferGeometry[] = [];
    const relMat = new THREE.Matrix4();

    for (const mesh of bucket.meshes) {
      const cloned = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      if (!cloned.attributes.normal) {
        cloned.computeVertexNormals();
      }
      // Strip extraneous attributes so mergeGeometries never fails on mismatch
      for (const key of Object.keys(cloned.attributes)) {
        if (key === 'position' || key === 'normal' || (allHaveUv && key === 'uv')) continue;
        cloned.deleteAttribute(key);
      }
      if (!allHaveUv && cloned.attributes.uv) {
        cloned.deleteAttribute('uv');
      }
      relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
      cloned.applyMatrix4(relMat);
      prepared.push(cloned);
    }

    const merged = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!merged) continue;

    for (const mesh of bucket.meshes) {
      mesh.parent?.remove(mesh);
    }

    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    root.add(mergedMesh);
  }
}
