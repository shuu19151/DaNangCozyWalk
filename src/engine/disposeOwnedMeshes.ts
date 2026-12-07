import * as THREE from 'three';

// Detach child rigs that own their meshes before calling this. Textures keep their own lifetime.
export function disposeOwnedMeshes(
  root: THREE.Object3D,
  geometries: readonly THREE.BufferGeometry[] = [],
  materials: readonly THREE.Material[] = [],
) {
  const ownedGeometries = new Set(geometries);
  const ownedMaterials = new Set(materials);
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line)) return;
    if (object instanceof THREE.InstancedMesh) object.dispose();
    ownedGeometries.add(object.geometry);
    const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of meshMaterials) ownedMaterials.add(material);
  });
  for (const geometry of ownedGeometries) geometry.dispose();
  for (const material of ownedMaterials) material.dispose();
}
