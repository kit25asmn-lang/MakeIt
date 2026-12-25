import * as THREE from 'three';

/**
 * Reusable Vanilla Three.js (r150+) utilities following the project's three-js skill:
 * - Complete recursive GPU disposal (geometries, materials, all texture slots)
 * - Custom GLSL ShaderMaterial for the 3D perspective studio cyclorama floor
 * - Procedural beechwood grain albedo & normal textures for the 3D embroidery hoop
 */

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'bumpMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'envMap',
];

function disposeMaterial(mat) {
  if (!mat) return;
  for (const slot of TEXTURE_SLOTS) {
    if (mat[slot] && typeof mat[slot].dispose === 'function') {
      mat[slot].dispose();
    }
  }
  if (typeof mat.dispose === 'function') {
    mat.dispose();
  }
}

/**
 * Recursively disposes every geometry, material, and bound texture in a Three.js scene/group.
 */
export function disposeObject3D(root) {
  if (!root) return;
  root.traverse((child) => {
    if (child.geometry && typeof child.geometry.dispose === 'function') {
      child.geometry.dispose();
    }
    if (child.material) {
      if (Array.isArray(child.material)) {
        child.material.forEach(disposeMaterial);
      } else {
        disposeMaterial(child.material);
      }
    }
  });
}

/**
 * Custom GLSL ShaderMaterial rendering a perspective 3D architectural studio floor
 * beneath the mannequin turntable: crisp metric grid lines, soft central studio key-light
 * pool, subtle Thread Cobalt accent ring, and smooth alpha distance fade.
 */
export function createStudioFloorShaderMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uAccentColor: { value: new THREE.Color('#1F4BFF') },
      uGridColor: { value: new THREE.Color('#303645') },
      uFloorGlow: { value: new THREE.Color('#1A1E29') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uAccentColor;
      uniform vec3 uGridColor;
      uniform vec3 uFloorGlow;
      varying vec3 vWorldPos;

      float gridLine(vec2 coord, float stepSize, float thickness) {
        vec2 p = coord / stepSize;
        vec2 grid = abs(fract(p - 0.5) - 0.5) / max(fwidth(p), vec2(0.0001));
        float line = min(grid.x, grid.y);
        return 1.0 - smoothstep(0.0, thickness, line);
      }

      void main() {
        float dist = length(vWorldPos.xz);
        float outerFade = 1.0 - smoothstep(1.3, 4.4, dist);
        float innerCut = smoothstep(0.68, 0.80, dist);

        // Dual-scale architectural studio drafting grid (0.25m minor, 1.0m major)
        float minorG = gridLine(vWorldPos.xz, 0.25, 1.15) * 0.28;
        float majorG = gridLine(vWorldPos.xz, 1.0, 1.35) * 0.55;
        float grid = max(minorG, majorG);

        // Subtle animated studio halo pulse around the turntable base
        float ring = exp(-pow((dist - 0.86) / 0.045, 2.0)) * (0.28 + 0.06 * sin(uTime * 1.4));
        float floorSpot = exp(-dist * dist * 0.55) * 0.55;

        vec3 col = uFloorGlow * floorSpot + uGridColor * grid + uAccentColor * ring;
        float alpha = clamp((floorSpot * 0.5 + grid * 0.65 + ring) * outerFade * innerCut, 0.0, 0.92);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Generates warm procedural beechwood/bamboo grain albedo & tangent-space normal maps
 * for the 3D embroidery hoop in the Hero section.
 */
export function createWoodGrainTextures(maxAnisotropy = 8) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d');

  const height = new Float32Array(size * size);
  const cImg = cCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    const ny = y / size;
    for (let x = 0; x < size; x += 1) {
      const nx = x / size;
      const ring =
        Math.sin((ny * 26 + Math.sin(nx * Math.PI * 2 * 2) * 0.85) * Math.PI * 2) * 0.5 + 0.5;
      const fineFiber = Math.sin(ny * Math.PI * 2 * 78 + nx * 12) * 0.12;
      const h = ring * 0.72 + fineFiber;
      height[y * size + x] = h;

      // Natural warm studio beechwood tone (#C5A577 -> #DFC59D)
      const r = Math.max(0, Math.min(255, Math.round(188 + h * 38)));
      const g = Math.max(0, Math.min(255, Math.round(154 + h * 34)));
      const b = Math.max(0, Math.min(255, Math.round(108 + h * 28)));
      const i = (y * size + x) * 4;
      cImg.data[i] = r;
      cImg.data[i + 1] = g;
      cImg.data[i + 2] = b;
      cImg.data[i + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);

  const nImg = nCtx.createImageData(size, size);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 1.4;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      nImg.data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nImg.data[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nImg.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nImg.data[i + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.max(1, maxAnisotropy);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(3, 1);
  normalMap.anisotropy = Math.max(1, maxAnisotropy);

  return { map, normalMap };
}
