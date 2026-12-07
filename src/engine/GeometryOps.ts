import * as THREE from 'three';

function spatialKey(x: number, y: number, z: number): string {
  // Quantize to 1e-4 to weld coincident vertices cleanly across UV/material seams
  const qx = Math.round(x * 10000);
  const qy = Math.round(y * 10000);
  const qz = Math.round(z * 10000);
  return `${qx},${qy},${qz}`;
}

/**
 * Ensures the geometry is non-indexed while preserving all attributes and material groups.
 * Non-indexed triangles make crease-angle splitting (Auto Smooth) and multi-material groups exact.
 */
export function toExpandedTriangles(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source.clone();

  // Three.js toNonIndexed() copies groups correctly for indexed geometries,
  // but if groups is empty, keep it empty (single material).
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Blender "Shade Flat": every triangle gets its crisp geometric face normal.
 */
export function applyShadeFlat(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = toExpandedTriangles(source);
  const pos = geo.getAttribute('position');
  if (!pos) return geo;

  const triCount = Math.floor(pos.count / 3);
  const normals = new Float32Array(pos.count * 3);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const fn = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;

    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);

    ab.subVectors(b, a);
    ac.subVectors(c, a);
    fn.crossVectors(ab, ac);
    if (fn.lengthSq() > 1e-14) {
      fn.normalize();
    } else {
      fn.set(0, 1, 0);
    }

    for (let k = 0; k < 3; k++) {
      const idx = (i0 + k) * 3;
      normals[idx] = fn.x;
      normals[idx + 1] = fn.y;
      normals[idx + 2] = fn.z;
    }
  }

  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Blender "Shade Smooth": computes area-weighted averaged vertex normals across
 * spatially coincident vertices (bridging UV seams cleanly without destroying UVs).
 */
export function applyShadeSmooth(source: THREE.BufferGeometry): THREE.BufferGeometry {
  return applyAutoSmooth(source, 180);
}

/**
 * Blender "Shade Auto Smooth / Smooth by Angle":
 * Averages face normals around each spatially shared vertex ONLY across faces
 * whose dihedral angle is <= angleDegrees, splitting sharp edges cleanly.
 */
export function applyAutoSmooth(
  source: THREE.BufferGeometry,
  angleDegrees: number,
): THREE.BufferGeometry {
  const clampedAngle = Math.min(180, Math.max(0, angleDegrees));
  if (clampedAngle <= 0.01) {
    return applyShadeFlat(source);
  }

  const geo = toExpandedTriangles(source);
  const pos = geo.getAttribute('position');
  if (!pos) return geo;

  const triCount = Math.floor(pos.count / 3);
  const faceNormals = new Float32Array(triCount * 3);

  // Map spatial vertex key -> list of incident corners { tri, angleWeight }
  // Using corner-angle weighting (identical to Blender!) prevents triangulation diagonal skew on quads
  const vertexToCorners = new Map<string, { tri: number; weight: number }[]>();
  const cornerKeys = new Array<string>(pos.count);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const bc = new THREE.Vector3();
  const cross = new THREE.Vector3();

  const cornerAngle = (e1: THREE.Vector3, e2: THREE.Vector3): number => {
    const l1 = e1.length();
    const l2 = e2.length();
    if (l1 < 1e-10 || l2 < 1e-10) return 0;
    const cosA = Math.min(1, Math.max(-1, e1.dot(e2) / (l1 * l2)));
    return Math.acos(cosA);
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;

    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);

    ab.subVectors(b, a);
    ac.subVectors(c, a);
    bc.subVectors(c, b);
    cross.crossVectors(ab, ac);
    const area2 = cross.length();
    if (area2 > 1e-10) {
      faceNormals[t * 3] = cross.x / area2;
      faceNormals[t * 3 + 1] = cross.y / area2;
      faceNormals[t * 3 + 2] = cross.z / area2;
    } else {
      faceNormals[t * 3] = 0;
      faceNormals[t * 3 + 1] = 1;
      faceNormals[t * 3 + 2] = 0;
    }

    const angleA = cornerAngle(ab, ac);
    const angleB = cornerAngle(ab.clone().negate(), bc);
    const angleC = Math.max(0, Math.PI - angleA - angleB);
    const weights = [angleA, angleB, angleC];
    const pts = [a, b, c];

    for (let k = 0; k < 3; k++) {
      const key = spatialKey(pts[k].x, pts[k].y, pts[k].z);
      cornerKeys[i0 + k] = key;
      let bucket = vertexToCorners.get(key);
      if (!bucket) {
        bucket = [];
        vertexToCorners.set(key, bucket);
      }
      bucket.push({ tri: t, weight: Math.max(weights[k], 1e-5) });
    }
  }

  // Cosine threshold: dot(nA, nB) >= cos(angle) => smooth together
  const cosThreshold =
    clampedAngle >= 179.99 ? -1.0001 : Math.cos(THREE.MathUtils.degToRad(clampedAngle));

  const outNormals = new Float32Array(pos.count * 3);

  for (let t = 0; t < triCount; t++) {
    const fnx = faceNormals[t * 3];
    const fny = faceNormals[t * 3 + 1];
    const fnz = faceNormals[t * 3 + 2];

    for (let k = 0; k < 3; k++) {
      const cornerIdx = t * 3 + k;
      const bucket = vertexToCorners.get(cornerKeys[cornerIdx]);

      let sx = 0;
      let sy = 0;
      let sz = 0;

      if (bucket) {
        for (let bi = 0; bi < bucket.length; bi++) {
          const { tri: otherT, weight: w } = bucket[bi];
          const onx = faceNormals[otherT * 3];
          const ony = faceNormals[otherT * 3 + 1];
          const onz = faceNormals[otherT * 3 + 2];

          const dot = fnx * onx + fny * ony + fnz * onz;
          if (dot >= cosThreshold) {
            sx += onx * w;
            sy += ony * w;
            sz += onz * w;
          }
        }
      }

      const len = Math.hypot(sx, sy, sz);
      if (len > 1e-10) {
        outNormals[cornerIdx * 3] = sx / len;
        outNormals[cornerIdx * 3 + 1] = sy / len;
        outNormals[cornerIdx * 3 + 2] = sz / len;
      } else {
        outNormals[cornerIdx * 3] = fnx;
        outNormals[cornerIdx * 3 + 1] = fny;
        outNormals[cornerIdx * 3 + 2] = fnz;
      }
    }
  }

  geo.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates clean tri-planar / box-projected UV coordinates for meshes lacking a UV attribute
 * so GPU UV-space pre-baking works even on untextured procedural or CAD/STL-derived assets.
 */
export function ensureUvAttribute(geometry: THREE.BufferGeometry): boolean {
  if (geometry.getAttribute('uv')) return false;

  const pos = geometry.getAttribute('position');
  if (!pos) return false;

  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const norm = geometry.getAttribute('normal');

  geometry.computeBoundingBox();
  const box = geometry.boundingBox ?? new THREE.Box3();
  const size = new THREE.Vector3();
  box.getSize(size);
  const invX = 1 / Math.max(size.x, 1e-4);
  const invY = 1 / Math.max(size.y, 1e-4);
  const invZ = 1 / Math.max(size.z, 1e-4);

  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const px = (pos.getX(i) - box.min.x) * invX;
    const py = (pos.getY(i) - box.min.y) * invY;
    const pz = (pos.getZ(i) - box.min.z) * invZ;

    const nx = Math.abs(norm ? norm.getX(i) : 0);
    const ny = Math.abs(norm ? norm.getY(i) : 1);
    const nz = Math.abs(norm ? norm.getZ(i) : 0);

    // Tile 3 projection regions into a non-overlapping 2x2 UV atlas to minimize overlap
    let u = 0;
    let v = 0;
    if (ny >= nx && ny >= nz) {
      // Top / Bottom -> quadrant (0, 0)
      u = px * 0.46 + 0.02;
      v = pz * 0.46 + 0.02;
    } else if (nx >= ny && nx >= nz) {
      // Left / Right -> quadrant (0.5, 0)
      u = pz * 0.46 + 0.52;
      v = py * 0.46 + 0.02;
    } else {
      // Front / Back -> quadrant (0, 0.5)
      u = px * 0.46 + 0.02;
      v = py * 0.46 + 0.52;
    }

    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return true;
}
