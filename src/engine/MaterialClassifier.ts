import * as THREE from 'three';

/**
 * Classifies whether a material is optical glass, transmissive, alpha-blended,
 * or cutout-transparent so baking & AO passes preserve real refraction/transparency
 * instead of flattening glass into opaque solid surfaces.
 */
export function isOpticalOrTransparentMaterial(mat: THREE.Material | null | undefined): boolean {
  if (!mat) return false;
  const phys = mat as THREE.MeshPhysicalMaterial;
  if (phys.isMeshPhysicalMaterial && typeof phys.transmission === 'number' && phys.transmission > 0.01) {
    return true;
  }
  if (mat.transparent) return true;
  if (typeof mat.opacity === 'number' && mat.opacity < 0.99) return true;
  if (typeof mat.alphaTest === 'number' && mat.alphaTest > 0) return true;
  const std = mat as THREE.MeshStandardMaterial;
  if (std.alphaMap) return true;
  return false;
}

export function meshIsAllOpticalOrTransparent(mesh: THREE.Mesh): boolean {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (mats.length === 0) return false;
  return mats.every((m) => isOpticalOrTransparentMaterial(m));
}

export function describeOpticalMaterial(mat: THREE.Material): string {
  const parts: string[] = [];
  const phys = mat as THREE.MeshPhysicalMaterial;
  if (phys.isMeshPhysicalMaterial && typeof phys.transmission === 'number' && phys.transmission > 0.01) {
    parts.push(`transmission=${phys.transmission.toFixed(2)}`);
    if (typeof phys.ior === 'number') parts.push(`ior=${phys.ior.toFixed(2)}`);
  }
  if (mat.transparent || mat.opacity < 0.99) {
    parts.push(`opacity=${mat.opacity.toFixed(2)}`);
  }
  if (mat.alphaTest > 0) {
    parts.push(`alphaTest=${mat.alphaTest.toFixed(2)}`);
  }
  return parts.join(', ') || 'transparent';
}
