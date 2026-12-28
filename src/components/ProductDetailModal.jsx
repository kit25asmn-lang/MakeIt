import { useState, useEffect, useMemo, useRef } from 'react';
import { X, ShoppingBag, SlidersHorizontal, Ruler, Check } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  COLORS,
  SIZES,
  getColorById,
  computeMultiSlotPrice,
  formatNPR,
} from '../data/garments';
import { getBatchStatus } from '../utils/batchSchedule';
import { PLACEMENT_LAYOUT } from './GarmentPreview';
import { EmbroideryArtwork } from './EmbroideryArtwork';

/**
 * Interactive Product Page Modal rendered inside a native top-layer <dialog>.
 * Gives every collection piece full Front/Back studio photography, live Color
 * Swatch switching, Size selector with exact cm chart, stitch breakdown, and
 * Add to Bag / Customize actions.
 */
export function ProductDetailModal() {
  const {
    selectedProduct,
    setSelectedProduct,
    setCartOpen,
    liveGarments,
    storeSettings,
    resolveDesign,
    addPremadeToCart,
    loadPremadeIntoCustomizer,
  } = useStore();

  const dialogRef = useRef(null);
  const [selectedColorId, setSelectedColorId] = useState('black');
  const [selectedSize, setSelectedSize] = useState('L');
  const [viewSide, setViewSide] = useState('front');

  const batch = useMemo(() => getBatchStatus(), []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selectedProduct) {
      setSelectedColorId(selectedProduct.colorId || 'black');
      setSelectedSize('L');
      setViewSide(selectedProduct.defaultView || 'front');
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedProduct]);

  const product = selectedProduct;
  const garment = product
    ? liveGarments[product.garmentId] || liveGarments.hoodie
    : liveGarments.hoodie;
  const color = getColorById(selectedColorId);
  const layoutMap = product
    ? PLACEMENT_LAYOUT[product.garmentId] || PLACEMENT_LAYOUT.hoodie
    : PLACEMENT_LAYOUT.hoodie;

  const activeSlots = useMemo(() => {
    if (!product) return [];
    return ['left-chest', 'center-chest', 'back-print']
      .map((slotId) => {
        const dId = product.slotDesigns?.[slotId];
        if (!dId) return null;
        const design = resolveDesign(dId);
        const box = layoutMap[slotId];
        if (!design || !box) return null;
        const label =
          slotId === 'left-chest'
            ? 'Left chest'
            : slotId === 'center-chest'
            ? 'Center chest'
            : 'Back print';
        return { slotId, label, design, box };
      })
      .filter(Boolean);
  }, [product, resolveDesign, layoutMap]);

  const price = product
    ? product.priceOverrideNpr != null && Number(product.priceOverrideNpr) > 0
      ? Math.round(Number(product.priceOverrideNpr))
      : computeMultiSlotPrice(product.garmentId, product.slotDesigns, storeSettings)
    : 0;

  const visibleOnSide = activeSlots.filter((s) => s.box.view === viewSide);
  const sizeSpec = garment.sizeChart?.[selectedSize] || garment.sizeChart.L;
  const photoSrc = product
    ? `/garments/${product.garmentId}-${viewSide}-${color.id}.webp`
    : '';

  const handleClose = () => setSelectedProduct(null);

  const handleAddToBag = () => {
    if (!product) return;
    addPremadeToCart(product, selectedSize, selectedColorId);
    handleClose();
    setCartOpen(true);
  };

  const handleOpenInStudio = () => {
    if (!product) return;
    handleClose();
    loadPremadeIntoCustomizer(product, selectedSize, selectedColorId);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="pdp-modal-title"
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className="makeit-dialog items-center justify-center p-0 sm:p-6"
    >
      {product && (
        <div className="dialog-sheet-center w-full max-w-5xl max-h-[100dvh] sm:max-h-[90dvh] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] border border-[#DFDFDC] dark:border-[#242730] flex flex-col overflow-hidden">
          {/* Top Modal Header */}
          <div className="px-4 sm:px-7 h-14 border-b border-[#DFDFDC] dark:border-[#242730] flex items-center justify-between gap-4 shrink-0">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#52565E] dark:text-[#9DA1AA]">
              {garment.name}
            </span>
            <button
              type="button"
              autoFocus
              onClick={handleClose}
              aria-label="Close product view"
              className="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center border border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* 2-Column Editorial Product Body (side-by-side from md/768px so landscape phones & iPads never push details below fold) */}
          <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
            {/* LEFT 7 COLS: Studio Garment Stage (height clamped by dvh so landscape phones keep CTA visible) */}
            <div className="md:col-span-6 lg:col-span-7 bg-[#F2F2EF] dark:bg-[#14161C] border-b md:border-b-0 md:border-r border-[#DFDFDC] dark:border-[#242730] p-4 sm:p-6 lg:p-8 flex flex-col items-center justify-center gap-3.5 sm:gap-5">
              <div className="relative w-full max-w-[min(360px,52dvh)] md:max-w-[min(400px,62dvh)] aspect-square">
                {product.photoUrl ? (
                  <img
                    src={product.photoUrl}
                    alt={product.name}
                    className="w-full h-full object-contain"
                    draggable="false"
                  />
                ) : (
                  <>
                    <img
                      src={photoSrc}
                      alt={`${product.name} ${viewSide} view in ${color.name}`}
                      className="w-full h-full object-contain drop-shadow-[0_20px_30px_rgba(11,12,14,0.18)]"
                      draggable="false"
                    />
                    {visibleOnSide.map(({ slotId, design, box }) => (
                      <div
                        key={slotId}
                        className="absolute z-10 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                        style={{
                          top: box.top,
                          left: box.left,
                          width: box.width,
                          aspectRatio: '1 / 1',
                        }}
                      >
                        <EmbroideryArtwork design={design} onLightFabric={!color.isDark} />
                      </div>
                    ))}
                  </>
                )}
              </div>

              {/* Front / Back Switcher Cleanly Below Photography */}
              {!product.photoUrl && (
                <div
                  className="inline-flex border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E]"
                  role="group"
                  aria-label="Product side view"
                >
                  {['front', 'back'].map((side) => {
                    const active = viewSide === side;
                    return (
                      <button
                        key={side}
                        type="button"
                        onClick={() => setViewSide(side)}
                        aria-pressed={active}
                        className={`min-h-[42px] px-4 sm:px-5 py-2 text-xs font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                            : 'text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                        }`}
                      >
                        {side === 'front' ? 'Front view' : 'Back view'}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT 5 COLS: Product Details, Color & Size Selectors, Actions */}
            <div className="md:col-span-6 lg:col-span-5 p-4 sm:p-6 lg:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-5">
                <div>
                  <h1
                    id="pdp-modal-title"
                    className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B0C0E] dark:text-[#F5F5F2]"
                  >
                    {product.name}
                  </h1>
                  <p className="mt-1.5 font-display text-xl font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                    {formatNPR(price)}
                  </p>
                  <p className="mt-2 text-sm text-[#52565E] dark:text-[#9DA1AA] leading-relaxed">
                    {product.subtitle}. Crafted on {garment.fabric.toLowerCase()} with {garment.fitNote.toLowerCase()}.
                  </p>
                </div>

                {/* Color Selector (2x2 full colorway names, zero truncation) */}
                {!product.photoUrl && (
                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                        Color
                      </span>
                      <span className="text-[#52565E] dark:text-[#9DA1AA]">{color.name}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Select garment color">
                      {COLORS.map((c) => {
                        const active = c.id === selectedColorId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setSelectedColorId(c.id)}
                            className={`min-h-[44px] px-3 py-2.5 border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                              active
                                ? 'border-[#0B0C0E] dark:border-[#F5F5F2] bg-[#F2F2EF] dark:bg-[#181B22]'
                                : 'border-[#DFDFDC] dark:border-[#242730] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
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
                            <span className="text-xs font-semibold whitespace-nowrap">{c.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Size Selector + Live Dimensions */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-2.5">
                    <span className="font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]">
                      Size
                    </span>
                    <a
                      href="#fit-visualizer"
                      onClick={handleClose}
                      className="inline-flex items-center gap-1 font-semibold text-[#1F4BFF] dark:text-[#5E86FF] hover:underline"
                    >
                      <Ruler className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>3D fit guide</span>
                    </a>
                  </div>

                  <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Select size">
                    {SIZES.map((sz) => {
                      const active = selectedSize === sz;
                      return (
                        <button
                          key={sz}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setSelectedSize(sz)}
                          className={`py-2.5 border text-sm font-bold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#0B0C0E] dark:border-[#F5F5F2] bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                              : 'border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-2 text-xs text-[#52565E] dark:text-[#9DA1AA] tnum">
                    Size {selectedSize}: Chest {sizeSpec.chestCm} cm, Length {sizeSpec.lengthCm} cm,
                    Shoulder {sizeSpec.shoulderCm} cm
                  </p>
                </div>

                {/* Stitched Embroidery Details */}
                {activeSlots.length > 0 && (
                  <div className="pt-4 border-t border-[#DFDFDC] dark:border-[#242730] space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#52565E] dark:text-[#9DA1AA]">
                      Included embroidery
                    </p>
                    {activeSlots.map((slot) => (
                      <div key={slot.slotId} className="flex items-center justify-between text-xs">
                        <span className="text-[#0B0C0E] dark:text-[#F5F5F2] font-semibold">
                          {slot.label}: {slot.design.name}
                        </span>
                        <span className="text-[#52565E] dark:text-[#9DA1AA] tnum">
                          {Number(slot.design.stitchCount || 0).toLocaleString()} st
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sharp Monochrome CTAs */}
              <div className="space-y-2.5 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[#DFDFDC] dark:border-[#242730]">
                <button
                  type="button"
                  onClick={handleAddToBag}
                  className="btn-press w-full min-h-[46px] py-3.5 px-6 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] text-xs sm:text-sm font-semibold uppercase tracking-[0.08em] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Add to bag ({formatNPR(price)})</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenInStudio}
                  className="btn-press w-full min-h-[44px] py-3 px-6 border border-[#0B0C0E] dark:border-[#F5F5F2] text-[#0B0C0E] dark:text-[#F5F5F2] hover:bg-[#F2F2EF] dark:hover:bg-[#181B22] text-xs font-semibold uppercase tracking-[0.08em] inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Customize in studio</span>
                </button>

                <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA] text-center tnum pt-1">
                  Batch {batch.batchNumber} weekend delivery: {batch.deliveryWindow}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
