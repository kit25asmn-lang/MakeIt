import * as THREE from 'three';

/**
 * Procedural Physically-Based (PBR) studio textile texture suite.
 * Generates lightweight seamless tangent-space Normal Maps + High-Roughness Maps
 * tailored for:
 *  - 440 GSM Heavyweight Cotton Fleece / 280 GSM Combed Jersey (hoodie & tee)
 *  - 2/1 Diagonal Woven Cotton Twill (streetwear trousers)
 *  - 2x2 Vertical Rib-Knit (cuffs, waistband, collar)
 *  - Soft studio ground contact shadow under the sneakers
 *
 * Designed for mobile-friendly GPU footprints (256x256–512x512, created once per mount)
 * with strictly matte roughness ranges (0.85–0.97) to eliminate plastic shine.
 */

function heightFieldToNormalCanvas(height, size, strength = 1.8) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const i = (y * size + x) * 4;
      d[i] = Math.max(0, Math.min(255, Math.round((-dx * invLen * 0.5 + 0.5) * 255)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round((-dy * invLen * 0.5 + 0.5) * 255)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round((dz * invLen * 0.5 + 0.5) * 255)));
      d[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

function deterministicHash(x, y, seed = 1) {
  let n = Math.imul(x * 374761393 + y * 668265263 + seed * 1442695041, 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return (n & 0xffff) / 65535;
}

function configureSeamlessTexture(canvas, repeatX, repeatY, maxAnisotropy, isSRGB = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(16, maxAnisotropy || 8));
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  if (isSRGB) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Heavyweight 440 GSM combed cotton fleece / 280 GSM jersey PBR textures.
 * Produces authentic knit V-wale grain + brushed cotton slub variation with
 * strictly matte roughness (0.87–0.96).
 */
export function createHeavyCottonPBRTextures(maxAnisotropy = 8) {
  const size = 1024;
  const height = new Float32Array(size * size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  const bImg = bCtx ? bCtx.createImageData(size, size) : null;

  // Smooth periodic value-noise helper to break up regular knit grids & avoid distance moire
  const smoothNoise = (nx, ny) => {
    const ix = Math.floor(nx);
    const iy = Math.floor(ny);
    const fx = nx - ix;
    const fy = ny - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = deterministicHash(ix & 255, iy & 255, 31);
    const n10 = deterministicHash((ix + 1) & 255, iy & 255, 31);
    const n01 = deterministicHash(ix & 255, (iy + 1) & 255, 31);
    const n11 = deterministicHash((ix + 1) & 255, (iy + 1) & 255, 31);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };

  const waleCols = 144;
  const courseRows = 188;

  for (let y = 0; y < size; y += 1) {
    const ny = y / size;
    const v = ny * courseRows;
    const rowPhase = Math.sin(v * Math.PI * 2);
    const slub =
      Math.sin(ny * Math.PI * 2 * 11 + 0.4) * 0.065 +
      Math.sin(ny * Math.PI * 2 * 27 + 1.9) * 0.035;

    for (let x = 0; x < size; x += 1) {
      const nx = x / size;
      const u = nx * waleCols;
      const cellX = u - Math.floor(u);
      const chevron = cellX < 0.5 ? cellX * 1.4 : (1.0 - cellX) * 1.4;
      const loopRidge = Math.sin((v + chevron) * Math.PI * 2) * 0.36;
      const waleGroove = Math.cos(u * Math.PI * 2) * 0.30;
      const organicSlub = (smoothNoise(nx * 28, ny * 28) - 0.5) * 0.24;
      const softNap = (deterministicHash(x, y, 17) - 0.5) * 0.22;
      const crossGrain =
        Math.sin(nx * Math.PI * 2 * 13 + ny * Math.PI * 2 * 5) * 0.045;

      const h = Math.max(
        0,
        Math.min(
          1,
          0.5 + (loopRidge + waleGroove + organicSlub + softNap + rowPhase * 0.08 + slub + crossGrain) * 0.32,
        ),
      );
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      if (bImg) {
        const bumpByte = Math.max(0, Math.min(255, Math.round(h * 255)));
        bImg.data[idx] = bumpByte;
        bImg.data[idx + 1] = bumpByte;
        bImg.data[idx + 2] = bumpByte;
        bImg.data[idx + 3] = 255;
      }
      if (rImg) {
        // Matte combed heavyweight cotton roughness: 0.86 .. 0.95
        const roughByte = Math.max(
          219,
          Math.min(243, Math.round((0.905 + (0.5 - h) * 0.14 + softNap * 0.04) * 255)),
        );
        rImg.data[idx] = roughByte;
        rImg.data[idx + 1] = roughByte;
        rImg.data[idx + 2] = roughByte;
        rImg.data[idx + 3] = 255;
      }
    }
  }

  const normalCanvas = heightFieldToNormalCanvas(height, size, 0.82);
  if (rCtx && rImg) {
    rCtx.putImageData(rImg, 0, 0);
  }
  if (bCtx && bImg) {
    bCtx.putImageData(bImg, 0, 0);
  }

  return {
    normalMap: configureSeamlessTexture(normalCanvas, 8.5, 8.5, maxAnisotropy, false),
    bumpMap: configureSeamlessTexture(bumpCanvas, 8.5, 8.5, maxAnisotropy, false),
    roughnessMap: configureSeamlessTexture(roughCanvas, 8.5, 8.5, maxAnisotropy, false),
  };
}

/**
 * 2x2 vertical rib-knit PBR textures (Normal + Roughness + AO) for hoodie cuffs,
 * elastic waistband, and heavyweight crew collar.
 */
export function createRibKnitPBRTextures(maxAnisotropy = 8) {
  const size = 512;
  const height = new Float32Array(size * size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d');
  const aImg = aCtx ? aCtx.createImageData(size, size) : null;

  for (let y = 0; y < size; y += 1) {
    const course = Math.sin((y / size) * Math.PI * 2 * 72) * 0.14;
    for (let x = 0; x < size; x += 1) {
      // Crisp 2x2 alternating raised/recessed vertical ribs
      const rib = Math.sin((x / size) * Math.PI * 2 * 36) * 0.62;
      const ribHarmonic = Math.sin((x / size) * Math.PI * 2 * 72) * 0.12;
      const nap = (deterministicHash(x, y, 41) - 0.5) * 0.16;
      const h = Math.max(0, Math.min(1, 0.5 + (rib + ribHarmonic + course + nap) * 0.38));
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      if (rImg) {
        // Recessed rib valleys read slightly rougher; crests subtly softer (0.87..0.96)
        const roughByte = Math.max(
          222,
          Math.min(246, Math.round((0.915 + (0.5 - h) * 0.15) * 255)),
        );
        rImg.data[idx] = roughByte;
        rImg.data[idx + 1] = roughByte;
        rImg.data[idx + 2] = roughByte;
        rImg.data[idx + 3] = 255;
      }
      if (aImg) {
        // Darken recessed rib knit valleys gently for tactile depth
        const aoVal = Math.max(0.68, Math.min(1.0, 0.84 + (h - 0.5) * 0.34));
        const aoByte = Math.round(aoVal * 255);
        aImg.data[idx] = aoByte;
        aImg.data[idx + 1] = aoByte;
        aImg.data[idx + 2] = aoByte;
        aImg.data[idx + 3] = 255;
      }
    }
  }

  const normalCanvas = heightFieldToNormalCanvas(height, size, 2.35);
  if (rCtx && rImg) {
    rCtx.putImageData(rImg, 0, 0);
  }
  if (aCtx && aImg) {
    aCtx.putImageData(aImg, 0, 0);
  }

  const aoMap = configureSeamlessTexture(aoCanvas, 4.5, 2.0, maxAnisotropy, false);
  aoMap.channel = 0;

  return {
    normalMap: configureSeamlessTexture(normalCanvas, 4.5, 2.0, maxAnisotropy, false),
    roughnessMap: configureSeamlessTexture(roughCanvas, 4.5, 2.0, maxAnisotropy, false),
    aoMap,
  };
}

export function createRibKnitNormalTexture(maxAnisotropy = 8) {
  return createRibKnitPBRTextures(maxAnisotropy).normalMap;
}

/**
 * Heavyweight 2/1 diagonal woven cotton-twill PBR textures (Normal + Roughness)
 * for relaxed streetwear trousers / workwear chinos.
 */
export function createWovenTwillPBRTextures(maxAnisotropy = 8) {
  const size = 256;
  const height = new Float32Array(size * size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // Classic steep 63-degree 2/1 streetwear twill wale
      const twill = Math.sin(((x * 2 + y) / size) * Math.PI * 2 * 34) * 0.44;
      const warp = Math.cos((x / size) * Math.PI * 2 * 68) * 0.14;
      const weft = Math.sin((y / size) * Math.PI * 2 * 68) * 0.12;
      const weaveGrain = (deterministicHash(x, y, 73) - 0.5) * 0.22;
      const h = 0.5 + (twill + warp + weft + weaveGrain) * 0.34;
      height[y * size + x] = h;

      if (rImg) {
        // Woven cotton twill sits cleanly matte at 0.85 .. 0.95
        const roughByte = Math.max(
          216,
          Math.min(244, Math.round((0.89 + (0.5 - h) * 0.16) * 255)),
        );
        const idx = (y * size + x) * 4;
        rImg.data[idx] = roughByte;
        rImg.data[idx + 1] = roughByte;
        rImg.data[idx + 2] = roughByte;
        rImg.data[idx + 3] = 255;
      }
    }
  }

  const normalCanvas = heightFieldToNormalCanvas(height, size, 1.85);
  if (rCtx && rImg) {
    rCtx.putImageData(rImg, 0, 0);
  }

  return {
    normalMap: configureSeamlessTexture(normalCanvas, 5.0, 5.0, maxAnisotropy, false),
    roughnessMap: configureSeamlessTexture(roughCanvas, 5.0, 5.0, maxAnisotropy, false),
  };
}

export function createTwillNormalTexture(maxAnisotropy = 8) {
  return createWovenTwillPBRTextures(maxAnisotropy).normalMap;
}

/**
 * Subtle fine matte gallery-plaster micro-grain normal map for the mannequin.
 */
export function createAtelierClayNormalTexture(maxAnisotropy = 8) {
  const size = 256;
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const fine = (deterministicHash(x, y, 109) - 0.5) * 0.26;
      const softWave =
        Math.sin((x / size) * Math.PI * 2 * 5) * Math.cos((y / size) * Math.PI * 2 * 5) * 0.08;
      height[y * size + x] = 0.5 + (fine + softWave) * 0.22;
    }
  }

  const canvas = heightFieldToNormalCanvas(height, size, 0.65);
  return configureSeamlessTexture(canvas, 5.0, 5.0, maxAnisotropy, false);
}

/**
 * Grounded soft ambient-occlusion contact shadow aligned beneath the sneakers.
 */
export function createContactShadowTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  const wideGrad = ctx.createRadialGradient(256, 256, 20, 256, 256, 220);
  wideGrad.addColorStop(0, 'rgba(0, 0, 0, 0.48)');
  wideGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  wideGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = wideGrad;
  ctx.fillRect(0, 0, size, size);

  const drawShoeContact = (cx, cy, rotRad) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotRad);
    ctx.scale(0.62, 1.48);
    const g = ctx.createRadialGradient(0, 0, 8, 0, 0, 56);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.45)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawShoeContact(202, 266, -0.09);
  drawShoeContact(310, 266, 0.09);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft studio ground contact shadow positioned beneath a standalone
 * floating 3D garment: a primary elliptical shadow under the waistband/hem plus two soft
 * ambient shadow pools beneath the hanging left and right hoodie wrist cuffs.
 */
export function createFloatingGarmentShadowTexture(withCuffShadows = true) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  // Broad soft ambient studio shadow pool
  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(1.32, 0.72);
  const ambient = ctx.createRadialGradient(0, 0, 18, 0, 0, 190);
  ambient.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
  ambient.addColorStop(0.45, 'rgba(0, 0, 0, 0.28)');
  ambient.addColorStop(0.82, 'rgba(0, 0, 0, 0.07)');
  ambient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = ambient;
  ctx.beginPath();
  ctx.arc(0, 0, 190, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Core floating waistband contact shadow
  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(1.02, 0.56);
  const core = ctx.createRadialGradient(0, 0, 10, 0, 0, 126);
  core.addColorStop(0, 'rgba(0, 0, 0, 0.64)');
  core.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  core.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 126, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle left & right hanging wrist-cuff drop shadows (matches floating hoodie studio reference)
  if (withCuffShadows) {
    for (const cx of [98, 414]) {
      ctx.save();
      ctx.translate(cx, 266);
      ctx.scale(0.86, 0.66);
      const cuff = ctx.createRadialGradient(0, 0, 4, 0, 0, 52);
      cuff.addColorStop(0, 'rgba(0, 0, 0, 0.54)');
      cuff.addColorStop(0.55, 'rgba(0, 0, 0, 0.20)');
      cuff.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = cuff;
      ctx.beginPath();
      ctx.arc(0, 0, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp tiny woven neck label texture ("MAKEIT") tucked inside the back neck seam
 * of the standalone ghost-mannequin T-shirt and Hoodie.
 */
export function createWovenNeckLabelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#14161B';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 240, 112);

  ctx.fillStyle = '#F5F6F3';
  ctx.font = '800 42px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MakeIt', 128, 56);

  ctx.fillStyle = '#9BA2B0';
  ctx.font = '600 18px "Instrument Sans", system-ui, sans-serif';
  ctx.fillText('NEPAL STUDIO', 128, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates dark photography studio topographic wave floor textures
 * matching the MakeIt studio reference: fine undulating contour lines with
 * smooth organic gloss/matte pools catching the overhead circular softbox.
 */
export function createStudioWaveFloorTextures(maxAnisotropy = 8) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx ? cCtx.createImageData(size, size) : null;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / size) * Math.PI * 2;
      // Smooth tileable topographic field (strictly periodic in 2*PI so tiling is seamless!)
      const field =
        Math.sin(nx * 1.0 + Math.cos(ny * 1.0) * 1.45) * 0.55 +
        Math.cos(ny * 2.0 - Math.sin(nx * 2.0) * 0.85) * 0.30 +
        Math.sin((nx + ny) * 1.0) * 0.25;

      // Crisp fine editorial contour lines across matte charcoal floor + smooth dark obsidian pools
      const poolMask = Math.max(0, Math.min(1, (field + 0.30) * 1.55));
      const contourPhase = Math.sin(field * 68.0 + ny * 6.0);
      const ridge = (contourPhase * 0.5 + 0.5) * poolMask;

      const idx = y * size + x;
      height[idx] = 0.45 + ridge * 0.28;

      const p4 = idx * 4;
      if (cImg) {
        // Subtle matte dark charcoal floor matching reference image (never distracting from garment)
        const baseLum = 15 + ridge * 17 + (1 - poolMask) * 4;
        cImg.data[p4] = Math.round(baseLum * 0.96);
        cImg.data[p4 + 1] = Math.round(baseLum * 0.98);
        cImg.data[p4 + 2] = Math.round(baseLum * 1.03);
        cImg.data[p4 + 3] = 255;
      }

      if (rImg) {
        const roughVal = 0.34 + poolMask * 0.48 + (1 - ridge) * 0.06;
        const rb = Math.max(82, Math.min(234, Math.round(roughVal * 255)));
        rImg.data[p4] = rb;
        rImg.data[p4 + 1] = rb;
        rImg.data[p4 + 2] = rb;
        rImg.data[p4 + 3] = 255;
      }
    }
  }

  if (cCtx && cImg) cCtx.putImageData(cImg, 0, 0);
  if (rCtx && rImg) rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = heightFieldToNormalCanvas(height, size, 1.35);

  return {
    map: configureSeamlessTexture(colorCanvas, 2.2, 2.2, maxAnisotropy, true),
    roughnessMap: configureSeamlessTexture(roughCanvas, 2.2, 2.2, maxAnisotropy, false),
    normalMap: configureSeamlessTexture(normalCanvas, 2.2, 2.2, maxAnisotropy, false),
  };
}

/**
 * Generates a softly feathered luminous circular overhead photography softbox light texture.
 */
export function createOverheadSoftboxTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(256, 256, 12, 256, 256, 248);
  g.addColorStop(0.0, 'rgba(252, 253, 255, 1.0)');
  g.addColorStop(0.68, 'rgba(235, 240, 248, 0.96)');
  g.addColorStop(0.84, 'rgba(195, 204, 218, 0.58)');
  g.addColorStop(0.94, 'rgba(110, 120, 138, 0.14)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Smooth dark cyclorama studio backdrop gradient (subtle overhead light falloff down to obsidian floor).
 */
export function createCycBackdropTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#101217');
  g.addColorStop(0.24, '#20242c');
  g.addColorStop(0.55, '#191c23');
  g.addColorStop(0.85, '#101217');
  g.addColorStop(1.0, '#090a0d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tonal vertical jacquard football jersey mesh PBR textures (Normal + Roughness + subtle pinstripe map).
 * Matches the real 2D matchday football jersey packshots with breathable micro-eyelet weave.
 */
export function createJerseyPinstripePBRTextures(maxAnisotropy = 8) {
  const size = 512;
  const height = new Float32Array(size * size);

  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = size;
  mapCanvas.height = size;
  const mCtx = mapCanvas.getContext('2d');
  const mImg = mCtx ? mCtx.createImageData(size, size) : null;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  const stripesPerTile = 8;

  for (let y = 0; y < size; y += 1) {
    const vEye = Math.sin((y / size) * Math.PI * 2 * 140);
    for (let x = 0; x < size; x += 1) {
      const stripePos = ((x / size) * stripesPerTile) % 1.0;
      // Subtle tonal jacquard satin-vs-matte stripe band + fine recessed pinstripe groove
      const inGlossBand = stripePos < 0.48 ? 1.0 : 0.0;
      const groove = stripePos < 0.035 || (stripePos > 0.48 && stripePos < 0.515) ? 1.0 : 0.0;

      const uEye = Math.sin((x / size) * Math.PI * 2 * 128);
      const eyelet = uEye * vEye * 0.28;
      const nap = (deterministicHash(x, y, 67) - 0.5) * 0.14;

      const h = 0.5 + eyelet * 0.24 - groove * 0.26 + inGlossBand * 0.05 + nap * 0.18;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      if (mImg) {
        // Subtle monochrome tonal pinstripe luminance (white-multiplied by material color!)
        const lum = Math.max(
          212,
          Math.min(255, Math.round(244 + inGlossBand * 9 - groove * 24 + nap * 8)),
        );
        mImg.data[idx] = lum;
        mImg.data[idx + 1] = lum;
        mImg.data[idx + 2] = lum;
        mImg.data[idx + 3] = 255;
      }
      if (rImg) {
        // Breathable matte-athletic jersey roughness: 0.78 on satin jacquard stripes, 0.89 on mesh
        const roughVal = 0.88 - inGlossBand * 0.08 + groove * 0.06;
        const rb = Math.max(194, Math.min(244, Math.round(roughVal * 255)));
        rImg.data[idx] = rb;
        rImg.data[idx + 1] = rb;
        rImg.data[idx + 2] = rb;
        rImg.data[idx + 3] = 255;
      }
    }
  }

  const normalCanvas = heightFieldToNormalCanvas(height, size, 1.45);
  if (mCtx && mImg) mCtx.putImageData(mImg, 0, 0);
  if (rCtx && rImg) rCtx.putImageData(rImg, 0, 0);

  return {
    map: configureSeamlessTexture(mapCanvas, 2.2, 2.2, maxAnisotropy, true),
    normalMap: configureSeamlessTexture(normalCanvas, 2.2, 2.2, maxAnisotropy, false),
    roughnessMap: configureSeamlessTexture(roughCanvas, 2.2, 2.2, maxAnisotropy, false),
  };
}

/**
 * Crisp contrast double-stripe ribbed collar/cuff texture for the 3D Football Jersey.
 * Dynamically supports white stripes on dark colorways and charcoal/black stripes on Off-White.
 */
export function createJerseyTrimStripeTexture(
  baseHex = '#17191d',
  stripeHex = '#f2f3f0',
  maxAnisotropy = 8,
) {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Authentic twin athletic rib stripes across the collar/cuff band (along V)
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, Math.round(h * 0.24), w, Math.round(h * 0.14));
  ctx.fillRect(0, Math.round(h * 0.56), w, Math.round(h * 0.14));

  // Subtle vertical rib shading
  for (let x = 0; x < w; x += 4) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(x, 0, 1, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3.0, 1.0);
  tex.anisotropy = Math.max(1, Math.min(16, maxAnisotropy || 8));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Garment-level Ambient Occlusion map (UV1 channel = 1) that darkens creases,
 * under-arm / drop-shoulder seams, collar/hood-base junctions, and waist/cuff joins.
 */
export function createGarmentAmbientOcclusionMap(maxAnisotropy = 8) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Neutral white base (1.0 AO)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  // Bottom hem / waistband gather shadow (v_gl near 0 -> canvas bottom y = size)
  const hemGrad = ctx.createLinearGradient(0, size, 0, size * 0.85);
  hemGrad.addColorStop(0, 'rgba(30, 32, 38, 0.38)');
  hemGrad.addColorStop(0.35, 'rgba(40, 44, 52, 0.16)');
  hemGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = hemGrad;
  ctx.fillRect(0, size * 0.85, size, size * 0.15);

  // Collar / hood-base / sleeve-cuff upper junction shadow (v_gl near 1 -> canvas top y = 0)
  const topGrad = ctx.createLinearGradient(0, 0, 0, size * 0.16);
  topGrad.addColorStop(0, 'rgba(26, 28, 34, 0.42)');
  topGrad.addColorStop(0.4, 'rgba(38, 42, 48, 0.18)');
  topGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, size, size * 0.16);

  // Underarm & side-seam crease occlusion (u around 0.0, 0.5, 1.0 in mid-upper band)
  const sideZones = [0, size * 0.5, size];
  for (const sx of sideZones) {
    const armPitGrad = ctx.createRadialGradient(
      sx,
      size * 0.30,
      size * 0.01,
      sx,
      size * 0.30,
      size * 0.20,
    );
    armPitGrad.addColorStop(0, 'rgba(22, 24, 30, 0.46)');
    armPitGrad.addColorStop(0.5, 'rgba(32, 35, 42, 0.20)');
    armPitGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = armPitGrad;
    ctx.fillRect(Math.max(0, sx - size * 0.22), size * 0.10, size * 0.44, size * 0.42);
  }

  // Subtle vertical drape crease occlusion columns along lower torso / sleeves
  for (let i = 0; i < 6; i += 1) {
    const cx = size * (0.12 + i * 0.155);
    const colGrad = ctx.createLinearGradient(cx - size * 0.035, 0, cx + size * 0.035, 0);
    colGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    colGrad.addColorStop(0.5, 'rgba(38, 42, 48, 0.11)');
    colGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = colGrad;
    ctx.fillRect(cx - size * 0.035, size * 0.14, size * 0.07, size * 0.78);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.max(1, Math.min(16, maxAnisotropy || 8));
  tex.colorSpace = THREE.NoColorSpace;
  tex.channel = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Braided woven cotton drawstring PBR textures (Normal + Roughness).
 */
export function createBraidedCordPBRTextures(maxAnisotropy = 8) {
  const size = 256;
  const height = new Float32Array(size * size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  for (let y = 0; y < size; y += 1) {
    const ny = y / size;
    for (let x = 0; x < size; x += 1) {
      const nx = x / size;
      const diagA = Math.sin((nx * 14 + ny * 26) * Math.PI * 2);
      const diagB = Math.sin((nx * 14 - ny * 26) * Math.PI * 2);
      const braid = (diagA + diagB) * 0.36;
      const nap = (deterministicHash(x, y, 73) - 0.5) * 0.18;
      const h = Math.max(0, Math.min(1, 0.5 + (braid + nap) * 0.42));
      height[y * size + x] = h;

      if (rImg) {
        const roughByte = Math.max(
          218,
          Math.min(242, Math.round((0.89 + (0.5 - h) * 0.12) * 255)),
        );
        const idx = (y * size + x) * 4;
        rImg.data[idx] = roughByte;
        rImg.data[idx + 1] = roughByte;
        rImg.data[idx + 2] = roughByte;
        rImg.data[idx + 3] = 255;
      }
    }
  }

  const normalCanvas = heightFieldToNormalCanvas(height, size, 1.85);
  if (rCtx && rImg) {
    rCtx.putImageData(rImg, 0, 0);
  }

  return {
    normalMap: configureSeamlessTexture(normalCanvas, 2.0, 14.0, maxAnisotropy, false),
    roughnessMap: configureSeamlessTexture(roughCanvas, 2.0, 14.0, maxAnisotropy, false),
  };
}

/**
 * Generates a soft photography studio IBL environment cubemap via PMREMGenerator:
 * warm overhead softbox, cool fill softbox, subtle rim strips, and charcoal cyclorama.
 */
export function createSoftStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x13151a);

  const boxGeo = new THREE.PlaneGeometry(1, 1);

  const addPanel = (color, intensity, pos, rot, scale) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.scale.set(scale[0], scale[1], 1);
    envScene.add(mesh);
  };

  // Large warm overhead studio softbox
  addPanel(0xfff4e6, 2.8, [-1.2, 6.0, 2.0], [Math.PI / 2, 0, 0], [8.5, 6.5]);
  // Soft cool fill bank (camera right)
  addPanel(0xdbe7fa, 1.35, [6.2, 2.2, 2.5], [0, -Math.PI / 2, 0], [7.0, 5.5]);
  // Subtle neutral-warm bounce (lower front)
  addPanel(0xe5dfd5, 0.55, [0, -4.5, 2.5], [-Math.PI / 2, 0, 0], [10.0, 8.0]);
  // Back-left cool rim strip
  addPanel(0xc8daf6, 2.1, [-4.8, 3.4, -4.8], [0, Math.PI / 4, 0], [3.6, 6.0]);
  // Back-right subtle warm-neutral rim strip
  addPanel(0xf3ece2, 1.65, [4.8, 3.0, -4.8], [0, -Math.PI / 4, 0], [3.2, 5.5]);

  const envRT = pmrem.fromScene(envScene, 0.045);

  boxGeo.dispose();
  envScene.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      obj.material.dispose();
    }
  });

  return { envRT, pmrem };
}
