import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  DEFAULT_STORE_SETTINGS,
  MAX_EMBROIDERY_SLOTS,
  COLORS,
  SIZES,
  buildLiveGarments,
  buildLivePlacements,
  buildAllLivePlacements,
  getColorById,
  computeMultiSlotPrice,
} from '../data/garments';
import { DESIGNS, getDesignById } from '../data/designs';
import { PREMADE_DROPS } from '../data/premade';
import {
  fetchBackendPricing,
  fetchBackendCatalog,
  fetchBackendPremade,
  trackCustomerOrders,
  loginAdmin,
  checkAdminSession,
  logoutAdmin,
  uploadAdminCatalogDesign,
  uploadAdminCatalogPhotoAndDigitize,
  updateAdminCatalogDesign,
  deleteAdminCatalogDesign,
  restoreAdminCatalogDesigns,
  pollJob,
  createAdminPremadeProduct,
  updateAdminPremadeProduct,
  deleteAdminPremadeProduct,
  restoreAdminPremadeProducts,
  fetchUserProfile,
  saveUserProfile,
} from '../services/embroideryApi';

const StoreContext = createContext(null);

const CART_STORAGE_KEY = 'makeit_bag_v1';
const CUSTOM_DESIGNS_KEY = 'makeit_custom_designs_v1';
const DESIGN_EDITS_KEY = 'makeit_design_edits_v1';
const REMOVED_DESIGNS_KEY = 'makeit_removed_design_ids_v1';
const CUSTOM_PREMADE_KEY = 'makeit_custom_premade_v1';
const PREMADE_EDITS_KEY = 'makeit_premade_edits_v1';
const REMOVED_PREMADE_KEY = 'makeit_removed_premade_ids_v1';
const STORE_SETTINGS_KEY = 'makeit_store_settings_v1';
const USER_EMAIL_KEY = 'makeit_user_email_v1';
const PROFILE_STORAGE_KEY = 'makeit_profile_v1';
const ORDERS_STORAGE_KEY = 'makeit_orders_v1';
const TRACKED_NUMBERS_KEY = 'makeit_tracked_order_numbers_v1';
const THEME_STORAGE_KEY = 'makeit_theme_v1';

function getInitialTheme() {
  if (typeof window === 'undefined') return 'dark';
  try {
    const isAdmin =
      window.location.pathname.startsWith('/studio-admin') ||
      window.location.pathname.startsWith('/studio-login');
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isAdmin && (saved === 'dark' || saved === 'light')) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

const INITIAL_SLOT_DESIGNS = {
  'left-chest': 'MI-KR-01',
  'center-chest': null,
  'back-print': 'MI-CN-01',
  'left-sleeve': null,
  'right-sleeve': null,
};

export const DEFAULT_SLOT_TRANSFORM = {
  scale: 1.0,
  offsetX: 0.0,
  offsetY: 0.0,
  rotation: 0,
};

function getInitialUrlConfig() {
  if (typeof window === 'undefined') return { garment: 'hoodie', color: 'black', size: 'L' };
  try {
    const params = new URLSearchParams(window.location.search);
    const g = params.get('garment');
    const c = params.get('color');
    const s = params.get('size');
    const validGarment = g === 'tshirt' || g === 'hoodie' || g === 'jersey' ? g : 'hoodie';
    const validColor = COLORS.some((item) => item.id === c) ? c : 'black';
    const validSize = SIZES.includes(s) ? s : 'L';
    return { garment: validGarment, color: validColor, size: validSize };
  } catch {
    return { garment: 'hoodie', color: 'black', size: 'L' };
  }
}

function extractAiSnapshotsFromProfile(profileData) {
  const byId = new Map();
  const stitches = Array.isArray(profileData?.savedStitches) ? profileData.savedStitches : [];
  for (const s of stitches) {
    if (s && s.id && s.isAiDigitized) {
      byId.set(s.id, s);
    }
  }
  const builds = Array.isArray(profileData?.savedBuilds) ? profileData.savedBuilds : [];
  for (const b of builds) {
    const snaps = b?.aiDesignSnapshots && typeof b.aiDesignSnapshots === 'object'
      ? Object.values(b.aiDesignSnapshots)
      : [];
    for (const s of snaps) {
      if (s && s.id && s.isAiDigitized && !byId.has(s.id)) {
        byId.set(s.id, s);
      }
    }
  }
  return Array.from(byId.values());
}

function mergeByIdNewest(localList = [], remoteList = []) {
  const byId = new Map();
  for (const item of [...remoteList, ...localList]) {
    if (!item || !item.id) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else {
      const prevTime = Date.parse(prev.updatedAt || prev.savedAt || prev.createdAt || 0) || 0;
      const nextTime = Date.parse(item.updatedAt || item.savedAt || item.createdAt || 0) || 0;
      if (nextTime >= prevTime) {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    const ta = Date.parse(a.updatedAt || a.savedAt || a.createdAt || 0) || 0;
    const tb = Date.parse(b.updatedAt || b.savedAt || b.createdAt || 0) || 0;
    return tb - ta;
  });
}

function loadJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function StoreProvider({ children }) {
  // Light / Dark editorial theme state (persisted + synced to html.dark)
  const [theme, setThemeState] = useState(getInitialTheme);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const setTheme = useCallback((nextTheme) => {
    if (nextTheme === 'dark' || nextTheme === 'light') {
      setThemeState(nextTheme);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Shared live garment configuration (front, back, and 3D sleeve embroidery slots + live transforms)
  const initialUrlCfg = useMemo(() => getInitialUrlConfig(), []);
  const [garmentId, setGarmentId] = useState(initialUrlCfg.garment);
  const [colorId, setColorId] = useState(initialUrlCfg.color);
  const [size, setSize] = useState(initialUrlCfg.size);
  const [slotDesigns, setSlotDesigns] = useState(INITIAL_SLOT_DESIGNS);
  const [slotTransforms, setSlotTransforms] = useState({});
  const [activeSlot, setActiveSlot] = useState('left-chest');

  // Keep URL query parameters synced cleanly for shareable configurations (3 JS.md pattern)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname.startsWith('/studio-')) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('garment', garmentId);
      url.searchParams.set('color', colorId);
      url.searchParams.set('size', size);
      window.history.replaceState(null, '', `${url.pathname}?${url.searchParams.toString()}${url.hash}`);
    } catch {
      // Ignore history API restrictions
    }
  }, [garmentId, colorId, size]);

  const updateSlotTransform = useCallback((slotId, patch) => {
    setSlotTransforms((prev) => ({
      ...prev,
      [slotId]: {
        ...DEFAULT_SLOT_TRANSFORM,
        ...(prev[slotId] || {}),
        ...patch,
      },
    }));
  }, []);

  const resetSlotTransform = useCallback((slotId) => {
    setSlotTransforms((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
  }, []);

  // Admin-managed persistent catalog CRUD & store settings
  const [customDesigns, setCustomDesigns] = useState(() => {
    const data = loadJson(CUSTOM_DESIGNS_KEY, []);
    return Array.isArray(data)
      ? data.filter((d) => d && !String(d.id || '').startsWith('MI-PACK-'))
      : [];
  });
  const [designEdits, setDesignEdits] = useState(() => {
    const data = loadJson(DESIGN_EDITS_KEY, {});
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  });
  const [removedDesignIds, setRemovedDesignIds] = useState(() => {
    const data = loadJson(REMOVED_DESIGNS_KEY, []);
    return Array.isArray(data) ? data : [];
  });
  const [customPremadeProducts, setCustomPremadeProducts] = useState(() => {
    const data = loadJson(CUSTOM_PREMADE_KEY, []);
    return Array.isArray(data) ? data : [];
  });
  const [premadeEdits, setPremadeEdits] = useState(() => {
    const data = loadJson(PREMADE_EDITS_KEY, {});
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  });
  const [removedPremadeIds, setRemovedPremadeIds] = useState(() => {
    const data = loadJson(REMOVED_PREMADE_KEY, []);
    return Array.isArray(data) ? data : [];
  });
  const [storeSettings, setStoreSettings] = useState(() => {
    const saved = loadJson(STORE_SETTINGS_KEY, {});
    return { ...DEFAULT_STORE_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) };
  });

  // Backend dynamic pricing rules, HttpOnly cookie Admin session & AI-digitized custom designs
  const [backendPricingRules, setBackendPricingRules] = useState(null);
  const [backendHoops, setBackendHoops] = useState(null);
  const [backendTools, setBackendTools] = useState({ lilo_bridge: true, inkstitch_bin: false });
  const [backendCatalogSynced, setBackendCatalogSynced] = useState(false);
  const [aiDesigns, setAiDesigns] = useState(() => {
    const prof = loadJson(PROFILE_STORAGE_KEY, {});
    return extractAiSnapshotsFromProfile(prof);
  });
  const [adminUser, setAdminUser] = useState('');
  const [adminAuthReady, setAdminAuthReady] = useState(false);
  const [adminAuthChecked, setAdminAuthChecked] = useState(false);

  const applyBackendCatalog = useCallback((catalog) => {
    if (!catalog) return;
    if (Array.isArray(catalog.custom_designs)) {
      setCustomDesigns(catalog.custom_designs);
    }
    if (catalog.edited_builtins && typeof catalog.edited_builtins === 'object') {
      setDesignEdits(catalog.edited_builtins);
    }
    if (Array.isArray(catalog.removed_ids)) {
      setRemovedDesignIds(catalog.removed_ids);
    }
    setBackendCatalogSynced(true);
  }, []);

  const applyBackendPremade = useCallback((premade) => {
    if (!premade) return;
    if (Array.isArray(premade.custom_products)) {
      setCustomPremadeProducts(premade.custom_products);
    }
    if (premade.edited_builtins && typeof premade.edited_builtins === 'object') {
      setPremadeEdits(premade.edited_builtins);
    }
    if (Array.isArray(premade.removed_ids)) {
      setRemovedPremadeIds(premade.removed_ids);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchBackendPricing()
      .then((data) => {
        if (!active || !data?.rules) return;
        setBackendPricingRules(data.rules);
        if (data.hoops) setBackendHoops(data.hoops);
        if (data.tools) setBackendTools(data.tools);
        setStoreSettings((prev) => ({
          ...prev,
          tshirtPrice: Number(data.rules.tshirt_base_price ?? prev.tshirtPrice),
          hoodiePrice: Number(data.rules.hoodie_base_price ?? prev.hoodiePrice),
          jerseyPrice: Number(data.rules.jersey_base_price ?? prev.jerseyPrice),
          deliveryFee: Number(data.rules.delivery_fee ?? prev.deliveryFee),
          freeDeliveryThreshold: Number(
            data.rules.free_delivery_threshold ?? prev.freeDeliveryThreshold,
          ),
        }));
      })
      .catch(() => {
        // Storefront continues cleanly if backend API is offline
      });

    fetchBackendCatalog()
      .then((catalog) => {
        if (active && catalog) {
          applyBackendCatalog(catalog);
        }
      })
      .catch(() => {});

    fetchBackendPremade()
      .then((premade) => {
        if (active && premade) {
          applyBackendPremade(premade);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [applyBackendCatalog, applyBackendPremade]);

  // Passwordless customer email sign-in, placed batch orders & live backend status tracking
  const [userEmail, setUserEmail] = useState(() => {
    try {
      return window.localStorage.getItem(USER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [orders, setOrders] = useState(() => {
    const data = loadJson(ORDERS_STORAGE_KEY, []);
    return Array.isArray(data) ? data : [];
  });
  const [savedTrackedNumbers, setSavedTrackedNumbers] = useState(() => {
    const data = loadJson(TRACKED_NUMBERS_KEY, []);
    return Array.isArray(data) ? data : [];
  });
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileTab, setProfileTab] = useState('builds'); // 'builds' | 'stitches' | 'orders'
  const [profileName, setProfileName] = useState(() => {
    const prof = loadJson(PROFILE_STORAGE_KEY, {});
    return typeof prof?.displayName === 'string' ? prof.displayName : '';
  });
  const [savedBuilds, setSavedBuilds] = useState(() => {
    const prof = loadJson(PROFILE_STORAGE_KEY, {});
    return Array.isArray(prof?.savedBuilds) ? prof.savedBuilds : [];
  });
  const [savedStitches, setSavedStitches] = useState(() => {
    const prof = loadJson(PROFILE_STORAGE_KEY, {});
    return Array.isArray(prof?.savedStitches) ? prof.savedStitches : [];
  });
  const [profileSyncing, setProfileSyncing] = useState(false);
  const [orderTrackerOpen, setOrderTrackerOpen] = useState(false);
  const [trackedOrders, setTrackedOrders] = useState([]);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingLastChecked, setTrackingLastChecked] = useState(null);

  // Cart & UI overlays
  const [cart, setCart] = useState(() => {
    const data = loadJson(CART_STORAGE_KEY, []);
    return Array.isArray(data) ? data : [];
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_DESIGNS_KEY, JSON.stringify(customDesigns));
    } catch {
      // ignore quota overflow
    }
  }, [customDesigns]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DESIGN_EDITS_KEY, JSON.stringify(designEdits));
    } catch {
      // ignore
    }
  }, [designEdits]);

  useEffect(() => {
    try {
      window.localStorage.setItem(REMOVED_DESIGNS_KEY, JSON.stringify(removedDesignIds));
    } catch {
      // ignore
    }
  }, [removedDesignIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_PREMADE_KEY, JSON.stringify(customPremadeProducts));
    } catch {
      // ignore
    }
  }, [customPremadeProducts]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREMADE_EDITS_KEY, JSON.stringify(premadeEdits));
    } catch {
      // ignore
    }
  }, [premadeEdits]);

  useEffect(() => {
    try {
      window.localStorage.setItem(REMOVED_PREMADE_KEY, JSON.stringify(removedPremadeIds));
    } catch {
      // ignore
    }
  }, [removedPremadeIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORE_SETTINGS_KEY, JSON.stringify(storeSettings));
    } catch {
      // ignore
    }
  }, [storeSettings]);

  useEffect(() => {
    try {
      if (userEmail) {
        window.localStorage.setItem(USER_EMAIL_KEY, userEmail);
      } else {
        window.localStorage.removeItem(USER_EMAIL_KEY);
      }
    } catch {
      // ignore
    }
  }, [userEmail]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        PROFILE_STORAGE_KEY,
        JSON.stringify({
          displayName: profileName,
          preferredSize: size,
          savedBuilds,
          savedStitches,
        }),
      );
    } catch {
      // ignore storage quota
    }
  }, [profileName, size, savedBuilds, savedStitches]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders]);

  useEffect(() => {
    try {
      window.localStorage.setItem(TRACKED_NUMBERS_KEY, JSON.stringify(savedTrackedNumbers));
    } catch {
      // ignore
    }
  }, [savedTrackedNumbers]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((message, action = null) => {
    setToast({
      id: Date.now(),
      message,
      action,
    });
  }, []);

  // Live garments & placements derived from editable storeSettings
  const liveGarments = useMemo(() => buildLiveGarments(storeSettings), [storeSettings]);
  const liveGarmentList = useMemo(
    () => [liveGarments.tshirt, liveGarments.hoodie, liveGarments.jersey],
    [liveGarments],
  );
  const livePlacements = useMemo(() => buildLivePlacements(storeSettings), [storeSettings]);
  const allLivePlacements = useMemo(() => buildAllLivePlacements(storeSettings), [storeSettings]);

  const [collectionFilter, setCollectionFilter] = useState('all'); // 'all' | 'jersey' | 'hoodie' | 'tshirt'
  const [selectedProduct, setSelectedProduct] = useState(null);

  // Combined live pre-made / ready-made garments (admin-added + edited built-ins, minus deleted built-ins)
  const allPremadeProducts = useMemo(() => {
    const removedSet = new Set(removedPremadeIds);
    const activeBuiltIns = PREMADE_DROPS.filter((p) => !removedSet.has(p.id)).map((p) => {
      const patch = premadeEdits[p.id];
      return patch ? { ...p, ...patch, isEdited: true } : p;
    });
    return [...customPremadeProducts, ...activeBuiltIns];
  }, [customPremadeProducts, premadeEdits, removedPremadeIds]);

  // Combined live catalog (AI-digitized + admin-uploaded + 25 machine-ready built-ins, deduplicated by ID)
  const allDesigns = useMemo(() => {
    const removedSet = new Set(removedDesignIds);
    const customIds = new Set(customDesigns.map((d) => d.id));
    const aiIds = new Set(aiDesigns.map((d) => d.id));
    const savedAi = extractAiSnapshotsFromProfile({ savedBuilds, savedStitches }).filter(
      (d) => !aiIds.has(d.id),
    );
    const activeBuiltIns = DESIGNS.filter(
      (d) => !removedSet.has(d.id) && !customIds.has(d.id),
    ).map((d) => {
      const patch = designEdits[d.id];
      return patch ? { ...d, ...patch } : d;
    });
    return [...aiDesigns, ...savedAi, ...customDesigns, ...activeBuiltIns];
  }, [aiDesigns, savedBuilds, savedStitches, customDesigns, designEdits, removedDesignIds]);

  const resolveDesign = useCallback(
    (id) => {
      if (!id) return null;
      const live = allDesigns.find((d) => d.id === id);
      if (live) return live;
      const ai = aiDesigns.find((d) => d.id === id);
      if (ai) return ai;
      const custom = customDesigns.find((d) => d.id === id);
      if (custom) return custom;
      const fallback = getDesignById(id);
      const patch = designEdits[fallback.id];
      return patch ? { ...fallback, ...patch } : fallback;
    },
    [allDesigns, aiDesigns, customDesigns, designEdits],
  );

  // Sync an AI-uploaded/digitized backend design into live 2D Front/Back and 3D previews
  const syncAiDesignToSlot = useCallback(
    (backendDesign, { targetSlot = null, previewStage = 'auto', version = Date.now() } = {}) => {
      if (!backendDesign?.id) return null;
      const slotKey = targetSlot || backendDesign.placement || activeSlot;
      const previews = backendDesign.previews || {};

      let activePreviewUrl = null;
      if (previewStage === 'original') {
        activePreviewUrl = previews.original;
      } else if (previewStage === 'transparent') {
        activePreviewUrl = previews.edited || previews.transparent || previews.original;
      } else {
        activePreviewUrl =
          previews.stitch_preview || previews.edited || previews.transparent || previews.original;
      }

      const cacheBustedUrl = activePreviewUrl ? `${activePreviewUrl}?v=${version}` : null;
      const meta = backendDesign.stitch_metadata || null;
      const cleanName = (backendDesign.original_filename || 'Custom artwork')
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .trim();

      const mapped = {
        id: backendDesign.id,
        aiDesignId: backendDesign.id,
        name: cleanName || backendDesign.id,
        category: 'AI Custom',
        motif: 'himalaya',
        colors: (meta?.threads || []).map((t) => t.hex).slice(0, 3),
        frame: 'none',
        stitchCount: meta?.stitch_count || 0,
        tags: ['ai', 'custom', 'digitized'],
        featured: true,
        isAiDigitized: true,
        assetUrl: cacheBustedUrl,
        widthMm: meta?.width_mm || backendDesign.target_width_mm || 85,
        heightMm:
          meta?.height_mm || backendDesign.target_height_mm || backendDesign.target_width_mm || 85,
        threads: meta?.threads || [],
        engine: backendDesign.engine || 'lilo',
        validationReport: backendDesign.validation_report || null,
        pricing: backendDesign.pricing || null,
        approved: Boolean(backendDesign.approved),
        availableFormats: backendDesign.available_formats || [],
        previews: backendDesign.previews || {},
        backendRaw: backendDesign,
      };

      setAiDesigns((prev) => {
        const exists = prev.some((item) => item.id === mapped.id);
        return exists
          ? prev.map((item) => (item.id === mapped.id ? mapped : item))
          : [mapped, ...prev];
      });
      setActiveSlot(slotKey);
      setSlotDesigns((prev) => ({
        ...prev,
        [slotKey]: mapped.id,
      }));
      return mapped;
    },
    [activeSlot],
  );

  // Keep active slot designs valid if a design was deleted
  useEffect(() => {
    if (allDesigns.length === 0) return;
    const validIds = new Set(allDesigns.map((d) => d.id));
    setSlotDesigns((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const slot of allLivePlacements) {
        if (next[slot.id] && !validIds.has(next[slot.id])) {
          next[slot.id] = allDesigns[0].id;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [allDesigns, allLivePlacements]);

  const getLivePlacementById = useCallback(
    (id) => allLivePlacements.find((p) => p.id === id) || allLivePlacements[0],
    [allLivePlacements],
  );

  // Focus a placement slot (enables it with a default design if currently empty)
  const selectPlacementSlot = useCallback(
    (slotId) => {
      const slotMeta = getLivePlacementById(slotId);
      setActiveSlot(slotMeta.id);
      setSlotDesigns((prev) => {
        if (prev[slotMeta.id]) return prev;
        const isSleeve = slotMeta.id === 'left-sleeve' || slotMeta.id === 'right-sleeve';
        const coreActiveCount = livePlacements.filter((p) => Boolean(prev[p.id])).length;
        if (!isSleeve && coreActiveCount >= MAX_EMBROIDERY_SLOTS) return prev;
        const fallbackId = allDesigns.some((d) => d.id === slotMeta.defaultDesignId)
          ? slotMeta.defaultDesignId
          : allDesigns[0]?.id || 'MI-KR-01';
        return { ...prev, [slotMeta.id]: fallbackId };
      });
    },
    [allDesigns, livePlacements, getLivePlacementById],
  );

  // Freely toggle ANY embroidery placement ON or OFF (3 core + 2 optional 3D sleeve zones)
  const togglePlacementSlot = useCallback(
    (slotId) => {
      const slotMeta = getLivePlacementById(slotId);
      setSlotDesigns((prev) => {
        const isCurrentlyOn = Boolean(prev[slotMeta.id]);
        const isSleeve = slotMeta.id === 'left-sleeve' || slotMeta.id === 'right-sleeve';
        const activeIds = allLivePlacements.map((p) => p.id).filter((id) => Boolean(prev[id]));
        const coreActiveCount = livePlacements.filter((p) => Boolean(prev[p.id])).length;

        if (isCurrentlyOn) {
          const next = { ...prev, [slotMeta.id]: null };
          if (activeSlot === slotMeta.id) {
            const remaining = activeIds.find((id) => id !== slotMeta.id);
            if (remaining) setActiveSlot(remaining);
          }
          return next;
        }

        if (!isSleeve && coreActiveCount >= MAX_EMBROIDERY_SLOTS) {
          showToast(`Maximum ${MAX_EMBROIDERY_SLOTS} chest/back embroidery placements per garment.`);
          return prev;
        }

        const fallbackId = allDesigns.some((d) => d.id === slotMeta.defaultDesignId)
          ? slotMeta.defaultDesignId
          : allDesigns[0]?.id || 'MI-KR-01';

        setActiveSlot(slotMeta.id);
        return { ...prev, [slotMeta.id]: fallbackId };
      });
    },
    [activeSlot, allDesigns, livePlacements, allLivePlacements, getLivePlacementById, showToast],
  );

  // Assign a chosen design ID to the currently focused placement slot
  const setDesignId = useCallback(
    (newDesignId) => {
      setSlotDesigns((prev) => ({
        ...prev,
        [activeSlot]: newDesignId,
      }));
    },
    [activeSlot],
  );

  // ADMIN CRUD: Create new design
  const addCustomDesign = useCallback(
    ({ name, category = 'Street', stitchCount = 12000, tags = [], assetUrl, selectNow = true }) => {
      const nextNum = DESIGNS.length + customDesigns.length + 1;
      const uniqueSuffix = Date.now().toString().slice(-3);
      const id = `MI-${nextNum}-${uniqueSuffix}`;
      const cleanTags = Array.isArray(tags)
        ? tags
        : String(tags)
            .split(',')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean);

      const newDesign = {
        id,
        name: (name || 'Custom embroidery').trim(),
        category,
        motif: 'himalaya',
        colors: ['#F5F5F2', '#1F4BFF', '#94A3B8'],
        frame: 'none',
        stitchCount: Number(stitchCount) || 12000,
        tags: [...new Set(['custom', 'photo', ...cleanTags])],
        featured: true,
        isCustomUpload: true,
        assetUrl,
        createdAt: new Date().toISOString(),
      };

      setCustomDesigns((prev) => [newDesign, ...prev]);
      if (selectNow) {
        setSlotDesigns((prev) => ({
          ...prev,
          [activeSlot]: id,
        }));
      }
      showToast(`Added "${newDesign.name}" to the design vault`);
      return newDesign;
    },
    [customDesigns.length, activeSlot, showToast],
  );

  // ADMIN CRUD: Update any existing design (custom OR built-in)
  const updateDesign = useCallback(
    (id, updates) => {
      const cleanTags = Array.isArray(updates.tags)
        ? updates.tags
        : String(updates.tags ?? '')
            .split(',')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean);

      const patch = {
        name: (updates.name || '').trim(),
        category: updates.category,
        stitchCount: Number(updates.stitchCount) || 12000,
        tags: cleanTags,
        ...(updates.assetUrl !== undefined ? { assetUrl: updates.assetUrl || null } : {}),
        updatedAt: new Date().toISOString(),
      };

      const isCustom = customDesigns.some((d) => d.id === id);
      if (isCustom) {
        setCustomDesigns((prev) =>
          prev.map((d) => (d.id === id ? { ...d, ...patch } : d)),
        );
      } else {
        setDesignEdits((prev) => ({
          ...prev,
          [id]: { ...(prev[id] || {}), ...patch },
        }));
      }

      showToast(`Updated "${patch.name || id}"`);
    },
    [customDesigns, showToast],
  );

  // ADMIN CRUD: Remove any design (custom OR built-in) with Undo
  const removeDesign = useCallback(
    (id) => {
      const customTarget = customDesigns.find((d) => d.id === id);
      if (customTarget) {
        setCustomDesigns((prev) => prev.filter((d) => d.id !== id));
        showToast(`Removed "${customTarget.name}"`, {
          label: 'Undo',
          onClick: () => {
            setCustomDesigns((prev) => [customTarget, ...prev]);
          },
        });
        return;
      }

      const builtInTarget = DESIGNS.find((d) => d.id === id);
      if (!builtInTarget) return;
      const displayName = designEdits[id]?.name || builtInTarget.name;

      setRemovedDesignIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      showToast(`Removed "${displayName}" from storefront`, {
        label: 'Undo',
        onClick: () => {
          setRemovedDesignIds((prev) => prev.filter((rid) => rid !== id));
        },
      });
    },
    [customDesigns, designEdits, showToast],
  );

  const restoreAllRemoved = useCallback(() => {
    setRemovedDesignIds([]);
    showToast('Restored all default vault designs');
  }, [showToast]);

  // Private Admin Cookie Auth (HttpOnly signed session cookie verified by FastAPI)
  const refreshAdminSession = useCallback(async () => {
    try {
      const res = await checkAdminSession();
      if (res?.authenticated) {
        setAdminUser(res.username || 'owner');
        setAdminAuthReady(true);
        return true;
      }
      setAdminUser('');
      setAdminAuthReady(false);
      return false;
    } catch {
      setAdminUser('');
      setAdminAuthReady(false);
      return false;
    } finally {
      setAdminAuthChecked(true);
    }
  }, []);

  const signInAdmin = useCallback(
    async (username, password) => {
      const cleanUser = String(username || '').trim();
      if (!cleanUser || !password) {
        throw new Error('Enter your studio username and password.');
      }
      const res = await loginAdmin(cleanUser, password);
      setAdminUser(res?.username || cleanUser);
      setAdminAuthReady(true);
      setAdminAuthChecked(true);
      const [catalog, premade] = await Promise.all([
        fetchBackendCatalog().catch(() => null),
        fetchBackendPremade().catch(() => null),
      ]);
      if (catalog) applyBackendCatalog(catalog);
      if (premade) applyBackendPremade(premade);
      showToast(`Signed in to private studio as ${res?.username || cleanUser}`);
      return res;
    },
    [applyBackendCatalog, applyBackendPremade, showToast],
  );

  const signOutAdmin = useCallback(async () => {
    try {
      await logoutAdmin();
    } catch {
      // ignore network failure on logout
    }
    setAdminUser('');
    setAdminAuthReady(false);
    setAdminAuthChecked(true);
    showToast('Signed out of private admin dashboard');
  }, [showToast]);

  // Backend-persisted Admin Catalog CRUD (SQLite + backend/storage/catalog/, HttpOnly cookie auth)
  const uploadCatalogPhotoAndDigitizeOnBackend = useCallback(
    async (
      {
        name,
        category = 'Street',
        tags = '',
        targetWidthMm = 90,
        maxColors = 6,
        removeBg = true,
        designIdOverride = '',
        file = null,
        selectNow = false,
      },
      onProgress = null,
    ) => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to upload and digitize designs.');
      }
      if (!file) {
        throw new Error('Select a photo (PNG, JPG, WebP, or SVG) to convert into embroidery.');
      }
      const startRes = await uploadAdminCatalogPhotoAndDigitize('', {
        name,
        category,
        tags,
        targetWidthMm,
        maxColors,
        removeBg,
        designIdOverride,
        file,
      });
      const jobId = startRes?.job?.id;
      if (!jobId) {
        throw new Error('Backend did not return a digitization job ID.');
      }
      if (onProgress) onProgress(startRes.job);
      const doneJob = await pollJob(jobId, onProgress, { intervalMs: 700, maxAttempts: 180 });
      const result = doneJob?.result || {};
      if (result.catalog) applyBackendCatalog(result.catalog);
      if (selectNow && result.design?.id) {
        setSlotDesigns((prev) => ({ ...prev, [activeSlot]: result.design.id }));
      }
      const stitchTxt = result.design?.stitchCount
        ? ` (${Number(result.design.stitchCount).toLocaleString()} stitches)`
        : '';
      showToast(`Converted & published "${result.design?.name || name}"${stitchTxt}`);
      return result.design;
    },
    [adminAuthReady, applyBackendCatalog, activeSlot, showToast],
  );

  const uploadCatalogDesignToBackend = useCallback(
    async ({ name, category = 'Street', stitchCount = 12500, tags = '', file = null, assetUrl = '', removeBg = false, selectNow = true }) => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to upload designs.');
      }
      const res = await uploadAdminCatalogDesign('', {
        name,
        category,
        stitchCount,
        tags,
        file,
        assetUrl,
        removeBg,
      });
      if (res?.catalog) applyBackendCatalog(res.catalog);
      if (selectNow && res?.design?.id) {
        setSlotDesigns((prev) => ({ ...prev, [activeSlot]: res.design.id }));
      }
      showToast(`Uploaded "${res?.design?.name || name}" to live design vault`);
      return res?.design;
    },
    [adminAuthReady, applyBackendCatalog, activeSlot, showToast],
  );

  const updateCatalogDesignOnBackend = useCallback(
    async (id, { name, category = 'Street', stitchCount = 12500, tags = '', file = null, assetUrl = '', removeBg = false }) => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to edit designs.');
      }
      const res = await updateAdminCatalogDesign('', id, {
        name,
        category,
        stitchCount,
        tags,
        file,
        assetUrl,
        removeBg,
      });
      if (res?.catalog) applyBackendCatalog(res.catalog);
      showToast(`Updated "${res?.design?.name || name}"`);
      return res?.design;
    },
    [adminAuthReady, applyBackendCatalog, showToast],
  );

  const deleteCatalogDesignOnBackend = useCallback(
    async (id, label = '') => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to delete designs.');
      }
      const res = await deleteAdminCatalogDesign('', id);
      if (res?.catalog) applyBackendCatalog(res.catalog);
      const displayLabel = label || id;
      if (res?.deleted?.was_custom) {
        showToast(`Permanently deleted "${displayLabel}"`);
      } else {
        showToast(`Deleted "${displayLabel}" from storefront`, {
          label: 'Undo',
          onClick: async () => {
            try {
              const restored = await restoreAdminCatalogDesigns('', id);
              if (restored?.catalog) applyBackendCatalog(restored.catalog);
              showToast(`Restored "${displayLabel}"`);
            } catch {
              // ignore
            }
          },
        });
      }
      return res;
    },
    [adminAuthReady, applyBackendCatalog, showToast],
  );

  const restoreCatalogDesignsOnBackend = useCallback(
    async (designId = null) => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to restore designs.');
      }
      const res = await restoreAdminCatalogDesigns('', designId);
      if (res?.catalog) applyBackendCatalog(res.catalog);
      showToast('Restored removed default vault designs');
    },
    [adminAuthReady, applyBackendCatalog, showToast],
  );

  // Backend-persisted Pre-Made / Ready-Made Clothes CRUD
  const createPremadeOnBackend = useCallback(
    async (payload) => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to add ready-made clothes.');
      }
      const res = await createAdminPremadeProduct('', payload);
      if (res?.premade) applyBackendPremade(res.premade);
      showToast(`Added "${res?.product?.name || payload.name}" to Ready-made drops`);
      return res?.product;
    },
    [adminAuthReady, applyBackendPremade, showToast],
  );

  const updatePremadeOnBackend = useCallback(
    async (productId, payload) => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to update ready-made clothes.');
      }
      const res = await updateAdminPremadeProduct('', productId, payload);
      if (res?.premade) applyBackendPremade(res.premade);
      showToast(`Updated "${res?.product?.name || payload.name}"`);
      return res?.product;
    },
    [adminAuthReady, applyBackendPremade, showToast],
  );

  const deletePremadeOnBackend = useCallback(
    async (productId, label = '') => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to remove ready-made clothes.');
      }
      const res = await deleteAdminPremadeProduct('', productId);
      if (res?.premade) applyBackendPremade(res.premade);
      const displayLabel = label || productId;
      if (res?.deleted?.was_custom) {
        showToast(`Permanently removed "${displayLabel}"`);
      } else {
        showToast(`Removed "${displayLabel}" from Ready-made`, {
          label: 'Undo',
          onClick: async () => {
            try {
              const restored = await restoreAdminPremadeProducts('', productId);
              if (restored?.premade) applyBackendPremade(restored.premade);
              showToast(`Restored "${displayLabel}"`);
            } catch {
              // ignore
            }
          },
        });
      }
      return res;
    },
    [adminAuthReady, applyBackendPremade, showToast],
  );

  const restorePremadeOnBackend = useCallback(
    async (productId = null) => {
      if (!adminAuthReady) {
        throw new Error('Admin sign-in required to restore ready-made clothes.');
      }
      const res = await restoreAdminPremadeProducts('', productId);
      if (res?.premade) applyBackendPremade(res.premade);
      showToast('Restored removed default ready-made items');
    },
    [adminAuthReady, applyBackendPremade, showToast],
  );

  // Live Customer Order Status Sync (automatically reflects Admin Processing / Completed / Delivered ticks)
  const localOrderNumbers = useMemo(() => {
    const combined = [
      ...orders.map((o) => o.orderNumber).filter(Boolean),
      ...savedTrackedNumbers.filter(Boolean),
    ];
    return [...new Set(combined.map((n) => String(n).trim().toUpperCase()))].slice(0, 15);
  }, [orders, savedTrackedNumbers]);

  const refreshTrackedOrders = useCallback(
    async ({ email = userEmail, orderNumber = '', silent = false } = {}) => {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanNum = String(orderNumber || '').trim().toUpperCase();
      const isManualSingleLookup = Boolean(cleanNum) || (Boolean(cleanEmail) && cleanEmail !== userEmail);
      if (!cleanEmail && !cleanNum && localOrderNumbers.length === 0) {
        return [];
      }
      if (!silent) setTrackingLoading(true);
      try {
        const res = await trackCustomerOrders({
          email: cleanNum ? '' : cleanEmail,
          orderNumber: cleanNum,
          orderNumbers: isManualSingleLookup ? [] : localOrderNumbers,
        });
        const list = Array.isArray(res?.orders) ? res.orders : [];
        setTrackedOrders(list);
        setTrackingLastChecked(res?.checked_at || new Date().toISOString());

        // Persist matched order numbers so closing the tracker keeps live status banner active
        if (list.length > 0 && isManualSingleLookup) {
          const matchedNums = list.map((o) => o.order_number).filter(Boolean);
          setSavedTrackedNumbers((prev) =>
            [...new Set([...matchedNums, ...prev])].slice(0, 15),
          );
        }
        return list;
      } catch {
        return [];
      } finally {
        if (!silent) setTrackingLoading(false);
      }
    },
    [userEmail, localOrderNumbers],
  );

  useEffect(() => {
    if (!userEmail && localOrderNumbers.length === 0) {
      return undefined;
    }
    refreshTrackedOrders({ silent: true });
    const intervalMs = orderTrackerOpen ? 12000 : 25000;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshTrackedOrders({ silent: true });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [userEmail, localOrderNumbers, orderTrackerOpen, refreshTrackedOrders]);

  const activeTrackedOrder = useMemo(() => {
    if (trackedOrders.length === 0) return null;
    return trackedOrders.find((o) => o.status !== 'delivered') || trackedOrders[0];
  }, [trackedOrders]);

  // ADMIN: Update live pricing, fabrics, delivery & announcement settings
  const updateStoreSettings = useCallback(
    (nextSettings) => {
      setStoreSettings((prev) => ({ ...prev, ...nextSettings }));
      showToast('Updated storefront settings');
    },
    [showToast],
  );

  const resetStoreSettings = useCallback(() => {
    setStoreSettings(DEFAULT_STORE_SETTINGS);
    showToast('Reset storefront settings to defaults');
  }, [showToast]);

  // Passwordless Email Sign-In (no password required)
  const signInWithEmail = useCallback(
    (email, { silent = false } = {}) => {
      const cleaned = String(email || '').trim().toLowerCase();
      if (!cleaned) return false;
      setUserEmail(cleaned);
      setEmailModalOpen(false);
      if (!silent) {
        showToast(`Signed in as ${cleaned}`);
      }
      return true;
    },
    [showToast],
  );

  const signOutEmail = useCallback(() => {
    setUserEmail('');
    setEmailModalOpen(false);
    showToast('Signed out');
  }, [showToast]);

  // User Profile backend sync (loads remote saved designs on email sign-in and pushes updates)
  const pushProfileToBackend = useCallback(
    async ({
      displayName = profileName,
      preferredSize = size,
      nextBuilds = savedBuilds,
      nextStitches = savedStitches,
      targetEmail = userEmail,
    } = {}) => {
      const clean = String(targetEmail || '').trim().toLowerCase();
      if (!clean) return null;
      try {
        const res = await saveUserProfile({
          email: clean,
          display_name: displayName,
          preferred_size: preferredSize,
          saved_builds: nextBuilds,
          saved_stitches: nextStitches,
        });
        return res?.profile || null;
      } catch {
        return null;
      }
    },
    [profileName, size, savedBuilds, savedStitches, userEmail],
  );

  useEffect(() => {
    const clean = String(userEmail || '').trim().toLowerCase();
    if (!clean) return undefined;
    let active = true;
    setProfileSyncing(true);
    fetchUserProfile(clean)
      .then((res) => {
        if (!active || !res?.profile) return;
        const remote = res.profile;
        const remoteBuilds = Array.isArray(remote.saved_builds) ? remote.saved_builds : [];
        const remoteStitches = Array.isArray(remote.saved_stitches) ? remote.saved_stitches : [];

        const mergedBuilds = mergeByIdNewest(savedBuilds, remoteBuilds).slice(0, 50);
        const mergedStitches = mergeByIdNewest(savedStitches, remoteStitches).slice(0, 60);
        const mergedName = profileName || remote.display_name || '';

        const remoteAi = extractAiSnapshotsFromProfile({
          savedBuilds: mergedBuilds,
          savedStitches: mergedStitches,
        });
        if (remoteAi.length > 0) {
          setAiDesigns((prev) => mergeByIdNewest(prev, remoteAi));
        }

        setSavedBuilds(mergedBuilds);
        setSavedStitches(mergedStitches);
        if (remote.display_name && !profileName) {
          setProfileName(remote.display_name);
        }

        if (
          mergedBuilds.length > remoteBuilds.length ||
          mergedStitches.length > remoteStitches.length
        ) {
          saveUserProfile({
            email: clean,
            display_name: mergedName,
            preferred_size: remote.preferred_size || size,
            saved_builds: mergedBuilds,
            saved_stitches: mergedStitches,
          }).catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setProfileSyncing(false);
      });
    return () => {
      active = false;
    };
  }, [userEmail]);

  // Record placed batch orders so studio owner can email customers to confirm
  const recordOrder = useCallback((orderRecord) => {
    setOrders((prev) => [
      {
        ...orderRecord,
        createdAt: new Date().toISOString(),
        emailConfirmed: false,
      },
      ...prev,
    ]);
  }, []);

  const toggleOrderConfirmed = useCallback((orderNumber) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.orderNumber === orderNumber ? { ...o, emailConfirmed: !o.emailConfirmed } : o,
      ),
    );
  }, []);

  // Derived active embroidery slots (front, back, and optional 3D sleeve placements)
  const activeEmbroiderySlots = useMemo(() => {
    return allLivePlacements
      .map((p) => {
        const dId = slotDesigns[p.id];
        if (!dId) return null;
        const design = resolveDesign(dId);
        if (!design) return null;
        return {
          placement: p,
          design,
          transform: { ...DEFAULT_SLOT_TRANSFORM, ...(slotTransforms[p.id] || {}) },
        };
      })
      .filter(Boolean);
  }, [allLivePlacements, slotDesigns, slotTransforms, resolveDesign]);

  const currentGarment = liveGarments[garmentId] || liveGarments.hoodie;
  const currentColor = getColorById(colorId);
  const currentPlacement = getLivePlacementById(activeSlot);
  const activeDesignId = slotDesigns[activeSlot] || activeEmbroiderySlots[0]?.design.id || allDesigns[0]?.id || 'MI-KR-01';
  const currentDesign = resolveDesign(activeDesignId) || allDesigns[0];

  // Dynamic price combining live backend stitch-based pricing when an AI design is active
  const currentPrice = useMemo(() => {
    const aiSlots = activeEmbroiderySlots.filter((s) => s.design?.isAiDigitized);
    if (aiSlots.length === 0) {
      return computeMultiSlotPrice(garmentId, slotDesigns, storeSettings);
    }
    let total = currentGarment.price;
    const presetSlots = activeEmbroiderySlots.filter((s) => !s.design?.isAiDigitized);
    for (const s of aiSlots) {
      if (s.design.pricing?.embroidery_subtotal_npr != null) {
        total += Number(s.design.pricing.embroidery_subtotal_npr);
      } else if (backendPricingRules) {
        total += Number(backendPricingRules.setup_customization_fee || 150);
      }
    }
    for (const s of presetSlots) {
      total += s.placement.id === 'back-print'
        ? Number(storeSettings.backAddonPrice ?? 350)
        : Number(storeSettings.extraChestPrice ?? 250);
    }
    return Math.round(total);
  }, [activeEmbroiderySlots, garmentId, slotDesigns, storeSettings, currentGarment.price, backendPricingRules]);

  const unapprovedAiSlot = useMemo(
    () =>
      activeEmbroiderySlots.find(
        (s) => s.design?.isAiDigitized && (!s.design.validationReport?.valid || !s.design.approved),
      ) || null,
    [activeEmbroiderySlots],
  );

  const addCurrentToCart = useCallback(() => {
    if (unapprovedAiSlot) {
      showToast(
        !unapprovedAiSlot.design.validationReport?.valid
          ? `Digitize and validate "${unapprovedAiSlot.design.name}" before adding to bag.`
          : `Approve the stitch simulation for "${unapprovedAiSlot.design.name}" before adding to bag.`,
      );
      return;
    }

    const slotSignature =
      activeEmbroiderySlots.length > 0
        ? activeEmbroiderySlots.map((s) => `${s.placement.id}:${s.design.id}`).join('|')
        : 'plain-blank';
    const cartKey = `${garmentId}__${colorId}__${size}__${slotSignature}`;

    const embroiderySlotsPayload = activeEmbroiderySlots.map((s) => ({
      placementId: s.placement.id,
      placementName: s.placement.name,
      designId: s.design.id,
      aiDesignId: s.design.isAiDigitized ? s.design.aiDesignId : null,
      designName: s.design.name,
      designCategory: s.design.category,
      stitchCount: s.design.stitchCount || null,
      widthMm: s.design.widthMm || null,
      heightMm: s.design.heightMm || null,
      threads: s.design.threads || null,
      transform: s.transform || DEFAULT_SLOT_TRANSFORM,
      approved: s.design.isAiDigitized ? Boolean(s.design.approved) : true,
    }));

    const primary = embroiderySlotsPayload[0];
    const itemPayload = {
      cartKey,
      garmentId,
      garmentName: currentGarment.name,
      colorId,
      colorName: currentColor.name,
      colorHex: currentColor.hex,
      isDarkFabric: currentColor.isDark,
      size,
      placementId: primary ? primary.placementId : 'plain-blank',
      placementName:
        activeEmbroiderySlots.length > 0
          ? activeEmbroiderySlots.map((s) => s.placement.name).join(' + ')
          : 'Plain blank (no embroidery)',
      designId: primary ? primary.designId : null,
      designName:
        embroiderySlotsPayload.length === 0
          ? 'Plain blank'
          : embroiderySlotsPayload.length === 1
          ? primary.designName
          : `${embroiderySlotsPayload.length} custom stitches`,
      embroiderySlots: embroiderySlotsPayload,
      unitPrice: currentPrice,
      quantity: 1,
    };

    setCart((prev) => {
      const existing = prev.find((i) => i.cartKey === cartKey);
      if (existing) {
        return prev.map((i) =>
          i.cartKey === cartKey ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [itemPayload, ...prev];
    });

    const stitchLabel =
      activeEmbroiderySlots.length === 0
        ? 'plain blank'
        : `${activeEmbroiderySlots.length} ${
            activeEmbroiderySlots.length === 1 ? 'stitch' : 'stitches'
          }`;

    showToast(`Added ${currentGarment.shortName} (${stitchLabel}, Size ${size}) to bag`, {
      label: 'Open bag',
      onClick: () => setCartOpen(true),
    });
  }, [
    unapprovedAiSlot,
    activeEmbroiderySlots,
    garmentId,
    colorId,
    size,
    currentGarment,
    currentColor,
    currentPrice,
    showToast,
  ]);

  // Add a curated pre-made hoodie, T-shirt, or football jersey straight to the shopping bag
  const addPremadeToCart = useCallback(
    (product, selectedSize = 'L', colorOverrideId = null) => {
      if (!product) return;
      const effectiveColorId = colorOverrideId || product.colorId;
      const c = getColorById(effectiveColorId);
      const slotsPayload = livePlacements
        .map((p) => {
          const dId = product.slotDesigns?.[p.id];
          if (!dId) return null;
          const design = resolveDesign(dId);
          if (!design) return null;
          return {
            placementId: p.id,
            placementName: p.name,
            designId: design.id,
            aiDesignId: null,
            designName: design.name,
            designCategory: design.category,
            stitchCount: design.stitchCount || null,
            approved: true,
          };
        })
        .filter(Boolean);

      const unitPrice =
        product.priceOverrideNpr != null && Number(product.priceOverrideNpr) > 0
          ? Math.round(Number(product.priceOverrideNpr))
          : computeMultiSlotPrice(product.garmentId, product.slotDesigns, storeSettings);
      const slotSignature =
        slotsPayload.length > 0
          ? slotsPayload.map((s) => `${s.placementId}:${s.designId}`).join('|')
          : 'plain-blank';
      const cartKey = `premade__${product.id}__${c.id}__${selectedSize}__${slotSignature}`;
      const primary = slotsPayload[0];

      const itemPayload = {
        cartKey,
        premadeId: product.id,
        garmentId: product.garmentId,
        garmentName: product.name,
        colorId: c.id,
        colorName: c.name,
        colorHex: c.hex,
        isDarkFabric: c.isDark,
        size: selectedSize,
        placementId: primary ? primary.placementId : 'plain-blank',
        placementName:
          slotsPayload.length > 0
            ? slotsPayload.map((s) => s.placementName).join(' + ')
            : 'Plain blank',
        designId: primary ? primary.designId : null,
        designName:
          slotsPayload.length === 1
            ? primary.designName
            : `${slotsPayload.length} curated stitches`,
        embroiderySlots: slotsPayload,
        unitPrice,
        quantity: 1,
      };

      setCart((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.cartKey === cartKey ? { ...i, quantity: i.quantity + 1 } : i,
          );
        }
        return [itemPayload, ...prev];
      });

      showToast(`Added ${product.name} (${c.name}, Size ${selectedSize}) to bag`, {
        label: 'Open bag',
        onClick: () => setCartOpen(true),
      });
    },
    [livePlacements, resolveDesign, storeSettings, showToast],
  );

  // Load any pre-made garment directly into the Customizer so shoppers can tweak it
  const loadPremadeIntoCustomizer = useCallback(
    (product, selectedSize = 'L', colorOverrideId = null) => {
      if (!product) return;
      setGarmentId(product.garmentId);
      setColorId(colorOverrideId || product.colorId);
      setSize(selectedSize);
      setSlotDesigns({
        'left-chest': product.slotDesigns?.['left-chest'] || null,
        'center-chest': product.slotDesigns?.['center-chest'] || null,
        'back-print': product.slotDesigns?.['back-print'] || null,
      });
      const firstActive =
        (product.defaultView === 'back' && product.slotDesigns?.['back-print']
          ? 'back-print'
          : null) ||
        ['left-chest', 'center-chest', 'back-print'].find((k) =>
          Boolean(product.slotDesigns?.[k]),
        ) ||
        'left-chest';
      setActiveSlot(firstActive);
      showToast(`Loaded "${product.name}" into customizer`);
      const el = document.getElementById('customize');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    },
    [showToast],
  );

  // USER PROFILE ACTIONS: Save, rename, delete, and reuse custom garment builds & stitches
  const saveStitchToProfile = useCallback(
    (designObj, { silent = false } = {}) => {
      if (!designObj?.id) return null;
      const snapshot = {
        ...designObj,
        savedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      if (snapshot.isAiDigitized) {
        setAiDesigns((prev) => {
          const exists = prev.some((d) => d.id === snapshot.id);
          return exists
            ? prev.map((d) => (d.id === snapshot.id ? snapshot : d))
            : [snapshot, ...prev];
        });
      }
      const nextStitches = [
        snapshot,
        ...savedStitches.filter((item) => item.id !== snapshot.id),
      ].slice(0, 60);
      setSavedStitches(nextStitches);
      pushProfileToBackend({ nextStitches });
      if (!silent) {
        showToast(`Saved "${snapshot.name}" to your stitches`, {
          label: 'Open profile',
          onClick: () => {
            setProfileTab('stitches');
            setProfileOpen(true);
          },
        });
      }
      return snapshot;
    },
    [savedStitches, pushProfileToBackend, showToast],
  );

  const removeSavedStitch = useCallback(
    (stitchId) => {
      const target = savedStitches.find((s) => s.id === stitchId);
      const nextStitches = savedStitches.filter((s) => s.id !== stitchId);
      setSavedStitches(nextStitches);
      pushProfileToBackend({ nextStitches });
      if (target) {
        showToast(`Removed "${target.name}" from saved stitches`);
      }
    },
    [savedStitches, pushProfileToBackend, showToast],
  );

  const applySavedStitchToActiveSlot = useCallback(
    (designObj, targetSection = 'customize') => {
      if (!designObj?.id) return;
      if (designObj.isAiDigitized) {
        setAiDesigns((prev) => {
          const exists = prev.some((d) => d.id === designObj.id);
          return exists
            ? prev.map((d) => (d.id === designObj.id ? designObj : d))
            : [designObj, ...prev];
        });
      }
      setSlotDesigns((prev) => ({
        ...prev,
        [activeSlot]: designObj.id,
      }));
      setProfileOpen(false);
      showToast(`Applied "${designObj.name}" to ${currentPlacement.name.toLowerCase()}`);
      const el = document.getElementById(
        targetSection === '3d' ? 'fit-visualizer' : 'customize',
      );
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [activeSlot, currentPlacement.name, showToast],
  );

  const saveCurrentBuildToProfile = useCallback(
    (customName = '') => {
      const cleanName = String(customName || '').trim();
      const firstDesign = activeEmbroiderySlots[0]?.design?.name;
      const autoName = firstDesign
        ? `${currentColor.name} ${currentGarment.shortName} (${firstDesign})`
        : `${currentColor.name} ${currentGarment.shortName}`;

      const aiSnapshots = {};
      const newAiStitches = [];
      for (const slot of activeEmbroiderySlots) {
        if (slot.design?.isAiDigitized) {
          const snap = {
            ...slot.design,
            savedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          aiSnapshots[snap.id] = snap;
          newAiStitches.push(snap);
        }
      }

      const now = new Date().toISOString();
      const buildRecord = {
        id: `bld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName || autoName,
        garmentId,
        colorId,
        size,
        slotDesigns: { ...slotDesigns },
        slotTransforms: { ...slotTransforms },
        unitPrice: currentPrice,
        aiDesignSnapshots: aiSnapshots,
        createdAt: now,
        updatedAt: now,
      };

      const nextBuilds = [buildRecord, ...savedBuilds].slice(0, 50);
      let nextStitches = savedStitches;
      if (newAiStitches.length > 0) {
        nextStitches = mergeByIdNewest(newAiStitches, savedStitches).slice(0, 60);
        setSavedStitches(nextStitches);
      }
      setSavedBuilds(nextBuilds);
      pushProfileToBackend({ nextBuilds, nextStitches });
      showToast(`Saved "${buildRecord.name}" to your profile`, {
        label: 'View saved',
        onClick: () => {
          setProfileTab('builds');
          setProfileOpen(true);
        },
      });
      return buildRecord;
    },
    [
      activeEmbroiderySlots,
      currentColor.name,
      currentGarment.shortName,
      garmentId,
      colorId,
      size,
      slotDesigns,
      slotTransforms,
      currentPrice,
      savedBuilds,
      savedStitches,
      pushProfileToBackend,
      showToast,
    ],
  );

  const loadSavedBuild = useCallback(
    (build, targetSection = 'customize') => {
      if (!build) return;
      const snaps =
        build.aiDesignSnapshots && typeof build.aiDesignSnapshots === 'object'
          ? Object.values(build.aiDesignSnapshots)
          : [];
      if (snaps.length > 0) {
        setAiDesigns((prev) => mergeByIdNewest(prev, snaps));
      }

      const nextSlots = {
        'left-chest': null,
        'center-chest': null,
        'back-print': null,
        'left-sleeve': null,
        'right-sleeve': null,
        ...(build.slotDesigns || {}),
      };
      setGarmentId(build.garmentId || 'hoodie');
      setColorId(build.colorId || 'black');
      setSize(build.size || 'L');
      setSlotDesigns(nextSlots);
      setSlotTransforms(build.slotTransforms || {});

      const firstSlot =
        ['left-chest', 'center-chest', 'back-print', 'left-sleeve', 'right-sleeve'].find(
          (k) => Boolean(nextSlots[k]),
        ) || 'left-chest';
      setActiveSlot(firstSlot);
      setProfileOpen(false);
      showToast(`Loaded "${build.name}" into studio`);
      const el = document.getElementById(
        targetSection === '3d' ? 'fit-visualizer' : 'customize',
      );
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [showToast],
  );

  const deleteSavedBuild = useCallback(
    (buildId) => {
      const target = savedBuilds.find((b) => b.id === buildId);
      const nextBuilds = savedBuilds.filter((b) => b.id !== buildId);
      setSavedBuilds(nextBuilds);
      pushProfileToBackend({ nextBuilds });
      if (target) {
        showToast(`Deleted "${target.name}" from saved builds`);
      }
    },
    [savedBuilds, pushProfileToBackend, showToast],
  );

  const renameSavedBuild = useCallback(
    (buildId, newName) => {
      const clean = String(newName || '').trim();
      if (!clean) return;
      const nextBuilds = savedBuilds.map((b) =>
        b.id === buildId ? { ...b, name: clean, updatedAt: new Date().toISOString() } : b,
      );
      setSavedBuilds(nextBuilds);
      pushProfileToBackend({ nextBuilds });
      showToast(`Renamed build to "${clean}"`);
    },
    [savedBuilds, pushProfileToBackend, showToast],
  );

  const addSavedBuildToCart = useCallback(
    (build) => {
      if (!build) return;
      const snaps =
        build.aiDesignSnapshots && typeof build.aiDesignSnapshots === 'object'
          ? build.aiDesignSnapshots
          : {};
      const slotsList = allLivePlacements
        .map((p) => {
          const dId = build.slotDesigns?.[p.id];
          if (!dId) return null;
          const design = snaps[dId] || resolveDesign(dId);
          if (!design) return null;
          return {
            placement: p,
            design,
            transform: {
              ...DEFAULT_SLOT_TRANSFORM,
              ...(build.slotTransforms?.[p.id] || {}),
            },
          };
        })
        .filter(Boolean);

      const unapproved = slotsList.find(
        (s) => s.design?.isAiDigitized && (!s.design.validationReport?.valid || !s.design.approved),
      );
      if (unapproved) {
        loadSavedBuild(build, 'customize');
        showToast(`Review and approve "${unapproved.design.name}" before adding to bag.`);
        return;
      }

      const bGarment = liveGarments[build.garmentId] || liveGarments.hoodie;
      const bColor = getColorById(build.colorId || 'black');
      const bSize = build.size || 'L';
      const slotSignature =
        slotsList.length > 0
          ? slotsList.map((s) => `${s.placement.id}:${s.design.id}`).join('|')
          : 'plain-blank';
      const cartKey = `${build.garmentId}__${bColor.id}__${bSize}__${slotSignature}`;

      const embroiderySlotsPayload = slotsList.map((s) => ({
        placementId: s.placement.id,
        placementName: s.placement.name,
        designId: s.design.id,
        aiDesignId: s.design.isAiDigitized ? s.design.aiDesignId || s.design.id : null,
        designName: s.design.name,
        designCategory: s.design.category,
        stitchCount: s.design.stitchCount || null,
        widthMm: s.design.widthMm || null,
        heightMm: s.design.heightMm || null,
        threads: s.design.threads || null,
        transform: s.transform,
        approved: true,
      }));
      const primary = embroiderySlotsPayload[0];
      const itemPayload = {
        cartKey,
        garmentId: build.garmentId,
        garmentName: bGarment.name,
        colorId: bColor.id,
        colorName: bColor.name,
        colorHex: bColor.hex,
        isDarkFabric: bColor.isDark,
        size: bSize,
        placementId: primary ? primary.placementId : 'plain-blank',
        placementName:
          slotsList.length > 0
            ? slotsList.map((s) => s.placement.name).join(' + ')
            : 'Plain blank (no embroidery)',
        designId: primary ? primary.designId : null,
        designName:
          embroiderySlotsPayload.length === 0
            ? 'Plain blank'
            : embroiderySlotsPayload.length === 1
            ? primary.designName
            : `${embroiderySlotsPayload.length} custom stitches`,
        embroiderySlots: embroiderySlotsPayload,
        unitPrice: Number(build.unitPrice || bGarment.price),
        quantity: 1,
      };

      setCart((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.cartKey === cartKey ? { ...i, quantity: i.quantity + 1 } : i,
          );
        }
        return [itemPayload, ...prev];
      });
      setProfileOpen(false);
      setCartOpen(true);
      showToast(`Added "${build.name}" to bag`);
    },
    [allLivePlacements, resolveDesign, liveGarments, loadSavedBuild, showToast],
  );

  const updateProfileMeta = useCallback(
    ({ displayName, preferredSize } = {}) => {
      const nextName =
        displayName !== undefined ? String(displayName).trim().slice(0, 60) : profileName;
      const nextSize =
        preferredSize && SIZES.includes(preferredSize) ? preferredSize : size;
      if (displayName !== undefined) setProfileName(nextName);
      if (preferredSize && SIZES.includes(preferredSize)) setSize(nextSize);
      pushProfileToBackend({ displayName: nextName, preferredSize: nextSize });
      showToast('Updated profile preferences');
    },
    [profileName, size, pushProfileToBackend, showToast],
  );

  const updateQuantity = useCallback((cartKey, delta) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartKey === cartKey
            ? { ...item, quantity: Math.max(0, item.quantity + delta) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }, []);

  const removeItem = useCallback((cartKey) => {
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const itemCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart],
  );

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      garmentId,
      setGarmentId,
      colorId,
      setColorId,
      size,
      setSize,
      liveGarments,
      liveGarmentList,
      livePlacements,
      allLivePlacements,
      storeSettings,
      backendPricingRules,
      setBackendPricingRules,
      backendHoops,
      backendTools,
      backendCatalogSynced,
      adminUser,
      adminAuthReady,
      adminAuthChecked,
      refreshAdminSession,
      signInAdmin,
      signOutAdmin,
      uploadCatalogDesignToBackend,
      uploadCatalogPhotoAndDigitizeOnBackend,
      updateCatalogDesignOnBackend,
      deleteCatalogDesignOnBackend,
      restoreCatalogDesignsOnBackend,
      aiDesigns,
      syncAiDesignToSlot,
      unapprovedAiSlot,
      updateStoreSettings,
      resetStoreSettings,
      slotDesigns,
      slotTransforms,
      updateSlotTransform,
      resetSlotTransform,
      activeSlot,
      placementId: activeSlot,
      setPlacementId: selectPlacementSlot,
      selectPlacementSlot,
      togglePlacementSlot,
      activeEmbroiderySlots,
      designId: activeDesignId,
      setDesignId,
      allDesigns,
      customDesigns,
      designEdits,
      removedDesignIds,
      addCustomDesign,
      updateDesign,
      removeDesign,
      restoreAllRemoved,
      resolveDesign,
      currentGarment,
      currentColor,
      currentPlacement,
      currentDesign,
      currentPrice,
      cart,
      itemCount,
      subtotal,
      cartOpen,
      setCartOpen,
      adminOpen,
      setAdminOpen,
      userEmail,
      emailModalOpen,
      setEmailModalOpen,
      profileOpen,
      setProfileOpen,
      profileTab,
      setProfileTab,
      profileName,
      savedBuilds,
      savedStitches,
      profileSyncing,
      saveCurrentBuildToProfile,
      loadSavedBuild,
      deleteSavedBuild,
      renameSavedBuild,
      addSavedBuildToCart,
      saveStitchToProfile,
      removeSavedStitch,
      applySavedStitchToActiveSlot,
      updateProfileMeta,
      signInWithEmail,
      signOutEmail,
      orders,
      recordOrder,
      toggleOrderConfirmed,
      addCurrentToCart,
      addPremadeToCart,
      loadPremadeIntoCustomizer,
      updateQuantity,
      removeItem,
      clearCart,
      toast,
      showToast,
      dismissToast: () => setToast(null),
      allPremadeProducts,
      collectionFilter,
      setCollectionFilter,
      selectedProduct,
      setSelectedProduct,
      customPremadeProducts,
      premadeEdits,
      removedPremadeIds,
      createPremadeOnBackend,
      updatePremadeOnBackend,
      deletePremadeOnBackend,
      restorePremadeOnBackend,
      orderTrackerOpen,
      setOrderTrackerOpen,
      trackedOrders,
      activeTrackedOrder,
      trackingLoading,
      trackingLastChecked,
      refreshTrackedOrders,
    }),
    [
      theme,
      setTheme,
      toggleTheme,
      garmentId,
      colorId,
      size,
      liveGarments,
      liveGarmentList,
      livePlacements,
      allLivePlacements,
      storeSettings,
      backendPricingRules,
      backendHoops,
      backendTools,
      backendCatalogSynced,
      adminUser,
      adminAuthReady,
      adminAuthChecked,
      refreshAdminSession,
      signInAdmin,
      signOutAdmin,
      uploadCatalogDesignToBackend,
      uploadCatalogPhotoAndDigitizeOnBackend,
      updateCatalogDesignOnBackend,
      deleteCatalogDesignOnBackend,
      restoreCatalogDesignsOnBackend,
      aiDesigns,
      syncAiDesignToSlot,
      unapprovedAiSlot,
      updateStoreSettings,
      resetStoreSettings,
      slotDesigns,
      slotTransforms,
      updateSlotTransform,
      resetSlotTransform,
      activeSlot,
      selectPlacementSlot,
      togglePlacementSlot,
      activeEmbroiderySlots,
      activeDesignId,
      setDesignId,
      allDesigns,
      customDesigns,
      designEdits,
      removedDesignIds,
      addCustomDesign,
      updateDesign,
      removeDesign,
      restoreAllRemoved,
      resolveDesign,
      currentGarment,
      currentColor,
      currentPlacement,
      currentDesign,
      currentPrice,
      cart,
      itemCount,
      subtotal,
      cartOpen,
      adminOpen,
      userEmail,
      emailModalOpen,
      profileOpen,
      profileTab,
      profileName,
      savedBuilds,
      savedStitches,
      profileSyncing,
      saveCurrentBuildToProfile,
      loadSavedBuild,
      deleteSavedBuild,
      renameSavedBuild,
      addSavedBuildToCart,
      saveStitchToProfile,
      removeSavedStitch,
      applySavedStitchToActiveSlot,
      updateProfileMeta,
      signInWithEmail,
      signOutEmail,
      orders,
      recordOrder,
      toggleOrderConfirmed,
      addCurrentToCart,
      addPremadeToCart,
      loadPremadeIntoCustomizer,
      updateQuantity,
      removeItem,
      clearCart,
      toast,
      showToast,
      allPremadeProducts,
      collectionFilter,
      selectedProduct,
      customPremadeProducts,
      premadeEdits,
      removedPremadeIds,
      createPremadeOnBackend,
      updatePremadeOnBackend,
      deletePremadeOnBackend,
      restorePremadeOnBackend,
      orderTrackerOpen,
      trackedOrders,
      activeTrackedOrder,
      trackingLoading,
      trackingLastChecked,
      refreshTrackedOrders,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside StoreProvider');
  }
  return ctx;
}
