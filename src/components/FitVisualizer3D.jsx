import { useState, useEffect, useRef, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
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
} from 'lucide-react';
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
  createStudioWaveFloorTextures,
  createOverheadSoftboxTexture,
  createCycBackdropTexture,
} from '../utils/studioMaterials3d';
import {
  fetchGlbManifest,
  loadGlbGarment,
  tintGlbGarment,
  applyGlbVariant,
  buildGlbZoneDecal,
} from '../utils/glbGarmentLoader';
import { disposeObject3D } from '../utils/threeHelpers';
import { EmbroideryArtwork } from './EmbroideryArtwork';

// Editorial studio camera angles framed to show the overhead circular softbox, floating garment, and contour floor
const VIEW_PRESETS = [
  { id: 'front', label: 'Front', azimuth: 0, polar: Math.PI * 0.478, dist: 1.88, targetY: 0.56 },
  { id: 'three-quarter', label: '3/4', azimuth: 0.36, polar: Math.PI * 0.468, dist: 1.92, targetY: 0.56 },
  { id: 'left-sleeve', label: 'L Sleeve', azimuth: Math.PI * 0.48, polar: Math.PI * 0.478, dist: 1.66, targetY: 0.56 },
  { id: 'right-sleeve', label: 'R Sleeve', azimuth: -Math.PI * 0.48, polar: Math.PI * 0.478, dist: 1.66, targetY: 0.56 },
  { id: 'back', label: 'Back', azimuth: Math.PI, polar: Math.PI * 0.478, dist: 1.86, targetY: 0.56 },
];

const SLOT_CAMERA_MAP = {
  'left-chest': 'front',
  'center-chest': 'front',
  'back-print': 'back',
  'left-sleeve': 'left-sleeve',
  'right-sleeve': 'right-sleeve',
};

const STITCH_ZOOM_TARGETS = {
  'left-chest': { azimuth: 0.16, polar: Math.PI * 0.478, dist: 0.98, targetY: 0.64, label: 'Left chest' },
  'center-chest': { azimuth: 0.0, polar: Math.PI * 0.478, dist: 1.04, targetY: 0.57, label: 'Center chest' },
  'back-print': { azimuth: Math.PI, polar: Math.PI * 0.478, dist: 1.06, targetY: 0.55, label: 'Back print' },
  'left-sleeve': { azimuth: Math.PI * 0.5, polar: Math.PI * 0.478, dist: 0.96, targetY: 0.57, label: 'Left sleeve' },
  'right-sleeve': { azimuth: -Math.PI * 0.5, polar: Math.PI * 0.478, dist: 0.96, targetY: 0.57, label: 'Right sleeve' },
};

const EMBROIDERY_SLOTS = ['left-chest', 'center-chest', 'back-print', 'left-sleeve', 'right-sleeve'];
const GARMENT_BASE_HEM_Y = 0.792;
const FLOAT_ELEVATION_Y = 0.155;

function drawCrispVectorBadge(ctx, size, design, isDarkFabric) {
  ctx.clearRect(0, 0, size, size);
  const primary =
    !isDarkFabric && (design.colors?.[0] || '').toUpperCase() === '#F5F5F2'
      ? '#14161A'
      : design.colors?.[0] || '#F5F5F2';
  const secondary = design.colors?.[1] || '#1F4BFF';
  const accent = design.colors?.[2] || '#FACC15';

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 256, size / 256);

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
  ctx.strokeRect(-72, -38, 144, 76);
  ctx.fillStyle = accent;
  ctx.font = '800 32px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MAKEIT', 0, 2);
  ctx.restore();
}

function loadCrispEmbroideryTexture(design, { isDarkFabric, maxAnisotropy }) {
  return new Promise((resolve) => {
    const finalize = (canvas) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.max(1, maxAnisotropy);
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
      resolve(tex);
    };

    if (design?.assetUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const natMax = Math.max(img.naturalWidth || 1024, img.naturalHeight || 1024);
        const texSize = natMax > 1024 ? 2048 : 1024;
        const canvas = document.createElement('canvas');
        canvas.width = texSize;
        canvas.height = texSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, texSize, texSize);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        const pad = Math.round(texSize * 0.025);
        const avail = texSize - pad * 2;
        const scale = Math.min(avail / Math.max(1, img.width), avail / Math.max(1, img.height));
        const dw = Math.round(img.width * scale);
        const dh = Math.round(img.height * scale);
        const dx = Math.round((texSize - dw) / 2);
        const dy = Math.round((texSize - dh) / 2);
        ctx.drawImage(img, dx, dy, dw, dh);
        finalize(canvas);
      };
      img.onerror = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 1024;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        drawCrispVectorBadge(ctx, 1024, design, isDarkFabric);
        finalize(canvas);
      };
      img.src = design.assetUrl;
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      drawCrispVectorBadge(ctx, 1024, design, isDarkFabric);
      finalize(canvas);
    }
  });
}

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
        alpha: false,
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
    renderer.setClearColor(0x0b0c0f, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // NeutralToneMapping keeps fabric dye colors accurate on screen (3 JS.md Accuracy guideline)
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0c0f);
    scene.fog = new THREE.Fog(0x0b0c0f, 4.6, 8.8);

    // Subtle soft studio IBL via PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.05);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.36;

    // 37 deg editorial studio lens framing the glowing overhead softbox edge, floating garment & contour floor
    const camera = new THREE.PerspectiveCamera(37, width / height, 0.08, 30);
    camera.position.set(0.0, 0.68, 1.88);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.56, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 0.85;
    controls.maxDistance = 2.85;
    controls.minPolarAngle = Math.PI * 0.22;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.85;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.4;
    controls.update();

    const handleControlStart = () => {
      sceneRef.current.cameraAnim = null;
      if (onUserInteract) onUserInteract();
    };
    controls.addEventListener('start', handleControlStart);

    // ================= DARK PHOTOGRAPHY STUDIO ARCHITECTURE =================
    const studioGroup = new THREE.Group();
    scene.add(studioGroup);

    // 1. Curved Matte Obsidian Cyclorama Backdrop
    const cycTex = createCycBackdropTexture();
    const cycWall = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.4, 4.2, 56, 1, true),
      new THREE.MeshBasicMaterial({
        map: cycTex,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    cycWall.position.y = 1.85;
    studioGroup.add(cycWall);

    // 2. Dark Topographic Contour Wave Studio Floor (matching reference image!)
    const waveFloorTex = createStudioWaveFloorTextures(maxAnisotropy);
    const studioFloor = new THREE.Mesh(
      new THREE.CircleGeometry(4.45, 72),
      new THREE.MeshStandardMaterial({
        map: waveFloorTex.map,
        roughnessMap: waveFloorTex.roughnessMap,
        normalMap: waveFloorTex.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.92,
        metalness: 0.08,
      }),
    );
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = 0.0;
    studioFloor.receiveShadow = true;
    studioGroup.add(studioFloor);

    // 3. Soft Elliptical Floating Garment Floor Shadow
    const contactShadowTex = createFloatingGarmentShadowTexture();
    const contactShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      }),
    );
    contactShadowMesh.rotation.x = -Math.PI / 2;
    contactShadowMesh.position.y = 0.002;
    studioGroup.add(contactShadowMesh);

    // 4. Luminous Circular Overhead Softbox Skylight (arching cleanly across the top of the frame!)
    const softboxTex = createOverheadSoftboxTexture();
    const softboxDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.32, 64),
      new THREE.MeshBasicMaterial({
        map: softboxTex,
        transparent: true,
        side: THREE.DoubleSide,
      }),
    );
    softboxDisc.rotation.x = Math.PI / 2;
    softboxDisc.position.set(0, 1.46, -0.06);
    studioGroup.add(softboxDisc);

    // Dark recessed architectural ceiling ring framing the circular overhead softbox
    const ceilingRing = new THREE.Mesh(
      new THREE.RingGeometry(1.18, 3.0, 64),
      new THREE.MeshStandardMaterial({
        color: 0x0b0c0f,
        roughness: 0.92,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
    );
    ceilingRing.rotation.x = Math.PI / 2;
    ceilingRing.position.set(0, 1.455, -0.06);
    studioGroup.add(ceilingRing);

    // ================= SOFT OVERHEAD STUDIO LIGHTING =================
    const shadowSize = window.innerWidth < 768 ? 1024 : 2048;

    // Primary Soft Overhead Key Light (emanating down from the circular ceiling softbox)
    const overheadKey = new THREE.DirectionalLight(0xfcfdff, 2.35);
    overheadKey.position.set(0.32, 3.8, 1.35);
    overheadKey.castShadow = true;
    overheadKey.shadow.mapSize.set(shadowSize, shadowSize);
    overheadKey.shadow.camera.near = 0.6;
    overheadKey.shadow.camera.far = 7.5;
    overheadKey.shadow.camera.left = -0.95;
    overheadKey.shadow.camera.right = 0.95;
    overheadKey.shadow.camera.top = 1.65;
    overheadKey.shadow.camera.bottom = -0.25;
    overheadKey.shadow.bias = -0.00035;
    overheadKey.shadow.normalBias = 0.012;
    overheadKey.shadow.radius = 7.5;
    scene.add(overheadKey);

    // Soft Sculpting Front-Left Bounce revealing fold topography on matte black fleece
    const frontFill = new THREE.DirectionalLight(0xd8e2f0, 0.76);
    frontFill.position.set(-1.9, 1.3, 2.2);
    scene.add(frontFill);

    // Twin Subtle Studio Rim Lights carving crisp drop-shoulder & sleeve edges off the dark cyc wall
    const rimLeft = new THREE.DirectionalLight(0xc2d5f0, 1.48);
    rimLeft.position.set(-2.0, 2.1, -2.0);
    scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(0xd5deeb, 1.05);
    rimRight.position.set(2.1, 1.85, -1.8);
    scene.add(rimRight);

    scene.add(new THREE.HemisphereLight(0xeef3fa, 0x101318, 0.28));

    // ================= PBR TEXTILE MATERIALS (440 GSM FLEECE, 2x2 RIB & JACQUARD JERSEY) =================
    const cottonPBR = createHeavyCottonPBRTextures(maxAnisotropy);
    const ribPBR = createRibKnitPBRTextures(maxAnisotropy);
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
      roughness: 0.91,
      roughnessMap: cottonPBR.roughnessMap,
      metalness: 0.0,
      normalMap: cottonPBR.normalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      sheen: 0.42,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color(0x5c6372),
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
      sheen: 0.34,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0x636c7e),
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
      sheen: 0.24,
      sheenRoughness: 0.82,
      vertexColors: true,
    });

    const ribMat = new THREE.MeshPhysicalMaterial({
      color: 0x16181c,
      roughness: 0.94,
      roughnessMap: ribPBR.roughnessMap,
      metalness: 0.0,
      normalMap: ribPBR.normalMap,
      normalScale: new THREE.Vector2(0.84, 0.84),
      sheen: 0.28,
      sheenRoughness: 0.86,
      sheenColor: new THREE.Color(0x4d5360),
      vertexColors: true,
    });

    const stitchMat = new THREE.MeshStandardMaterial({
      color: 0x353b47,
      roughness: 0.82,
      metalness: 0.0,
    });

    const cordMat = new THREE.MeshStandardMaterial({
      color: 0x3a3e46,
      roughness: 0.88,
      metalness: 0.0,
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
        roughness: 0.54,
        metalness: 0.02,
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
        const smooth = 1 - Math.exp(-7.5 * delta);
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
      st.controls.target.y = FLOAT_ELEVATION_Y + (isHoodie ? 0.43 : 0.36) * scaleY;
    }

    st.tshirtGroup.visible = !hasGlb && !isHoodie && !isJersey;
    st.hoodieGroup.visible = !hasGlb && isHoodie;
    st.jerseyGroup.visible = !hasGlb && isJersey;
    if (st.glbContainer) st.glbContainer.visible = hasGlb;

    // Update matte heavyweight cotton fleece/jersey color (rich charcoal-black lifts slightly under NeutralToneMapping so folds read dramatically like reference)
    const displayFabricHex = color.id === 'black' ? '#222429' : color.hex;
    const displayRibHex = color.id === 'black' ? '#17191d' : color.shadeHex;

    st.fabricMat.color.set(displayFabricHex);
    st.fabricMat.normalScale.set(isHoodie ? 0.62 : 0.48, isHoodie ? 0.62 : 0.48);
    st.fabricMat.sheenColor.set(color.isDark ? '#5c6475' : '#eceee9');
    st.ribMat.color.set(displayRibHex);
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
      st.innerLinerMat.color.set(color.hex).multiplyScalar(color.isDark ? 0.38 : 0.55);
    }
    if (st.stitchMat) {
      st.stitchMat.color.set(color.isDark ? '#343a46' : '#b4b7af');
    }
    // Tonal dark matte drawstrings matching the reference hoodie on Pitch Black
    st.cordMat.color.set(color.id === 'black' ? '#363940' : color.isDark ? '#c9ccd2' : '#3a3e46');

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

      if (cached) {
        mat.map = cached;
        mat.needsUpdate = true;
        showPatchNow();
      } else {
        if (teePatch) teePatch.visible = false;
        if (hoodiePatch) hoodiePatch.visible = false;
        if (jerseyPatch) jerseyPatch.visible = false;
        if (st.glbDecalMeshes[slotKey]) st.glbDecalMeshes[slotKey].visible = false;

        loadCrispEmbroideryTexture(slotDesign, {
          isDarkFabric: color.isDark,
          maxAnisotropy: st.maxAnisotropy,
        }).then((tex) => {
          if (!tex) return;
          if (cancelled) {
            tex.dispose();
            return;
          }
          if (st.textureCache.size > 24) {
            const firstKey = st.textureCache.keys().next().value;
            st.textureCache.get(firstKey)?.dispose?.();
            st.textureCache.delete(firstKey);
          }
          st.textureCache.set(cacheKey, tex);
          mat.map = tex;
          mat.needsUpdate = true;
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
      <div className="w-full h-[clamp(240px,54dvh,380px)] sm:h-[clamp(250px,58dvh,480px)] lg:h-[clamp(380px,calc(100dvh-10.75rem),620px)] flex flex-col items-center justify-center p-6 text-center bg-[#0b0c0f]">
        <div
          className="border border-white/20 flex items-center justify-center transition-all duration-200"
          style={{
            width: `${Math.round(145 * scaleX)}px`,
            height: `${Math.round(195 * scaleY)}px`,
            backgroundColor: color.hex,
          }}
        >
          <span className="text-xs font-semibold text-white/90 px-2 py-1 bg-black/60">
            Size {fit.activeSize} ({fit.fitLabel})
          </span>
        </div>
        <p className="mt-4 text-xs text-white/65">
          Proportional garment preview active (3D hardware acceleration unavailable on this device).
        </p>
      </div>
    );
  }

  return (
    <div className="w-full h-[clamp(240px,54dvh,380px)] sm:h-[clamp(250px,58dvh,480px)] lg:h-[clamp(380px,calc(100dvh-10.75rem),620px)] relative select-none">
      <div
        ref={containerRef}
        className={`w-full h-full cursor-grab active:cursor-grabbing ${
          touchRotateUnlocked ? '' : 'max-lg:pointer-events-none'
        }`}
        aria-label="Interactive 3D dark studio clothing customizer. Drag 360 degrees to orbit, scroll to zoom, or click an embroidery patch to inspect."
      />

      {glbLoading && (
        <div className="absolute inset-0 bg-[#0B0C0E]/75 flex items-center justify-center z-20">
          <span className="px-4 py-2 bg-[#0B0C0E] border border-white/20 text-xs font-semibold uppercase tracking-[0.08em] text-[#F5F5F2]">
            Loading UV-mapped GLB garment...
          </span>
        </div>
      )}

      {hoveredPatch && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 bg-[#0B0C0E]/90 border border-white/25 text-xs text-[#F5F5F2] inline-flex items-center gap-1.5">
          <ZoomIn className="w-3.5 h-3.5 text-white/80 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-semibold">{hoveredPatch.placementName}:</span>
          <span className="text-[#D6D8DD]">{hoveredPatch.designName}</span>
          <span className="text-white/70">(click to zoom)</span>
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
          className="btn-press absolute top-3 right-3 px-3.5 py-1.5 bg-[#F5F5F2] text-[#0B0C0E] text-xs font-semibold uppercase tracking-[0.06em] hover:bg-[#1F4BFF] hover:text-[#F5F5F2] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Full garment view</span>
        </button>
      )}
    </div>
  );
}

export function FitVisualizer3D() {
  const {
    theme,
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
    setCartOpen,
    showToast,
  } = useStore();

  const [panelTab, setPanelTab] = useState('customize'); // 'customize' | 'fit'
  const [heightCm, setHeightCm] = useState(173);
  const [weightKg, setWeightKg] = useState(66);
  const [unit, setUnit] = useState('cm');
  const [manualSize, setManualSize] = useState(null);
  const [viewPresetId, setViewPresetId] = useState('front');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [autoSpin, setAutoSpin] = useState(false);
  // Mobile scroll-trap guard: keep page vertically scrollable over 3D canvas until user taps "Rotate 3D"
  const [touchRotateUnlocked, setTouchRotateUnlocked] = useState(false);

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
    showToast(`Applied Size ${fit.activeSize} (${fit.fitLabel}) to customizer`);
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
      ? 'Matchday Football Jersey'
      : 'Oversized T-Shirt';

  return (
    <section
      id="fit-visualizer"
      aria-labelledby="fit-heading"
      className="bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] border-b border-[#DFDFDC] dark:border-[#242730] transition-colors duration-200"
    >
      {/* Screen-reader live region announcing configuration changes (3 JS.md accessibility rule) */}
      <div className="sr-only" role="status" aria-live="polite">
        {liveStatus}
      </div>

      <div className="max-w-[1400px] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-8 border-b border-[#DFDFDC] dark:border-[#242730]">
          <div>
            <h2
              id="fit-heading"
              className="font-display text-[clamp(1.75rem,1.25rem+2vw,2.75rem)] font-extrabold tracking-[-0.03em] text-[#0B0C0E] dark:text-[#F5F5F2] leading-[1.04]"
            >
              3D studio customizer & fit guide
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#52565E] dark:text-[#9DA1AA] max-w-[62ch]">
              Orbit 360° around our floating heavyweight hoodie and oversized tee, place designs
              across front, back, and sleeves, fine-tune scale, position, and rotation live, or
              import your own UV-mapped GLB garment.
            </p>
          </div>

          {/* Garment Switcher (full-width equal buttons on mobile) */}
          <div
            className="grid grid-cols-3 md:inline-flex w-full md:w-auto border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419]"
            role="group"
            aria-label="3D studio garment model"
          >
            {GARMENT_LIST.map((g, idx) => {
              const active = g.id === garmentId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setGarmentId(g.id);
                    setLiveStatus(`Garment: ${g.name}`);
                  }}
                  aria-pressed={active}
                  className={`min-h-[44px] sm:min-h-[38px] px-2.5 sm:px-4 py-2 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.05em] transition-colors cursor-pointer whitespace-nowrap truncate ${
                    idx > 0 ? 'border-l border-[#DFDFDC] dark:border-[#242730]' : ''
                  } ${
                    active
                      ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                      : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  {g.shortName}
                </button>
              );
            })}
          </div>
        </div>

        {/* 12-Col Studio Layout */}
        <div className="mt-8 lg:mt-10 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-start">
          {/* LEFT 7 COLS: Dark Photography Studio Stage (supports drag-and-drop .GLB import!) */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer?.files?.[0];
              if (file && (file.name.toLowerCase().endsWith('.glb') || file.name.toLowerCase().endsWith('.gltf'))) {
                handleImportGlbFile(file);
              }
            }}
            className="lg:col-span-7 min-w-0 max-w-full lg:sticky lg:top-20 border border-[#DFDFDC] dark:border-[#242730] bg-[#0B0C0F] text-[#F5F5F2] relative flex flex-col justify-between overflow-hidden"
          >
            {/* Top Camera & GLB Import Bar (single-row swipe strip on mobile, never wraps into 3 rows) */}
            <div className="px-3 sm:px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 text-xs z-10 bg-[#0B0C0F]/95 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1.5 shrink-0">
                {VIEW_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setAutoSpin(false);
                      setViewPresetId(preset.id);
                      setPresetTrigger((n) => n + 1);
                    }}
                    aria-pressed={!autoSpin && viewPresetId === preset.id}
                    className={`min-h-[38px] sm:min-h-[30px] px-3 sm:px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      !autoSpin && viewPresetId === preset.id
                        ? 'bg-[#1F4BFF] text-[#F5F5F2]'
                        : 'bg-white/10 text-[#D6D8DD] hover:bg-white/20'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAutoSpin((s) => !s)}
                  aria-pressed={autoSpin}
                  aria-label="Toggle automatic 360 degree rotation"
                  className={`inline-flex items-center gap-1 min-h-[38px] sm:min-h-[30px] px-3 sm:px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    autoSpin
                      ? 'bg-[#F5F5F2] text-[#0B0C0E]'
                      : 'bg-white/10 text-[#D6D8DD] hover:bg-white/20'
                  }`}
                >
                  <RotateCw className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                  <span>Spin</span>
                </button>
              </div>

              {/* Custom UV-Mapped GLB Import Action */}
              <div className="flex items-center gap-1.5 shrink-0">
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
                <button
                  type="button"
                  onClick={() => glbInputRef.current?.click()}
                  title="Import your own UV-mapped .glb hoodie or T-shirt (or drag & drop onto canvas)"
                  className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[30px] px-3 sm:px-2.5 py-1.5 border border-white/20 text-[11px] font-semibold text-[#F5F5F2] hover:border-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                  <span>Import .GLB</span>
                </button>
                {importedGlbs[garmentId] && (
                  <button
                    type="button"
                    onClick={handleClearImportedGlb}
                    title="Return to MakeIt Studio 3D mesh"
                    aria-label="Remove imported GLB model"
                    className="inline-flex items-center justify-center w-9 h-9 sm:w-7 sm:h-7 border border-white/20 text-white/75 hover:text-white hover:border-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* 3D WebGL Dark Photography Studio Canvas */}
            <div className="relative flex-1 flex items-center justify-center">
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
                  setPanelTab('customize');
                }}
                onResetFullView={() => setViewPresetId('front')}
                touchRotateUnlocked={touchRotateUnlocked}
              />

              {/* Mobile Scroll-Safe 3D Rotation Unlock Toggle (< lg only) */}
              <button
                type="button"
                onClick={() => setTouchRotateUnlocked((u) => !u)}
                aria-pressed={touchRotateUnlocked}
                className={`lg:hidden absolute top-3 right-3 z-20 min-h-[38px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  touchRotateUnlocked
                    ? 'bg-[#1F4BFF] border-[#1F4BFF] text-white'
                    : 'bg-[#0B0C0E]/88 border-white/25 text-[#F5F5F2]'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{touchRotateUnlocked ? 'Lock page scroll' : 'Tap to rotate 3D'}</span>
              </button>

              {/* Bottom Studio Telemetry Strip (flex layout prevents overlap on narrow mobile screens) */}
              <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 bg-[#0B0C0E]/85 border border-white/15 text-[11px] tnum min-w-0">
                  <span className="text-[#9DA1AA] block text-[10px] uppercase tracking-[0.08em] truncate">
                    {glbMeta ? `GLB: ${glbMeta.name}` : 'Studio 3D mesh'}
                  </span>
                  <span className="font-semibold text-[#F5F5F2] block truncate">
                    {activeGarmentTitle}, {currentColor.name} ({fit.activeSize})
                  </span>
                </div>

                <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 bg-[#0B0C0E]/85 border border-white/15 text-[11px] text-right tnum shrink-0">
                  <span className="text-[#9DA1AA] block text-[10px] uppercase tracking-[0.08em]">
                    Zones ({activeEmbroiderySlots.length})
                  </span>
                  <span className="font-semibold text-[#F5F5F2]">
                    {formatNPR(currentPrice)}
                  </span>
                </div>
              </div>
            </div>

            {/* Optional KHR_materials_variants Strip when Imported GLB Declares Variants */}
            {glbMeta?.variants?.length > 0 && (
              <div className="px-4 py-2.5 border-t border-white/10 bg-[#121419] flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[11px] uppercase tracking-[0.06em] text-[#9DA1AA] font-semibold">
                  GLB Variants:
                </span>
                {glbMeta.variants.map((v) => (
                  <button
                    key={v.index}
                    type="button"
                    onClick={() => setSelectedGlbVariant(v.index)}
                    aria-pressed={selectedGlbVariant === v.index}
                    className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                      selectedGlbVariant === v.index
                        ? 'border-[#1F4BFF] bg-[#1F4BFF] text-white'
                        : 'border-white/20 text-[#D6D8DD] hover:border-white'
                    }`}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT 5 COLS: Interactive 3D Customizer Controls & Fit Guide Tabs */}
          <div className="lg:col-span-5 min-w-0 max-w-full flex flex-col gap-5">
            {/* Mode Switcher Tabs */}
            <div
              className="grid grid-cols-2 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419]"
              role="tablist"
              aria-label="3D Studio mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={panelTab === 'customize'}
                onClick={() => setPanelTab('customize')}
                className={`py-3 px-4 text-xs font-semibold uppercase tracking-[0.08em] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  panelTab === 'customize'
                    ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                    : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Customize 3D</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={panelTab === 'fit'}
                onClick={() => setPanelTab('fit')}
                className={`py-3 px-4 text-xs font-semibold uppercase tracking-[0.08em] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer border-l border-[#DFDFDC] dark:border-[#242730] ${
                  panelTab === 'fit'
                    ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                    : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>3D Fit Guide</span>
              </button>
            </div>

            {panelTab === 'customize' ? (
              <div className="space-y-5 min-w-0 max-w-full">
                {/* 1. Garment Color Swatches (3 JS.md accessible fieldset + swatch + name + accuracy note) */}
                <fieldset className="min-w-0 w-full max-w-full border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <legend className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                      Garment color
                    </legend>
                    <span className="text-xs font-medium text-[#52565E] dark:text-[#9DA1AA]">
                      {currentColor.name}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {COLORS.map((c) => {
                      const active = c.id === colorId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setColorId(c.id);
                            setLiveStatus(`Garment color: ${c.name}`);
                          }}
                          className={`min-h-[44px] px-3 py-2.5 border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                            active
                              ? 'border-[#1F4BFF] bg-[#FAFAFA] dark:bg-[#1A1E28] text-[#0B0C0E] dark:text-[#F5F5F2]'
                              : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#52565E] dark:text-[#9DA1AA] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                          }`}
                        >
                          <span
                            className="w-4 h-4 shrink-0 border border-black/20 dark:border-white/25 inline-flex items-center justify-center"
                            style={{ backgroundColor: c.hex }}
                          >
                            {active && (
                              <Check
                                className={`w-2.5 h-2.5 ${c.isDark ? 'text-white' : 'text-black'}`}
                                strokeWidth={3}
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span className="text-xs font-semibold">{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2.5 text-[11px] text-[#52565E] dark:text-[#9DA1AA]">
                    Fabric colors may vary slightly on screen depending on lighting and display calibration.
                  </p>
                </fieldset>

                {/* 2. 5-Zone Placement Selector (Front Left, Front Center, Back, Left Sleeve, Right Sleeve) */}
                <fieldset className="min-w-0 w-full max-w-full border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <legend className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                      Placement zone
                    </legend>
                    <span className="text-[11px] font-semibold text-[#1F4BFF] dark:text-[#5E86FF] tnum">
                      {activeEmbroiderySlots.length} active
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
                    {allLivePlacements.map((p) => {
                      const assignedId = slotDesigns[p.id];
                      const enabled = Boolean(assignedId);
                      const assignedDesign = enabled ? resolveDesign(assignedId) : null;
                      const focused = activeZoneMeta.id === p.id;
                      return (
                        <div
                          key={p.id}
                          className={`border flex items-stretch transition-colors ${
                            focused
                              ? 'border-[#1F4BFF] bg-[#FAFAFA] dark:bg-[#1A1E28]'
                              : enabled
                              ? 'border-[#0B0C0E] dark:border-[#525A6C] bg-[#FAFAFA] dark:bg-[#0B0C0E]'
                              : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA]/60 dark:bg-[#0B0C0E]/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectZone(p.id)}
                            aria-pressed={focused}
                            className="flex-1 px-2.5 py-2 text-left cursor-pointer min-w-0 flex items-center gap-2.5"
                          >
                            <span
                              className={`w-8 h-8 shrink-0 flex items-center justify-center p-1 border overflow-hidden ${
                                assignedDesign
                                  ? 'bg-[#14171F] border-black/15 dark:border-white/15'
                                  : 'bg-[#F2F2EF] dark:bg-[#181B22] border-[#DFDFDC] dark:border-[#242730] text-[#767B85]'
                              }`}
                            >
                              {assignedDesign ? (
                                <EmbroideryArtwork design={assignedDesign} withRelief={false} />
                              ) : (
                                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-bold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                                {p.name}
                              </span>
                              <span className="block text-[10px] text-[#52565E] dark:text-[#9DA1AA] truncate">
                                {assignedDesign ? assignedDesign.name : 'Empty'}
                              </span>
                            </span>
                          </button>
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
                            className={`min-w-[44px] px-2.5 border-l border-[#DFDFDC] dark:border-[#242730] inline-flex items-center justify-center cursor-pointer ${
                              enabled
                                ? 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#DC2626]'
                                : 'text-[#1F4BFF] hover:bg-[#1F4BFF] hover:text-white'
                            }`}
                          >
                            {enabled ? (
                              <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                            ) : (
                              <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* 3. Live Artwork Size, Position (X/Y) & Rotation Sliders */}
                  {activeZoneEnabled && (
                    <div className="pt-4 border-t border-[#DFDFDC] dark:border-[#242730] space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                          Adjust {activeZoneMeta.name.toLowerCase()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            resetSlotTransform(activeZoneMeta.id);
                            setLiveStatus(`Reset ${activeZoneMeta.name} artwork transform`);
                          }}
                          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 text-[11px] font-semibold text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                        <label className="block">
                          <span className="flex justify-between text-[11px] text-[#52565E] dark:text-[#9DA1AA] mb-1 tnum">
                            <span>Size</span>
                            <span className="font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                              {Math.round(activeZoneTransform.scale * 100)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min={0.5}
                            max={1.6}
                            step={0.05}
                            value={activeZoneTransform.scale}
                            onChange={(e) =>
                              updateSlotTransform(activeZoneMeta.id, { scale: Number(e.target.value) })
                            }
                            aria-label={`${activeZoneMeta.name} artwork size`}
                            className="fit-slider"
                          />
                        </label>

                        <label className="block">
                          <span className="flex justify-between text-[11px] text-[#52565E] dark:text-[#9DA1AA] mb-1 tnum">
                            <span>Rotation</span>
                            <span className="font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                              {Math.round(activeZoneTransform.rotation)}°
                            </span>
                          </span>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={5}
                            value={activeZoneTransform.rotation}
                            onChange={(e) =>
                              updateSlotTransform(activeZoneMeta.id, { rotation: Number(e.target.value) })
                            }
                            aria-label={`${activeZoneMeta.name} artwork rotation`}
                            className="fit-slider"
                          />
                        </label>

                        <label className="block">
                          <span className="flex justify-between text-[11px] text-[#52565E] dark:text-[#9DA1AA] mb-1 tnum">
                            <span>Position X</span>
                            <span className="font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                              {(activeZoneTransform.offsetX * 100).toFixed(1)} cm
                            </span>
                          </span>
                          <input
                            type="range"
                            min={-0.06}
                            max={0.06}
                            step={0.004}
                            value={activeZoneTransform.offsetX}
                            onChange={(e) =>
                              updateSlotTransform(activeZoneMeta.id, { offsetX: Number(e.target.value) })
                            }
                            aria-label={`${activeZoneMeta.name} horizontal position`}
                            className="fit-slider"
                          />
                        </label>

                        <label className="block">
                          <span className="flex justify-between text-[11px] text-[#52565E] dark:text-[#9DA1AA] mb-1 tnum">
                            <span>Position Y</span>
                            <span className="font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                              {(activeZoneTransform.offsetY * 100).toFixed(1)} cm
                            </span>
                          </span>
                          <input
                            type="range"
                            min={-0.08}
                            max={0.08}
                            step={0.004}
                            value={activeZoneTransform.offsetY}
                            onChange={(e) =>
                              updateSlotTransform(activeZoneMeta.id, { offsetY: Number(e.target.value) })
                            }
                            aria-label={`${activeZoneMeta.name} vertical position`}
                            className="fit-slider"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {/* 4. Instant Vault Design Picker directly inside the 3D Studio */}
                  <div className="pt-4 border-t border-[#DFDFDC] dark:border-[#242730] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                        Design for {activeZoneMeta.name.toLowerCase()}
                      </span>
                      <a
                        href="#design-vault"
                        className="text-[11px] font-semibold text-[#1F4BFF] dark:text-[#5E86FF] hover:underline"
                      >
                        Upload AI artwork
                      </a>
                    </div>

                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-[#52565E] dark:text-[#9DA1AA] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={vaultSearch}
                        onChange={(e) => setVaultSearch(e.target.value)}
                        placeholder={`Search ${allDesigns.length} vault designs...`}
                        aria-label="Search embroidery designs in 3D studio"
                        className="w-full min-h-[42px] pl-8 pr-3 py-2 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-xs text-[#0B0C0E] dark:text-[#F5F5F2] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2] focus:outline-none"
                      />
                    </div>

                    <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
                      {DESIGN_CATEGORIES.filter(
                        (cat) => cat === 'All' || allDesigns.some((d) => d.category === cat),
                      ).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setVaultCategory(cat)}
                          className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${
                            vaultCategory === cat
                              ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] border-[#0B0C0E] dark:border-[#F5F5F2]'
                              : 'bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#52565E] dark:text-[#9DA1AA] border-[#DFDFDC] dark:border-[#242730]'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[240px] overflow-y-auto pr-1 vault-scroll">
                      {filteredVaultDesigns.slice(0, 36).map((d) => {
                        const isPicked = slotDesigns[activeZoneMeta.id] === d.id || (!activeZoneEnabled && designId === d.id);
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
                            className={`p-1.5 border text-left transition-colors cursor-pointer ${
                              isPicked
                                ? 'border-[#1F4BFF] bg-[#0B0C0E] dark:bg-[#1F4BFF] text-[#F5F5F2]'
                                : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                            }`}
                          >
                            <div
                              className={`w-full aspect-square p-1 mb-1 flex items-center justify-center ${
                                isPicked ? 'bg-[#181B22] dark:bg-black/30' : 'bg-[#F2F2EF] dark:bg-[#181B22]'
                              }`}
                            >
                              <EmbroideryArtwork
                                design={d}
                                onLightFabric={!isPicked && theme !== 'dark'}
                                withRelief={false}
                              />
                            </div>
                            <span className="block text-[10px] font-semibold truncate">{d.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </fieldset>

                {/* 5. UV-Mapped GLB Asset Status + Add to Bag CTA */}
                <div className="border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2 min-w-0">
                      <Box className="w-4 h-4 text-[#1F4BFF] dark:text-[#5E86FF] shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                          {glbMeta ? `Loaded GLB: ${glbMeta.name}` : 'Studio 3D mesh active'}
                        </p>
                        <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA]">
                          {glbMeta
                            ? `Materials: ${glbMeta.materialNames.slice(0, 4).join(', ')}`
                            : 'Supports UV-mapped .glb import (Fabric, Ribbing, Drawstring)'}
                        </p>
                      </div>
                    </div>
                    <span className="font-display text-lg font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum shrink-0">
                      {formatNPR(currentPrice)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleAdd3dToBag}
                    disabled={Boolean(unapprovedAiSlot)}
                    className={`btn-press w-full py-3.5 px-5 font-semibold text-xs sm:text-sm uppercase tracking-[0.08em] inline-flex items-center justify-center gap-2 ${
                      unapprovedAiSlot
                        ? 'bg-[#DFDFDC] dark:bg-[#242730] text-[#52565E] cursor-not-allowed'
                        : 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] cursor-pointer'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      {unapprovedAiSlot
                        ? 'Approve AI stitch preview first'
                        : `Add custom ${activeGarmentTitle.split(' ').pop().toLowerCase()} to bag`}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              /* TAB 2: 3D HEIGHT & WEIGHT FIT GUIDE */
              <div className="space-y-5">
                <div className="border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] p-6 space-y-6">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <label
                        htmlFor="fit-height"
                        className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]"
                      >
                        Height
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-xl font-bold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                          {unit === 'cm' ? `${heightCm} cm` : cmToFeetInches(heightCm)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setUnit((u) => (u === 'cm' ? 'ft' : 'cm'))}
                          className="min-h-[36px] px-2.5 py-1 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] text-[11px] font-semibold text-[#52565E] dark:text-[#9DA1AA] cursor-pointer"
                        >
                          {unit === 'cm' ? 'ft / in' : 'cm'}
                        </button>
                      </div>
                    </div>
                    <input
                      id="fit-height"
                      type="range"
                      min={150}
                      max={198}
                      value={heightCm}
                      onChange={(e) => handleHeightChange(e.target.value)}
                      className="fit-slider"
                    />
                    <div className="flex justify-between text-[11px] text-[#52565E] dark:text-[#9DA1AA] mt-2 tnum">
                      <span>150 cm (4' 11")</span>
                      <span>174 cm (5' 9")</span>
                      <span>198 cm (6' 6")</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <label
                        htmlFor="fit-weight"
                        className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]"
                      >
                        Weight
                      </label>
                      <span className="font-display text-xl font-bold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                        {weightKg} kg
                      </span>
                    </div>
                    <input
                      id="fit-weight"
                      type="range"
                      min={42}
                      max={115}
                      value={weightKg}
                      onChange={(e) => handleWeightChange(e.target.value)}
                      className="fit-slider"
                    />
                    <div className="flex justify-between text-[11px] text-[#52565E] dark:text-[#9DA1AA] mt-2 tnum">
                      <span>42 kg</span>
                      <span>78 kg</span>
                      <span>115 kg</span>
                    </div>
                  </div>
                </div>

                <div className="border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] p-6 space-y-5">
                  <div>
                    <p className="text-xs text-[#52565E] dark:text-[#9DA1AA]">
                      {manualSize && manualSize !== fit.recommendedSize
                        ? `Comparing Size ${fit.activeSize} (Recommended: ${fit.recommendedSize})`
                        : 'Recommended size for your build'}
                    </p>
                    <div className="mt-1 flex items-baseline gap-3">
                      <span className="font-display text-4xl font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2]">
                        Size {fit.activeSize}
                      </span>
                      <span className="px-2.5 py-0.5 bg-[#0D7A4F] text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.06em]">
                        {fit.fitLabel}
                      </span>
                    </div>
                    <p className="mt-2.5 text-sm text-[#52565E] dark:text-[#9DA1AA] leading-relaxed">
                      {fit.fitSummary} {fit.hemNote}.
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#DFDFDC] dark:border-[#242730] grid grid-cols-3 gap-3 text-xs tnum">
                    <div>
                      <span className="text-[#52565E] dark:text-[#9DA1AA] block">Half chest</span>
                      <span className="text-sm font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                        {fit.specs.chestCm} cm
                      </span>
                    </div>
                    <div>
                      <span className="text-[#52565E] dark:text-[#9DA1AA] block">Body length</span>
                      <span className="text-sm font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                        {fit.specs.lengthCm} cm
                      </span>
                    </div>
                    <div>
                      <span className="text-[#52565E] dark:text-[#9DA1AA] block">Shoulder</span>
                      <span className="text-sm font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                        {fit.specs.shoulderCm} cm
                      </span>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] mb-2">
                      Tap a size to preview scale in 3D
                    </p>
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
                            className={`p-2 border text-center transition-colors cursor-pointer ${
                              isViewing
                                ? 'border-[#1F4BFF] bg-[#1F4BFF] text-[#F5F5F2]'
                                : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                            }`}
                          >
                            <span className="block text-sm font-bold">{item.size}</span>
                            <span className="block text-[10px] opacity-80 truncate">
                              {item.fitLabel.split(' ')[0]}
                            </span>
                            {item.isRecommended && (
                              <span
                                className={`block text-[9px] font-bold mt-0.5 uppercase tracking-[0.06em] ${
                                  isViewing ? 'text-[#F5F5F2]' : 'text-[#0D7A4F] dark:text-[#34D399]'
                                }`}
                              >
                                Best fit
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyFitSize}
                    className="btn-press w-full py-3.5 px-5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] font-semibold text-xs sm:text-sm uppercase tracking-[0.08em] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                    <span>Use Size {fit.activeSize} in studio</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
