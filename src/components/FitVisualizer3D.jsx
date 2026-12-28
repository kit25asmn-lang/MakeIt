import { useState, useEffect, useRef, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCw, Check, ZoomIn, Maximize2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { GARMENT_LIST, SIZES } from '../data/garments';
import { calculateFit, cmToFeetInches } from '../utils/fitCalculator';
import {
  buildOversizedTeeGroup,
  buildHeavyweightHoodieGroup,
  buildConformalPatchGeometry,
} from '../utils/garment3dBuilder';
import {
  createHeavyCottonPBRTextures,
  createRibKnitPBRTextures,
  createFloatingGarmentShadowTexture,
  createWovenNeckLabelTexture,
} from '../utils/studioMaterials3d';
import { disposeObject3D } from '../utils/threeHelpers';

// Close-up editorial framing centered on the standalone floating T-shirt / Hoodie
const VIEW_PRESETS = [
  { id: 'front', label: 'Front', azimuth: 0, polar: Math.PI * 0.475, dist: 1.56, targetY: 0.50 },
  { id: 'three-quarter', label: '3/4', azimuth: 0.44, polar: Math.PI * 0.46, dist: 1.60, targetY: 0.50 },
  { id: 'side', label: 'Side', azimuth: Math.PI / 2, polar: Math.PI * 0.475, dist: 1.58, targetY: 0.50 },
  { id: 'back', label: 'Back', azimuth: Math.PI, polar: Math.PI * 0.475, dist: 1.54, targetY: 0.50 },
];

// Close-up Raycaster stitch-inspection presets calibrated to standalone garment space (hem y = 0.14)
const STITCH_ZOOM_TARGETS = {
  'left-chest': { azimuth: 0.20, polar: Math.PI * 0.475, dist: 0.90, targetY: 0.62, label: 'Left chest' },
  'center-chest': { azimuth: 0.0, polar: Math.PI * 0.475, dist: 0.96, targetY: 0.55, label: 'Center chest' },
  'back-print': { azimuth: Math.PI, polar: Math.PI * 0.475, dist: 0.96, targetY: 0.52, label: 'Back print' },
};

const EMBROIDERY_SLOTS = ['left-chest', 'center-chest', 'back-print'];
const GARMENT_BASE_HEM_Y = 0.792;
const FLOAT_ELEVATION_Y = 0.14;

/**
 * Draws a razor-sharp 1024x1024 stitched badge for vector-only vault designs without a raster PNG.
 */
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
 * Loads a razor-sharp embroidery texture directly with SRGBColorSpace and max anisotropic filtering.
 */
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

/**
 * Computes responsive 3D garment dimensions directly from user Height (cm),
 * Weight (kg), and active Size (S–XL) so the floating T-shirt or Hoodie grows
 * visibly and proportionally in length, chest width, and drape depth.
 */
function computeGarmentScaleTarget(heightCm, weightKg, activeSize) {
  const heightRatio = Math.max(0, Math.min(1, (heightCm - 150) / 48)); // 150..198 cm
  const weightRatio = Math.max(0, Math.min(1, (weightKg - 42) / 73)); // 42..115 kg
  const sizeIdx = Math.max(0, SIZES.indexOf(activeSize)); // 0..3
  const sizeOffset = sizeIdx - 1; // -1 (S), 0 (M), +1 (L), +2 (XL)

  const scaleX = Math.max(
    0.78,
    Math.min(1.30, 0.82 + weightRatio * 0.32 + heightRatio * 0.05 + sizeOffset * 0.055),
  );
  const scaleY = Math.max(
    0.80,
    Math.min(1.24, 0.84 + heightRatio * 0.28 + weightRatio * 0.04 + sizeOffset * 0.045),
  );
  const scaleZ = Math.max(
    0.82,
    Math.min(1.24, 0.85 + weightRatio * 0.26 + sizeOffset * 0.045),
  );

  return { scaleX, scaleY, scaleZ };
}

/**
 * Standalone floating 3D Ghost-Mannequin Garment Viewer:
 * - Renders ONLY the Oversized T-Shirt or Heavyweight Hoodie (no 3D human figure)
 * - Smoothly grows in length, width & drape depth according to Height, Weight & Size (S–XL)
 * - Heavyweight cotton fleece/jersey & 2x2 rib-knit PBR normal + roughness + baked vertex AO
 * - Soft studio lighting + minimal dark-grey circular pedestal + dynamic floating contact shadow
 * - Razor-sharp conformal embroidery decals (+0.003 m) with click-to-zoom Raycaster inspection
 */
function ThreeFitStage({
  fit,
  heightCm,
  weightKg,
  garmentId,
  color,
  activeEmbroiderySlots,
  cameraPreset,
  presetTrigger,
  autoSpin,
  onUserInteract,
  onInspectSlot,
  onResetFullView,
}) {
  const containerRef = useRef(null);
  const [webglReady, setWebglReady] = useState(true);
  const [sceneReady, setSceneReady] = useState(false);
  const [hoveredPatch, setHoveredPatch] = useState(null);
  const [zoomedSlot, setZoomedSlot] = useState(null);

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
    garmentScaleGroup: null,
    contactShadowMesh: null,
    tshirtGroup: null,
    hoodieGroup: null,
    patchMeshes: { tshirt: {}, hoodie: {} },
    patchWidthKeys: { tshirt: {}, hoodie: {} },
    patchMats: null,
    fabricMat: null,
    ribMat: null,
    stitchMat: null,
    innerLinerMat: null,
    cordMat: null,
    textureCache: new Map(),
    targetScale: new THREE.Vector3(1, 1, 1),
    cameraAnim: null,
    visible: true,
    pointerDownPos: { x: 0, y: 0 },
  });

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
      targetY: preset.targetY ?? 0.50,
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

  // Initialize crisp WebGL studio scene, RoomEnvironment, soft 3-point lighting & standalone garments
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

    const width = container.clientWidth || 560;
    const height = container.clientHeight || 530;
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy() || 8;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // RoomEnvironment studio softbox IBL via PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.44;

    // 36 deg studio product lens tightly framing the standalone garment + pedestal
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.08, 25);
    camera.position.set(0.68, 0.70, 1.44);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.50, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 0.85;
    controls.maxDistance = 2.65;
    controls.minPolarAngle = Math.PI * 0.18;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.85;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.5;
    controls.update();

    const handleControlStart = () => {
      sceneRef.current.cameraAnim = null;
      if (onUserInteract) onUserInteract();
    };
    controls.addEventListener('start', handleControlStart);

    // ================= SOFT STUDIO LIGHTING + REALISTIC SHADOWS =================
    const shadowSize = window.innerWidth < 768 ? 1024 : 2048;

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 2.08);
    keyLight.position.set(1.5, 3.6, 2.1);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 0.6;
    keyLight.shadow.camera.far = 7.5;
    keyLight.shadow.camera.left = -0.85;
    keyLight.shadow.camera.right = 0.85;
    keyLight.shadow.camera.top = 1.35;
    keyLight.shadow.camera.bottom = -0.25;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.012;
    keyLight.shadow.radius = 6.5;
    scene.add(keyLight);

    // Subtle cool back-left rim light separates dark cotton fleece cleanly from dark backdrop
    const rimLight = new THREE.DirectionalLight(0xc4d7f2, 1.60);
    rimLight.position.set(-2.1, 1.9, -2.3);
    scene.add(rimLight);

    // Soft opposite fill + hemisphere bounce keep folds & pocket shadows rich with zero plastic shine
    const fillLight = new THREE.DirectionalLight(0xdbe3f0, 0.56);
    fillLight.position.set(-2.0, 1.1, 1.9);
    scene.add(fillLight);

    scene.add(new THREE.HemisphereLight(0xeef2f8, 0x181b22, 0.30));

    // ================= MINIMAL DARK-GREY STUDIO PEDESTAL & DYNAMIC SHADOW =================
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x1d2026,
      roughness: 0.84,
      metalness: 0.05,
    });
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.49, 0.036, 72),
      pedestalMat,
    );
    pedestal.position.y = -0.018;
    pedestal.receiveShadow = false;
    stageGroup.add(pedestal);

    // Subtle neutral hairline border along pedestal rim
    const pedestalBorder = new THREE.Mesh(
      new THREE.RingGeometry(0.449, 0.460, 72),
      new THREE.MeshBasicMaterial({
        color: 0x3b404c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      }),
    );
    pedestalBorder.rotation.x = -Math.PI / 2;
    pedestalBorder.position.y = 0.001;
    stageGroup.add(pedestalBorder);

    // Soft diffused studio shadow pool beneath the floating garment (scales dynamically with height/weight)
    const contactShadowTex = createFloatingGarmentShadowTexture();
    const contactShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.68),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    contactShadowMesh.rotation.x = -Math.PI / 2;
    contactShadowMesh.position.y = 0.002;
    stageGroup.add(contactShadowMesh);

    // ================= PBR TEXTILE MATERIALS (COTTON FLEECE, JERSEY, 2x2 RIB-KNIT) =================
    const cottonPBR = createHeavyCottonPBRTextures(maxAnisotropy);
    const ribPBR = createRibKnitPBRTextures(maxAnisotropy);
    const neckLabelTex = createWovenNeckLabelTexture();

    const fabricMat = new THREE.MeshPhysicalMaterial({
      color: 0x16181c,
      roughness: 0.92,
      roughnessMap: cottonPBR.roughnessMap,
      metalness: 0.0,
      normalMap: cottonPBR.normalMap,
      normalScale: new THREE.Vector2(0.54, 0.54),
      sheen: 0.36,
      sheenRoughness: 0.84,
      sheenColor: new THREE.Color(0x525866),
      vertexColors: true,
    });

    const ribMat = new THREE.MeshPhysicalMaterial({
      color: 0x111317,
      roughness: 0.94,
      roughnessMap: ribPBR.roughnessMap,
      metalness: 0.0,
      normalMap: ribPBR.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      sheen: 0.24,
      sheenRoughness: 0.88,
      sheenColor: new THREE.Color(0x4a505c),
      vertexColors: true,
    });

    const stitchMat = new THREE.MeshStandardMaterial({
      color: 0x323844,
      roughness: 0.82,
      metalness: 0.0,
    });

    const cordMat = new THREE.MeshStandardMaterial({
      color: 0xd8dad4,
      roughness: 0.86,
      metalness: 0.0,
    });

    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xbec5d1,
      roughness: 0.34,
      metalness: 0.78,
    });

    // Dark recessed pocket slits
    const innerDarkMat = new THREE.MeshStandardMaterial({
      color: 0x090a0d,
      roughness: 0.96,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    // Ghost-mannequin inner collar / cuff / hem cotton lining (tints automatically to shadowed garment dye)
    const innerLinerMat = new THREE.MeshStandardMaterial({
      color: 0x0d0f13,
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
        roughness: 0.56,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -1,
      });

    const patchMats = {
      'left-chest': createEmbroideryMat(),
      'center-chest': createEmbroideryMat(),
      'back-print': createEmbroideryMat(),
    };

    // ================= ASSEMBLE STANDALONE GROWING T-SHIRT & HOODIE (NO MANNEQUIN) =================
    const garmentScaleGroup = new THREE.Group();
    garmentScaleGroup.position.y = FLOAT_ELEVATION_Y;
    scene.add(garmentScaleGroup);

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

    // Build exact +0.003 m curved embroidery patches inside each standalone garment group
    const initPatchesForGarment = (gKey, targetGroup) => {
      for (const slotKey of EMBROIDERY_SLOTS) {
        const geo = buildConformalPatchGeometry(gKey, slotKey);
        if (!geo) continue;
        const mesh = new THREE.Mesh(geo, patchMats[slotKey]);
        mesh.visible = false;
        mesh.renderOrder = 2;
        mesh.receiveShadow = true;
        mesh.userData = { slotKey };
        targetGroup.add(mesh);
        sceneRef.current.patchMeshes[gKey][slotKey] = mesh;
        sceneRef.current.patchWidthKeys[gKey][slotKey] = 'default';
      }
    };
    initPatchesForGarment('tshirt', tshirtGroup);
    initPatchesForGarment('hoodie', hoodieGroup);

    garmentScaleGroup.add(tshirtGroup, hoodieGroup);

    sceneRef.current.renderer = renderer;
    sceneRef.current.camera = camera;
    sceneRef.current.controls = controls;
    sceneRef.current.maxAnisotropy = maxAnisotropy;
    sceneRef.current.garmentScaleGroup = garmentScaleGroup;
    sceneRef.current.contactShadowMesh = contactShadowMesh;
    sceneRef.current.tshirtGroup = tshirtGroup;
    sceneRef.current.hoodieGroup = hoodieGroup;
    sceneRef.current.patchMats = patchMats;
    sceneRef.current.fabricMat = fabricMat;
    sceneRef.current.ribMat = ribMat;
    sceneRef.current.stitchMat = stitchMat;
    sceneRef.current.innerLinerMat = innerLinerMat;
    sceneRef.current.cordMat = cordMat;

    setSceneReady(true);

    // ================= INTERACTIVE RAYCASTER ON EMBROIDERY PATCHES =================
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const domEl = renderer.domElement;

    const getVisiblePatchTargets = () => {
      const st = sceneRef.current;
      const gKey = st.hoodieGroup?.visible ? 'hoodie' : 'tshirt';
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
      const w = container.clientWidth || 560;
      const h = container.clientHeight || 530;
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

    // ================= THREE.Clock FRAME-RATE INDEPENDENT RENDER & SMOOTH GROWTH LOOP =================
    const clock = new THREE.Clock();
    const spherical = new THREE.Spherical();
    const offsetVec = new THREE.Vector3();
    let animId = 0;

    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      const st = sceneRef.current;
      if (!st.visible) {
        clock.getDelta();
        return;
      }

      const delta = Math.min(0.05, clock.getDelta());

      // Smooth spring-like garment growth as user slides Height, Weight, or Size S–XL
      if (st.garmentScaleGroup) {
        const scaleLerp = 1 - Math.exp(-9.5 * delta);
        st.garmentScaleGroup.scale.lerp(st.targetScale, scaleLerp);
        if (st.contactShadowMesh) {
          st.contactShadowMesh.scale.set(
            st.garmentScaleGroup.scale.x,
            st.garmentScaleGroup.scale.z,
            1,
          );
        }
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

  // Update standalone garment visibility, responsive Height/Weight/Size growth, dye & embroidery decals
  useEffect(() => {
    const st = sceneRef.current;
    if (!sceneReady || !st.garmentScaleGroup || !st.tshirtGroup || !st.hoodieGroup) {
      return undefined;
    }

    const isHoodie = garmentId === 'hoodie';
    const { scaleX, scaleY, scaleZ } = computeGarmentScaleTarget(
      heightCm,
      weightKg,
      fit.activeSize,
    );

    st.targetScale.set(scaleX, scaleY, scaleZ);
    // Keep camera target vertically centered on the growing garment (when not zoomed into a stitch)
    if (!zoomedSlot && !st.cameraAnim && st.controls) {
      st.controls.target.y = FLOAT_ELEVATION_Y + 0.36 * scaleY;
    }

    st.tshirtGroup.visible = !isHoodie;
    st.hoodieGroup.visible = isHoodie;

    // Update matte heavyweight cotton fleece/jersey color, shadowed ghost interior & tonal stitching
    st.fabricMat.color.set(color.hex);
    st.fabricMat.normalScale.set(isHoodie ? 0.58 : 0.46, isHoodie ? 0.58 : 0.46);
    st.fabricMat.sheenColor.set(color.isDark ? '#545B6A' : '#E8EAE6');
    st.ribMat.color.set(color.shadeHex);
    st.ribMat.sheenColor.set(color.isDark ? '#4A505E' : '#DEDFD9');
    if (st.innerLinerMat) {
      st.innerLinerMat.color.set(color.hex).multiplyScalar(color.isDark ? 0.55 : 0.62);
    }
    if (st.stitchMat) {
      st.stitchMat.color.set(color.isDark ? '#323844' : '#B6B9B1');
    }
    st.cordMat.color.set(color.isDark ? '#D9DCD6' : '#3A3E46');

    const activeById = new Map(activeEmbroiderySlots.map((s) => [s.placement.id, s.design]));
    let cancelled = false;
    const activeGarmentKey = isHoodie ? 'hoodie' : 'tshirt';

    for (const slotKey of EMBROIDERY_SLOTS) {
      const slotDesign = activeById.get(slotKey);
      const teePatch = st.patchMeshes.tshirt[slotKey];
      const hoodiePatch = st.patchMeshes.hoodie[slotKey];
      const mat = st.patchMats[slotKey];

      if (!slotDesign) {
        if (teePatch) teePatch.visible = false;
        if (hoodiePatch) hoodiePatch.visible = false;
        continue;
      }

      const desiredWidthKey =
        slotDesign.isAiDigitized && slotDesign.widthMm
          ? `mm:${Math.round(Number(slotDesign.widthMm))}`
          : 'default';

      if (st.patchWidthKeys[activeGarmentKey][slotKey] !== desiredWidthKey) {
        const nextGeo = buildConformalPatchGeometry(
          activeGarmentKey,
          slotKey,
          slotDesign.isAiDigitized ? slotDesign.widthMm : null,
        );
        const targetPatch = st.patchMeshes[activeGarmentKey][slotKey];
        if (nextGeo && targetPatch) {
          targetPatch.geometry?.dispose?.();
          targetPatch.geometry = nextGeo;
          st.patchWidthKeys[activeGarmentKey][slotKey] = desiredWidthKey;
        }
      }

      const cacheKey = `${slotDesign.id}|${slotDesign.assetUrl || 'vec'}|${color.isDark ? 'd' : 'l'}`;
      const cached = st.textureCache.get(cacheKey);

      if (cached) {
        mat.map = cached;
        mat.needsUpdate = true;
        if (teePatch) teePatch.visible = !isHoodie;
        if (hoodiePatch) hoodiePatch.visible = isHoodie;
      } else {
        if (teePatch) teePatch.visible = false;
        if (hoodiePatch) hoodiePatch.visible = false;

        loadCrispEmbroideryTexture(slotDesign, {
          isDarkFabric: color.isDark,
          maxAnisotropy: st.maxAnisotropy,
        }).then((tex) => {
          if (!tex) return;
          if (cancelled) {
            tex.dispose();
            return;
          }
          if (st.textureCache.size > 20) {
            const firstKey = st.textureCache.keys().next().value;
            st.textureCache.get(firstKey)?.dispose?.();
            st.textureCache.delete(firstKey);
          }
          st.textureCache.set(cacheKey, tex);
          mat.map = tex;
          mat.needsUpdate = true;
          if (teePatch) teePatch.visible = !isHoodie;
          if (hoodiePatch) hoodiePatch.visible = isHoodie;
        });
      }
    }

    return () => {
      cancelled = true;
    };
  }, [sceneReady, fit, heightCm, weightKg, garmentId, color, activeEmbroiderySlots, zoomedSlot]);

  if (!webglReady) {
    const { scaleX, scaleY } = computeGarmentScaleTarget(heightCm, weightKg, fit.activeSize);
    return (
      <div className="w-full h-[420px] sm:h-[520px] flex flex-col items-center justify-center p-6 text-center">
        <div
          className="rounded-md border border-white/20 flex items-center justify-center transition-all duration-200"
          style={{
            width: `${Math.round(145 * scaleX)}px`,
            height: `${Math.round(195 * scaleY)}px`,
            backgroundColor: color.hex,
          }}
        >
          <span className="text-xs font-semibold text-white/90 px-2 py-1 rounded bg-black/60">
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
    <div className="w-full h-[430px] sm:h-[530px] relative select-none">
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D garment fit preview. Drag to orbit, scroll to zoom, or click an embroidery patch to inspect stitches."
      />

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
            animateCameraTo(VIEW_PRESETS[1]);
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
    garmentId,
    setGarmentId,
    setSize,
    currentColor,
    activeEmbroiderySlots,
    showToast,
  } = useStore();

  const [heightCm, setHeightCm] = useState(173);
  const [weightKg, setWeightKg] = useState(66);
  const [unit, setUnit] = useState('cm');
  const [manualSize, setManualSize] = useState(null);
  const [viewPresetId, setViewPresetId] = useState('three-quarter');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [autoSpin, setAutoSpin] = useState(false);

  const fit = useMemo(
    () =>
      calculateFit({
        heightCm,
        weightKg,
        garmentId,
        selectedSize: manualSize,
      }),
    [heightCm, weightKg, garmentId, manualSize],
  );

  const activeCameraPreset = useMemo(() => {
    return VIEW_PRESETS.find((p) => p.id === viewPresetId) || VIEW_PRESETS[1];
  }, [viewPresetId]);

  const handleHeightChange = (val) => {
    setHeightCm(Number(val));
    setManualSize(null);
  };

  const handleWeightChange = (val) => {
    setWeightKg(Number(val));
    setManualSize(null);
  };

  const handleApplyToCustomizer = () => {
    setSize(fit.activeSize);
    showToast(`Applied Size ${fit.activeSize} (${fit.fitLabel}) to customizer`, {
      label: 'Back to customizer',
      onClick: () => {
        const el = document.getElementById('customize');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      },
    });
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
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-8 border-b border-[#DFDFDC] dark:border-[#242730]">
          <div>
            <h2
              id="fit-heading"
              className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-[-0.03em] text-[#0B0C0E] dark:text-[#F5F5F2] leading-[1.04]"
            >
              3D height and weight fit guide
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#52565E] dark:text-[#9DA1AA] max-w-[60ch]">
              Dial in your height and weight to scale our heavyweight silhouette live. Drag to orbit
              360°, scroll to zoom, or click an embroidery patch to inspect stitches up close.
            </p>
          </div>

          <div
            className="inline-flex self-start md:self-auto border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419]"
            role="group"
            aria-label="Visualizer garment toggle"
          >
            {GARMENT_LIST.map((g, idx) => {
              const active = g.id === garmentId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGarmentId(g.id)}
                  aria-pressed={active}
                  className={`px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer whitespace-nowrap ${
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

        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Dark 3D Photographic Studio Chamber */}
          <div className="lg:col-span-7 border border-[#DFDFDC] dark:border-[#242730] bg-[radial-gradient(circle_at_50%_40%,#1C1F26_0%,#111318_60%,#0B0C0E_100%)] text-[#F5F5F2] relative flex flex-col justify-between overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs z-10 bg-[#0B0C0E]/90">
              <div className="flex items-center gap-2 text-[#D6D8DD]">
                <span>Drag to orbit, click stitch to inspect</span>
              </div>

              <div className="flex items-center gap-1">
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
                    className={`px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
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
                  aria-label="Toggle automatic 3D rotation"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    autoSpin
                      ? 'bg-[#F5F5F2] text-[#0B0C0E]'
                      : 'bg-white/10 text-[#D6D8DD] hover:bg-white/20'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Spin</span>
                </button>
              </div>
            </div>

            <div className="relative flex-1 flex items-center justify-center">
              <ThreeFitStage
                fit={fit}
                heightCm={heightCm}
                weightKg={weightKg}
                garmentId={garmentId}
                color={currentColor}
                activeEmbroiderySlots={activeEmbroiderySlots}
                cameraPreset={activeCameraPreset}
                presetTrigger={presetTrigger}
                autoSpin={autoSpin}
                onUserInteract={() => setAutoSpin(false)}
                onResetFullView={() => setViewPresetId('three-quarter')}
              />

              <div
                className="pointer-events-none absolute left-4 bottom-4 px-3 py-2 bg-[#0B0C0E]/85 border border-white/15 text-xs tnum"
                aria-live="polite"
              >
                <span className="text-[#9DA1AA] block text-[10px] uppercase tracking-[0.08em]">
                  Your build
                </span>
                <span className="font-semibold text-[#F5F5F2]">
                  {heightCm} cm ({cmToFeetInches(heightCm)}) / {weightKg} kg
                </span>
              </div>

              <div className="pointer-events-none absolute right-4 bottom-4 px-3 py-2 bg-[#0B0C0E]/85 border border-white/15 text-xs text-right">
                <span className="text-[#9DA1AA] block text-[10px] uppercase tracking-[0.08em]">
                  {activeGarmentTitle}
                </span>
                <span className="font-semibold text-[#F5F5F2]">
                  Size {fit.activeSize} ({fit.fitLabel})
                </span>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Page-Theme Controls & Size Breakdown */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-6">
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
                      className="px-2 py-0.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] text-[11px] font-semibold text-[#52565E] dark:text-[#9DA1AA] cursor-pointer"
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

            <div className="border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] p-6 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-4">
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
                  </div>
                </div>

                <p className="mt-3 text-sm text-[#52565E] dark:text-[#9DA1AA] leading-relaxed">
                  {fit.fitSummary} {fit.hemNote}.
                </p>

                <div className="mt-5 pt-4 border-t border-[#DFDFDC] dark:border-[#242730] grid grid-cols-3 gap-3 text-xs tnum">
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

                <div className="mt-5">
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
                          onClick={() => setManualSize(item.size)}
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
              </div>

              <button
                type="button"
                onClick={handleApplyToCustomizer}
                className="btn-press mt-6 w-full py-3.5 px-5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] font-semibold text-xs sm:text-sm uppercase tracking-[0.08em] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                <span>Use Size {fit.activeSize} in studio</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
