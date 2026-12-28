import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Tailored luxury streetwear 3D geometry builder (Three.js r150+).
 *
 * Key architecture principles:
 *  - Clean, proportional architectural fashion-mannequin base (zero uncanny faces or bloating)
 *  - Intentional gravity-driven fabric drape folds, blouson overhangs, knee creases & ankle stacking
 *    (strictly smooth low-frequency analytical folds — zero random vertex noise)
 *  - Baked per-vertex Ambient Occlusion (color attribute) for crisp, zero-cost mobile crevice depth
 *  - Batched double-needle coverstitch / topstitch geometry via mergeGeometries (1 draw call/garment)
 *  - Mathematically synchronized +0.003 m curved conformal embroidery patches (zero clipping)
 */

// ================= MATHEMATICAL SURFACE & DRAPE HELPERS =================

export function sampleSuperellipse(theta, rx, rz, p = 2.6) {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const exp = 2.0 / p;
  const x = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp) * rx;
  const z = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp) * rz;

  const nx = (Math.sign(cosT) * Math.pow(Math.abs(cosT), 2.0 - exp)) / Math.max(rx, 1e-4);
  const nz = (Math.sign(sinT) * Math.pow(Math.abs(sinT), 2.0 - exp)) / Math.max(rz, 1e-4);
  const len = Math.hypot(nx, nz) || 1;
  return { x, z, nx: nx / len, nz: nz / len };
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function bell(x, center, width) {
  const d = (x - center) / Math.max(1e-5, width);
  return Math.exp(-d * d);
}

/**
 * Normalizes a BufferGeometry to non-indexed (position, normal, uv) so mergeGeometries
 * batches all tonal stitching / hardware details into a single mobile-friendly draw call.
 */
function normalizeForMerge(geo) {
  if (!geo) return null;
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep consistent attribute set (position, normal, uv) for safe merging
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function mergeBatch(geometries) {
  const valid = geometries.map(normalizeForMerge).filter(Boolean);
  if (!valid.length) return null;
  const merged = mergeGeometries(valid, false);
  valid.forEach((g) => g.dispose());
  return merged;
}

/**
 * Builds a subtle, low-poly raised stitch seam / coverstitch piping along a 3D path.
 * Uses 5 radial sides so dozens of stitch paths merge into <1,200 triangles total.
 */
function buildStitchPipe(points, radius = 0.0010, tubularSegments = 18, closed = false) {
  if (!points || points.length < 2) return null;
  const curve = new THREE.CatmullRomCurve3(points, closed);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, 5, closed);
}

/**
 * Samples an exact surface-flush cross-section ring on a spline tube at parameter t.
 * Used for drop-shoulder armhole coverstitch seams and cuff topstitching with 0 mm floating gap.
 */
function sampleTubeRingPoints(points, radius, t, squashZ = 0.94, steps = 20) {
  const curve = new THREE.CatmullRomCurve3(points);
  const p = curve.getPointAt(t);
  const tangent = curve.getTangentAt(t).normalize();
  const worldZ = new THREE.Vector3(0, 0, 1);
  const side = new THREE.Vector3().crossVectors(worldZ, tangent);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  else side.normalize();
  const forward = new THREE.Vector3().crossVectors(tangent, side).normalize();

  const out = [];
  for (let k = 0; k < steps; k += 1) {
    const ang = (k / steps) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    out.push(
      new THREE.Vector3(
        p.x + side.x * ca * radius + forward.x * sa * radius * squashZ,
        p.y + side.y * ca * radius + forward.y * sa * radius * squashZ,
        p.z + side.z * ca * radius + forward.z * sa * radius * squashZ,
      ),
    );
  }
  return out;
}

/**
 * Clean superellipse loft builder with optional analytical fabric drape deformation
 * and baked per-vertex Ambient Occlusion (color attribute).
 */
export function buildSmoothLoft(rings, radialSegments = 56, options = {}) {
  const {
    capTop = false,
    capBottom = false,
    uvScaleX = 2.0,
    uvScaleY = 2.0,
    vertexDeform = null,
  } = options;

  const numRings = rings.length;
  const cols = radialSegments + 1;
  const positions = [];
  const uvs = [];
  const uvs1 = [];
  const colors = [];
  const indices = [];

  // Arc-length parameterization along rings prevents UV stretching across tight collar/shoulder curves
  const ringArcLengths = [0];
  for (let i = 1; i < numRings; i += 1) {
    const prev = rings[i - 1];
    const curr = rings[i];
    const dy = (curr.y || 0) - (prev.y || 0);
    const drx = (curr.rx || 0) - (prev.rx || 0);
    const drz = (curr.rz || 0) - (prev.rz || 0);
    const segLen = Math.hypot(dy, (drx + drz) * 0.5);
    ringArcLengths.push(ringArcLengths[i - 1] + Math.max(1e-4, segLen));
  }
  const totalArcLen = Math.max(1e-4, ringArcLengths[numRings - 1]);

  for (let i = 0; i < numRings; i += 1) {
    const r = rings[i];
    const v = ringArcLengths[i] / totalArcLen;
    const cx = r.cx || 0;
    const cz = r.cz || 0;
    const p = r.p || 2.0;
    const tiltY = r.tiltY || 0;
    const baseAo = r.ao ?? 1.0;

    for (let j = 0; j <= radialSegments; j += 1) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const pt = sampleSuperellipse(theta, r.rx, r.rz, p);
      const sinT = Math.sin(theta);

      let x = cx + pt.x;
      let z = cz + pt.z;
      let y = r.y + tiltY * sinT;
      let ao = baseAo;

      if (vertexDeform) {
        const def = vertexDeform(x, y, z, theta, u, v, pt.nx, pt.nz);
        if (def) {
          if (def.dr) {
            x += pt.nx * def.dr;
            z += pt.nz * def.dr;
          }
          if (def.dy) y += def.dy;
          if (def.ao !== undefined) ao *= def.ao;
        }
      }

      const c = clamp01(ao);
      positions.push(x, y, z);
      uvs.push(u * uvScaleX, v * uvScaleY);
      uvs1.push(u, v);
      colors.push(c, c, c);
    }
  }

  for (let i = 0; i < numRings - 1; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  if (capBottom) {
    const r0 = rings[0];
    const centerIdx = positions.length / 3;
    const ao0 = clamp01((r0.ao ?? 1.0) * 0.82);
    positions.push(r0.cx || 0, r0.y, r0.cz || 0);
    uvs.push(0.5, 0);
    uvs1.push(0.5, 0);
    colors.push(ao0, ao0, ao0);
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(centerIdx, j + 1, j);
    }
  }

  if (capTop) {
    const rLast = rings[numRings - 1];
    const baseOffset = (numRings - 1) * cols;
    const centerIdx = positions.length / 3;
    const aoLast = clamp01(rLast.ao ?? 1.0);
    positions.push(rLast.cx || 0, rLast.y, rLast.cz || 0);
    uvs.push(0.5, 1);
    uvs1.push(0.5, 1);
    colors.push(aoLast, aoLast, aoLast);
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(centerIdx, baseOffset + j, baseOffset + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs1, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Clean tapered spline tube builder with optional analytical cloth creases
 * (elbow drape, cuff stacking, knee creases, ankle stacking) and baked vertex AO.
 */
export function buildCleanTube(points, radiusStops, options = {}) {
  const {
    lengthSegments = 28,
    radialSegments = 28,
    capStart = false,
    capEnd = false,
    squashZ = 1.0,
    uvScaleU = 1.0,
    uvScaleV = 2.2,
    vertexDeform = null,
  } = options;

  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(lengthSegments, false);
  const worldZ = new THREE.Vector3(0, 0, 1);

  const sampleRadius = (t) => {
    if (t <= radiusStops[0].t) return radiusStops[0].r;
    for (let i = 0; i < radiusStops.length - 1; i += 1) {
      const a = radiusStops[i];
      const b = radiusStops[i + 1];
      if (t >= a.t && t <= b.t) {
        const lt = (t - a.t) / Math.max(1e-5, b.t - a.t);
        const s = lt * lt * (3 - 2 * lt);
        return a.r + (b.r - a.r) * s;
      }
    }
    return radiusStops[radiusStops.length - 1].r;
  };

  const positions = [];
  const uvs = [];
  const uvs1 = [];
  const colors = [];
  const indices = [];
  const cols = radialSegments + 1;

  for (let i = 0; i <= lengthSegments; i += 1) {
    const t = i / lengthSegments;
    const p = curve.getPointAt(t);
    const tangent = frames.tangents[i].clone().normalize();
    const side = new THREE.Vector3().crossVectors(worldZ, tangent);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    else side.normalize();
    const forward = new THREE.Vector3().crossVectors(tangent, side).normalize();

    const baseR = sampleRadius(t);
    for (let j = 0; j <= radialSegments; j += 1) {
      const u = j / radialSegments;
      const ang = u * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      let r = baseR;
      let ao = 1.0;
      let shiftZ = 0;
      let shiftX = 0;

      if (vertexDeform) {
        const def = vertexDeform(t, ang, p, ca, sa, baseR);
        if (def) {
          if (def.dr) r += def.dr;
          if (def.ao !== undefined) ao *= def.ao;
          if (def.dz) shiftZ += def.dz;
          if (def.dx) shiftX += def.dx;
        }
      }

      const vx = p.x + side.x * ca * r + forward.x * sa * r * squashZ + shiftX;
      const vy = p.y + side.y * ca * r + forward.y * sa * r * squashZ;
      const vz = p.z + side.z * ca * r + forward.z * sa * r * squashZ + shiftZ;

      const c = clamp01(ao);
      positions.push(vx, vy, vz);
      uvs.push(u * uvScaleU, t * uvScaleV);
      uvs1.push(u, 1.0 - t);
      colors.push(c, c, c);
    }
  }

  for (let i = 0; i < lengthSegments; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  if (capStart) {
    const p0 = curve.getPointAt(0);
    const cIdx = positions.length / 3;
    positions.push(p0.x, p0.y, p0.z);
    uvs.push(0.5, 0);
    uvs1.push(0.5, 1);
    colors.push(0.92, 0.92, 0.92);
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(cIdx, j + 1, j);
    }
  }

  if (capEnd) {
    const pEnd = curve.getPointAt(1);
    const base = lengthSegments * cols;
    const cIdx = positions.length / 3;
    positions.push(pEnd.x, pEnd.y, pEnd.z);
    uvs.push(0.5, 1);
    uvs1.push(0.5, 0);
    colors.push(0.85, 0.85, 0.85);
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(cIdx, base + j, base + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs1, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ================= 1. FEATURELESS SMOOTH EGG HEAD & NECK =================

export function buildFeaturelessHeadGroup(mannequinMat) {
  const group = new THREE.Group();

  const headPts = [];
  const steps = 32;
  const rx = 0.073;
  const ry = 0.108;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const phi = -Math.PI / 2 + t * Math.PI;
    const eggFactor = 0.87 + 0.15 * Math.sin(t * Math.PI * 0.85 + 0.25);
    const r = Math.max(0.0005, Math.cos(phi) * rx * eggFactor);
    const y = Math.sin(phi) * ry;
    headPts.push(new THREE.Vector2(r, y));
  }
  const headGeo = new THREE.LatheGeometry(headPts, 48);
  headGeo.scale(1.0, 1.0, 1.15);
  const headMesh = new THREE.Mesh(headGeo, mannequinMat);
  headMesh.position.set(0, 1.644, 0.005);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  group.add(headMesh);

  const neckRings = [
    { y: 1.330, rx: 0.155, rz: 0.088, cz: -0.004, p: 2.3 },
    { y: 1.400, rx: 0.132, rz: 0.078, cz: -0.005, p: 2.1 },
    { y: 1.448, rx: 0.072, rz: 0.062, cz: -0.007, p: 2.0 },
    { y: 1.482, rx: 0.053, rz: 0.054, cz: -0.005, p: 2.0 },
    { y: 1.535, rx: 0.050, rz: 0.052, cz: -0.001, p: 2.0 },
    { y: 1.576, rx: 0.051, rz: 0.052, cz: 0.002, p: 2.0 },
  ];
  const neckMesh = new THREE.Mesh(
    buildSmoothLoft(neckRings, 36, { capTop: true, capBottom: true }),
    mannequinMat,
  );
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  group.add(neckMesh);

  return group;
}

// ================= 2. OUTWARD-ANGLED ARMS & PROPORTIONAL HANDS =================

export function buildStylizedArmGroup(sideSign, mannequinMat) {
  const s = sideSign;
  const group = new THREE.Group();

  const armPts = [
    new THREE.Vector3(s * 0.172, 1.384, -0.005),
    new THREE.Vector3(s * 0.228, 1.315, -0.006),
    new THREE.Vector3(s * 0.278, 1.140, -0.006),
    new THREE.Vector3(s * 0.304, 0.990, 0.008),
    new THREE.Vector3(s * 0.320, 0.878, 0.018),
  ];
  const armRadii = [
    { t: 0.0, r: 0.043 },
    { t: 0.20, r: 0.045 },
    { t: 0.50, r: 0.037 },
    { t: 0.78, r: 0.033 },
    { t: 1.0, r: 0.026 },
  ];
  const armMesh = new THREE.Mesh(
    buildCleanTube(armPts, armRadii, {
      lengthSegments: 22,
      radialSegments: 22,
      capStart: true,
      capEnd: true,
      squashZ: 0.94,
    }),
    mannequinMat,
  );
  armMesh.castShadow = true;
  armMesh.receiveShadow = true;
  group.add(armMesh);

  const handGroup = new THREE.Group();
  handGroup.position.set(s * 0.320, 0.878, 0.018);
  handGroup.rotation.z = -s * 0.07;
  handGroup.rotation.x = 0.05;

  const handRings = [
    { y: 0.006, rx: 0.024, rz: 0.026, cz: 0.0, p: 2.0 },
    { y: -0.018, rx: 0.024, rz: 0.038, cz: 0.004, p: 2.2 },
    { y: -0.052, rx: 0.023, rz: 0.044, cz: 0.005, p: 2.3 },
    { y: -0.090, rx: 0.021, rz: 0.042, cz: 0.003, p: 2.3 },
    { y: -0.134, rx: 0.017, rz: 0.036, cz: -0.001, p: 2.2 },
    { y: -0.162, rx: 0.014, rz: 0.027, cz: -0.003, p: 2.1 },
    { y: -0.176, rx: 0.010, rz: 0.017, cz: -0.004, p: 2.0 },
  ];
  const palmMesh = new THREE.Mesh(
    buildSmoothLoft(handRings, 24, { capTop: true, capBottom: true }),
    mannequinMat,
  );
  palmMesh.castShadow = true;
  palmMesh.receiveShadow = true;
  handGroup.add(palmMesh);

  const thumbPts = [
    new THREE.Vector3(-s * 0.006, -0.024, 0.028),
    new THREE.Vector3(-s * 0.016, -0.062, 0.048),
    new THREE.Vector3(-s * 0.022, -0.094, 0.052),
  ];
  const thumbMesh = new THREE.Mesh(
    buildCleanTube(
      thumbPts,
      [
        { t: 0.0, r: 0.0125 },
        { t: 0.65, r: 0.0105 },
        { t: 1.0, r: 0.008 },
      ],
      { lengthSegments: 8, radialSegments: 14, capStart: true, capEnd: true },
    ),
    mannequinMat,
  );
  thumbMesh.castShadow = true;
  handGroup.add(thumbMesh);

  group.add(handGroup);
  return group;
}

// ================= 3. TAILORED STREETWEAR PANTS (WAISTBAND, POCKETS, FLY, KNEE/ANKLE CREASES) =================

/**
 * Helper: builds a conformed curved patch pocket (used for structured streetwear back patch pockets).
 */
function buildBackTrouserPocketGeometry(sideSign) {
  const s = sideSign;
  const cols = 12;
  const rows = 10;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  // Sits cleanly across back seat/upper thigh (y = 0.695..0.838) so lower pocket & stitch peek naturally below hem!
  const legSquashZ = 0.94;

  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows; // 0 = bottom of pocket, 1 = top hem welt
    const y = 0.695 + v * 0.140;
    const legCenterX = s * (0.0915 - v * 0.0040);
    const legR = 0.0875 + v * 0.0032;
    const halfArc = 0.56 + v * 0.05; // slightly wider toward top opening
    const bottomEdge = smoothstep(0.0, 0.12, v);
    const topHemLip = bell(v, 0.94, 0.09) * 0.0022;

    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols;
      const sideBevel = Math.sin(u * Math.PI);
      // Back of leg is ang = -PI/2 (z negative)
      const ang = -Math.PI / 2 + (u - 0.5) * 2 * halfArc * s;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      const baseR = legR + 0.0014;
      // 4.6 mm crisp tailored pocket body + raised top hem welt
      const relief =
        (0.0046 * Math.pow(sideBevel, 0.35) * bottomEdge + topHemLip) *
        (1.0 - 0.18 * smoothstep(0.95, 1.0, v));
      const rx = baseR + relief;
      const rz = (baseR + relief) * legSquashZ;

      const x = legCenterX + ca * rx;
      const z = -0.001 + sa * rz;

      // Subtle AO along sewn bottom/side perimeter & right under top welt
      const edgeAo = 0.84 + 0.16 * (Math.pow(sideBevel, 0.4) * bottomEdge);
      const ao = clamp01(edgeAo - bell(v, 0.85, 0.06) * 0.06);

      positions.push(x, y, z);
      uvs.push(u, v);
      colors.push(ao, ao, ao);
    }
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = r * (cols + 1) + c;
      const b = (r + 1) * (cols + 1) + c;
      const d = (r + 1) * (cols + 1) + (c + 1);
      const e = r * (cols + 1) + (c + 1);
      // Outward facing -Z winding (flip depending on s)
      if (s > 0) {
        indices.push(a, b, e);
        indices.push(b, d, e);
      } else {
        indices.push(a, e, b);
        indices.push(b, e, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: builds angled front slant pocket welt + dark recessed hand-entry shadow lip.
 */
function buildFrontSlashPocketDetails(sideSign, pantsMat, innerDarkMat) {
  const s = sideSign;
  const grp = new THREE.Group();

  // Slanted welt running along upper front hip (y = 0.810..0.995)
  const weltPts = [
    new THREE.Vector3(s * 0.120, 0.995, 0.078),
    new THREE.Vector3(s * 0.146, 0.908, 0.064),
    new THREE.Vector3(s * 0.165, 0.818, 0.036),
  ];
  const weltMesh = new THREE.Mesh(
    buildCleanTube(
      weltPts,
      [
        { t: 0.0, r: 0.0046 },
        { t: 0.5, r: 0.0052 },
        { t: 1.0, r: 0.0042 },
      ],
      { lengthSegments: 10, radialSegments: 10, capStart: true, capEnd: true },
    ),
    pantsMat,
  );
  weltMesh.castShadow = true;
  weltMesh.receiveShadow = true;
  grp.add(weltMesh);

  // Subtle dark recessed pocket slit right behind welt edge
  const slitPts = [
    new THREE.Vector3(s * 0.116, 0.992, 0.077),
    new THREE.Vector3(s * 0.142, 0.906, 0.063),
    new THREE.Vector3(s * 0.161, 0.816, 0.035),
  ];
  const slitMesh = new THREE.Mesh(
    buildCleanTube(
      slitPts,
      [
        { t: 0.0, r: 0.0028 },
        { t: 1.0, r: 0.0024 },
      ],
      { lengthSegments: 8, radialSegments: 6 },
    ),
    innerDarkMat,
  );
  grp.add(slitMesh);

  return { group: grp, weltPts };
}

/**
 * Premium tailored relaxed-fit woven twill streetwear pants:
 *  - Structured waistband + matte waist button + 5 belt loops
 *  - Front fly placket + curved J-stitch
 *  - Front slant pockets + structured back patch pockets (peeking cleanly below mid-hip hem)
 *  - Double-needle outseam, inseam, back yoke & hem topstitching (batched into 1 draw call!)
 *  - Natural knee articulation / back-of-knee creases + ankle break / sneaker stacking
 *  - Genuine 4.5 mm folded cuff hem thickness
 */
export function buildStraightTrousersGroup(pantsMat, pantsStitchMat, innerDarkMat, metalMat) {
  const group = new THREE.Group();
  const stitchBatch = [];

  // 1. Hip / Seat Pelvis Block (smoothly tucked inside garment hem, zero horizontal ledge)
  const pelvisRings = [
    { y: 0.835, rx: 0.164, rz: 0.096, cz: -0.002, p: 2.4, ao: 0.86 },
    { y: 0.905, rx: 0.168, rz: 0.100, cz: -0.002, p: 2.4, ao: 0.93 },
    { y: 0.975, rx: 0.164, rz: 0.098, cz: -0.001, p: 2.4, ao: 0.96 },
    { y: 1.018, rx: 0.159, rz: 0.095, cz: 0.0, p: 2.35, ao: 0.84 }, // Waistband seam AO
  ];
  const pelvisMesh = new THREE.Mesh(
    buildSmoothLoft(pelvisRings, 44, { capTop: true, capBottom: true }),
    pantsMat,
  );
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  group.add(pelvisMesh);

  // 2. Structured Tailored Waistband (4.4 cm tall with slight lip overhang + topstitch)
  const wbRings = [
    { y: 1.016, rx: 0.163, rz: 0.098, cz: 0.0, p: 2.35, ao: 0.86 },
    { y: 1.024, rx: 0.164, rz: 0.099, cz: 0.0, p: 2.35, ao: 0.98 },
    { y: 1.055, rx: 0.163, rz: 0.098, cz: 0.0, p: 2.35, ao: 1.0 },
    { y: 1.062, rx: 0.158, rz: 0.094, cz: 0.0, p: 2.35, ao: 0.90 },
  ];
  const waistbandMesh = new THREE.Mesh(
    buildSmoothLoft(wbRings, 44, { capTop: true, capBottom: false }),
    pantsMat,
  );
  waistbandMesh.castShadow = true;
  waistbandMesh.receiveShadow = true;
  group.add(waistbandMesh);

  // Waistband button + 5 sculpted belt loops (batched)
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 16), metalMat);
  button.rotation.x = Math.PI / 2;
  button.position.set(0.0, 1.039, 0.099);
  group.add(button);

  const beltLoopAngles = [Math.PI * 0.34, Math.PI * 0.66, Math.PI * 1.15, Math.PI * 1.5, Math.PI * 1.85];
  const beltLoops = [];
  for (const ang of beltLoopAngles) {
    const pt = sampleSuperellipse(ang, 0.164, 0.099, 2.35);
    const loopPts = [
      new THREE.Vector3(pt.x + pt.nx * 0.001, 1.014, pt.z + pt.nz * 0.001),
      new THREE.Vector3(pt.x + pt.nx * 0.0055, 1.038, pt.z + pt.nz * 0.0055),
      new THREE.Vector3(pt.x + pt.nx * 0.001, 1.061, pt.z + pt.nz * 0.001),
    ];
    beltLoops.push(buildStitchPipe(loopPts, 0.0045, 8, false));
  }
  const mergedLoops = mergeBatch(beltLoops);
  if (mergedLoops) {
    const cCount = mergedLoops.attributes.position.count;
    mergedLoops.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(cCount * 3).fill(0.95), 3));
    const loopsMesh = new THREE.Mesh(mergedLoops, pantsMat);
    loopsMesh.castShadow = true;
    group.add(loopsMesh);
  }

  // 3. Raised Front Fly Placket + Curved J-Stitch
  const flyPts = [
    new THREE.Vector3(0.003, 1.015, 0.097),
    new THREE.Vector3(0.003, 0.935, 0.100),
    new THREE.Vector3(0.002, 0.865, 0.097),
  ];
  const flyPlacket = new THREE.Mesh(
    buildCleanTube(
      flyPts,
      [
        { t: 0.0, r: 0.0055 },
        { t: 0.8, r: 0.0052 },
        { t: 1.0, r: 0.0035 },
      ],
      { lengthSegments: 10, radialSegments: 8, capStart: true, capEnd: true, squashZ: 0.5 },
    ),
    pantsMat,
  );
  group.add(flyPlacket);

  // J-stitch curve along front fly
  stitchBatch.push(
    buildStitchPipe(
      [
        new THREE.Vector3(0.022, 1.015, 0.097),
        new THREE.Vector3(0.022, 0.915, 0.100),
        new THREE.Vector3(0.017, 0.876, 0.098),
        new THREE.Vector3(0.002, 0.864, 0.097),
      ],
      0.0013,
      14,
    ),
  );

  // Waistband perimeter stitch
  const wbStitchPts = [];
  for (let i = 0; i < 32; i += 1) {
    const theta = (i / 32) * Math.PI * 2;
    const pt = sampleSuperellipse(theta, 0.1645, 0.0995, 2.35);
    wbStitchPts.push(new THREE.Vector3(pt.x, 1.021, pt.z));
  }
  stitchBatch.push(buildStitchPipe(wbStitchPts, 0.0012, 32, true));

  // Front slant pockets (left & right)
  for (const s of [-1, 1]) {
    const { group: pGrp, weltPts } = buildFrontSlashPocketDetails(s, pantsMat, innerDarkMat);
    group.add(pGrp);
    // Offset stitch cleanly along pocket welt
    const weltStitch = weltPts.map(
      (v) => new THREE.Vector3(v.x + s * 0.003, v.y, v.z + 0.0025),
    );
    stitchBatch.push(buildStitchPipe(weltStitch, 0.0012, 10));
  }

  // 4. Straight-Relaxed Trouser Legs with Natural Knee Creases, Ankle Stacking & Folded Hem Thickness
  for (const s of [-1, 1]) {
    const legPts = [
      new THREE.Vector3(s * 0.086, 0.910, -0.002),
      new THREE.Vector3(s * 0.092, 0.690, 0.001),
      new THREE.Vector3(s * 0.096, 0.495, 0.006), // Knee zone (subtle forward drape)
      new THREE.Vector3(s * 0.101, 0.275, 0.003), // Mid-calf
      new THREE.Vector3(s * 0.104, 0.074, 0.006), // Ankle break resting gently over sneaker
    ];
    const legRadii = [
      { t: 0.0, r: 0.092 },
      { t: 0.28, r: 0.087 },
      { t: 0.50, r: 0.083 },
      { t: 0.78, r: 0.079 },
      { t: 0.93, r: 0.080 }, // Subtle relaxed hem fullness over shoe
      { t: 1.0, r: 0.076 },
    ];

    const legGeo = buildCleanTube(legPts, legRadii, {
      lengthSegments: 42,
      radialSegments: 32,
      capStart: true,
      capEnd: false,
      squashZ: 0.94,
      uvScaleU: 1.2,
      uvScaleV: 3.4,
      vertexDeform: (t, ang, _p, ca, sa) => {
        let dr = 0;
        let dz = 0;
        let ao = 1.0;

        // Subtle shadow darkening at upper thigh under hoodie/tee hem overhang
        const upperShade = 1.0 - smoothstep(0.18, 0.0, t) * 0.18;
        ao *= upperShade;

        // Subtle inner-thigh / between-legs contact ambient occlusion
        const innerFace = clamp01(-s * ca);
        ao *= 1.0 - innerFace * 0.12;

        // --- NATURAL KNEE CREASES (t ~ 0.43..0.58, y ~ 0.43..0.56) ---
        const kneeBand = bell(t, 0.50, 0.072);
        // Back of knee (sa < 0): 2 realistic gently angled compression creases
        const backMask = smoothstep(-0.08, -0.78, sa);
        const backCrease =
          Math.sin((t - 0.50) * Math.PI * 2 * 11.5 + s * ca * 1.45) * 0.0034 * kneeBand * backMask;
        // Front of knee (sa > 0): soft anatomical patella volume + subtle diagonal break
        const frontMask = smoothstep(0.08, 0.78, sa);
        const frontBreak =
          (bell(t, 0.485 + s * ca * 0.008, 0.032) * 0.0024 -
            bell(t, 0.545 - s * ca * 0.006, 0.025) * 0.0018) *
          frontMask;

        dr += backCrease + frontBreak;
        if (backCrease < 0) ao *= 1.0 + backCrease * 20.0; // soft subtle crease valley AO
        if (frontBreak < 0) ao *= 1.0 + frontBreak * 14.0;

        // --- NATURAL ANKLE STACKING / SNEAKER BREAK (t ~ 0.79..0.98, y ~ 0.09..0.24) ---
        const ankleBand = bell(t, 0.90, 0.070);
        // Organic asymmetric diagonal stacking folds where twill rests over low-top sneaker
        const stackWave =
          Math.sin((t - 0.90) * Math.PI * 2 * 12.5 + s * ca * 1.65 + sa * 0.95) *
          0.0034 *
          ankleBand;
        const frontSneakerBreak = bell(t, 0.925, 0.042) * 0.0030 * frontMask;
        dr += stackWave + frontSneakerBreak;
        dz += bell(t, 0.93, 0.05) * 0.0024;
        if (stackWave < 0) ao *= 1.0 + stackWave * 20.0;

        // Subtle crisp center front tailored trouser drape crease
        const frontPress = Math.pow(Math.max(0, sa), 10) * 0.0014 * (1.0 - ankleBand * 0.7);
        dr += frontPress;

        // Subtle outseam depression line down the outer leg
        const outseamMask = Math.pow(Math.max(0, s * ca), 14);
        dr -= outseamMask * 0.0010;
        ao *= 1.0 - outseamMask * 0.08;

        return { dr, dz, ao: Math.max(0.72, Math.min(1.02, ao)) };
      },
    });

    const legMesh = new THREE.Mesh(legGeo, pantsMat);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    group.add(legMesh);

    // 5. Folded Heavyweight Trouser Hem Band (Genuine ~4.5 mm fabric wall thickness!)
    const hemCx = s * 0.104;
    const hemCz = 0.008;
    const hemRings = [
      { y: 0.098, rx: 0.0785, rz: 0.0740, cx: hemCx, cz: hemCz, p: 2.05, ao: 0.86 }, // Top hem stitch crease
      { y: 0.094, rx: 0.0792, rz: 0.0748, cx: hemCx, cz: hemCz, p: 2.05, ao: 0.98 },
      { y: 0.074, rx: 0.0782, rz: 0.0738, cx: hemCx, cz: hemCz, p: 2.05, ao: 0.95 },
      { y: 0.071, rx: 0.0755, rz: 0.0712, cx: hemCx, cz: hemCz, p: 2.05, ao: 0.78 }, // Rounded thick bottom edge
      { y: 0.075, rx: 0.0725, rz: 0.0685, cx: hemCx, cz: hemCz, p: 2.05, ao: 0.65 }, // Turned inner cuff return
    ];
    const hemTurnMesh = new THREE.Mesh(buildSmoothLoft(hemRings, 32), pantsMat);
    hemTurnMesh.castShadow = true;
    hemTurnMesh.receiveShadow = true;
    group.add(hemTurnMesh);

    // Dark hollow recessed cuff cap inside ankle opening
    const cuffCap = new THREE.Mesh(new THREE.CircleGeometry(0.072, 24), innerDarkMat);
    cuffCap.rotation.x = Math.PI / 2;
    cuffCap.position.set(hemCx, 0.078, hemCz);
    group.add(cuffCap);

    // Horizontal hem topstitch ring (y = 0.097)
    const hemStitchPts = [];
    for (let k = 0; k < 24; k += 1) {
      const th = (k / 24) * Math.PI * 2;
      const pt = sampleSuperellipse(th, 0.0794, 0.0750, 2.05);
      hemStitchPts.push(new THREE.Vector3(hemCx + pt.x, 0.097, hemCz + pt.z));
    }
    stitchBatch.push(buildStitchPipe(hemStitchPts, 0.00095, 24, true));

    // Double-needle vertical outseam stitching down outer side of trouser leg (twin fine rows!)
    for (const zOff of [-0.0028, 0.0028]) {
      const outseamPts = [
        new THREE.Vector3(s * 0.168, 0.950, zOff),
        new THREE.Vector3(s * 0.178, 0.760, zOff),
        new THREE.Vector3(s * 0.1795, 0.500, 0.005 + zOff),
        new THREE.Vector3(s * 0.1805, 0.270, 0.003 + zOff),
        new THREE.Vector3(s * 0.1825, 0.088, 0.007 + zOff),
      ];
      stitchBatch.push(buildStitchPipe(outseamPts, 0.0009, 22));
    }

    // 6. Structured Streetwear Back Patch Pocket (peeking cleanly below mid-hip hoodie/tee hem!)
    const backPocketGeo = buildBackTrouserPocketGeometry(s);
    const backPocketMesh = new THREE.Mesh(backPocketGeo, pantsMat);
    backPocketMesh.castShadow = true;
    backPocketMesh.receiveShadow = true;
    group.add(backPocketMesh);

    // Crisp fine perimeter topstitch hugged flush along tapered back patch pocket
    const bpPt = (uPos, yVal) => {
      const vNorm = (yVal - 0.695) / 0.14;
      const bpLegCx = s * (0.0915 - vNorm * 0.0040);
      const bpR = 0.0932 + vNorm * 0.0030;
      const bpRz = bpR * 0.94;
      const halfArc = 0.56 + vNorm * 0.05;
      const ang = -Math.PI / 2 + (uPos - 0.5) * 2 * halfArc * s;
      return new THREE.Vector3(
        bpLegCx + Math.cos(ang) * bpR,
        yVal,
        -0.001 + Math.sin(ang) * bpRz,
      );
    };
    stitchBatch.push(
      buildStitchPipe(
        [
          bpPt(0.05, 0.830),
          bpPt(0.05, 0.702),
          bpPt(0.50, 0.698),
          bpPt(0.95, 0.702),
          bpPt(0.95, 0.830),
        ],
        0.00095,
        18,
      ),
    );
    stitchBatch.push(
      buildStitchPipe([bpPt(0.04, 0.824), bpPt(0.50, 0.825), bpPt(0.96, 0.824)], 0.00095, 10),
    );
  }

  // Center-back seat rise seam stitch
  stitchBatch.push(
    buildStitchPipe(
      [
        new THREE.Vector3(0.0, 1.015, -0.097),
        new THREE.Vector3(0.0, 0.915, -0.101),
        new THREE.Vector3(0.0, 0.815, -0.095),
      ],
      0.0012,
      10,
    ),
  );

  // Merge ALL trouser stitches into 1 single draw call!
  const mergedTrouserStitches = mergeBatch(stitchBatch);
  if (mergedTrouserStitches) {
    const stitchMesh = new THREE.Mesh(mergedTrouserStitches, pantsStitchMat);
    group.add(stitchMesh);
  }

  return group;
}

// ================= 4. MINIMAL LOW-TOP STREETWEAR SNEAKERS =================

export function buildMinimalSneakerGroup(sideSign, upperMat, soleMat) {
  const s = sideSign;
  const shoe = new THREE.Group();
  shoe.position.set(s * 0.104, 0, 0.022);
  shoe.rotation.y = -s * 0.09;

  // Crisp flat low-top cupsole (y = 0.000 .. 0.028) with subtle midsole contour
  const soleRings = [
    { y: 0.000, rx: 0.045, rz: 0.118, cz: 0.012, p: 2.6, ao: 0.82 },
    { y: 0.005, rx: 0.047, rz: 0.122, cz: 0.012, p: 2.6, ao: 0.94 },
    { y: 0.022, rx: 0.047, rz: 0.121, cz: 0.012, p: 2.6, ao: 1.0 },
    { y: 0.028, rx: 0.045, rz: 0.118, cz: 0.012, p: 2.5, ao: 0.90 },
  ];
  const soleMesh = new THREE.Mesh(
    buildSmoothLoft(soleRings, 32, { capTop: true, capBottom: true }),
    soleMat,
  );
  soleMesh.castShadow = true;
  soleMesh.receiveShadow = true;
  shoe.add(soleMesh);

  // Sleek minimalist leather sneaker upper
  const upperRings = [
    { y: 0.026, rx: 0.044, rz: 0.114, cz: 0.011, p: 2.4, ao: 0.90 },
    { y: 0.044, rx: 0.043, rz: 0.104, cz: 0.006, p: 2.3, ao: 0.98 },
    { y: 0.060, rx: 0.041, rz: 0.076, cz: -0.012, p: 2.2, ao: 1.0 },
    { y: 0.078, rx: 0.039, rz: 0.054, cz: -0.022, p: 2.1, ao: 0.96 },
    { y: 0.096, rx: 0.038, rz: 0.045, cz: -0.024, p: 2.0, ao: 0.82 },
  ];
  const upperMesh = new THREE.Mesh(
    buildSmoothLoft(upperRings, 32, { capTop: true, capBottom: false }),
    upperMat,
  );
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  shoe.add(upperMesh);

  return shoe;
}

// Shared sleeve path generators so garment geometry AND conformal sleeve embroidery patches match 100%
function getTeeSleeveSpec(s) {
  return {
    points: [
      new THREE.Vector3(s * 0.120, 1.362, -0.005),
      new THREE.Vector3(s * 0.206, 1.332, -0.006),
      new THREE.Vector3(s * 0.244, 1.258, -0.005),
      new THREE.Vector3(s * 0.262, 1.168, -0.002),
      new THREE.Vector3(s * 0.270, 1.088, 0.002),
    ],
    radii: [
      { t: 0.0, r: 0.038 },
      { t: 0.24, r: 0.061 },
      { t: 0.48, r: 0.066 },
      { t: 0.78, r: 0.065 },
      { t: 1.0, r: 0.063 },
    ],
    squashZ: 0.94,
  };
}

function getHoodieSleeveSpec(s) {
  return {
    points: [
      new THREE.Vector3(s * 0.122, 1.364, -0.006),
      new THREE.Vector3(s * 0.214, 1.328, -0.006),
      new THREE.Vector3(s * 0.260, 1.232, -0.003),
      new THREE.Vector3(s * 0.282, 1.102, 0.006),
      new THREE.Vector3(s * 0.284, 0.972, 0.018),
      new THREE.Vector3(s * 0.276, 0.878, 0.024),
    ],
    radii: [
      { t: 0.0, r: 0.042 },
      { t: 0.20, r: 0.069 },
      { t: 0.36, r: 0.074 },
      { t: 0.58, r: 0.070 },
      { t: 0.84, r: 0.065 },
      { t: 0.94, r: 0.059 },
      { t: 1.0, r: 0.044 },
    ],
    squashZ: 0.95,
  };
}

/**
 * Asymmetric heavy-cotton buckling wave: broad cushioned outward ridges (+1)
 * paired with sharper tucked inward crease valleys (-1), avoiding corrugated sine-pipe artifacts.
 */
function clothFoldWave(phase) {
  const s = Math.sin(phase);
  return 1.0 - 2.0 * Math.pow(Math.abs(s), 0.62);
}

function interpolateTorsoRing(rings, yVal) {
  if (yVal <= rings[0].y) return rings[0];
  const last = rings[rings.length - 1];
  if (yVal >= last.y) return last;
  for (let i = 0; i < rings.length - 1; i += 1) {
    const a = rings[i];
    const b = rings[i + 1];
    if (yVal >= a.y && yVal <= b.y) {
      const t = (yVal - a.y) / Math.max(1e-5, b.y - a.y);
      const sm = t * t * (3 - 2 * t);
      return {
        rx: a.rx + (b.rx - a.rx) * sm,
        rz: a.rz + (b.rz - a.rz) * sm,
        cz: (a.cz || 0) + ((b.cz || 0) - (a.cz || 0)) * sm,
        p: (a.p || 2.65) + ((b.p || 2.65) - (a.p || 2.65)) * sm,
      };
    }
  }
  return last;
}

function sampleRadiusStops(radiusStops, t) {
  if (t <= radiusStops[0].t) return radiusStops[0].r;
  for (let i = 0; i < radiusStops.length - 1; i += 1) {
    const a = radiusStops[i];
    const b = radiusStops[i + 1];
    if (t >= a.t && t <= b.t) {
      const lt = (t - a.t) / Math.max(1e-5, b.t - a.t);
      const sm = lt * lt * (3 - 2 * lt);
      return a.r + (b.r - a.r) * sm;
    }
  }
  return radiusStops[radiusStops.length - 1].r;
}

/**
 * Sculpted Double-Lined Heavyweight Hood (matching floating studio hoodie references):
 *  - Thick double-layered 440 GSM fleece hood with softly crested rounded dome & deep pitch-black hollow cavity
 *  - Natural side-cheek & collarbone drape creases catching overhead softbox key light
 *  - Layered draped back-hood collar folds resting organically over the upper back shoulders
 *  - Rolled double-fleece front opening rim meeting in a crossed V-throat collar join
 */
function buildUprightSculptedHood(fabricMat, innerDarkMat) {
  const grp = new THREE.Group();
  const stitches = [];

  const segU = 56;
  const segV = 36;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const innerPos = [];
  const innerUvs = [];
  const innerColors = [];
  const innerIdx = [];

  const rimCurveLeft = [];
  const rimCurveRight = [];
  const spineStitchPts = [];

  const evalHoodPoint = (u, v, isInner = false) => {
    const phi = v * Math.PI * 0.5;
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    // Wide sculptural cowl face opening tapering gracefully into the upper hood arch
    const faceHalfGap =
      (0.35 + 0.42 * Math.sin(v * Math.PI * 0.95)) * Math.pow(Math.max(0, cosPhi), 0.54);
    const startAng = Math.PI * 0.5 - faceHalfGap;
    const endAng = -Math.PI * 1.5 + faceHalfGap;
    const ang = startAng + u * (endAng - startAng);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const backWeight = clamp01(-sinA);
    const sideWeight = Math.pow(Math.abs(cosA), 1.6);

    // Tall structured streetwear hood height with subtle classic crown crest
    const crownCrest = bell(u, 0.5, 0.30) * bell(v, 0.94, 0.14) * 0.010;
    const isFrontRim = Math.pow(Math.max(0, sinA), 1.5);
    const browDip = isFrontRim * bell(v, 0.84, 0.22) * -0.008;
    const backDrapeSag = isInner ? 0 : backWeight * bell(v, 0.14, 0.14) * -0.022;
    const yBase = 1.442 + 0.286 * Math.pow(sinPhi, 0.86) + crownCrest + browDip + backDrapeSag;

    // Cross-section radii: generous cushioned cheek volume + smooth shoulder collar base
    const domeRadiusCurve = Math.pow(Math.max(0.001, cosPhi), 0.70);
    const cheekFullness = 1.0 + bell(v, 0.36, 0.30) * 0.17;
    const collarFlare = smoothstep(0.24, 0.0, v) * (0.012 + (isInner ? 0 : backWeight * 0.014));
    let rx = 0.112 * domeRadiusCurve * cheekFullness + collarFlare;
    let rz = 0.124 * domeRadiusCurve * cheekFullness + collarFlare * 0.90;

    let ao = 0.86 + 0.14 * sinPhi;

    if (!isInner) {
      // Smooth outward-only layered back-hood cowl drape folds (guaranteed outside inner shell!)
      const crownDamp = smoothstep(0.92, 0.40, v);
      const backLowerCowl = backWeight * bell(v, 0.14, 0.095) * 0.026;
      const backMidCowl = backWeight * bell(v, 0.36, 0.105) * 0.017;
      const backCreaseValley = backWeight * bell(v, 0.25, 0.048) * 0.004;
      const sideDrape =
        (0.5 + 0.5 * clothFoldWave(v * Math.PI * 2.0 + cosA * 0.9)) *
        0.0075 *
        sideWeight *
        crownDamp;

      rx += sideDrape + backLowerCowl * 0.38;
      rz += sideDrape * 0.8 + backLowerCowl + backMidCowl + backCreaseValley;

      // Soft natural crease shading in fold valleys
      ao *= 1.0 - backWeight * bell(v, 0.25, 0.052) * 0.22;
      ao *= 1.0 - backWeight * bell(v, 0.47, 0.055) * 0.14;
      ao *= 1.0 - sideWeight * bell(v, 0.28, 0.08) * 0.10;
      ao *= 1.0 - smoothstep(0.16, 0.0, v) * 0.12;
    } else {
      // Strictly inset inner dark hood cavity by 18-24 mm so it NEVER pokes through outer white fleece!
      const insetScale = 0.78;
      rx = Math.max(0.003, rx * insetScale - 0.006);
      rz = Math.max(0.003, rz * insetScale - 0.008);
    }

    const cz = -0.014 - Math.sin(v * Math.PI) * 0.022 + sinPhi * 0.010;

    const x = cosA * rx;
    const z = cz + sinA * rz + (isInner ? 0.004 : 0);
    const y = isInner ? Math.max(1.448, yBase - 0.020 * sinPhi - 0.006) : yBase;

    return { x, y, z, ao: clamp01(ao) };
  };

  for (let j = 0; j <= segV; j += 1) {
    const v = j / segV;
    for (let i = 0; i <= segU; i += 1) {
      const u = i / segU;
      const pOut = evalHoodPoint(u, v, false);
      positions.push(pOut.x, pOut.y, pOut.z);
      uvs.push(u * 2.2, v * 1.6);
      colors.push(pOut.ao, pOut.ao, pOut.ao);

      const pIn = evalHoodPoint(u, v, true);
      innerPos.push(pIn.x, pIn.y, pIn.z);
      innerUvs.push(u, v);
      const inAo = 0.03 + (1 - Math.abs(u - 0.5) * 2) * 0.03;
      innerColors.push(inAo, inAo, inAo);
    }

    if (v <= 0.91) {
      const leftPt = evalHoodPoint(0.0, v, false);
      const rightPt = evalHoodPoint(1.0, v, false);
      rimCurveLeft.push(new THREE.Vector3(leftPt.x, leftPt.y, leftPt.z));
      rimCurveRight.push(new THREE.Vector3(rightPt.x, rightPt.y, rightPt.z));
    }

    const spinePt = evalHoodPoint(0.5, v, false);
    spineStitchPts.push(new THREE.Vector3(spinePt.x, spinePt.y, spinePt.z - 0.001));
  }

  const cols = segU + 1;
  for (let j = 0; j < segV; j += 1) {
    for (let i = 0; i < segU; i += 1) {
      const a = j * cols + i;
      const b = (j + 1) * cols + i;
      const c = (j + 1) * cols + (i + 1);
      const d = j * cols + (i + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
      innerIdx.push(a, b, d);
      innerIdx.push(b, c, d);
    }
  }

  const outerGeo = new THREE.BufferGeometry();
  outerGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  outerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const outerUvs1 = new Float32Array(uvs.length);
  for (let k = 0; k < uvs.length; k += 2) {
    outerUvs1[k] = clamp01(uvs[k] / 2.2);
    outerUvs1[k + 1] = clamp01(uvs[k + 1] / 1.8);
  }
  outerGeo.setAttribute('uv1', new THREE.Float32BufferAttribute(outerUvs1, 2));
  outerGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  outerGeo.setIndex(indices);
  outerGeo.computeVertexNormals();
  const outerMesh = new THREE.Mesh(outerGeo, fabricMat);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  grp.add(outerMesh);

  const innerGeo = new THREE.BufferGeometry();
  innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPos, 3));
  innerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(innerUvs, 2));
  innerGeo.setAttribute('color', new THREE.Float32BufferAttribute(innerColors, 3));
  innerGeo.setIndex(innerIdx);
  innerGeo.computeVertexNormals();
  const innerMesh = new THREE.Mesh(innerGeo, innerDarkMat);
  grp.add(innerMesh);

  // Compact pitch-black inner shadow core strictly contained inside the inner hood shell
  const darkCavityBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.068, 22, 16),
    innerDarkMat,
  );
  darkCavityBack.scale.set(0.95, 1.32, 0.82);
  darkCavityBack.position.set(0, 1.565, -0.020);
  grp.add(darkCavityBack);

  // Thick cushioned double-fleece front opening rim meeting smoothly in a crossed V-neckline
  const browMid = evalHoodPoint(0.0, 0.945, false);
  const fullRimPts = [
    new THREE.Vector3(-0.005, 1.434, 0.098),
    ...rimCurveLeft,
    new THREE.Vector3(0.0, browMid.y + 0.002, browMid.z + 0.005),
    ...rimCurveRight.reverse(),
    new THREE.Vector3(0.005, 1.434, 0.096),
  ];
  const rimMesh = new THREE.Mesh(
    buildCleanTube(
      fullRimPts,
      [
        { t: 0.0, r: 0.0100 },
        { t: 0.22, r: 0.0138 },
        { t: 0.50, r: 0.0145 },
        { t: 0.78, r: 0.0138 },
        { t: 1.0, r: 0.0100 },
      ],
      {
        lengthSegments: 52,
        radialSegments: 16,
        capStart: true,
        capEnd: true,
        vertexDeform: (_t, _ang, _p, _ca, sa) => ({
          ao: 0.84 + 0.16 * clamp01(sa * 0.5 + 0.5),
        }),
      },
    ),
    fabricMat,
  );
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  grp.add(rimMesh);

  // Flush throat & draped back-collar seam band matching torso neck tiltY (-0.013) with zero shoulder step
  const collarBaseRings = [
    { y: 1.432, rx: 0.128, rz: 0.104, cz: -0.012, p: 2.12, tiltY: -0.013, ao: 0.78 },
    { y: 1.448, rx: 0.124, rz: 0.108, cz: -0.014, p: 2.08, tiltY: -0.013, ao: 0.94 },
    { y: 1.464, rx: 0.116, rz: 0.104, cz: -0.015, p: 2.04, tiltY: -0.012, ao: 0.98 },
  ];
  const collarBaseMesh = new THREE.Mesh(
    buildSmoothLoft(collarBaseRings, 48, {
      vertexDeform: (_x, y, _z, theta) => {
        const backMask = Math.pow(clamp01(-Math.sin(theta)), 1.6);
        const backCowlLip = backMask * bell(y, 1.442, 0.018) * 0.018;
        const backSag = backMask * -0.022 * smoothstep(1.46, 1.432, y);
        return {
          dr: backCowlLip,
          dy: backSag,
          ao: 1.0 - backMask * smoothstep(1.442, 1.432, y) * 0.16,
        };
      },
    }),
    fabricMat,
  );
  collarBaseMesh.castShadow = true;
  collarBaseMesh.receiveShadow = true;
  grp.add(collarBaseMesh);

  stitches.push(buildStitchPipe(spineStitchPts, 0.0011, 22));

  return { group: grp, stitches };
}

// ================= 5. TAILORED BOXY OVERSIZED 280 GSM T-SHIRT =================

export const TEE_TORSO_SURFACE = { rx: 0.209, rz: 0.120, p: 2.72 };

const TEE_TORSO_RINGS = [
  { y: 0.792, rx: 0.208, rz: 0.120, cz: 0.0, p: 2.74, ao: 0.92 },
  { y: 0.860, rx: 0.207, rz: 0.119, cz: 0.0, p: 2.74, ao: 0.98 },
  { y: 0.960, rx: 0.207, rz: 0.119, cz: 0.0, p: 2.72, ao: 1.0 },
  { y: 1.100, rx: 0.209, rz: 0.120, cz: 0.0, p: 2.72, ao: 1.0 },
  { y: 1.260, rx: 0.213, rz: 0.121, cz: 0.0, p: 2.68, ao: 1.0 },
  { y: 1.345, rx: 0.212, rz: 0.118, cz: -0.001, p: 2.62, ao: 0.99 },
  { y: 1.390, rx: 0.196, rz: 0.110, cz: -0.003, p: 2.46, tiltY: -0.005, ao: 0.99 },
  { y: 1.420, rx: 0.160, rz: 0.094, cz: -0.004, p: 2.28, tiltY: -0.011, ao: 0.98 },
  { y: 1.442, rx: 0.118, rz: 0.080, cz: -0.005, p: 2.10, tiltY: -0.018, ao: 0.94 },
  { y: 1.454, rx: 0.086, rz: 0.072, cz: -0.006, p: 2.00, tiltY: -0.023, ao: 0.84 },
];

export function buildOversizedTeeGroup(
  fabricMat,
  ribMat,
  stitchMat,
  innerLinerMat,
  neckLabelMat = null,
) {
  const group = new THREE.Group();
  const stitchBatch = [];

  // Structured boxy 280 GSM tee torso with natural drop-shoulder drape & underarm tension creases
  const torsoMesh = new THREE.Mesh(
    buildSmoothLoft(TEE_TORSO_RINGS, 68, {
      uvScaleX: 2.4,
      uvScaleY: 2.4,
      vertexDeform: (_x, y, _z, theta) => {
        let dr = 0;
        let ao = 1.0;
        const sideMask = smoothstep(0.32, 0.92, Math.abs(Math.cos(theta)));
        const lowerBand = smoothstep(1.04, 0.79, y);
        const drape =
          (Math.sin(theta * 5.0 + 0.4) * 0.0038 +
            Math.cos(theta * 8.0 - 0.6) * 0.0019 +
            Math.sin(theta * 3.0 - 0.9) * 0.0020) *
          lowerBand *
          (0.22 + 0.78 * sideMask);
        const armpitBand = bell(y, 1.255, 0.072) * Math.pow(Math.abs(Math.cos(theta)), 2.8);
        const armpitCrease =
          Math.sin((y - 1.25) * 30.0 + Math.abs(Math.sin(theta)) * 2.4) * 0.0034 * armpitBand;
        dr += drape + armpitCrease;
        if (drape < 0) ao *= 1.0 + drape * 26.0;
        if (armpitCrease < 0) ao *= 1.0 + armpitCrease * 24.0;
        ao *= 1.0 - armpitBand * 0.16;
        return { dr, ao };
      },
    }),
    fabricMat,
  );
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // Turned 280 GSM hem closure + recessed hollow inner torso cavity (ghost-mannequin finish)
  const hemCap = new THREE.Mesh(
    buildSmoothLoft(
      [
        { y: 0.792, rx: 0.207, rz: 0.119, p: 2.75, ao: 0.80 },
        { y: 0.796, rx: 0.199, rz: 0.113, p: 2.70, ao: 0.68 },
        { y: 0.865, rx: 0.192, rz: 0.107, p: 2.65, ao: 0.42 },
      ],
      48,
      { capTop: true, capBottom: false },
    ),
    innerLinerMat,
  );
  group.add(hemCap);

  // Ghost-mannequin hollow neck interior bowl descending inside the crew collar
  const neckInterior = new THREE.Mesh(
    buildSmoothLoft(
      [
        { y: 1.335, rx: 0.112, rz: 0.068, cz: -0.004, p: 2.1, ao: 0.35 },
        { y: 1.398, rx: 0.088, rz: 0.064, cz: -0.005, p: 2.0, ao: 0.55 },
        { y: 1.442, rx: 0.070, rz: 0.060, cz: -0.006, p: 2.0, tiltY: -0.020, ao: 0.78 },
        { y: 1.458, rx: 0.066, rz: 0.058, cz: -0.006, p: 2.0, tiltY: -0.020, ao: 0.88 },
      ],
      40,
      { capTop: false, capBottom: true },
    ),
    innerLinerMat,
  );
  group.add(neckInterior);

  // Subtle woven MakeIt neck tag tucked inside back collar
  if (neckLabelMat) {
    const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.019), neckLabelMat);
    labelMesh.position.set(0, 1.428, -0.062);
    labelMesh.rotation.x = 0.08;
    group.add(labelMesh);
  }

  // Turned 280 GSM hem thickness lip (4.5 mm folded edge + twin-needle coverstitch)
  const hemTurn = new THREE.Mesh(
    buildSmoothLoft(
      [
        { y: 0.7905, rx: 0.207, rz: 0.119, p: 2.74, ao: 0.78 },
        { y: 0.7935, rx: 0.2095, rz: 0.121, p: 2.74, ao: 0.96 },
        { y: 0.798, rx: 0.2082, rz: 0.120, p: 2.74, ao: 0.92 },
      ],
      60,
      { uvScaleX: 2.4, uvScaleY: 0.15 },
    ),
    fabricMat,
  );
  hemTurn.castShadow = true;
  hemTurn.receiveShadow = true;
  group.add(hemTurn);

  const teeHemStitch = [];
  const teeHemStitchUpper = [];
  for (let i = 0; i < 40; i += 1) {
    const th = (i / 40) * Math.PI * 2;
    const pt = sampleSuperellipse(th, 0.208, 0.120, 2.75);
    teeHemStitch.push(new THREE.Vector3(pt.x, 0.812, pt.z));
    teeHemStitchUpper.push(new THREE.Vector3(pt.x, 0.8165, pt.z));
  }
  stitchBatch.push(buildStitchPipe(teeHemStitch, 0.00105, 40, true));
  stitchBatch.push(buildStitchPipe(teeHemStitchUpper, 0.00095, 40, true));

  // Thick 280 GSM 2x2 ribbed crew collar band (~6.5 mm rolled thickness)
  const collarRings = [
    { y: 1.440, rx: 0.0925, rz: 0.0775, cz: -0.006, p: 2.0, tiltY: -0.023, ao: 0.80 },
    { y: 1.462, rx: 0.0905, rz: 0.0762, cz: -0.006, p: 2.0, tiltY: -0.023, ao: 1.0 },
    { y: 1.4725, rx: 0.0745, rz: 0.0645, cz: -0.006, p: 2.0, tiltY: -0.021, ao: 0.96 },
    { y: 1.455, rx: 0.0655, rz: 0.0575, cz: -0.006, p: 2.0, tiltY: -0.019, ao: 0.70 },
  ];
  const collarMesh = new THREE.Mesh(buildSmoothLoft(collarRings, 48), ribMat);
  collarMesh.castShadow = true;
  collarMesh.receiveShadow = true;
  group.add(collarMesh);

  // Drop-shoulder boxy sleeves flowing smoothly from shoulder slope + armhole coverstitch
  for (const s of [-1, 1]) {
    const teeSleeveSpec = getTeeSleeveSpec(s);
    const sleevePts = teeSleeveSpec.points;
    const sleeveRadii = teeSleeveSpec.radii;
    const sleeveMesh = new THREE.Mesh(
      buildCleanTube(sleevePts, sleeveRadii, {
        lengthSegments: 28,
        radialSegments: 28,
        capStart: false,
        capEnd: false,
        squashZ: teeSleeveSpec.squashZ,
        vertexDeform: (t, _ang, _p, ca, sa) => {
          const inner = clamp01(-s * ca);
          const cuffShadow = smoothstep(0.92, 1.0, t) * 0.08;
          // Subtle natural heavyweight cotton drape along lower sleeve (leaves upper outer sleeve smooth for embroidery!)
          const lowerDrape =
            Math.sin((t - 0.72) * Math.PI * 2 * 5.0 + s * ca * 1.2) *
            0.0024 *
            bell(t, 0.80, 0.14) *
            (0.4 + 0.6 * Math.abs(sa));
          return {
            dr: lowerDrape,
            ao: 1.0 - inner * 0.15 - cuffShadow + (lowerDrape < 0 ? lowerDrape * 18.0 : 0),
          };
        },
      }),
      fabricMat,
    );
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    group.add(sleeveMesh);

    // Hollow sleeve inner liner (capped cleanly inside bicep so open tee sleeve looks solid from all angles)
    const innerSleeve = new THREE.Mesh(
      buildCleanTube(
        sleevePts.slice(2),
        [
          { t: 0.0, r: 0.055 },
          { t: 1.0, r: 0.054 },
        ],
        {
          lengthSegments: 10,
          radialSegments: 22,
          capStart: true,
          capEnd: false,
          squashZ: 0.94,
          vertexDeform: (t) => ({ ao: 0.38 + t * 0.40 }),
        },
      ),
      innerLinerMat,
    );
    group.add(innerSleeve);

    // Flush drop-shoulder coverstitch ring + turned sleeve cuff edge + coverstitch
    const teeSeamPts = sampleTubeRingPoints(sleevePts, 0.0628, 0.24, 0.94, 22);
    stitchBatch.push(buildStitchPipe(teeSeamPts, 0.0009, 22, true));

    const teeCuffEnd = sleevePts[sleevePts.length - 1];
    const teeCuffPrev = sleevePts[sleevePts.length - 2];
    const cuffTurnMesh = new THREE.Mesh(
      buildCleanTube(
        [
          teeCuffPrev.clone().lerp(teeCuffEnd, 0.88),
          teeCuffEnd,
          teeCuffEnd.clone().add(new THREE.Vector3(s * 0.0015, -0.003, 0)),
        ],
        [
          { t: 0.0, r: 0.0588 },
          { t: 0.5, r: 0.0602 },
          { t: 1.0, r: 0.0575 },
        ],
        {
          lengthSegments: 6,
          radialSegments: 24,
          squashZ: teeSleeveSpec.squashZ,
          uvScaleU: 1.0,
          uvScaleV: 0.2,
          vertexDeform: (t) => ({ ao: 0.86 + (1 - t) * 0.10 }),
        },
      ),
      fabricMat,
    );
    cuffTurnMesh.castShadow = true;
    cuffTurnMesh.receiveShadow = true;
    group.add(cuffTurnMesh);

    const sleeveHemRing = sampleTubeRingPoints(sleevePts, 0.0586, 0.93, teeSleeveSpec.squashZ, 20);
    stitchBatch.push(buildStitchPipe(sleeveHemRing, 0.00085, 20, true));
  }

  const mergedTeeStitches = mergeBatch(stitchBatch);
  if (mergedTeeStitches) {
    group.add(new THREE.Mesh(mergedTeeStitches, stitchMat));
  }

  return group;
}

// ================= 5B. MATCHDAY JACQUARD FOOTBALL JERSEY =================

/**
 * Dedicated 3D Matchday Football Jersey matching the 2D studio jersey packshots:
 *  - Identical TEE_TORSO_SURFACE coordinates so all 5 embroidery decals sit 100% flush
 *  - Sculpted V-neck athletic front collar with crisp double-stripe contrast rib trim
 *  - Drop-shoulder boxy jersey sleeves with matching double-stripe contrast sleeve cuffs
 *  - Subtle athletic side-panel coverstitch lines
 */
export function buildFootballJerseyGroup(
  jerseyFabricMat,
  jerseyTrimMat,
  stitchMat,
  innerLinerMat,
  neckLabelMat = null,
) {
  const group = new THREE.Group();
  const stitchBatch = [];

  // Structured boxy athletic jersey torso with clean V-neck dip at the front center (theta = PI/2)
  const torsoMesh = new THREE.Mesh(
    buildSmoothLoft(TEE_TORSO_RINGS, 68, {
      uvScaleX: 2.2,
      uvScaleY: 2.2,
      vertexDeform: (_x, y, _z, theta) => {
        let dr = 0;
        let dy = 0;
        let ao = 1.0;
        const sideMask = smoothstep(0.32, 0.92, Math.abs(Math.cos(theta)));
        const lowerBand = smoothstep(1.02, 0.80, y);
        const drape = Math.sin(theta * 5.0 + 0.3) * 0.0030 * lowerBand * (0.22 + 0.78 * sideMask);
        const armpit = bell(y, 1.255, 0.07) * Math.pow(Math.abs(Math.cos(theta)), 3.0);

        // Athletic V-neck scoop along front neckline (sin(theta) > 0.35 near top of torso)
        const frontArc = clamp01((Math.sin(theta) - 0.15) / 0.85);
        const vShape = Math.pow(frontArc, 1.65);
        const neckFactor = smoothstep(1.375, 1.454, y);
        dy -= vShape * neckFactor * 0.058;

        dr += drape;
        if (drape < 0) ao *= 1.0 + drape * 22.0;
        ao *= 1.0 - armpit * 0.14;
        return { dr, dy, ao };
      },
    }),
    jerseyFabricMat,
  );
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // Turned hem closure + recessed hollow inner torso cavity
  const hemCap = new THREE.Mesh(
    buildSmoothLoft(
      [
        { y: 0.792, rx: 0.207, rz: 0.119, p: 2.75, ao: 0.80 },
        { y: 0.796, rx: 0.199, rz: 0.113, p: 2.70, ao: 0.68 },
        { y: 0.865, rx: 0.192, rz: 0.107, p: 2.65, ao: 0.42 },
      ],
      48,
      { capTop: true, capBottom: false },
    ),
    innerLinerMat,
  );
  group.add(hemCap);

  // Ghost-mannequin hollow V-neck interior bowl descending cleanly inside the collar
  const neckInterior = new THREE.Mesh(
    buildSmoothLoft(
      [
        { y: 1.325, rx: 0.110, rz: 0.068, cz: -0.004, p: 2.1, ao: 0.34 },
        { y: 1.392, rx: 0.088, rz: 0.064, cz: -0.005, p: 2.0, ao: 0.56 },
        { y: 1.438, rx: 0.072, rz: 0.061, cz: -0.006, p: 2.0, tiltY: -0.020, ao: 0.78 },
        { y: 1.456, rx: 0.068, rz: 0.059, cz: -0.006, p: 2.0, tiltY: -0.020, ao: 0.88 },
      ],
      44,
      {
        capTop: false,
        capBottom: true,
        vertexDeform: (_x, y, _z, theta) => {
          const frontArc = clamp01((Math.sin(theta) - 0.15) / 0.85);
          const vShape = Math.pow(frontArc, 1.65);
          const neckFactor = smoothstep(1.365, 1.456, y);
          return { dy: -vShape * neckFactor * 0.058 };
        },
      },
    ),
    innerLinerMat,
  );
  group.add(neckInterior);

  // Subtle woven MakeIt neck tag tucked inside back collar
  if (neckLabelMat) {
    const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.019), neckLabelMat);
    labelMesh.position.set(0, 1.428, -0.062);
    labelMesh.rotation.x = 0.08;
    group.add(labelMesh);
  }

  // Crisp Double-Stripe Contrast Ribbed V-Neck Collar Band
  const vCollarRings = [
    { y: 1.438, rx: 0.095, rz: 0.079, cz: -0.005, p: 2.0, tiltY: -0.022, ao: 0.88 },
    { y: 1.456, rx: 0.094, rz: 0.078, cz: -0.005, p: 2.0, tiltY: -0.022, ao: 1.0 },
    { y: 1.471, rx: 0.080, rz: 0.068, cz: -0.005, p: 2.0, tiltY: -0.020, ao: 0.98 },
    { y: 1.458, rx: 0.069, rz: 0.060, cz: -0.005, p: 2.0, tiltY: -0.019, ao: 0.76 },
  ];
  const vCollarMesh = new THREE.Mesh(
    buildSmoothLoft(vCollarRings, 56, {
      uvScaleX: 1.0,
      uvScaleY: 1.0,
      vertexDeform: (_x, _y, _z, theta) => {
        // Sharp V-point drop at front center matching the 2D football jersey V-neck!
        const frontArc = clamp01((Math.sin(theta) - 0.15) / 0.85);
        const vDrop = Math.pow(frontArc, 1.65) * 0.062;
        return { dy: -vDrop, dr: Math.pow(frontArc, 2.0) * 0.003 };
      },
    }),
    jerseyTrimMat,
  );
  vCollarMesh.castShadow = true;
  vCollarMesh.receiveShadow = true;
  group.add(vCollarMesh);

  // Hem coverstitch
  const jerseyHemStitch = [];
  for (let i = 0; i < 40; i += 1) {
    const th = (i / 40) * Math.PI * 2;
    const pt = sampleSuperellipse(th, 0.2075, 0.1195, 2.75);
    jerseyHemStitch.push(new THREE.Vector3(pt.x, 0.814, pt.z));
  }
  stitchBatch.push(buildStitchPipe(jerseyHemStitch, 0.0011, 40, true));

  // Drop-shoulder boxy jersey sleeves + crisp double-stripe contrast ribbed cuffs!
  for (const s of [-1, 1]) {
    const teeSleeveSpec = getTeeSleeveSpec(s);
    const sleevePts = teeSleeveSpec.points;
    const sleeveRadii = teeSleeveSpec.radii;

    const sleeveMesh = new THREE.Mesh(
      buildCleanTube(sleevePts, sleeveRadii, {
        lengthSegments: 28,
        radialSegments: 28,
        capStart: false,
        capEnd: false,
        squashZ: teeSleeveSpec.squashZ,
        uvScaleU: 1.2,
        uvScaleV: 1.4,
        vertexDeform: (t, _ang, _p, ca, sa) => {
          const inner = clamp01(-s * ca);
          const cuffShadow = smoothstep(0.90, 1.0, t) * 0.09;
          const lowerDrape =
            Math.sin((t - 0.72) * Math.PI * 2 * 5.0 + s * ca * 1.2) *
            0.0020 *
            bell(t, 0.80, 0.14) *
            (0.4 + 0.6 * Math.abs(sa));
          return {
            dr: lowerDrape,
            ao: 1.0 - inner * 0.15 - cuffShadow + (lowerDrape < 0 ? lowerDrape * 16.0 : 0),
          };
        },
      }),
      jerseyFabricMat,
    );
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    group.add(sleeveMesh);

    // Crisp Double-Stripe Contrast Ribbed Cuff Band cleanly wrapped onto the lower sleeve opening
    const curve = new THREE.CatmullRomCurve3(sleevePts, false, 'centripetal', 0.45);
    const cuffStartPt = curve.getPoint(0.84);
    const cuffMidPt = curve.getPoint(0.92);
    const cuffEndPt = curve.getPoint(1.0);
    const cuffMesh = new THREE.Mesh(
      buildCleanTube(
        [cuffStartPt, cuffMidPt, cuffEndPt],
        [
          { t: 0.0, r: 0.0652 },
          { t: 0.5, r: 0.0646 },
          { t: 1.0, r: 0.0636 },
        ],
        {
          lengthSegments: 10,
          radialSegments: 28,
          capStart: false,
          capEnd: false,
          squashZ: teeSleeveSpec.squashZ,
          uvScaleU: 1.0,
          uvScaleV: 1.0,
          vertexDeform: (t) => ({
            ao: 0.90 + 0.10 * Math.sin(t * Math.PI),
          }),
        },
      ),
      jerseyTrimMat,
    );
    cuffMesh.castShadow = true;
    cuffMesh.receiveShadow = true;
    group.add(cuffMesh);

    // Hollow sleeve inner liner
    const innerSleeve = new THREE.Mesh(
      buildCleanTube(
        sleevePts.slice(2),
        [
          { t: 0.0, r: 0.058 },
          { t: 1.0, r: 0.057 },
        ],
        {
          lengthSegments: 10,
          radialSegments: 22,
          capStart: true,
          capEnd: false,
          squashZ: 0.94,
          vertexDeform: (t) => ({ ao: 0.38 + t * 0.40 }),
        },
      ),
      innerLinerMat,
    );
    group.add(innerSleeve);

    // Flush drop-shoulder armhole coverstitch ring
    const seamPts = sampleTubeRingPoints(sleevePts, 0.0628, 0.24, 0.94, 22);
    stitchBatch.push(buildStitchPipe(seamPts, 0.0009, 22, true));
  }

  const mergedStitches = mergeBatch(stitchBatch);
  if (mergedStitches) {
    group.add(new THREE.Mesh(mergedStitches, stitchMat));
  }

  return group;
}

// ================= 6. PREMIUM HEAVYWEIGHT 440 GSM STREETWEAR HOODIE =================

export const HOODIE_TORSO_SURFACE = { rx: 0.218, rz: 0.128, p: 2.66 };

const HOODIE_TORSO_RINGS = [
  { y: 0.856, rx: 0.198, rz: 0.118, cz: 0.0, p: 2.68, ao: 0.72 },
  { y: 0.874, rx: 0.214, rz: 0.130, cz: 0.0, p: 2.68, ao: 0.88 },
  { y: 0.915, rx: 0.216, rz: 0.131, cz: 0.0, p: 2.68, ao: 0.97 },
  { y: 0.985, rx: 0.214, rz: 0.128, cz: 0.0, p: 2.68, ao: 1.0 },
  { y: 1.080, rx: 0.216, rz: 0.128, cz: 0.0, p: 2.68, ao: 1.0 },
  { y: 1.190, rx: 0.219, rz: 0.129, cz: 0.0, p: 2.66, ao: 1.0 },
  { y: 1.290, rx: 0.223, rz: 0.128, cz: -0.001, p: 2.62, ao: 0.99 },
  { y: 1.355, rx: 0.220, rz: 0.122, cz: -0.002, p: 2.52, ao: 0.98 },
  { y: 1.396, rx: 0.198, rz: 0.112, cz: -0.004, p: 2.38, tiltY: -0.005, ao: 0.96 },
  { y: 1.426, rx: 0.160, rz: 0.098, cz: -0.007, p: 2.22, tiltY: -0.009, ao: 0.92 },
  { y: 1.448, rx: 0.122, rz: 0.088, cz: -0.010, p: 2.10, tiltY: -0.013, ao: 0.84 },
  { y: 1.462, rx: 0.096, rz: 0.082, cz: -0.012, p: 2.02, tiltY: -0.015, ao: 0.78 },
];

/**
 * Tailored kangaroo pocket with sculpted raised fabric body, prominent double-stitched
 * angled side-entry welts, soft lower gravity pouch folds, and recessed dark pocket openings.
 */
function buildTailoredKangarooPocket(fabricMat, innerLinerMat) {
  const grp = new THREE.Group();
  const stitchBatch = [];

  const cols = 38;
  const rows = 22;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const evalPocketPoint = (u, v, extraOffset = 0) => {
    const y = 0.864 + v * 0.202; // y = 0.864 .. 1.066
    const ring = interpolateTorsoRing(HOODIE_TORSO_RINGS, y);
    // Classic streetwear kangaroo trapezoid: broad base narrowing smoothly along slanted side welts
    const halfAngle = 0.64 - v * 0.22;
    const theta = Math.PI / 2 + (0.5 - u) * 2 * halfAngle;
    const surf = sampleSuperellipse(theta, ring.rx, ring.rz, ring.p);

    const sideBevel = Math.sin(u * Math.PI);
    const topEdge = smoothstep(1.0, 0.88, v);
    const bottomEdge = smoothstep(0.0, 0.08, v);

    // Distinct raised double-needle slanted side-entry welt bands (matches Studio Hoodie Reference 2!)
    const weltBand =
      (bell(u, 0.055, 0.036) + bell(u, 0.945, 0.036)) * 0.0038 * smoothstep(1.0, 0.90, v);
    const weltInnerGroove =
      (bell(u, 0.105, 0.018) + bell(u, 0.895, 0.018)) * -0.0014 * smoothstep(0.96, 0.10, v);

    // Soft organic gravity pouch folds billowing near the lower belly above the waistband seam
    const pouchZone = bell(v, 0.22, 0.19) * Math.pow(sideBevel, 0.6);
    const pouchDrape =
      (bell(u, 0.30, 0.13) * 0.0046 +
        bell(u, 0.72, 0.14) * 0.0042 -
        bell(u, 0.51, 0.10) * 0.0024 +
        bell(u, 0.16, 0.08) * -0.0020) *
      pouchZone;

    const baseBody =
      0.0020 +
      0.0098 * Math.pow(sideBevel, 0.32) * (0.26 + 0.74 * bottomEdge * (0.34 + 0.66 * topEdge));
    const offset = baseBody + weltBand + weltInnerGroove + pouchDrape + extraOffset;

    const dy = pouchZone * (bell(u, 0.30, 0.14) + bell(u, 0.72, 0.14)) * -0.0035;

    const edgeAo = 0.74 + 0.26 * (Math.pow(sideBevel, 0.34) * bottomEdge);
    const topAo = 1.0 - bell(v, 0.98, 0.04) * 0.15;
    const foldAo = pouchDrape < 0 ? 1.0 + pouchDrape * 36.0 : 1.0;
    const grooveAo = 1.0 + weltInnerGroove * 45.0;
    const ao = clamp01(edgeAo * topAo * foldAo * grooveAo);

    return {
      x: surf.x + surf.nx * offset,
      y: y + dy,
      z: ring.cz + surf.z + surf.nz * offset,
      ao,
    };
  };

  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows;
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols;
      const pt = evalPocketPoint(u, v);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(u * 1.4, v * 0.85);
      colors.push(pt.ao, pt.ao, pt.ao);
    }
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = r * (cols + 1) + c;
      const b = (r + 1) * (cols + 1) + c;
      const d = (r + 1) * (cols + 1) + (c + 1);
      const e = r * (cols + 1) + (c + 1);
      indices.push(a, e, b);
      indices.push(b, e, d);
    }
  }

  const pocketGeo = new THREE.BufferGeometry();
  pocketGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  pocketGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const pocketUvs1 = new Float32Array(uvs.length);
  for (let k = 0; k < uvs.length; k += 2) {
    pocketUvs1[k] = clamp01(uvs[k] / 1.4);
    pocketUvs1[k + 1] = clamp01(uvs[k + 1] / 0.85);
  }
  pocketGeo.setAttribute('uv1', new THREE.Float32BufferAttribute(pocketUvs1, 2));
  pocketGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  pocketGeo.setIndex(indices);
  pocketGeo.computeVertexNormals();

  const pocketMesh = new THREE.Mesh(pocketGeo, fabricMat);
  pocketMesh.castShadow = true;
  pocketMesh.receiveShadow = true;
  grp.add(pocketMesh);

  // Tonal recessed side hand-entry shadow tucked strictly behind the pocket welt (never jet-black on Off-White!)
  for (const uSide of [0.025, 0.975]) {
    const slitPts = [];
    for (let k = 0; k <= 10; k += 1) {
      const v = 0.08 + (k / 10) * 0.84;
      const p3 = evalPocketPoint(uSide, v, -0.0036);
      slitPts.push(new THREE.Vector3(p3.x, p3.y, p3.z));
    }
    const slitMesh = new THREE.Mesh(
      buildCleanTube(
        slitPts,
        [
          { t: 0.0, r: 0.0022 },
          { t: 0.5, r: 0.0032 },
          { t: 1.0, r: 0.0022 },
        ],
        { lengthSegments: 10, radialSegments: 6, capStart: true, capEnd: true },
      ),
      innerLinerMat,
    );
    grp.add(slitMesh);
  }

  // Twin-row double-needle coverstitch along top horizontal seam & angled side entry welts!
  for (const vRow of [0.965, 0.930]) {
    const topPts = [];
    for (let k = 0; k <= 14; k += 1) {
      const u = 0.03 + (k / 14) * 0.94;
      const p3 = evalPocketPoint(u, vRow, 0.0011);
      topPts.push(new THREE.Vector3(p3.x, p3.y, p3.z));
    }
    stitchBatch.push(buildStitchPipe(topPts, 0.0010, 16));
  }
  for (const uWelt of [0.045, 0.088, 0.912, 0.955]) {
    const sidePts = [];
    for (let k = 0; k <= 12; k += 1) {
      const v = 0.05 + (k / 12) * 0.90;
      const p3 = evalPocketPoint(uWelt, v, 0.0012);
      sidePts.push(new THREE.Vector3(p3.x, p3.y, p3.z));
    }
    stitchBatch.push(buildStitchPipe(sidePts, 0.0010, 14));
  }

  return { group: grp, stitches: stitchBatch };
}

/**
 * Builds the upgraded 440 GSM Heavyweight Streetwear Hoodie matching floating studio references:
 *  - Tailored drop-shoulder torso with underarm tension creases & broad lower-flank blouson folds
 *  - Double-lined cowl hood with pitch-black recessed cavity AND layered draped back-hood folds
 *  - Relaxed downward-hanging drop-shoulder sleeves with stacked cushioned forearm compression folds
 *  - Fitted 2x2 vertical ribbed cuffs & waistband with crisp seam grooves
 *  - Sculpted kangaroo pocket with twin-needle side welts & gravity pouch drape
 *  - Straight parallel hanging drawstrings with cylindrical aglets & merged coverstitching
 */
export function buildHeavyweightHoodieGroup(
  fabricMat,
  ribMat,
  stitchMat,
  cordMat,
  metalMat,
  innerDarkMat,
  innerLinerMat = innerDarkMat,
  neckLabelMat = null,
) {
  const group = new THREE.Group();
  const stitchBatch = [];

  // 1. Heavyweight 440 GSM Fleece Torso with Sculptural Underarm & Lower-Flank Drape
  const torsoMesh = new THREE.Mesh(
    buildSmoothLoft(HOODIE_TORSO_RINGS, 76, {
      uvScaleX: 2.5,
      uvScaleY: 2.5,
      vertexDeform: (_x, y, _z, theta) => {
        let dr = 0;
        let ao = 1.0;

        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const absCos = Math.abs(cosT);

        // Protect chest & upper-back embroidery zones so conformal decals sit 100% flush
        const frontChestProtect =
          smoothstep(0.32, 0.72, sinT) *
          smoothstep(1.05, 1.12, y) *
          smoothstep(1.36, 1.30, y) *
          smoothstep(0.72, 0.42, absCos);
        const backPrintProtect =
          smoothstep(0.30, 0.72, -sinT) *
          smoothstep(1.01, 1.08, y) *
          smoothstep(1.35, 1.29, y) *
          smoothstep(0.72, 0.44, absCos);
        const freeMask = 1.0 - Math.max(frontChestProtect, backPrintProtect) * 0.92;

        // Broad cushioned lower-flank & back waistband blouson folds (matches Reference 1 & 2!)
        const sideFlankWeight = smoothstep(0.24, 0.88, absCos);
        const backLowerWeight = clamp01(-sinT) * 0.75;
        const blousonBand = bell(y, 0.915, 0.072);
        const gatherPleats = Math.sin(theta * 14.0 + 0.3) * 0.0014 * bell(y, 0.875, 0.032);
        const gatherFolds =
          (clothFoldWave(theta * 3.0 + 0.45) * 0.0064 +
            Math.sin(theta * 5.0 - 0.8) * 0.0028 +
            gatherPleats) *
          blousonBand *
          Math.max(sideFlankWeight, backLowerWeight) *
          freeMask;

        // Sculptural diagonal underarm & chest-flank tension fold (signature studio hoodie shadow pocket!)
        const armpitZone = bell(y, 1.235, 0.088) * Math.pow(absCos, 2.1);
        const armpitCrease =
          (clothFoldWave((y - 1.235) * 15.0 + Math.abs(sinT) * 2.2) * 0.0068 -
            bell(y, 1.245, 0.036) * 0.0038) *
          armpitZone *
          freeMask;

        // Long soft vertical side-seam gravity drape flowing down the ribs
        const ribDrape =
          Math.sin(theta * 4.0 - y * 4.2) *
          0.0038 *
          sideFlankWeight *
          smoothstep(1.30, 0.93, y) *
          smoothstep(0.855, 0.92, y) *
          freeMask;

        // Soft triangular drop shadow cast onto upper back by the overhanging draped hood collar!
        const backHoodShadow =
          Math.pow(clamp01(-sinT), 2.2) *
          bell(y, 1.355, 0.065) *
          (1.0 - absCos * 0.8);

        dr += gatherFolds + armpitCrease + ribDrape;
        if (gatherFolds < 0) ao *= 1.0 + gatherFolds * 30.0;
        if (armpitCrease < 0) ao *= 1.0 + armpitCrease * 32.0;
        if (ribDrape < 0) ao *= 1.0 + ribDrape * 20.0;
        ao *= 1.0 - armpitZone * 0.18 - backHoodShadow * 0.28;

        return { dr, ao: Math.max(0.58, Math.min(1.02, ao)) };
      },
    }),
    fabricMat,
  );
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // 2. Fitted 2x2 Ribbed Elastic Waistband with Crisp Seam Groove & Rolled Bottom Edge
  const hemRings = [
    { y: 0.794, rx: 0.188, rz: 0.110, p: 2.65, ao: 0.74 },
    { y: 0.799, rx: 0.193, rz: 0.114, p: 2.65, ao: 0.95 },
    { y: 0.830, rx: 0.197, rz: 0.117, p: 2.68, ao: 1.0 },
    { y: 0.855, rx: 0.199, rz: 0.118, p: 2.68, ao: 0.86 },
    { y: 0.862, rx: 0.196, rz: 0.116, p: 2.68, ao: 0.70 },
  ];
  const hemMesh = new THREE.Mesh(
    buildSmoothLoft(hemRings, 60, { uvScaleX: 3.2, uvScaleY: 0.8 }),
    ribMat,
  );
  hemMesh.castShadow = true;
  hemMesh.receiveShadow = true;
  group.add(hemMesh);

  // Recessed hollow ghost-mannequin waistband interior cavity
  const hoodieHemInterior = new THREE.Mesh(
    buildSmoothLoft(
      [
        { y: 0.794, rx: 0.188, rz: 0.110, p: 2.65, ao: 0.72 },
        { y: 0.858, rx: 0.180, rz: 0.104, p: 2.60, ao: 0.38 },
      ],
      44,
      { capTop: true, capBottom: false },
    ),
    innerLinerMat,
  );
  group.add(hoodieHemInterior);

  // Coverstitch line along waistband top seam
  const wbSeamPts = [];
  for (let i = 0; i < 44; i += 1) {
    const th = (i / 44) * Math.PI * 2;
    const pt = sampleSuperellipse(th, 0.204, 0.121, 2.68);
    wbSeamPts.push(new THREE.Vector3(pt.x, 0.863, pt.z));
  }
  stitchBatch.push(buildStitchPipe(wbSeamPts, 0.0011, 44, true));

  // 3. Relaxed Hanging Drop-Shoulder Sleeves with Stacked Cushioned Forearm Folds & Fitted Ribbed Cuffs
  for (const s of [-1, 1]) {
    const hoodieSleeveSpec = getHoodieSleeveSpec(s);
    const sleevePts = hoodieSleeveSpec.points;
    const sleeveRadii = hoodieSleeveSpec.radii;

    const sleeveGeo = buildCleanTube(sleevePts, sleeveRadii, {
      lengthSegments: 54,
      radialSegments: 36,
      capStart: false,
      capEnd: false,
      squashZ: hoodieSleeveSpec.squashZ,
      uvScaleU: 1.2,
      uvScaleV: 2.6,
      vertexDeform: (t, _ang, _p, ca, sa) => {
        let dr = 0;
        let ao = 1.0;

        // Inner sleeve facing torso: slight natural flattening + soft contact shadow AO
        const inner = clamp01(-s * ca);
        dr -= inner * smoothstep(0.18, 0.45, t) * 0.0045;
        ao *= 1.0 - inner * 0.20;

        // Keep upper-outer sleeve embroidery zone (t ~ 0.22..0.44, outer face) smooth & distortion-free
        const patchProtect = bell(t, 0.33, 0.13) * smoothstep(0.30, 0.85, s * ca);

        // Upper inner-armpit diagonal drape crease near drop-shoulder join
        const upperArmCrease =
          clothFoldWave((t - 0.22) * 18.0 + sa * 1.4) *
          0.0038 *
          bell(t, 0.24, 0.08) *
          (0.35 + 0.65 * inner) *
          (1.0 - patchProtect);

        // Stacked heavy-fleece elbow & forearm compression folds (subtle left/right asymmetry)
        const forearmEnvelope =
          smoothstep(0.40, 0.54, t) * smoothstep(0.99, 0.90, t) * (1.0 - patchProtect);
        const foldPhase = (t - 0.46) * Math.PI * 8.4 + s * ca * 0.90 + sa * 0.70 + s * 0.55;
        const primaryStack = clothFoldWave(foldPhase) * 0.0110 * forearmEnvelope;
        const secondaryAsym =
          Math.sin((t - 0.50) * Math.PI * 5.2 - sa * 1.2 + s * 0.45) * 0.0038 * forearmEnvelope;

        // Cushioned blouson overhang puff + subtle wrist gather pleats right above the fitted cuff
        const cuffGather = Math.sin(_ang * 10.0 + s * 0.8) * 0.0011 * bell(t, 0.945, 0.035);
        const cuffBlouson = bell(t, 0.935, 0.038) * 0.0064 + cuffGather;

        dr += upperArmCrease + primaryStack + secondaryAsym + cuffBlouson;
        if (upperArmCrease < 0) ao *= 1.0 + upperArmCrease * 28.0;
        if (primaryStack + secondaryAsym < 0) {
          ao *= 1.0 + (primaryStack + secondaryAsym) * 26.0;
        }

        // Crisp seam AO shadow where sleeve tucks into the fitted ribbed cuff
        ao *= 1.0 - smoothstep(0.94, 1.0, t) * 0.26;

        return { dr, ao: Math.max(0.58, Math.min(1.03, ao)) };
      },
    });
    const sleeveMesh = new THREE.Mesh(sleeveGeo, fabricMat);
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    group.add(sleeveMesh);

    // Fitted Cylindrical 2x2 Ribbed Wrist Cuff hanging nearly vertically at the wrist
    const cuffPts = [
      new THREE.Vector3(s * 0.276, 0.880, 0.024),
      new THREE.Vector3(s * 0.274, 0.848, 0.026),
      new THREE.Vector3(s * 0.273, 0.818, 0.028),
    ];
    const cuffMesh = new THREE.Mesh(
      buildCleanTube(
        cuffPts,
        [
          { t: 0.0, r: 0.0445 },
          { t: 0.16, r: 0.0452 },
          { t: 0.86, r: 0.0415 },
          { t: 1.0, r: 0.0390 },
        ],
        {
          lengthSegments: 12,
          radialSegments: 28,
          capStart: false,
          capEnd: false,
          squashZ: 0.95,
          uvScaleU: 1.8,
          uvScaleV: 0.75,
          vertexDeform: (t) => ({
            ao: 1.0 - smoothstep(0.20, 0.0, t) * 0.22 - smoothstep(0.86, 1.0, t) * 0.14,
          }),
        },
      ),
      ribMat,
    );
    cuffMesh.castShadow = true;
    cuffMesh.receiveShadow = true;
    group.add(cuffMesh);

    // Recessed dark hollow wrist cuff interior cavity
    const innerCuff = new THREE.Mesh(
      buildCleanTube(
        [
          new THREE.Vector3(s * 0.277, 0.900, 0.022),
          new THREE.Vector3(s * 0.275, 0.868, 0.025),
          new THREE.Vector3(s * 0.273, 0.819, 0.028),
        ],
        [
          { t: 0.0, r: 0.036 },
          { t: 0.5, r: 0.036 },
          { t: 1.0, r: 0.034 },
        ],
        {
          lengthSegments: 8,
          radialSegments: 20,
          capStart: true,
          capEnd: false,
          squashZ: 0.95,
          vertexDeform: (t) => ({ ao: 0.14 + t * 0.22 }),
        },
      ),
      innerDarkMat,
    );
    group.add(innerCuff);

    // Flush drop-shoulder armhole coverstitch ring sampled directly on the sleeve surface
    const hoodieSeamPts = sampleTubeRingPoints(sleevePts, 0.0718, 0.20, 0.95, 24);
    stitchBatch.push(buildStitchPipe(hoodieSeamPts, 0.00095, 24, true));

    // Wrist cuff seam topstitch ring
    const cuffRingPts = sampleTubeRingPoints(cuffPts, 0.0462, 0.08, 0.95, 18);
    stitchBatch.push(buildStitchPipe(cuffRingPts, 0.0009, 18, true));
  }

  // 4. Tailored Kangaroo Pocket with Twin-Needle Side Welts & Gravity Pouch Folds
  const { group: pocketGrp, stitches: pocketStitches } = buildTailoredKangarooPocket(
    fabricMat,
    innerLinerMat,
  );
  group.add(pocketGrp);
  stitchBatch.push(...pocketStitches);

  // 5. Sculpted Double-Lined Cowl Hood with Layered Draped Back Collar Folds
  const { group: uprightHoodGrp, stitches: hoodStitches } = buildUprightSculptedHood(
    fabricMat,
    innerDarkMat,
  );
  group.add(uprightHoodGrp);
  stitchBatch.push(...hoodStitches);

  // 6. Subtle Woven Neck Label inside Throat Base
  if (neckLabelMat) {
    const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.019), neckLabelMat);
    labelMesh.position.set(0, 1.430, -0.072);
    labelMesh.rotation.x = 0.08;
    group.add(labelMesh);
  }

  // 7. Grommet Eyelets + Straight Gravity-Hanging Braided Drawstrings + Sleek Cylindrical Aglets
  for (const s of [-1, 1]) {
    const grommet = new THREE.Mesh(new THREE.TorusGeometry(0.0052, 0.0017, 10, 18), metalMat);
    grommet.position.set(s * 0.034, 1.440, 0.098);
    grommet.rotation.y = s * 0.16;
    grommet.rotation.x = 0.16;
    group.add(grommet);

    const eyeletCore = new THREE.Mesh(new THREE.CircleGeometry(0.0044, 14), innerDarkMat);
    eyeletCore.position.set(s * 0.034, 1.440, 0.0972);
    eyeletCore.rotation.y = s * 0.16;
    eyeletCore.rotation.x = 0.16;
    group.add(eyeletCore);

    const asymY = s === 1 ? 1.198 : 1.205;
    const asymX = s === 1 ? 0.037 : 0.035;
    const cordPts = [
      new THREE.Vector3(s * 0.034, 1.440, 0.098),
      new THREE.Vector3(s * asymX, 1.388, 0.125),
      new THREE.Vector3(s * (asymX + 0.001), 1.305, 0.134),
      new THREE.Vector3(s * asymX, asymY, 0.135),
    ];
    const cordMesh = new THREE.Mesh(
      buildCleanTube(
        cordPts,
        [
          { t: 0.0, r: 0.0043 },
          { t: 0.92, r: 0.0042 },
          { t: 1.0, r: 0.0036 },
        ],
        { lengthSegments: 20, radialSegments: 12, capStart: true, capEnd: true },
      ),
      cordMat,
    );
    cordMesh.castShadow = true;
    group.add(cordMesh);

    const aglet = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0035, 0.023, 14), metalMat);
    aglet.position.set(s * asymX, asymY - 0.012, 0.135);
    aglet.castShadow = true;
    group.add(aglet);
  }

  // Merge ALL hoodie construction stitches into 1 single draw call!
  const mergedHoodieStitches = mergeBatch(stitchBatch);
  if (mergedHoodieStitches) {
    group.add(new THREE.Mesh(mergedHoodieStitches, stitchMat));
  }

  return group;
}

// ================= 7. 5-ZONE CONFORMAL CURVED EMBROIDERY PATCH (+0.003 m OFFSET) =================
// Supports Front Left Chest, Front Center Chest, Back Print, Left Sleeve, and Right Sleeve
// with live interactive Size (scale), Position (offsetX, offsetY), and Rotation (deg).

const PATCH_SPECS = {
  tshirt: {
    'left-chest': { mode: 'torso', yCenter: 1.284, widthM: 0.088, isBack: false, xCenter: 0.088 },
    'center-chest': { mode: 'torso', yCenter: 1.195, widthM: 0.185, isBack: false, xCenter: 0.0 },
    'back-print': { mode: 'torso', yCenter: 1.195, widthM: 0.240, isBack: true, xCenter: 0.0 },
    'left-sleeve': { mode: 'sleeve', sideSign: 1, tCenter: 0.58, widthM: 0.074 },
    'right-sleeve': { mode: 'sleeve', sideSign: -1, tCenter: 0.58, widthM: 0.074 },
  },
  hoodie: {
    'left-chest': { mode: 'torso', yCenter: 1.284, widthM: 0.090, isBack: false, xCenter: 0.094 },
    'center-chest': { mode: 'torso', yCenter: 1.210, widthM: 0.180, isBack: false, xCenter: 0.0 },
    'back-print': { mode: 'torso', yCenter: 1.168, widthM: 0.242, isBack: true, xCenter: 0.0 },
    'left-sleeve': { mode: 'sleeve', sideSign: 1, tCenter: 0.34, widthM: 0.080 },
    'right-sleeve': { mode: 'sleeve', sideSign: -1, tCenter: 0.34, widthM: 0.080 },
  },
};

export function buildConformalPatchGeometry(garmentId, placementId, transformOrWidthMm = null) {
  const isHoodie = garmentId === 'hoodie';
  const torsoRings = isHoodie ? HOODIE_TORSO_RINGS : TEE_TORSO_RINGS;
  const spec = (PATCH_SPECS[isHoodie ? 'hoodie' : 'tshirt'])[placementId];
  if (!spec) return null;

  const opts =
    typeof transformOrWidthMm === 'object' && transformOrWidthMm !== null
      ? transformOrWidthMm
      : { customWidthMm: transformOrWidthMm };

  let widthM = spec.widthM;
  if (opts.customWidthMm && Number.isFinite(Number(opts.customWidthMm))) {
    widthM = Math.max(0.045, Math.min(0.26, Number(opts.customWidthMm) / 1000));
  }
  const scale = Math.max(0.45, Math.min(1.75, Number(opts.scale ?? 1.0)));
  const offsetX = Math.max(-0.08, Math.min(0.08, Number(opts.offsetX ?? 0)));
  const offsetY = Math.max(-0.10, Math.min(0.10, Number(opts.offsetY ?? 0)));
  const rotRad = ((Number(opts.rotation ?? 0) || 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  widthM *= scale;
  const heightM = widthM;
  const offsetM = 0.0035;

  const segX = 24;
  const segY = 18;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  if (spec.mode === 'sleeve') {
    const s = spec.sideSign;
    const sleeveSpec = isHoodie ? getHoodieSleeveSpec(s) : getTeeSleeveSpec(s);
    const curve = new THREE.CatmullRomCurve3(sleeveSpec.points);
    const curveLen = Math.max(0.18, curve.getLength());
    const worldZ = new THREE.Vector3(0, 0, 1);

    for (let j = 0; j <= segY; j += 1) {
      const v = j / segY;
      for (let i = 0; i <= segX; i += 1) {
        const u = i / segX;
        const dx0 = (u - 0.5) * widthM;
        const dy0 = (v - 0.5) * heightM;
        const rx = dx0 * cosR - dy0 * sinR;
        const ry = dx0 * sinR + dy0 * cosR;

        // Vertical offset moves along sleeve length t (up = smaller t, down = larger t)
        const t = Math.max(
          0.18,
          Math.min(0.86, spec.tCenter - (ry + offsetY) / curveLen),
        );
        const p = curve.getPointAt(t);
        const tangent = curve.getTangentAt(t).normalize();
        const side = new THREE.Vector3().crossVectors(worldZ, tangent);
        if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
        else side.normalize();
        const forward = new THREE.Vector3().crossVectors(tangent, side).normalize();

        const baseR = sampleRadiusStops(sleeveSpec.radii, t);
        // Determine exact outward sleeve angle: outer side is +X for left sleeve (s=+1), -X for right sleeve (s=-1)
        const outerBaseAng = side.x * s >= 0 ? 0 : Math.PI;
        const arcShift = (rx + offsetX) / Math.max(0.03, baseR);
        const ang = outerBaseAng + (side.x * s >= 0 ? -s * arcShift : s * arcShift);

        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const rOut = baseR + offsetM;
        const nVec = new THREE.Vector3(
          side.x * ca + forward.x * sa,
          side.y * ca + forward.y * sa,
          side.z * ca + forward.z * sa,
        ).normalize();

        positions.push(
          p.x + side.x * ca * rOut + forward.x * sa * rOut * sleeveSpec.squashZ,
          p.y + side.y * ca * rOut + forward.y * sa * rOut * sleeveSpec.squashZ,
          p.z + side.z * ca * rOut + forward.z * sa * rOut * sleeveSpec.squashZ,
        );
        normals.push(nVec.x, nVec.y, nVec.z);
        uvs.push(u, v);
      }
    }
  } else {
    const centerY = Math.max(0.96, Math.min(1.36, spec.yCenter + offsetY));
    const centerX = spec.isBack ? spec.xCenter - offsetX : spec.xCenter + offsetX;

    for (let j = 0; j <= segY; j += 1) {
      const v = j / segY;
      for (let i = 0; i <= segX; i += 1) {
        const u = i / segX;
        const dx0 = (u - 0.5) * widthM;
        const dy0 = (v - 0.5) * heightM;
        const localX = dx0 * cosR - dy0 * sinR;
        const localY = dx0 * sinR + dy0 * cosR;

        const y = Math.max(0.89, Math.min(1.375, centerY + localY));
        const x = spec.isBack ? centerX - localX : centerX + localX;
        const surf = interpolateTorsoRing(torsoRings, y);

        const xRatio = Math.max(-0.94, Math.min(0.94, x / surf.rx));
        const zAbs =
          surf.rz *
          Math.pow(Math.max(0.0001, 1.0 - Math.pow(Math.abs(xRatio), surf.p)), 1.0 / surf.p);
        const z = surf.cz + (spec.isBack ? -zAbs : zAbs);

        const dFdx = (surf.p / surf.rx) * Math.sign(xRatio) * Math.pow(Math.abs(xRatio), surf.p - 1);
        const zRatio = zAbs / surf.rz;
        const dFdz = (surf.p / surf.rz) * Math.pow(Math.max(0.0001, zRatio), surf.p - 1);
        const nxRaw = dFdx;
        const nzRaw = spec.isBack ? -dFdz : dFdz;
        const nLen = Math.hypot(nxRaw, nzRaw) || 1;
        const nx = nxRaw / nLen;
        const nz = nzRaw / nLen;

        positions.push(x + nx * offsetM, y, z + nz * offsetM);
        normals.push(nx, 0, nz);
        uvs.push(u, v);
      }
    }
  }

  for (let j = 0; j < segY; j += 1) {
    for (let i = 0; i < segX; i += 1) {
      const a = j * (segX + 1) + i;
      const b = (j + 1) * (segX + 1) + i;
      const c = (j + 1) * (segX + 1) + (i + 1);
      const d = j * (segX + 1) + (i + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  if (geo.attributes.uv && geo.attributes.normal) {
    geo.computeTangents();
  }
  return geo;
}
