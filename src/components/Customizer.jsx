import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  ZoomIn,
  ZoomOut,
  Ruler,
  Check,
  ShoppingBag,
  Upload,
  Plus,
  X,
  Sparkles,
  ArrowDown,
  ArrowUp,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  COLORS,
  SIZES,
  MAX_EMBROIDERY_SLOTS,
  formatNPR,
} from '../data/garments';
import { DESIGN_CATEGORIES } from '../data/designs';
import { getBatchStatus } from '../utils/batchSchedule';
import { GarmentPreview } from './GarmentPreview';
import { EmbroideryArtwork } from './EmbroideryArtwork';
import { AiEmbroideryStudio } from './AiEmbroideryStudio';

export function Customizer() {
  const {
    theme,
    garmentId,
    setGarmentId,
    colorId,
    setColorId,
    size,
    setSize,
    liveGarmentList,
    livePlacements,
    slotDesigns,
    activeSlot,
    selectPlacementSlot,
    togglePlacementSlot,
    activeEmbroiderySlots,
    designId,
    setDesignId,
    allDesigns,
    resolveDesign,
    addCustomDesign,
    currentGarment,
    currentColor,
    currentPlacement,
    currentPrice,
    unapprovedAiSlot,
    addCurrentToCart,
    showToast,
  } = useStore();

  const [viewMode, setViewMode] = useState('both'); // 'both' | 'front' | 'back'
  const [zoomed, setZoomed] = useState(false);
  const [artworkMode, setArtworkMode] = useState('vault'); // 'vault' | 'ai-upload'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [pickerFlash, setPickerFlash] = useState(false);
  const [stageFlash, setStageFlash] = useState(false);
  const fileInputRef = useRef(null);
  const previewStageRef = useRef(null);
  const designPickerRef = useRef(null);
  const flashTimerRef = useRef(null);

  const batch = useMemo(() => getBatchStatus(), []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const jumpToDesignPicker = (placementId, shouldToggleEnable = false) => {
    if (shouldToggleEnable) {
      togglePlacementSlot(placementId);
    } else {
      selectPlacementSlot(placementId);
    }
    setPickerFlash(true);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setPickerFlash(false), 1400);
    window.requestAnimationFrame(() => {
      designPickerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleConfirmAndViewPreview = () => {
    const activeAssigned = slotDesigns[currentPlacement.id]
      ? resolveDesign(slotDesigns[currentPlacement.id])
      : resolveDesign(designId);
    setStageFlash(true);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setStageFlash(false), 1400);
    previewStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (activeAssigned) {
      showToast(`Confirmed ${activeAssigned.name} on ${currentPlacement.name.toLowerCase()}`);
    }
  };

  // If user is in single-side view (front or back), auto-flip when switching slot; keep 'both' open if selected
  useEffect(() => {
    setViewMode((prev) => (prev === 'both' ? 'both' : currentPlacement.view));
  }, [currentPlacement.view]);

  const handleFocusSide = (side) => {
    if (side === 'back') {
      selectPlacementSlot('back-print');
    } else if (activeSlot === 'back-print') {
      selectPlacementSlot(slotDesigns['left-chest'] ? 'left-chest' : 'center-chest');
    }
  };

  const handleUploadSample = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        addCustomDesign({
          name: cleanName || 'Custom embroidery',
          assetUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const filteredDesigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allDesigns.filter((d) => {
      if (selectedCategory !== 'All' && d.category !== selectedCategory) {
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
  }, [allDesigns, searchQuery, selectedCategory]);

  const categoryCounts = useMemo(() => {
    const counts = { All: allDesigns.length };
    for (const d of allDesigns) {
      counts[d.category] = (counts[d.category] || 0) + 1;
    }
    return counts;
  }, [allDesigns]);

  const visibleInlineDesigns = filteredDesigns;
  const activeSlotDesign = slotDesigns[currentPlacement.id]
    ? resolveDesign(slotDesigns[currentPlacement.id])
    : resolveDesign(designId);

  const frontSlotCount = activeEmbroiderySlots.filter((s) => s.placement.view === 'front').length;
  const backSlotCount = activeEmbroiderySlots.filter((s) => s.placement.view === 'back').length;

  return (
    <section
      id="customize"
      aria-labelledby="customizer-heading"
      className="border-b border-[#D4D7D1] dark:border-[#282C36] bg-[#F7F7F5] dark:bg-[#0A0B0E] transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2
              id="customizer-heading"
              className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-black dark:text-[#F5F6F3]"
            >
              Build your custom piece
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B4F56] dark:text-[#A0A6B2] max-w-[60ch]">
              Choose your blank, color, and size, then combine up to {MAX_EMBROIDERY_SLOTS} stitched
              designs (left chest logo, center chest, and full back) on one garment.
            </p>
          </div>
          <a
            href="#fit-visualizer"
            className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2 rounded border border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#191C23] text-sm font-semibold text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3] transition-colors"
          >
            <Ruler className="w-4 h-4 text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
            <span>Check my fit in 3D</span>
          </a>
        </div>

        {/* 12-Col Workbench Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT 7 COLS: Sticky Concrete Studio Stage */}
          <div
            id="customize-stage"
            ref={previewStageRef}
            className="lg:col-span-7 lg:sticky lg:top-20 scroll-mt-24"
          >
            <div
              className={`rounded-md bg-[#EAECE8] dark:bg-[#222630] border fabric-weave overflow-hidden transition-shadow duration-300 ${
                stageFlash
                  ? 'border-[#1F4BFF] ring-2 ring-[#1F4BFF]'
                  : 'border-[#D4D7D1] dark:border-[#282C36]'
              }`}
            >
              {/* Top Stage Controls */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#D4D7D1] dark:border-[#2D323E] flex flex-wrap items-center justify-between gap-3 bg-[#EAECE8]/90 dark:bg-[#14161B]/95">
                <div
                  className="inline-flex rounded bg-[#F7F7F5] dark:bg-[#0E1015] border border-[#D4D7D1] dark:border-[#282C36] p-0.5"
                  role="group"
                  aria-label="Garment view mode"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setZoomed(false);
                      setViewMode('both');
                    }}
                    aria-pressed={viewMode === 'both' && !zoomed}
                    className={`px-3 py-1.5 rounded-xs text-xs font-semibold transition-colors cursor-pointer ${
                      viewMode === 'both' && !zoomed
                        ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                        : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
                    }`}
                  >
                    Front & Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('front')}
                    aria-pressed={viewMode === 'front'}
                    className={`px-3 py-1.5 rounded-xs text-xs font-semibold transition-colors cursor-pointer tnum ${
                      viewMode === 'front'
                        ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                        : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
                    }`}
                  >
                    Front ({frontSlotCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('back')}
                    aria-pressed={viewMode === 'back'}
                    className={`px-3 py-1.5 rounded-xs text-xs font-semibold transition-colors cursor-pointer tnum ${
                      viewMode === 'back'
                        ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                        : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
                    }`}
                  >
                    Back ({backSlotCount})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-pressed={zoomed}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#F7F7F5] dark:bg-[#191C23] border border-[#D4D7D1] dark:border-[#2D323E] text-xs font-semibold text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3] transition-colors cursor-pointer"
                >
                  {zoomed ? (
                    <>
                      <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Full garment</span>
                    </>
                  ) : (
                    <>
                      <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Inspect {currentPlacement.name.toLowerCase()}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Garment Canvas */}
              <div className="px-3 sm:px-6 py-3 sm:py-5">
                <GarmentPreview
                  garmentId={garmentId}
                  color={currentColor}
                  activeEmbroiderySlots={activeEmbroiderySlots}
                  activeSlot={activeSlot}
                  viewMode={viewMode}
                  onChangeViewMode={setViewMode}
                  onFocusSide={handleFocusSide}
                  zoomed={zoomed}
                />
              </div>

              {/* Bottom Live Configuration Spec Bar */}
              <div className="px-4 sm:px-5 py-3.5 border-t border-[#D4D7D1] dark:border-[#282C36] bg-[#F7F7F5] dark:bg-[#14161B] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                  <div>
                    <span className="text-[#4B4F56] dark:text-[#A0A6B2] block">Blank</span>
                    <span className="font-semibold text-black dark:text-[#F5F6F3]">
                      {currentGarment.shortName} ({size}), {currentColor.name}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#4B4F56] dark:text-[#A0A6B2] block">
                      Active stitches ({activeEmbroiderySlots.length} of {MAX_EMBROIDERY_SLOTS} max)
                    </span>
                    <span className="font-semibold text-black dark:text-[#F5F6F3]">
                      {activeEmbroiderySlots.length > 0
                        ? activeEmbroiderySlots
                            .map((s) => `${s.placement.name}: ${s.design.name}`)
                            .join(' / ')
                        : 'Plain blank (no embroidery)'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS: Sequential 4-Step Controls */}
          <div className="lg:col-span-5 space-y-7">
            {/* Step 1: Garment Type */}
            <div className="pb-6 border-b border-[#D4D7D1] dark:border-[#282C36]">
              <div className="flex items-baseline justify-between mb-3">
                <h3 className="font-display text-lg font-bold text-black dark:text-[#F5F6F3]">
                  1. Garment blank
                </h3>
                <span className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">{currentGarment.fabric}</span>
              </div>

              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Garment type">
                {liveGarmentList.map((g) => {
                  const active = g.id === garmentId;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setGarmentId(g.id)}
                      className={`p-3.5 rounded text-left border transition-colors cursor-pointer ${
                        active
                          ? 'border-black dark:border-[#F5F6F3] bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                          : 'border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3]'
                      }`}
                    >
                      <span className="block font-semibold text-sm">{g.name}</span>
                      <span
                        className={`block text-xs mt-1 tnum ${
                          active
                            ? 'text-[#D4D7D1] dark:text-[#4B4F56]'
                            : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                        }`}
                      >
                        From {formatNPR(g.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Color & Size */}
            <div className="pb-6 border-b border-[#D4D7D1] dark:border-[#282C36] space-y-5">
              <div>
                <div className="flex items-baseline justify-between mb-3">
                  <h3 className="font-display text-lg font-bold text-black dark:text-[#F5F6F3]">
                    2. Color and size
                  </h3>
                  <span className="text-xs font-medium text-[#4B4F56] dark:text-[#A0A6B2]">
                    {currentColor.name}
                  </span>
                </div>

                {/* Color Swatches */}
                <div className="flex flex-wrap items-center gap-3" role="radiogroup" aria-label="Garment color">
                  {COLORS.map((c) => {
                    const active = c.id === colorId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={c.name}
                        onClick={() => setColorId(c.id)}
                        className={`group flex items-center gap-2 pr-3 pl-1.5 py-1.5 rounded-full border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1F4BFF] bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3]'
                            : 'border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#191C23] text-[#4B4F56] dark:text-[#A0A6B2] hover:border-black dark:hover:border-[#F5F6F3]'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-full border border-black/20 dark:border-white/25 flex items-center justify-center shrink-0"
                          style={{ backgroundColor: c.hex }}
                        >
                          {active && (
                            <Check
                              className={`w-3.5 h-3.5 ${c.isDark ? 'text-white' : 'text-black'}`}
                              strokeWidth={3}
                            />
                          )}
                        </span>
                        <span className="text-xs font-semibold">{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Size Picker + Check My Fit link */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-sm font-semibold text-black dark:text-[#F5F6F3]">Size</span>
                  <a
                    href="#fit-visualizer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F4BFF] dark:text-[#608CFF] hover:underline"
                  >
                    <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Check my fit</span>
                  </a>
                </div>

                <div className="grid grid-cols-4 gap-2.5" role="radiogroup" aria-label="Garment size">
                  {SIZES.map((sz) => {
                    const active = sz === size;
                    const dims = currentGarment.sizeChart[sz];
                    return (
                      <button
                        key={sz}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSize(sz)}
                        className={`py-2.5 px-2 rounded border text-center transition-colors cursor-pointer ${
                          active
                            ? 'border-black dark:border-[#F5F6F3] bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                            : 'border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3]'
                        }`}
                      >
                        <span className="block text-sm font-bold">{sz}</span>
                        <span
                          className={`block text-[11px] tnum ${
                            active
                              ? 'text-[#D4D7D1] dark:text-[#4B4F56]'
                              : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                          }`}
                        >
                          {dims.chestCm} cm
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Step 3: Multi-Placement Slots (Max 3 Designs per Garment) */}
            <div className="pb-6 border-b border-[#D4D7D1] dark:border-[#282C36]">
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <h3 className="font-display text-lg font-bold text-black dark:text-[#F5F6F3]">
                  3. Embroidery placements
                </h3>
                <span className="text-xs font-semibold text-[#1F4BFF] dark:text-[#608CFF] tnum">
                  {activeEmbroiderySlots.length} of {MAX_EMBROIDERY_SLOTS} max active
                </span>
              </div>
              <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2] mb-3.5">
                Tap any placement to jump straight to the design picker, then confirm to jump back to your live garment view.
              </p>

              <div className="space-y-2.5">
                {livePlacements.map((p) => {
                  const assignedId = slotDesigns[p.id];
                  const isEnabled = Boolean(assignedId);
                  const isEditing = activeSlot === p.id && isEnabled;
                  const assignedDesign = isEnabled ? resolveDesign(assignedId) : null;

                  return (
                    <div
                      key={p.id}
                      className={`rounded border transition-colors flex items-center justify-between gap-3 p-3 ${
                        isEditing
                          ? 'border-[#1F4BFF] bg-white dark:bg-[#191C23] ring-1 ring-[#1F4BFF]'
                          : isEnabled
                          ? 'border-black dark:border-[#525A6C] bg-white dark:bg-[#191C23]'
                          : 'border-[#D4D7D1] dark:border-[#282C36] bg-[#F7F7F5] dark:bg-[#14161B]'
                      }`}
                    >
                      {/* Main clickable slot area: selects placement & scrolls directly to design picker */}
                      <button
                        type="button"
                        onClick={() => jumpToDesignPicker(p.id, false)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <div
                          className={`w-11 h-11 rounded shrink-0 flex items-center justify-center p-1.5 border ${
                            isEnabled
                              ? 'bg-[#141517] border-black/10 dark:border-white/15'
                              : 'bg-[#EAECE8] dark:bg-[#1F232D] border-[#D4D7D1] dark:border-[#2D323E] text-[#4B4F56] dark:text-[#A0A6B2]'
                          }`}
                        >
                          {assignedDesign ? (
                            <EmbroideryArtwork design={assignedDesign} withRelief={false} />
                          ) : (
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-black dark:text-[#F5F6F3]">{p.name}</span>
                            <span className="text-[11px] text-[#4B4F56] dark:text-[#A0A6B2]">{p.roleLabel}</span>
                            {isEditing && (
                              <span className="px-1.5 py-0.5 rounded bg-[#1F4BFF] text-white text-[10px] font-semibold">
                                Editing
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2] truncate mt-0.5 tnum">
                            {assignedDesign
                              ? `${assignedDesign.name} (${p.sizeSpec})`
                              : `Optional slot (${p.sizeSpec}, +${formatNPR(p.addonPrice)})`}
                          </p>
                          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F4BFF] dark:text-[#608CFF] group-hover:underline">
                            <span>{isEnabled ? 'Choose design' : 'Add & choose design'}</span>
                            <ArrowDown className="w-3 h-3" aria-hidden="true" />
                          </span>
                        </div>
                      </button>

                      {/* Explicit Enable / Remove Slot Action (freely toggle 0 to 3 stitches) */}
                      {isEnabled ? (
                        <button
                          type="button"
                          onClick={() => togglePlacementSlot(p.id)}
                          aria-label={`Remove ${p.name} embroidery`}
                          title={`Remove ${p.name} stitch`}
                          className="px-2.5 py-1.5 rounded text-xs font-semibold border border-[#D4D7D1] dark:border-[#2D323E] text-[#4B4F56] dark:text-[#A0A6B2] hover:border-black dark:hover:border-[#F5F6F3] hover:text-black dark:hover:text-[#F5F6F3] inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => jumpToDesignPicker(p.id, true)}
                          aria-label={`Add ${p.name} embroidery and choose design`}
                          className="px-3 py-1.5 rounded text-xs font-semibold bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white transition-colors inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 4: Design Selector (Full Machine-Ready Vault OR AI Custom Embroidery Studio) */}
            <div
              id="design-vault"
              ref={designPickerRef}
              className={`pb-6 border-b border-[#D4D7D1] dark:border-[#282C36] scroll-mt-24 rounded-md transition-all duration-300 ${
                pickerFlash ? 'ring-2 ring-[#1F4BFF] ring-offset-4 ring-offset-[#F7F7F5] dark:ring-offset-[#0A0B0E]' : ''
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h3 className="font-display text-lg font-bold text-black dark:text-[#F5F6F3]">
                  4. Pick stitch for {currentPlacement.name.toLowerCase()}
                </h3>
                {artworkMode === 'vault' && (
                  <div className="flex items-center gap-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/svg+xml,image/webp,image/jpeg"
                      onChange={handleUploadSample}
                      className="sr-only"
                      aria-label="Upload quick preview image"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-black dark:text-[#F5F6F3] hover:text-[#1F4BFF] dark:hover:text-[#608CFF] transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Quick PNG</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Clean 2-Mode Switcher preserving preset vault alongside AI Digitization Studio */}
              <div
                className="grid grid-cols-2 gap-1.5 p-1 rounded bg-[#EAECE8] dark:bg-[#14161B] border border-[#D4D7D1] dark:border-[#282C36] mb-3.5"
                role="tablist"
                aria-label="Artwork source mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={artworkMode === 'vault'}
                  onClick={() => setArtworkMode('vault')}
                  className={`py-2 px-3 rounded-xs text-xs font-semibold transition-colors cursor-pointer ${
                    artworkMode === 'vault'
                      ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                      : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
                  }`}
                >
                  Design vault ({allDesigns.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={artworkMode === 'ai-upload'}
                  onClick={() => setArtworkMode('ai-upload')}
                  className={`py-2 px-3 rounded-xs text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    artworkMode === 'ai-upload'
                      ? 'bg-[#1F4BFF] text-white'
                      : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>AI custom upload</span>
                </button>
              </div>

              {artworkMode === 'ai-upload' ? (
                <AiEmbroideryStudio />
              ) : (
                <>
                  {/* Search Box */}
                  <div className="relative mb-3">
                    <Search
                      className="w-4 h-4 text-[#4B4F56] dark:text-[#A0A6B2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search designs for ${currentPlacement.name.toLowerCase()}`}
                      aria-label="Search embroidery designs"
                      className="w-full pl-9 pr-3 py-2.5 rounded border border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#191C23] text-sm text-black dark:text-[#F5F6F3] placeholder:text-[#4B4F56]/70 dark:placeholder:text-[#7D8492] focus:border-black dark:focus:border-[#F5F6F3] focus:outline-none"
                    />
                  </div>

                  {/* Category Tabs */}
                  <div className="flex flex-wrap gap-1.5 mb-3" role="tablist" aria-label="Design categories">
                    {DESIGN_CATEGORIES.filter(
                      (cat) => cat === 'All' || (categoryCounts[cat] || 0) > 0,
                    ).map((cat) => {
                      const active = cat === selectedCategory;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer tnum ${
                            active
                              ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                              : 'bg-[#EAECE8] dark:bg-[#191C23] text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
                          }`}
                        >
                          {cat} ({categoryCounts[cat] || 0})
                        </button>
                      );
                    })}
                  </div>

                  {/* Scrollable Stitch Grid */}
                  {visibleInlineDesigns.length > 0 ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[360px] overflow-y-auto pr-1 vault-scroll">
                      {visibleInlineDesigns.map((d) => {
                        const active = d.id === designId;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setDesignId(d.id)}
                            aria-pressed={active}
                            className={`p-2 rounded border text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1F4BFF] bg-black dark:bg-[#1F4BFF] text-white'
                                : 'border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3]'
                            }`}
                          >
                            <div
                              className={`w-full aspect-square rounded-xs p-1.5 mb-1.5 flex items-center justify-center ${
                                active
                                  ? 'bg-[#1D1F24] dark:bg-black/30'
                                  : 'bg-[#EAECE8] dark:bg-[#12141A]'
                              }`}
                            >
                              <EmbroideryArtwork
                                design={d}
                                onLightFabric={!active && theme !== 'dark'}
                                withRelief={false}
                              />
                            </div>
                            <span className="block text-[11px] font-semibold leading-tight truncate">
                              {d.name}
                            </span>
                            <span
                              className={`block text-[10px] tnum ${
                                active ? 'text-[#D4D7D1] dark:text-white/80' : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                              }`}
                            >
                              {d.id}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-5 rounded border border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#191C23] text-center">
                      <p className="text-sm font-medium text-black dark:text-[#F5F6F3]">
                        No designs match "{searchQuery}"
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategory('All');
                        }}
                        className="mt-2 text-xs font-semibold text-[#1F4BFF] dark:text-[#608CFF] hover:underline cursor-pointer"
                      >
                        Reset search and filters
                      </button>
                    </div>
                  )}

                  {/* Confirm Selection & Jump Straight Back to Live Garment Viewing Stage */}
                  {activeSlotDesign && (
                    <div className="mt-3 p-3 rounded-md bg-white dark:bg-[#191C23] border border-[#1F4BFF]/50 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded bg-[#141517] p-1 flex items-center justify-center shrink-0">
                          <EmbroideryArtwork design={activeSlotDesign} withRelief={false} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-[#1F4BFF] dark:text-[#608CFF] leading-tight">
                            {currentPlacement.name} selected
                          </p>
                          <p className="text-xs font-bold text-black dark:text-[#F5F6F3] truncate">
                            {activeSlotDesign.name}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleConfirmAndViewPreview}
                        className="px-4 py-2 rounded-full bg-[#1F4BFF] hover:bg-[#1438CC] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                        <span>Confirm & view {currentGarment.shortName.toLowerCase()}</span>
                        <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Purchase Action Box */}
            <div className="rounded-md bg-[#EAECE8] dark:bg-[#14161B] border border-[#D4D7D1] dark:border-[#282C36] p-4 sm:p-5">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">
                    Custom piece total ({activeEmbroiderySlots.length}{' '}
                    {activeEmbroiderySlots.length === 1 ? 'stitch' : 'stitches'})
                  </p>
                  <p className="font-display text-2xl sm:text-3xl font-extrabold text-black dark:text-[#F5F6F3] tnum">
                    {formatNPR(currentPrice)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-[#0D7A4F] dark:text-[#10B981]">
                    Batch {batch.batchNumber} delivery
                  </p>
                  <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2] tnum">{batch.deliveryWindow}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={addCurrentToCart}
                disabled={Boolean(unapprovedAiSlot)}
                className={`mt-4 w-full py-3.5 px-6 rounded-full font-semibold text-base transition-colors inline-flex items-center justify-center gap-2.5 ${
                  unapprovedAiSlot
                    ? 'bg-[#C5C9C1] dark:bg-[#2A2E39] text-[#4B4F56] dark:text-[#7D8492] cursor-not-allowed'
                    : 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white cursor-pointer'
                }`}
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>
                  {unapprovedAiSlot ? 'Approve stitch preview above first' : 'Add to bag'}
                </span>
              </button>

              <p className="mt-2.5 text-xs text-[#4B4F56] dark:text-[#A0A6B2] text-center">
                {currentGarment.shortName}, {currentColor.name}, Size {size}.{' '}
                {activeEmbroiderySlots.length > 0
                  ? activeEmbroiderySlots
                      .map((s) => `${s.placement.name}: ${s.design.name}`)
                      .join(', ')
                  : 'Plain blank (no embroidery)'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
