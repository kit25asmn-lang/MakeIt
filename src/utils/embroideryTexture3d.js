import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';

/**
 * High-resolution (1024x1024) anisotropic raised-thread embroidery texture pipeline
 * and single-sided cloth-conformed DecalGeometry projector for the 3D Fit Visualizer.
 */

const TEX_SIZE = 1024;

/**
 * Exact surface-calibrated decal anchor specs on the sculpted studio .glb garments.
 * Viewer's right (+X) corresponds to wearer's left chest when facing +Z.
 */
const DECAL_SPECS = {
  tshirt: {
    'left-chest': {
      pos: new THREE.Vector3(0.092, 1.272, 0.150),
      rot: new THREE.Euler(0, 0, 0),
      baseSize: 0.088,
      depth: 0.11,
      minDot: 0.35,
      normalDir: new THREE.Vector3(0.18, 0.0, 0.98).normalize(),
    },
    'center-chest': {
      pos: new THREE.Vector3(0.0, 1.200, 0.153),
      rot: new THREE.Euler(0, 0, 0),
      baseSize: 0.195,
      depth: 0.12,
      minDot: 0.35,
      normalDir: new THREE.Vector3(0, 0, 1),
    },
    'back-print': {
      pos: new THREE.Vector3(0.0, 1.195, -0.151),
      rot: new THREE.Euler(0, Math.PI, 0),
      baseSize: 0.255,
      depth: 0.12,
      minDot: 0.35,
      normalDir: new THREE.Vector3(0, 0, -1),
    },
  },
  hoodie: {
    'left-chest': {
      pos: new THREE.Vector3(0.098, 1.272, 0.163),
      rot: new THREE.Euler(0, 0, 0),
      baseSize: 0.090,
      depth: 0.11,
      minDot: 0.35,
      normalDir: new THREE.Vector3(0.18, 0.0, 0.98).normalize(),
    },
    'center-chest': {
      pos: new THREE.Vector3(0.0, 1.215, 0.167),
      rot: new THREE.Euler(0, 0, 0),
      baseSize: 0.185,
      depth: 0.12,
      minDot: 0.35,
      normalDir: new THREE.Vector3(0, 0, 1),
    },
    'back-print': {
      pos: new THREE.Vector3(0.0, 1.150, -0.165),
      rot: new THREE.Euler(0, Math.PI, 0),
      baseSize: 0.255,
      depth: 0.13,
      minDot: 0.35,
      normalDir: new THREE.Vector3(0, 0, -1),
    },
  },
};

/**
 * Projects a single-sided, physically lifted (+2.2 mm) embroidery decal directly onto
 * the loaded .glb garment triangles so the graphic hugs every cotton fold without
 * floating edges, z-fighting, or inner-shell bleed-through.
 */
export function buildConformalEmbroideryDecal(
  targetMesh,
  placementId,
  garmentId = 'tshirt',
  customWidthMm = null,
) {
  const garmentSpecs = DECAL_SPECS[garmentId] || DECAL_SPECS.tshirt;
  const spec = garmentSpecs[placementId];
  if (!spec || !targetMesh?.geometry) return null;

  // Map physical mm width proportionally onto the 1.76 m garment rig when AI custom sizing is active
  let sizeW = spec.baseSize;
  if (customWidthMm && Number.isFinite(Number(customWidthMm))) {
    const mm = Number(customWidthMm);
    const meters = Math.max(0.045, Math.min(0.285, mm / 1000));
    sizeW = meters;
  }

  // Ensure local identity transform during projection so decal lives cleanly in garment local space
  const prevParent = targetMesh.parent;
  const savedMatrix = targetMesh.matrixWorld.clone();
  targetMesh.matrixWorld.identity();

  const rawDecal = new DecalGeometry(
    targetMesh,
    spec.pos,
    spec.rot,
    new THREE.Vector3(sizeW, sizeW, spec.depth),
  );

  targetMesh.matrixWorld.copy(savedMatrix);
  if (prevParent) {
    targetMesh.updateMatrixWorld(false);
  }

  const posAttr = rawDecal.attributes.position;
  const normAttr = rawDecal.attributes.normal;
  const uvAttr = rawDecal.attributes.uv;
  if (!posAttr || !normAttr || !uvAttr || posAttr.count < 3) {
    rawDecal.dispose();
    return null;
  }

  const outPos = [];
  const outNorm = [];
  const outUv = [];
  const liftMeters = 0.0022; // 2.2 mm physical stitched-thread relief above cotton weave

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const na = new THREE.Vector3();
  const nb = new THREE.Vector3();
  const nc = new THREE.Vector3();
  const triN = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i += 3) {
    va.fromBufferAttribute(posAttr, i);
    vb.fromBufferAttribute(posAttr, i + 1);
    vc.fromBufferAttribute(posAttr, i + 2);
    na.fromBufferAttribute(normAttr, i).normalize();
    nb.fromBufferAttribute(normAttr, i + 1).normalize();
    nc.fromBufferAttribute(normAttr, i + 2).normalize();

    triN.copy(na).add(nb).add(nc).normalize();
    // Discard any inner cavity or opposite-side faces so embroidery stays strictly on outer cloth
    if (triN.dot(spec.normalDir) < spec.minDot) {
      continue;
    }

    va.addScaledVector(na, liftMeters);
    vb.addScaledVector(nb, liftMeters);
    vc.addScaledVector(nc, liftMeters);

    outPos.push(va.x, va.y, va.z, vb.x, vb.y, vb.z, vc.x, vc.y, vc.z);
    outNorm.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
    outUv.push(
      uvAttr.getX(i),
      uvAttr.getY(i),
      uvAttr.getX(i + 1),
      uvAttr.getY(i + 1),
      uvAttr.getX(i + 2),
      uvAttr.getY(i + 2),
    );
  }

  rawDecal.dispose();

  if (outPos.length < 9) {
    return null;
  }

  const cleanGeo = new THREE.BufferGeometry();
  cleanGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  cleanGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  cleanGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  cleanGeo.computeBoundingSphere();
  return cleanGeo;
}

/**
 * Draws a crisp 1024x1024 stitched badge for vector-only vault designs (non-PNG items).
 */
function drawVectorEmbroideryCanvas(ctx, design, isDarkFabric) {
  const s = TEX_SIZE;
  ctx.clearRect(0, 0, s, s);

  const primary =
    !isDarkFabric && (design.colors?.[0] || '').toUpperCase() === '#F5F5F2'
      ? '#121316'
      : design.colors?.[0] || '#F5F5F2';
  const secondary = design.colors?.[1] || '#1F4BFF';
  const accent = design.colors?.[2] || '#FACC15';

  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 256, s / 256);

  // Satin-stitched outer badge ring
  ctx.strokeStyle = secondary;
  ctx.lineWidth = 8;
  ctx.setLineDash([11, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = primary;
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (design.category === 'Minimal') {
    ctx.beginPath();
    ctx.moveTo(-64, 38);
    ctx.lineTo(-18, -36);
    ctx.lineTo(10, 4);
    ctx.lineTo(36, -48);
    ctx.lineTo(68, 38);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(36, -68, 12, 0, Math.PI * 2);
    ctx.fill();
  } else if (design.category === 'Anime') {
    ctx.beginPath();
    ctx.moveTo(-50, -54);
    ctx.lineTo(0, -18);
    ctx.lineTo(50, -54);
    ctx.lineTo(56, 18);
    ctx.lineTo(0, 64);
    ctx.lineTo(-56, 18);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-32, -8, 22, 12);
    ctx.fillRect(10, -8, 22, 12);
  } else if (design.category === 'Street') {
    ctx.beginPath();
    ctx.moveTo(14, -70);
    ctx.lineTo(-42, 6);
    ctx.lineTo(-4, 6);
    ctx.lineTo(-16, 70);
    ctx.lineTo(44, -10);
    ctx.lineTo(4, -10);
    ctx.closePath();
    ctx.fillStyle = primary;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (design.category === 'Typography') {
    ctx.lineWidth = 8;
    ctx.strokeRect(-76, -40, 152, 80);
    ctx.fillStyle = primary;
    ctx.font = '800 36px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MAKEIT', 0, 2);
  } else if (design.category === 'Retro') {
    ctx.beginPath();
    ctx.arc(0, 8, 56, Math.PI, 0);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.beginPath();
    ctx.moveTo(-66, 24);
    ctx.lineTo(66, 24);
    ctx.moveTo(-52, 42);
    ctx.lineTo(52, 42);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 58, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-58, 0);
    ctx.lineTo(58, 0);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Synthesizes crisp directional satin-thread shading directly onto the color map
 * AND generates a matching 1024x1024 tangent-space raised-thread Normal Map +
 * Roughness Map so embroidery catches key & rim light like real stitched rayon thread.
 */
function synthesizeRaisedThreadMaps(colorCanvas, maxAnisotropy) {
  const size = colorCanvas.width;
  const ctx = colorCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const img = ctx.getImageData(0, 0, size, size);
  const src = img.data;

  // 1. Build composite thread height field:
  //    - Smooth raised edge bevel wherever alpha transitions from 0 -> 255
  //    - Directional 45-degree tatami/satin stitch ribs inside opaque pixels
  //    - Subtle luminance micro-relief so multi-color thread layers read distinctly
  const alphaMask = new Float32Array(size * size);
  for (let i = 0; i < size * size; i += 1) {
    alphaMask[i] = src[i * 4 + 3] / 255;
  }

  // Fast 2-pass separable box blur of alpha to create a smooth 3D stitched dome/bevel at edges
  const blur1 = new Float32Array(size * size);
  const blur2 = new Float32Array(size * size);
  const r = 3;
  const invSpan = 1 / (2 * r + 1);
  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      let sum = 0;
      for (let k = -r; k <= r; k += 1) {
        const cx = Math.max(0, Math.min(size - 1, x + k));
        sum += alphaMask[row + cx];
      }
      blur1[row + x] = sum * invSpan;
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sum = 0;
      for (let k = -r; k <= r; k += 1) {
        const cy = Math.max(0, Math.min(size - 1, y + k));
        sum += blur1[cy * size + x];
      }
      blur2[y * size + x] = sum * invSpan;
    }
  }

  const height = new Float32Array(size * size);
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d');
  const roughImg = roughCtx ? roughCtx.createImageData(size, size) : null;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      const p = idx * 4;
      const a = alphaMask[idx];

      if (a > 0.04) {
        const lum = (src[p] * 0.299 + src[p + 1] * 0.587 + src[p + 2] * 0.114) / 255;
        // Fine parallel embroidery stitch ribs (angled ~35 deg) with subtle needle-penetration stagger
        const ribPhase = (x * 0.82 + y * 0.57) * 1.15;
        const needleStagger = Math.sin((x * -0.57 + y * 0.82) * 0.19) * 0.35;
        const stitchRib = Math.sin(ribPhase + needleStagger);

        // Gently modulate thread albedo for tactile rayon sheen micro-contrast
        const sheenMod = 1.0 + stitchRib * 0.055;
        src[p] = Math.max(0, Math.min(255, Math.round(src[p] * sheenMod)));
        src[p + 1] = Math.max(0, Math.min(255, Math.round(src[p + 1] * sheenMod)));
        src[p + 2] = Math.max(0, Math.min(255, Math.round(src[p + 2] * sheenMod)));

        // Height = beveled raised edge dome + directional stitch ribs + subtle color relief
        const bevel = Math.min(1.0, blur2[idx] * 1.35);
        height[idx] = bevel * 0.65 + (stitchRib * 0.5 + 0.5) * 0.24 + lum * 0.11;

        if (roughImg) {
          // Rayon embroidery thread sits at 0.42–0.58 roughness (semi-satin sheen over matte cotton)
          const rVal = Math.round((0.46 + (0.5 - stitchRib * 0.5) * 0.14) * 255);
          roughImg.data[p] = rVal;
          roughImg.data[p + 1] = rVal;
          roughImg.data[p + 2] = rVal;
          roughImg.data[p + 3] = 255;
        }
      } else {
        height[idx] = blur2[idx] * 0.45;
        if (roughImg) {
          roughImg.data[p] = 230;
          roughImg.data[p + 1] = 230;
          roughImg.data[p + 2] = 230;
          roughImg.data[p + 3] = 255;
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  if (roughCtx && roughImg) {
    roughCtx.putImageData(roughImg, 0, 0);
  }

  // 2. Convert height field to crisp tangent-space Normal Map (Sobel filter)
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const normCtx = normCanvas.getContext('2d');
  const normImg = normCtx.createImageData(size, size);
  const nd = normImg.data;
  const strength = 3.2;

  // Initialize neutral flat normals (128, 128, 255, 255) including 1px perimeter border
  for (let p = 0; p < nd.length; p += 4) {
    nd[p] = 128;
    nd[p + 1] = 128;
    nd[p + 2] = 255;
    nd[p + 3] = 255;
  }

  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const tl = height[(y - 1) * size + (x - 1)];
      const t = height[(y - 1) * size + x];
      const tr = height[(y - 1) * size + (x + 1)];
      const l = height[y * size + (x - 1)];
      const rVal = height[y * size + (x + 1)];
      const bl = height[(y + 1) * size + (x - 1)];
      const b = height[(y + 1) * size + x];
      const br = height[(y + 1) * size + (x + 1)];

      const dx = (tr + 2 * rVal + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const p = (y * size + x) * 4;
      nd[p] = Math.max(0, Math.min(255, Math.round((-dx * invLen * 0.5 + 0.5) * 255)));
      nd[p + 1] = Math.max(0, Math.min(255, Math.round((-dy * invLen * 0.5 + 0.5) * 255)));
      nd[p + 2] = Math.max(0, Math.min(255, Math.round((dz * invLen * 0.5 + 0.5) * 255)));
      nd[p + 3] = 255;
    }
  }
  normCtx.putImageData(normImg, 0, 0);

  const aniso = Math.max(1, maxAnisotropy || 16);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.anisotropy = aniso;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.generateMipmaps = true;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = aniso;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Loads a high-res embroidery design (photo PNG, AI stitch simulation PNG, or vector motif)
 * into a 1024x1024 anisotropic PBR thread texture bundle (albedo + raised normal + roughness).
 */
export function buildRaisedEmbroideryMaps(design, { isDarkFabric = true, maxAnisotropy = 16 } = {}) {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = TEX_SIZE;
    canvas.height = TEX_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      resolve(null);
      return;
    }

    if (design?.assetUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        // Preserve aspect ratio with crisp 4% margin so edges never clip on decal boundary
        const pad = Math.round(TEX_SIZE * 0.04);
        const avail = TEX_SIZE - pad * 2;
        const scale = Math.min(avail / Math.max(1, img.width), avail / Math.max(1, img.height));
        const dw = Math.round(img.width * scale);
        const dh = Math.round(img.height * scale);
        const dx = Math.round((TEX_SIZE - dw) / 2);
        const dy = Math.round((TEX_SIZE - dh) / 2);
        ctx.drawImage(img, dx, dy, dw, dh);
        resolve(synthesizeRaisedThreadMaps(canvas, maxAnisotropy));
      };
      img.onerror = () => {
        drawVectorEmbroideryCanvas(ctx, design, isDarkFabric);
        resolve(synthesizeRaisedThreadMaps(canvas, maxAnisotropy));
      };
      img.src = design.assetUrl;
    } else {
      drawVectorEmbroideryCanvas(ctx, design, isDarkFabric);
      resolve(synthesizeRaisedThreadMaps(canvas, maxAnisotropy));
    }
  });
}
