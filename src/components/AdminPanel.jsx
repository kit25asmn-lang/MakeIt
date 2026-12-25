import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X,
  Upload,
  Link as LinkIcon,
  Search,
  Trash2,
  Eye,
  RotateCcw,
  Download,
  Plus,
  Pencil,
  Save,
  Sliders,
  Sparkles,
  Mail,
  CheckCircle2,
  ClipboardList,
  Lock,
  Unlock,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatNPR } from '../data/garments';
import {
  fetchAdminOrders,
  updateAdminOrderStatus,
  fetchBackendPricing,
  updateAdminPricing,
  downloadAdminAsset,
} from '../services/embroideryApi';
import { EmbroideryArtwork } from './EmbroideryArtwork';

const BASE_CATEGORIES = ['Minimal', 'Anime', 'Street', 'Typography', 'Retro', 'Abstract'];
const PAGE_LIMIT = 30;
const ORDER_STATUS_OPTIONS = [
  { id: 'pending', label: 'Pending', badge: 'bg-[#F59E0B]/15 text-[#B45309]' },
  { id: 'processing', label: 'Processing', badge: 'bg-[#1F4BFF]/15 text-[#1F4BFF]' },
  { id: 'completed', label: 'Completed', badge: 'bg-[#0D7A4F]/15 text-[#0D7A4F]' },
  { id: 'delivered', label: 'Delivered', badge: 'bg-black text-white' },
];
const EXPORT_FORMATS = ['pes', 'dst', 'jef', 'exp'];

const DEFAULT_DYNAMIC_PRICING = {
  tshirt_base_price: 1499,
  hoodie_base_price: 2899,
  per_1000_stitches_rate: 55,
  per_thread_color_fee: 60,
  setup_customization_fee: 150,
  size_tier_small_max_mm: 100,
  size_tier_small_fee: 0,
  size_tier_medium_max_mm: 180,
  size_tier_medium_fee: 150,
  size_tier_large_fee: 350,
  delivery_fee: 150,
  free_delivery_threshold: 2500,
};

/**
 * Downscales large uploaded PNG/JPG files cleanly to <= 640px so they stay
 * crisp on garments while fitting safely inside browser localStorage.
 */
function compressImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      if (file.type === 'image/svg+xml') {
        resolve(reader.result);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function AdminPanel() {
  const {
    adminOpen,
    setAdminOpen,
    allDesigns,
    customDesigns,
    designEdits,
    removedDesignIds,
    addCustomDesign,
    updateDesign,
    removeDesign,
    restoreAllRemoved,
    adminKey,
    adminAuthReady,
    unlockAdminSession,
    lockAdminSession,
    uploadCatalogDesignToBackend,
    updateCatalogDesignOnBackend,
    deleteCatalogDesignOnBackend,
    restoreCatalogDesignsOnBackend,
    storeSettings,
    backendPricingRules,
    setBackendPricingRules,
    updateStoreSettings,
    resetStoreSettings,
    orders,
    toggleOrderConfirmed,
    setDesignId,
    showToast,
  } = useStore();

  const [activeTab, setActiveTab] = useState('designs'); // 'designs' | 'orders' | 'settings'

  // Shared FastAPI Admin Auth state (verified & stored in StoreContext + sessionStorage)
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [authChecking, setAuthChecking] = useState(false);
  const [authError, setAuthError] = useState('');

  // Live SQLite production orders & downloads
  const [backendOrders, setBackendOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [downloadingKey, setDownloadingKey] = useState('');

  // Dynamic SQLite embroidery pricing draft
  const [pricingDraft, setPricingDraft] = useState(() => ({
    ...DEFAULT_DYNAMIC_PRICING,
    ...(backendPricingRules || {}),
  }));
  const [pricingSaving, setPricingSaving] = useState(false);

  // Design Add / Edit form state
  const [editingId, setEditingId] = useState(null);
  const [sourceMode, setSourceMode] = useState('upload'); // 'upload' | 'url'
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Street');
  const [stitchCount, setStitchCount] = useState('12500');
  const [tagsText, setTagsText] = useState('');
  const [assetUrl, setAssetUrl] = useState('');
  const [pickedFile, setPickedFile] = useState(null);
  const [uploadFilename, setUploadFilename] = useState('');
  const [submittingDesign, setSubmittingDesign] = useState(false);
  const [formError, setFormError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Storefront settings draft state
  const [settingsDraft, setSettingsDraft] = useState(storeSettings);
  const [settingsError, setSettingsError] = useState('');

  // Manage-catalog filters
  const [search, setSearch] = useState('');
  const [filterScope, setFilterScope] = useState('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_LIMIT);

  const fileInputRef = useRef(null);
  const formPanelRef = useRef(null);

  useEffect(() => {
    setSettingsDraft(storeSettings);
  }, [storeSettings]);

  useEffect(() => {
    if (backendPricingRules) {
      setPricingDraft((prev) => ({ ...prev, ...backendPricingRules }));
    }
  }, [backendPricingRules]);

  const loadBackendOrders = useCallback(
    async (keyToUse) => {
      if (!keyToUse) return;
      setOrdersLoading(true);
      setOrdersError('');
      try {
        const res = await fetchAdminOrders(keyToUse);
        setBackendOrders(Array.isArray(res?.orders) ? res.orders : []);
      } catch (err) {
        if (err.status === 401) {
          lockAdminSession();
          setAuthError('Admin key expired or rejected. Re-enter your Admin API key.');
        } else {
          setOrdersError(err.message || 'Could not load production orders from backend.');
        }
      } finally {
        setOrdersLoading(false);
      }
    },
    [lockAdminSession],
  );

  // Refresh live pricing & orders whenever Admin opens while unlocked
  useEffect(() => {
    if (!adminOpen) return;
    let active = true;

    fetchBackendPricing()
      .then((res) => {
        if (!active || !res?.rules) return;
        setBackendPricingRules(res.rules);
        setPricingDraft({ ...DEFAULT_DYNAMIC_PRICING, ...res.rules });
      })
      .catch(() => {});

    if (adminAuthReady && adminKey) {
      loadBackendOrders(adminKey);
    }

    return () => {
      active = false;
    };
  }, [adminOpen, adminAuthReady, adminKey, loadBackendOrders, setBackendPricingRules]);

  useEffect(() => {
    if (adminOpen && activeTab === 'orders' && adminAuthReady && adminKey) {
      loadBackendOrders(adminKey);
    }
  }, [adminOpen, activeTab, adminAuthReady, adminKey, loadBackendOrders]);

  const handleUnlockAdminApi = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthChecking(true);
    try {
      const verifiedKey = await unlockAdminSession(adminKeyInput);
      setAdminKeyInput('');
      await loadBackendOrders(verifiedKey);
    } catch (err) {
      setAuthError(err.message || 'Invalid Admin API key or backend server is offline.');
    } finally {
      setAuthChecking(false);
    }
  };

  const handleLockAdminApi = () => {
    lockAdminSession();
    setBackendOrders([]);
    setAuthError('');
  };

  const handleBackendStatusChange = async (orderId, nextStatus) => {
    if (!adminKey) return;
    setUpdatingOrderId(orderId);
    setOrdersError('');
    try {
      const res = await updateAdminOrderStatus(adminKey, orderId, nextStatus);
      setBackendOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: res.order.status } : o)),
      );
      showToast(`Updated order status to ${nextStatus}`);
    } catch (err) {
      setOrdersError(err.message || 'Failed to update order status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleDownloadProductionAsset = async (designId, kind, fallbackFilename) => {
    if (!adminKey) return;
    const key = `${designId}:${kind}`;
    setDownloadingKey(key);
    setOrdersError('');
    try {
      await downloadAdminAsset(adminKey, designId, kind, fallbackFilename);
      showToast(`Downloaded ${fallbackFilename || `${designId}.${kind}`}`);
    } catch (err) {
      setOrdersError(err.message || `Could not download ${kind}.`);
    } finally {
      setDownloadingKey('');
    }
  };

  // Deduplicate local-only orders not already returned by backend SQLite
  const localOnlyOrders = useMemo(() => {
    const backendNums = new Set(backendOrders.map((o) => o.order_number));
    return orders.filter((o) => !backendNums.has(o.orderNumber));
  }, [orders, backendOrders]);

  const totalOrderBadgeCount = backendOrders.length + localOnlyOrders.length;

  useEffect(() => {
    if (!adminOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') setAdminOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [adminOpen, setAdminOpen]);

  const photoAssetCount = useMemo(
    () => allDesigns.filter((d) => Boolean(d.assetUrl)).length,
    [allDesigns],
  );

  const editedCount = useMemo(() => Object.keys(designEdits || {}).length, [designEdits]);

  const filteredDesigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDesigns.filter((d) => {
      if (filterScope === 'custom' && !d.isCustomUpload) return false;
      if (filterScope === 'photo' && !d.assetUrl) return false;
      if (filterScope === 'edited' && !d.isEdited && !d.isCustomUpload) return false;
      if (
        !['all', 'custom', 'photo', 'edited'].includes(filterScope) &&
        d.category !== filterScope
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.tags.some((t) => t.includes(q))
      );
    });
  }, [allDesigns, search, filterScope]);

  if (!adminOpen) return null;

  const resetDesignForm = () => {
    setEditingId(null);
    setName('');
    setCategory('Street');
    setStitchCount('12500');
    setTagsText('');
    setAssetUrl('');
    setPickedFile(null);
    setUploadFilename('');
    setFormError('');
  };

  const handleStartEdit = (design) => {
    setEditingId(design.id);
    setName(design.name || '');
    setCategory(design.category || 'Street');
    setStitchCount(String(design.stitchCount || 12000));
    setTagsText((design.tags || []).join(', '));
    setAssetUrl(design.assetUrl || '');
    setPickedFile(null);
    setUploadFilename('');
    setSourceMode(design.assetUrl && !design.assetUrl.startsWith('data:') ? 'url' : 'upload');
    setFormError('');
    if (formPanelRef.current) {
      formPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleFilePicked = async (file) => {
    if (!file) return;
    setFormError('');
    setPickedFile(file);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setAssetUrl(dataUrl);
      setUploadFilename(file.name);
      if (!name.trim()) {
        const clean = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        setName(clean ? clean.replace(/\b\w/g, (c) => c.toUpperCase()) : '');
      }
    } catch (err) {
      setFormError(err.message || 'Could not process this image.');
    }
  };

  const handleSubmitDesign = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!name.trim() || name.trim().length < 2) {
      setFormError('Enter a design name (at least 2 characters).');
      return;
    }

    if (editingId) {
      if (adminAuthReady) {
        setSubmittingDesign(true);
        try {
          await updateCatalogDesignOnBackend(editingId, {
            name: name.trim(),
            category,
            stitchCount: Number(stitchCount) || 12000,
            tags: tagsText,
            file: sourceMode === 'upload' ? pickedFile : null,
            assetUrl: sourceMode === 'url' ? assetUrl.trim() : '',
          });
          resetDesignForm();
        } catch (err) {
          setFormError(err.message || 'Failed to update design on backend.');
        } finally {
          setSubmittingDesign(false);
        }
        return;
      }

      updateDesign(editingId, {
        name: name.trim(),
        category,
        stitchCount: Number(stitchCount) || 12000,
        tags: tagsText,
        assetUrl: assetUrl.trim() || null,
      });
      resetDesignForm();
      return;
    }

    if (!assetUrl.trim() && !pickedFile) {
      setFormError(
        sourceMode === 'upload'
          ? 'Upload a transparent PNG, SVG, or WebP embroidery file.'
          : 'Paste a direct image path or URL (e.g. /embroidery/your-patch.png or https://...).',
      );
      return;
    }

    if (adminAuthReady) {
      setSubmittingDesign(true);
      try {
        await uploadCatalogDesignToBackend({
          name: name.trim(),
          category,
          stitchCount: Number(stitchCount) || 12000,
          tags: tagsText,
          file: sourceMode === 'upload' ? pickedFile : null,
          assetUrl: sourceMode === 'url' ? assetUrl.trim() : '',
          selectNow: true,
        });
        resetDesignForm();
        setFilterScope('all');
      } catch (err) {
        setFormError(err.message || 'Failed to upload design to backend.');
      } finally {
        setSubmittingDesign(false);
      }
      return;
    }

    addCustomDesign({
      name: name.trim(),
      category,
      stitchCount: Number(stitchCount) || 12000,
      tags: tagsText,
      assetUrl: assetUrl.trim(),
      selectNow: true,
    });

    resetDesignForm();
    setFilterScope('all');
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSettingsError('');

    const tshirtPrice = Number(pricingDraft.tshirt_base_price);
    const hoodiePrice = Number(pricingDraft.hoodie_base_price);
    const per1000 = Number(pricingDraft.per_1000_stitches_rate);
    const perColor = Number(pricingDraft.per_thread_color_fee);
    const setupFee = Number(pricingDraft.setup_customization_fee);
    const smallMax = Number(pricingDraft.size_tier_small_max_mm);
    const smallFee = Number(pricingDraft.size_tier_small_fee);
    const mediumMax = Number(pricingDraft.size_tier_medium_max_mm);
    const mediumFee = Number(pricingDraft.size_tier_medium_fee);
    const largeFee = Number(pricingDraft.size_tier_large_fee);
    const deliveryFee = Number(pricingDraft.delivery_fee);
    const freeDeliveryThreshold = Number(pricingDraft.free_delivery_threshold);

    const extraChestPrice = Number(settingsDraft.extraChestPrice);
    const backSoloPrice = Number(settingsDraft.backSoloPrice);
    const backAddonPrice = Number(settingsDraft.backAddonPrice);

    if (
      !Number.isFinite(tshirtPrice) ||
      tshirtPrice < 100 ||
      !Number.isFinite(hoodiePrice) ||
      hoodiePrice < 100
    ) {
      setSettingsError('Enter valid NPR prices of at least 100 for T-shirt and Hoodie.');
      return;
    }

    if (
      !Number.isFinite(per1000) ||
      per1000 < 0 ||
      !Number.isFinite(perColor) ||
      perColor < 0 ||
      !Number.isFinite(setupFee) ||
      setupFee < 0
    ) {
      setSettingsError('Embroidery rates and fees must be zero or positive NPR amounts.');
      return;
    }

    if (mediumMax <= smallMax) {
      setSettingsError('Medium size tier max mm must be larger than the small size tier max mm.');
      return;
    }

    // Update storefront UI settings immediately
    updateStoreSettings({
      tshirtPrice,
      tshirtFabric: settingsDraft.tshirtFabric.trim(),
      hoodiePrice,
      hoodieFabric: settingsDraft.hoodieFabric.trim(),
      extraChestPrice: Math.max(0, extraChestPrice || 0),
      backSoloPrice: Math.max(0, backSoloPrice || 0),
      backAddonPrice: Math.max(0, backAddonPrice || 0),
      deliveryFee: Math.max(0, deliveryFee || 0),
      freeDeliveryThreshold: Math.max(0, freeDeliveryThreshold || 0),
      announcementOverride: settingsDraft.announcementOverride.trim(),
    });

    // Persist dynamic embroidery pricing rules to SQLite when authenticated
    if (adminAuthReady && adminKey) {
      setPricingSaving(true);
      try {
        const res = await updateAdminPricing(adminKey, {
          tshirt_base_price: tshirtPrice,
          hoodie_base_price: hoodiePrice,
          per_1000_stitches_rate: per1000,
          per_thread_color_fee: perColor,
          setup_customization_fee: setupFee,
          size_tier_small_max_mm: smallMax,
          size_tier_small_fee: Math.max(0, smallFee || 0),
          size_tier_medium_max_mm: mediumMax,
          size_tier_medium_fee: Math.max(0, mediumFee || 0),
          size_tier_large_fee: Math.max(0, largeFee || 0),
          delivery_fee: Math.max(0, deliveryFee || 0),
          free_delivery_threshold: Math.max(0, freeDeliveryThreshold || 0),
        });
        if (res?.rules) {
          setBackendPricingRules(res.rules);
          setPricingDraft(res.rules);
        }
        showToast('Saved dynamic embroidery pricing rules to backend database');
      } catch (err) {
        setSettingsError(
          err.message || 'Saved local storefront settings, but backend pricing update failed.',
        );
      } finally {
        setPricingSaving(false);
      }
    }
  };

  const handlePreviewOnGarment = (id) => {
    setDesignId(id);
    setAdminOpen(false);
    window.setTimeout(() => {
      const el = document.getElementById('customize');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const handleExportCatalog = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      totalActive: allDesigns.length,
      storeSettings,
      orders,
      customAdded: customDesigns,
      editedBuiltIns: designEdits,
      removedBuiltInIds: removedDesignIds,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'makeit-studio-admin-export.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported studio catalog and settings JSON');
  };

  const visibleRows = filteredDesigns.slice(0, visibleLimit);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F7F7F5] text-black flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-heading"
    >
      {/* Top Admin Bar */}
      <header className="bg-black text-white border-b border-white/15 shrink-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-16 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span id="admin-heading" className="font-display text-lg sm:text-xl font-extrabold tracking-tight whitespace-nowrap">
              MakeIt Studio Admin
            </span>
            <span className="hidden xl:inline-block text-xs text-[#B8BDC5] bg-white/10 px-2.5 py-0.5 rounded whitespace-nowrap tnum">
              {allDesigns.length} live designs
            </span>
          </div>

          {/* Primary Workspace Tabs */}
          <div
            className="inline-flex rounded bg-white/10 p-0.5 shrink-0"
            role="tablist"
            aria-label="Admin workspace sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'designs'}
              onClick={() => setActiveTab('designs')}
              className={`px-3 py-1.5 rounded-xs text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'designs' ? 'bg-white text-black' : 'text-[#D4D7D1] hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Designs</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'orders'}
              onClick={() => setActiveTab('orders')}
              className={`px-3 py-1.5 rounded-xs text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer tnum ${
                activeTab === 'orders' ? 'bg-white text-black' : 'text-[#D4D7D1] hover:text-white'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Orders ({totalOrderBadgeCount})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'settings'}
              onClick={() => setActiveTab('settings')}
              className={`px-3 py-1.5 rounded-xs text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'settings' ? 'bg-white text-black' : 'text-[#D4D7D1] hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Store & pricing</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {adminAuthReady ? (
              <button
                type="button"
                onClick={handleLockAdminApi}
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#0D7A4F] bg-[#0D7A4F]/20 text-xs font-semibold text-[#86EFAC] hover:bg-[#0D7A4F]/35 whitespace-nowrap transition-colors cursor-pointer"
                title="Click to lock backend production API session"
              >
                <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>API unlocked</span>
              </button>
            ) : (
              <span className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/20 text-xs text-[#B8BDC5] whitespace-nowrap">
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>API locked</span>
              </span>
            )}
            <button
              type="button"
              onClick={handleExportCatalog}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded border border-white/25 text-xs font-semibold text-white hover:bg-white/10 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminOpen(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-black text-xs sm:text-sm font-semibold hover:bg-[#1F4BFF] hover:text-white whitespace-nowrap transition-colors cursor-pointer"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Back to storefront</span>
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Main Workspace */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {activeTab === 'designs' ? (
            <>
              {/* Compact Metrics Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-7">
                <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
                  <p className="text-xs text-[#4B4F56]">Active in storefront</p>
                  <p className="font-display text-2xl font-extrabold text-black mt-1 tnum">
                    {allDesigns.length}
                  </p>
                </div>
                <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
                  <p className="text-xs text-[#4B4F56]">Photo-stitch PNGs</p>
                  <p className="font-display text-2xl font-extrabold text-[#1F4BFF] mt-1 tnum">
                    {photoAssetCount}
                  </p>
                </div>
                <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
                  <p className="text-xs text-[#4B4F56]">Added / edited</p>
                  <p className="font-display text-2xl font-extrabold text-[#0D7A4F] mt-1 tnum">
                    {customDesigns.length} / {editedCount}
                  </p>
                </div>
                <div className="p-4 rounded-md bg-white border border-[#D4D7D1] flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-[#4B4F56]">Removed defaults</p>
                    <p className="font-display text-2xl font-extrabold text-black mt-1 tnum">
                      {removedDesignIds.length}
                    </p>
                  </div>
                  {removedDesignIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        adminAuthReady ? restoreCatalogDesignsOnBackend(null) : restoreAllRemoved()
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-black text-xs font-semibold text-black hover:bg-black hover:text-white transition-colors cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
                {/* LEFT 5 COLS: Add OR Edit Embroidery Design Form */}
                <section
                  ref={formPanelRef}
                  aria-labelledby="add-design-heading"
                  className={`lg:col-span-5 rounded-md bg-white border p-5 sm:p-6 ${
                    editingId ? 'border-[#1F4BFF] ring-1 ring-[#1F4BFF]' : 'border-[#D4D7D1]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2
                        id="add-design-heading"
                        className="font-display text-xl font-extrabold text-black"
                      >
                        {editingId ? `Edit design (${editingId})` : 'Add embroidery design'}
                      </h2>
                      <p className="mt-1 text-xs sm:text-sm text-[#4B4F56]">
                        {editingId
                          ? 'Update the name, category, stitch count, tags, or swap the embroidery artwork.'
                          : 'Upload a transparent PNG/SVG or paste an image URL. New designs go live immediately.'}
                      </p>
                    </div>
                    {editingId && (
                      <button
                        type="button"
                        onClick={resetDesignForm}
                        className="px-2.5 py-1 rounded border border-[#D4D7D1] text-xs font-semibold text-[#4B4F56] hover:text-black hover:border-black cursor-pointer shrink-0"
                      >
                        Cancel
                      </button>
                    )}
                  </div>

                  {/* Source Switcher */}
                  <div
                    className="mt-4 grid grid-cols-2 gap-1.5 p-1 rounded bg-[#EAECE8] border border-[#D4D7D1]"
                    role="tablist"
                    aria-label="Design artwork source"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sourceMode === 'upload'}
                      onClick={() => {
                        setSourceMode('upload');
                        setFormError('');
                      }}
                      className={`py-2 px-3 rounded-xs text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        sourceMode === 'upload'
                          ? 'bg-black text-white'
                          : 'text-[#4B4F56] hover:text-black'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Upload image file</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sourceMode === 'url'}
                      onClick={() => {
                        setSourceMode('url');
                        setFormError('');
                      }}
                      className={`py-2 px-3 rounded-xs text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        sourceMode === 'url'
                          ? 'bg-black text-white'
                          : 'text-[#4B4F56] hover:text-black'
                      }`}
                    >
                      <LinkIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Paste image URL</span>
                    </button>
                  </div>

                  <form onSubmit={handleSubmitDesign} noValidate className="mt-4 space-y-4">
                    {sourceMode === 'upload' ? (
                      <div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/svg+xml,image/webp,image/jpeg"
                          onChange={(e) => handleFilePicked(e.target.files?.[0])}
                          className="sr-only"
                          id="admin-file-upload"
                        />
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                          }}
                          onDragLeave={() => setIsDragging(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setIsDragging(false);
                            handleFilePicked(e.dataTransfer.files?.[0]);
                          }}
                          onClick={() => fileInputRef.current?.click()}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              fileInputRef.current?.click();
                            }
                          }}
                          className={`p-5 rounded-md border-2 border-dashed text-center transition-colors cursor-pointer ${
                            isDragging
                              ? 'border-[#1F4BFF] bg-[#1F4BFF]/5'
                              : 'border-[#C7CBC3] bg-[#F7F7F5] hover:border-black'
                          }`}
                        >
                          <Upload className="w-5 h-5 mx-auto text-[#1F4BFF]" aria-hidden="true" />
                          <p className="mt-2 text-sm font-semibold text-black">
                            {uploadFilename
                              ? uploadFilename
                              : editingId
                              ? 'Click or drop PNG / SVG to replace artwork'
                              : 'Click or drop transparent PNG / SVG'}
                          </p>
                          <p className="mt-0.5 text-xs text-[#4B4F56]">
                            Automatically optimized for crisp garment overlay
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label
                          htmlFor="admin-asset-url"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Image URL or public path
                        </label>
                        <input
                          id="admin-asset-url"
                          type="url"
                          value={assetUrl}
                          onChange={(e) => setAssetUrl(e.target.value)}
                          placeholder="/embroidery/mi-007-oni.png or https://..."
                          className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                        />
                      </div>
                    )}

                    {/* Dual-Fabric Live Contrast Preview */}
                    {assetUrl && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="p-3 rounded bg-[#141517] flex flex-col items-center">
                            <img
                              src={assetUrl}
                              alt="Preview on Pitch Black"
                              className="w-20 h-20 object-contain embroidery-relief"
                            />
                            <span className="mt-1.5 text-[11px] text-[#B8BDC5]">On Pitch Black</span>
                          </div>
                          <div className="p-3 rounded bg-[#ECEAE2] border border-[#D4D7D1] flex flex-col items-center">
                            <img
                              src={assetUrl}
                              alt="Preview on Off-White"
                              className="w-20 h-20 object-contain embroidery-relief"
                            />
                            <span className="mt-1.5 text-[11px] text-[#4B4F56]">On Off-White</span>
                          </div>
                        </div>
                        {editingId && (
                          <button
                            type="button"
                            onClick={() => {
                              setAssetUrl('');
                              setUploadFilename('');
                            }}
                            className="text-xs font-medium text-[#4B4F56] hover:text-black underline cursor-pointer"
                          >
                            Clear image artwork
                          </button>
                        )}
                      </div>
                    )}

                    {/* Name */}
                    <div>
                      <label htmlFor="admin-name" className="block text-xs font-semibold text-black mb-1.5">
                        Design name
                      </label>
                      <input
                        id="admin-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Bhaktapur Tiger Crest"
                        className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                      />
                    </div>

                    {/* Category + Stitch Count */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="admin-category"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Category
                        </label>
                        <select
                          id="admin-category"
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                        >
                          {BASE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="admin-stitches"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Stitch count
                        </label>
                        <input
                          id="admin-stitches"
                          type="number"
                          min={500}
                          max={60000}
                          step={1}
                          value={stitchCount}
                          onChange={(e) => setStitchCount(e.target.value)}
                          className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Tags */}
                    <div>
                      <label htmlFor="admin-tags" className="block text-xs font-semibold text-black mb-1.5">
                        Search tags (comma-separated)
                      </label>
                      <input
                        id="admin-tags"
                        type="text"
                        value={tagsText}
                        onChange={(e) => setTagsText(e.target.value)}
                        placeholder="nepal, tiger, gold, streetwear"
                        className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                      />
                    </div>

                    {formError && (
                      <p role="alert" className="text-xs font-medium text-[#DC2626]">
                        {formError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submittingDesign}
                      className={`w-full py-3 px-5 rounded-full text-white text-sm font-semibold disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer ${
                        editingId
                          ? 'bg-[#1F4BFF] hover:bg-[#1438CC]'
                          : 'bg-black hover:bg-[#1F4BFF]'
                      }`}
                    >
                      {submittingDesign ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Saving...</span>
                        </>
                      ) : editingId ? (
                        <>
                          <Save className="w-4 h-4" aria-hidden="true" />
                          <span>Save design changes</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>Add design to vault</span>
                        </>
                      )}
                    </button>
                  </form>
                </section>

                {/* RIGHT 7 COLS: Search, Edit & Remove Existing Designs */}
                <section
                  aria-labelledby="manage-designs-heading"
                  className="lg:col-span-7 rounded-md bg-white border border-[#D4D7D1] overflow-hidden"
                >
                  <div className="p-5 border-b border-[#D4D7D1] space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2
                          id="manage-designs-heading"
                          className="font-display text-xl font-extrabold text-black"
                        >
                          Manage catalog
                        </h2>
                        <p className="text-xs text-[#4B4F56] tnum">
                          Showing {visibleRows.length} of {filteredDesigns.length} designs
                        </p>
                      </div>

                      <div className="relative w-full sm:w-64">
                        <Search
                          className="w-4 h-4 text-[#4B4F56] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value);
                            setVisibleLimit(PAGE_LIMIT);
                          }}
                          placeholder="Search name, ID, or tag"
                          aria-label="Search catalog designs in admin"
                          className="w-full pl-9 pr-3 py-2 rounded border border-[#D4D7D1] bg-[#F7F7F5] text-sm text-black focus:bg-white focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'all', label: `All (${allDesigns.length})` },
                        { id: 'custom', label: `Added (${customDesigns.length})` },
                        { id: 'photo', label: `Photo PNG (${photoAssetCount})` },
                        { id: 'edited', label: `Modified (${customDesigns.length + editedCount})` },
                        ...BASE_CATEGORIES.map((c) => ({ id: c, label: c })),
                      ].map((tab) => {
                        const active = filterScope === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setFilterScope(tab.id);
                              setVisibleLimit(PAGE_LIMIT);
                            }}
                            className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer tnum ${
                              active
                                ? 'bg-black text-white'
                                : 'bg-[#EAECE8] text-[#4B4F56] hover:text-black'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {visibleRows.length > 0 ? (
                    <>
                      <ul className="divide-y divide-[#EAECE8] max-h-[580px] overflow-y-auto vault-scroll">
                        {visibleRows.map((d) => {
                          const isBeingEdited = editingId === d.id;
                          return (
                            <li
                              key={d.id}
                              className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-3 transition-colors ${
                                isBeingEdited ? 'bg-[#1F4BFF]/8' : 'hover:bg-[#F7F7F5]'
                              }`}
                            >
                              <div className="flex items-center gap-3.5 min-w-0">
                                <div className="w-12 h-12 rounded bg-[#141517] p-1.5 flex items-center justify-center shrink-0">
                                  <EmbroideryArtwork design={d} withRelief={false} />
                                </div>

                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="text-sm font-bold text-black truncate">
                                      {d.name}
                                    </p>
                                    {d.isCustomUpload ? (
                                      <span className="px-2 py-0.5 rounded-full bg-[#0D7A4F]/15 text-[#0D7A4F] text-[10px] font-semibold">
                                        Custom
                                      </span>
                                    ) : d.isEdited ? (
                                      <span className="px-2 py-0.5 rounded-full bg-black text-white text-[10px] font-semibold">
                                        Edited
                                      </span>
                                    ) : d.assetUrl ? (
                                      <span className="px-2 py-0.5 rounded-full bg-[#1F4BFF]/12 text-[#1F4BFF] text-[10px] font-semibold">
                                        Photo PNG
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="text-xs text-[#4B4F56] tnum">
                                    {d.id}, {d.category}, {d.stitchCount.toLocaleString()} stitches
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(d)}
                                  aria-label={`Edit ${d.name}`}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-semibold transition-colors cursor-pointer ${
                                    isBeingEdited
                                      ? 'border-[#1F4BFF] bg-[#1F4BFF] text-white'
                                      : 'border-[#D4D7D1] bg-white text-black hover:border-black'
                                  }`}
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span className="hidden sm:inline">Edit</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handlePreviewOnGarment(d.id)}
                                  aria-label={`Preview ${d.name}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-black hover:border-black transition-colors cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span className="hidden md:inline">Preview</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingId === d.id) resetDesignForm();
                                    if (adminAuthReady) {
                                      deleteCatalogDesignOnBackend(d.id, d.name).catch((err) =>
                                        showToast(err.message || 'Could not delete design.'),
                                      );
                                    } else {
                                      removeDesign(d.id);
                                    }
                                  }}
                                  aria-label={`Remove ${d.name}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626] hover:text-white hover:border-[#DC2626] transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span className="hidden sm:inline">Delete</span>
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>

                      {visibleLimit < filteredDesigns.length && (
                        <div className="p-4 border-t border-[#EAECE8] text-center bg-[#F7F7F5]">
                          <button
                            type="button"
                            onClick={() => setVisibleLimit((prev) => prev + PAGE_LIMIT)}
                            className="px-5 py-2 rounded-full bg-black text-white text-xs font-semibold hover:bg-[#1F4BFF] transition-colors cursor-pointer"
                          >
                            Load 30 more ({filteredDesigns.length - visibleLimit} remaining)
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-10 text-center">
                      <p className="text-sm font-semibold text-black">No designs match this filter</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setFilterScope('all');
                        }}
                        className="mt-2 text-xs font-semibold text-[#1F4BFF] hover:underline cursor-pointer"
                      >
                        Show all active designs
                      </button>
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : activeTab === 'orders' ? (
            /* TAB 2: PRODUCTION ORDERS, EMBROIDERY DOWNLOADS & EMAIL CONFIRMATION QUEUE */
            <div className="max-w-5xl mx-auto space-y-6">
              {/* Studio Backend Production API Auth Card */}
              <div className="rounded-md bg-white border border-[#D4D7D1] p-5">
                {!adminAuthReady ? (
                  <form
                    onSubmit={handleUnlockAdminApi}
                    noValidate
                    className="flex flex-col md:flex-row md:items-end justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-sm font-bold text-black">
                        <Lock className="w-4 h-4 text-[#1F4BFF]" aria-hidden="true" />
                        <span>Unlock studio production API</span>
                      </div>
                      <p className="text-xs text-[#4B4F56] max-w-[62ch]">
                        Enter the Admin API key from backend/.env to load customer AI embroidery
                        orders, inspect pyembroidery validation reports, update order statuses, and
                        download PES, DST, JEF, and EXP machine files.
                      </p>
                      {authError && (
                        <p role="alert" className="text-xs font-medium text-[#DC2626] pt-1">
                          {authError}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="password"
                        value={adminKeyInput}
                        onChange={(e) => setAdminKeyInput(e.target.value)}
                        placeholder="Enter Admin API key"
                        aria-label="Admin API key"
                        className="w-56 px-3 py-2 rounded border border-[#D4D7D1] bg-[#F7F7F5] text-sm text-black focus:bg-white focus:border-black focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authChecking}
                        className="px-4 py-2 rounded-full bg-black text-white text-xs font-semibold hover:bg-[#1F4BFF] disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {authChecking ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{authChecking ? 'Verifying...' : 'Unlock API'}</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-black">
                      <ShieldCheck className="w-4 h-4 text-[#0D7A4F]" aria-hidden="true" />
                      <span className="font-semibold">
                        Connected to studio backend database ({backendOrders.length} synced orders)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={ordersLoading}
                        onClick={() => loadBackendOrders(adminKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] text-xs font-semibold text-black hover:border-black disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${ordersLoading ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Refresh orders</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleLockAdminApi}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] text-xs font-semibold text-[#4B4F56] hover:text-black hover:border-black cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Lock</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {ordersError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{ordersError}</span>
                </div>
              )}

              {/* Workshop Test-Stitch Notice */}
              <div className="p-3.5 rounded-md bg-[#EAECE8] border border-[#D4D7D1] text-xs text-[#4B4F56]">
                <span className="font-semibold text-black">Production notice:</span> Always
                test-stitch downloaded PES, DST, JEF, or EXP machine files on sample jersey or
                fleece fabric with stabilizer before running full customer batch production.
              </div>

              {/* Backend Production Orders */}
              {adminAuthReady && (
                <section
                  aria-labelledby="backend-orders-heading"
                  className="rounded-md bg-white border border-[#D4D7D1] overflow-hidden"
                >
                  <div className="p-5 sm:p-6 border-b border-[#D4D7D1]">
                    <h2
                      id="backend-orders-heading"
                      className="font-display text-2xl font-extrabold text-black tnum"
                    >
                      Production embroidery orders ({backendOrders.length})
                    </h2>
                    <p className="mt-1 text-sm text-[#4B4F56]">
                      Inspect original uploads, transparent rembg cutouts, approved stitch
                      simulations, and pyembroidery validation reports, then download machine-ready
                      files or update fulfillment status.
                    </p>
                  </div>

                  {ordersLoading && backendOrders.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#4B4F56] inline-flex items-center justify-center gap-2 w-full">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Loading production orders...</span>
                    </div>
                  ) : backendOrders.length === 0 ? (
                    <div className="p-10 text-center">
                      <p className="text-base font-semibold text-black">
                        No backend production orders yet
                      </p>
                      <p className="mt-1 text-sm text-[#4B4F56]">
                        Orders placed through checkout with AI-digitized artwork or preset stitches
                        will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#EAECE8]">
                      {backendOrders.map((ord) => {
                        const statusMeta =
                          ORDER_STATUS_OPTIONS.find((s) => s.id === ord.status) ||
                          ORDER_STATUS_OPTIONS[0];
                        const aiDesignsMap = ord.ai_designs || {};
                        const aiDesignIds = Object.keys(aiDesignsMap);

                        const itemsSummary = (ord.items || [])
                          .map((it) => {
                            const slotStr = (it.embroiderySlots || [])
                              .map((s) => `${s.placementName}: ${s.designName} (${s.designId})`)
                              .join(', ');
                            return `- ${it.quantity}x ${it.garmentName} (${it.colorName}, Size ${it.size}) | ${
                              slotStr || 'Plain blank'
                            }`;
                          })
                          .join('\n');

                        const subject = encodeURIComponent(
                          `Confirm your MakeIt order ${ord.order_number} before Friday stitching`,
                        );
                        const body = encodeURIComponent(
                          `Hi ${ord.customer_name},\n\nThanks for ordering with MakeIt! Before we stitch your piece in this Friday's batch, please reply to confirm you are sure about these exact details:\n\n${itemsSummary}\n\nTotal: ${formatNPR(
                            ord.total_npr,
                          )} (${ord.payment_method})\nDelivery window: ${ord.delivery_window}\nAddress: ${
                            ord.address
                          }\n\nReply "Confirmed" to lock in your stitch!\nMakeIt Studio Kathmandu`,
                        );
                        const mailtoHref = `mailto:${ord.customer_email}?subject=${subject}&body=${body}`;

                        return (
                          <li key={ord.id} className="p-5 sm:p-6 space-y-4">
                            {/* Order Header + Status Controls */}
                            <div className="flex flex-wrap items-start justify-between gap-4">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-display text-lg font-extrabold text-black tnum">
                                    {ord.order_number}
                                  </span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusMeta.badge}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                  {aiDesignIds.length > 0 && (
                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#1F4BFF]/12 text-[#1F4BFF]">
                                      {aiDesignIds.length} custom AI{' '}
                                      {aiDesignIds.length === 1 ? 'file' : 'files'}
                                    </span>
                                  )}
                                </div>
                                <p className="text-sm font-semibold text-black mt-1">
                                  {ord.customer_name} ({ord.customer_email})
                                </p>
                                <p className="text-xs text-[#4B4F56] tnum">
                                  {ord.phone}, {ord.address} | {ord.payment_method} |{' '}
                                  {ord.delivery_window}
                                </p>
                              </div>

                              <div className="flex flex-col items-end gap-2">
                                <p className="font-display text-xl font-extrabold text-black tnum">
                                  {formatNPR(ord.total_npr)}
                                </p>
                                <div className="flex items-center gap-2">
                                  <label
                                    htmlFor={`status-${ord.id}`}
                                    className="text-xs font-semibold text-[#4B4F56]"
                                  >
                                    Status
                                  </label>
                                  <select
                                    id={`status-${ord.id}`}
                                    value={ord.status}
                                    disabled={updatingOrderId === ord.id}
                                    onChange={(e) =>
                                      handleBackendStatusChange(ord.id, e.target.value)
                                    }
                                    className="px-2.5 py-1.5 rounded border border-[#D4D7D1] bg-[#F7F7F5] text-xs font-semibold text-black focus:border-black focus:outline-none cursor-pointer"
                                  >
                                    {ORDER_STATUS_OPTIONS.map((opt) => (
                                      <option key={opt.id} value={opt.id}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>

                            {/* Line Items Summary */}
                            <div className="rounded bg-[#F7F7F5] border border-[#EAECE8] p-3 space-y-1.5 text-xs">
                              {(ord.items || []).map((it, idx) => (
                                <div
                                  key={it.cartKey || idx}
                                  className="flex justify-between gap-2"
                                >
                                  <div>
                                    <span className="font-semibold text-black">
                                      {it.quantity}x {it.garmentName} ({it.colorName}, Size{' '}
                                      {it.size})
                                    </span>
                                    <span className="text-[#4B4F56] block">
                                      {(it.embroiderySlots || []).length > 0
                                        ? it.embroiderySlots
                                            .map(
                                              (s) =>
                                                `${s.placementName}: ${s.designName} (${s.designId})`,
                                            )
                                            .join(' / ')
                                        : 'Plain blank (no embroidery)'}
                                    </span>
                                  </div>
                                  <span className="font-semibold text-black tnum shrink-0">
                                    {formatNPR(it.unitPrice * it.quantity)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            {/* Linked AI Custom Embroidery Production Assets & Machine Downloads */}
                            {aiDesignIds.map((did) => {
                              const d = aiDesignsMap[did];
                              if (!d) return null;
                              const meta = d.stitch_metadata || {};
                              const val = d.validation_report || {};
                              const isValid = Boolean(val.valid);
                              const previews = d.previews || {};

                              return (
                                <div
                                  key={did}
                                  className="rounded-md border border-[#D4D7D1] bg-[#F7F7F5] p-4 space-y-4"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <p className="text-sm font-bold text-black">
                                        Custom embroidery file: {d.original_filename}{' '}
                                        <span className="text-xs font-normal text-[#4B4F56] tnum">
                                          ({d.id})
                                        </span>
                                      </p>
                                      <p className="text-xs text-[#4B4F56] tnum">
                                        Placement: {d.placement}, Engine:{' '}
                                        {meta.engine === 'inkstitch' ? 'Ink/Stitch' : 'Lilo'},
                                        Customer approved: {d.approved ? 'Yes' : 'No'}
                                      </p>
                                    </div>

                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                                        isValid
                                          ? 'bg-[#0D7A4F]/15 text-[#0D7A4F]'
                                          : 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
                                      }`}
                                    >
                                      {isValid ? (
                                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                      ) : (
                                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                                      )}
                                      <span>
                                        {isValid
                                          ? 'pyembroidery validated'
                                          : 'Validation failed (download blocked)'}
                                      </span>
                                    </span>
                                  </div>

                                  {/* 3 Side-by-Side Stage Previews: Original, Transparent PNG, Stitch Simulation */}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    {[
                                      {
                                        label: 'Original upload',
                                        src: previews.original,
                                        bg: 'bg-white',
                                      },
                                      {
                                        label: 'Transparent PNG (rembg)',
                                        src: previews.edited || previews.transparent,
                                        bg: 'bg-[#1D1F24]',
                                      },
                                      {
                                        label: 'Approved stitch simulation',
                                        src: previews.stitch_preview,
                                        bg: 'bg-[#141517]',
                                      },
                                    ].map((box) => (
                                      <div
                                        key={box.label}
                                        className="rounded border border-[#D4D7D1] bg-white overflow-hidden"
                                      >
                                        <div
                                          className={`h-28 p-2 flex items-center justify-center ${box.bg}`}
                                        >
                                          {box.src ? (
                                            <img
                                              src={box.src}
                                              alt={`${d.original_filename} ${box.label}`}
                                              className="max-h-full max-w-full object-contain"
                                            />
                                          ) : (
                                            <span className="text-[11px] text-[#94A3B8]">
                                              Not available
                                            </span>
                                          )}
                                        </div>
                                        <p className="px-2.5 py-1.5 text-[11px] font-semibold text-[#4B4F56] border-t border-[#EAECE8]">
                                          {box.label}
                                        </p>
                                      </div>
                                    ))}
                                  </div>

                                  {/* Verified Stitch Metrics + Thread Spools */}
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tnum">
                                    <div className="p-2.5 rounded bg-white border border-[#EAECE8]">
                                      <span className="text-[11px] text-[#4B4F56] block">
                                        Verified stitches
                                      </span>
                                      <span className="font-bold text-black">
                                        {(meta.stitch_count || 0).toLocaleString()}
                                      </span>
                                    </div>
                                    <div className="p-2.5 rounded bg-white border border-[#EAECE8]">
                                      <span className="text-[11px] text-[#4B4F56] block">
                                        Dimensions
                                      </span>
                                      <span className="font-bold text-black">
                                        {meta.width_mm || d.target_width_mm} x{' '}
                                        {meta.height_mm || d.target_height_mm || d.target_width_mm}{' '}
                                        mm
                                      </span>
                                    </div>
                                    <div className="p-2.5 rounded bg-white border border-[#EAECE8]">
                                      <span className="text-[11px] text-[#4B4F56] block">
                                        Threads / stops
                                      </span>
                                      <span className="font-bold text-black">
                                        {meta.thread_count || 0} colors ({meta.color_changes || 0}{' '}
                                        changes)
                                      </span>
                                    </div>
                                    <div className="p-2.5 rounded bg-white border border-[#EAECE8]">
                                      <span className="text-[11px] text-[#4B4F56] block">
                                        Jumps / trims
                                      </span>
                                      <span className="font-bold text-black">
                                        {meta.jump_count || 0} jumps, {meta.trim_count || 0} trims
                                      </span>
                                    </div>
                                  </div>

                                  {/* Thread Spool Chips */}
                                  {Array.isArray(meta.threads) && meta.threads.length > 0 && (
                                    <div className="space-y-1.5">
                                      <p className="text-xs font-semibold text-black">
                                        Thread palette ({meta.threads.length} spools)
                                      </p>
                                      <div className="flex flex-wrap gap-1.5">
                                        {meta.threads.map((th, idx) => (
                                          <span
                                            key={`${th.code}-${idx}`}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-[#D4D7D1] text-[11px] text-black"
                                          >
                                            <span
                                              className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                                              style={{ backgroundColor: th.hex }}
                                              aria-hidden="true"
                                            />
                                            <span className="font-semibold">{th.name}</span>
                                            <span className="text-[#4B4F56] tnum">{th.code}</span>
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {/* Validation Warnings / Errors */}
                                  {(val.errors?.length > 0 || val.warnings?.length > 0) && (
                                    <div className="space-y-1.5 text-xs">
                                      {(val.errors || []).map((err, i) => (
                                        <p
                                          key={`err-${i}`}
                                          className="p-2 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]"
                                        >
                                          Error: {err}
                                        </p>
                                      ))}
                                      {(val.warnings || []).map((warn, i) => (
                                        <p
                                          key={`warn-${i}`}
                                          className="p-2 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]"
                                        >
                                          Note: {warn}
                                        </p>
                                      ))}
                                    </div>
                                  )}

                                  {/* Authenticated Asset & Machine File Downloads */}
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <button
                                      type="button"
                                      disabled={downloadingKey === `${did}:original`}
                                      onClick={() =>
                                        handleDownloadProductionAsset(
                                          did,
                                          'original',
                                          `${did}_original_${d.original_filename}`,
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-black hover:border-black disabled:opacity-50 cursor-pointer"
                                    >
                                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Original</span>
                                    </button>

                                    {!d.is_svg && (previews.edited || previews.transparent) && (
                                      <button
                                        type="button"
                                        disabled={downloadingKey === `${did}:transparent`}
                                        onClick={() =>
                                          handleDownloadProductionAsset(
                                            did,
                                            previews.edited ? 'edited' : 'transparent',
                                            `${did}_transparent.png`,
                                          )
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-black hover:border-black disabled:opacity-50 cursor-pointer"
                                      >
                                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Transparent PNG</span>
                                      </button>
                                    )}

                                    {EXPORT_FORMATS.map((fmt) => {
                                      const fmtValid = Boolean(
                                        isValid && val.formats?.[fmt]?.valid,
                                      );
                                      const isAvailable = (d.available_formats || []).includes(fmt);
                                      const disabled =
                                        !fmtValid ||
                                        !isAvailable ||
                                        downloadingKey === `${did}:${fmt}`;
                                      return (
                                        <button
                                          key={fmt}
                                          type="button"
                                          disabled={disabled}
                                          onClick={() =>
                                            handleDownloadProductionAsset(
                                              did,
                                              fmt,
                                              `${did}.${fmt}`,
                                            )
                                          }
                                          title={
                                            fmtValid
                                              ? `Download validated .${fmt.toUpperCase()} machine file`
                                              : `Blocked: .${fmt.toUpperCase()} failed pyembroidery validation`
                                          }
                                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                                            fmtValid && isAvailable
                                              ? 'bg-black text-white hover:bg-[#1F4BFF] cursor-pointer'
                                              : 'bg-[#EAECE8] text-[#9CA3AF] cursor-not-allowed'
                                          }`}
                                        >
                                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>.{fmt.toUpperCase()}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}

                            {/* Quick Customer Email Confirmation Button */}
                            <div className="flex flex-wrap items-center gap-2.5 pt-1">
                              <a
                                href={mailtoHref}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1F4BFF] text-white text-xs font-semibold hover:bg-[#1438CC] transition-colors"
                              >
                                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Email {ord.customer_email} to confirm</span>
                              </a>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}

              {/* Local Browser-Only Orders Fallback (if any placed while backend was offline) */}
              {(localOnlyOrders.length > 0 || !adminAuthReady) && (
                <section
                  aria-labelledby="orders-heading"
                  className="rounded-md bg-white border border-[#D4D7D1] overflow-hidden"
                >
                  <div className="p-5 sm:p-6 border-b border-[#D4D7D1]">
                    <h2
                      id="orders-heading"
                      className="font-display text-xl font-extrabold text-black tnum"
                    >
                      Local browser orders ({localOnlyOrders.length})
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-[#4B4F56]">
                      Email shoppers directly from here to confirm preset stitch orders saved in
                      this browser session.
                    </p>
                  </div>

                  {localOnlyOrders.length === 0 ? (
                    <div className="p-8 text-center">
                      <p className="text-sm font-semibold text-black">
                        No unsynced browser orders
                      </p>
                      <p className="mt-1 text-xs text-[#4B4F56]">
                        {adminAuthReady
                          ? 'All recent orders are synced in the production database above.'
                          : 'Unlock the Studio Production API above to view all database orders and download validated PES/DST/JEF/EXP files.'}
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#EAECE8]">
                      {localOnlyOrders.map((ord) => {
                        const itemsSummary = (ord.items || [])
                          .map((it) => {
                            const slotStr = (it.embroiderySlots || [])
                              .map((s) => `${s.placementName}: ${s.designName} (${s.designId})`)
                              .join(', ');
                            return `- ${it.quantity}x ${it.garmentName} (${it.colorName}, Size ${it.size}) | ${
                              slotStr || 'Plain blank'
                            }`;
                          })
                          .join('\n');

                        const subject = encodeURIComponent(
                          `Confirm your MakeIt order ${ord.orderNumber} before Friday stitching`,
                        );
                        const body = encodeURIComponent(
                          `Hi ${ord.customerName},\n\nThanks for ordering with MakeIt! Before we stitch your piece in this Friday's batch, please reply to confirm you are sure about these exact details:\n\n${itemsSummary}\n\nTotal: ${formatNPR(
                            ord.total,
                          )} (${ord.paymentName})\nDelivery window: ${ord.deliveryWindow}\nAddress: ${
                            ord.address
                          }\n\nReply "Confirmed" to lock in your stitch!\nMakeIt Studio Kathmandu`,
                        );
                        const mailtoHref = `mailto:${ord.email}?subject=${subject}&body=${body}`;

                        return (
                          <li key={ord.orderNumber} className="p-5 sm:p-6 space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-display text-base font-extrabold text-black tnum">
                                    {ord.orderNumber}
                                  </span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                      ord.emailConfirmed
                                        ? 'bg-[#0D7A4F]/15 text-[#0D7A4F]'
                                        : 'bg-[#F59E0B]/15 text-[#B45309]'
                                    }`}
                                  >
                                    {ord.emailConfirmed
                                      ? 'Confirmed by customer'
                                      : 'Needs email confirmation'}
                                  </span>
                                </div>
                                <p className="text-sm font-semibold text-black mt-1">
                                  {ord.customerName} ({ord.email})
                                </p>
                                <p className="text-xs text-[#4B4F56] tnum">
                                  {ord.phone}, {ord.address} | {ord.paymentName} |{' '}
                                  {ord.deliveryWindow}
                                </p>
                              </div>

                              <div className="text-right">
                                <p className="font-display text-lg font-extrabold text-black tnum">
                                  {formatNPR(ord.total)}
                                </p>
                              </div>
                            </div>

                            <div className="rounded bg-[#F7F7F5] border border-[#EAECE8] p-3 space-y-1.5 text-xs">
                              {(ord.items || []).map((it) => (
                                <div key={it.cartKey} className="flex justify-between gap-2">
                                  <div>
                                    <span className="font-semibold text-black">
                                      {it.quantity}x {it.garmentName} ({it.colorName}, Size{' '}
                                      {it.size})
                                    </span>
                                    <span className="text-[#4B4F56] block">
                                      {(it.embroiderySlots || []).length > 0
                                        ? it.embroiderySlots
                                            .map(
                                              (s) =>
                                                `${s.placementName}: ${s.designName} (${s.designId})`,
                                            )
                                            .join(' / ')
                                        : 'Plain blank (no embroidery)'}
                                    </span>
                                  </div>
                                  <span className="font-semibold text-black tnum shrink-0">
                                    {formatNPR(it.unitPrice * it.quantity)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 pt-1">
                              <a
                                href={mailtoHref}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1F4BFF] text-white text-xs font-semibold hover:bg-[#1438CC] transition-colors"
                              >
                                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Email {ord.email} to confirm</span>
                              </a>

                              <button
                                type="button"
                                onClick={() => toggleOrderConfirmed(ord.orderNumber)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#D4D7D1] bg-white text-xs font-semibold text-black hover:border-black transition-colors cursor-pointer"
                              >
                                <CheckCircle2
                                  className="w-3.5 h-3.5 text-[#0D7A4F]"
                                  aria-hidden="true"
                                />
                                <span>
                                  {ord.emailConfirmed ? 'Mark pending' : 'Mark confirmed'}
                                </span>
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}
            </div>
          ) : (
            /* TAB 3: DYNAMIC BACKEND EMBROIDERY PRICING & STOREFRONT SETTINGS */
            <div className="max-w-4xl mx-auto space-y-6">
              {!adminAuthReady && (
                <div className="rounded-md bg-white border border-[#D4D7D1] p-5">
                  <form
                    onSubmit={handleUnlockAdminApi}
                    noValidate
                    className="flex flex-col md:flex-row md:items-end justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-sm font-bold text-black">
                        <Lock className="w-4 h-4 text-[#1F4BFF]" aria-hidden="true" />
                        <span>Unlock backend pricing updates</span>
                      </div>
                      <p className="text-xs text-[#4B4F56]">
                        Enter your Admin API key so changes to base blank prices, stitch rates,
                        color fees, and size tiers persist to the SQLite pricing engine.
                      </p>
                      {authError && (
                        <p role="alert" className="text-xs font-medium text-[#DC2626] pt-1">
                          {authError}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="password"
                        value={adminKeyInput}
                        onChange={(e) => setAdminKeyInput(e.target.value)}
                        placeholder="Enter Admin API key"
                        aria-label="Admin API key for pricing"
                        className="w-56 px-3 py-2 rounded border border-[#D4D7D1] bg-[#F7F7F5] text-sm text-black focus:bg-white focus:border-black focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authChecking}
                        className="px-4 py-2 rounded-full bg-black text-white text-xs font-semibold hover:bg-[#1F4BFF] disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {authChecking ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{authChecking ? 'Verifying...' : 'Unlock API'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              <section
                aria-labelledby="settings-heading"
                className="rounded-md bg-white border border-[#D4D7D1] p-6 sm:p-8"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#EAECE8]">
                  <div>
                    <h2
                      id="settings-heading"
                      className="font-display text-2xl font-extrabold text-black"
                    >
                      Dynamic embroidery pricing and drop settings
                    </h2>
                    <p className="mt-1 text-sm text-[#4B4F56]">
                      Configure blank prices, stitch-count rates, thread color charges, size tiers,
                      and setup fees dynamically in NPR with zero hardcoded pricing.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      resetStoreSettings();
                      setPricingDraft({ ...DEFAULT_DYNAMIC_PRICING });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#D4D7D1] text-xs font-semibold text-black hover:border-black transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset defaults</span>
                  </button>
                </div>

                <form onSubmit={handleSaveSettings} noValidate className="mt-6 space-y-6">
                  {/* Blanks & Base Pricing */}
                  <div>
                    <h3 className="font-display text-base font-bold text-black mb-3">
                      Garment blanks
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-4 rounded bg-[#F7F7F5] border border-[#D4D7D1] space-y-3">
                        <p className="text-sm font-bold text-black">Oversized T-shirt</p>
                        <div>
                          <label
                            htmlFor="set-tee-price"
                            className="block text-xs font-semibold text-[#4B4F56] mb-1"
                          >
                            Base price (NPR)
                          </label>
                          <input
                            id="set-tee-price"
                            type="number"
                            min={100}
                            step={1}
                            value={pricingDraft.tshirt_base_price}
                            onChange={(e) => {
                              setPricingDraft((p) => ({ ...p, tshirt_base_price: e.target.value }));
                              setSettingsDraft((s) => ({ ...s, tshirtPrice: e.target.value }));
                            }}
                            className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="set-tee-fabric"
                            className="block text-xs font-semibold text-[#4B4F56] mb-1"
                          >
                            Fabric specification
                          </label>
                          <input
                            id="set-tee-fabric"
                            type="text"
                            value={settingsDraft.tshirtFabric}
                            onChange={(e) =>
                              setSettingsDraft((s) => ({ ...s, tshirtFabric: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="p-4 rounded bg-[#F7F7F5] border border-[#D4D7D1] space-y-3">
                        <p className="text-sm font-bold text-black">Heavyweight Hoodie</p>
                        <div>
                          <label
                            htmlFor="set-hoodie-price"
                            className="block text-xs font-semibold text-[#4B4F56] mb-1"
                          >
                            Base price (NPR)
                          </label>
                          <input
                            id="set-hoodie-price"
                            type="number"
                            min={100}
                            step={1}
                            value={pricingDraft.hoodie_base_price}
                            onChange={(e) => {
                              setPricingDraft((p) => ({ ...p, hoodie_base_price: e.target.value }));
                              setSettingsDraft((s) => ({ ...s, hoodiePrice: e.target.value }));
                            }}
                            className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="set-hoodie-fabric"
                            className="block text-xs font-semibold text-[#4B4F56] mb-1"
                          >
                            Fabric specification
                          </label>
                          <input
                            id="set-hoodie-fabric"
                            type="text"
                            value={settingsDraft.hoodieFabric}
                            onChange={(e) =>
                              setSettingsDraft((s) => ({ ...s, hoodieFabric: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* AI Stitch-Based Dynamic Pricing Engine (SQLite) */}
                  <div className="p-4 rounded-md bg-[#F7F7F5] border border-[#D4D7D1] space-y-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-black">
                        AI custom embroidery pricing rules (NPR)
                      </h3>
                      <p className="text-xs text-[#4B4F56] mt-0.5">
                        Applied live to every customer stitch simulation estimate and order total.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label
                          htmlFor="set-per-1000-stitches"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Per 1,000 stitches rate
                        </label>
                        <input
                          id="set-per-1000-stitches"
                          type="number"
                          min={0}
                          step={1}
                          value={pricingDraft.per_1000_stitches_rate}
                          onChange={(e) =>
                            setPricingDraft((p) => ({
                              ...p,
                              per_1000_stitches_rate: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="set-per-color-fee"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Per thread color fee
                        </label>
                        <input
                          id="set-per-color-fee"
                          type="number"
                          min={0}
                          step={1}
                          value={pricingDraft.per_thread_color_fee}
                          onChange={(e) =>
                            setPricingDraft((p) => ({
                              ...p,
                              per_thread_color_fee: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="set-setup-fee"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Setup & digitization charge
                        </label>
                        <input
                          id="set-setup-fee"
                          type="number"
                          min={0}
                          step={1}
                          value={pricingDraft.setup_customization_fee}
                          onChange={(e) =>
                            setPricingDraft((p) => ({
                              ...p,
                              setup_customization_fee: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Size Tier Thresholds & Fees */}
                    <div className="pt-2 border-t border-[#D4D7D1]">
                      <p className="text-xs font-bold text-black mb-2.5">
                        Physical embroidery size tiers (max dimension in mm)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="p-3 rounded bg-white border border-[#D4D7D1] space-y-2">
                          <p className="text-xs font-bold text-black">Small tier (chest logo)</p>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block text-[11px] text-[#4B4F56]">
                              Max mm
                              <input
                                type="number"
                                min={40}
                                max={160}
                                step={1}
                                value={pricingDraft.size_tier_small_max_mm}
                                onChange={(e) =>
                                  setPricingDraft((p) => ({
                                    ...p,
                                    size_tier_small_max_mm: e.target.value,
                                  }))
                                }
                                className="mt-1 w-full px-2 py-1.5 rounded border border-[#D4D7D1] text-xs text-black tnum"
                              />
                            </label>
                            <label className="block text-[11px] text-[#4B4F56]">
                              Fee (NPR)
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={pricingDraft.size_tier_small_fee}
                                onChange={(e) =>
                                  setPricingDraft((p) => ({
                                    ...p,
                                    size_tier_small_fee: e.target.value,
                                  }))
                                }
                                className="mt-1 w-full px-2 py-1.5 rounded border border-[#D4D7D1] text-xs text-black tnum"
                              />
                            </label>
                          </div>
                        </div>

                        <div className="p-3 rounded bg-white border border-[#D4D7D1] space-y-2">
                          <p className="text-xs font-bold text-black">Medium tier (front)</p>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block text-[11px] text-[#4B4F56]">
                              Max mm
                              <input
                                type="number"
                                min={80}
                                max={240}
                                step={1}
                                value={pricingDraft.size_tier_medium_max_mm}
                                onChange={(e) =>
                                  setPricingDraft((p) => ({
                                    ...p,
                                    size_tier_medium_max_mm: e.target.value,
                                  }))
                                }
                                className="mt-1 w-full px-2 py-1.5 rounded border border-[#D4D7D1] text-xs text-black tnum"
                              />
                            </label>
                            <label className="block text-[11px] text-[#4B4F56]">
                              Fee (NPR)
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={pricingDraft.size_tier_medium_fee}
                                onChange={(e) =>
                                  setPricingDraft((p) => ({
                                    ...p,
                                    size_tier_medium_fee: e.target.value,
                                  }))
                                }
                                className="mt-1 w-full px-2 py-1.5 rounded border border-[#D4D7D1] text-xs text-black tnum"
                              />
                            </label>
                          </div>
                        </div>

                        <div className="p-3 rounded bg-white border border-[#D4D7D1] space-y-2">
                          <p className="text-xs font-bold text-black">
                            Large tier (&gt; {pricingDraft.size_tier_medium_max_mm} mm)
                          </p>
                          <label className="block text-[11px] text-[#4B4F56]">
                            Back / oversize fee (NPR)
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={pricingDraft.size_tier_large_fee}
                              onChange={(e) =>
                                setPricingDraft((p) => ({
                                  ...p,
                                  size_tier_large_fee: e.target.value,
                                }))
                              }
                              className="mt-1 w-full px-2 py-1.5 rounded border border-[#D4D7D1] text-xs text-black tnum"
                            />
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Live Formula Example */}
                    <div className="p-3 rounded bg-white border border-[#EAECE8] text-xs text-[#4B4F56] tnum">
                      <span className="font-semibold text-black">Live sample estimate:</span>{' '}
                      Oversized T-shirt + 8,000 stitches + 4 thread colors (85 mm chest) ={' '}
                      <span className="font-bold text-[#1F4BFF]">
                        {formatNPR(
                          Math.round(
                            (Number(pricingDraft.tshirt_base_price) || 0) +
                              8 * (Number(pricingDraft.per_1000_stitches_rate) || 0) +
                              4 * (Number(pricingDraft.per_thread_color_fee) || 0) +
                              (Number(pricingDraft.setup_customization_fee) || 0) +
                              (Number(pricingDraft.size_tier_small_fee) || 0),
                          ),
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Preset Vault Multi-Placement Add-on Fees */}
                  <div>
                    <h3 className="font-display text-base font-bold text-black mb-3">
                      Preset vault placement add-ons (NPR)
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label
                          htmlFor="set-extra-chest"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          2nd front chest stitch
                        </label>
                        <input
                          id="set-extra-chest"
                          type="number"
                          min={0}
                          step={1}
                          value={settingsDraft.extraChestPrice}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, extraChestPrice: e.target.value }))
                          }
                          className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="set-back-solo"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Solo back print add-on
                        </label>
                        <input
                          id="set-back-solo"
                          type="number"
                          min={0}
                          step={1}
                          value={settingsDraft.backSoloPrice}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, backSoloPrice: e.target.value }))
                          }
                          className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="set-back-addon"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Back print with front logo
                        </label>
                        <input
                          id="set-back-addon"
                          type="number"
                          min={0}
                          step={1}
                          value={settingsDraft.backAddonPrice}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, backAddonPrice: e.target.value }))
                          }
                          className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Delivery & Top Announcement */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="set-delivery-fee"
                        className="block text-xs font-semibold text-black mb-1.5"
                      >
                        Standard delivery fee (NPR)
                      </label>
                      <input
                        id="set-delivery-fee"
                        type="number"
                        min={0}
                        step={1}
                        value={pricingDraft.delivery_fee}
                        onChange={(e) => {
                          setPricingDraft((p) => ({ ...p, delivery_fee: e.target.value }));
                          setSettingsDraft((s) => ({ ...s, deliveryFee: e.target.value }));
                        }}
                        className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="set-free-threshold"
                        className="block text-xs font-semibold text-black mb-1.5"
                      >
                        Free delivery above (NPR)
                      </label>
                      <input
                        id="set-free-threshold"
                        type="number"
                        min={0}
                        step={1}
                        value={pricingDraft.free_delivery_threshold}
                        onChange={(e) => {
                          setPricingDraft((p) => ({
                            ...p,
                            free_delivery_threshold: e.target.value,
                          }));
                          setSettingsDraft((s) => ({
                            ...s,
                            freeDeliveryThreshold: e.target.value,
                          }));
                        }}
                        className="w-full px-3 py-2 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="set-announcement"
                      className="block text-xs font-semibold text-black mb-1.5"
                    >
                      Custom top bar announcement (optional, leave blank for automatic weekly batch
                      status)
                    </label>
                    <input
                      id="set-announcement"
                      type="text"
                      value={settingsDraft.announcementOverride}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, announcementOverride: e.target.value }))
                      }
                      placeholder="e.g. Limited winter batch open. Order by Friday 6 PM for weekend drop."
                      className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                    />
                  </div>

                  {settingsError && (
                    <p role="alert" className="text-xs font-medium text-[#DC2626]">
                      {settingsError}
                    </p>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-[#EAECE8]">
                    <p className="text-xs text-[#4B4F56]">
                      {adminAuthReady
                        ? 'Saves live to both storefront and SQLite backend pricing engine.'
                        : 'Unlock Studio API above to persist dynamic AI pricing rates to SQLite.'}
                    </p>
                    <button
                      type="submit"
                      disabled={pricingSaving}
                      className="px-6 py-3 rounded-full bg-black text-white text-sm font-semibold hover:bg-[#1F4BFF] disabled:opacity-60 transition-colors inline-flex items-center gap-2 cursor-pointer"
                    >
                      {pricingSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>
                        {pricingSaving
                          ? 'Saving pricing...'
                          : adminAuthReady
                          ? 'Save live pricing & settings'
                          : 'Save local storefront settings'}
                      </span>
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
