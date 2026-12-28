import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  ZoomIn,
  ZoomOut,
  Ruler,
  ShoppingBag,
  Upload,
  Plus,
  X,
  Sparkles,
  ArrowDown,
  ArrowUp,
  Bookmark,
  User,
  Check,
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
    flashTimerRef.current = setTimeout(() => setPickerFlash(false), 1200);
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
    flashTimerRef.current = setTimeout(() => setStageFlash(false), 1200);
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

  const activeSlotDesign = slotDesigns[currentPlacement.id]
    ? resolveDesign(slotDesigns[currentPlacement.id])
    : resolveDesign(designId);

  const frontSlotCount = activeEmbroiderySlots.filter((s) => s.placement.view === 'front').length;
  const backSlotCount = activeEmbroiderySlots.filter((s) => s.placement.view === 'back').length;

  return (
    <section
      id="customize"
      aria-labelledby="customizer-heading"
      className="border-b border-white/[0.08] bg-[#09090B]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16 sm:py-24">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-white/[0.08]">
          <div>
            <span className="studio-label block mb-2">2D Multi-View & AI Digitizer</span>
            <h2
              id="customizer-heading"
              className="text-[clamp(1.75rem,1.25rem+2vw,2.75rem)] font-bold tracking-[-0.03em] text-[#FAFAFA] leading-[1.06]"
            >
              Custom Embroidery & AI Upload
            </h2>
            <p className="mt-2.5 text-sm text-[#71717A] max-w-[58ch]">
              Upload your own logo or vector for automated background removal and stitch simulation,
              or compare front and back placements side-by-side.
            </p>
          </div>
          <a
            href="#fit-visualizer"
            className="inline-flex items-center gap-2 self-start sm:self-auto h-10 px-4 rounded-full bg-[#121215] border border-white/[0.1] hover:border-white/25 text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap"
          >
            <Ruler className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
            <span>Open 3D Studio</span>
          </a>
        </div>

        {/* 12-Col Workbench Layout */}
        <div className="mt-8 lg:mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* LEFT 7 COLS: Sticky 2D Stage */}
          <div
            id="customize-stage"
            ref={previewStageRef}
            className="lg:col-span-7 min-w-0 max-w-full lg:sticky lg:top-20 scroll-mt-24"
          >
            <div
              className={`rounded-2xl studio-panel overflow-hidden transition-all duration-300 ${
                stageFlash ? 'ring-1 ring-white/60' : ''
              }`}
            >
              <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
                <div
                  className="inline-flex p-1 rounded-full bg-[#09090B]/90 border border-white/[0.06]"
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
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      viewMode === 'both' && !zoomed
                        ? 'bg-white text-[#09090B]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    Front & Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('front')}
                    aria-pressed={viewMode === 'front'}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer tnum whitespace-nowrap ${
                      viewMode === 'front'
                        ? 'bg-white text-[#09090B]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    Front ({frontSlotCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('back')}
                    aria-pressed={viewMode === 'back'}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer tnum whitespace-nowrap ${
                      viewMode === 'back'
                        ? 'bg-white text-[#09090B]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    Back ({backSlotCount})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-pressed={zoomed}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#18181B] border border-white/[0.08] hover:border-white/25 text-xs font-medium text-[#FAFAFA] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {zoomed ? (
                    <>
                      <ZoomOut className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Full garment</span>
                    </>
                  ) : (
                    <>
                      <ZoomIn className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Inspect {currentPlacement.name.toLowerCase()}</span>
                    </>
                  )}
                </button>
              </div>

              <div
                className="px-3 sm:px-6 py-4 sm:py-6"
                style={{
                  background: 'radial-gradient(circle at 50% 48%, #18181B 0%, #0E0E11 75%)',
                }}
              >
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

              <div className="px-4 sm:px-5 py-3.5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
                  <div>
                    <span className="studio-label block">Blank</span>
                    <span className="font-medium text-[#FAFAFA]">
                      {currentGarment.shortName} ({size}) · {currentColor.name}
                    </span>
                  </div>
                  <div>
                    <span className="studio-label block">
                      Active stitches ({activeEmbroiderySlots.length} of {MAX_EMBROIDERY_SLOTS} max)
                    </span>
                    <span className="font-medium text-[#FAFAFA]">
                      {activeEmbroiderySlots.length > 0
                        ? activeEmbroiderySlots
                            .map((s) => `${s.placement.name}: ${s.design.name}`)
                            .join(' / ')
                        : 'Plain blank'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS */}
          <div className="lg:col-span-5 min-w-0 max-w-full space-y-6">
            {/* Step 1: Garment Blank */}
            <div className="rounded-2xl studio-panel p-5 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="studio-label">1. Garment Blank</span>
                <span className="text-[11px] text-[#71717A] truncate">{currentGarment.fabric}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Garment type">
                {liveGarmentList.map((g) => {
                  const active = g.id === garmentId;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setGarmentId(g.id)}
                      className={`p-3 rounded-xl text-left border transition-all duration-150 cursor-pointer ${
                        active
                          ? 'border-white bg-white/[0.08] text-[#FAFAFA]'
                          : 'border-white/[0.08] bg-[#18181B] text-[#A1A1AA] hover:border-white/25 hover:text-[#FAFAFA]'
                      }`}
                    >
                      <span className="block font-semibold text-xs text-[#FAFAFA] leading-tight">
                        {g.shortName}
                      </span>
                      <span className="block font-mono text-[11px] text-[#71717A] mt-1 tnum">
                        {formatNPR(g.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Color & Size */}
            <div className="rounded-2xl studio-panel p-5 space-y-5">
              <div>
                <div className="flex items-baseline justify-between mb-3">
                  <span className="studio-label">2. Colorway</span>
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
                        onClick={() => setColorId(c.id)}
                        className={`w-8 h-8 rounded-full border border-white/15 shadow-[inset_0_1px_1px_rgba(255,255,255,0.22)] transition-all duration-200 cursor-pointer ${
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

              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="studio-label">Size</span>
                  <a
                    href="#fit-visualizer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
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
                        className={`py-2 px-2 rounded-xl border text-center transition-all duration-150 cursor-pointer ${
                          active
                            ? 'border-white bg-white text-[#09090B]'
                            : 'border-white/[0.08] bg-[#18181B] text-[#FAFAFA] hover:border-white/25'
                        }`}
                      >
                        <span className="block font-mono text-xs font-bold">{sz}</span>
                        <span className="block font-mono text-[10px] opacity-70 tnum">
                          {dims.chestCm} cm
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Step 3: Multi-Placement Slots */}
            <div className="rounded-2xl studio-panel p-5 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="studio-label">3. Embroidery Placements</span>
                <span className="font-mono text-[11px] text-[#FAFAFA] tnum">
                  {activeEmbroiderySlots.length} / {MAX_EMBROIDERY_SLOTS}
                </span>
              </div>

              <div className="space-y-2">
                {livePlacements.map((p) => {
                  const assignedId = slotDesigns[p.id];
                  const isEnabled = Boolean(assignedId);
                  const isEditing = activeSlot === p.id && isEnabled;
                  const assignedDesign = isEnabled ? resolveDesign(assignedId) : null;

                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl border transition-colors flex items-center justify-between gap-3 p-2.5 ${
                        isEditing
                          ? 'border-white bg-white/[0.07]'
                          : isEnabled
                          ? 'border-white/[0.14] bg-[#18181B]'
                          : 'border-white/[0.06] bg-[#18181B]/45'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => jumpToDesignPicker(p.id, false)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <div className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center p-1.5 border border-white/[0.08] bg-[#121215]">
                          {assignedDesign ? (
                            <EmbroideryArtwork design={assignedDesign} withRelief={false} />
                          ) : (
                            <Plus className="w-4 h-4 text-[#71717A]" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-[#FAFAFA]">{p.name}</span>
                            {isEditing && (
                              <span className="px-1.5 py-0.5 rounded-full bg-white text-[#09090B] text-[9.5px] font-semibold uppercase tracking-[0.06em]">
                                Editing
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-[#71717A] truncate mt-0.5 tnum">
                            {assignedDesign
                              ? `${assignedDesign.name} (${p.sizeSpec})`
                              : `${p.sizeSpec} · +${formatNPR(p.addonPrice)}`}
                          </p>
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-medium text-[#A1A1AA] group-hover:text-[#FAFAFA]">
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
                          className="h-9 px-2.5 rounded-lg text-xs border border-white/[0.08] text-[#A1A1AA] hover:border-white/25 hover:text-[#FAFAFA] inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => jumpToDesignPicker(p.id, true)}
                          aria-label={`Add ${p.name} embroidery`}
                          className="studio-cta h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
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

            {/* Step 4: Design Selector (Vault OR AI Custom Studio) */}
            <div
              id="design-vault"
              ref={designPickerRef}
              className={`rounded-2xl studio-panel p-5 scroll-mt-24 transition-all duration-300 space-y-3.5 ${
                pickerFlash ? 'ring-1 ring-white/60' : ''
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="studio-label">
                  4. Artwork for {currentPlacement.name}
                </span>
                {artworkMode === 'vault' && (
                  <>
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
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Quick PNG</span>
                    </button>
                  </>
                )}
              </div>

              <div
                className="grid grid-cols-2 p-1 rounded-xl bg-[#09090B]/90 border border-white/[0.06]"
                role="tablist"
                aria-label="Artwork source mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={artworkMode === 'vault'}
                  onClick={() => setArtworkMode('vault')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    artworkMode === 'vault'
                      ? 'bg-white text-[#09090B]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  Vault ({allDesigns.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={artworkMode === 'ai-upload'}
                  onClick={() => setArtworkMode('ai-upload')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    artworkMode === 'ai-upload'
                      ? 'bg-white text-[#09090B]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>AI Custom Upload</span>
                </button>
              </div>

              {artworkMode === 'ai-upload' ? (
                <AiEmbroideryStudio />
              ) : (
                <>
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search designs for ${currentPlacement.name.toLowerCase()}...`}
                      aria-label="Search embroidery designs"
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-white/[0.08] bg-[#18181B] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:border-white/30 focus:outline-none"
                    />
                  </div>

                  <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-0.5" role="tablist" aria-label="Design categories">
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
                          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer tnum whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-[#09090B]'
                              : 'bg-[#18181B] text-[#A1A1AA] border border-white/[0.06] hover:text-[#FAFAFA]'
                          }`}
                        >
                          {cat} ({categoryCounts[cat] || 0})
                        </button>
                      );
                    })}
                  </div>

                  {filteredDesigns.length > 0 ? (
                    <div className="grid grid-cols-3 gap-2 max-h-[340px] overflow-y-auto pr-1 studio-scroll">
                      {filteredDesigns.map((d) => {
                        const active = d.id === designId;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setDesignId(d.id)}
                            aria-pressed={active}
                            className={`group p-2 rounded-xl border text-left transition-all duration-200 cursor-pointer flex flex-col gap-1.5 ${
                              active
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
                            <span className="block text-[10.5px] font-medium text-[#FAFAFA] leading-tight truncate">
                              {d.name}
                            </span>
                            <span className="block font-mono text-[9.5px] text-[#71717A] tnum truncate">
                              {d.id}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-5 rounded-xl border border-white/[0.08] bg-[#18181B] text-center">
                      <p className="text-xs font-medium text-[#FAFAFA]">
                        No designs match "{searchQuery}"
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategory('All');
                        }}
                        className="mt-2 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] underline cursor-pointer"
                      >
                        Reset search and filters
                      </button>
                    </div>
                  )}

                  {activeSlotDesign && (
                    <div className="p-3 rounded-xl bg-[#18181B] border border-white/[0.12] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-[#121215] p-1 flex items-center justify-center shrink-0">
                          <EmbroideryArtwork design={activeSlotDesign} withRelief={false} />
                        </div>
                        <div className="min-w-0">
                          <p className="studio-label text-[9.5px]">{currentPlacement.name}</p>
                          <p className="text-xs font-semibold text-[#FAFAFA] truncate">
                            {activeSlotDesign.name}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => saveStitchToProfile(activeSlotDesign)}
                          title="Save stitch to profile"
                          className="h-9 px-3 rounded-lg border border-white/[0.1] bg-[#121215] text-[#FAFAFA] hover:border-white/25 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Bookmark className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmAndViewPreview}
                          className="studio-cta flex-1 sm:flex-initial h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                          <span>View</span>
                          <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Purchase Action Box */}
            <div className="rounded-2xl studio-panel p-5 space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="studio-label">
                    Total · {activeEmbroiderySlots.length}{' '}
                    {activeEmbroiderySlots.length === 1 ? 'stitch' : 'stitches'}
                  </p>
                  <p className="font-mono text-2xl font-bold text-[#FAFAFA] tnum mt-1">
                    {formatNPR(currentPrice)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-medium text-[#FAFAFA]">Batch {batch.batchNumber}</p>
                  <p className="font-mono text-[11px] text-[#71717A] tnum whitespace-nowrap">
                    {batch.deliveryWindow}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={addCurrentToCart}
                disabled={Boolean(unapprovedAiSlot)}
                className={`w-full h-11 px-6 rounded-xl font-semibold text-xs inline-flex items-center justify-center gap-2 ${
                  unapprovedAiSlot
                    ? 'bg-white/10 text-[#71717A] cursor-not-allowed'
                    : 'studio-cta cursor-pointer'
                }`}
              >
                <ShoppingBag className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {unapprovedAiSlot ? 'Approve AI stitch preview above first' : 'Add to Cart'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => saveCurrentBuildToProfile()}
                  className="h-10 px-3 rounded-xl border border-white/[0.1] bg-[#18181B] hover:border-white/25 text-[#FAFAFA] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Save build</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileTab('builds');
                    setProfileOpen(true);
                  }}
                  className="h-10 px-3 rounded-xl border border-white/[0.1] bg-[#18181B] hover:border-white/25 text-[#FAFAFA] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer tnum transition-colors"
                >
                  <User className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="font-mono">Saved ({savedBuilds.length + savedStitches.length})</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
