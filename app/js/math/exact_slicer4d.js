/**
 * js/math/exact_slicer4d.js
 * 
 * Mathematical Engine for Exact 4D Hypercube-Hyperplane Slicing:
 * - Exact intersection of 4D unit tesseract [0,1]^4 (or arbitrary 4D hypercubes) with 3D hyperplanes P(n, d)
 * - Exact 3D cross-sectional polyhedra computation (Tetrahedron, Truncated Tetrahedron, Octahedron, Hexagonal Prism, Cube)
 * - Watertight 3D convex polygon sorting, outward normal orientation, and triangulated Three.js BufferGeometry generation
 * - Chunk and region batch slicing for continuous zero-gap 4D voxel terrain rendering
 */

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    const exportsObj = factory();
    module.exports = exportsObj;
    if (typeof root !== 'undefined') {
      root.ExactSlicer4D = exportsObj;
    }
  } else {
    root.ExactSlicer4D = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EPSILON = 1e-6;

  // 16 vertices of a reference 4D hypercube [-0.5, 0.5]^4
  const HYPERCUBE_VERTICES_4D = [];
  for (let i = 0; i < 16; i++) {
    HYPERCUBE_VERTICES_4D.push([
      (i & 1) ? 0.5 : -0.5,
      (i & 2) ? 0.5 : -0.5,
      (i & 4) ? 0.5 : -0.5,
      (i & 8) ? 0.5 : -0.5
    ]);
  }

  // 8 cubic boundary cells of the 4D hypercube (fixed coord = -0.5 or +0.5, 3 varying coords)
  // Each cell has 8 vertex indices from HYPERCUBE_VERTICES_4D and 12 bounding edges.
  const HYPERCUBE_CELLS = [];
  for (let dim = 0; dim < 4; dim++) {
    for (const val of [0, 1]) { // 0: -0.5, 1: +0.5
      const bitMask = 1 << dim;
      const targetBit = val << dim;
      const cellVerts = [];
      for (let i = 0; i < 16; i++) {
        if ((i & bitMask) === targetBit) {
          cellVerts.push(i);
        }
      }
      // Edges of this 3D cubic cell
      const cellEdges = [];
      for (let a = 0; a < cellVerts.length; a++) {
        for (let b = a + 1; b < cellVerts.length; b++) {
          const vA = cellVerts[a];
          const vB = cellVerts[b];
          const diff = vA ^ vB;
          // Vertices differ in exactly 1 bit
          if (diff > 0 && (diff & (diff - 1)) === 0) {
            cellEdges.push([vA, vB]);
          }
        }
      }
      HYPERCUBE_CELLS.push({
        dim: dim,
        val: val ? 0.5 : -0.5,
        vertices: cellVerts,
        edges: cellEdges
      });
    }
  }

  /**
   * Helper to access 4D vector components polymorphically from [0..3] or {x, y, z, w}
   */
  function getComp(v, idx, key) {
    if (v === null || v === undefined) return 0;
    if (Array.isArray(v)) return v[idx] !== undefined ? v[idx] : 0;
    if (v[idx] !== undefined) return v[idx];
    if (v[key] !== undefined) return v[key];
    return 0;
  }

  /**
   * Dot product in 4D supporting both array [0..3] and object {x,y,z,w}
   */
  function dot4(a, b) {
    const ax = getComp(a, 0, 'x'), ay = getComp(a, 1, 'y'), az = getComp(a, 2, 'z'), aw = getComp(a, 3, 'w');
    const bx = getComp(b, 0, 'x'), by = getComp(b, 1, 'y'), bz = getComp(b, 2, 'z'), bw = getComp(b, 3, 'w');
    return ax * bx + ay * by + az * bz + aw * bw;
  }

  /**
   * Normalize 4D vector supporting both array [0..3] and object {x,y,z,w}
   */
  function normalize4(v) {
    const x = getComp(v, 0, 'x'), y = getComp(v, 1, 'y'), z = getComp(v, 2, 'z'), w = getComp(v, 3, 'w');
    const len = Math.hypot(x, y, z, w);
    if (len < EPSILON) return [0, 0, 0, 1];
    return [x / len, y / len, z / len, w / len];
  }

  /**
   * Project a 4D point into local 3D hyperplane coordinates
   * @param {Array<number>|Object} p4 - 4D point
   * @param {Object} [basis] - Basis object or SliceTransformer4D
   * @param {Array<number>|Object} [anchor] - Optional anchor/origin point
   * @returns {Array<number>} [u1, u2, u3]
   */
  function projectTo3D(p4, basis = null, anchor = null) {
    const b = basis || { u1: [1, 0, 0, 0], u2: [0, 1, 0, 0], u3: [0, 0, 1, 0] };
    const u1 = b.u1 || (b.getBasis ? b.getBasis().u1 : [1, 0, 0, 0]);
    const u2 = b.u2 || (b.getBasis ? b.getBasis().u2 : [0, 1, 0, 0]);
    const u3 = b.u3 || (b.getBasis ? b.getBasis().u3 : [0, 0, 1, 0]);

    let diff = p4;
    const orig = anchor || b.origin || b.anchor || null;
    if (orig) {
      const px = getComp(p4, 0, 'x'), py = getComp(p4, 1, 'y'), pz = getComp(p4, 2, 'z'), pw = getComp(p4, 3, 'w');
      const ox = getComp(orig, 0, 'x'), oy = getComp(orig, 1, 'y'), oz = getComp(orig, 2, 'z'), ow = getComp(orig, 3, 'w');
      diff = [px - ox, py - oy, pz - oz, pw - ow];
    }

    return [
      dot4(u1, diff),
      dot4(u2, diff),
      dot4(u3, diff)
    ];
  }

  /**
   * Build standard orthonormal basis (u1, u2, u3) for hyperplane orthogonal to normal n4
   */
  function buildHyperplaneBasis4D(n4) {
    const n = normalize4(n4);

    // Pick candidate not parallel to n
    let candidate = [1, 0, 0, 0];
    if (Math.abs(dot4(n, candidate)) > 0.9) {
      candidate = [0, 1, 0, 0];
    }

    // Gram-Schmidt u1
    let d = dot4(candidate, n);
    let u1 = [candidate[0] - d * n[0], candidate[1] - d * n[1], candidate[2] - d * n[2], candidate[3] - d * n[3]];
    u1 = normalize4(u1);

    // Gram-Schmidt u2
    candidate = [0, 0, 1, 0];
    if (Math.abs(dot4(n, candidate)) > 0.8 || Math.abs(dot4(u1, candidate)) > 0.8) {
      candidate = [0, 0, 0, 1];
    }
    d = dot4(candidate, n);
    let d1 = dot4(candidate, u1);
    let u2 = [
      candidate[0] - d * n[0] - d1 * u1[0],
      candidate[1] - d * n[1] - d1 * u1[1],
      candidate[2] - d * n[2] - d1 * u1[2],
      candidate[3] - d * n[3] - d1 * u1[3]
    ];
    u2 = normalize4(u2);

    // Gram-Schmidt u3
    candidate = [0, 1, 0, 0];
    if (Math.abs(dot4(n, candidate)) > 0.7 || Math.abs(dot4(u1, candidate)) > 0.7 || Math.abs(dot4(u2, candidate)) > 0.7) {
      candidate = [0, 0, 0, 1];
    }
    d = dot4(candidate, n);
    d1 = dot4(candidate, u1);
    let d2 = dot4(candidate, u2);
    let u3 = [
      candidate[0] - d * n[0] - d1 * u1[0] - d2 * u2[0],
      candidate[1] - d * n[1] - d1 * u1[1] - d2 * u2[1],
      candidate[2] - d * n[2] - d1 * u1[2] - d2 * u2[2],
      candidate[3] - d * n[3] - d1 * u1[3] - d2 * u2[3]
    ];
    u3 = normalize4(u3);

    return { normal: n, u1: u1, u2: u2, u3: u3 };
  }

  /**
   * 4D Givens planar rotation
   */
  function rotate4D(v, plane = 'XW', angleRad = 0) {
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    const x = getComp(v, 0, 'x');
    const y = getComp(v, 1, 'y');
    const z = getComp(v, 2, 'z');
    const w = getComp(v, 3, 'w');
    let rx = x, ry = y, rz = z, rw = w;
    switch ((plane || 'XW').toUpperCase()) {
      case 'XW': rx = x * cosA - w * sinA; rw = x * sinA + w * cosA; break;
      case 'YW': ry = y * cosA - w * sinA; rw = y * sinA + w * cosA; break;
      case 'ZW': rz = z * cosA - w * sinA; rw = z * sinA + w * cosA; break;
      case 'XY': rx = x * cosA - y * sinA; ry = x * sinA + y * cosA; break;
      case 'YZ': ry = y * cosA - z * sinA; rz = y * sinA + z * cosA; break;
      case 'ZX': rz = z * cosA - x * sinA; rx = z * sinA + x * cosA; break;
    }
    return Array.isArray(v) ? [rx, ry, rz, rw] : { x: rx, y: ry, z: rz, w: rw };
  }

  const SCRATCH_WORLD_VERTS_4D = Array.from({ length: 16 }, () => [0, 0, 0, 0]);
  const SCRATCH_DISTANCES = new Float64Array(16);
  const SCRATCH_SORT_ARRAY = Array.from({ length: 16 }, () => ({ pt: null, angle: 0 }));

  /**
   * Slice a single rotated 4D hypercube with a hyperplane and produce 3D polyhedral faces.
   * 
   * @param {Array<number>|Object} center4D - [x, y, z, w] center of hypercube
   * @param {number} size - side length of hypercube (e.g. 1.0 or 0.94)
   * @param {string|null} rotPlane - 4D rotation plane ('XW', 'YW', 'ZW', 'XY', 'XZ', 'YZ')
   * @param {number} angleRad - 4D rotation angle in radians
   * @param {Array<number>} normal4D - unit 4D normal of cutting hyperplane
   * @param {number} offsetD - hyperplane scalar offset (n · x = offsetD)
   * @param {Object} [basis] - optional orthonormal basis { u1, u2, u3 }
   * @returns {Object|null} Exact polyhedral geometry { vertices, normals, uvs, indices, vertexCount, faceCount, polyhedronType, centroid }
   */
  function sliceRotatedHypercube(center4D, size = 1.0, rotPlane = null, angleRad = 0, normal4D = [0, 0, 0, 1], offsetD = 0, basis = null) {
    const n4 = normalize4(normal4D || [0, 0, 0, 1]);
    const b = basis || buildHyperplaneBasis4D(n4);
    const halfSize = size * 0.5;

    const cx = getComp(center4D, 0, 'x');
    const cy = getComp(center4D, 1, 'y');
    const cz = getComp(center4D, 2, 'z');
    const cw = getComp(center4D, 3, 'w');

    const u1 = b.u1 || (b.getBasis ? b.getBasis().u1 : [1, 0, 0, 0]);
    const u2 = b.u2 || (b.getBasis ? b.getBasis().u2 : [0, 1, 0, 0]);
    const u3 = b.u3 || (b.getBasis ? b.getBasis().u3 : [0, 0, 1, 0]);

    // Transform hypercube vertices to world 4D coordinates with full 4D orientation rotation
    const hasRotation = rotPlane && Math.abs(angleRad || 0) > 1e-8;
    for (let i = 0; i < 16; i++) {
      const v = HYPERCUBE_VERTICES_4D[i];
      const p = SCRATCH_WORLD_VERTS_4D[i];
      const lx = cx + v[0] * size;
      const ly = cy + v[1] * size;
      const lz = cz + v[2] * size;
      const lw = cw + v[3] * size;
      if (hasRotation) {
        const r = rotate4D([lx, ly, lz, lw], rotPlane, angleRad);
        p[0] = r[0]; p[1] = r[1]; p[2] = r[2]; p[3] = r[3];
      } else {
        p[0] = lx; p[1] = ly; p[2] = lz; p[3] = lw;
      }
      SCRATCH_DISTANCES[i] = dot4(n4, p) - offsetD;
    }

    const worldVerts4D = SCRATCH_WORLD_VERTS_4D;
    const distances = SCRATCH_DISTANCES;

    // Quick bounding check
    let hasPos = false;
    let hasNeg = false;
    let hasZero = false;
    for (let i = 0; i < 16; i++) {
      if (distances[i] > EPSILON) hasPos = true;
      else if (distances[i] < -EPSILON) hasNeg = true;
      else hasZero = true;
    }

    if (!hasPos && !hasNeg) {
      return null;
    }
    if (!hasZero && (!hasPos || !hasNeg)) {
      return null;
    }

    // Helper: project 4D point to 3D hyperplane basis with exact origin alignment
    function projectTo3DLocal(p4) {
      if (b && typeof b.projectToLocal3D === 'function') {
        const pr = b.projectToLocal3D(p4[0], p4[1], p4[2], p4[3]);
        return [pr.u1, pr.u2, pr.u3];
      }
      const ox = (b && b.origin) ? (b.origin.x || 0) : 0;
      const oy = (b && b.origin) ? (b.origin.y || 0) : 0;
      const oz = (b && b.origin) ? (b.origin.z || 0) : 0;
      const ow = (b && b.origin) ? (b.origin.w || 0) : 0;
      const dx = p4[0] - ox;
      const dy = p4[1] - oy;
      const dz = p4[2] - oz;
      const dw = p4[3] - ow;
      return [
        getComp(u1, 0, 'x') * dx + getComp(u1, 1, 'y') * dy + getComp(u1, 2, 'z') * dz + getComp(u1, 3, 'w') * dw,
        getComp(u2, 0, 'x') * dx + getComp(u2, 1, 'y') * dy + getComp(u2, 2, 'z') * dz + getComp(u2, 3, 'w') * dw,
        getComp(u3, 0, 'x') * dx + getComp(u3, 1, 'y') * dy + getComp(u3, 2, 'z') * dz + getComp(u3, 3, 'w') * dw
      ];
    }

    // Compute intersection polygon for each of the 8 3D boundary cells
    const polygonFaces3D = [];
    const allPolyVerts3D = [];

    for (let c = 0; c < HYPERCUBE_CELLS.length; c++) {
      const cell = HYPERCUBE_CELLS[c];
      const cellIntersections = [];

      // 1. Check cell vertices that lie directly on hyperplane
      for (let vIdx of cell.vertices) {
        if (Math.abs(distances[vIdx]) <= EPSILON) {
          const p3D = projectTo3DLocal(worldVerts4D[vIdx]);
          addUniquePoint(cellIntersections, p3D);
        }
      }

      // 2. Check cell edges that cross hyperplane
      for (let e = 0; e < cell.edges.length; e++) {
        const iA = cell.edges[e][0];
        const iB = cell.edges[e][1];
        const dA = distances[iA];
        const dB = distances[iB];

        if ((dA > EPSILON && dB < -EPSILON) || (dA < -EPSILON && dB > EPSILON)) {
          const t = -dA / (dB - dA);
          const pA = worldVerts4D[iA];
          const pB = worldVerts4D[iB];
          const pInt4 = [
            pA[0] + t * (pB[0] - pA[0]),
            pA[1] + t * (pB[1] - pA[1]),
            pA[2] + t * (pB[2] - pA[2]),
            pA[3] + t * (pB[3] - pA[3])
          ];
          const p3D = projectTo3DLocal(pInt4);
          addUniquePoint(cellIntersections, p3D);
        }
      }

      if (cellIntersections.length >= 3) {
        // At exact symmetric angles (e.g. XW=45°), two 4D boundary
        // cells can induce the same 3D face. Emit that face only once.
        const duplicate = polygonFaces3D.some(face => face.points.length === cellIntersections.length &&
          cellIntersections.every(p => face.points.some(q =>
            Math.abs(p[0] - q[0]) < EPSILON && Math.abs(p[1] - q[1]) < EPSILON && Math.abs(p[2] - q[2]) < EPSILON)));
        if (duplicate) continue;
        polygonFaces3D.push({
          cell: cell,
          points: cellIntersections
        });
        for (let pt of cellIntersections) {
          allPolyVerts3D.push(pt);
        }
      }
    }

    if (polygonFaces3D.length < 4 || allPolyVerts3D.length < 4) {
      return null;
    }

    // Polyhedron centroid in 3D
    const polyCentroid = [0, 0, 0];
    for (let pt of allPolyVerts3D) {
      polyCentroid[0] += pt[0];
      polyCentroid[1] += pt[1];
      polyCentroid[2] += pt[2];
    }
    polyCentroid[0] /= allPolyVerts3D.length;
    polyCentroid[1] /= allPolyVerts3D.length;
    polyCentroid[2] /= allPolyVerts3D.length;

    // Triangulate each planar polygon face
    const finalVertices = [];
    const finalNormals = [];
    const finalUVs = [];
    const finalIndices = [];

    for (let f = 0; f < polygonFaces3D.length; f++) {
      const faceItem = polygonFaces3D[f];
      const faceVerts = faceItem.points || faceItem;
      const cell = faceItem.cell;
      const M = faceVerts.length;
      if (M < 3) {
        return null;
      }

      // Face centroid
      const faceCentroid = [0, 0, 0];
      for (let pt of faceVerts) {
        faceCentroid[0] += pt[0];
        faceCentroid[1] += pt[1];
        faceCentroid[2] += pt[2];
      }
      faceCentroid[0] /= M;
      faceCentroid[1] /= M;
      faceCentroid[2] /= M;

      // Analytical outward face normal from 4D cell normal
      let fn;
      if (cell) {
        const localCellNorm = [0, 0, 0, 0];
        localCellNorm[cell.dim] = cell.val > 0 ? 1 : -1;
        const worldCellNorm = hasRotation ? rotate4D(localCellNorm, rotPlane, angleRad) : localCellNorm;
        const n3D = [
          dot4(u1, worldCellNorm),
          dot4(u2, worldCellNorm),
          dot4(u3, worldCellNorm)
        ];
        const n3DLen = Math.sqrt(n3D[0] * n3D[0] + n3D[1] * n3D[1] + n3D[2] * n3D[2]);
        if (n3DLen > 1e-12) {
          fn = [n3D[0] / n3DLen, n3D[1] / n3DLen, n3D[2] / n3DLen];
        }
      }

      // Fallback if cell normal projection is degenerate
      if (!fn) {
        let maxCrossLenSq = 0;
        let bestCross = [0, 0, 0];
        for (let i = 0; i < M; i++) {
          for (let j = i + 1; j < M; j++) {
            for (let k = j + 1; k < M; k++) {
              const p0 = faceVerts[i], p1 = faceVerts[j], p2 = faceVerts[k];
              const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
              const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
              const cr = [
                e1[1] * e2[2] - e1[2] * e2[1],
                e1[2] * e2[0] - e1[0] * e2[2],
                e1[0] * e2[1] - e1[1] * e2[0]
              ];
              const lsq = cr[0] * cr[0] + cr[1] * cr[1] + cr[2] * cr[2];
              if (lsq > maxCrossLenSq) {
                maxCrossLenSq = lsq;
                bestCross = cr;
              }
            }
          }
        }
        if (maxCrossLenSq < 1e-24) {
          return null;
        }
        const clen = Math.sqrt(maxCrossLenSq);
        fn = [bestCross[0] / clen, bestCross[1] / clen, bestCross[2] / clen];
      }

      // Ensure outward-facing normal relative to polyhedron centroid
      const toFace = [
        faceCentroid[0] - polyCentroid[0],
        faceCentroid[1] - polyCentroid[1],
        faceCentroid[2] - polyCentroid[2]
      ];
      if (fn[0] * toFace[0] + fn[1] * toFace[1] + fn[2] * toFace[2] < 0) {
        fn = [-fn[0], -fn[1], -fn[2]];
      }

      // Build face local 2D axes a1, a2
      let maxDistSq = 0;
      let bestA1 = null;
      for (let i = 0; i < M; i++) {
        const d = [
          faceVerts[i][0] - faceCentroid[0],
          faceVerts[i][1] - faceCentroid[1],
          faceVerts[i][2] - faceCentroid[2]
        ];
        const distSq = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
        if (distSq > maxDistSq) {
          maxDistSq = distSq;
          bestA1 = d;
        }
      }
      if (maxDistSq < 1e-24 || !bestA1) {
        return null;
      }

      let dotA1Fn = bestA1[0] * fn[0] + bestA1[1] * fn[1] + bestA1[2] * fn[2];
      let a1 = [
        bestA1[0] - dotA1Fn * fn[0],
        bestA1[1] - dotA1Fn * fn[1],
        bestA1[2] - dotA1Fn * fn[2]
      ];
      let a1Len = Math.sqrt(a1[0] * a1[0] + a1[1] * a1[1] + a1[2] * a1[2]);
      if (a1Len < 1e-12) {
        const candidate = Math.abs(fn[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
        dotA1Fn = candidate[0] * fn[0] + candidate[1] * fn[1] + candidate[2] * fn[2];
        a1 = [candidate[0] - dotA1Fn * fn[0], candidate[1] - dotA1Fn * fn[1], candidate[2] - dotA1Fn * fn[2]];
        a1Len = Math.sqrt(a1[0] * a1[0] + a1[1] * a1[1] + a1[2] * a1[2]);
        if (a1Len < 1e-12) return null;
      }
      a1 = [a1[0] / a1Len, a1[1] / a1Len, a1[2] / a1Len];

      const a2 = [
        fn[1] * a1[2] - fn[2] * a1[1],
        fn[2] * a1[0] - fn[0] * a1[2],
        fn[0] * a1[1] - fn[1] * a1[0]
      ];

      // Project face vertices to 2D and sort angularly (Counter-Clockwise)
      for (let i = 0; i < M; i++) {
        const pt = faceVerts[i];
        const rx = pt[0] - faceCentroid[0];
        const ry = pt[1] - faceCentroid[1];
        const rz = pt[2] - faceCentroid[2];
        const u = rx * a1[0] + ry * a1[1] + rz * a1[2];
        const v = rx * a2[0] + ry * a2[1] + rz * a2[2];
        const item = SCRATCH_SORT_ARRAY[i];
        item.pt = pt;
        item.angle = Math.atan2(v, u);
      }
      const sorted = SCRATCH_SORT_ARRAY.slice(0, M);
      sorted.sort((a, b) => a.angle - b.angle);

      // Fan triangulation from vertex 0
      const baseIdx = finalVertices.length / 3;
      for (let i = 0; i < sorted.length; i++) {
        const pt = sorted[i].pt;
        finalVertices.push(pt[0], pt[1], pt[2]);
        finalNormals.push(fn[0], fn[1], fn[2]);
        finalUVs.push((pt[0] + halfSize) / size, (pt[1] + halfSize) / size);
      }

      for (let i = 1; i < sorted.length - 1; i++) {
        finalIndices.push(baseIdx, baseIdx + i, baseIdx + i + 1);
      }
    }

    if (finalVertices.length === 0 || finalIndices.length === 0) {
      return null;
    }

    const vertexCount = finalVertices.length / 3;
    const faceCount = polygonFaces3D.length;
    const polyhedronType = classifyPolyhedron(faceCount, vertexCount, polygonFaces3D);

    return {
      vertices: new Float32Array(finalVertices),
      normals: new Float32Array(finalNormals),
      uvs: new Float32Array(finalUVs),
      indices: new Uint32Array(finalIndices),
      vertexCount: vertexCount,
      faceCount: faceCount,
      polyhedronType: polyhedronType,
      centroid: polyCentroid
    };
  }

  /**
   * Slice a single 4D hypercube with a hyperplane and produce 3D polyhedral faces
   * 
   * @param {Array<number>|Object} center4D - [x, y, z, w] center of hypercube
   * @param {number} size - side length of hypercube (e.g. 1.0 or 0.94)
   * @param {Array<number>} normal4D - unit 4D normal of cutting hyperplane
   * @param {number} offsetD - hyperplane scalar offset (n · x = offsetD)
   * @param {Object} [basis] - optional orthonormal basis { u1, u2, u3 }
   * @param {Object} [rotation4D] - optional rotation { plane, angle }
   * @returns {Object|null} Exact polyhedral geometry { vertices, normals, uvs, indices, type, vertexCount, faceCount }
   */
  function sliceHypercube(center4D, size, normal4D, offsetD, basis, rotation4D) {
    if (rotation4D) {
      const plane = rotation4D.plane || rotation4D.rotPlane || 'XW';
      const angle = rotation4D.angle !== undefined ? rotation4D.angle : (rotation4D.angleRad || 0);
      return sliceRotatedHypercube(center4D, size, plane, angle, normal4D, offsetD, basis);
    }
    return sliceRotatedHypercube(center4D, size, null, 0, normal4D, offsetD, basis);
  }

  /**
   * Slice an array of 4D voxels (polycube) rotated around origin with a hyperplane
   * 
   * @param {Array<Object>} voxels4D - array of { x, y, z, w, color }
   * @param {number} voxelSize - side length of individual voxels
   * @param {string} rotPlane - 4D rotation plane ('XW', 'YW', 'ZW')
   * @param {number} angleRad - rotation angle in radians
   * @param {Array<number>} normal4D - unit 4D normal of cutting hyperplane
   * @param {number} offsetD - hyperplane scalar offset
   * @param {Object} [basis] - optional basis
   * @returns {Array<Object>} array of { voxel, color, poly }
   */
  function slicePolycube(voxels4D, voxelSize = 0.94, rotPlane = 'XW', angleRad = 0, normal4D = [0, 0, 0, 1], offsetD = 0, basis = null) {
    const n4 = normalize4(normal4D);
    const b = basis || buildHyperplaneBasis4D(n4);
    const results = [];

    for (let i = 0; i < voxels4D.length; i++) {
      const v = voxels4D[i];
      const cx = getComp(v, 0, 'x');
      const cy = getComp(v, 1, 'y');
      const cz = getComp(v, 2, 'z');
      const cw = getComp(v, 3, 'w');
      const color = v.color || '#38bdf8';

      const poly = sliceRotatedHypercube([cx, cy, cz, cw], voxelSize, rotPlane, angleRad, n4, offsetD, b);
      if (poly && poly.vertexCount > 0) {
        results.push({
          voxel: v,
          color: color,
          poly: poly
        });
      }
    }
    return results;
  }

  /**
   * Helper to parse color in various formats (hex string, CSS rgb, number, array, THREE.Color) to [r, g, b] in [0, 1]
   */
  function parseColorRGB(color) {
    if (!color) return [0.22, 0.74, 0.97]; // Default #38bdf8
    if (Array.isArray(color)) {
      if (color.length >= 3) {
        const is255 = color[0] > 1 || color[1] > 1 || color[2] > 1;
        return is255 ? [color[0] / 255, color[1] / 255, color[2] / 255] : [color[0], color[1], color[2]];
      }
      return [0.22, 0.74, 0.97];
    }
    if (typeof color === 'number') {
      const r = ((color >> 16) & 255) / 255;
      const g = ((color >> 8) & 255) / 255;
      const b = (color & 255) / 255;
      return [r, g, b];
    }
    if (typeof color === 'object' && color !== null && color.r !== undefined && color.g !== undefined && color.b !== undefined) {
      return [color.r, color.g, color.b];
    }
    if (typeof color === 'string') {
      const str = color.trim();
      if (str.startsWith('#')) {
        let hex = str.slice(1);
        if (hex.length === 3) {
          hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        }
        if (hex.length === 6) {
          const num = parseInt(hex, 16);
          if (!isNaN(num)) {
            return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
          }
        }
      } else if (str.startsWith('rgb')) {
        const match = str.match(/\(([^)]+)\)/);
        if (match) {
          const parts = match[1].split(',').map(p => parseFloat(p.trim()));
          if (parts.length >= 3) {
            return [parts[0] / 255, parts[1] / 255, parts[2] / 255];
          }
        }
      }
    }
    return [0.22, 0.74, 0.97];
  }

  /**
   * Slice an array of 4D voxels (polycube) and merge all resulting polyhedral geometries
   * into a single contiguous polyData object for single-draw-call rendering with per-vertex colors.
   * 
   * @param {Array<Object>} voxels4D - array of { x, y, z, w, color } or [x, y, z, w]
   * @param {number} [voxelSize=0.94] - side length of individual voxels
   * @param {string|Array<number>} [rotPlane='XW'] - 4D rotation plane ('XW', 'YW', 'ZW') OR normal4D
   * @param {number} [angleRad=0] - rotation angle in radians OR offsetD
   * @param {Array<number>} [normal4D=[0,0,0,1]] - unit 4D normal of cutting hyperplane
   * @param {number} [offsetD=0] - hyperplane scalar offset (n · x = offsetD)
   * @param {Object} [basis=null] - optional basis
   * @returns {Object} { vertices, normals, uvs, colors, indices, vertexCount, faceCount, totalPolyhedra, polyhedra }
   */
  function slicePolycubeMerged(voxels4D, voxelSize = 0.94, rotPlane = 'XW', angleRad = 0, normal4D = [0, 0, 0, 1], offsetD = 0, basis = null) {
    if (!voxels4D || voxels4D.length === 0) {
      return {
        vertices: new Float32Array(0),
        normals: new Float32Array(0),
        uvs: new Float32Array(0),
        colors: new Float32Array(0),
        indices: new Uint32Array(0),
        vertexCount: 0,
        faceCount: 0,
        totalPolyhedra: 0,
        polyhedra: []
      };
    }

    let plane = rotPlane;
    let angle = angleRad;
    let n4Param = normal4D;
    let offD = offsetD;
    let bParam = basis;

    // Handle polymorphic call signatures where normal4D is passed in 3rd/4th position
    if (rotPlane && (Array.isArray(rotPlane) || (typeof rotPlane === 'object' && rotPlane.x !== undefined))) {
      n4Param = rotPlane;
      offD = typeof angleRad === 'number' ? angleRad : 0;
      bParam = normal4D;
      plane = null;
      angle = 0;
    }

    const n4 = normalize4(n4Param || [0, 0, 0, 1]);
    const b = bParam || buildHyperplaneBasis4D(n4);

    const mergedVertices = [];
    const mergedNormals = [];
    const mergedUVs = [];
    const mergedColors = [];
    const mergedIndices = [];
    const polyhedra = [];
    let totalFaces = 0;

    for (let i = 0; i < voxels4D.length; i++) {
      const v = voxels4D[i];
      const cx = getComp(v, 0, 'x');
      const cy = getComp(v, 1, 'y');
      const cz = getComp(v, 2, 'z');
      const cw = getComp(v, 3, 'w');
      const col = parseColorRGB(v.color);

      const poly = sliceRotatedHypercube([cx, cy, cz, cw], voxelSize, plane, angle, n4, offD, b);
      if (!poly || poly.vertexCount === 0 || !poly.vertices || poly.vertices.length === 0) {
        continue;
      }

      polyhedra.push({
        voxel: v,
        color: col,
        poly: poly
      });

      totalFaces += (poly.faceCount || 0);
      const baseVertexIndex = mergedVertices.length / 3;

      for (let j = 0; j < poly.vertices.length; j += 3) {
        mergedVertices.push(poly.vertices[j], poly.vertices[j + 1], poly.vertices[j + 2]);
        mergedColors.push(col[0], col[1], col[2]);
      }

      if (poly.normals && poly.normals.length > 0) {
        for (let j = 0; j < poly.normals.length; j++) {
          mergedNormals.push(poly.normals[j]);
        }
      } else {
        for (let j = 0; j < poly.vertices.length; j += 3) {
          mergedNormals.push(0, 1, 0);
        }
      }

      if (poly.uvs && poly.uvs.length > 0) {
        for (let j = 0; j < poly.uvs.length; j++) {
          mergedUVs.push(poly.uvs[j]);
        }
      } else {
        for (let j = 0; j < poly.vertices.length; j += 3) {
          mergedUVs.push(0, 0);
        }
      }

      if (poly.indices && poly.indices.length > 0) {
        for (let j = 0; j < poly.indices.length; j++) {
          mergedIndices.push(baseVertexIndex + poly.indices[j]);
        }
      }
    }

    const totalVerts = mergedVertices.length / 3;
    return {
      vertices: new Float32Array(mergedVertices),
      normals: new Float32Array(mergedNormals),
      uvs: new Float32Array(mergedUVs),
      colors: new Float32Array(mergedColors),
      indices: new Uint32Array(mergedIndices),
      vertexCount: totalVerts,
      faceCount: totalFaces,
      totalPolyhedra: polyhedra.length,
      polyhedra: polyhedra
    };
  }

  function addUniquePoint(pointList, pt) {
    for (let k = 0; k < pointList.length; k++) {
      const ex = pointList[k];
      const dx = ex[0] - pt[0];
      const dy = ex[1] - pt[1];
      const dz = ex[2] - pt[2];
      if (dx * dx + dy * dy + dz * dz < 1e-8) {
        return;
      }
    }
    pointList.push(pt);
  }

  /**
   * Classify 3D polyhedron shape mathematically
   */
  function classifyPolyhedron(faceCount, vertexCount, faces) {
    if (faceCount === 4) return 'TETRAHEDRON';
    if (faceCount === 5) return 'TRIANGULAR_PRISM';
    if (faceCount === 6) return 'CUBE';
    if (faceCount === 8) {
      if (faces) {
        const triFaces = faces.filter(f => (f && f.points ? f.points.length : (f && f.length ? f.length : 0)) === 3).length;
        if (triFaces === 8) return 'OCTAHEDRON';
        const hexFaces = faces.filter(f => (f && f.points ? f.points.length : (f && f.length ? f.length : 0)) === 6).length;
        if (hexFaces === 2) return 'HEXAGONAL_PRISM';
        if (hexFaces === 4) return 'TRUNCATED_TETRAHEDRON';
      }
      return 'OCTAHEDRON';
    }
    if (faceCount >= 7) return 'GENERAL_POLYHEDRON';
    return 'UNKNOWN';
  }

  /**
   * Slice a 4D voxel grid region with a hyperplane and merge all exact polyhedral meshes
   */
  function sliceVoxelRegion(voxelGrid, normal4D, offsetD, basis, minX, maxX, minY, maxY, minZ, maxZ, minW, maxW) {
    const n4 = normalize4(normal4D);
    const b = basis || buildHyperplaneBasis4D(n4);

    const mergedVertices = [];
    const mergedNormals = [];
    const mergedUVs = [];
    const mergedColors = [];
    const mergedIndices = [];

    const polyhedra = [];

    const VOXEL_HEX_COLORS = {
      1: [0.13, 0.59, 0.95], // Water (Blue)
      2: [0.30, 0.69, 0.31], // Grass (Green)
      3: [0.47, 0.33, 0.28], // Dirt (Brown)
      4: [0.94, 0.87, 0.60], // Sand (Yellow-beige)
      5: [0.62, 0.62, 0.62], // Stone (Gray)
      6: [0.55, 0.27, 0.07], // Wood
      7: [0.80, 0.20, 0.20], // Brick
      8: [1.00, 0.84, 0.00], // Gold
      9: [0.61, 0.15, 0.69]  // Crystal (Purple)
    };

    for (let w = minW; w <= maxW; w++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            let vType = 0;
            if (voxelGrid && typeof voxelGrid.getVoxel === 'function') {
              vType = voxelGrid.getVoxel(x, y, z, w);
            }
            if (vType === 0) continue; // Air

            const center = [x, y, z, w];
            const poly = sliceRotatedHypercube(center, 0.94, null, 0, n4, offsetD, b);
            if (!poly) continue;

            polyhedra.push({
              x, y, z, w, type: vType, poly
            });

            const col = VOXEL_HEX_COLORS[vType] || [0.8, 0.8, 0.8];
            const baseIdx = mergedVertices.length / 3;

            for (let i = 0; i < poly.vertices.length; i += 3) {
              mergedVertices.push(poly.vertices[i], poly.vertices[i + 1], poly.vertices[i + 2]);
              mergedNormals.push(poly.normals[i], poly.normals[i + 1], poly.normals[i + 2]);
              mergedColors.push(col[0], col[1], col[2]);
            }
            for (let i = 0; i < poly.uvs.length; i += 2) {
              mergedUVs.push(poly.uvs[i], poly.uvs[i + 1]);
            }
            for (let i = 0; i < poly.indices.length; i++) {
              mergedIndices.push(baseIdx + poly.indices[i]);
            }
          }
        }
      }
    }

    return {
      polyhedra,
      totalPolyhedra: polyhedra.length,
      vertices: new Float32Array(mergedVertices),
      normals: new Float32Array(mergedNormals),
      colors: new Float32Array(mergedColors),
      uvs: new Float32Array(mergedUVs),
      indices: new Uint32Array(mergedIndices)
    };
  }

  /**
   * Constructs a Three.js BufferGeometry from exact polyhedral slice data
   * @returns {Object|null} THREE.BufferGeometry instance
   */
  function createThreeGeometry(polyData) {
    if (!polyData || polyData.vertexCount === 0 || !polyData.vertices || polyData.vertices.length === 0) {
      return null;
    }
    const THREE_OBJ = typeof THREE !== 'undefined' ? THREE : (typeof window !== 'undefined' ? window.THREE : (typeof globalThis !== 'undefined' ? globalThis.THREE : null));
    if (!THREE_OBJ || typeof THREE_OBJ.BufferGeometry === 'undefined') {
      return null;
    }

    const geom = new THREE_OBJ.BufferGeometry();
    const posArray = polyData.vertices instanceof Float32Array ? polyData.vertices : new Float32Array(polyData.vertices);
    geom.setAttribute('position', new THREE_OBJ.BufferAttribute(posArray, 3));

    if (polyData.normals && polyData.normals.length > 0) {
      const normArray = polyData.normals instanceof Float32Array ? polyData.normals : new Float32Array(polyData.normals);
      geom.setAttribute('normal', new THREE_OBJ.BufferAttribute(normArray, 3));
    }

    if (polyData.uvs && polyData.uvs.length > 0) {
      const uvArray = polyData.uvs instanceof Float32Array ? polyData.uvs : new Float32Array(polyData.uvs);
      geom.setAttribute('uv', new THREE_OBJ.BufferAttribute(uvArray, 2));
    }

    if (polyData.colors && polyData.colors.length > 0) {
      const colArray = polyData.colors instanceof Float32Array ? polyData.colors : new Float32Array(polyData.colors);
      geom.setAttribute('color', new THREE_OBJ.BufferAttribute(colArray, 3));
    }

    if (polyData.indices && polyData.indices.length > 0) {
      const idxArray = (polyData.indices instanceof Uint32Array || polyData.indices instanceof Uint16Array)
        ? polyData.indices
        : new Uint32Array(polyData.indices);
      const attr = new THREE_OBJ.BufferAttribute(idxArray, 1);
      if (typeof geom.setIndex === 'function') {
        geom.setIndex(attr);
      } else {
        geom.index = attr;
      }
    }

    return geom;
  }

  /**
   * In-place update of Three.js BufferGeometry attributes with zero GC overhead
   * 
   * @param {Object} geometry - Existing THREE.BufferGeometry
   * @param {Object} polyData - { vertices, normals, uvs, colors, indices, vertexCount }
   * @returns {Object} Updated geometry
   */
  function updateDynamicBufferGeometry(geometry, polyData) {
    if (!geometry) return null;
    const THREE_OBJ = typeof THREE !== 'undefined' ? THREE : (typeof window !== 'undefined' ? window.THREE : (typeof globalThis !== 'undefined' ? globalThis.THREE : null));

    if (!polyData || polyData.vertexCount === 0 || !polyData.vertices || polyData.vertices.length === 0) {
      if (typeof geometry.setDrawRange === 'function') {
        geometry.setDrawRange(0, 0);
      }
      return geometry;
    }

    if (!THREE_OBJ) return geometry;

    // 1. Update position attribute
    let posAttr = geometry.getAttribute('position');
    const vertLen = polyData.vertices.length;
    if (posAttr && posAttr.array && posAttr.array.length >= vertLen) {
      posAttr.array.set(polyData.vertices);
      posAttr.needsUpdate = true;
    } else {
      const posArray = polyData.vertices instanceof Float32Array ? polyData.vertices : new Float32Array(polyData.vertices);
      posAttr = new THREE_OBJ.BufferAttribute(posArray, 3);
      if (posAttr.setUsage && THREE_OBJ.DynamicDrawUsage) posAttr.setUsage(THREE_OBJ.DynamicDrawUsage);
      geometry.setAttribute('position', posAttr);
    }

    // 2. Update normal attribute
    if (polyData.normals && polyData.normals.length > 0) {
      let normAttr = geometry.getAttribute('normal');
      const normLen = polyData.normals.length;
      if (normAttr && normAttr.array && normAttr.array.length >= normLen) {
        normAttr.array.set(polyData.normals);
        normAttr.needsUpdate = true;
      } else {
        const normArray = polyData.normals instanceof Float32Array ? polyData.normals : new Float32Array(polyData.normals);
        normAttr = new THREE_OBJ.BufferAttribute(normArray, 3);
        if (normAttr.setUsage && THREE_OBJ.DynamicDrawUsage) normAttr.setUsage(THREE_OBJ.DynamicDrawUsage);
        geometry.setAttribute('normal', normAttr);
      }
    }

    // 3. Update UV attribute
    if (polyData.uvs && polyData.uvs.length > 0) {
      let uvAttr = geometry.getAttribute('uv');
      const uvLen = polyData.uvs.length;
      if (uvAttr && uvAttr.array && uvAttr.array.length >= uvLen) {
        uvAttr.array.set(polyData.uvs);
        uvAttr.needsUpdate = true;
      } else {
        const uvArray = polyData.uvs instanceof Float32Array ? polyData.uvs : new Float32Array(polyData.uvs);
        uvAttr = new THREE_OBJ.BufferAttribute(uvArray, 2);
        if (uvAttr.setUsage && THREE_OBJ.DynamicDrawUsage) uvAttr.setUsage(THREE_OBJ.DynamicDrawUsage);
        geometry.setAttribute('uv', uvAttr);
      }
    }

    // 4. Update color attribute
    if (polyData.colors && polyData.colors.length > 0) {
      let colAttr = geometry.getAttribute('color');
      const colLen = polyData.colors.length;
      if (colAttr && colAttr.array && colAttr.array.length >= colLen) {
        colAttr.array.set(polyData.colors);
        colAttr.needsUpdate = true;
      } else {
        const colArray = polyData.colors instanceof Float32Array ? polyData.colors : new Float32Array(polyData.colors);
        colAttr = new THREE_OBJ.BufferAttribute(colArray, 3);
        if (colAttr.setUsage && THREE_OBJ.DynamicDrawUsage) colAttr.setUsage(THREE_OBJ.DynamicDrawUsage);
        geometry.setAttribute('color', colAttr);
      }
    }

    // 5. Update index attribute and draw range
    if (polyData.indices && polyData.indices.length > 0) {
      let idxAttr = geometry.getIndex ? geometry.getIndex() : geometry.index;
      const idxLen = polyData.indices.length;
      if (idxAttr && idxAttr.array && idxAttr.array.length >= idxLen) {
        idxAttr.array.set(polyData.indices);
        idxAttr.needsUpdate = true;
      } else {
        const idxArray = (polyData.indices instanceof Uint32Array || polyData.indices instanceof Uint16Array)
          ? polyData.indices
          : new Uint32Array(polyData.indices);
        idxAttr = new THREE_OBJ.BufferAttribute(idxArray, 1);
        if (idxAttr.setUsage && THREE_OBJ.DynamicDrawUsage) idxAttr.setUsage(THREE_OBJ.DynamicDrawUsage);
        if (typeof geometry.setIndex === 'function') {
          geometry.setIndex(idxAttr);
        } else {
          geometry.index = idxAttr;
        }
      }
      if (typeof geometry.setDrawRange === 'function') {
        geometry.setDrawRange(0, idxLen);
      }
    } else {
      if (typeof geometry.setDrawRange === 'function') {
        geometry.setDrawRange(0, polyData.vertexCount || 0);
      }
    }

    return geometry;
  }

  return {
    EPSILON,
    HYPERCUBE_VERTICES_4D,
    HYPERCUBE_CELLS,
    getComp,
    dot4,
    normalize4,
    projectTo3D,
    rotate4D,
    buildHyperplaneBasis4D,
    sliceRotatedHypercube,
    sliceHypercube,
    slicePolycube,
    slicePolycubeMerged,
    parseColorRGB,
    classifyPolyhedron,
    sliceVoxelRegion,
    createThreeGeometry,
    updateDynamicBufferGeometry
  };
});
