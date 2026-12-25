import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createHeavyCottonPBRTextures } from '../utils/studioMaterials3d';
import { buildRaisedEmbroideryMaps } from '../utils/embroideryTexture3d';
import { createWoodGrainTextures, disposeObject3D } from '../utils/threeHelpers';
import { EmbroideryArtwork } from './EmbroideryArtwork';

/**
 * Interactive Vanilla Three.js 3D Bamboo Embroidery Hoop showcase for the Hero section.
 * Built following the three-js skill patterns:
 * - Real 3D double-ring beechwood hoop + brushed brass tightening screw & threaded bolt
 * - Taut 280 GSM matte cotton canvas PBR material matching the active garment swatch
 * - 1024px anisotropic raised-thread embroidery normal + satin sheen layer
 * - THREE.Clock frame-rate independent spring tilt on hover/drag
 * - IntersectionObserver offscreen pause + ResizeObserver + complete recursive disposal
 */
export function HeroHoop3D({ design, color }) {
  const containerRef = useRef(null);
  const [webglOk, setWebglOk] = useState(true);

  const stateRef = useRef({
    renderer: null,
    fabricMat: null,
    stitchMat: null,
    stitchPlane: null,
    bastingMat: null,
    maxAnisotropy: 8,
    textureCache: new Map(),
    targetTiltX: 0.08,
    targetTiltY: -0.18,
    currentTiltX: 0.08,
    currentTiltY: -0.18,
    dragging: false,
    lastX: 0,
    lastY: 0,
    visible: true,
    reducedMotion: false,
  });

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
      setWebglOk(false);
      return undefined;
    }
    if (!renderer || !renderer.getContext()) {
      setWebglOk(false);
      return undefined;
    }

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    stateRef.current.reducedMotion = reducedMotion;

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 320;
    const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 8);
    stateRef.current.renderer = renderer;
    stateRef.current.maxAnisotropy = maxAniso;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.55;

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 20);
    camera.position.set(0, 0.08, 4.05);
    camera.lookAt(0, 0.04, 0);

    // Sculpted tabletop editorial 3-point lighting for beechwood, brass & satin thread
    const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.3);
    keyLight.position.set(2.4, 3.2, 3.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbcd4ff, 1.5);
    rimLight.position.set(-2.6, 1.8, -2.0);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xeef2f9, 0.85);
    fillLight.position.set(-2.2, -1.0, 2.4);
    scene.add(fillLight);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x2a241d, 0.45));

    // ================= 3D BEECHWOOD EMBROIDERY HOOP ASSEMBLY =================
    const hoopGroup = new THREE.Group();
    hoopGroup.position.y = -0.05;
    scene.add(hoopGroup);

    const woodTex = createWoodGrainTextures(maxAniso);
    const cottonPBR = createHeavyCottonPBRTextures(maxAniso);
    cottonPBR.normalMap.repeat.set(3.8, 3.8);
    cottonPBR.roughnessMap.repeat.set(3.8, 3.8);

    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.56,
      metalness: 0.02,
    });

    const innerWoodMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0xe6d3b3,
      roughness: 0.62,
      metalness: 0.02,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd2ad6b,
      roughness: 0.26,
      metalness: 0.88,
    });

    const fabricMat = new THREE.MeshPhysicalMaterial({
      color: 0x16181c,
      roughness: 0.90,
      roughnessMap: cottonPBR.roughnessMap,
      metalness: 0.0,
      sheen: 0.44,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color(0x707888),
      normalMap: cottonPBR.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      side: THREE.DoubleSide,
    });

    const stitchMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      alphaTest: 0.04,
      depthWrite: false,
      roughness: 0.46,
      metalness: 0.04,
      sheen: 0.92,
      sheenRoughness: 0.30,
      sheenColor: new THREE.Color(0xffffff),
      normalScale: new THREE.Vector2(1.55, 1.55),
    });

    // Outer & inner wooden rings crafted with LatheGeometry (flat real embroidery hoop cross-section)
    const buildFlatRing = (rInner, rOuter, depth) => {
      const half = depth / 2;
      const bevel = 0.012;
      const pts = [
        new THREE.Vector2(rInner, -half + bevel),
        new THREE.Vector2(rInner + bevel, -half),
        new THREE.Vector2(rOuter - bevel, -half),
        new THREE.Vector2(rOuter, -half + bevel),
        new THREE.Vector2(rOuter, half - bevel),
        new THREE.Vector2(rOuter - bevel, half),
        new THREE.Vector2(rInner + bevel, half),
        new THREE.Vector2(rInner, half - bevel),
        new THREE.Vector2(rInner, -half + bevel),
      ];
      const geo = new THREE.LatheGeometry(pts, 72);
      geo.rotateX(Math.PI / 2);
      return geo;
    };

    const outerRing = new THREE.Mesh(buildFlatRing(0.955, 1.045, 0.165), woodMat);
    outerRing.castShadow = true;
    outerRing.receiveShadow = true;
    hoopGroup.add(outerRing);

    const innerRing = new THREE.Mesh(buildFlatRing(0.905, 0.952, 0.148), innerWoodMat);
    innerRing.castShadow = true;
    innerRing.receiveShadow = true;
    hoopGroup.add(innerRing);

    // Brushed brass tension brackets, threaded bolt & knurled tightening knob at top of hoop
    const hardwareGroup = new THREE.Group();
    hardwareGroup.position.set(0, 1.075, 0);
    hoopGroup.add(hardwareGroup);

    const lugGeo = new THREE.BoxGeometry(0.055, 0.15, 0.125);
    const leftLug = new THREE.Mesh(lugGeo, brassMat);
    leftLug.position.set(-0.068, 0.015, 0);
    leftLug.castShadow = true;
    const rightLug = new THREE.Mesh(lugGeo, brassMat);
    rightLug.position.set(0.068, 0.015, 0);
    rightLug.castShadow = true;
    hardwareGroup.add(leftLug, rightLug);

    const screwRod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 16), brassMat);
    screwRod.rotation.z = Math.PI / 2;
    screwRod.position.set(0.02, 0.035, 0);
    hardwareGroup.add(screwRod);

    const nutCap = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.068, 20), brassMat);
    nutCap.rotation.z = Math.PI / 2;
    nutCap.position.set(0.185, 0.035, 0);
    nutCap.castShadow = true;
    hardwareGroup.add(nutCap);

    const leftCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.042, 16), brassMat);
    leftCap.rotation.z = Math.PI / 2;
    leftCap.position.set(-0.145, 0.035, 0);
    hardwareGroup.add(leftCap);

    // Taut stretched 280 GSM cotton fabric disc inside inner wooden ring
    const clothDisc = new THREE.Mesh(new THREE.CircleGeometry(0.912, 64), fabricMat);
    clothDisc.position.z = 0.012;
    clothDisc.receiveShadow = true;
    hoopGroup.add(clothDisc);

    // Back side cloth closing so rotating hoop from any angle looks finished
    const backCloth = new THREE.Mesh(new THREE.CircleGeometry(0.912, 64), fabricMat);
    backCloth.rotation.y = Math.PI;
    backCloth.position.z = -0.015;
    hoopGroup.add(backCloth);

    // Subtle dashed basting guide ring right on the cotton surface
    const bastingMat = new THREE.LineDashedMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
      dashSize: 0.055,
      gapSize: 0.045,
    });
    const bastingPts = [];
    for (let i = 0; i <= 72; i += 1) {
      const a = (i / 72) * Math.PI * 2;
      bastingPts.push(new THREE.Vector3(Math.cos(a) * 0.80, Math.sin(a) * 0.80, 0.017));
    }
    const bastingGeo = new THREE.BufferGeometry().setFromPoints(bastingPts);
    const bastingRing = new THREE.Line(bastingGeo, bastingMat);
    bastingRing.computeLineDistances();
    hoopGroup.add(bastingRing);

    // Raised 1024px satin embroidery stitch plane (hidden until first texture loads -> zero white square flash)
    const stitchPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), stitchMat);
    stitchPlane.position.z = 0.026;
    stitchPlane.renderOrder = 2;
    stitchPlane.visible = false;
    hoopGroup.add(stitchPlane);

    stateRef.current.fabricMat = fabricMat;
    stateRef.current.stitchMat = stitchMat;
    stateRef.current.stitchPlane = stitchPlane;
    stateRef.current.bastingMat = bastingMat;

    // Interactive pointer tilt & drag rotation
    const dom = renderer.domElement;
    dom.style.touchAction = 'pan-y';
    dom.style.cursor = 'grab';

    const onPointerDown = (e) => {
      stateRef.current.dragging = true;
      stateRef.current.lastX = e.clientX;
      stateRef.current.lastY = e.clientY;
      dom.style.cursor = 'grabbing';
    };

    const onPointerMove = (e) => {
      const rect = dom.getBoundingClientRect();
      if (stateRef.current.dragging) {
        const dx = e.clientX - stateRef.current.lastX;
        const dy = e.clientY - stateRef.current.lastY;
        stateRef.current.lastX = e.clientX;
        stateRef.current.lastY = e.clientY;
        stateRef.current.targetTiltY = Math.max(-0.85, Math.min(0.85, stateRef.current.targetTiltY + dx * 0.01));
        stateRef.current.targetTiltX = Math.max(-0.55, Math.min(0.55, stateRef.current.targetTiltX + dy * 0.008));
        return;
      }
      // Subtle responsive hover parallax so light glints across satin threads
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      stateRef.current.targetTiltY = nx * 0.34;
      stateRef.current.targetTiltX = ny * 0.22;
    };

    const onPointerUp = () => {
      stateRef.current.dragging = false;
      dom.style.cursor = 'grab';
    };

    const onPointerLeave = () => {
      if (!stateRef.current.dragging) {
        stateRef.current.targetTiltX = 0.08;
        stateRef.current.targetTiltY = -0.18;
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp layout sync
    const resizeObs = new ResizeObserver(() => {
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    // IntersectionObserver pauses rendering cleanly when Hero scrolls offscreen
    const io = new IntersectionObserver(
      (entries) => {
        stateRef.current.visible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    // THREE.Clock frame-rate independent spring animation loop
    const clock = new THREE.Clock();
    let animId = 0;

    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      const st = stateRef.current;
      if (!st.visible) {
        clock.getDelta();
        return;
      }

      const delta = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const smooth = 1 - Math.exp(-7.5 * delta);

      const idleY = st.reducedMotion || st.dragging ? 0 : Math.sin(elapsed * 0.9) * 0.08;
      const idleX = st.reducedMotion || st.dragging ? 0 : Math.cos(elapsed * 0.7) * 0.03;

      st.currentTiltY += (st.targetTiltY + idleY - st.currentTiltY) * smooth;
      st.currentTiltX += (st.targetTiltX + idleX - st.currentTiltX) * smooth;

      hoopGroup.rotation.y = st.currentTiltY;
      hoopGroup.rotation.x = st.currentTiltX;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointerup', onPointerUp);
      resizeObs.disconnect();
      io.disconnect();
      envRT.dispose();
      pmrem.dispose();
      for (const cached of stateRef.current.textureCache.values()) {
        cached?.dispose?.();
      }
      stateRef.current.textureCache.clear();
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, []);

  // Update stretched fabric color & raised 1024px embroidery thread maps whenever selection changes
  useEffect(() => {
    const st = stateRef.current;
    if (!st.fabricMat || !st.stitchMat || !design || !color) return undefined;

    st.fabricMat.color.set(color.hex);
    st.fabricMat.sheenColor.set(color.isDark ? '#707888' : '#ffffff');
    if (st.bastingMat) {
      st.bastingMat.color.set(color.isDark ? '#ffffff' : '#111111');
      st.bastingMat.opacity = color.isDark ? 0.22 : 0.18;
    }

    let cancelled = false;
    const key = `${design.id}|${design.assetUrl || 'vec'}|${color.isDark ? 'd' : 'l'}`;
    const cached = st.textureCache.get(key);

    if (cached) {
      st.stitchMat.map = cached.map;
      st.stitchMat.normalMap = cached.normalMap;
      st.stitchMat.roughnessMap = cached.roughnessMap;
      st.stitchMat.needsUpdate = true;
      if (st.stitchPlane) st.stitchPlane.visible = true;
    } else {
      buildRaisedEmbroideryMaps(design, {
        isDarkFabric: color.isDark,
        maxAnisotropy: st.maxAnisotropy,
      }).then((bundle) => {
        if (!bundle) return;
        if (cancelled) {
          bundle.dispose();
          return;
        }
        if (st.textureCache.size > 10) {
          const firstKey = st.textureCache.keys().next().value;
          st.textureCache.get(firstKey)?.dispose?.();
          st.textureCache.delete(firstKey);
        }
        st.textureCache.set(key, bundle);
        st.stitchMat.map = bundle.map;
        st.stitchMat.normalMap = bundle.normalMap;
        st.stitchMat.roughnessMap = bundle.roughnessMap;
        st.stitchMat.needsUpdate = true;
        if (st.stitchPlane) st.stitchPlane.visible = true;
      });
    }

    return () => {
      cancelled = true;
    };
  }, [design, color]);

  if (!webglOk) {
    return (
      <div className="relative mx-auto w-full max-w-[320px] aspect-square flex items-center justify-center">
        <div
          className="w-[86%] h-[86%] rounded-full p-3 flex items-center justify-center"
          style={{ background: 'linear-gradient(145deg, #D9BE94 0%, #BFA072 100%)' }}
        >
          <div
            className="w-full h-full rounded-full flex items-center justify-center p-8"
            style={{ backgroundColor: color.hex }}
          >
            <EmbroideryArtwork design={design} onLightFabric={!color.isDark} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative mx-auto w-full max-w-[330px] aspect-square">
      <div
        ref={containerRef}
        className="w-full h-full select-none"
        aria-label={`Interactive 3D embroidery hoop showing ${design.name}. Drag or tilt to inspect stitches.`}
      />
      <span className="pointer-events-none absolute bottom-1 right-1 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-medium">
        3D hoop, drag to tilt
      </span>
    </div>
  );
}
