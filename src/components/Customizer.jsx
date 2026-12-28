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
  Bookmark,
  User,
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
    savedBuilds,
    savedStitches,
    saveCurrentBuildToProfile,
    saveStitchToProfile,
    setProfileOpen,
    setProfileTab,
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
      className="border-b border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] transition-colors duration-200"
    >
      <div className="max-w-[1400px] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-[#DFDFDC] dark:border-[#242730]">
          <div>
            <h2
              id="customizer-heading"
              className="font-display text-[clamp(1.75rem,1.25rem+2vw,2.75rem)] font-extrabold tracking-[-0.03em] text-[#0B0C0E] dark:text-[#F5F5F2] leading-[1.04]"
            >
              Custom embroidery studio
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#52565E] dark:text-[#9DA1AA] max-w-[58ch]">
              Select a heavyweight tee, hoodie, or football jersey blank, then place up to{' '}
              {MAX_EMBROIDERY_SLOTS} stitched designs across front and back.
            </p>
          </div>
          <a
            href="#fit-visualizer"
            className="btn-press inline-flex items-center gap-2 self-start sm:self-auto min-h-[44px] px-4 py-2.5 border border-[#0B0C0E] dark:border-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2] hover:bg-[#0B0C0E] hover:text-[#F5F5F2] dark:hover:bg-[#F5F5F2] dark:hover:text-[#0B0C0E] whitespace-nowrap"
          >
            <Ruler className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Check fit in 3D</span>
          </a>
        </div>

        {/* Mobile Sticky Live Summary & Quick-Jump Preview Bar (< lg portrait only; hidden on ultra-short landscape phones) */}
        <div className="makeit-mobile-sticky-bar lg:hidden sticky top-16 z-30 -mx-4 px-4 py-2.5 mt-4 bg-[#FAFAFA]/96 dark:bg-[#0B0C0E]/96 backdrop-blur-md border-y border-[#DFDFDC] dark:border-[#242730] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-5 h-5 shrink-0 border border-black/25 dark:border-white/25"
              style={{ backgroundColor: currentColor.hex }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                {currentGarment.shortName} · {size} · {formatNPR(currentPrice)}
              </p>
              <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA] truncate tnum">
                {activeEmbroiderySlots.length} {activeEmbroiderySlots.length === 1 ? 'stitch' : 'stitches'} active
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => previewStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="btn-press min-h-[38px] px-3 py-1.5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] text-[11px] font-semibold uppercase tracking-[0.06em] shrink-0 cursor-pointer"
          >
            View preview
          </button>
        </div>

        {/* 12-Col Workbench Layout */}
        <div className="mt-6 lg:mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* LEFT 7 COLS: Sticky Studio Stage */}
          <div
            id="customize-stage"
            ref={previewStageRef}
            className="lg:col-span-7 min-w-0 max-w-full lg:sticky lg:top-20 scroll-mt-24"
          >
            <div
              className={`bg-[#F2F2EF] dark:bg-[#14161C] border overflow-hidden transition-shadow duration-300 ${
                stageFlash
                  ? 'border-[#1F4BFF] ring-2 ring-[#1F4BFF]'
                  : 'border-[#DFDFDC] dark:border-[#242730]'
              }`}
            >
              {/* Top Stage Controls */}
              <div className="px-3 sm:px-5 py-3 border-b border-[#DFDFDC] dark:border-[#242730] flex flex-wrap items-center justify-between gap-2.5 bg-[#FAFAFA] dark:bg-[#0B0C0E]">
                <div
                  className="inline-flex border border-[#DFDFDC] dark:border-[#242730] max-w-full overflow-x-auto no-scrollbar"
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
                    className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer whitespace-nowrap ${
                      viewMode === 'both' && !zoomed
                        ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                        : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                    }`}
                  >
                    Front & Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('front')}
                    aria-pressed={viewMode === 'front'}
                    className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer tnum whitespace-nowrap border-l border-[#DFDFDC] dark:border-[#242730] ${
                      viewMode === 'front'
                        ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                        : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                    }`}
                  >
                    Front ({frontSlotCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('back')}
                    aria-pressed={viewMode === 'back'}
                    className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer tnum whitespace-nowrap border-l border-[#DFDFDC] dark:border-[#242730] ${
                      viewMode === 'back'
                        ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                        : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                    }`}
                  >
                    Back ({backSlotCount})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-pressed={zoomed}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-3 py-1.5 border border-[#DFDFDC] dark:border-[#242730] text-xs font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {zoomed ? (
                    <>
                      <ZoomOut className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Full garment</span>
                    </>
                  ) : (
                    <>
                      <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Inspect {currentPlacement.name.toLowerCase()}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Garment Canvas */}
              <div className="px-3 sm:px-6 py-4 sm:py-6">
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
              <div className="px-4 sm:px-5 py-3.5 border-t border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
                  <div>
                    <span className="text-[#52565E] dark:text-[#9DA1AA] block uppercase tracking-[0.06em] text-[10px]">
                      Blank
                    </span>
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">
                      {currentGarment.shortName} ({size}), {currentColor.name}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#52565E] dark:text-[#9DA1AA] block uppercase tracking-[0.06em] text-[10px]">
                      Active stitches ({activeEmbroiderySlots.length} of {MAX_EMBROIDERY_SLOTS} max)
                    </span>
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">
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
          <div className="lg:col-span-5 min-w-0 max-w-full space-y-7">
            {/* Step 1: Garment Blank (T-Shirt / Hoodie / Football Jersey) */}
            <div className="pb-6 border-b border-[#DFDFDC] dark:border-[#242730]">
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h3 className="font-display text-base font-bold uppercase tracking-[0.04em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                  1. Garment blank
                </h3>
                <span className="text-xs text-[#52565E] dark:text-[#9DA1AA] truncate">
                  {currentGarment.fabric}
                </span>
              </div>

              <div
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                role="radiogroup"
                aria-label="Garment type"
              >
                {liveGarmentList.map((g) => {
                  const active = g.id === garmentId;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setGarmentId(g.id)}
                      className={`p-3.5 text-left border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#0B0C0E] dark:border-[#F5F5F2] bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                          : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#121419] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                      }`}
                    >
                      <span className="block font-semibold text-sm leading-tight">{g.shortName}</span>
                      <span
                        className={`block text-xs mt-1 tnum ${
                          active
                            ? 'text-[#D6D8DD] dark:text-[#52565E]'
                            : 'text-[#52565E] dark:text-[#9DA1AA]'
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
            <div className="pb-6 border-b border-[#DFDFDC] dark:border-[#242730] space-y-5">
              <div>
                <div className="flex items-baseline justify-between mb-3">
                  <h3 className="font-display text-base font-bold uppercase tracking-[0.04em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                    2. Color and size
                  </h3>
                  <span className="text-xs font-medium text-[#52565E] dark:text-[#9DA1AA]">
                    {currentColor.name}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Garment color">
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
                        className={`flex items-center gap-2.5 min-h-[44px] px-3 py-2.5 border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1F4BFF] bg-[#F2F2EF] dark:bg-[#181B22] text-[#0B0C0E] dark:text-[#F5F5F2]'
                            : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#121419] text-[#52565E] dark:text-[#9DA1AA] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                        }`}
                      >
                        <span
                          className="w-4 h-4 border border-black/20 dark:border-white/25 flex items-center justify-center shrink-0"
                          style={{ backgroundColor: c.hex }}
                        >
                          {active && (
                            <Check
                              className={`w-3 h-3 ${c.isDark ? 'text-white' : 'text-black'}`}
                              strokeWidth={3}
                            />
                          )}
                        </span>
                        <span className="text-xs font-semibold whitespace-nowrap">{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Size Picker */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                    Size
                  </span>
                  <a
                    href="#fit-visualizer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F4BFF] dark:text-[#5E86FF] hover:underline"
                  >
                    <Ruler className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>3D fit guide</span>
                  </a>
                </div>

                <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Garment size">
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
                        className={`py-2.5 px-2 border text-center transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0B0C0E] dark:border-[#F5F5F2] bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                            : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#121419] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                        }`}
                      >
                        <span className="block text-sm font-bold">{sz}</span>
                        <span
                          className={`block text-[11px] tnum ${
                            active
                              ? 'text-[#D6D8DD] dark:text-[#52565E]'
                              : 'text-[#52565E] dark:text-[#9DA1AA]'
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

            {/* Step 3: Multi-Placement Slots */}
            <div className="pb-6 border-b border-[#DFDFDC] dark:border-[#242730]">
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <h3 className="font-display text-base font-bold uppercase tracking-[0.04em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                  3. Embroidery placements
                </h3>
                <span className="text-xs font-semibold text-[#1F4BFF] dark:text-[#5E86FF] tnum">
                  {activeEmbroiderySlots.length} of {MAX_EMBROIDERY_SLOTS} active
                </span>
              </div>
              <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] mb-3.5">
                Select any placement to jump straight to the design picker, then confirm to view it live on the garment.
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
                      className={`border transition-colors flex items-center justify-between gap-3 p-3 ${
                        isEditing
                          ? 'border-[#1F4BFF] bg-[#FAFAFA] dark:bg-[#121419] ring-1 ring-[#1F4BFF]'
                          : isEnabled
                          ? 'border-[#0B0C0E] dark:border-[#525A6C] bg-[#FAFAFA] dark:bg-[#121419]'
                          : 'border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419]/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => jumpToDesignPicker(p.id, false)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <div
                          className={`w-11 h-11 shrink-0 flex items-center justify-center p-1.5 border ${
                            isEnabled
                              ? 'bg-[#0B0C0E] border-black/15 dark:border-white/15'
                              : 'bg-[#FAFAFA] dark:bg-[#181B22] border-[#DFDFDC] dark:border-[#242730] text-[#52565E] dark:text-[#9DA1AA]'
                          }`}
                        >
                          {assignedDesign ? (
                            <EmbroideryArtwork design={assignedDesign} withRelief={false} />
                          ) : (
                            <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">{p.name}</span>
                            <span className="text-[11px] text-[#52565E] dark:text-[#9DA1AA]">{p.roleLabel}</span>
                            {isEditing && (
                              <span className="px-1.5 py-0.5 bg-[#1F4BFF] text-[#F5F5F2] text-[10px] font-semibold uppercase tracking-[0.06em]">
                                Editing
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] truncate mt-0.5 tnum">
                            {assignedDesign
                              ? `${assignedDesign.name} (${p.sizeSpec})`
                              : `Optional (${p.sizeSpec}, +${formatNPR(p.addonPrice)})`}
                          </p>
                          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F4BFF] dark:text-[#5E86FF] group-hover:underline">
                            <span>{isEnabled ? 'Choose design' : 'Add & choose design'}</span>
                            <ArrowDown className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                          </span>
                        </div>
                      </button>

                      {isEnabled ? (
                        <button
                          type="button"
                          onClick={() => togglePlacementSlot(p.id)}
                          aria-label={`Remove ${p.name} embroidery`}
                          title={`Remove ${p.name} stitch`}
                          className="min-h-[42px] px-3 py-2 text-xs font-semibold border border-[#DFDFDC] dark:border-[#242730] text-[#52565E] dark:text-[#9DA1AA] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => jumpToDesignPicker(p.id, true)}
                          aria-label={`Add ${p.name} embroidery and choose design`}
                          className="min-h-[42px] px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.06em] bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] transition-colors inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Add</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 4: Design Selector (Full Vault OR AI Custom Studio) */}
            <div
              id="design-vault"
              ref={designPickerRef}
              className={`pb-6 border-b border-[#DFDFDC] dark:border-[#242730] scroll-mt-24 transition-all duration-300 ${
                pickerFlash ? 'ring-2 ring-[#1F4BFF] ring-offset-4 ring-offset-[#FAFAFA] dark:ring-offset-[#0B0C0E]' : ''
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h3 className="font-display text-base font-bold uppercase tracking-[0.04em] text-[#0B0C0E] dark:text-[#F5F5F2]">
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
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] hover:text-[#1F4BFF] dark:hover:text-[#5E86FF] transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Quick PNG</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 2-Mode Switcher */}
              <div
                className="grid grid-cols-2 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] mb-3.5"
                role="tablist"
                aria-label="Artwork source mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={artworkMode === 'vault'}
                  onClick={() => setArtworkMode('vault')}
                  className={`py-2.5 px-3 text-xs font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer ${
                    artworkMode === 'vault'
                      ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                      : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  Design vault ({allDesigns.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={artworkMode === 'ai-upload'}
                  onClick={() => setArtworkMode('ai-upload')}
                  className={`py-2.5 px-3 text-xs font-semibold uppercase tracking-[0.06em] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer border-l border-[#DFDFDC] dark:border-[#242730] ${
                    artworkMode === 'ai-upload'
                      ? 'bg-[#1F4BFF] text-[#F5F5F2]'
                      : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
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
                      className="w-4 h-4 text-[#52565E] dark:text-[#9DA1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search designs for ${currentPlacement.name.toLowerCase()}`}
                      aria-label="Search embroidery designs"
                      className="w-full pl-9 pr-3 py-2.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#121419] text-sm text-[#0B0C0E] dark:text-[#F5F5F2] placeholder:text-[#52565E]/70 dark:placeholder:text-[#7D8492] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2] focus:outline-none"
                    />
                  </div>

                  {/* Category Tabs (single-row horizontal swipe on mobile) */}
                  <div className="flex overflow-x-auto no-scrollbar gap-1.5 mb-3 pb-0.5" role="tablist" aria-label="Design categories">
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
                          className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer tnum whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] border-[#0B0C0E] dark:border-[#F5F5F2]'
                              : 'bg-[#F2F2EF] dark:bg-[#121419] text-[#52565E] dark:text-[#9DA1AA] border-[#DFDFDC] dark:border-[#242730] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                          }`}
                        >
                          {cat} ({categoryCounts[cat] || 0})
                        </button>
                      );
                    })}
                  </div>

                  {/* Scrollable Stitch Grid (2 crisp columns on phone, 4 on sm+) */}
                  {visibleInlineDesigns.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-[380px] overflow-y-auto pr-1 vault-scroll">
                      {visibleInlineDesigns.map((d) => {
                        const active = d.id === designId;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setDesignId(d.id)}
                            aria-pressed={active}
                            className={`p-2 border text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1F4BFF] bg-[#0B0C0E] dark:bg-[#1F4BFF] text-[#F5F5F2]'
                                : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#121419] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                            }`}
                          >
                            <div
                              className={`w-full aspect-square p-1.5 mb-1.5 flex items-center justify-center ${
                                active
                                  ? 'bg-[#181B22] dark:bg-black/30'
                                  : 'bg-[#F2F2EF] dark:bg-[#181B22]'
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
                                active ? 'text-[#D6D8DD] dark:text-white/80' : 'text-[#52565E] dark:text-[#9DA1AA]'
                              }`}
                            >
                              {d.id}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-5 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] text-center">
                      <p className="text-sm font-medium text-[#0B0C0E] dark:text-[#F5F5F2]">
                        No designs match "{searchQuery}"
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategory('All');
                        }}
                        className="mt-2 text-xs font-semibold text-[#1F4BFF] dark:text-[#5E86FF] hover:underline cursor-pointer"
                      >
                        Reset search and filters
                      </button>
                    </div>
                  )}

                  {/* Confirm Selection & Jump Straight Back to Live Garment Viewing Stage */}
                  {activeSlotDesign && (
                    <div className="mt-3 p-3 bg-[#F2F2EF] dark:bg-[#121419] border border-[#1F4BFF] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 bg-[#0B0C0E] p-1 flex items-center justify-center shrink-0">
                          <EmbroideryArtwork design={activeSlotDesign} withRelief={false} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1F4BFF] dark:text-[#5E86FF] leading-tight">
                            {currentPlacement.name} selected
                          </p>
                          <p className="text-xs font-bold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                            {activeSlotDesign.name}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => saveStitchToProfile(activeSlotDesign)}
                          title="Save this stitch to your profile"
                          className="btn-press min-h-[44px] px-3 py-2.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Bookmark className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Save stitch</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmAndViewPreview}
                          className="btn-press flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 bg-[#1F4BFF] hover:bg-[#1438CC] text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.06em] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                          <span>Confirm & view</span>
                          <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Purchase Action Box */}
            <div className="bg-[#F2F2EF] dark:bg-[#121419] border border-[#DFDFDC] dark:border-[#242730] p-5">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs text-[#52565E] dark:text-[#9DA1AA]">
                    Custom piece total ({activeEmbroiderySlots.length}{' '}
                    {activeEmbroiderySlots.length === 1 ? 'stitch' : 'stitches'})
                  </p>
                  <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                    {formatNPR(currentPrice)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-semibold text-[#0D7A4F] dark:text-[#34D399]">
                    Batch {batch.batchNumber} delivery
                  </p>
                  <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] tnum whitespace-nowrap">{batch.deliveryWindow}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={addCurrentToCart}
                disabled={Boolean(unapprovedAiSlot)}
                className={`btn-press mt-4 w-full py-3.5 px-6 font-semibold text-xs sm:text-sm uppercase tracking-[0.08em] inline-flex items-center justify-center gap-2.5 ${
                  unapprovedAiSlot
                    ? 'bg-[#DFDFDC] dark:bg-[#242730] text-[#52565E] dark:text-[#7D8492] cursor-not-allowed'
                    : 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] cursor-pointer'
                }`}
              >
                <ShoppingBag className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {unapprovedAiSlot ? 'Approve stitch preview above first' : 'Add custom piece to bag'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={() => saveCurrentBuildToProfile()}
                  className="btn-press min-h-[42px] py-2.5 px-3 border border-[#0B0C0E] dark:border-[#F5F5F2] text-[#0B0C0E] dark:text-[#F5F5F2] hover:bg-[#0B0C0E] hover:text-[#F5F5F2] dark:hover:bg-[#F5F5F2] dark:hover:text-[#0B0C0E] text-xs font-semibold uppercase tracking-[0.05em] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Save to profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileTab('builds');
                    setProfileOpen(true);
                  }}
                  className="btn-press min-h-[42px] py-2.5 px-3 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.05em] inline-flex items-center justify-center gap-1.5 cursor-pointer tnum"
                >
                  <User className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Saved ({savedBuilds.length + savedStitches.length})</span>
                </button>
              </div>

              <p className="mt-3 text-xs text-[#52565E] dark:text-[#9DA1AA] text-center">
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
