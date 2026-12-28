import { useState, useEffect, useRef, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  RotateCw,
  Check,
  ZoomIn,
  Maximize2,
  Upload,
  RotateCcw,
  ShoppingBag,
  Search,
  Plus,
  X,
  Box,
  SlidersHorizontal,
  Ruler,
  Bookmark,
  User,
  Eye,
  Layers,
  Sparkles,
  ArrowDown,
} from 'lucide-react';
import { StudioSlider } from './StudioSlider';
import { useStore, DEFAULT_SLOT_TRANSFORM } from '../context/StoreContext';
import { COLORS, GARMENT_LIST, SIZES, formatNPR } from '../data/garments';
import { DESIGN_CATEGORIES } from '../data/designs';
import { calculateFit, cmToFeetInches } from '../utils/fitCalculator';
import {
  buildOversizedTeeGroup,
  buildHeavyweightHoodieGroup,
  buildFootballJerseyGroup,
  buildConformalPatchGeometry,
} from '../utils/garment3dBuilder';
import {
  createHeavyCottonPBRTextures,
  createRibKnitPBRTextures,
  createJerseyPinstripePBRTextures,
  createJerseyTrimStripeTexture,
  createFloatingGarmentShadowTexture,
  createWovenNeckLabelTexture,
  createGarmentAmbientOcclusionMap,
  createBraidedCordPBRTextures,
  createSoftStudioEnvironment,
} from '../utils/studioMaterials3d';
import { buildRaisedEmbroideryMaps } from '../utils/embroideryTexture3d';
import {
  fetchGlbManifest,
  loadGlbGarment,
  tintGlbGarment,
  applyGlbVariant,
  buildGlbZoneDecal,
} from '../utils/glbGarmentLoader';
import { disposeObject3D } from '../utils/threeHelpers';
import { EmbroideryArtwork } from './EmbroideryArtwork';

// Clean charcoal studio camera presets matching the floating hoodie editorial reference
const VIEW_PRESETS = [
  { id: 'front', label: 'Front', azimuth: 0, polar: Math.PI * 0.482, dist: 1.84, targetY: 0.56 },
  { id: 'three-quarter', label: '3/4', azimuth: 0.38, polar: Math.PI * 0.472, dist: 1.88, targetY: 0.56 },
  { id: 'back', label: 'Back', azimuth: Math.PI, polar: Math.PI * 0.482, dist: 1.84, targetY: 0.56 },
  { id: 'left-sleeve', label: 'L Sleeve', azimuth: Math.PI * 0.48, polar: Math.PI * 0.482, dist: 1.64, targetY: 0.54 },
  { id: 'right-sleeve', label: 'R Sleeve', azimuth: -Math.PI * 0.48, polar: Math.PI * 0.482, dist: 1.64, targetY: 0.54 },
];

const SLOT_CAMERA_MAP = {
  'left-chest': 'front',
  'center-chest': 'front',
  'back-print': 'back',
  'left-sleeve': 'left-sleeve',
  'right-sleeve': 'right-sleeve',
};

const STITCH_ZOOM_TARGETS = {
  'left-chest': { azimuth: 0.16, polar: Math.PI * 0.482, dist: 0.92, targetY: 0.625, label: 'Left chest' },
  'center-chest': { azimuth: 0.0, polar: Math.PI * 0.482, dist: 0.98, targetY: 0.550, label: 'Center chest' },
  'back-print': { azimuth: Math.PI, polar: Math.PI * 0.482, dist: 1.02, targetY: 0.525, label: 'Back print' },
  'left-sleeve': { azimuth: Math.PI * 0.5, polar: Math.PI * 0.482, dist: 0.94, targetY: 0.545, label: 'Left sleeve' },
  'right-sleeve': { azimuth: -Math.PI * 0.5, polar: Math.PI * 0.482, dist: 0.94, targetY: 0.545, label: 'Right sleeve' },
};

const EMBROIDERY_SLOTS = ['left-chest', 'center-chest', 'back-print', 'left-sleeve', 'right-sleeve'];
const GARMENT_BASE_HEM_Y = 0.792;
const FLOAT_ELEVATION_Y = 0.135;

function computeGarmentScaleTarget(heightCm, weightKg, activeSize) {
  const heightRatio = Math.max(0, Math.min(1, (heightCm - 150) / 48));
  const weightRatio = Math.max(0, Math.min(1, (weightKg - 42) / 73));
  const sizeIdx = Math.max(0, SIZES.indexOf(activeSize));
  const sizeOffset = sizeIdx - 1;

  const scaleX = Math.max(
    0.82,
    Math.min(1.26, 0.86 + weightRatio * 0.28 + heightRatio * 0.04 + sizeOffset * 0.048),
  );
  const scaleY = Math.max(
    0.84,
    Math.min(1.22, 0.88 + heightRatio * 0.24 + weightRatio * 0.03 + sizeOffset * 0.040),
  );
  const scaleZ = Math.max(
    0.85,
    Math.min(1.22, 0.88 + weightRatio * 0.24 + sizeOffset * 0.040),
  );

  return { scaleX, scaleY, scaleZ };
}

/**
 * Dark Photography Studio 3D Garment Stage:
 * - Curved obsidian cyclorama backdrop + glowing circular overhead softbox skylight
 * - Dark topographic wave studio floor with organic matte/gloss reflections + soft shadow
 * - Sculpted floating Hoodie (upright hollow hood) & Oversized T-Shirt OR imported UV-mapped .GLB
 * - 5-zone conformal & DecalGeometry embroidery (Front Left, Front Center, Back, L Sleeve, R Sleeve)
 * - Live Size, Position (X/Y), Rotation, NeutralToneMapping color fidelity & Raycaster inspect
 */
function ThreeStudioStage({
  fit,
  heightCm,
  weightKg,
  garmentId,
  color,
  activeEmbroiderySlots,
  cameraPreset,
  presetTrigger,
  autoSpin,
  customGlbUrl,
  customGlbName,
  selectedGlbVariant,
  onGlbMetaChange,
  onGlbError,
  onUserInteract,
  onInspectSlot,
  onResetFullView,
  touchRotateUnlocked = true,
}) {
  const containerRef = useRef(null);
  const [webglReady, setWebglReady] = useState(true);
  const [sceneReady, setSceneReady] = useState(false);
  const [hoveredPatch, setHoveredPatch] = useState(null);
  const [zoomedSlot, setZoomedSlot] = useState(null);
  const [glbLoading, setGlbLoading] = useState(false);

  const slotsMetaRef = useRef(new Map());
  useEffect(() => {
    const m = new Map();
    for (const s of activeEmbroiderySlots) {
      m.set(s.placement.id, {
        placementName: s.placement.name,
        designName: s.design.name,
      });
    }
    slotsMetaRef.current = m;
  }, [activeEmbroiderySlots]);

  const sceneRef = useRef({
    renderer: null,
    camera: null,
    controls: null,
    maxAnisotropy: 8,
    garmentFloatGroup: null,
    garmentScaleGroup: null,
    contactShadowMesh: null,
    hoodieShadowTex: null,
    teeShadowTex: null,
    tshirtGroup: null,
    hoodieGroup: null,
    jerseyGroup: null,
    glbContainer: null,
    activeGlb: null,
    glbDecalMeshes: {},
    glbDecalKeys: {},
    cottonPBR: null,
    ribPBR: null,
    patchMeshes: { tshirt: {}, hoodie: {}, jersey: {} },
    patchGeomKeys: { tshirt: {}, hoodie: {}, jersey: {} },
    patchMats: null,
    fabricMat: null,
    ribMat: null,
    jerseyFabricMat: null,
    jerseyTrimMat: null,
    jerseyTrimTextures: null,
    stitchMat: null,
    innerLinerMat: null,
    cordMat: null,
    textureCache: new Map(),
    targetScale: new THREE.Vector3(1, 1, 1),
    cameraAnim: null,
    visible: true,
    zoomedSlot: null,
    pointerDownPos: { x: 0, y: 0 },
  });

  useEffect(() => {
    sceneRef.current.zoomedSlot = zoomedSlot;
  }, [zoomedSlot]);

  const animateCameraTo = (preset) => {
    const st = sceneRef.current;
    if (!st.camera || !st.controls || !preset) return;
    const offset = st.camera.position.clone().sub(st.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);

    let dTheta = preset.azimuth - sph.theta;
    while (dTheta > Math.PI) dTheta -= Math.PI * 2;
    while (dTheta < -Math.PI) dTheta += Math.PI * 2;

    st.cameraAnim = {
      targetTheta: sph.theta + dTheta,
      targetPhi: preset.polar,
      targetRadius: preset.dist,
      targetY: preset.targetY ?? 0.56,
    };
  };

  useEffect(() => {
    if (!cameraPreset) return;
    setZoomedSlot(null);
    animateCameraTo(cameraPreset);
  }, [cameraPreset, presetTrigger]);

  useEffect(() => {
    const controls = sceneRef.current.controls;
    if (!controls) return;
    controls.autoRotate = Boolean(autoSpin);
    if (autoSpin) {
      sceneRef.current.cameraAnim = null;
      setZoomedSlot(null);
    }
  }, [autoSpin]);

  // Initialize dark cyclorama photography studio, overhead circular softbox, wave floor & garments
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglReady(false);
      return undefined;
    }

    if (!renderer || !renderer.getContext()) {
      setWebglReady(false);
      return undefined;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 560;
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy() || 8;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Soft photography studio HDRI-like environment (warm overhead, cool fill, rim strips)
    const { envRT, pmrem } = createSoftStudioEnvironment(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.52;

    // 35 deg editorial lens framing the floating garment and soft floor shadow without distortion
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.08, 24);
    camera.position.set(0.0, 0.62, 1.82);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.53, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 0.82;
    controls.maxDistance = 2.65;
    controls.minPolarAngle = Math.PI * 0.20;
    controls.maxPolarAngle = Math.PI * 0.53;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.85;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.35;
    controls.update();

    const handleControlStart = () => {
      sceneRef.current.cameraAnim = null;
      if (onUserInteract) onUserInteract();
    };
    controls.addEventListener('start', handleControlStart);

    // ================= SEAMLESS CHARCOAL PHOTOGRAPHY STUDIO FLOOR SHADOW =================
    const studioGroup = new THREE.Group();
    scene.add(studioGroup);

    // Soft Three-Point Floating Garment Contact Shadow directly beneath waistband & hanging wrist cuffs
    const hoodieShadowTex = createFloatingGarmentShadowTexture(true);
    const teeShadowTex = createFloatingGarmentShadowTexture(false);
    const contactShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.84),
      new THREE.MeshBasicMaterial({
        map: hoodieShadowTex,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      }),
    );
    contactShadowMesh.rotation.x = -Math.PI / 2;
    contactShadowMesh.position.y = 0.002;
    studioGroup.add(contactShadowMesh);

    // ================= SOFT OVERHEAD & SIDE STUDIO LIGHTING =================
    const shadowSize = window.innerWidth < 768 ? 1024 : 2048;

    // Primary Soft Warm Overhead-Front-Left Studio Key Light (sculpts hood hollow, sleeve folds & pocket welts)
    const overheadKey = new THREE.DirectionalLight(0xfff3e4, 2.28);
    overheadKey.position.set(-1.35, 3.45, 2.25);
    overheadKey.castShadow = true;
    overheadKey.shadow.mapSize.set(shadowSize, shadowSize);
    overheadKey.shadow.camera.near = 0.6;
    overheadKey.shadow.camera.far = 7.5;
    overheadKey.shadow.camera.left = -0.95;
    overheadKey.shadow.camera.right = 0.95;
    overheadKey.shadow.camera.top = 1.55;
    overheadKey.shadow.camera.bottom = -0.25;
    overheadKey.shadow.bias = -0.0003;
    overheadKey.shadow.normalBias = 0.012;
    overheadKey.shadow.radius = 8.0;
    scene.add(overheadKey);

    // Large Overhead Softbox Top Fill illuminating the hood crown and drop-shoulders evenly
    const topSoftFill = new THREE.DirectionalLight(0xf7f4ee, 0.78);
    topSoftFill.position.set(0.18, 4.1, 0.45);
    scene.add(topSoftFill);

    // Cool-Neutral Right Side Fill keeping fold valleys rich while preserving Pitch Black detail
    const sideFill = new THREE.DirectionalLight(0xd4e2f7, 0.72);
    sideFill.position.set(2.2, 1.35, 1.75);
    scene.add(sideFill);

    // Studio Back-Rim Lights carving crisp cotton silhouettes off the charcoal backdrop
    const rimLeft = new THREE.DirectionalLight(0xc6d8f2, 1.32);
    rimLeft.position.set(-2.0, 2.05, -2.0);
    scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(0xe3e7f0, 1.08);
    rimRight.position.set(2.05, 1.85, -1.9);
    scene.add(rimRight);

    scene.add(new THREE.HemisphereLight(0xf2f4f8, 0x111419, 0.22));

    // ================= PBR TEXTILE MATERIALS (440 GSM FLEECE, 2x2 RIB & JACQUARD JERSEY) =================
    const cottonPBR = createHeavyCottonPBRTextures(maxAnisotropy);
    const ribPBR = createRibKnitPBRTextures(maxAnisotropy);
    const garmentAO = createGarmentAmbientOcclusionMap(maxAnisotropy);
    const cordPBR = createBraidedCordPBRTextures(maxAnisotropy);
    const jerseyPBR = createJerseyPinstripePBRTextures(maxAnisotropy);
    const jerseyTrimTextures = {
      black: createJerseyTrimStripeTexture('#17191d', '#f2f3f0', maxAnisotropy),
      charcoal: createJerseyTrimStripeTexture('#323740', '#f2f3f0', maxAnisotropy),
      forest: createJerseyTrimStripeTexture('#163f2a', '#f2f3f0', maxAnisotropy),
      'off-white': createJerseyTrimStripeTexture('#eae8df', '#181a1f', maxAnisotropy),
    };
    const neckLabelTex = createWovenNeckLabelTexture();

    const fabricMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e2024,
      roughness: 0.90,
      roughnessMap: cottonPBR.roughnessMap,
      metalness: 0.0,
      normalMap: cottonPBR.normalMap,
      normalScale: new THREE.Vector2(0.46, 0.46),
      bumpMap: cottonPBR.bumpMap,
      bumpScale: 0.0045,
      aoMap: garmentAO,
      aoMapIntensity: 0.72,
      sheen: 0.42,
      sheenRoughness: 0.74,
      sheenColor: new THREE.Color(0x5c6372),
      specularIntensity: 0.20,
      vertexColors: true,
    });

    const jerseyFabricMat = new THREE.MeshPhysicalMaterial({
      color: 0x222429,
      map: jerseyPBR.map,
      roughness: 0.86,
      roughnessMap: jerseyPBR.roughnessMap,
      metalness: 0.0,
      normalMap: jerseyPBR.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      aoMap: garmentAO,
      aoMapIntensity: 0.55,
      sheen: 0.34,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0x636c7e),
      specularIntensity: 0.22,
      vertexColors: true,
    });

    const jerseyTrimMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: jerseyTrimTextures.black,
      roughness: 0.90,
      roughnessMap: ribPBR.roughnessMap,
      metalness: 0.0,
      normalMap: ribPBR.normalMap,
      normalScale: new THREE.Vector2(0.76, 0.76),
      aoMap: ribPBR.aoMap,
      aoMapIntensity: 0.50,
      sheen: 0.28,
      sheenRoughness: 0.78,
      specularIntensity: 0.18,
      vertexColors: true,
    });

    const ribMat = new THREE.MeshPhysicalMaterial({
      color: 0x16181c,
      roughness: 0.93,
      roughnessMap: ribPBR.roughnessMap,
      metalness: 0.0,
      normalMap: ribPBR.normalMap,
      normalScale: new THREE.Vector2(0.76, 0.76),
      aoMap: ribPBR.aoMap,
      aoMapIntensity: 0.58,
      sheen: 0.34,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0x4d5360),
      specularIntensity: 0.18,
      vertexColors: true,
    });

    const stitchMat = new THREE.MeshStandardMaterial({
      color: 0x353b47,
      roughness: 0.84,
      metalness: 0.0,
    });

    const cordMat = new THREE.MeshPhysicalMaterial({
      color: 0x3a3e46,
      roughness: 0.90,
      roughnessMap: cordPBR.roughnessMap,
      normalMap: cordPBR.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.78,
      specularIntensity: 0.18,
    });

    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x9aa3b2,
      roughness: 0.36,
      metalness: 0.78,
    });

    // Pitch-black recessed interior hood cavity & pocket slits (signature floating-hoodie depth!)
    const innerDarkMat = new THREE.MeshStandardMaterial({
      color: 0x050608,
      roughness: 0.98,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    const innerLinerMat = new THREE.MeshStandardMaterial({
      color: 0x0a0b0e,
      roughness: 0.96,
      metalness: 0.0,
      side: THREE.DoubleSide,
      vertexColors: true,
    });

    const neckLabelMat = new THREE.MeshStandardMaterial({
      map: neckLabelTex,
      roughness: 0.78,
      metalness: 0.0,
    });

    const createEmbroideryMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.04,
        depthWrite: false,
        roughness: 0.52,
        metalness: 0.03,
        normalScale: new THREE.Vector2(0.85, 0.85),
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -2,
      });

    const patchMats = {
      'left-chest': createEmbroideryMat(),
      'center-chest': createEmbroideryMat(),
      'back-print': createEmbroideryMat(),
      'left-sleeve': createEmbroideryMat(),
      'right-sleeve': createEmbroideryMat(),
    };

    // ================= ASSEMBLE FLOATING GARMENT & GLB MOUNT =================
    const garmentFloatGroup = new THREE.Group();
    garmentFloatGroup.position.y = FLOAT_ELEVATION_Y;
    scene.add(garmentFloatGroup);

    const garmentScaleGroup = new THREE.Group();
    garmentFloatGroup.add(garmentScaleGroup);

    const tshirtGroup = buildOversizedTeeGroup(
      fabricMat,
      ribMat,
      stitchMat,
      innerLinerMat,
      neckLabelMat,
    );
    tshirtGroup.position.y = -GARMENT_BASE_HEM_Y;

    const hoodieGroup = buildHeavyweightHoodieGroup(
      fabricMat,
      ribMat,
      stitchMat,
      cordMat,
      metalMat,
      innerDarkMat,
      innerLinerMat,
      neckLabelMat,
    );
    hoodieGroup.position.y = -GARMENT_BASE_HEM_Y;

    const jerseyGroup = buildFootballJerseyGroup(
      jerseyFabricMat,
      jerseyTrimMat,
      stitchMat,
      innerLinerMat,
      neckLabelMat,
    );
    jerseyGroup.position.y = -GARMENT_BASE_HEM_Y;

    const glbContainer = new THREE.Group();
    glbContainer.visible = false;

    const initPatchesForGarment = (gKey, targetGroup) => {
      const surfaceKey = gKey === 'hoodie' ? 'hoodie' : 'tshirt';
      for (const slotKey of EMBROIDERY_SLOTS) {
        const geo = buildConformalPatchGeometry(surfaceKey, slotKey);
        if (!geo) continue;
        const mesh = new THREE.Mesh(geo, patchMats[slotKey]);
        mesh.visible = false;
        mesh.renderOrder = 3;
        mesh.receiveShadow = true;
        mesh.userData = { slotKey };
        targetGroup.add(mesh);
        sceneRef.current.patchMeshes[gKey][slotKey] = mesh;
        sceneRef.current.patchGeomKeys[gKey][slotKey] = 'default';
      }
    };
    initPatchesForGarment('tshirt', tshirtGroup);
    initPatchesForGarment('hoodie', hoodieGroup);
    initPatchesForGarment('jersey', jerseyGroup);

    garmentScaleGroup.add(tshirtGroup, hoodieGroup, jerseyGroup, glbContainer);

    sceneRef.current.renderer = renderer;
    sceneRef.current.camera = camera;
    sceneRef.current.controls = controls;
    sceneRef.current.maxAnisotropy = maxAnisotropy;
    sceneRef.current.garmentFloatGroup = garmentFloatGroup;
    sceneRef.current.garmentScaleGroup = garmentScaleGroup;
    sceneRef.current.contactShadowMesh = contactShadowMesh;
    sceneRef.current.hoodieShadowTex = hoodieShadowTex;
    sceneRef.current.teeShadowTex = teeShadowTex;
    sceneRef.current.tshirtGroup = tshirtGroup;
    sceneRef.current.hoodieGroup = hoodieGroup;
    sceneRef.current.jerseyGroup = jerseyGroup;
    sceneRef.current.glbContainer = glbContainer;
    sceneRef.current.cottonPBR = cottonPBR;
    sceneRef.current.ribPBR = ribPBR;
    sceneRef.current.patchMats = patchMats;
    sceneRef.current.fabricMat = fabricMat;
    sceneRef.current.ribMat = ribMat;
    sceneRef.current.jerseyFabricMat = jerseyFabricMat;
    sceneRef.current.jerseyTrimMat = jerseyTrimMat;
    sceneRef.current.jerseyTrimTextures = jerseyTrimTextures;
    sceneRef.current.stitchMat = stitchMat;
    sceneRef.current.innerLinerMat = innerLinerMat;
    sceneRef.current.cordMat = cordMat;

    setSceneReady(true);

    // ================= RAYCASTER INTERACTION ON 5-ZONE EMBROIDERY PATCHES =================
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const domEl = renderer.domElement;

    const getVisiblePatchTargets = () => {
      const st = sceneRef.current;
      if (st.activeGlb && st.glbContainer?.visible) {
        return EMBROIDERY_SLOTS.map((k) => st.glbDecalMeshes[k]).filter((m) => m && m.visible);
      }
      const gKey = st.hoodieGroup?.visible
        ? 'hoodie'
        : st.jerseyGroup?.visible
        ? 'jersey'
        : 'tshirt';
      return EMBROIDERY_SLOTS.map((k) => st.patchMeshes[gKey][k]).filter((m) => m && m.visible);
    };

    const raycastPatch = (clientX, clientY) => {
      const rect = domEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(getVisiblePatchTargets(), false);
      return hits[0]?.object?.userData?.slotKey || null;
    };

    const onPointerDown = (e) => {
      sceneRef.current.pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e) => {
      const slotKey = raycastPatch(e.clientX, e.clientY);
      if (slotKey) {
        domEl.style.cursor = 'pointer';
        const meta = slotsMetaRef.current.get(slotKey);
        setHoveredPatch((prev) =>
          prev?.slotKey === slotKey
            ? prev
            : {
                slotKey,
                placementName: meta?.placementName || STITCH_ZOOM_TARGETS[slotKey]?.label || slotKey,
                designName: meta?.designName || 'Embroidery stitch',
              },
        );
      } else {
        domEl.style.cursor = 'grab';
        setHoveredPatch((prev) => (prev ? null : prev));
      }
    };

    const onPointerUp = (e) => {
      const dx = Math.abs(e.clientX - sceneRef.current.pointerDownPos.x);
      const dy = Math.abs(e.clientY - sceneRef.current.pointerDownPos.y);
      if (dx > 6 || dy > 6) return;
      const slotKey = raycastPatch(e.clientX, e.clientY);
      if (slotKey && STITCH_ZOOM_TARGETS[slotKey]) {
        if (onUserInteract) onUserInteract();
        setZoomedSlot(slotKey);
        const baseTarget = STITCH_ZOOM_TARGETS[slotKey];
        const sy = sceneRef.current.targetScale.y || 1;
        animateCameraTo({
          ...baseTarget,
          targetY: FLOAT_ELEVATION_Y + (baseTarget.targetY - FLOAT_ELEVATION_Y) * sy,
        });
        if (onInspectSlot) onInspectSlot(slotKey);
      }
    };

    const onPointerLeave = () => {
      setHoveredPatch(null);
      domEl.style.cursor = 'grab';
    };

    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointerleave', onPointerLeave);

    const resizeObs = new ResizeObserver(() => {
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    });
    resizeObs.observe(container);

    const io = new IntersectionObserver(
      (entries) => {
        sceneRef.current.visible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.01, rootMargin: '250px 0px' },
    );
    io.observe(container);

    // ================= RENDER LOOP WITH SUBTLE FLOATING LEVITATION =================
    const clock = new THREE.Clock();
    const spherical = new THREE.Spherical();
    const offsetVec = new THREE.Vector3();
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animId = 0;

    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      const st = sceneRef.current;
      if (!st.visible) {
        clock.getDelta();
        return;
      }

      const delta = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;

      // Subtle floating levitation matching dark studio photography aesthetic (pauses during close stitch inspection)
      if (st.garmentFloatGroup) {
        const floatAmp = reducedMotion || st.zoomedSlot ? 0 : 0.0085;
        const bob = Math.sin(elapsed * 1.15) * floatAmp;
        st.garmentFloatGroup.position.y = FLOAT_ELEVATION_Y + bob;

        if (st.contactShadowMesh && st.garmentScaleGroup) {
          const shadowScale = 1 - bob * 2.2;
          st.contactShadowMesh.scale.set(
            st.garmentScaleGroup.scale.x * shadowScale,
            st.garmentScaleGroup.scale.z * shadowScale,
            1,
          );
        }
      }

      if (st.garmentScaleGroup) {
        const scaleLerp = 1 - Math.exp(-9.5 * delta);
        st.garmentScaleGroup.scale.lerp(st.targetScale, scaleLerp);
      }

      const camAnim = st.cameraAnim;
      if (camAnim) {
        const smooth = 1 - Math.exp(-12.5 * delta);
        controls.target.y += (camAnim.targetY - controls.target.y) * smooth;
        offsetVec.copy(camera.position).sub(controls.target);
        spherical.setFromVector3(offsetVec);

        spherical.theta += (camAnim.targetTheta - spherical.theta) * smooth;
        spherical.phi += (camAnim.targetPhi - spherical.phi) * smooth;
        spherical.radius += (camAnim.targetRadius - spherical.radius) * smooth;

        offsetVec.setFromSpherical(spherical);
        camera.position.copy(controls.target).add(offsetVec);

        if (
          Math.abs(camAnim.targetTheta - spherical.theta) < 0.004 &&
          Math.abs(camAnim.targetPhi - spherical.phi) < 0.004 &&
          Math.abs(camAnim.targetRadius - spherical.radius) < 0.01 &&
          Math.abs(camAnim.targetY - controls.target.y) < 0.004
        ) {
          st.cameraAnim = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointerleave', onPointerLeave);
      controls.removeEventListener('start', handleControlStart);
      resizeObs.disconnect();
      io.disconnect();
      controls.dispose();
      envRT.dispose();
      pmrem.dispose();
      for (const cached of sceneRef.current.textureCache.values()) {
        cached?.dispose?.();
      }
      sceneRef.current.textureCache.clear();
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, []);

  // Load optional custom UV-mapped GLB garment when user imports one or manifest specifies one
  useEffect(() => {
    const st = sceneRef.current;
    if (!sceneReady || !st.glbContainer) return undefined;

    let cancelled = false;

    const clearGlb = () => {
      for (const key of Object.keys(st.glbDecalMeshes)) {
        const m = st.glbDecalMeshes[key];
        if (m) {
          m.parent?.remove(m);
          m.geometry?.dispose?.();
        }
      }
      st.glbDecalMeshes = {};
      st.glbDecalKeys = {};
      if (st.activeGlb?.root) {
        st.glbContainer.remove(st.activeGlb.root);
        disposeObject3D(st.activeGlb.root);
      }
      st.activeGlb = null;
      st.glbContainer.visible = false;
    };

    if (!customGlbUrl) {
      clearGlb();
      if (onGlbMetaChange) onGlbMetaChange(null);
      return undefined;
    }

    setGlbLoading(true);
    loadGlbGarment(customGlbUrl, {
      garmentType: garmentId,
      cottonPBR: st.cottonPBR,
      ribPBR: st.ribPBR,
    })
      .then((loaded) => {
        if (cancelled) {
          disposeObject3D(loaded.root);
          return;
        }
        clearGlb();
        st.activeGlb = loaded;
        st.glbContainer.add(loaded.root);
        st.glbContainer.visible = true;
        tintGlbGarment(loaded, color);
        setGlbLoading(false);
        if (onGlbMetaChange) {
          onGlbMetaChange({
            name: customGlbName || 'Imported GLB',
            materialNames: Array.from(loaded.materialsByName.keys()),
            variants: loaded.variantNames,
            warnings: loaded.warnings,
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setGlbLoading(false);
        clearGlb();
        if (onGlbError) onGlbError(err?.message || 'Could not load GLB model.');
      });

    return () => {
      cancelled = true;
    };
  }, [sceneReady, customGlbUrl, customGlbName, garmentId]);

  // Apply KHR_materials_variants on imported GLB when chosen
  useEffect(() => {
    const st = sceneRef.current;
    if (!sceneReady || !st.activeGlb || selectedGlbVariant == null) return;
    applyGlbVariant(st.activeGlb, selectedGlbVariant).then(() => {
      tintGlbGarment(st.activeGlb, color);
    });
  }, [sceneReady, selectedGlbVariant, color]);

  // Sync garment model visibility, height/weight scale, dye color, 5-zone embroidery patches & live transforms
  useEffect(() => {
    const st = sceneRef.current;
    if (!sceneReady || !st.garmentScaleGroup || !st.tshirtGroup || !st.hoodieGroup || !st.jerseyGroup) {
      return undefined;
    }

    const isHoodie = garmentId === 'hoodie';
    const isJersey = garmentId === 'jersey';
    const hasGlb = Boolean(st.activeGlb && customGlbUrl);
    const { scaleX, scaleY, scaleZ } = computeGarmentScaleTarget(
      heightCm,
      weightKg,
      fit.activeSize,
    );

    st.targetScale.set(scaleX, scaleY, scaleZ);
    if (!zoomedSlot && !st.cameraAnim && st.controls) {
      st.controls.target.y = FLOAT_ELEVATION_Y + (isHoodie ? 0.44 : 0.36) * scaleY;
    }

    if (st.contactShadowMesh && st.hoodieShadowTex && st.teeShadowTex) {
      const nextShadowTex = isHoodie ? st.hoodieShadowTex : st.teeShadowTex;
      if (st.contactShadowMesh.material.map !== nextShadowTex) {
        st.contactShadowMesh.material.map = nextShadowTex;
        st.contactShadowMesh.material.needsUpdate = true;
      }
    }

    st.tshirtGroup.visible = !hasGlb && !isHoodie && !isJersey;
    st.hoodieGroup.visible = !hasGlb && isHoodie;
    st.jerseyGroup.visible = !hasGlb && isJersey;
    if (st.glbContainer) st.glbContainer.visible = hasGlb;

    // Update matte heavyweight cotton fleece/jersey color (rich charcoal-black lifts slightly under NeutralToneMapping so folds read dramatically like reference)
    const displayFabricHex = color.id === 'black' ? '#222429' : color.hex;
    const displayRibHex = color.id === 'black' ? '#17191d' : color.shadeHex;

    st.fabricMat.color.set(displayFabricHex);
    st.fabricMat.normalScale.set(isHoodie ? 0.48 : 0.40, isHoodie ? 0.48 : 0.40);
    st.fabricMat.sheenRoughness = isHoodie ? 0.74 : 0.76;
    st.fabricMat.sheenColor.set(color.isDark ? '#5c6475' : '#eceee9');
    st.ribMat.color.set(displayRibHex);
    st.ribMat.normalScale.set(0.68, 0.68);
    st.ribMat.sheenColor.set(color.isDark ? '#4c5262' : '#e0e1db');
    if (st.jerseyFabricMat) {
      st.jerseyFabricMat.color.set(displayFabricHex);
      st.jerseyFabricMat.sheenColor.set(color.isDark ? '#667084' : '#f0f1ec');
    }
    if (st.jerseyTrimMat && st.jerseyTrimTextures) {
      const trimTex = st.jerseyTrimTextures[color.id] || st.jerseyTrimTextures.black;
      if (st.jerseyTrimMat.map !== trimTex) {
        st.jerseyTrimMat.map = trimTex;
        st.jerseyTrimMat.needsUpdate = true;
      }
    }
    if (st.innerLinerMat) {
      st.innerLinerMat.color.set(color.hex).multiplyScalar(color.isDark ? 0.38 : 0.62);
    }
    if (st.stitchMat) {
      st.stitchMat.color.set(color.isDark ? '#323844' : '#cbc9c1');
    }
    // Dyed-to-match tonal cotton drawstrings matching floating hoodie studio references
    st.cordMat.color.set(color.id === 'black' ? '#2b2e35' : displayFabricHex);

    if (hasGlb && st.activeGlb) {
      tintGlbGarment(st.activeGlb, {
        ...color,
        hex: displayFabricHex,
        shadeHex: displayRibHex,
      });
    }

    const activeById = new Map(activeEmbroiderySlots.map((s) => [s.placement.id, s]));
    let cancelled = false;
    const activeGarmentKey = isHoodie ? 'hoodie' : isJersey ? 'jersey' : 'tshirt';
    const activeSurfaceKey = isHoodie ? 'hoodie' : 'tshirt';

    for (const slotKey of EMBROIDERY_SLOTS) {
      const entry = activeById.get(slotKey);
      const slotDesign = entry?.design || null;
      const tr = entry?.transform || DEFAULT_SLOT_TRANSFORM;
      const teePatch = st.patchMeshes.tshirt[slotKey];
      const hoodiePatch = st.patchMeshes.hoodie[slotKey];
      const jerseyPatch = st.patchMeshes.jersey[slotKey];
      const glbDecal = st.glbDecalMeshes[slotKey];
      const mat = st.patchMats[slotKey];

      if (!slotDesign) {
        if (teePatch) teePatch.visible = false;
        if (hoodiePatch) hoodiePatch.visible = false;
        if (jerseyPatch) jerseyPatch.visible = false;
        if (glbDecal) glbDecal.visible = false;
        continue;
      }

      const geomKey = [
        slotDesign.isAiDigitized && slotDesign.widthMm ? Math.round(Number(slotDesign.widthMm)) : 'def',
        Number(tr.scale ?? 1).toFixed(2),
        Number(tr.offsetX ?? 0).toFixed(3),
        Number(tr.offsetY ?? 0).toFixed(3),
        Math.round(Number(tr.rotation ?? 0)),
      ].join('|');

      if (hasGlb && st.activeGlb) {
        if (teePatch) teePatch.visible = false;
        if (hoodiePatch) hoodiePatch.visible = false;
        if (jerseyPatch) jerseyPatch.visible = false;
        if (st.glbDecalKeys[slotKey] !== geomKey || !st.glbDecalMeshes[slotKey]) {
          if (st.glbDecalMeshes[slotKey]) {
            st.glbDecalMeshes[slotKey].parent?.remove(st.glbDecalMeshes[slotKey]);
            st.glbDecalMeshes[slotKey].geometry?.dispose?.();
          }
          const nextDecal = buildGlbZoneDecal(st.activeGlb, slotKey, tr, mat);
          if (nextDecal) {
            st.activeGlb.root.add(nextDecal);
            st.glbDecalMeshes[slotKey] = nextDecal;
          } else {
            st.glbDecalMeshes[slotKey] = null;
          }
          st.glbDecalKeys[slotKey] = geomKey;
        }
      } else {
        if (glbDecal) glbDecal.visible = false;
        if (st.patchGeomKeys[activeGarmentKey][slotKey] !== geomKey) {
          const nextGeo = buildConformalPatchGeometry(activeSurfaceKey, slotKey, {
            customWidthMm: slotDesign.isAiDigitized ? slotDesign.widthMm : null,
            scale: tr.scale,
            offsetX: tr.offsetX,
            offsetY: tr.offsetY,
            rotation: tr.rotation,
          });
          const targetPatch = st.patchMeshes[activeGarmentKey][slotKey];
          if (nextGeo && targetPatch) {
            targetPatch.geometry?.dispose?.();
            targetPatch.geometry = nextGeo;
            st.patchGeomKeys[activeGarmentKey][slotKey] = geomKey;
          }
        }
      }

      const showPatchNow = () => {
        if (hasGlb) {
          if (st.glbDecalMeshes[slotKey]) st.glbDecalMeshes[slotKey].visible = true;
        } else {
          if (teePatch) teePatch.visible = !isHoodie && !isJersey;
          if (hoodiePatch) hoodiePatch.visible = isHoodie;
          if (jerseyPatch) jerseyPatch.visible = isJersey;
        }
      };

      const cacheKey = `${slotDesign.id}|${slotDesign.assetUrl || 'vec'}|${color.isDark ? 'd' : 'l'}`;
      const cached = st.textureCache.get(cacheKey);

      const applyThreadBundle = (bundle) => {
        mat.map = bundle.map;
        mat.normalMap = bundle.normalMap;
        mat.roughnessMap = bundle.roughnessMap;
        mat.needsUpdate = true;
      };

      if (cached) {
        applyThreadBundle(cached);
        showPatchNow();
      } else {
        if (teePatch) teePatch.visible = false;
        if (hoodiePatch) hoodiePatch.visible = false;
        if (jerseyPatch) jerseyPatch.visible = false;
        if (st.glbDecalMeshes[slotKey]) st.glbDecalMeshes[slotKey].visible = false;

        buildRaisedEmbroideryMaps(slotDesign, {
          isDarkFabric: color.isDark,
          maxAnisotropy: st.maxAnisotropy,
        }).then((bundle) => {
          if (!bundle) return;
          if (cancelled) {
            bundle.dispose();
            return;
          }
          if (st.textureCache.size > 18) {
            const firstKey = st.textureCache.keys().next().value;
            st.textureCache.get(firstKey)?.dispose?.();
            st.textureCache.delete(firstKey);
          }
          st.textureCache.set(cacheKey, bundle);
          applyThreadBundle(bundle);
          showPatchNow();
        });
      }
    }

    return () => {
      cancelled = true;
    };
  }, [sceneReady, fit, heightCm, weightKg, garmentId, color, activeEmbroiderySlots, zoomedSlot, customGlbUrl, glbLoading]);

  if (!webglReady) {
    const { scaleX, scaleY } = computeGarmentScaleTarget(heightCm, weightKg, fit.activeSize);
    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center studio-canvas-bg lg:studio-canvas-bg-desktop">
        <div
          className="rounded-xl border border-white/15 flex items-center justify-center transition-all duration-200"
          style={{
            width: `${Math.round(145 * scaleX)}px`,
            height: `${Math.round(195 * scaleY)}px`,
            backgroundColor: color.hex,
          }}
        >
          <span className="font-mono text-xs font-semibold text-white/90 px-2.5 py-1 rounded-full bg-black/60">
            Size {fit.activeSize} · {fit.fitLabel}
          </span>
        </div>
        <p className="mt-4 text-xs text-[#71717A]">
          Proportional garment preview active (3D hardware acceleration unavailable on this device).
        </p>
      </div>
    );
  }

  return (
    <div className="w-full h-full relative select-none studio-canvas-bg lg:studio-canvas-bg-desktop">
      <div
        ref={containerRef}
        className="w-full lg:w-[calc(100%-400px)] h-full cursor-grab active:cursor-grabbing"
        role="img"
        aria-label="Interactive 3D obsidian studio clothing customizer. Drag 360 degrees to orbit, scroll to zoom, or click an embroidery patch to inspect."
      />

      {glbLoading && (
        <div className="absolute inset-0 bg-[#09090B]/80 backdrop-blur-md flex items-center justify-center z-20">
          <span className="px-4 py-2 rounded-full studio-panel text-xs font-medium text-[#FAFAFA]">
            Loading UV-mapped GLB garment...
          </span>
        </div>
      )}

      {hoveredPatch && (
        <div className="pointer-events-none absolute top-20 left-1/2 lg:left-[calc((100%-400px)/2)] -translate-x-1/2 px-3.5 py-1.5 rounded-full studio-panel text-xs text-[#FAFAFA] inline-flex items-center gap-1.5 z-10">
          <ZoomIn className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-medium">{hoveredPatch.placementName}:</span>
          <span className="text-[#A1A1AA]">{hoveredPatch.designName}</span>
          <span className="text-[#71717A]">(click to zoom)</span>
        </div>
      )}

      {zoomedSlot && (
        <button
          type="button"
          onClick={() => {
            setZoomedSlot(null);
            setHoveredPatch(null);
            animateCameraTo(VIEW_PRESETS[0]);
            if (onResetFullView) onResetFullView();
          }}
          className="studio-cta absolute top-20 right-4 lg:right-[420px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer z-20"
        >
          <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Full view</span>
        </button>
      )}
    </div>
  );
}

const INSPECTOR_TABS = [
  { id: 'garment', label: 'Garment' },
  { id: 'design', label: 'Design' },
  { id: 'placement', label: 'Placement' },
  { id: 'fit', label: 'Fit' },
];

export function FitVisualizer3D() {
  const {
    garmentId,
    setGarmentId,
    colorId,
    setColorId,
    size,
    setSize,
    allLivePlacements,
    slotDesigns,
    slotTransforms,
    updateSlotTransform,
    resetSlotTransform,
    activeSlot,
    selectPlacementSlot,
    togglePlacementSlot,
    activeEmbroiderySlots,
    designId,
    setDesignId,
    allDesigns,
    resolveDesign,
    currentColor,
    currentPrice,
    unapprovedAiSlot,
    addCurrentToCart,
    savedBuilds,
    savedStitches,
    saveCurrentBuildToProfile,
    setProfileOpen,
    setProfileTab,
    setCartOpen,
    showToast,
  } = useStore();

  const [inspectorTab, setInspectorTab] = useState('garment'); // 'garment' | 'design' | 'placement' | 'fit'
  const [designSourceMode, setDesignSourceMode] = useState('vault'); // 'vault' | 'ai'
  const [heightCm, setHeightCm] = useState(173);
  const [weightKg, setWeightKg] = useState(66);
  const [unit, setUnit] = useState('cm');
  const [manualSize, setManualSize] = useState(null);
  const [viewPresetId, setViewPresetId] = useState('front');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [autoSpin, setAutoSpin] = useState(false);

  // 3D Studio Design Vault quick picker
  const [vaultSearch, setVaultSearch] = useState('');
  const [vaultCategory, setVaultCategory] = useState('All');

  // Optional production GLB manifest + client-side .glb import
  const [manifestModels, setManifestModels] = useState({});
  const [importedGlbs, setImportedGlbs] = useState({}); // { [garmentId]: { url, name } }
  const [glbMeta, setGlbMeta] = useState(null);
  const [selectedGlbVariant, setSelectedGlbVariant] = useState(null);
  const [liveStatus, setLiveStatus] = useState('');
  const glbInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    fetchGlbManifest().then((m) => {
      if (active && m?.models) {
        setManifestModels(m.models);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      Object.values(importedGlbs).forEach((entry) => {
        if (entry?.url && entry.url.startsWith('blob:')) {
          URL.revokeObjectURL(entry.url);
        }
      });
    };
  }, [importedGlbs]);

  const activeGlbSource = importedGlbs[garmentId]
    ? importedGlbs[garmentId]
    : manifestModels[garmentId]
    ? { url: manifestModels[garmentId], name: String(manifestModels[garmentId]).split('/').pop() }
    : null;

  const fit = useMemo(
    () =>
      calculateFit({
        heightCm,
        weightKg,
        garmentId,
        selectedSize: manualSize || size,
      }),
    [heightCm, weightKg, garmentId, manualSize, size],
  );

  const activeCameraPreset = useMemo(() => {
    return VIEW_PRESETS.find((p) => p.id === viewPresetId) || VIEW_PRESETS[0];
  }, [viewPresetId]);

  const activeZoneMeta = useMemo(() => {
    return allLivePlacements.find((p) => p.id === activeSlot) || allLivePlacements[0];
  }, [allLivePlacements, activeSlot]);

  const activeZoneTransform = useMemo(() => {
    return {
      ...DEFAULT_SLOT_TRANSFORM,
      ...(slotTransforms[activeZoneMeta.id] || {}),
    };
  }, [slotTransforms, activeZoneMeta.id]);

  const activeZoneEnabled = Boolean(slotDesigns[activeZoneMeta.id]);

  const filteredVaultDesigns = useMemo(() => {
    const q = vaultSearch.trim().toLowerCase();
    return allDesigns.filter((d) => {
      if (vaultCategory !== 'All' && d.category !== vaultCategory) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
      );
    });
  }, [allDesigns, vaultSearch, vaultCategory]);

  const handleSelectZone = (slotId) => {
    selectPlacementSlot(slotId);
    const camId = SLOT_CAMERA_MAP[slotId] || 'front';
    setAutoSpin(false);
    setViewPresetId(camId);
    setPresetTrigger((n) => n + 1);
    const label = allLivePlacements.find((p) => p.id === slotId)?.name || slotId;
    setLiveStatus(`Editing ${label}`);
  };

  const handleImportGlbFile = (file) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
      showToast('Select a UV-mapped .glb or .gltf 3D garment file.');
      return;
    }
    const blobUrl = URL.createObjectURL(file);
    setImportedGlbs((prev) => {
      if (prev[garmentId]?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(prev[garmentId].url);
      }
      return {
        ...prev,
        [garmentId]: { url: blobUrl, name: file.name },
      };
    });
    setSelectedGlbVariant(null);
    setLiveStatus(`Loaded 3D GLB model ${file.name}`);
    showToast(`Loaded custom 3D model: ${file.name}`);
  };

  const handleClearImportedGlb = () => {
    setImportedGlbs((prev) => {
      const next = { ...prev };
      if (next[garmentId]?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(next[garmentId].url);
      }
      delete next[garmentId];
      return next;
    });
    setSelectedGlbVariant(null);
    setGlbMeta(null);
    setLiveStatus('Switched back to MakeIt Studio 3D mesh');
  };

  const handleHeightChange = (val) => {
    setHeightCm(Number(val));
    setManualSize(null);
  };

  const handleWeightChange = (val) => {
    setWeightKg(Number(val));
    setManualSize(null);
  };

  const handleApplyFitSize = () => {
    setSize(fit.activeSize);
    setLiveStatus(`Applied Size ${fit.activeSize}`);
    showToast(`Applied Size ${fit.activeSize} (${fit.fitLabel})`);
  };

  const handleAdd3dToBag = () => {
    addCurrentToCart();
    if (!unapprovedAiSlot) {
      setCartOpen(true);
    }
  };

  const activeGarmentTitle =
    garmentId === 'hoodie'
      ? 'Heavyweight Hoodie'
      : garmentId === 'jersey'
      ? 'Matchday Jersey'
      : 'Oversized Tee';

  const activeTabIndex = Math.max(
    0,
    INSPECTOR_TABS.findIndex((t) => t.id === inspectorTab),
  );

  return (
    <section
      id="fit-visualizer"
      aria-label="Interactive 3D Garment Studio"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer?.files?.[0];
        if (
          file &&
          (file.name.toLowerCase().endsWith('.glb') || file.name.toLowerCase().endsWith('.gltf'))
        ) {
          handleImportGlbFile(file);
        }
      }}
      className="relative w-full h-[100dvh] min-h-[640px] lg:min-h-[680px] bg-[#09090B] text-[#FAFAFA] flex flex-col lg:block overflow-hidden border-b border-white/[0.08]"
    >
      {/* Screen-reader live region announcing configuration changes */}
      <div className="sr-only" role="status" aria-live="polite">
        {liveStatus}
      </div>

      {/* Hidden GLB upload input */}
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb,.gltf"
        onChange={(e) => {
          handleImportGlbFile(e.target.files?.[0]);
          e.target.value = '';
        }}
        className="sr-only"
        aria-label="Import UV-mapped 3D GLB garment model"
      />

      {/* 3D STUDIO STAGE: Top 50% on mobile, Full-Bleed 100vh on desktop */}
      <div className="relative w-full h-[50dvh] lg:h-full shrink-0">
        <ThreeStudioStage
          fit={fit}
          heightCm={heightCm}
          weightKg={weightKg}
          garmentId={garmentId}
          color={currentColor}
          activeEmbroiderySlots={activeEmbroiderySlots}
          cameraPreset={activeCameraPreset}
          presetTrigger={presetTrigger}
          autoSpin={autoSpin}
          customGlbUrl={activeGlbSource?.url || null}
          customGlbName={activeGlbSource?.name || null}
          selectedGlbVariant={selectedGlbVariant}
          onGlbMetaChange={setGlbMeta}
          onGlbError={(msg) => showToast(msg)}
          onUserInteract={() => setAutoSpin(false)}
          onInspectSlot={(slotKey) => {
            selectPlacementSlot(slotKey);
            setInspectorTab('placement');
          }}
          onResetFullView={() => setViewPresetId('front')}
          touchRotateUnlocked
        />

        {/* Subtle Floating Telemetry Caption above Bottom-Left Dock (Desktop) */}
        <div className="hidden lg:flex items-center gap-2.5 absolute left-6 bottom-[72px] z-10 pointer-events-none font-mono text-[11px] text-[#71717A]">
          <span className="text-[#FAFAFA] font-medium">{activeGarmentTitle}</span>
          <span>·</span>
          <span>{currentColor.name}</span>
          <span>·</span>
          <span>Size {fit.activeSize}</span>
          {glbMeta && (
            <>
              <span>·</span>
              <span className="text-[#A1A1AA]">GLB: {glbMeta.name}</span>
            </>
          )}
        </div>

        {/* Bottom-Left Floating Camera & Mode Dock Pill */}
        <div
          className="absolute left-3 bottom-3 lg:left-5 lg:bottom-5 z-20 studio-panel rounded-full p-1 flex items-center gap-0.5"
          role="toolbar"
          aria-label="3D Studio camera controls"
        >
          <button
            type="button"
            onClick={() => {
              setAutoSpin(false);
              setViewPresetId('front');
              setPresetTrigger((n) => n + 1);
            }}
            aria-label="Front view"
            title="Front view"
            aria-pressed={!autoSpin && viewPresetId === 'front'}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center transition-all duration-150 cursor-pointer ${
              !autoSpin && viewPresetId === 'front'
                ? 'bg-white text-[#09090B]'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08]'
            }`}
          >
            <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setAutoSpin(false);
              setViewPresetId('three-quarter');
              setPresetTrigger((n) => n + 1);
            }}
            aria-label="Three-quarter view"
            title="3/4 view"
            aria-pressed={!autoSpin && viewPresetId === 'three-quarter'}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center font-mono text-[10px] font-bold transition-all duration-150 cursor-pointer ${
              !autoSpin && viewPresetId === 'three-quarter'
                ? 'bg-white text-[#09090B]'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08]'
            }`}
          >
            3/4
          </button>

          <button
            type="button"
            onClick={() => {
              setAutoSpin(false);
              setViewPresetId('back');
              setPresetTrigger((n) => n + 1);
            }}
            aria-label="Back view"
            title="Back view"
            aria-pressed={!autoSpin && viewPresetId === 'back'}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center transition-all duration-150 cursor-pointer ${
              !autoSpin && viewPresetId === 'back'
                ? 'bg-white text-[#09090B]'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08]'
            }`}
          >
            <Layers className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setAutoSpin((s) => !s)}
            aria-label="Toggle 360 degree rotation"
            title="Toggle 360° spin"
            aria-pressed={autoSpin}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center transition-all duration-150 cursor-pointer ${
              autoSpin
                ? 'bg-white text-[#09090B]'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08]'
            }`}
          >
            <RotateCw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setAutoSpin(false);
              setViewPresetId('front');
              setPresetTrigger((n) => n + 1);
              setLiveStatus('Reset 3D camera to Front view');
            }}
            aria-label="Reset camera view"
            title="Reset view"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08] transition-all duration-150 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <span aria-hidden="true" className="w-px h-4 bg-white/[0.08] mx-0.5" />

          <button
            type="button"
            onClick={() => setInspectorTab((t) => (t === 'fit' ? 'garment' : 'fit'))}
            aria-label="Toggle Fit Mode"
            title="Toggle Fit Mode"
            aria-pressed={inspectorTab === 'fit'}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center transition-all duration-150 cursor-pointer ${
              inspectorTab === 'fit'
                ? 'bg-white text-[#09090B]'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08]'
            }`}
          >
            <Ruler className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => glbInputRef.current?.click()}
            aria-label="Import UV-mapped .GLB model"
            title="Import .GLB model"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08] transition-all duration-150 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>

          {importedGlbs[garmentId] && (
            <button
              type="button"
              onClick={handleClearImportedGlb}
              aria-label="Remove imported GLB model"
              title="Revert to Studio mesh"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] transition-all duration-150 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Mobile Quick-Jump Pill to Collections below fold */}
        <a
          href="#ready-made"
          className="lg:hidden absolute right-3 bottom-3 z-20 studio-panel rounded-full h-9 px-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#FAFAFA] hover:border-white/25 transition-colors"
        >
          <span>Explore</span>
          <ArrowDown className="w-3 h-3 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>

      {/* RIGHT FLOATING INSPECTOR PANEL (380px Desktop) / BOTTOM SHEET (Mobile 50%) */}
      <aside
        aria-label="Garment configurator inspector"
        className="h-[50dvh] lg:h-auto flex-1 min-h-0 rounded-t-2xl lg:rounded-2xl lg:absolute lg:top-[76px] lg:right-5 lg:bottom-5 lg:w-[380px] z-20 studio-panel flex flex-col overflow-hidden border-t border-white/[0.08] lg:border"
      >
        {/* Inspector Header */}
        <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold tracking-[-0.02em] text-[#FAFAFA] truncate">
              {activeGarmentTitle}
            </h1>
            <p className="font-mono text-[10px] text-[#71717A] truncate">
              {garmentId === 'hoodie'
                ? '440 GSM French Terry · Studio 3D'
                : garmentId === 'jersey'
                ? '260 GSM Jacquard · Studio 3D'
                : '280 GSM Heavy Jersey · Studio 3D'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => saveCurrentBuildToProfile()}
              aria-label="Save current 3D build to profile"
              title="Save build"
              className="w-8 h-8 rounded-full bg-[#18181B] border border-white/[0.08] hover:border-white/25 text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileTab('builds');
                setProfileOpen(true);
              }}
              aria-label="Open saved builds"
              title="Saved builds"
              className="h-8 px-2.5 rounded-full bg-[#18181B] border border-white/[0.08] hover:border-white/25 text-[11px] font-mono text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center gap-1.5 transition-colors cursor-pointer tnum"
            >
              <User className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
              <span>{savedBuilds.length + savedStitches.length}</span>
            </button>
          </div>
        </div>

        {/* Segmented Pill Tabs with Sliding Indicator */}
        <div className="px-4 pb-3 shrink-0">
          <div
            role="tablist"
            aria-label="Studio inspector tabs"
            className="relative grid grid-cols-4 p-1 rounded-xl bg-[#09090B]/90 border border-white/[0.06]"
          >
            <span
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/4)] rounded-lg bg-white transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
            />
            {INSPECTOR_TABS.map((tab) => {
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setInspectorTab(tab.id)}
                  className={`relative z-10 py-1.5 text-[11px] font-semibold tracking-[-0.01em] rounded-lg transition-colors duration-150 cursor-pointer ${
                    active ? 'text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Inspector Body */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-4 pb-4 space-y-5">
          {/* TAB 1: GARMENT (Silhouette, Circular Swatches, Size, GLB Variants) */}
          {inspectorTab === 'garment' && (
            <div className="space-y-5">
              {/* Silhouette */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="studio-label">Silhouette</span>
                  <span className="font-mono text-[10px] text-[#71717A]">3 blanks</span>
                </div>
                <div className="space-y-2" role="radiogroup" aria-label="Garment silhouette">
                  {GARMENT_LIST.map((g) => {
                    const active = g.id === garmentId;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setGarmentId(g.id);
                          setLiveStatus(`Garment: ${g.name}`);
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all duration-150 cursor-pointer ${
                          active
                            ? 'border-white bg-white/[0.08] text-[#FAFAFA]'
                            : 'border-white/[0.08] bg-[#18181B]/60 text-[#A1A1AA] hover:border-white/20 hover:text-[#FAFAFA]'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="block text-xs font-semibold text-[#FAFAFA] truncate">
                            {g.shortName}
                          </span>
                          <span className="block text-[11px] text-[#71717A] truncate mt-0.5">
                            {g.fabric}
                          </span>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#FAFAFA] tnum shrink-0">
                          {formatNPR(g.price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Circular 32px Matte Fabric Swatches */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="studio-label">Fabric Colorway</span>
                  <span className="text-xs font-medium text-[#FAFAFA]">{currentColor.name}</span>
                </div>
                <div className="flex items-center gap-3.5 py-1" role="radiogroup" aria-label="Garment color">
                  {COLORS.map((c) => {
                    const active = c.id === colorId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={c.name}
                        title={c.name}
                        onClick={() => {
                          setColorId(c.id);
                          setLiveStatus(`Garment color: ${c.name}`);
                        }}
                        className={`w-8 h-8 rounded-full border border-white/15 shadow-[inset_0_1px_1px_rgba(255,255,255,0.22)] transition-all duration-200 cursor-pointer inline-flex items-center justify-center ${
                          active
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#121215] scale-105'
                            : 'hover:scale-105 opacity-85 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      >
                        <span className="sr-only">{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Size Pills */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="studio-label">Size</span>
                  <button
                    type="button"
                    onClick={() => setInspectorTab('fit')}
                    className="text-[11px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
                  >
                    Fit calculator →
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Garment size">
                  {SIZES.map((sz) => {
                    const active = (manualSize || size) === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setManualSize(sz);
                          setSize(sz);
                          setLiveStatus(`Size ${sz}`);
                        }}
                        className={`h-9 rounded-xl font-mono text-xs font-semibold transition-all duration-150 cursor-pointer ${
                          active
                            ? 'bg-white text-[#09090B]'
                            : 'bg-[#18181B]/80 text-[#FAFAFA] border border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional GLB Import & Variants */}
              <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Box className="w-3.5 h-3.5 text-[#71717A] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-[11px] text-[#71717A] truncate">
                    {glbMeta ? glbMeta.name : 'Drop .GLB onto studio'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => glbInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-full bg-[#18181B] border border-white/[0.08] hover:border-white/25 text-[11px] font-medium text-[#FAFAFA] cursor-pointer shrink-0"
                >
                  Import .GLB
                </button>
              </div>

              {glbMeta?.variants?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {glbMeta.variants.map((v) => (
                    <button
                      key={v.index}
                      type="button"
                      onClick={() => setSelectedGlbVariant(v.index)}
                      aria-pressed={selectedGlbVariant === v.index}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
                        selectedGlbVariant === v.index
                          ? 'bg-white text-[#09090B] border-white'
                          : 'bg-[#18181B] text-[#A1A1AA] border-white/[0.08] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {v.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DESIGN (Target Zone, 3-Col Visual Vault Grid, Custom AI) */}
          {inspectorTab === 'design' && (
            <div className="space-y-4">
              {/* Target Zone Selector */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="studio-label">Target Zone</span>
                  <span className="font-mono text-[10px] text-[#A1A1AA]">
                    {activeZoneMeta.name}
                  </span>
                </div>
                <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
                  {allLivePlacements.map((p) => {
                    const active = activeZoneMeta.id === p.id;
                    const hasDesign = Boolean(slotDesigns[p.id]);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectZone(p.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 border transition-all duration-150 cursor-pointer inline-flex items-center gap-1.5 ${
                          active
                            ? 'bg-white text-[#09090B] border-white'
                            : 'bg-[#18181B] text-[#A1A1AA] border-white/[0.08] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {hasDesign && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              active ? 'bg-[#09090B]' : 'bg-white'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        <span>{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Source Switcher (Vault vs Custom AI) */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#09090B]/90 border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setDesignSourceMode('vault')}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    designSourceMode === 'vault'
                      ? 'bg-[#18181B] text-[#FAFAFA] border border-white/[0.08]'
                      : 'text-[#71717A] hover:text-[#FAFAFA]'
                  }`}
                >
                  Vault ({allDesigns.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDesignSourceMode('ai')}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    designSourceMode === 'ai'
                      ? 'bg-[#18181B] text-[#FAFAFA] border border-white/[0.08]'
                      : 'text-[#71717A] hover:text-[#FAFAFA]'
                  }`}
                >
                  <Sparkles className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                  <span>Custom AI</span>
                </button>
              </div>

              {designSourceMode === 'ai' ? (
                <div className="rounded-xl bg-[#18181B]/70 border border-white/[0.08] p-3">
                  <p className="text-[11px] text-[#A1A1AA] leading-relaxed mb-3">
                    Upload your own PNG, JPG, WebP, or SVG artwork for{' '}
                    <span className="text-[#FAFAFA] font-medium">
                      {activeZoneMeta.name.toLowerCase()}
                    </span>{' '}
                    with automatic background removal and stitch simulation.
                  </p>
                  <a
                    href="#design-vault"
                    className="studio-cta w-full h-10 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Open AI Digitizer Studio</span>
                  </a>
                </div>
              ) : (
                <>
                  {/* Minimal Search Bar */}
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={vaultSearch}
                      onChange={(e) => setVaultSearch(e.target.value)}
                      placeholder={`Search ${allDesigns.length} stitch packs...`}
                      aria-label="Search embroidery designs in 3D studio"
                      className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#18181B] border border-white/[0.08] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:border-white/30 focus:outline-none transition-colors"
                    />
                  </div>

                  {/* Category Filter Pills */}
                  <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
                    {DESIGN_CATEGORIES.filter(
                      (cat) => cat === 'All' || allDesigns.some((d) => d.category === cat),
                    ).map((cat) => {
                      const active = vaultCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setVaultCategory(cat)}
                          className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer ${
                            active
                              ? 'bg-white text-[#09090B]'
                              : 'bg-[#18181B] text-[#A1A1AA] border border-white/[0.06] hover:text-[#FAFAFA]'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>

                  {/* 3-Column Visual Grid */}
                  <div className="grid grid-cols-3 gap-2">
                    {filteredVaultDesigns.slice(0, 48).map((d) => {
                      const isPicked =
                        slotDesigns[activeZoneMeta.id] === d.id ||
                        (!activeZoneEnabled && designId === d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            setDesignId(d.id);
                            setLiveStatus(`Applied ${d.name} to ${activeZoneMeta.name}`);
                          }}
                          aria-pressed={isPicked}
                          title={d.name}
                          className={`group p-2 rounded-xl border text-left transition-all duration-200 cursor-pointer flex flex-col gap-1.5 ${
                            isPicked
                              ? 'border-white bg-[#222227] ring-1 ring-white/30'
                              : 'border-white/[0.06] bg-[#18181B] hover:border-white/25'
                          }`}
                        >
                          <div className="w-full aspect-square rounded-lg bg-[#121215] p-1.5 flex items-center justify-center overflow-hidden">
                            <div className="w-full h-full flex items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-110">
                              <EmbroideryArtwork
                                design={d}
                                onLightFabric={false}
                                withRelief={false}
                              />
                            </div>
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10px] font-medium text-[#FAFAFA] truncate leading-tight">
                              {d.name}
                            </span>
                            <span className="block font-mono text-[9.5px] text-[#71717A] truncate mt-0.5">
                              {d.id}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 3: PLACEMENT (5 Zones + Live Transform Hairline Sliders) */}
          {inspectorTab === 'placement' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="studio-label">Embroidery Zones</span>
                <span className="font-mono text-[11px] text-[#FAFAFA] tnum">
                  {activeEmbroiderySlots.length} active
                </span>
              </div>

              <div className="space-y-2">
                {allLivePlacements.map((p) => {
                  const assignedId = slotDesigns[p.id];
                  const enabled = Boolean(assignedId);
                  const assignedDesign = enabled ? resolveDesign(assignedId) : null;
                  const focused = activeZoneMeta.id === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl border flex items-stretch overflow-hidden transition-all duration-150 ${
                        focused
                          ? 'border-white bg-white/[0.07]'
                          : enabled
                          ? 'border-white/[0.14] bg-[#18181B]/90'
                          : 'border-white/[0.06] bg-[#18181B]/45'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectZone(p.id)}
                        aria-pressed={focused}
                        className="flex-1 px-2.5 py-2 text-left cursor-pointer min-w-0 flex items-center gap-2.5"
                      >
                        <span className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center p-1 bg-[#121215] border border-white/[0.08] overflow-hidden">
                          {assignedDesign ? (
                            <EmbroideryArtwork design={assignedDesign} withRelief={false} />
                          ) : (
                            <Plus className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium text-[#FAFAFA] truncate">
                            {p.name}
                          </span>
                          <span className="block text-[10.5px] text-[#71717A] truncate font-mono">
                            {assignedDesign ? assignedDesign.name : `+${formatNPR(p.addonPrice)}`}
                          </span>
                        </span>
                      </button>

                      {enabled && (
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectZone(p.id);
                            setInspectorTab('design');
                          }}
                          className="px-2.5 text-[10px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] border-l border-white/[0.06] cursor-pointer"
                        >
                          Swap
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          togglePlacementSlot(p.id);
                          if (!enabled) {
                            const camId = SLOT_CAMERA_MAP[p.id] || 'front';
                            setAutoSpin(false);
                            setViewPresetId(camId);
                            setPresetTrigger((n) => n + 1);
                          }
                        }}
                        aria-label={enabled ? `Remove ${p.name} design` : `Enable ${p.name} design`}
                        title={enabled ? 'Remove' : 'Add'}
                        className="w-10 border-l border-white/[0.06] inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer transition-colors"
                      >
                        {enabled ? (
                          <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              {activeZoneEnabled && (
                <div className="pt-4 border-t border-white/[0.08] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="studio-label">Adjust {activeZoneMeta.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        resetSlotTransform(activeZoneMeta.id);
                        setLiveStatus(`Reset ${activeZoneMeta.name} transform`);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[11px] text-[#A1A1AA]">Scale</span>
                        <span className="px-2 py-0.5 rounded-md bg-[#18181B] border border-white/[0.08] font-mono text-[11px] text-[#FAFAFA] tnum">
                          {Math.round(activeZoneTransform.scale * 100)}%
                        </span>
                      </div>
                      <StudioSlider
                        min={0.5}
                        max={1.6}
                        step={0.05}
                        value={activeZoneTransform.scale}
                        onChange={(e) =>
                          updateSlotTransform(activeZoneMeta.id, { scale: Number(e.target.value) })
                        }
                        aria-label={`${activeZoneMeta.name} artwork size`}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[11px] text-[#A1A1AA]">Rotation</span>
                        <span className="px-2 py-0.5 rounded-md bg-[#18181B] border border-white/[0.08] font-mono text-[11px] text-[#FAFAFA] tnum">
                          {Math.round(activeZoneTransform.rotation)}°
                        </span>
                      </div>
                      <StudioSlider
                        min={-180}
                        max={180}
                        step={5}
                        value={activeZoneTransform.rotation}
                        onChange={(e) =>
                          updateSlotTransform(activeZoneMeta.id, {
                            rotation: Number(e.target.value),
                          })
                        }
                        aria-label={`${activeZoneMeta.name} artwork rotation`}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] text-[#A1A1AA]">Offset X</span>
                          <span className="px-1.5 py-0.5 rounded-md bg-[#18181B] border border-white/[0.08] font-mono text-[10px] text-[#FAFAFA] tnum">
                            {(activeZoneTransform.offsetX * 100).toFixed(1)} cm
                          </span>
                        </div>
                        <StudioSlider
                          min={-0.06}
                          max={0.06}
                          step={0.004}
                          value={activeZoneTransform.offsetX}
                          onChange={(e) =>
                            updateSlotTransform(activeZoneMeta.id, {
                              offsetX: Number(e.target.value),
                            })
                          }
                          aria-label={`${activeZoneMeta.name} horizontal position`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] text-[#A1A1AA]">Offset Y</span>
                          <span className="px-1.5 py-0.5 rounded-md bg-[#18181B] border border-white/[0.08] font-mono text-[10px] text-[#FAFAFA] tnum">
                            {(activeZoneTransform.offsetY * 100).toFixed(1)} cm
                          </span>
                        </div>
                        <StudioSlider
                          min={-0.08}
                          max={0.08}
                          step={0.004}
                          value={activeZoneTransform.offsetY}
                          onChange={(e) =>
                            updateSlotTransform(activeZoneMeta.id, {
                              offsetY: Number(e.target.value),
                            })
                          }
                          aria-label={`${activeZoneMeta.name} vertical position`}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: FIT (Hairline Height/Weight Sliders, Live Mono Badges, Recommended Size Pill) */}
          {inspectorTab === 'fit' && (
            <div className="space-y-4">
              {/* Recommended Size Card */}
              <div className="rounded-xl bg-[#18181B] border border-white/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white text-[#09090B] font-mono text-[11px] font-semibold">
                    Recommended: {fit.recommendedSize} — {fit.fitLabel}
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#FAFAFA]">
                    Viewing {fit.activeSize}
                  </span>
                </div>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  {fit.fitSummary} {fit.hemNote}.
                </p>
              </div>

              {/* Height & Weight Hairline Sliders */}
              <div className="rounded-xl bg-[#18181B]/70 border border-white/[0.08] p-3.5 space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="fit-height" className="studio-label">
                      Height
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-[#121215] border border-white/[0.08] font-mono text-xs font-semibold text-[#FAFAFA] tnum">
                        {unit === 'cm' ? `${heightCm} cm` : cmToFeetInches(heightCm)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setUnit((u) => (u === 'cm' ? 'ft' : 'cm'))}
                        className="px-2 py-0.5 rounded-md bg-[#121215] border border-white/[0.08] hover:border-white/25 font-mono text-[10px] text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                      >
                        {unit === 'cm' ? 'ft' : 'cm'}
                      </button>
                    </div>
                  </div>
                  <StudioSlider
                    id="fit-height"
                    min={150}
                    max={198}
                    value={heightCm}
                    onChange={(e) => handleHeightChange(e.target.value)}
                    aria-label="Body height"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="fit-weight" className="studio-label">
                      Weight
                    </label>
                    <span className="px-2 py-0.5 rounded-md bg-[#121215] border border-white/[0.08] font-mono text-xs font-semibold text-[#FAFAFA] tnum">
                      {weightKg} kg
                    </span>
                  </div>
                  <StudioSlider
                    id="fit-weight"
                    min={42}
                    max={115}
                    value={weightKg}
                    onChange={(e) => handleWeightChange(e.target.value)}
                    aria-label="Body weight"
                  />
                </div>
              </div>

              {/* Garment Spec Strip */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[#18181B]/70 border border-white/[0.06] p-2.5 text-center">
                  <span className="block studio-label text-[9.5px]">Chest</span>
                  <span className="block font-mono text-xs font-semibold text-[#FAFAFA] mt-1 tnum">
                    {fit.specs.chestCm} cm
                  </span>
                </div>
                <div className="rounded-xl bg-[#18181B]/70 border border-white/[0.06] p-2.5 text-center">
                  <span className="block studio-label text-[9.5px]">Length</span>
                  <span className="block font-mono text-xs font-semibold text-[#FAFAFA] mt-1 tnum">
                    {fit.specs.lengthCm} cm
                  </span>
                </div>
                <div className="rounded-xl bg-[#18181B]/70 border border-white/[0.06] p-2.5 text-center">
                  <span className="block studio-label text-[9.5px]">Shoulder</span>
                  <span className="block font-mono text-xs font-semibold text-[#FAFAFA] mt-1 tnum">
                    {fit.specs.shoulderCm} cm
                  </span>
                </div>
              </div>

              {/* Interactive Size Matrix */}
              <div>
                <span className="studio-label block mb-2">Compare 3D Scale</span>
                <div className="grid grid-cols-4 gap-2">
                  {fit.sizeMatrix.map((item) => {
                    const isViewing = item.size === fit.activeSize;
                    return (
                      <button
                        key={item.size}
                        type="button"
                        onClick={() => {
                          setManualSize(item.size);
                          setSize(item.size);
                          setLiveStatus(`Size ${item.size} (${item.fitLabel})`);
                        }}
                        aria-pressed={isViewing}
                        className={`p-2 rounded-xl border text-center transition-all duration-150 cursor-pointer ${
                          isViewing
                            ? 'bg-white text-[#09090B] border-white'
                            : 'bg-[#18181B] text-[#FAFAFA] border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        <span className="block font-mono text-xs font-bold">{item.size}</span>
                        <span className="block text-[9.5px] opacity-75 truncate mt-0.5">
                          {item.fitLabel.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={handleApplyFitSize}
                className="w-full h-10 rounded-xl border border-white/[0.14] bg-[#18181B] hover:border-white/35 text-xs font-medium text-[#FAFAFA] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                <span>Apply Size {fit.activeSize}</span>
              </button>
            </div>
          )}
        </div>

        {/* Sticky Inspector Footer */}
        <div className="px-4 py-3.5 border-t border-white/[0.08] bg-[#121215]/95 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="studio-label block">
              Total · {activeEmbroiderySlots.length}{' '}
              {activeEmbroiderySlots.length === 1 ? 'stitch' : 'stitches'}
            </span>
            <span className="font-mono text-base sm:text-lg font-bold text-[#FAFAFA] tracking-tight tnum">
              {formatNPR(currentPrice)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleAdd3dToBag}
            disabled={Boolean(unapprovedAiSlot)}
            className={`flex-1 max-w-[205px] h-11 px-4 rounded-xl text-xs font-semibold tracking-[-0.01em] inline-flex items-center justify-center gap-2 ${
              unapprovedAiSlot
                ? 'bg-white/10 text-[#71717A] cursor-not-allowed'
                : 'studio-cta cursor-pointer'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{unapprovedAiSlot ? 'Approve AI Stitch' : 'Add to Cart'}</span>
          </button>
        </div>
      </aside>
    </section>
  );
}
