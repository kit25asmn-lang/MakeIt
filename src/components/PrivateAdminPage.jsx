import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Lock,
  LogOut,
  Upload,
  Link as LinkIcon,
  Search,
  Trash2,
  Eye,
  EyeOff,
  RotateCcw,
  Download,
  Plus,
  Pencil,
  Save,
  Sliders,
  Sparkles,
  Mail,
  ClipboardList,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  ExternalLink,
  ArrowLeft,
  Sun,
  Moon,
  Shirt,
  Check,
  FileCode2,
  Image as ImageIcon,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatNPR } from '../data/garments';
import {
  fetchAdminOrders,
  updateAdminOrderStatus,
  fetchBackendPricing,
  updateAdminPricing,
  downloadAdminAsset,
  downloadAdminCatalogMachineFile,
  requestAdminEmailVerification,
  verifyAdminEmailCode,
  verifyAdminEmailToken,
} from '../services/embroideryApi';
import { EmbroideryArtwork } from './EmbroideryArtwork';
import { AdminPremadeTab } from './AdminPremadeTab';

const BASE_CATEGORIES = ['Chinese', 'Korean', 'Anime', 'Street', 'Typography', 'Minimal'];
const PAGE_LIMIT = 30;
const ORDER_STATUS_OPTIONS = [
  {
    id: 'pending',
    label: 'Pending',
    customerText: 'Queued in batch',
    badge: 'bg-[#F59E0B]/15 text-[#B45309]',
    activeBtn: 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]',
  },
  {
    id: 'processing',
    label: 'Processing',
    customerText: 'Being stitched right now',
    badge: 'bg-[#1F4BFF]/15 text-[#1F4BFF]',
    activeBtn: 'border-[#1F4BFF] bg-[#1F4BFF] text-white',
  },
  {
    id: 'completed',
    label: 'Completed',
    customerText: 'Completed & ready for delivery',
    badge: 'bg-[#0D7A4F]/15 text-[#0D7A4F]',
    activeBtn: 'border-[#0D7A4F] bg-[#0D7A4F] text-white',
  },
  {
    id: 'delivered',
    label: 'Delivered',
    customerText: 'Delivered to customer',
    badge: 'bg-black text-white',
    activeBtn: 'border-black bg-black text-white',
  },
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
 * Private owner-only admin dashboard served strictly at /studio-admin.
 * Normal shoppers on / never see links to this route, and unauthenticated visitors
 * hitting /studio-admin see only a locked server-verified login screen (HttpOnly cookie).
 */
export function PrivateAdminPage() {
  const {
    theme,
    toggleTheme,
    allDesigns,
    customDesigns,
    designEdits,
    removedDesignIds,
    allPremadeProducts,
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
    storeSettings,
    backendPricingRules,
    setBackendPricingRules,
    updateStoreSettings,
    resetStoreSettings,
    showToast,
  } = useStore();

  // Private login gate form state (Password OR Admin Email OTP verification)
  const [loginMethod, setLoginMethod] = useState('password'); // 'password' | 'email'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpNotice, setEmailOtpNotice] = useState('');
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [sendingEmailCode, setSendingEmailCode] = useState(false);
  const [verifyingMagicLink, setVerifyingMagicLink] = useState(false);

  // Authenticated workspace tab
  const [activeTab, setActiveTab] = useState('designs'); // 'designs' | 'orders' | 'pricing'

  // Upload / Edit Design form state
  const [editingId, setEditingId] = useState(null);
  const [sourceMode, setSourceMode] = useState('photo_digitize'); // 'photo_digitize' | 'embroidery_file' | 'url'
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Chinese');
  const [stitchCount, setStitchCount] = useState('12500');
  const [targetWidthMm, setTargetWidthMm] = useState('90');
  const [maxColors, setMaxColors] = useState('8');
  const [tagsText, setTagsText] = useState('');
  const [assetUrlInput, setAssetUrlInput] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedBulkFiles, setSelectedBulkFiles] = useState([]);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [removeBg, setRemoveBg] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [submittingDesign, setSubmittingDesign] = useState(false);
  const [digitizeStageText, setDigitizeStageText] = useState('');
  const [formError, setFormError] = useState('');
  const [downloadingCatalogKey, setDownloadingCatalogKey] = useState('');

  // Catalog search & delete state
  const [search, setSearch] = useState('');
  const [filterScope, setFilterScope] = useState('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_LIMIT);
  const [deletingId, setDeletingId] = useState('');

  // Production orders state
  const [backendOrders, setBackendOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [downloadingKey, setDownloadingKey] = useState('');

  // Dynamic pricing & store settings state
  const [settingsDraft, setSettingsDraft] = useState(storeSettings);
  const [pricingDraft, setPricingDraft] = useState(() => ({
    ...DEFAULT_DYNAMIC_PRICING,
    ...(backendPricingRules || {}),
  }));
  const [pricingSaving, setPricingSaving] = useState(false);
  const [settingsError, setSettingsError] = useState('');

  const fileInputRef = useRef(null);
  const formPanelRef = useRef(null);

  // Verify active HttpOnly session cookie (or auto-verify magic email link ?verify_token=...) on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verify_token');
    if (verifyToken) {
      // Strip sensitive single-use token from address bar immediately
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);
      setVerifyingMagicLink(true);
      verifyAdminEmailToken(verifyToken)
        .then(async () => {
          await refreshAdminSession();
          showToast('Admin email verified. Welcome to MakeIt Private Studio.');
        })
        .catch(async (err) => {
          setLoginMethod('email');
          setLoginError(err.message || 'Verification link expired or already used.');
          await refreshAdminSession();
        })
        .finally(() => {
          setVerifyingMagicLink(false);
        });
      return;
    }
    refreshAdminSession();
  }, [refreshAdminSession, showToast]);

  useEffect(() => {
    setSettingsDraft(storeSettings);
  }, [storeSettings]);

  useEffect(() => {
    if (backendPricingRules) {
      setPricingDraft((prev) => ({ ...prev, ...backendPricingRules }));
    }
  }, [backendPricingRules]);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError('');
    try {
      const res = await fetchAdminOrders();
      setBackendOrders(Array.isArray(res?.orders) ? res.orders : []);
    } catch (err) {
      if (err.status === 401) {
        await refreshAdminSession();
      } else {
        setOrdersError(err.message || 'Could not load production orders from backend.');
      }
    } finally {
      setOrdersLoading(false);
    }
  }, [refreshAdminSession]);

  // Fetch protected orders & latest pricing ONLY after server confirms authenticated session
  useEffect(() => {
    if (!adminAuthReady) return;
    loadOrders();
    fetchBackendPricing()
      .then((res) => {
        if (res?.rules) {
          setBackendPricingRules(res.rules);
          setPricingDraft({ ...DEFAULT_DYNAMIC_PRICING, ...res.rules });
        }
      })
      .catch(() => {});
  }, [adminAuthReady, loadOrders, setBackendPricingRules]);

  const manageableDesigns = useMemo(
    () => allDesigns.filter((d) => !d.isAiDigitized),
    [allDesigns],
  );

  const photoAssetCount = useMemo(
    () => manageableDesigns.filter((d) => Boolean(d.assetUrl)).length,
    [manageableDesigns],
  );

  const machineReadyCount = useMemo(
    () => manageableDesigns.filter((d) => (d.availableFormats || []).length > 0).length,
    [manageableDesigns],
  );

  const editedCount = useMemo(() => Object.keys(designEdits || {}).length, [designEdits]);

  const filteredDesigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return manageableDesigns.filter((d) => {
      if (filterScope === 'custom' && !d.isCustomUpload) return false;
      if (filterScope === 'machine' && !(d.availableFormats || []).length) return false;
      if (filterScope === 'edited' && !d.isEdited && !d.isCustomUpload) return false;
      if (
        !['all', 'custom', 'machine', 'edited'].includes(filterScope) &&
        d.category !== filterScope
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.tags || []).some((t) => t.includes(q))
      );
    });
  }, [manageableDesigns, search, filterScope]);

  const handleRequestAdminEmailCode = async (e) => {
    e.preventDefault();
    const cleaned = adminEmailInput.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      setLoginError('Enter your registered admin email address.');
      return;
    }
    setLoginError('');
    setSendingEmailCode(true);
    try {
      const res = await requestAdminEmailVerification(cleaned, 'admin');
      setEmailOtpSent(true);
      setEmailOtpCode('');
      setEmailOtpNotice(
        res.message || `Verification code and link sent to ${cleaned}.`,
      );
    } catch (err) {
      setLoginError(err.message || 'Could not send admin verification email.');
    } finally {
      setSendingEmailCode(false);
    }
  };

  const handleVerifyAdminEmailCode = async (e) => {
    e.preventDefault();
    const digits = emailOtpCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setLoginError('Enter the 6-digit verification code sent to your email.');
      return;
    }
    setLoginError('');
    setSigningIn(true);
    try {
      await verifyAdminEmailCode(adminEmailInput.trim().toLowerCase(), digits);
      await refreshAdminSession();
      setEmailOtpSent(false);
      setEmailOtpCode('');
      showToast('Admin email verified. Welcome to MakeIt Private Studio.');
    } catch (err) {
      setLoginError(err.message || 'Invalid or expired verification code.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    setSigningIn(true);
    try {
      await signInAdmin(username, password);
      setPassword('');
    } catch (err) {
      setLoginError(err.message || 'Invalid studio admin credentials.');
    } finally {
      setSigningIn(false);
    }
  };

  const resetDesignForm = () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setEditingId(null);
    setSourceMode('photo_digitize');
    setSelectedFile(null);
    setSelectedBulkFiles([]);
    setLocalPreviewUrl('');
    setAssetUrlInput('');
    setName('');
    setCategory('Chinese');
    setStitchCount('12500');
    setTargetWidthMm('90');
    setMaxColors('8');
    setTagsText('');
    setRemoveBg(true);
    setDigitizeStageText('');
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const cleanTitleFromFilename = (fname) => {
    const clean = String(fname || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    return clean ? clean.replace(/\b\w/g, (c) => c.toUpperCase()) : 'Custom Embroidery';
  };

  const handlePickFiles = (fileList) => {
    const arr = Array.from(fileList || []).filter(Boolean);
    if (arr.length === 0) return;
    setFormError('');
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);

    const embFiles = arr.filter((f) =>
      EXPORT_FORMATS.includes((f.name.split('.').pop() || '').toLowerCase()),
    );

    if (embFiles.length > 1 && !editingId) {
      setSourceMode('embroidery_file');
      setSelectedBulkFiles(embFiles);
      setSelectedFile(embFiles[0]);
      setLocalPreviewUrl('');
      setName(`${embFiles.length} embroidery files (auto-named)`);
      return;
    }

    const file = arr[0];
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const isEmbroideryFile = EXPORT_FORMATS.includes(ext);

    setSelectedBulkFiles([]);
    setSelectedFile(file);
    if (isEmbroideryFile) {
      setSourceMode('embroidery_file');
      setLocalPreviewUrl('');
    } else {
      if (sourceMode === 'embroidery_file') {
        setSourceMode('photo_digitize');
      }
      setLocalPreviewUrl(URL.createObjectURL(file));
    }

    if (!name.trim() || name.endsWith('(auto-named)')) {
      setName(cleanTitleFromFilename(file.name));
    }
  };

  const handleStartEdit = (design) => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setEditingId(design.id);
    setName(design.name || '');
    setCategory(design.category || 'Chinese');
    setStitchCount(String(design.stitchCount || 12500));
    setTargetWidthMm(String(Math.round(design.widthMm || 90)));
    setMaxColors(String(design.threadCount || 6));
    setTagsText((design.tags || []).join(', '));
    setSelectedFile(null);
    setSelectedBulkFiles([]);
    setLocalPreviewUrl('');
    setAssetUrlInput(design.assetUrl || '');
    setSourceMode(design.assetUrl ? 'url' : 'photo_digitize');
    setRemoveBg(true);
    setDigitizeStageText('');
    setFormError('');
    formPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmitDesign = async (e) => {
    e.preventDefault();
    setFormError('');
    setDigitizeStageText('');

    const isBulkUpload =
      !editingId && sourceMode === 'embroidery_file' && selectedBulkFiles.length > 1;

    if (!isBulkUpload && (!name.trim() || name.trim().length < 2)) {
      setFormError('Enter a design name (at least 2 characters).');
      return;
    }

    if (!editingId) {
      if (sourceMode === 'embroidery_file' && !selectedFile && selectedBulkFiles.length === 0) {
        setFormError('Select or drop one or more .PES, .DST, .JEF, or .EXP embroidery files.');
        return;
      }
      if (sourceMode === 'photo_digitize' && !selectedFile) {
        setFormError('Select or drop a PNG, JPG, WebP, or SVG photo to convert into embroidery.');
        return;
      }
      if (sourceMode === 'url' && !assetUrlInput.trim()) {
        setFormError('Paste a direct image path or URL.');
        return;
      }
    }

    setSubmittingDesign(true);
    try {
      if (isBulkUpload) {
        let imported = 0;
        const failedNames = [];
        for (let i = 0; i < selectedBulkFiles.length; i += 1) {
          const f = selectedBulkFiles[i];
          const title = cleanTitleFromFilename(f.name);
          setDigitizeStageText(`Importing ${i + 1} / ${selectedBulkFiles.length}: ${title}...`);
          try {
            await uploadCatalogDesignToBackend({
              name: title,
              category,
              stitchCount: Number(stitchCount) || 12500,
              tags: tagsText,
              file: f,
              assetUrl: '',
              removeBg: false,
              selectNow: false,
            });
            imported += 1;
          } catch (err) {
            if (err.status === 401) throw err;
            failedNames.push(f.name);
          }
        }
        setFilterScope('custom');
        if (failedNames.length > 0) {
          setFormError(
            `Imported ${imported} file(s). Failed (${failedNames.length}): ${failedNames.slice(0, 3).join(', ')}`,
          );
        } else {
          showToast(`Imported ${imported} embroidery designs into vault`);
          resetDesignForm();
        }
      } else if (sourceMode === 'photo_digitize' && selectedFile) {
        // Async job: remove background (u2netp) -> digitize to PES/DST/JEF/EXP -> pyembroidery validate -> publish
        await uploadCatalogPhotoAndDigitizeOnBackend(
          {
            name: name.trim(),
            category,
            tags: tagsText,
            targetWidthMm: Number(targetWidthMm) || 90,
            maxColors: Number(maxColors) || 6,
            removeBg,
            designIdOverride: editingId || '',
            file: selectedFile,
            selectNow: false,
          },
          (job) => {
            if (job?.stage_message) setDigitizeStageText(job.stage_message);
          },
        );
        if (!editingId) setFilterScope('custom');
      } else if (editingId) {
        await updateCatalogDesignOnBackend(editingId, {
          name: name.trim(),
          category,
          stitchCount: Number(stitchCount) || 12500,
          tags: tagsText,
          file: sourceMode === 'embroidery_file' ? selectedFile : null,
          assetUrl: sourceMode === 'url' ? assetUrlInput.trim() : '',
          removeBg: false,
        });
      } else {
        // Direct embroidery file (.pes/.dst/.jef/.exp) or Image URL — instant, zero digitization needed
        await uploadCatalogDesignToBackend({
          name: name.trim(),
          category,
          stitchCount: Number(stitchCount) || 12500,
          tags: tagsText,
          file: sourceMode === 'embroidery_file' ? selectedFile : null,
          assetUrl: sourceMode === 'url' ? assetUrlInput.trim() : '',
          removeBg: false,
          selectNow: false,
        });
        setFilterScope('custom');
      }
      resetDesignForm();
    } catch (err) {
      if (err.status === 401) {
        await refreshAdminSession();
      } else {
        setFormError(err.message || 'Could not save design.');
      }
    } finally {
      setSubmittingDesign(false);
      setDigitizeStageText('');
    }
  };

  const handleDownloadCatalogMachineFile = async (design, fmt) => {
    const key = `${design.id}:${fmt}`;
    setDownloadingCatalogKey(key);
    try {
      const slug = (design.name || design.id).replace(/[^a-z0-9-_]+/gi, '_');
      await downloadAdminCatalogMachineFile('', design.id, fmt, `${slug}.${fmt}`);
      showToast(`Downloaded ${slug}.${fmt}`);
    } catch (err) {
      if (err.status === 401) {
        await refreshAdminSession();
      } else {
        showToast(err.message || `Could not download .${fmt} file.`);
      }
    } finally {
      setDownloadingCatalogKey('');
    }
  };

  const handleDeleteDesign = async (design) => {
    setDeletingId(design.id);
    try {
      if (editingId === design.id) resetDesignForm();
      await deleteCatalogDesignOnBackend(design.id, design.name);
    } catch (err) {
      if (err.status === 401) {
        await refreshAdminSession();
      } else {
        showToast(err.message || `Could not delete "${design.name}".`);
      }
    } finally {
      setDeletingId('');
    }
  };

  const handleStatusChange = async (orderId, nextStatus) => {
    setUpdatingOrderId(orderId);
    setOrdersError('');
    try {
      const res = await updateAdminOrderStatus('', orderId, nextStatus);
      setBackendOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: res.order.status } : o)),
      );
      showToast(`Updated order status to ${nextStatus}`);
    } catch (err) {
      if (err.status === 401) {
        await refreshAdminSession();
      } else {
        setOrdersError(err.message || 'Failed to update order status.');
      }
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleDownloadAsset = async (designId, kind, fallbackFilename) => {
    const key = `${designId}:${kind}`;
    setDownloadingKey(key);
    setOrdersError('');
    try {
      await downloadAdminAsset('', designId, kind, fallbackFilename);
      showToast(`Downloaded ${fallbackFilename || `${designId}.${kind}`}`);
    } catch (err) {
      if (err.status === 401) {
        await refreshAdminSession();
      } else {
        setOrdersError(err.message || `Could not download ${kind}.`);
      }
    } finally {
      setDownloadingKey('');
    }
  };

  const handleSavePricing = async (e) => {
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

    if (
      !Number.isFinite(tshirtPrice) ||
      tshirtPrice < 100 ||
      !Number.isFinite(hoodiePrice) ||
      hoodiePrice < 100
    ) {
      setSettingsError('Enter valid NPR prices of at least 100 for T-shirt and Hoodie.');
      return;
    }
    if (mediumMax <= smallMax) {
      setSettingsError('Medium size tier max mm must exceed Small size tier max mm.');
      return;
    }

    setPricingSaving(true);
    try {
      const res = await updateAdminPricing('', {
        tshirt_base_price: tshirtPrice,
        hoodie_base_price: hoodiePrice,
        per_1000_stitches_rate: Math.max(0, per1000 || 0),
        per_thread_color_fee: Math.max(0, perColor || 0),
        setup_customization_fee: Math.max(0, setupFee || 0),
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
      updateStoreSettings({
        tshirtPrice,
        tshirtFabric: settingsDraft.tshirtFabric.trim(),
        hoodiePrice,
        hoodieFabric: settingsDraft.hoodieFabric.trim(),
        extraChestPrice: Math.max(0, Number(settingsDraft.extraChestPrice) || 0),
        backSoloPrice: Math.max(0, Number(settingsDraft.backSoloPrice) || 0),
        backAddonPrice: Math.max(0, Number(settingsDraft.backAddonPrice) || 0),
        deliveryFee: Math.max(0, deliveryFee || 0),
        freeDeliveryThreshold: Math.max(0, freeDeliveryThreshold || 0),
        announcementOverride: settingsDraft.announcementOverride.trim(),
      });
      showToast('Saved live pricing rules to backend database');
    } catch (err) {
      if (err.status === 401) {
        await refreshAdminSession();
      } else {
        setSettingsError(err.message || 'Could not update pricing rules.');
      }
    } finally {
      setPricingSaving(false);
    }
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      totalActiveDesigns: manageableDesigns.length,
      pricingRules: pricingDraft,
      orders: backendOrders,
      uploadedDesigns: customDesigns,
      editedBuiltIns: designEdits,
      removedBuiltInIds: removedDesignIds,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'makeit-private-studio-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported private studio backup JSON');
  };

  // ================= GATE 1: CHECKING SERVER SESSION =================
  if (!adminAuthChecked || verifyingMagicLink) {
    return (
      <div className="min-h-screen bg-[#0B0C10] text-white flex items-center justify-center p-6">
        <div className="inline-flex items-center gap-2.5 text-sm text-[#D4D7D1]">
          <Loader2 className="w-4 h-4 animate-spin text-[#93B4FF]" aria-hidden="true" />
          <span>
            {verifyingMagicLink
              ? 'Verifying admin email link...'
              : 'Verifying private studio session...'}
          </span>
        </div>
      </div>
    );
  }

  // ================= GATE 2: LOCKED PRIVATE LOGIN SCREEN =================
  if (!adminAuthReady) {
    return (
      <div className="min-h-screen bg-[#0B0C10] text-white flex flex-col justify-between p-6">
        <div className="max-w-md w-full mx-auto my-auto">
          <div className="rounded-md bg-[#12141A] border border-white/15 p-7 sm:p-8 shadow-2xl space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-white/10 text-xs font-semibold text-[#D4D7D1]">
                <Lock className="w-3.5 h-3.5 text-[#1F4BFF]" aria-hidden="true" />
                <span>Restricted owner access</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                MakeIt Private Studio
              </h1>
              <p className="text-sm text-[#9DA3AE]">
                Sign in with your studio password or verify via your registered admin email to
                manage designs, production orders, and live pricing.
              </p>
            </div>

            {/* Auth Method Switcher (Password OR Email Verification) */}
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded bg-[#0B0C10] border border-white/10"
              role="tablist"
              aria-label="Admin sign-in method"
            >
              <button
                type="button"
                role="tab"
                aria-selected={loginMethod === 'password'}
                onClick={() => {
                  setLoginMethod('password');
                  setLoginError('');
                }}
                className={`min-h-[44px] py-2.5 rounded-xs text-xs font-semibold transition-colors cursor-pointer ${
                  loginMethod === 'password'
                    ? 'bg-white text-black'
                    : 'text-[#9DA3AE] hover:text-white'
                }`}
              >
                Password login
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={loginMethod === 'email'}
                onClick={() => {
                  setLoginMethod('email');
                  setLoginError('');
                }}
                className={`min-h-[44px] py-2.5 rounded-xs text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  loginMethod === 'email'
                    ? 'bg-[#1F4BFF] text-white'
                    : 'text-[#9DA3AE] hover:text-white'
                }`}
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Verify by email</span>
              </button>
            </div>

            {loginMethod === 'password' ? (
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="private-admin-username"
                    className="block text-xs font-semibold text-[#D4D7D1] mb-1.5"
                  >
                    Admin username
                  </label>
                  <input
                    id="private-admin-username"
                    type="text"
                    autoComplete="username"
                    autoFocus
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Enter admin username"
                    className="w-full px-3.5 py-2.5 rounded border border-white/20 bg-[#0B0C10] text-sm text-white placeholder:text-[#6B7280] focus:border-[#1F4BFF] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="private-admin-password"
                    className="block text-xs font-semibold text-[#D4D7D1] mb-1.5"
                  >
                    Admin password
                  </label>
                  <div className="relative">
                    <input
                      id="private-admin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (loginError) setLoginError('');
                      }}
                      placeholder="Enter admin password"
                      className="w-full pl-3.5 pr-10 py-2.5 rounded border border-white/20 bg-[#0B0C10] text-sm text-white placeholder:text-[#6B7280] focus:border-[#1F4BFF] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center text-[#9DA3AE] hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {loginError && (
                  <div
                    role="alert"
                    className="p-3 rounded bg-[#450A0A] border border-[#DC2626]/50 text-xs text-[#FCA5A5] flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{loginError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full py-3 px-5 rounded-full bg-[#1F4BFF] text-white text-sm font-semibold hover:bg-[#1438CC] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {signingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{signingIn ? 'Verifying credentials...' : 'Sign in to private dashboard'}</span>
                </button>
              </form>
            ) : !emailOtpSent ? (
              <form onSubmit={handleRequestAdminEmailCode} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="private-admin-email"
                    className="block text-xs font-semibold text-[#D4D7D1] mb-1.5"
                  >
                    Admin email address
                  </label>
                  <input
                    id="private-admin-email"
                    type="email"
                    autoComplete="email"
                    autoFocus
                    value={adminEmailInput}
                    onChange={(e) => {
                      setAdminEmailInput(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Enter your studio admin email"
                    className="w-full px-3.5 py-2.5 rounded border border-white/20 bg-[#0B0C10] text-sm text-white placeholder:text-[#6B7280] focus:border-[#1F4BFF] focus:outline-none"
                  />
                </div>

                {loginError && (
                  <div
                    role="alert"
                    className="p-3 rounded bg-[#450A0A] border border-[#DC2626]/50 text-xs text-[#FCA5A5] flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{loginError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sendingEmailCode}
                  className="w-full py-3 px-5 rounded-full bg-[#1F4BFF] text-white text-sm font-semibold hover:bg-[#1438CC] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {sendingEmailCode ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Mail className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {sendingEmailCode ? 'Sending verification email...' : 'Send verification email'}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyAdminEmailCode} noValidate className="space-y-4">
                <div className="p-3 rounded bg-[#1F4BFF]/15 border border-[#1F4BFF]/40 text-xs text-[#D4D7D1] leading-relaxed">
                  {emailOtpNotice}
                </div>

                <div>
                  <label
                    htmlFor="private-admin-otp"
                    className="block text-xs font-semibold text-[#D4D7D1] mb-1.5"
                  >
                    6-digit verification code
                  </label>
                  <input
                    id="private-admin-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    value={emailOtpCode}
                    onChange={(e) => {
                      setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (loginError) setLoginError('');
                    }}
                    placeholder="000000"
                    className="w-full px-3.5 py-3 rounded border border-white/20 bg-[#0B0C10] text-center font-display text-2xl font-extrabold tracking-[0.28em] text-white tnum focus:border-[#1F4BFF] focus:outline-none"
                  />
                </div>

                {loginError && (
                  <div
                    role="alert"
                    className="p-3 rounded bg-[#450A0A] border border-[#DC2626]/50 text-xs text-[#FCA5A5] flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{loginError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full py-3 px-5 rounded-full bg-[#1F4BFF] text-white text-sm font-semibold hover:bg-[#1438CC] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {signingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{signingIn ? 'Verifying code...' : 'Verify & unlock dashboard'}</span>
                </button>

                <div className="flex items-center justify-between text-xs text-[#9DA3AE]">
                  <button
                    type="button"
                    disabled={sendingEmailCode}
                    onClick={handleRequestAdminEmailCode}
                    className="text-[#93B4FF] hover:text-white font-semibold cursor-pointer"
                  >
                    Resend code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailOtpSent(false);
                      setEmailOtpCode('');
                      setLoginError('');
                    }}
                    className="hover:text-white cursor-pointer"
                  >
                    Change email
                  </button>
                </div>
              </form>
            )}

            <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-[#9DA3AE]">
              <a
                href="/"
                className="inline-flex items-center gap-1.5 min-h-[44px] text-[#D4D7D1] hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to storefront</span>
              </a>
              <span>HttpOnly signed session</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ================= GATE 3: AUTHENTICATED PRIVATE OWNER DASHBOARD =================
  const previewSrc =
    sourceMode === 'photo_digitize'
      ? localPreviewUrl
      : sourceMode === 'url'
      ? assetUrlInput.trim()
      : '';
  const visibleRows = filteredDesigns.slice(0, visibleLimit);

  return (
    <div className="admin-shell min-h-screen bg-[#F7F7F5] dark:bg-[#0A0B0E] text-black dark:text-[#F5F6F3] flex flex-col transition-colors duration-200">
      {/* Top Private Admin Header (mobile-friendly 2-row layout with swipeable tabs) */}
      <header className="sticky top-0 z-40 bg-black text-white border-b border-white/15">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-base sm:text-xl font-extrabold tracking-tight whitespace-nowrap">
              MakeIt Private Studio
            </span>
            <span className="hidden lg:inline-flex items-center gap-1.5 text-xs text-[#86EFAC] bg-[#0D7A4F]/25 border border-[#0D7A4F]/60 px-2.5 py-0.5 rounded whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{adminUser || 'owner'}</span>
            </span>
          </div>

          <div
            className="w-full lg:w-auto order-3 lg:order-2 flex overflow-x-auto no-scrollbar rounded bg-white/10 p-1 gap-1"
            role="tablist"
            aria-label="Private admin sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'designs'}
              onClick={() => setActiveTab('designs')}
              className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xs text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'designs' ? 'bg-white text-black' : 'text-[#D4D7D1] hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Designs ({manageableDesigns.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'premade'}
              onClick={() => setActiveTab('premade')}
              className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xs text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer tnum ${
                activeTab === 'premade' ? 'bg-white text-black' : 'text-[#D4D7D1] hover:text-white'
              }`}
            >
              <Shirt className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Ready-made ({allPremadeProducts.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'orders'}
              onClick={() => {
                setActiveTab('orders');
                loadOrders();
              }}
              className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xs text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer tnum ${
                activeTab === 'orders' ? 'bg-white text-black' : 'text-[#D4D7D1] hover:text-white'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Orders ({backendOrders.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pricing'}
              onClick={() => setActiveTab('pricing')}
              className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xs text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'pricing' ? 'bg-white text-black' : 'text-[#D4D7D1] hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Pricing & settings</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 order-2 lg:order-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={theme === 'dark'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded border border-white/25 text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#FACC15]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[#D4D7D1]" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleExportBackup}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/25 text-xs font-semibold text-white hover:bg-white/10 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Backup JSON</span>
            </button>
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              aria-label="Open storefront"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded border border-white/25 text-xs font-semibold text-white hover:bg-white/10 whitespace-nowrap transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xs:inline">Storefront</span>
            </a>
            <button
              type="button"
              onClick={signOutAdmin}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 sm:px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-semibold hover:bg-[#DC2626] hover:text-white whitespace-nowrap transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
        {activeTab === 'designs' && (
          <div className="space-y-7">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
                <p className="text-xs text-[#4B4F56]">Live vault designs</p>
                <p className="font-display text-2xl font-extrabold text-black mt-0.5 tnum">
                  {manageableDesigns.length}
                </p>
              </div>
              <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
                <p className="text-xs text-[#4B4F56]">Uploaded by you</p>
                <p className="font-display text-2xl font-extrabold text-[#1F4BFF] mt-0.5 tnum">
                  {customDesigns.length}
                </p>
              </div>
              <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
                <p className="text-xs text-[#4B4F56]">Machine files ready</p>
                <p className="font-display text-2xl font-extrabold text-[#0D7A4F] mt-0.5 tnum">
                  {machineReadyCount} / {manageableDesigns.length}
                </p>
              </div>
              <div className="p-4 rounded-md bg-white border border-[#D4D7D1] flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-[#4B4F56]">Deleted defaults</p>
                  <p className="font-display text-2xl font-extrabold text-black mt-0.5 tnum">
                    {removedDesignIds.length}
                  </p>
                </div>
                {removedDesignIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => restoreCatalogDesignsOnBackend(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-black text-xs font-semibold text-black hover:bg-black hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Restore</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
              {/* LEFT 5 COLS: Upload / Edit Form */}
              <section
                ref={formPanelRef}
                className={`lg:col-span-5 rounded-md bg-white border p-5 sm:p-6 ${
                  editingId ? 'border-[#1F4BFF] ring-1 ring-[#1F4BFF]' : 'border-[#D4D7D1]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-extrabold text-black">
                      {editingId ? `Edit design (${editingId})` : 'Add design to vault'}
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-[#4B4F56]">
                      {editingId
                        ? 'Update details or replace with an embroidery file or photo.'
                        : 'Upload a ready-made embroidery file directly, or upload a photo to auto-remove its background and digitize it into PES, DST, JEF, and EXP.'}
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

                <div
                  className="mt-4 grid grid-cols-3 gap-1 p-1 rounded bg-[#EAECE8] border border-[#D4D7D1]"
                  role="tablist"
                  aria-label="Design upload type"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === 'photo_digitize'}
                    onClick={() => {
                      setSourceMode('photo_digitize');
                      setSelectedFile(null);
                      setSelectedBulkFiles([]);
                      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
                      setLocalPreviewUrl('');
                      setFormError('');
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className={`py-2 px-2 rounded-xs text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                      sourceMode === 'photo_digitize'
                        ? 'bg-black text-white'
                        : 'text-[#4B4F56] hover:text-black'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Photo → Stitch</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === 'embroidery_file'}
                    onClick={() => {
                      setSourceMode('embroidery_file');
                      setSelectedFile(null);
                      setSelectedBulkFiles([]);
                      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
                      setLocalPreviewUrl('');
                      setFormError('');
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className={`py-2 px-2 rounded-xs text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                      sourceMode === 'embroidery_file'
                        ? 'bg-black text-white'
                        : 'text-[#4B4F56] hover:text-black'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Embroidery file</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === 'url'}
                    onClick={() => {
                      setSourceMode('url');
                      setFormError('');
                    }}
                    className={`py-2 px-2 rounded-xs text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                      sourceMode === 'url'
                        ? 'bg-black text-white'
                        : 'text-[#4B4F56] hover:text-black'
                    }`}
                  >
                    <LinkIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Image URL</span>
                  </button>
                </div>

                <form onSubmit={handleSubmitDesign} noValidate className="mt-4 space-y-4">
                  {sourceMode === 'embroidery_file' ? (
                    <div className="space-y-2.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pes,.dst,.jef,.exp"
                        multiple={!editingId}
                        onChange={(e) => handlePickFiles(e.target.files)}
                        className="sr-only"
                        aria-label="Upload one or more ready-made embroidery machine files"
                      />
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => fileInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            fileInputRef.current?.click();
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragging(false);
                          handlePickFiles(e.dataTransfer.files);
                        }}
                        className={`p-5 rounded-md border-2 border-dashed text-center transition-colors cursor-pointer ${
                          dragging
                            ? 'border-[#0D7A4F] bg-[#0D7A4F]/5'
                            : 'border-[#C7CBC3] bg-[#F7F7F5] hover:border-black'
                        }`}
                      >
                        <FileCode2 className="w-5 h-5 mx-auto text-[#0D7A4F]" aria-hidden="true" />
                        <p className="mt-2 text-sm font-semibold text-black">
                          {selectedBulkFiles.length > 1
                            ? `${selectedBulkFiles.length} embroidery files selected for bulk upload`
                            : selectedFile
                            ? selectedFile.name
                            : 'Click or drop 1 or multiple .PES, .DST, .JEF, or .EXP files'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#4B4F56]">
                          Direct single or bulk pack upload — stitch count & preview extracted automatically with zero re-digitizing.
                        </p>
                      </div>
                    </div>
                  ) : sourceMode === 'photo_digitize' ? (
                    <div className="space-y-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => handlePickFiles(e.target.files)}
                        className="sr-only"
                        aria-label="Upload photo to remove background and convert to embroidery"
                      />
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => fileInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            fileInputRef.current?.click();
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragging(false);
                          handlePickFiles(e.dataTransfer.files);
                        }}
                        className={`p-5 rounded-md border-2 border-dashed text-center transition-colors cursor-pointer ${
                          dragging
                            ? 'border-[#1F4BFF] bg-[#1F4BFF]/5'
                            : 'border-[#C7CBC3] bg-[#F7F7F5] hover:border-black'
                        }`}
                      >
                        <Upload className="w-5 h-5 mx-auto text-[#1F4BFF]" aria-hidden="true" />
                        <p className="mt-2 text-sm font-semibold text-black">
                          {selectedFile ? selectedFile.name : 'Click or drop photo (PNG, JPG, WebP, SVG)'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#4B4F56]">
                          Smart background removal + Pro Embroidery AI converts into validated PES, DST, JEF & EXP stitch files
                        </p>
                      </div>

                      <div className="p-3 rounded bg-[#F7F7F5] border border-[#D4D7D1] space-y-2.5">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-black cursor-pointer">
                          <input
                            type="checkbox"
                            checked={removeBg}
                            onChange={(e) => setRemoveBg(e.target.checked)}
                            className="accent-[#1F4BFF] w-3.5 h-3.5"
                          />
                          <span>Smart background removal (Solid flood-fill + silueta AI)</span>
                        </label>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label
                              htmlFor="priv-width-mm"
                              className="block text-[11px] font-semibold text-[#4B4F56] mb-1"
                            >
                              Embroidery width (mm)
                            </label>
                            <input
                              id="priv-width-mm"
                              type="number"
                              min={35}
                              max={260}
                              value={targetWidthMm}
                              onChange={(e) => setTargetWidthMm(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs text-black tnum"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="priv-max-colors"
                              className="block text-[11px] font-semibold text-[#4B4F56] mb-1"
                            >
                              Max thread colors
                            </label>
                            <select
                              id="priv-max-colors"
                              value={maxColors}
                              onChange={(e) => setMaxColors(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs text-black tnum"
                            >
                              {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((c) => (
                                <option key={c} value={c}>
                                  {c} colors
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="priv-url"
                        className="block text-xs font-semibold text-black mb-1.5"
                      >
                        Image URL or public path
                      </label>
                      <input
                        id="priv-url"
                        type="url"
                        value={assetUrlInput}
                        onChange={(e) => setAssetUrlInput(e.target.value)}
                        placeholder="/embroidery/patch.png or https://..."
                        className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                      />
                    </div>
                  )}

                  {previewSrc && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 rounded bg-[#141517] flex flex-col items-center">
                        <img
                          src={previewSrc}
                          alt="Preview on Pitch Black"
                          className="w-20 h-20 object-contain embroidery-relief"
                        />
                        <span className="mt-1.5 text-[11px] text-[#B8BDC5]">On Pitch Black</span>
                      </div>
                      <div className="p-3 rounded bg-[#ECEAE2] border border-[#D4D7D1] flex flex-col items-center">
                        <img
                          src={previewSrc}
                          alt="Preview on Off-White"
                          className="w-20 h-20 object-contain embroidery-relief"
                        />
                        <span className="mt-1.5 text-[11px] text-[#4B4F56]">On Off-White</span>
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="priv-name"
                      className="block text-xs font-semibold text-black mb-1.5"
                    >
                      Design name
                    </label>
                    <input
                      id="priv-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Patan Durbar Crest"
                      className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                    />
                  </div>

                  <div className={sourceMode === 'url' ? 'grid grid-cols-2 gap-3' : ''}>
                    <div>
                      <label
                        htmlFor="priv-cat"
                        className="block text-xs font-semibold text-black mb-1.5"
                      >
                        Category
                      </label>
                      <select
                        id="priv-cat"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                      >
                        {BASE_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    {sourceMode === 'url' && (
                      <div>
                        <label
                          htmlFor="priv-stitches"
                          className="block text-xs font-semibold text-black mb-1.5"
                        >
                          Stitch count
                        </label>
                        <input
                          id="priv-stitches"
                          type="number"
                          min={500}
                          max={60000}
                          step={1}
                          value={stitchCount}
                          onChange={(e) => setStitchCount(e.target.value)}
                          className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="priv-tags"
                      className="block text-xs font-semibold text-black mb-1.5"
                    >
                      Search tags (comma-separated)
                    </label>
                    <input
                      id="priv-tags"
                      type="text"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="nepal, crest, streetwear"
                      className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                    />
                  </div>

                  {digitizeStageText && (
                    <div className="p-3 rounded bg-[#1F4BFF]/10 border border-[#1F4BFF]/35 text-xs font-semibold text-[#1438CC] flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      <span>{digitizeStageText}</span>
                    </div>
                  )}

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
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : editingId ? (
                      <Save className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {submittingDesign
                        ? sourceMode === 'photo_digitize'
                          ? 'Converting photo to embroidery...'
                          : sourceMode === 'embroidery_file'
                          ? 'Validating embroidery file...'
                          : 'Saving...'
                        : editingId
                        ? 'Save changes'
                        : sourceMode === 'embroidery_file'
                        ? selectedBulkFiles.length > 1
                          ? `Upload ${selectedBulkFiles.length} embroidery files`
                          : 'Upload embroidery file'
                        : sourceMode === 'photo_digitize'
                        ? 'Remove background & make embroidery'
                        : 'Add design to vault'}
                    </span>
                  </button>
                </form>
              </section>

              {/* RIGHT 7 COLS: Search, Edit & Delete Designs */}
              <section className="lg:col-span-7 rounded-md bg-white border border-[#D4D7D1] overflow-hidden">
                <div className="p-5 border-b border-[#D4D7D1] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-extrabold text-black">
                        Manage & delete vault designs
                      </h2>
                      <p className="text-xs text-[#4B4F56] tnum">
                        Showing {visibleRows.length} of {filteredDesigns.length} live designs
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
                        aria-label="Search private catalog designs"
                        className="w-full pl-9 pr-3 py-2 rounded border border-[#D4D7D1] bg-[#F7F7F5] text-sm text-black focus:bg-white focus:border-black focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all', label: `All (${manageableDesigns.length})` },
                      { id: 'machine', label: `Machine-ready (${machineReadyCount})` },
                      { id: 'custom', label: `Uploaded (${customDesigns.length})` },
                      { id: 'edited', label: `Modified (${customDesigns.length + editedCount})` },
                      ...BASE_CATEGORIES.map((c) => ({ id: c, label: c })),
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setFilterScope(tab.id);
                          setVisibleLimit(PAGE_LIMIT);
                        }}
                        className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer tnum ${
                          filterScope === tab.id
                            ? 'bg-black text-white'
                            : 'bg-[#EAECE8] text-[#4B4F56] hover:text-black'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {visibleRows.length > 0 ? (
                  <>
                    <ul className="divide-y divide-[#EAECE8] max-h-[600px] overflow-y-auto vault-scroll">
                      {visibleRows.map((d) => {
                        const isDeleting = deletingId === d.id;
                        const isBeingEdited = editingId === d.id;
                        return (
                          <li
                            key={d.id}
                            className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                              isBeingEdited ? 'bg-[#1F4BFF]/8' : 'hover:bg-[#F7F7F5]'
                            }`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-12 h-12 rounded bg-[#141517] p-1.5 flex items-center justify-center shrink-0">
                                <EmbroideryArtwork design={d} withRelief={false} />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-sm font-bold text-black truncate">{d.name}</p>
                                  {d.sourceType === 'embroidery_file' ? (
                                    <span className="px-2 py-0.5 rounded-full bg-[#0D7A4F]/15 text-[#0D7A4F] text-[10px] font-semibold">
                                      Embroidery file
                                    </span>
                                  ) : d.sourceType === 'photo_digitized' ? (
                                    <span className="px-2 py-0.5 rounded-full bg-[#1F4BFF]/15 text-[#1F4BFF] text-[10px] font-semibold">
                                      Auto-digitized
                                    </span>
                                  ) : d.isCustomUpload ? (
                                    <span className="px-2 py-0.5 rounded-full bg-[#0D7A4F]/15 text-[#0D7A4F] text-[10px] font-semibold">
                                      Uploaded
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
                                  {d.id}, {d.category}, {Number(d.stitchCount || 0).toLocaleString()} stitches
                                  {d.widthMm && d.heightMm
                                    ? ` · ${Math.round(d.widthMm)}×${Math.round(d.heightMm)} mm`
                                    : ''}
                                </p>
                                {Array.isArray(d.availableFormats) && d.availableFormats.length > 0 && (
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                    {d.availableFormats.map((fmt) => {
                                      const dlKey = `${d.id}:${fmt}`;
                                      return (
                                        <button
                                          key={fmt}
                                          type="button"
                                          disabled={downloadingCatalogKey === dlKey}
                                          onClick={() => handleDownloadCatalogMachineFile(d, fmt)}
                                          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded bg-[#EAECE8] hover:bg-black hover:text-white text-[11px] font-bold text-black uppercase transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                          <Download className="w-3 h-3" aria-hidden="true" />
                                          <span>.{fmt}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 sm:self-center">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(d)}
                                aria-label={`Edit ${d.name}`}
                                className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded border text-xs font-semibold cursor-pointer ${
                                  isBeingEdited
                                    ? 'border-[#1F4BFF] bg-[#1F4BFF] text-white'
                                    : 'border-[#D4D7D1] bg-white text-black hover:border-black'
                                }`}
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteDesign(d)}
                                aria-label={`Delete ${d.name}`}
                                className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626] hover:text-white hover:border-[#DC2626] disabled:opacity-50 cursor-pointer"
                              >
                                {isDeleting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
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
                          className="px-5 py-2 rounded-full bg-black text-white text-xs font-semibold hover:bg-[#1F4BFF] cursor-pointer"
                        >
                          Load {PAGE_LIMIT} more ({filteredDesigns.length - visibleLimit} remaining)
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="p-10 text-center">
                    <p className="text-sm font-semibold text-black">
                      {filterScope === 'custom'
                        ? 'No uploaded designs yet'
                        : 'No designs match this filter'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setFilterScope('all');
                      }}
                      className="mt-2 text-xs font-semibold text-[#1F4BFF] hover:underline cursor-pointer"
                    >
                      Show all live designs
                    </button>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {activeTab === 'premade' && (
          <AdminPremadeTab
            manageableDesigns={manageableDesigns}
            onAuthExpired={refreshAdminSession}
          />
        )}

        {activeTab === 'orders' && (
          <div className="max-w-5xl mx-auto space-y-5">
            <div className="p-3.5 rounded-md bg-[#EAECE8] border border-[#D4D7D1] text-xs text-[#4B4F56] flex flex-wrap items-center justify-between gap-3">
              <span>
                <span className="font-semibold text-black">Production notice:</span> Always
                test-stitch downloaded PES, DST, JEF, or EXP files on sample fabric with stabilizer
                before production runs.
              </span>
              <button
                type="button"
                disabled={ordersLoading}
                onClick={loadOrders}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-black hover:border-black cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${ordersLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>

            {ordersError && (
              <div
                role="alert"
                className="p-3.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
              >
                {ordersError}
              </div>
            )}

            <section className="rounded-md bg-white border border-[#D4D7D1] overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-[#D4D7D1]">
                <h2 className="font-display text-2xl font-extrabold text-black tnum">
                  Production embroidery orders ({backendOrders.length})
                </h2>
                <p className="mt-1 text-sm text-[#4B4F56]">
                  Inspect uploads, transparent cutouts, approved stitch simulations, pyembroidery
                  validation reports, and download machine-ready stitch files.
                </p>
              </div>

              {ordersLoading && backendOrders.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#4B4F56]">Loading orders...</div>
              ) : backendOrders.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-base font-semibold text-black">No customer orders yet</p>
                  <p className="mt-1 text-sm text-[#4B4F56]">
                    Orders placed on the storefront checkout will appear here automatically.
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
                    const catalogDesignsMap = ord.catalog_designs || {};
                    const catalogDesignIds = Object.keys(catalogDesignsMap);
                    const orderItems = Array.isArray(ord.items) ? ord.items : [];
                    const subject = encodeURIComponent(
                      `Confirm your MakeIt order ${ord.order_number} before Friday stitching`,
                    );
                    const body = encodeURIComponent(
                      `Hi ${ord.customer_name},\n\nPlease reply "Confirmed" to approve order ${ord.order_number} (${formatNPR(ord.total_npr)}) for ${ord.delivery_window}.\n\nMakeIt Studio Kathmandu`,
                    );
                    return (
                      <li key={ord.id} className="p-5 sm:p-6 space-y-4">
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
                            </div>
                            <p className="text-sm font-semibold text-black mt-1">
                              {ord.customer_name} ({ord.customer_email})
                            </p>
                            <p className="text-xs text-[#4B4F56] tnum">
                              {ord.phone}, {ord.address} | {ord.payment_method} |{' '}
                              {ord.delivery_window}
                            </p>
                          </div>

                          <div className="flex flex-col items-end gap-1.5">
                            <p className="font-display text-xl font-extrabold text-black tnum">
                              {formatNPR(ord.total_npr)}
                            </p>
                            {updatingOrderId === ord.id && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F4BFF]">
                                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                <span>Updating...</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Interactive Status Checklist (Syncs Live to Customer Order Tracker) */}
                        <div className="p-3.5 rounded-md bg-[#F7F7F5] border border-[#D4D7D1] space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-black">
                              Production progress checklist
                            </span>
                            <span className="text-[11px] text-[#4B4F56]">
                              Customer sees:{' '}
                              <span className="font-semibold text-black">
                                {statusMeta.customerText}
                              </span>
                            </span>
                          </div>
                          <div
                            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                            role="group"
                            aria-label={`Order progress ticks for ${ord.order_number}`}
                          >
                            {ORDER_STATUS_OPTIONS.map((opt, idx) => {
                              const currentIdx = ORDER_STATUS_OPTIONS.findIndex(
                                (s) => s.id === ord.status,
                              );
                              const isCurrent = ord.status === opt.id;
                              const isPassed = currentIdx >= idx;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  role="checkbox"
                                  aria-checked={isPassed}
                                  disabled={updatingOrderId === ord.id}
                                  onClick={() => handleStatusChange(ord.id, opt.id)}
                                  className={`px-3 py-2 rounded border text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                                    isCurrent
                                      ? opt.activeBtn
                                      : isPassed
                                      ? 'border-[#0D7A4F]/50 bg-[#0D7A4F]/10 text-[#0D7A4F]'
                                      : 'border-[#D4D7D1] bg-white text-[#4B4F56] hover:border-black hover:text-black'
                                  }`}
                                >
                                  <span
                                    className={`w-4 h-4 rounded-xs border inline-flex items-center justify-center shrink-0 ${
                                      isCurrent
                                        ? 'border-current bg-white/20'
                                        : isPassed
                                        ? 'border-[#0D7A4F] bg-[#0D7A4F] text-white'
                                        : 'border-[#B5BAB1] bg-white'
                                    }`}
                                    aria-hidden="true"
                                  >
                                    {isPassed && <Check className="w-3 h-3 stroke-[3]" />}
                                  </span>
                                  <span>{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Ordered Garments Summary */}
                        {orderItems.length > 0 && (
                          <div className="rounded-md border border-[#D4D7D1] bg-white p-3.5 space-y-2">
                            <p className="text-xs font-bold text-black">
                              Ordered garments ({orderItems.length})
                            </p>
                            <ul className="divide-y divide-[#EAECE8] text-xs">
                              {orderItems.map((it, idx) => {
                                const slots = Array.isArray(it.embroiderySlots)
                                  ? it.embroiderySlots
                                  : [];
                                const slotSummary =
                                  slots.length > 0
                                    ? slots
                                        .map(
                                          (s) =>
                                            `${s.placementName || s.placementId}: ${s.designName || s.designId} (${s.designId})`,
                                        )
                                        .join(' · ')
                                    : it.designName
                                    ? `${it.placementName || 'Placement'}: ${it.designName}`
                                    : 'Plain blank';
                                return (
                                  <li
                                    key={it.cartKey || `${ord.id}-item-${idx}`}
                                    className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-semibold text-black">
                                        {it.quantity || 1}× {it.garmentName || 'Garment'} ({it.colorName || it.colorId}, Size {it.size})
                                      </p>
                                      <p className="text-[#4B4F56]">{slotSummary}</p>
                                    </div>
                                    {it.unitPrice != null && (
                                      <span className="font-semibold text-black tnum shrink-0">
                                        {formatNPR((it.unitPrice || 0) * (it.quantity || 1))}
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        {/* Direct Machine-File Downloads for Catalog / Ready-Made Stitches */}
                        {catalogDesignIds.length > 0 && (
                          <div className="rounded-md border border-[#D4D7D1] bg-[#F7F7F5] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-bold text-black">
                                Machine embroidery files for this order ({catalogDesignIds.length})
                              </p>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0D7A4F]/15 text-[#0D7A4F] text-[11px] font-semibold">
                                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                                <span>pyembroidery validated</span>
                              </span>
                            </div>
                            <div className="space-y-2.5">
                              {catalogDesignIds.map((cid) => {
                                const cd = catalogDesignsMap[cid];
                                if (!cd) return null;
                                const fmts = Array.isArray(cd.availableFormats)
                                  ? cd.availableFormats
                                  : [];
                                return (
                                  <div
                                    key={cid}
                                    className="p-3 rounded border border-[#D4D7D1] bg-white flex flex-wrap items-center justify-between gap-3"
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      <div className="w-12 h-12 rounded bg-[#141517] p-1.5 flex items-center justify-center shrink-0">
                                        {cd.assetUrl ? (
                                          <img
                                            src={cd.assetUrl}
                                            alt={cd.name}
                                            className="max-h-full max-w-full object-contain"
                                          />
                                        ) : (
                                          <FileCode2
                                            className="w-5 h-5 text-[#9DA3AE]"
                                            aria-hidden="true"
                                          />
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <p className="text-sm font-bold text-black truncate">
                                          {cd.name}{' '}
                                          <span className="text-xs font-normal text-[#4B4F56] tnum">
                                            ({cd.id})
                                          </span>
                                        </p>
                                        <p className="text-xs text-[#4B4F56] tnum">
                                          {Number(cd.stitchCount || 0).toLocaleString()} stitches
                                          {cd.widthMm && cd.heightMm
                                            ? ` · ${Math.round(cd.widthMm)}×${Math.round(cd.heightMm)} mm`
                                            : ''}
                                        </p>
                                      </div>
                                    </div>

                                    {fmts.length > 0 ? (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {fmts.map((fmt) => {
                                          const dlKey = `${cd.id}:${fmt}`;
                                          return (
                                            <button
                                              key={fmt}
                                              type="button"
                                              disabled={downloadingCatalogKey === dlKey}
                                              onClick={() =>
                                                handleDownloadCatalogMachineFile(cd, fmt)
                                              }
                                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-black text-white hover:bg-[#1F4BFF] text-xs font-semibold uppercase transition-colors cursor-pointer disabled:opacity-50"
                                            >
                                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                              <span>.{fmt}</span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <span className="text-xs text-[#4B4F56]">
                                        No machine files attached
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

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
                                    {d.original_filename}{' '}
                                    <span className="text-xs font-normal text-[#4B4F56] tnum">
                                      ({d.id})
                                    </span>
                                  </p>
                                  <p className="text-xs text-[#4B4F56] tnum">
                                    {(meta.stitch_count || 0).toLocaleString()} stitches,{' '}
                                    {meta.width_mm} x {meta.height_mm} mm, {meta.thread_count || 0}{' '}
                                    threads
                                  </p>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                                    isValid
                                      ? 'bg-[#0D7A4F]/15 text-[#0D7A4F]'
                                      : 'bg-[#FEF2F2] text-[#991B1B]'
                                  }`}
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{isValid ? 'pyembroidery validated' : 'Blocked'}</span>
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                {[
                                  { label: 'Original', src: previews.original, bg: 'bg-white' },
                                  {
                                    label: 'Transparent PNG',
                                    src: previews.edited || previews.transparent,
                                    bg: 'bg-[#1D1F24]',
                                  },
                                  {
                                    label: 'Stitch simulation',
                                    src: previews.stitch_preview,
                                    bg: 'bg-[#141517]',
                                  },
                                ].map((box) => (
                                  <div
                                    key={box.label}
                                    className="rounded border border-[#D4D7D1] bg-white overflow-hidden"
                                  >
                                    <div
                                      className={`h-24 p-2 flex items-center justify-center ${box.bg}`}
                                    >
                                      {box.src ? (
                                        <img
                                          src={box.src}
                                          alt={box.label}
                                          className="max-h-full max-w-full object-contain"
                                        />
                                      ) : (
                                        <span className="text-[11px] text-[#94A3B8]">N/A</span>
                                      )}
                                    </div>
                                    <p className="px-2.5 py-1 text-[11px] font-semibold text-[#4B4F56] border-t border-[#EAECE8]">
                                      {box.label}
                                    </p>
                                  </div>
                                ))}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={downloadingKey === `${did}:original`}
                                  onClick={() =>
                                    handleDownloadAsset(
                                      did,
                                      'original',
                                      `${did}_original_${d.original_filename}`,
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-black hover:border-black cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Original</span>
                                </button>
                                {!d.is_svg && (previews.edited || previews.transparent) && (
                                  <button
                                    type="button"
                                    disabled={downloadingKey === `${did}:transparent`}
                                    onClick={() =>
                                      handleDownloadAsset(
                                        did,
                                        previews.edited ? 'edited' : 'transparent',
                                        `${did}_transparent.png`,
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-black hover:border-black cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Transparent PNG</span>
                                  </button>
                                )}
                                {EXPORT_FORMATS.map((fmt) => {
                                  const ok = Boolean(
                                    isValid &&
                                      val.formats?.[fmt]?.valid &&
                                      (d.available_formats || []).includes(fmt),
                                  );
                                  return (
                                    <button
                                      key={fmt}
                                      type="button"
                                      disabled={!ok || downloadingKey === `${did}:${fmt}`}
                                      onClick={() =>
                                        handleDownloadAsset(did, fmt, `${did}.${fmt}`)
                                      }
                                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold ${
                                        ok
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

                        <a
                          href={`mailto:${ord.customer_email}?subject=${subject}&body=${body}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1F4BFF] text-white text-xs font-semibold hover:bg-[#1438CC]"
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Email {ord.customer_email}</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}

        {activeTab === 'pricing' && (
          <section className="max-w-4xl mx-auto rounded-md bg-white border border-[#D4D7D1] p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#EAECE8]">
              <div>
                <h2 className="font-display text-2xl font-extrabold text-black">
                  Dynamic embroidery pricing & settings
                </h2>
                <p className="mt-1 text-sm text-[#4B4F56]">
                  All changes persist directly to SQLite and update customer quotes across the
                  storefront immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetStoreSettings();
                  setPricingDraft({ ...DEFAULT_DYNAMIC_PRICING });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#D4D7D1] text-xs font-semibold text-black hover:border-black cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset defaults</span>
              </button>
            </div>

            <form onSubmit={handleSavePricing} noValidate className="mt-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="p-tee" className="block text-xs font-semibold text-black mb-1.5">
                    Oversized T-shirt base price (NPR)
                  </label>
                  <input
                    id="p-tee"
                    type="number"
                    min={100}
                    step={1}
                    value={pricingDraft.tshirt_base_price}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, tshirt_base_price: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded border border-[#D4D7D1] text-sm tnum"
                  />
                </div>
                <div>
                  <label
                    htmlFor="p-hoodie"
                    className="block text-xs font-semibold text-black mb-1.5"
                  >
                    Heavyweight Hoodie base price (NPR)
                  </label>
                  <input
                    id="p-hoodie"
                    type="number"
                    min={100}
                    step={1}
                    value={pricingDraft.hoodie_base_price}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, hoodie_base_price: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded border border-[#D4D7D1] text-sm tnum"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="p-1k" className="block text-xs font-semibold text-black mb-1.5">
                    Per 1,000 stitches rate (NPR)
                  </label>
                  <input
                    id="p-1k"
                    type="number"
                    min={0}
                    step={1}
                    value={pricingDraft.per_1000_stitches_rate}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, per_1000_stitches_rate: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded border border-[#D4D7D1] text-sm tnum"
                  />
                </div>
                <div>
                  <label htmlFor="p-col" className="block text-xs font-semibold text-black mb-1.5">
                    Per thread color fee (NPR)
                  </label>
                  <input
                    id="p-col"
                    type="number"
                    min={0}
                    step={1}
                    value={pricingDraft.per_thread_color_fee}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, per_thread_color_fee: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded border border-[#D4D7D1] text-sm tnum"
                  />
                </div>
                <div>
                  <label
                    htmlFor="p-setup"
                    className="block text-xs font-semibold text-black mb-1.5"
                  >
                    Setup & digitization fee (NPR)
                  </label>
                  <input
                    id="p-setup"
                    type="number"
                    min={0}
                    step={1}
                    value={pricingDraft.setup_customization_fee}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, setup_customization_fee: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded border border-[#D4D7D1] text-sm tnum"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded bg-[#F7F7F5] border border-[#D4D7D1]">
                <label className="text-xs font-semibold text-black">
                  Small tier fee (up to {pricingDraft.size_tier_small_max_mm} mm)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={pricingDraft.size_tier_small_fee}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, size_tier_small_fee: e.target.value }))
                    }
                    className="mt-1 w-full px-2.5 py-2 rounded border border-[#D4D7D1] bg-white text-sm tnum"
                  />
                </label>
                <label className="text-xs font-semibold text-black">
                  Medium tier fee (up to {pricingDraft.size_tier_medium_max_mm} mm)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={pricingDraft.size_tier_medium_fee}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, size_tier_medium_fee: e.target.value }))
                    }
                    className="mt-1 w-full px-2.5 py-2 rounded border border-[#D4D7D1] bg-white text-sm tnum"
                  />
                </label>
                <label className="text-xs font-semibold text-black">
                  Large tier fee (&gt; {pricingDraft.size_tier_medium_max_mm} mm)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={pricingDraft.size_tier_large_fee}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, size_tier_large_fee: e.target.value }))
                    }
                    className="mt-1 w-full px-2.5 py-2 rounded border border-[#D4D7D1] bg-white text-sm tnum"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="p-del" className="block text-xs font-semibold text-black mb-1.5">
                    Delivery fee (NPR)
                  </label>
                  <input
                    id="p-del"
                    type="number"
                    min={0}
                    step={1}
                    value={pricingDraft.delivery_fee}
                    onChange={(e) =>
                      setPricingDraft((p) => ({ ...p, delivery_fee: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded border border-[#D4D7D1] text-sm tnum"
                  />
                </div>
                <div>
                  <label htmlFor="p-free" className="block text-xs font-semibold text-black mb-1.5">
                    Free delivery above (NPR)
                  </label>
                  <input
                    id="p-free"
                    type="number"
                    min={0}
                    step={1}
                    value={pricingDraft.free_delivery_threshold}
                    onChange={(e) =>
                      setPricingDraft((p) => ({
                        ...p,
                        free_delivery_threshold: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 rounded border border-[#D4D7D1] text-sm tnum"
                  />
                </div>
              </div>

              {settingsError && (
                <p role="alert" className="text-xs font-medium text-[#DC2626]">
                  {settingsError}
                </p>
              )}

              <div className="pt-3 border-t border-[#EAECE8] flex justify-end">
                <button
                  type="submit"
                  disabled={pricingSaving}
                  className="px-6 py-3 rounded-full bg-black text-white text-sm font-semibold hover:bg-[#1F4BFF] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
                >
                  {pricingSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{pricingSaving ? 'Saving...' : 'Save live pricing'}</span>
                </button>
              </div>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
