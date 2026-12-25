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
  const colors = [];
  const indices = [];

  for (let i = 0; i < numRings; i += 1) {
    const r = rings[i];
    const v = i / Math.max(1, numRings - 1);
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
    colors.push(aoLast, aoLast, aoLast);
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(centerIdx, baseOffset + j, baseOffset + j + 1);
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
    colors.push(0.85, 0.85, 0.85);
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(cIdx, base + j, base + j + 1);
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

// ================= 5. TAILORED BOXY OVERSIZED 280 GSM T-SHIRT =================

export const TEE_TORSO_SURFACE = { rx: 0.205, rz: 0.118, p: 2.75 };

export function buildOversizedTeeGroup(
  fabricMat,
  ribMat,
  stitchMat,
  innerLinerMat,
  neckLabelMat = null,
) {
  const group = new THREE.Group();
  const stitchBatch = [];

  // Structured boxy 280 GSM tee torso with gentle lower-hem gravity drape
  const torsoRings = [
    { y: 0.792, rx: 0.207, rz: 0.119, cz: 0.0, p: 2.75, ao: 0.92 },
    { y: 0.860, rx: 0.206, rz: 0.118, cz: 0.0, p: 2.75, ao: 0.98 },
    { y: 0.960, rx: 0.205, rz: 0.118, cz: 0.0, p: 2.75, ao: 1.0 },
    { y: 1.100, rx: 0.205, rz: 0.118, cz: 0.0, p: 2.75, ao: 1.0 },
    { y: 1.260, rx: 0.206, rz: 0.118, cz: 0.0, p: 2.75, ao: 1.0 },
    { y: 1.340, rx: 0.206, rz: 0.116, cz: -0.001, p: 2.70, ao: 0.99 },
    { y: 1.385, rx: 0.200, rz: 0.110, cz: -0.002, p: 2.55, tiltY: -0.004, ao: 0.99 },
    { y: 1.418, rx: 0.166, rz: 0.094, cz: -0.004, p: 2.30, tiltY: -0.010, ao: 0.98 },
    { y: 1.442, rx: 0.120, rz: 0.080, cz: -0.005, p: 2.12, tiltY: -0.018, ao: 0.94 },
    { y: 1.454, rx: 0.086, rz: 0.072, cz: -0.006, p: 2.00, tiltY: -0.023, ao: 0.84 },
  ];
  const torsoMesh = new THREE.Mesh(
    buildSmoothLoft(torsoRings, 60, {
      uvScaleX: 2.4,
      uvScaleY: 2.4,
      vertexDeform: (_x, y, _z, theta) => {
        let dr = 0;
        let ao = 1.0;
        const sideMask = Math.pow(Math.abs(Math.cos(theta)), 2.2);
        // Gentle vertical gravity drape near bottom hem (strictly away from chest/back embroidery!)
        const lowerBand = smoothstep(1.00, 0.80, y);
        const drape = Math.sin(theta * 5.0 + 0.4) * 0.0028 * lowerBand * (0.25 + 0.75 * sideMask);
        // Subtle armpit shadow AO
        const armpit = bell(y, 1.28, 0.06) * Math.pow(Math.abs(Math.cos(theta)), 5.0);
        dr += drape;
        if (drape < 0) ao *= 1.0 + drape * 24.0;
        ao *= 1.0 - armpit * 0.15;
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

  const teeHemStitch = [];
  for (let i = 0; i < 40; i += 1) {
    const th = (i / 40) * Math.PI * 2;
    const pt = sampleSuperellipse(th, 0.2075, 0.1195, 2.75);
    teeHemStitch.push(new THREE.Vector3(pt.x, 0.814, pt.z));
  }
  stitchBatch.push(buildStitchPipe(teeHemStitch, 0.0011, 40, true));

  // Thick 280 GSM 2x2 ribbed crew collar band
  const collarRings = [
    { y: 1.442, rx: 0.091, rz: 0.076, cz: -0.006, p: 2.0, tiltY: -0.023, ao: 0.82 },
    { y: 1.462, rx: 0.089, rz: 0.075, cz: -0.006, p: 2.0, tiltY: -0.023, ao: 1.0 },
    { y: 1.471, rx: 0.074, rz: 0.064, cz: -0.006, p: 2.0, tiltY: -0.021, ao: 0.96 },
    { y: 1.456, rx: 0.066, rz: 0.058, cz: -0.006, p: 2.0, tiltY: -0.019, ao: 0.72 },
  ];
  const collarMesh = new THREE.Mesh(buildSmoothLoft(collarRings, 48), ribMat);
  collarMesh.castShadow = true;
  collarMesh.receiveShadow = true;
  group.add(collarMesh);

  // Drop-shoulder boxy sleeves flowing smoothly from shoulder slope + armhole coverstitch
  for (const s of [-1, 1]) {
    const sleevePts = [
      new THREE.Vector3(s * 0.138, 1.366, -0.005),
      new THREE.Vector3(s * 0.194, 1.338, -0.006),
      new THREE.Vector3(s * 0.236, 1.284, -0.006),
      new THREE.Vector3(s * 0.264, 1.208, -0.006),
      new THREE.Vector3(s * 0.282, 1.132, -0.006),
    ];
    const sleeveRadii = [
      { t: 0.0, r: 0.036 },
      { t: 0.24, r: 0.052 },
      { t: 0.48, r: 0.059 },
      { t: 0.76, r: 0.059 },
      { t: 1.0, r: 0.058 },
    ];
    const sleeveMesh = new THREE.Mesh(
      buildCleanTube(sleevePts, sleeveRadii, {
        lengthSegments: 24,
        radialSegments: 28,
        capStart: false,
        capEnd: false,
        squashZ: 0.94,
        vertexDeform: (t, _ang, _p, ca) => {
          // Subtle inner-sleeve shadow facing torso
          const inner = clamp01(-s * ca);
          const cuffShadow = smoothstep(0.92, 1.0, t) * 0.08;
          return { ao: 1.0 - inner * 0.14 - cuffShadow };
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

    // Flush drop-shoulder coverstitch ring sampled directly on the tee sleeve surface (0 mm floating)
    const teeSeamPts = sampleTubeRingPoints(sleevePts, 0.0568, 0.36, 0.94, 20);
    stitchBatch.push(buildStitchPipe(teeSeamPts, 0.0009, 20, true));
  }

  const mergedTeeStitches = mergeBatch(stitchBatch);
  if (mergedTeeStitches) {
    group.add(new THREE.Mesh(mergedTeeStitches, stitchMat));
  }

  return group;
}

// ================= 6. PREMIUM HEAVYWEIGHT 440 GSM STREETWEAR HOODIE =================

export const HOODIE_TORSO_SURFACE = { rx: 0.216, rz: 0.126, p: 2.70 };

/**
 * Tailored kangaroo pocket with sculpted raised fabric body, angled side-entry welts,
 * recessed dark pocket openings, and perimeter twin-row coverstitch coordinates.
 */
function buildTailoredKangarooPocket(fabricMat, innerDarkMat) {
  const grp = new THREE.Group();
  const stitchBatch = [];

  const cols = 28;
  const rows = 14;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const { rx, rz, p } = HOODIE_TORSO_SURFACE;

  const evalPocketPoint = (u, v, extraOffset = 0) => {
    const y = 0.872 + v * 0.184; // y = 0.872 .. 1.056
    // Match the hoodie torso's subtle blouson overhang near y = 0.90 so pocket sits 100% flush
    const blousonBump = bell(y, 0.902, 0.048);
    const localRx = rx + 0.0048 * blousonBump;
    const localRz = rz + 0.0042 * blousonBump;
    // Classic streetwear kangaroo trapezoid: wide base narrowing smoothly toward angled hand openings
    const halfAngle = 0.66 - v * 0.21;
    const theta = Math.PI / 2 + (0.5 - u) * 2 * halfAngle;
    const surf = sampleSuperellipse(theta, localRx, localRz, p);

    const sideBevel = Math.sin(u * Math.PI);
    const topEdge = smoothstep(1.0, 0.86, v);
    const bottomEdge = smoothstep(0.0, 0.09, v);
    // Crisp 9.5 mm heavyweight fleece pocket body + gentle folded side welt crest
    const weltCrest = (bell(u, 0.06, 0.045) + bell(u, 0.94, 0.045)) * 0.0024 * topEdge;
    const subtleCenterDrape = Math.sin(u * Math.PI * 3.0) * 0.0012 * sideBevel * (1 - v);
    const offset =
      0.0022 +
      0.0085 * Math.pow(sideBevel, 0.35) * (0.28 + 0.72 * bottomEdge * (0.35 + 0.65 * topEdge)) +
      weltCrest +
      subtleCenterDrape +
      extraOffset;

    // Baked AO along bottom waistband join, top sewn seam & recessed edges
    const edgeAo = 0.78 + 0.22 * (Math.pow(sideBevel, 0.35) * bottomEdge);
    const topAo = 1.0 - bell(v, 0.98, 0.04) * 0.14;
    const ao = clamp01(edgeAo * topAo);

    return {
      x: surf.x + surf.nx * offset,
      y,
      z: surf.z + surf.nz * offset,
      ao,
    };
  };

  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows;
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols;
      const pt = evalPocketPoint(u, v);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(u * 1.4, v * 0.8);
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
  pocketGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  pocketGeo.setIndex(indices);
  pocketGeo.computeVertexNormals();

  const pocketMesh = new THREE.Mesh(pocketGeo, fabricMat);
  pocketMesh.castShadow = true;
  pocketMesh.receiveShadow = true;
  grp.add(pocketMesh);

  // Dark recessed angled side hand-entry pocket slits (true 3D opening depth on left & right!)
  for (const uSide of [0.015, 0.985]) {
    const slitPts = [];
    for (let k = 0; k <= 8; k += 1) {
      const v = 0.08 + (k / 8) * 0.86;
      const p3 = evalPocketPoint(uSide, v, -0.0018);
      slitPts.push(new THREE.Vector3(p3.x, p3.y, p3.z));
    }
    const slitMesh = new THREE.Mesh(
      buildCleanTube(
        slitPts,
        [
          { t: 0.0, r: 0.0032 },
          { t: 0.5, r: 0.0046 },
          { t: 1.0, r: 0.0030 },
        ],
        { lengthSegments: 10, radialSegments: 6, capStart: true, capEnd: true },
      ),
      innerDarkMat,
    );
    grp.add(slitMesh);
  }

  // Twin-row double-needle coverstitch along top horizontal seam & angled side entry welts!
  for (const vRow of [0.96, 0.925]) {
    const topPts = [];
    for (let k = 0; k <= 12; k += 1) {
      const u = 0.03 + (k / 12) * 0.94;
      const p3 = evalPocketPoint(u, vRow, 0.0012);
      topPts.push(new THREE.Vector3(p3.x, p3.y, p3.z));
    }
    stitchBatch.push(buildStitchPipe(topPts, 0.0011, 14));
  }
  for (const uWelt of [0.055, 0.085, 0.915, 0.945]) {
    const sidePts = [];
    for (let k = 0; k <= 10; k += 1) {
      const v = 0.05 + (k / 10) * 0.90;
      const p3 = evalPocketPoint(uWelt, v, 0.0013);
      sidePts.push(new THREE.Vector3(p3.x, p3.y, p3.z));
    }
    stitchBatch.push(buildStitchPipe(sidePts, 0.0011, 12));
  }

  return { group: grp, stitches: stitchBatch };
}

/**
 * Builds the upgraded 440 GSM Heavyweight Streetwear Hoodie:
 *  - Natural blouson overhang & soft vertical gather folds above the elastic ribbed waistband
 *  - Thick double-lined structured hood with rolled outer lip, crossed front collar, creased back fold & center seam
 *  - Metal grommet eyelets, thick braided drawstrings & metallic aglets
 *  - Drop-shoulder sleeves with subtle elbow drape, cuff blouson stacking & thick 2x2 ribbed cuffs
 *  - Thick 2x2 ribbed waistband with seam groove & underside thickness
 *  - Tailored kangaroo pocket with recessed dark side openings & twin-row coverstitching
 *  - Merged garment construction stitching (1 draw call!)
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

  // 1. Heavyweight 440 GSM Fleece Torso with Blouson Overhang & Natural Gravity Folds
  //    (Chest & Back embroidery panels stay mathematically clean so decals sit 100% flush!)
  const torsoRings = [
    { y: 0.858, rx: 0.207, rz: 0.120, cz: 0.0, p: 2.70, ao: 0.76 }, // Tucked into ribbed waistband seam
    { y: 0.874, rx: 0.219, rz: 0.130, cz: 0.0, p: 2.70, ao: 0.88 }, // Natural heavyweight blouson overhang (+7 mm)
    { y: 0.908, rx: 0.221, rz: 0.130, cz: 0.0, p: 2.70, ao: 0.97 },
    { y: 0.960, rx: 0.217, rz: 0.127, cz: 0.0, p: 2.70, ao: 1.0 },
    { y: 1.040, rx: 0.216, rz: 0.126, cz: 0.0, p: 2.70, ao: 1.0 },
    { y: 1.150, rx: 0.216, rz: 0.126, cz: 0.0, p: 2.70, ao: 1.0 },
    { y: 1.260, rx: 0.216, rz: 0.126, cz: 0.0, p: 2.70, ao: 1.0 },
    { y: 1.340, rx: 0.215, rz: 0.123, cz: -0.001, p: 2.65, ao: 0.98 },
    { y: 1.388, rx: 0.208, rz: 0.116, cz: -0.003, p: 2.52, tiltY: -0.004, ao: 0.96 },
    { y: 1.422, rx: 0.172, rz: 0.100, cz: -0.005, p: 2.28, tiltY: -0.009, ao: 0.92 },
    { y: 1.446, rx: 0.128, rz: 0.086, cz: -0.008, p: 2.10, tiltY: -0.013, ao: 0.84 },
    { y: 1.460, rx: 0.094, rz: 0.080, cz: -0.010, p: 2.00, tiltY: -0.016, ao: 0.78 },
  ];

  const torsoMesh = new THREE.Mesh(
    buildSmoothLoft(torsoRings, 64, {
      uvScaleX: 2.5,
      uvScaleY: 2.5,
      vertexDeform: (_x, y, _z, theta) => {
        let dr = 0;
        let ao = 1.0;

        // Protect center chest & back embroidery zone from displacement (|sin(theta)| high, y in 1.04..1.34)
        const sideWeight = smoothstep(0.25, 0.85, Math.abs(Math.cos(theta)));
        const lowerBlousonBand = bell(y, 0.915, 0.065);

        // Gentle vertical blouson gather folds where heavy fleece meets the elastic waistband
        const gatherFolds =
          (Math.sin(theta * 6.0 + 0.5) * 0.0034 + Math.cos(theta * 10.0) * 0.0016) *
          lowerBlousonBand *
          (0.30 + 0.70 * sideWeight);

        // Subtle diagonal armpit tension folds on outer side ribs
        const armpitBand = bell(y, 1.255, 0.070) * Math.pow(Math.abs(Math.cos(theta)), 3.2);
        const armpitFold = Math.sin((y - 1.25) * 34.0 + Math.abs(Math.sin(theta)) * 2.5) * 0.0028 * armpitBand;

        // Subtle shadow directly under folded hood on upper back (sin(theta) < -0.4, y ~ 1.31..1.42)
        const underHoodAo =
          bell(y, 1.355, 0.048) * smoothstep(-0.35, -0.85, Math.sin(theta)) * 0.18;

        dr += gatherFolds + armpitFold;
        if (gatherFolds < 0) ao *= 1.0 + gatherFolds * 26.0;
        if (armpitFold < 0) ao *= 1.0 + armpitFold * 22.0;
        ao *= 1.0 - armpitBand * 0.13 - underHoodAo;

        return { dr, ao: Math.max(0.70, Math.min(1.02, ao)) };
      },
    }),
    fabricMat,
  );
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // 2. Thick 2x2 Ribbed Elastic Waistband with Seam Groove & Rolled Bottom Edge
  const hemRings = [
    { y: 0.794, rx: 0.194, rz: 0.112, p: 2.65, ao: 0.76 }, // Rolled inner bottom lip
    { y: 0.798, rx: 0.199, rz: 0.116, p: 2.65, ao: 0.94 },
    { y: 0.830, rx: 0.205, rz: 0.119, p: 2.68, ao: 1.0 },
    { y: 0.856, rx: 0.207, rz: 0.120, p: 2.70, ao: 0.88 },
    { y: 0.863, rx: 0.204, rz: 0.118, p: 2.70, ao: 0.74 }, // Crisp seam recess under blouson
  ];
  const hemMesh = new THREE.Mesh(buildSmoothLoft(hemRings, 56, { uvScaleX: 3.0, uvScaleY: 0.8 }), ribMat);
  hemMesh.castShadow = true;
  hemMesh.receiveShadow = true;
  group.add(hemMesh);

  // Recessed hollow ghost-mannequin waistband interior cavity (clean solid underside when orbiting low)
  const hoodieHemInterior = new THREE.Mesh(
    buildSmoothLoft(
      [
        { y: 0.794, rx: 0.194, rz: 0.112, p: 2.65, ao: 0.72 },
        { y: 0.858, rx: 0.186, rz: 0.106, p: 2.60, ao: 0.40 },
      ],
      44,
      { capTop: true, capBottom: false },
    ),
    innerLinerMat,
  );
  group.add(hoodieHemInterior);

  // Coverstitch line along waistband top seam
  const wbSeamPts = [];
  for (let i = 0; i < 40; i += 1) {
    const th = (i / 40) * Math.PI * 2;
    const pt = sampleSuperellipse(th, 0.214, 0.125, 2.70);
    wbSeamPts.push(new THREE.Vector3(pt.x, 0.864, pt.z));
  }
  stitchBatch.push(buildStitchPipe(wbSeamPts, 0.0012, 40, true));

  // 3. Realistic Drop-Shoulder Sleeves with Elbow Drape, Cuff Blouson Stacking & 2x2 Ribbed Cuffs
  for (const s of [-1, 1]) {
    const sleevePts = [
      new THREE.Vector3(s * 0.142, 1.368, -0.005),
      new THREE.Vector3(s * 0.202, 1.338, -0.006),
      new THREE.Vector3(s * 0.244, 1.278, -0.006),
      new THREE.Vector3(s * 0.278, 1.140, -0.006),
      new THREE.Vector3(s * 0.304, 0.990, 0.008),
      new THREE.Vector3(s * 0.314, 0.922, 0.014),
    ];
    const sleeveRadii = [
      { t: 0.0, r: 0.038 },
      { t: 0.17, r: 0.055 },
      { t: 0.31, r: 0.061 },
      { t: 0.56, r: 0.059 },
      { t: 0.84, r: 0.058 }, // Fuller streetwear sleeve volume above cuff
      { t: 0.94, r: 0.055 }, // Blouson stack right above cuff
      { t: 1.0, r: 0.045 },  // Tucks sharply into tight ribbed cuff
    ];

    const sleeveGeo = buildCleanTube(sleevePts, sleeveRadii, {
      lengthSegments: 36,
      radialSegments: 28,
      capStart: false,
      capEnd: false,
      squashZ: 0.94,
      uvScaleU: 1.2,
      uvScaleV: 2.6,
      vertexDeform: (t, _ang, _p, ca, sa) => {
        let dr = 0;
        let ao = 1.0;

        // Natural inner-sleeve shadow facing torso
        const inner = clamp01(-s * ca);
        ao *= 1.0 - inner * 0.14;

        // Subtle elbow fold crease (t ~ 0.52..0.64)
        const elbowBand = bell(t, 0.57, 0.06);
        const frontCrease = smoothstep(0.1, 0.8, sa);
        const elbowRipple = Math.sin((t - 0.57) * Math.PI * 2 * 12.0) * 0.0028 * elbowBand * frontCrease;
        dr += elbowRipple;
        if (elbowRipple < 0) ao *= 1.0 + elbowRipple * 26.0;

        // Heavyweight cuff blouson stacking folds right above ribbed wrist cuff (t ~ 0.80..0.98)
        const stackBand = bell(t, 0.90, 0.062);
        const stackRipples =
          Math.sin((t - 0.90) * Math.PI * 2 * 13.0 + s * ca * 1.35 + sa * 0.75) *
          0.0033 *
          stackBand;
        dr += stackRipples;
        if (stackRipples < 0) ao *= 1.0 + stackRipples * 22.0;

        // Crisp seam AO shadow right where sleeve meets cuff
        ao *= 1.0 - smoothstep(0.95, 1.0, t) * 0.22;

        return { dr, ao: Math.max(0.72, Math.min(1.02, ao)) };
      },
    });
    const sleeveMesh = new THREE.Mesh(sleeveGeo, fabricMat);
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    group.add(sleeveMesh);

    // Thick 2x2 Ribbed Wrist Cuff with seam recess & rolled bottom opening
    const cuffPts = [
      new THREE.Vector3(s * 0.314, 0.925, 0.014),
      new THREE.Vector3(s * 0.318, 0.896, 0.016),
      new THREE.Vector3(s * 0.320, 0.870, 0.018),
    ];
    const cuffMesh = new THREE.Mesh(
      buildCleanTube(
        cuffPts,
        [
          { t: 0.0, r: 0.044 },
          { t: 0.15, r: 0.045 },
          { t: 0.88, r: 0.039 },
          { t: 1.0, r: 0.036 },
        ],
        {
          lengthSegments: 10,
          radialSegments: 26,
          capStart: false,
          capEnd: false,
          squashZ: 0.94,
          uvScaleU: 1.8,
          uvScaleV: 0.7,
          vertexDeform: (t) => ({
            ao: 1.0 - smoothstep(0.20, 0.0, t) * 0.20 - smoothstep(0.88, 1.0, t) * 0.12,
          }),
        },
      ),
      ribMat,
    );
    cuffMesh.castShadow = true;
    cuffMesh.receiveShadow = true;
    group.add(cuffMesh);

    // Recessed hollow wrist cuff interior cavity so open hoodie cuffs look solid from every angle
    const innerCuff = new THREE.Mesh(
      buildCleanTube(
        [
          new THREE.Vector3(s * 0.308, 0.942, 0.011),
          new THREE.Vector3(s * 0.314, 0.920, 0.014),
          new THREE.Vector3(s * 0.320, 0.870, 0.018),
        ],
        [
          { t: 0.0, r: 0.036 },
          { t: 0.5, r: 0.036 },
          { t: 1.0, r: 0.033 },
        ],
        {
          lengthSegments: 8,
          radialSegments: 20,
          capStart: true,
          capEnd: false,
          squashZ: 0.94,
          vertexDeform: (t) => ({ ao: 0.35 + t * 0.42 }),
        },
      ),
      innerLinerMat,
    );
    group.add(innerCuff);

    // Flush drop-shoulder armhole coverstitch ring sampled directly on the sleeve surface (0 mm floating)
    const hoodieSeamPts = sampleTubeRingPoints(sleevePts, 0.0590, 0.25, 0.94, 20);
    stitchBatch.push(buildStitchPipe(hoodieSeamPts, 0.00095, 20, true));

    // Wrist cuff seam topstitch ring
    const cuffRingPts = sampleTubeRingPoints(cuffPts, 0.0454, 0.08, 0.94, 16);
    stitchBatch.push(buildStitchPipe(cuffRingPts, 0.0009, 16, true));
  }

  // 4. Tailored Kangaroo Pocket with Recessed Side Openings & Twin-Row Stitching
  const { group: pocketGrp, stitches: pocketStitches } = buildTailoredKangarooPocket(
    fabricMat,
    innerDarkMat,
  );
  group.add(pocketGrp);
  stitchBatch.push(...pocketStitches);

  // 5. Thicker Double-Lined Structured Hood (Crossed Collar + Rolled Hood Rim + Folded Back Hood)
  const cowlRings = [
    { y: 1.438, rx: 0.124, rz: 0.104, cz: -0.014, p: 2.1, tiltY: -0.022, ao: 0.84 },
    { y: 1.474, rx: 0.118, rz: 0.108, cz: -0.024, p: 2.1, tiltY: -0.026, ao: 0.98 },
    { y: 1.512, rx: 0.106, rz: 0.102, cz: -0.028, p: 2.0, tiltY: -0.024, ao: 1.0 },
    { y: 1.526, rx: 0.092, rz: 0.088, cz: -0.022, p: 2.0, tiltY: -0.020, ao: 0.86 },
  ];
  const cowlMesh = new THREE.Mesh(
    buildSmoothLoft(cowlRings, 48, {
      vertexDeform: (_x, y, _z, theta) => {
        // Subtle crossover front fold line & gentle collar crease
        const frontFold = bell(theta - Math.PI / 2, 0.18, 0.25) * 0.003 * smoothstep(1.44, 1.50, y);
        return { dr: frontFold };
      },
    }),
    fabricMat,
  );
  cowlMesh.castShadow = true;
  cowlMesh.receiveShadow = true;
  group.add(cowlMesh);

  // Deep ghost-mannequin inner hood & neck cavity lining (closed cleanly inside upper chest)
  const cowlLiner = new THREE.Mesh(
    buildSmoothLoft(
      [
        { y: 1.345, rx: 0.110, rz: 0.072, cz: -0.008, p: 2.1, ao: 0.32 },
        { y: 1.408, rx: 0.094, rz: 0.076, cz: -0.010, p: 2.0, ao: 0.54 },
        { y: 1.448, rx: 0.090, rz: 0.078, cz: -0.012, p: 2.0, tiltY: -0.020, ao: 0.72 },
        { y: 1.520, rx: 0.088, rz: 0.082, cz: -0.020, p: 2.0, tiltY: -0.020, ao: 0.84 },
      ],
      36,
      { capTop: false, capBottom: true },
    ),
    innerLinerMat,
  );
  group.add(cowlLiner);

  // Subtle woven MakeIt studio neck label inside back hood opening
  if (neckLabelMat) {
    const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.038, 0.020), neckLabelMat);
    labelMesh.position.set(0, 1.434, -0.086);
    labelMesh.rotation.x = 0.08;
    group.add(labelMesh);
  }

  // Thick Sculpted Double-Wall Rolled Hood Rim curving from crossed front throat around behind neck!
  const hoodRimPts = [
    new THREE.Vector3(-0.040, 1.442, 0.088), // Front-left crossover start
    new THREE.Vector3(-0.096, 1.482, 0.052),
    new THREE.Vector3(-0.114, 1.512, -0.032),
    new THREE.Vector3(-0.104, 1.498, -0.118),
    new THREE.Vector3(0.0, 1.472, -0.168),   // Rear folded hood rim resting over upper back
    new THREE.Vector3(0.104, 1.498, -0.118),
    new THREE.Vector3(0.114, 1.512, -0.032),
    new THREE.Vector3(0.096, 1.482, 0.052),
    new THREE.Vector3(0.040, 1.442, 0.088),  // Front-right crossover end
  ];
  const hoodRimMesh = new THREE.Mesh(
    buildCleanTube(
      hoodRimPts,
      [
        { t: 0.0, r: 0.012 },
        { t: 0.16, r: 0.015 },
        { t: 0.35, r: 0.017 },
        { t: 0.50, r: 0.019 }, // Thick double-fleece rolled hood fold in back
        { t: 0.65, r: 0.017 },
        { t: 0.84, r: 0.015 },
        { t: 1.0, r: 0.012 },
      ],
      {
        lengthSegments: 32,
        radialSegments: 14,
        capStart: true,
        capEnd: true,
        vertexDeform: (_t, _ang, _p, _ca, sa) => ({
          // Slight darkening on underside of rolled rim
          ao: 0.88 + 0.12 * clamp01(sa * 0.5 + 0.5),
        }),
      },
    ),
    fabricMat,
  );
  hoodRimMesh.castShadow = true;
  hoodRimMesh.receiveShadow = true;
  group.add(hoodRimMesh);

  // Thicker Layered Folded Hood Pouch resting behind neck above y = 1.338 (clear of back print!)
  const hoodBackRings = [
    { y: 1.338, rx: 0.080, rz: 0.032, cz: -0.146, p: 2.25, ao: 0.78 },
    { y: 1.376, rx: 0.124, rz: 0.054, cz: -0.150, p: 2.20, ao: 0.90 },
    { y: 1.428, rx: 0.136, rz: 0.072, cz: -0.136, p: 2.15, ao: 0.98 },
    { y: 1.482, rx: 0.128, rz: 0.080, cz: -0.112, p: 2.05, ao: 1.0 },
    { y: 1.522, rx: 0.100, rz: 0.062, cz: -0.082, p: 2.00, ao: 0.94 },
  ];
  const hoodBackMesh = new THREE.Mesh(
    buildSmoothLoft(hoodBackRings, 44, {
      capTop: true,
      capBottom: true,
      vertexDeform: (_x, y, _z, theta) => {
        // Two clean symmetric folded-fabric creases across back of hood + subtle horizontal rest crease
        const backMask = smoothstep(-0.2, -0.8, Math.sin(theta));
        const midBand = bell(y, 1.425, 0.055);
        const twinFold = Math.cos(theta * 4.0) * 0.0055 * midBand * backMask;
        const lowerCrease = -bell(y, 1.375, 0.018) * 0.0045 * backMask;
        let ao = 1.0;
        if (twinFold < 0) ao *= 1.0 + twinFold * 26.0;
        if (lowerCrease < 0) ao *= 1.0 + lowerCrease * 28.0;
        return { dr: twinFold + lowerCrease, ao: Math.max(0.74, ao) };
      },
    }),
    fabricMat,
  );
  hoodBackMesh.castShadow = true;
  hoodBackMesh.receiveShadow = true;
  group.add(hoodBackMesh);

  // Center-back hood seam coverstitch riding cleanly on the outer back spine of the folded hood
  stitchBatch.push(
    buildStitchPipe(
      [
        new THREE.Vector3(0.0, 1.522, -0.145),
        new THREE.Vector3(0.0, 1.478, -0.195),
        new THREE.Vector3(0.0, 1.424, -0.215),
        new THREE.Vector3(0.0, 1.370, -0.207),
        new THREE.Vector3(0.0, 1.340, -0.180),
      ],
      0.0012,
      14,
    ),
  );

  // 6. Metallic Grommet Eyelets + Thick Braided Drawstrings + Brushed Metallic Aglets
  for (const s of [-1, 1]) {
    // Crisp metallic grommet eyelet right where drawstring exits hood collar
    const grommet = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0018, 8, 16), metalMat);
    grommet.position.set(s * 0.038, 1.442, 0.091);
    grommet.rotation.y = s * 0.22;
    grommet.rotation.x = 0.20;
    group.add(grommet);

    // Thick braided cotton drawstring lying naturally flush down the upper chest
    const cordPts = [
      new THREE.Vector3(s * 0.038, 1.442, 0.090),
      new THREE.Vector3(s * 0.041, 1.404, 0.109),
      new THREE.Vector3(s * 0.043, 1.362, 0.126),
      new THREE.Vector3(s * 0.040, 1.322, 0.130),
    ];
    const cordMesh = new THREE.Mesh(
      buildCleanTube(
        cordPts,
        [
          { t: 0.0, r: 0.0040 },
          { t: 1.0, r: 0.0038 },
        ],
        { lengthSegments: 14, radialSegments: 10, capStart: true, capEnd: true },
      ),
      cordMat,
    );
    cordMesh.castShadow = true;
    group.add(cordMesh);

    const aglet = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0043, 0.017, 12), metalMat);
    aglet.position.set(s * 0.040, 1.313, 0.130);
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

// ================= 7. EXACT CONFORMAL CURVED EMBROIDERY PATCH (+0.003 m OFFSET) =================

const PATCH_SPECS = {
  tshirt: {
    'left-chest': { yCenter: 1.284, widthM: 0.088, isBack: false, xCenter: 0.086 },
    'center-chest': { yCenter: 1.195, widthM: 0.185, isBack: false, xCenter: 0.0 },
    'back-print': { yCenter: 1.195, widthM: 0.240, isBack: true, xCenter: 0.0 },
  },
  hoodie: {
    'left-chest': { yCenter: 1.284, widthM: 0.090, isBack: false, xCenter: 0.092 },
    'center-chest': { yCenter: 1.210, widthM: 0.180, isBack: false, xCenter: 0.0 },
    'back-print': { yCenter: 1.148, widthM: 0.242, isBack: true, xCenter: 0.0 },
  },
};

export function buildConformalPatchGeometry(garmentId, placementId, customWidthMm = null) {
  const surf = garmentId === 'hoodie' ? HOODIE_TORSO_SURFACE : TEE_TORSO_SURFACE;
  const spec = (PATCH_SPECS[garmentId] || PATCH_SPECS.tshirt)[placementId];
  if (!spec) return null;

  let widthM = spec.widthM;
  if (customWidthMm && Number.isFinite(Number(customWidthMm))) {
    widthM = Math.max(0.045, Math.min(0.26, Number(customWidthMm) / 1000));
  }
  const heightM = widthM;
  const offsetM = 0.003;

  const segX = 24;
  const segY = 16;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= segY; j += 1) {
    const v = j / segY;
    const y = spec.yCenter + (v - 0.5) * heightM;

    for (let i = 0; i <= segX; i += 1) {
      const u = i / segX;
      const localX = (u - 0.5) * widthM;
      const x = spec.isBack ? spec.xCenter - localX : spec.xCenter + localX;

      const xRatio = Math.max(-0.96, Math.min(0.96, x / surf.rx));
      const zAbs =
        surf.rz *
        Math.pow(Math.max(0.0001, 1.0 - Math.pow(Math.abs(xRatio), surf.p)), 1.0 / surf.p);
      const z = spec.isBack ? -zAbs : zAbs;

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
  return geo;
}
