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
  const size = 512;
  const height = new Float32Array(size * size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  const waleCols = 104;
  const courseRows = 136;

  for (let y = 0; y < size; y += 1) {
    const v = (y / size) * courseRows;
    const rowPhase = Math.sin(v * Math.PI * 2);
    // Subtle organic brushed-cotton slub banding (never blocky)
    const slub =
      Math.sin((y / size) * Math.PI * 2 * 9 + 0.4) * 0.07 +
      Math.sin((y / size) * Math.PI * 2 * 23 + 1.9) * 0.04;

    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * waleCols;
      const cellX = u - Math.floor(u);
      const chevron = cellX < 0.5 ? cellX * 1.4 : (1.0 - cellX) * 1.4;
      const loopRidge = Math.sin((v + chevron) * Math.PI * 2) * 0.38;
      const waleGroove = Math.cos(u * Math.PI * 2) * 0.32;
      const softNap = (deterministicHash(x, y, 17) - 0.5) * 0.28;
      const crossGrain =
        Math.sin((x / size) * Math.PI * 2 * 13 + (y / size) * Math.PI * 2 * 5) * 0.05;

      const h = 0.5 + (loopRidge + waleGroove + softNap + rowPhase * 0.09 + slub + crossGrain) * 0.34;
      height[y * size + x] = h;

      if (rImg) {
        // Matte combed cotton roughness: 0.88 .. 0.97
        const roughByte = Math.max(
          224,
          Math.min(248, Math.round((0.92 + (0.5 - h) * 0.14 + softNap * 0.05) * 255)),
        );
        const idx = (y * size + x) * 4;
        rImg.data[idx] = roughByte;
        rImg.data[idx + 1] = roughByte;
        rImg.data[idx + 2] = roughByte;
        rImg.data[idx + 3] = 255;
      }
    }
  }

  const normalCanvas = heightFieldToNormalCanvas(height, size, 1.55);
  if (rCtx && rImg) {
    rCtx.putImageData(rImg, 0, 0);
  }

  return {
    normalMap: configureSeamlessTexture(normalCanvas, 3.6, 3.6, maxAnisotropy, false),
    roughnessMap: configureSeamlessTexture(roughCanvas, 3.6, 3.6, maxAnisotropy, false),
  };
}

/**
 * 2x2 vertical rib-knit PBR textures (Normal + Roughness) for hoodie cuffs,
 * elastic waistband, and heavyweight crew collar.
 */
export function createRibKnitPBRTextures(maxAnisotropy = 8) {
  const size = 256;
  const height = new Float32Array(size * size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  for (let y = 0; y < size; y += 1) {
    const course = Math.sin((y / size) * Math.PI * 2 * 56) * 0.14;
    for (let x = 0; x < size; x += 1) {
      // Crisp 2x2 alternating raised/recessed vertical ribs
      const rib = Math.sin((x / size) * Math.PI * 2 * 30) * 0.62;
      const ribHarmonic = Math.sin((x / size) * Math.PI * 2 * 60) * 0.12;
      const nap = (deterministicHash(x, y, 41) - 0.5) * 0.18;
      const h = 0.5 + (rib + ribHarmonic + course + nap) * 0.38;
      height[y * size + x] = h;

      if (rImg) {
        // Recessed rib valleys read slightly rougher/darker; crests subtly softer
        const roughByte = Math.max(
          226,
          Math.min(250, Math.round((0.93 + (0.5 - h) * 0.15) * 255)),
        );
        const idx = (y * size + x) * 4;
        rImg.data[idx] = roughByte;
        rImg.data[idx + 1] = roughByte;
        rImg.data[idx + 2] = roughByte;
        rImg.data[idx + 3] = 255;
      }
    }
  }

  const normalCanvas = heightFieldToNormalCanvas(height, size, 2.55);
  if (rCtx && rImg) {
    rCtx.putImageData(rImg, 0, 0);
  }

  return {
    normalMap: configureSeamlessTexture(normalCanvas, 4.5, 2.0, maxAnisotropy, false),
    roughnessMap: configureSeamlessTexture(roughCanvas, 4.5, 2.0, maxAnisotropy, false),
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
 * Generates a soft elliptical studio ground shadow positioned beneath a standalone
 * floating 3D T-shirt or Hoodie on the minimal studio turntable pedestal.
 */
export function createFloatingGarmentShadowTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(1.18, 0.78);
  const grad = ctx.createRadialGradient(0, 0, 14, 0, 0, 185);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.30)');
  grad.addColorStop(0.8, 'rgba(0, 0, 0, 0.08)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 185, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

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
