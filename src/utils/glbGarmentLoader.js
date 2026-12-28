import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';

/**
 * Production GLB Garment Loader & 5-Zone Decal Projector.
 * Follows the product-configurator (3 JS.md) & three-js skill contracts:
 *  - Supports standard, Draco-compressed, and Meshopt-compressed .glb garments
 *  - Builds a material-name Map (Fabric, Ribbing, Drawstring, Hardware, Inner)
 *    instead of fragile mesh indices
 *  - Exposes KHR_materials_variants when authored in Blender/CLO3D/Marvelous Designer
 *  - Projects crisp, non-clipping 3D DecalGeometry embroidery across Front Left,
 *    Front Center, Back, Left Sleeve, and Right Sleeve with live size/position/rotation
 */

const FABRIC_KEYWORDS = ['fabric', 'body', 'fleece', 'cotton', 'cloth', 'hoodie', 'tshirt', 'shirt', 'jersey', 'torso', 'sleeve', 'hood', 'pocket'];
const RIB_KEYWORDS = ['rib', 'cuff', 'waist', 'hem', 'collar', 'band'];
const CORD_KEYWORDS = ['cord', 'drawstring', 'string', 'lace', 'rope'];
const METAL_KEYWORDS = ['metal', 'hardware', 'grommet', 'aglet', 'eyelet', 'zip', 'tip'];
const INNER_KEYWORDS = ['inner', 'lining', 'interior', 'inside', 'shadow'];

let sharedLoader = null;

function getGltfLoader() {
  if (sharedLoader) return sharedLoader;
  const loader = new GLTFLoader();
  try {
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    loader.setDRACOLoader(draco);
  } catch {
    // Draco optional if model is uncompressed or meshopt-encoded
  }
  try {
    loader.setMeshoptDecoder(MeshoptDecoder);
  } catch {
    // Meshopt optional
  }
  sharedLoader = loader;
  return loader;
}

function matchesAny(name, keywords) {
  const lower = String(name || '').toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

/**
 * Loads optional manifest from /models/manifest.json without causing 404 noise.
 */
export async function fetchGlbManifest() {
  try {
    const res = await fetch('/models/manifest.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/**
 * Loads a UV-mapped .glb garment, normalizes its floating studio scale & pivot,
 * builds a material-name Map, and prepares raycast target meshes for 3D decals.
 */
export async function loadGlbGarment(url, { garmentType = 'hoodie', cottonPBR = null, ribPBR = null } = {}) {
  const loader = getGltfLoader();
  const gltf = await loader.loadAsync(url);

  const wrapper = new THREE.Group();
  const modelRoot = gltf.scene || gltf.scenes?.[0];
  if (!modelRoot) {
    throw new Error('GLB file contains no 3D scene.');
  }
  wrapper.add(modelRoot);

  // Measure raw bounds and normalize cleanly into our floating studio proportions
  modelRoot.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(modelRoot);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const targetHeight = garmentType === 'hoodie' ? 0.90 : 0.68;
  const maxSpan = Math.max(0.001, rawSize.y, rawSize.x * 0.85);
  const scaleFactor = targetHeight / maxSpan;

  modelRoot.scale.setScalar(scaleFactor);
  modelRoot.position.set(
    -rawCenter.x * scaleFactor,
    -rawBox.min.y * scaleFactor,
    -rawCenter.z * scaleFactor,
  );
  wrapper.updateMatrixWorld(true);

  // Build name -> Set<Material> contract map (3 JS.md) + collect target meshes
  const materialsByName = new Map();
  const fabricMaterials = new Set();
  const ribMaterials = new Set();
  const cordMaterials = new Set();
  const metalMaterials = new Set();
  const innerMaterials = new Set();
  const meshes = [];
  const warnings = [];

  modelRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    meshes.push(obj);

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      const matName = mat.name || obj.name || 'UnnamedMaterial';
      if (!materialsByName.has(matName)) {
        materialsByName.set(matName, new Set());
      }
      materialsByName.get(matName).add(mat);

      // Classify material role by agreed artist name contract
      const combinedName = `${matName} ${obj.name || ''}`;
      if (matchesAny(combinedName, INNER_KEYWORDS)) {
        innerMaterials.add(mat);
      } else if (matchesAny(combinedName, METAL_KEYWORDS)) {
        metalMaterials.add(mat);
      } else if (matchesAny(combinedName, CORD_KEYWORDS)) {
        cordMaterials.add(mat);
      } else if (matchesAny(combinedName, RIB_KEYWORDS)) {
        ribMaterials.add(mat);
        if (ribPBR && !mat.normalMap && mat.isMeshStandardMaterial) {
          mat.normalMap = ribPBR.normalMap;
          mat.normalScale = new THREE.Vector2(0.7, 0.7);
          if (ribPBR.roughnessMap && !mat.roughnessMap) {
            mat.roughnessMap = ribPBR.roughnessMap;
          }
          if (ribPBR.aoMap && !mat.aoMap) {
            mat.aoMap = ribPBR.aoMap;
            mat.aoMapIntensity = 0.52;
          }
          mat.roughness = Math.max(0.88, mat.roughness ?? 0.92);
          mat.metalness = 0.0;
          if (mat.isMeshPhysicalMaterial) {
            mat.sheen = 0.34;
            mat.sheenRoughness = 0.78;
          }
          mat.needsUpdate = true;
        }
      } else if (matchesAny(combinedName, FABRIC_KEYWORDS)) {
        fabricMaterials.add(mat);
        if (cottonPBR && !mat.normalMap && mat.isMeshStandardMaterial) {
          mat.normalMap = cottonPBR.normalMap;
          mat.normalScale = new THREE.Vector2(0.46, 0.46);
          if (cottonPBR.bumpMap && !mat.bumpMap) {
            mat.bumpMap = cottonPBR.bumpMap;
            mat.bumpScale = 0.0045;
          }
          if (cottonPBR.roughnessMap && !mat.roughnessMap) {
            mat.roughnessMap = cottonPBR.roughnessMap;
          }
          mat.roughness = Math.max(0.88, mat.roughness ?? 0.91);
          mat.metalness = 0.0;
          if (mat.isMeshPhysicalMaterial) {
            mat.sheen = 0.42;
            mat.sheenRoughness = 0.74;
          }
          mat.needsUpdate = true;
        }
      }
    }
  });

  // Fallback: if artist used custom material names (e.g. "Material.001"), bind all non-metal materials as fabric
  if (fabricMaterials.size === 0) {
    warnings.push('No material named "Fabric" found; applying color tint to primary mesh materials.');
    for (const matSet of materialsByName.values()) {
      for (const m of matSet) {
        if (!metalMaterials.has(m) && !innerMaterials.has(m) && !cordMaterials.has(m)) {
          fabricMaterials.add(m);
          if (cottonPBR && !m.normalMap && m.isMeshStandardMaterial) {
            m.normalMap = cottonPBR.normalMap;
            m.normalScale = new THREE.Vector2(0.45, 0.45);
            m.roughness = Math.max(0.86, m.roughness ?? 0.91);
            m.metalness = 0.0;
            m.needsUpdate = true;
          }
        }
      }
    }
  }

  // Detect optional KHR_materials_variants extension (3 JS.md)
  const variantsExt = gltf.userData?.gltfExtensions?.KHR_materials_variants;
  const variantNames = Array.isArray(variantsExt?.variants)
    ? variantsExt.variants.map((v, idx) => ({ index: idx, name: v.name || `Variant ${idx + 1}` }))
    : [];

  // Recompute normalized local bounding box (origin at hem y = 0)
  const normBox = new THREE.Box3().setFromObject(wrapper);
  const normSize = new THREE.Vector3();
  const normCenter = new THREE.Vector3();
  normBox.getSize(normSize);
  normBox.getCenter(normCenter);

  return {
    root: wrapper,
    gltf,
    meshes,
    materialsByName,
    fabricMaterials,
    ribMaterials,
    cordMaterials,
    metalMaterials,
    innerMaterials,
    variantNames,
    warnings,
    bounds: {
      box: normBox,
      size: normSize,
      center: normCenter,
    },
  };
}

/**
 * Tints an imported GLB garment cleanly by agreed material contract.
 */
export function tintGlbGarment(loaded, color) {
  if (!loaded || !color) return;
  for (const mat of loaded.fabricMaterials) {
    if (mat.color) mat.color.set(color.hex);
  }
  for (const mat of loaded.ribMaterials) {
    if (mat.color) mat.color.set(color.shadeHex || color.hex);
  }
  for (const mat of loaded.cordMaterials) {
    if (mat.color) mat.color.set(color.isDark ? '#D9DCD6' : '#3A3E46');
  }
  for (const mat of loaded.innerMaterials) {
    if (mat.color) mat.color.set(color.hex).multiplyScalar(0.35);
  }
}

/**
 * Applies a KHR_materials_variants index if present on the GLB (3 JS.md pattern).
 */
export async function applyGlbVariant(loaded, variantIndex) {
  const parser = loaded?.gltf?.parser;
  if (!parser) return false;
  let applied = false;
  for (const mesh of loaded.meshes) {
    const ext = mesh.userData?.gltfExtensions?.KHR_materials_variants;
    if (!ext?.mappings) continue;
    if (!mesh.userData.originalMaterial) {
      mesh.userData.originalMaterial = mesh.material;
    }
    const mapping = ext.mappings.find((m) => Array.isArray(m.variants) && m.variants.includes(variantIndex));
    if (mapping) {
      mesh.material = await parser.getDependency('material', mapping.material);
      if (typeof parser.assignFinalMaterial === 'function') {
        parser.assignFinalMaterial(mesh);
      }
      applied = true;
    } else if (mesh.userData.originalMaterial) {
      mesh.material = mesh.userData.originalMaterial;
    }
  }
  return applied;
}

/**
 * Projects a live 3D DecalGeometry directly onto an imported UV-mapped GLB garment
 * across Front Left Chest, Front Center Chest, Back Print, Left Sleeve, and Right Sleeve.
 */
export function buildGlbZoneDecal(loaded, placementId, transform = {}, material = null) {
  if (!loaded || !loaded.meshes?.length) return null;
  loaded.root.updateMatrixWorld(true);

  const { size, box } = loaded.bounds;
  const h = Math.max(0.4, size.y);
  const w = Math.max(0.3, size.x);
  const d = Math.max(0.15, size.z);

  const scale = Math.max(0.45, Math.min(1.75, Number(transform.scale ?? 1.0)));
  const offsetX = Math.max(-0.08, Math.min(0.08, Number(transform.offsetX ?? 0)));
  const offsetY = Math.max(-0.10, Math.min(0.10, Number(transform.offsetY ?? 0)));
  const rotRad = ((Number(transform.rotation ?? 0) || 0) * Math.PI) / 180;

  let origin;
  let dir;
  let baseWidthM;

  if (placementId === 'left-chest') {
    origin = new THREE.Vector3(w * 0.14 + offsetX, box.min.y + h * 0.57 + offsetY, box.max.z + 0.5);
    dir = new THREE.Vector3(0, 0, -1);
    baseWidthM = w * 0.145;
  } else if (placementId === 'center-chest') {
    origin = new THREE.Vector3(offsetX, box.min.y + h * 0.49 + offsetY, box.max.z + 0.5);
    dir = new THREE.Vector3(0, 0, -1);
    baseWidthM = w * 0.28;
  } else if (placementId === 'back-print') {
    origin = new THREE.Vector3(-offsetX, box.min.y + h * 0.50 + offsetY, box.min.z - 0.5);
    dir = new THREE.Vector3(0, 0, 1);
    baseWidthM = w * 0.36;
  } else if (placementId === 'left-sleeve') {
    origin = new THREE.Vector3(box.max.x + 0.5, box.min.y + h * 0.52 + offsetY, offsetX);
    dir = new THREE.Vector3(-1, 0, 0);
    baseWidthM = d * 0.36;
  } else if (placementId === 'right-sleeve') {
    origin = new THREE.Vector3(box.min.x - 0.5, box.min.y + h * 0.52 + offsetY, -offsetX);
    dir = new THREE.Vector3(1, 0, 0);
    baseWidthM = d * 0.36;
  } else {
    return null;
  }

  // Transform ray into world space of loaded.root and raycast strictly against outer fabric meshes
  // (excluding drawstrings, metal aglets/grommets, and inner cavity liners)
  const decalTargets = loaded.meshes.filter((mesh) => {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    return mats.some(
      (m) =>
        m &&
        !loaded.cordMaterials.has(m) &&
        !loaded.metalMaterials.has(m) &&
        !loaded.innerMaterials.has(m),
    );
  });
  const targetCandidates = decalTargets.length > 0 ? decalTargets : loaded.meshes;

  const invWorld = loaded.root.matrixWorld.clone().invert();
  const worldOrigin = origin.clone().applyMatrix4(loaded.root.matrixWorld);
  const worldDir = dir.clone().transformDirection(loaded.root.matrixWorld).normalize();

  const raycaster = new THREE.Raycaster(worldOrigin, worldDir, 0.01, 2.5);
  const hits = raycaster.intersectObjects(targetCandidates, false);
  const hit = hits[0];
  if (!hit || !hit.object || !hit.face) return null;

  const targetMesh = hit.object;
  const hitPosWorld = hit.point.clone();
  const normalWorld = hit.face.normal
    .clone()
    .transformDirection(targetMesh.matrixWorld)
    .normalize();

  // Compute orientation facing outward along hit surface normal + user rotation
  const dummy = new THREE.Object3D();
  dummy.position.copy(hitPosWorld);
  dummy.lookAt(hitPosWorld.clone().add(normalWorld));
  dummy.rotateZ(rotRad);
  const orientationWorld = dummy.rotation.clone();

  const decalWidth = Math.max(0.04, Math.min(0.32, baseWidthM * scale));
  const decalSize = new THREE.Vector3(decalWidth, decalWidth, Math.max(0.10, d * 0.45));

  try {
    const geo = new DecalGeometry(targetMesh, hitPosWorld, orientationWorld, decalSize);
    // Bring geometry back into loaded.root local coordinates so parent scaling/floating moves it cleanly
    geo.applyMatrix4(invWorld);
    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = 3;
    mesh.userData = { slotKey: placementId };
    return mesh;
  } catch {
    return null;
  }
}
