import { useState, useMemo, useRef } from 'react';
import {
  Plus,
  Save,
  Pencil,
  Trash2,
  RotateCcw,
  Search,
  Upload,
  Loader2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  COLORS,
  getColorById,
  computeMultiSlotPrice,
  formatNPR,
} from '../data/garments';
import { PLACEMENT_LAYOUT } from './GarmentPreview';
import { EmbroideryArtwork } from './EmbroideryArtwork';
import { VisualDesignPicker } from './VisualDesignPicker';

const GARMENT_OPTIONS = [
  { id: 'hoodie', label: 'Heavyweight Hoodie' },
  { id: 'tshirt', label: 'Oversized T-Shirt' },
  { id: 'jersey', label: 'Matchday Football Jersey' },
];

export function AdminPremadeTab({ manageableDesigns, onAuthExpired }) {
  const {
    allPremadeProducts,
    customPremadeProducts,
    removedPremadeIds,
    storeSettings,
    resolveDesign,
    createPremadeOnBackend,
    updatePremadeOnBackend,
    deletePremadeOnBackend,
    restorePremadeOnBackend,
    showToast,
  } = useStore();

  // Form state
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [garmentId, setGarmentId] = useState('hoodie');
  const [colorId, setColorId] = useState('black');
  const [defaultView, setDefaultView] = useState('front');
  const [previewSide, setPreviewSide] = useState('front');
  const [tag, setTag] = useState('New drop');
  const [subtitle, setSubtitle] = useState('');
  const [leftChestId, setLeftChestId] = useState('MI-KR-01');
  const [centerChestId, setCenterChestId] = useState('');
  const [backPrintId, setBackPrintId] = useState('');
  const [priceOverride, setPriceOverride] = useState('');
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [clearPhoto, setClearPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // List filter state
  const [search, setSearch] = useState('');
  const [filterScope, setFilterScope] = useState('all'); // 'all' | 'hoodie' | 'tshirt' | 'custom'
  const [deletingId, setDeletingId] = useState('');

  const fileInputRef = useRef(null);
  const formPanelRef = useRef(null);

  const hoodieCount = useMemo(
    () => allPremadeProducts.filter((p) => p.garmentId === 'hoodie').length,
    [allPremadeProducts],
  );
  const tshirtCount = useMemo(
    () => allPremadeProducts.filter((p) => p.garmentId === 'tshirt').length,
    [allPremadeProducts],
  );
  const jerseyCount = useMemo(
    () => allPremadeProducts.filter((p) => p.garmentId === 'jersey').length,
    [allPremadeProducts],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPremadeProducts.filter((p) => {
      if (filterScope === 'hoodie' && p.garmentId !== 'hoodie') return false;
      if (filterScope === 'tshirt' && p.garmentId !== 'tshirt') return false;
      if (filterScope === 'jersey' && p.garmentId !== 'jersey') return false;
      if (filterScope === 'custom' && !p.isCustom) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.tag || '').toLowerCase().includes(q) ||
        (p.subtitle || '').toLowerCase().includes(q)
      );
    });
  }, [allPremadeProducts, search, filterScope]);

  const draftSlotDesigns = useMemo(
    () => ({
      'left-chest': leftChestId || null,
      'center-chest': centerChestId || null,
      'back-print': backPrintId || null,
    }),
    [leftChestId, centerChestId, backPrintId],
  );

  const previewColor = getColorById(colorId);
  const previewPrice = useMemo(() => {
    const customNum = Number(priceOverride);
    if (priceOverride.trim() && Number.isFinite(customNum) && customNum >= 100) {
      return Math.round(customNum);
    }
    return computeMultiSlotPrice(garmentId, draftSlotDesigns, storeSettings);
  }, [priceOverride, garmentId, draftSlotDesigns, storeSettings]);

  const previewSlots = useMemo(() => {
    const layoutMap = PLACEMENT_LAYOUT[garmentId] || PLACEMENT_LAYOUT.hoodie;
    return ['left-chest', 'center-chest', 'back-print']
      .map((slotId) => {
        const dId = draftSlotDesigns[slotId];
        if (!dId) return null;
        const design = resolveDesign(dId);
        const box = layoutMap[slotId];
        if (!design || !box || box.view !== previewSide) return null;
        return { slotId, design, box };
      })
      .filter(Boolean);
  }, [garmentId, draftSlotDesigns, resolveDesign, previewSide]);

  const activePhotoPreview = clearPhoto
    ? ''
    : localPreviewUrl || photoUrlInput.trim();

  const resetForm = () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setEditingId(null);
    setName('');
    setGarmentId('hoodie');
    setColorId('black');
    setDefaultView('front');
    setPreviewSide('front');
    setTag('New drop');
    setSubtitle('');
    setLeftChestId('MI-KR-01');
    setCenterChestId('');
    setBackPrintId('');
    setPriceOverride('');
    setPhotoUrlInput('');
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setClearPhoto(false);
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleStartEdit = (product) => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setEditingId(product.id);
    setName(product.name || '');
    setGarmentId(product.garmentId || 'hoodie');
    setColorId(product.colorId || 'black');
    const view = product.defaultView || 'front';
    setDefaultView(view);
    setPreviewSide(view);
    setTag(product.tag || '');
    setSubtitle(product.subtitle || '');
    setLeftChestId(product.slotDesigns?.['left-chest'] || '');
    setCenterChestId(product.slotDesigns?.['center-chest'] || '');
    setBackPrintId(product.slotDesigns?.['back-print'] || '');
    setPriceOverride(
      product.priceOverrideNpr != null ? String(Math.round(product.priceOverrideNpr)) : '',
    );
    setPhotoUrlInput(product.photoUrl || '');
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setClearPhoto(false);
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    formPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePickPhoto = (file) => {
    if (!file) return;
    setFormError('');
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSelectedFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
    setClearPhoto(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!name.trim() || name.trim().length < 2) {
      setFormError('Enter a product name (at least 2 characters).');
      return;
    }

    if (priceOverride.trim()) {
      const n = Number(priceOverride);
      if (!Number.isFinite(n) || n < 100 || n > 100000) {
        setFormError('Fixed price must be between NPR 100 and NPR 100,000 (or leave blank for auto pricing).');
        return;
      }
    }

    const payload = {
      name: name.trim(),
      garmentId,
      colorId,
      defaultView,
      tag: tag.trim(),
      subtitle: subtitle.trim(),
      slotDesigns: draftSlotDesigns,
      priceOverrideNpr: priceOverride.trim() ? Number(priceOverride) : '',
      photoUrl: clearPhoto ? '' : photoUrlInput.trim(),
      clearPhoto,
      file: selectedFile,
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await updatePremadeOnBackend(editingId, payload);
      } else {
        await createPremadeOnBackend(payload);
      }
      resetForm();
    } catch (err) {
      if (err.status === 401 && onAuthExpired) {
        await onAuthExpired();
      } else {
        setFormError(err.message || 'Could not save ready-made garment.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (product) => {
    setDeletingId(product.id);
    try {
      if (editingId === product.id) resetForm();
      await deletePremadeOnBackend(product.id, product.name);
    } catch (err) {
      if (err.status === 401 && onAuthExpired) {
        await onAuthExpired();
      } else {
        showToast(err.message || `Could not remove "${product.name}".`);
      }
    } finally {
      setDeletingId('');
    }
  };

  return (
    <div className="space-y-7">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
          <p className="text-xs text-[#4B4F56]">Live ready-made drops</p>
          <p className="font-display text-2xl font-extrabold text-black mt-0.5 tnum">
            {allPremadeProducts.length}
          </p>
        </div>
        <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
          <p className="text-xs text-[#4B4F56]">Added by you</p>
          <p className="font-display text-2xl font-extrabold text-[#1F4BFF] mt-0.5 tnum">
            {customPremadeProducts.length}
          </p>
        </div>
        <div className="p-4 rounded-md bg-white border border-[#D4D7D1]">
          <p className="text-xs text-[#4B4F56]">Hoodies / T-shirts</p>
          <p className="font-display text-2xl font-extrabold text-[#0D7A4F] mt-0.5 tnum">
            {hoodieCount} / {tshirtCount}
          </p>
        </div>
        <div className="p-4 rounded-md bg-white border border-[#D4D7D1] flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-[#4B4F56]">Removed defaults</p>
            <p className="font-display text-2xl font-extrabold text-black mt-0.5 tnum">
              {removedPremadeIds.length}
            </p>
          </div>
          {removedPremadeIds.length > 0 && (
            <button
              type="button"
              onClick={() => restorePremadeOnBackend(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-black text-xs font-semibold text-black hover:bg-black hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restore</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* LEFT 5 COLS: Add / Edit Ready-Made Garment */}
        <section
          ref={formPanelRef}
          className={`lg:col-span-5 rounded-md bg-white border p-5 sm:p-6 ${
            editingId ? 'border-[#1F4BFF] ring-1 ring-[#1F4BFF]' : 'border-[#D4D7D1]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-extrabold text-black">
                {editingId ? `Edit ready-made (${editingId})` : 'Add ready-made hoodie or tee'}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#4B4F56]">
                Combine a blank garment with any vault embroidery — or upload your own product photo — and publish straight to Ready-made drops.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-2.5 py-1 rounded border border-[#D4D7D1] text-xs font-semibold text-[#4B4F56] hover:text-black hover:border-black cursor-pointer shrink-0"
              >
                Cancel
              </button>
            )}
          </div>

          {/* Live Garment Preview */}
          <div className="mt-4 relative rounded-md bg-[#EAECE8] fabric-weave border border-[#D4D7D1] p-4 flex items-center justify-center aspect-[5/4] overflow-hidden">
            {tag.trim() && (
              <span className="absolute top-2.5 left-2.5 z-10 px-2.5 py-0.5 rounded-full bg-white/95 border border-[#D4D7D1] text-[11px] font-semibold text-black">
                {tag.trim()}
              </span>
            )}
            <span className="absolute bottom-2.5 left-2.5 z-10 px-2.5 py-0.5 rounded bg-black/85 text-white text-xs font-bold tnum">
              {formatNPR(previewPrice)}
            </span>

            {!activePhotoPreview && (
              <div className="absolute top-2.5 right-2.5 z-10 inline-flex rounded bg-white/95 border border-[#D4D7D1] p-0.5 text-[11px] font-semibold">
                {['front', 'back'].map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setPreviewSide(side)}
                    className={`px-2 py-0.5 rounded-xs capitalize cursor-pointer ${
                      previewSide === side
                        ? 'bg-black text-white'
                        : 'text-[#4B4F56] hover:text-black'
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
            )}

            {activePhotoPreview ? (
              <img
                src={activePhotoPreview}
                alt={name || 'Ready-made product preview'}
                className="max-h-full max-w-full object-contain rounded"
              />
            ) : (
              <div className="relative w-48 h-48 aspect-square">
                <img
                  src={`/garments/${garmentId}-${previewSide}-${previewColor.id}.webp`}
                  alt={`${garmentId} ${previewSide} preview`}
                  className="w-full h-full object-contain drop-shadow-[0_10px_16px_rgba(0,0,0,0.2)]"
                />
                {previewSlots.map(({ slotId, design, box }) => (
                  <div
                    key={slotId}
                    className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                    style={{
                      top: box.top,
                      left: box.left,
                      width: box.width,
                      aspectRatio: '1 / 1',
                    }}
                  >
                    <EmbroideryArtwork design={design} onLightFabric={!previewColor.isDark} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
            <div>
              <label htmlFor="pm-name" className="block text-xs font-semibold text-black mb-1.5">
                Product name
              </label>
              <input
                id="pm-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Thamel Midnight Heavy Hoodie"
                className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pm-garment" className="block text-xs font-semibold text-black mb-1.5">
                  Garment type
                </label>
                <select
                  id="pm-garment"
                  value={garmentId}
                  onChange={(e) => setGarmentId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                >
                  {GARMENT_OPTIONS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pm-view" className="block text-xs font-semibold text-black mb-1.5">
                  Default view side
                </label>
                <select
                  id="pm-view"
                  value={defaultView}
                  onChange={(e) => {
                    setDefaultView(e.target.value);
                    setPreviewSide(e.target.value);
                  }}
                  className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                >
                  <option value="front">Front first</option>
                  <option value="back">Back first</option>
                </select>
              </div>
            </div>

            {/* Colorway Swatches */}
            <div>
              <span className="block text-xs font-semibold text-black mb-1.5">
                Blank colorway ({previewColor.name})
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {COLORS.map((c) => {
                  const active = colorId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setColorId(c.id)}
                      className={`px-2.5 py-2 rounded border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        active
                          ? 'border-[#1F4BFF] bg-[#1F4BFF]/10 text-black'
                          : 'border-[#D4D7D1] bg-white text-[#4B4F56] hover:border-black'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/25 shrink-0"
                        style={{ backgroundColor: c.hex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{c.name.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pm-tag" className="block text-xs font-semibold text-black mb-1.5">
                  Badge label (optional)
                </label>
                <input
                  id="pm-tag"
                  type="text"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  placeholder="Bestseller, Limited..."
                  className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pm-price" className="block text-xs font-semibold text-black mb-1.5">
                  Fixed price NPR (optional)
                </label>
                <input
                  id="pm-price"
                  type="number"
                  min={100}
                  max={100000}
                  value={priceOverride}
                  onChange={(e) => setPriceOverride(e.target.value)}
                  placeholder={`Auto (${previewPrice})`}
                  className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black tnum focus:border-black focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pm-subtitle" className="block text-xs font-semibold text-black mb-1.5">
                Short subtitle
              </label>
              <input
                id="pm-subtitle"
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="e.g. Left chest crest + full-back emerald dragon"
                className="w-full px-3 py-2.5 rounded border border-[#D4D7D1] bg-white text-sm text-black focus:border-black focus:outline-none"
              />
            </div>

            {/* 3 Visual Embroidery Slot Pickers with Thumbnails & Search */}
            <div className="p-3.5 rounded-md bg-[#F7F7F5] border border-[#D4D7D1] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-black">Stitched embroidery placements</p>
                <span className="text-[10px] text-[#4B4F56]">Search & preview thumbnails</span>
              </div>

              <VisualDesignPicker
                id="pm-left"
                label="Left chest"
                designs={manageableDesigns}
                value={leftChestId}
                onChange={(nextId) => {
                  setLeftChestId(nextId);
                  if (nextId) setPreviewSide('front');
                }}
              />

              <VisualDesignPicker
                id="pm-center"
                label="Center chest"
                designs={manageableDesigns}
                value={centerChestId}
                onChange={(nextId) => {
                  setCenterChestId(nextId);
                  if (nextId) setPreviewSide('front');
                }}
              />

              <VisualDesignPicker
                id="pm-back"
                label="Back print"
                designs={manageableDesigns}
                value={backPrintId}
                onChange={(nextId) => {
                  setBackPrintId(nextId);
                  if (nextId) setPreviewSide('back');
                }}
              />
            </div>

            {/* Optional Custom Product Photo */}
            <div className="p-3.5 rounded-md bg-[#F7F7F5] border border-[#D4D7D1] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-black">Custom product photo (optional)</p>
                {activePhotoPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
                      setLocalPreviewUrl('');
                      setSelectedFile(null);
                      setPhotoUrlInput('');
                      setClearPhoto(true);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DC2626] hover:underline cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    <span>Use blank preview</span>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#4B4F56]">
                Leave empty to show the automatic Front & Back studio garment mockup with embroidery.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={(e) => handlePickPhoto(e.target.files?.[0])}
                className="sr-only"
                aria-label="Upload custom ready-made garment photo"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2 px-3 rounded border border-dashed border-[#C7CBC3] bg-white text-xs font-semibold text-black hover:border-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#1F4BFF]" aria-hidden="true" />
                <span>{selectedFile ? selectedFile.name : 'Upload ready-made garment photo'}</span>
              </button>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-[#DC2626]">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`w-full py-3 px-5 rounded-full text-white text-sm font-semibold disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer ${
                editingId ? 'bg-[#1F4BFF] hover:bg-[#1438CC]' : 'bg-black hover:bg-[#1F4BFF]'
              }`}
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : editingId ? (
                <Save className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Saving...'
                  : editingId
                  ? 'Save ready-made changes'
                  : 'Add to Ready-made drops'}
              </span>
            </button>
          </form>
        </section>

        {/* RIGHT 7 COLS: Manage & Remove Ready-Made Clothes */}
        <section className="lg:col-span-7 rounded-md bg-white border border-[#D4D7D1] overflow-hidden">
          <div className="p-5 border-b border-[#D4D7D1] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-extrabold text-black">
                  Manage ready-made clothes
                </h2>
                <p className="text-xs text-[#4B4F56] tnum">
                  Showing {filteredProducts.length} of {allPremadeProducts.length} live hoodies & tees
                </p>
              </div>
              <div className="relative w-full sm:w-60">
                <Search
                  className="w-4 h-4 text-[#4B4F56] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ready-made..."
                  aria-label="Search ready-made clothes"
                  className="w-full pl-9 pr-3 py-2 rounded border border-[#D4D7D1] bg-[#F7F7F5] text-sm text-black focus:bg-white focus:border-black focus:outline-none"
                />
              </div>
            </div>

            <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
              {[
                { id: 'all', label: `All (${allPremadeProducts.length})` },
                { id: 'hoodie', label: `Hoodies (${hoodieCount})` },
                { id: 'tshirt', label: `T-shirts (${tshirtCount})` },
                { id: 'jersey', label: `Jerseys (${jerseyCount})` },
                { id: 'custom', label: `Added by you (${customPremadeProducts.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterScope(tab.id)}
                  className={`min-h-[36px] px-3 py-1 rounded text-xs font-semibold transition-colors cursor-pointer tnum whitespace-nowrap shrink-0 ${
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

          {filteredProducts.length > 0 ? (
            <ul className="divide-y divide-[#EAECE8] max-h-[680px] overflow-y-auto vault-scroll">
              {filteredProducts.map((product) => {
                const isDeleting = deletingId === product.id;
                const isBeingEdited = editingId === product.id;
                const c = getColorById(product.colorId);
                const price =
                  product.priceOverrideNpr != null && Number(product.priceOverrideNpr) > 0
                    ? Math.round(Number(product.priceOverrideNpr))
                    : computeMultiSlotPrice(product.garmentId, product.slotDesigns, storeSettings);
                const activeDesignList = ['left-chest', 'center-chest', 'back-print']
                  .map((k) => {
                    const idVal = product.slotDesigns?.[k];
                    if (!idVal) return null;
                    const resolved = resolveDesign(idVal);
                    return resolved ? { slotKey: k, design: resolved } : null;
                  })
                  .filter(Boolean);
                const activeSlotCount = activeDesignList.length;
                const garmentLabel =
                  product.garmentId === 'hoodie'
                    ? 'Hoodie'
                    : product.garmentId === 'jersey'
                    ? 'Jersey'
                    : 'T-Shirt';

                return (
                  <li
                    key={product.id}
                    className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      isBeingEdited ? 'bg-[#1F4BFF]/8' : 'hover:bg-[#F7F7F5]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-14 h-14 rounded bg-[#EAECE8] border border-[#D4D7D1] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                        {product.photoUrl ? (
                          <img
                            src={product.photoUrl}
                            alt={product.name}
                            className="w-full h-full object-cover rounded-xs"
                          />
                        ) : (
                          <img
                            src={`/garments/${product.garmentId}-${product.defaultView || 'front'}-${c.id}.webp`}
                            alt={product.name}
                            className="w-full h-full object-contain"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-sm font-bold text-black truncate">{product.name}</p>
                          {product.isCustom ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#0D7A4F]/15 text-[#0D7A4F] text-[10px] font-semibold">
                              Added
                            </span>
                          ) : product.isEdited ? (
                            <span className="px-2 py-0.5 rounded-full bg-black text-white text-[10px] font-semibold">
                              Edited
                            </span>
                          ) : null}
                          {product.tag && (
                            <span className="px-2 py-0.5 rounded-full bg-[#EAECE8] text-[#4B4F56] text-[10px] font-semibold">
                              {product.tag}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center flex-wrap gap-2 mt-1">
                          <p className="text-xs text-[#4B4F56] tnum">
                            {garmentLabel} · {c.name} ·{' '}
                            <span className="font-semibold text-black">{formatNPR(price)}</span> ·{' '}
                            {activeSlotCount} {activeSlotCount === 1 ? 'stitch' : 'stitches'}
                          </p>
                          {activeDesignList.length > 0 && (
                            <div className="flex items-center gap-1">
                              {activeDesignList.map(({ slotKey, design: d }) => (
                                <span
                                  key={slotKey}
                                  title={`${slotKey.replace('-', ' ')}: ${d.name}`}
                                  className="w-6 h-6 rounded-xs bg-[#14171F] border border-black/20 p-0.5 inline-flex items-center justify-center shrink-0 overflow-hidden"
                                >
                                  <EmbroideryArtwork design={d} withRelief={false} />
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 sm:self-center">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(product)}
                        aria-label={`Edit ${product.name}`}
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
                        onClick={() => handleDelete(product)}
                        aria-label={`Remove ${product.name}`}
                        className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded border border-[#D4D7D1] bg-white text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626] hover:text-white hover:border-[#DC2626] disabled:opacity-50 cursor-pointer"
                      >
                        {isDeleting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{isDeleting ? 'Removing...' : 'Remove'}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-black">No ready-made clothes found</p>
              <p className="mt-1 text-xs text-[#4B4F56]">
                Add a new hoodie or T-shirt on the left, or restore deleted defaults above.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
