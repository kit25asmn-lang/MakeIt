import { useState, useEffect, useMemo, useRef } from 'react';
import { X, ShoppingBag, SlidersHorizontal, Ruler } from 'lucide-react';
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
        <div className="dialog-sheet-center w-full max-w-5xl max-h-[100dvh] sm:max-h-[90dvh] bg-[#121215]/95 backdrop-blur-2xl text-[#FAFAFA] border border-white/[0.08] sm:rounded-2xl flex flex-col overflow-hidden">
          <div className="px-5 sm:px-6 h-14 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
            <span className="studio-label">{garment.name}</span>
            <button
              type="button"
              autoFocus
              onClick={handleClose}
              aria-label="Close product view"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/25 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll grid grid-cols-1 md:grid-cols-12">
            {/* LEFT: Studio Photography Stage */}
            <div
              className="md:col-span-6 lg:col-span-7 border-b md:border-b-0 md:border-r border-white/[0.08] p-5 sm:p-8 flex flex-col items-center justify-center gap-4"
              style={{
                background: 'radial-gradient(circle at 50% 45%, #1E1E24 0%, #0E0E11 75%)',
              }}
            >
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
                      className="w-full h-full object-contain"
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

              {!product.photoUrl && (
                <div
                  className="inline-flex p-1 rounded-full bg-[#09090B]/90 border border-white/[0.08]"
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
                        className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                          active ? 'bg-white text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {side === 'front' ? 'Front' : 'Back'}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT: Details, Circular Swatches, Size Selector */}
            <div className="md:col-span-6 lg:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div>
                  <h1
                    id="pdp-modal-title"
                    className="text-2xl font-bold tracking-[-0.03em] text-[#FAFAFA]"
                  >
                    {product.name}
                  </h1>
                  <p className="mt-1.5 font-mono text-lg font-bold text-[#FAFAFA] tnum">
                    {formatNPR(price)}
                  </p>
                  <p className="mt-2.5 text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                    {product.subtitle}. Crafted on {garment.fabric.toLowerCase()} with{' '}
                    {garment.fitNote.toLowerCase()}.
                  </p>
                </div>

                {!product.photoUrl && (
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="studio-label">Colorway</span>
                      <span className="text-xs font-medium text-[#FAFAFA]">{color.name}</span>
                    </div>
                    <div className="flex items-center gap-3.5 py-1" role="radiogroup" aria-label="Select garment color">
                      {COLORS.map((c) => {
                        const active = c.id === selectedColorId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={c.name}
                            onClick={() => setSelectedColorId(c.id)}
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
                )}

                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="studio-label">Size</span>
                    <a
                      href="#fit-visualizer"
                      onClick={handleClose}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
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
                          className={`h-10 rounded-xl font-mono text-xs font-semibold transition-all duration-150 cursor-pointer ${
                            active
                              ? 'bg-white text-[#09090B]'
                              : 'bg-[#18181B] text-[#FAFAFA] border border-white/[0.08] hover:border-white/25'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-2 font-mono text-[11px] text-[#71717A] tnum">
                    {selectedSize}: Chest {sizeSpec.chestCm} cm · Length {sizeSpec.lengthCm} cm · Shoulder{' '}
                    {sizeSpec.shoulderCm} cm
                  </p>
                </div>

                {activeSlots.length > 0 && (
                  <div className="pt-4 border-t border-white/[0.08] space-y-2">
                    <span className="studio-label block">Included Embroidery</span>
                    {activeSlots.map((slot) => (
                      <div key={slot.slotId} className="flex items-center justify-between text-xs">
                        <span className="text-[#FAFAFA] font-medium">
                          {slot.label}: {slot.design.name}
                        </span>
                        <span className="font-mono text-[#71717A] tnum">
                          {Number(slot.design.stitchCount || 0).toLocaleString()} st
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleAddToBag}
                  className="studio-cta w-full h-11 px-6 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Add to Cart · {formatNPR(price)}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenInStudio}
                  className="w-full h-11 px-6 rounded-xl border border-white/[0.12] bg-[#18181B] hover:border-white/30 text-[#FAFAFA] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Customize in studio</span>
                </button>

                <p className="font-mono text-[11px] text-[#71717A] text-center tnum pt-1">
                  Batch {batch.batchNumber} · {batch.deliveryWindow}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
