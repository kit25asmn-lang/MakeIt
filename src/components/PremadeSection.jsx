import { useState, useMemo } from 'react';
import { ShoppingBag, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SIZES, getColorById, computeMultiSlotPrice, formatNPR } from '../data/garments';
import { PLACEMENT_LAYOUT } from './GarmentPreview';
import { EmbroideryArtwork } from './EmbroideryArtwork';

const FILTERS = [
  { id: 'all', label: 'All drops' },
  { id: 'hoodie', label: 'Hoodies' },
  { id: 'tshirt', label: 'T-shirts' },
];

function PremadeCard({ product }) {
  const {
    liveGarments,
    storeSettings,
    resolveDesign,
    addPremadeToCart,
    loadPremadeIntoCustomizer,
  } = useStore();

  const [viewSide, setViewSide] = useState(product.defaultView || 'front');
  const [selectedSize, setSelectedSize] = useState('L');

  const garment = liveGarments[product.garmentId] || liveGarments.hoodie;
  const color = getColorById(product.colorId);
  const price =
    product.priceOverrideNpr != null && Number(product.priceOverrideNpr) > 0
      ? Math.round(Number(product.priceOverrideNpr))
      : computeMultiSlotPrice(product.garmentId, product.slotDesigns, storeSettings);
  const layoutMap = PLACEMENT_LAYOUT[product.garmentId] || PLACEMENT_LAYOUT.hoodie;

  const activeSlots = useMemo(() => {
    return ['left-chest', 'center-chest', 'back-print']
      .map((slotId) => {
        const dId = product.slotDesigns?.[slotId];
        if (!dId) return null;
        const design = resolveDesign(dId);
        const box = layoutMap[slotId];
        if (!design || !box) return null;
        return { slotId, design, box };
      })
      .filter(Boolean);
  }, [product.slotDesigns, resolveDesign, layoutMap]);

  const visibleOnSide = activeSlots.filter((s) => s.box.view === viewSide);
  const photoSrc = `/garments/${product.garmentId}-${viewSide}-${color.id}.webp`;
  const gsm = garment.fabric.split(' ')[0];

  return (
    <article className="rounded-md bg-white dark:bg-[#161920] border border-[#D4D7D1] dark:border-[#282C36] flex flex-col overflow-hidden transition-colors">
      {/* Studio Photorealistic Garment Frame with Front / Back Switch */}
      <div className="relative bg-[#EAECE8] dark:bg-[#222630] fabric-weave p-4 aspect-square flex items-center justify-center overflow-hidden">
        {/* Tag Pill */}
        {product.tag && (
          <span className="absolute top-3 left-3 z-10 px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-[#0F1116]/90 border border-[#D4D7D1] dark:border-[#323746] text-[11px] font-semibold text-black dark:text-[#F5F6F3]">
            {product.tag}
          </span>
        )}

        {/* Front / Back Flip Control (shown on studio blank mockups) */}
        {!product.photoUrl && (
          <div
            className="absolute top-3 right-3 z-10 inline-flex rounded bg-white/90 dark:bg-[#0F1116]/90 border border-[#D4D7D1] dark:border-[#323746] p-0.5 text-[11px] font-semibold"
            role="group"
            aria-label={`View side for ${product.name}`}
          >
            <button
              type="button"
              onClick={() => setViewSide('front')}
              aria-pressed={viewSide === 'front'}
              className={`px-2 py-0.5 rounded-xs transition-colors cursor-pointer ${
                viewSide === 'front'
                  ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                  : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
              }`}
            >
              Front
            </button>
            <button
              type="button"
              onClick={() => setViewSide('back')}
              aria-pressed={viewSide === 'back'}
              className={`px-2 py-0.5 rounded-xs transition-colors cursor-pointer ${
                viewSide === 'back'
                  ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                  : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
              }`}
            >
              Back
            </button>
          </div>
        )}

        {/* Custom Uploaded Photo OR Garment Blank + Calibrated Real Embroidery Overlay */}
        {product.photoUrl ? (
          <img
            src={product.photoUrl}
            alt={product.name}
            loading="lazy"
            className="w-full h-full object-contain rounded drop-shadow-[0_12px_18px_rgba(0,0,0,0.2)]"
            draggable="false"
          />
        ) : (
          <div className="relative w-full h-full max-w-[270px] max-h-[270px] aspect-square">
            <img
              src={photoSrc}
              alt={`${product.name} ${viewSide} view in ${color.name}`}
              loading="lazy"
              className="w-full h-full object-contain drop-shadow-[0_14px_20px_rgba(0,0,0,0.22)]"
              draggable="false"
            />

            {visibleOnSide.map(({ slotId, design, box }) => (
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
                <EmbroideryArtwork design={design} onLightFabric={!color.isDark} />
              </div>
            ))}
          </div>
        )}

        {/* Bottom Colorway Chip */}
        <div className="absolute bottom-2.5 left-3 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white/88 dark:bg-[#0F1116]/90 border border-[#D4D7D1] dark:border-[#323746] text-[11px] font-medium text-black dark:text-[#F5F6F3]">
          <span
            className="w-2.5 h-2.5 rounded-full border border-black/25 dark:border-white/30 shrink-0"
            style={{ backgroundColor: color.hex }}
            aria-hidden="true"
          />
          <span>{color.name}</span>
        </div>
      </div>

      {/* Product Info, Size Selector & Instant Actions */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-base font-extrabold text-black dark:text-[#F5F6F3] leading-snug">
              {product.name}
            </h3>
            <span className="font-display text-base font-extrabold text-black dark:text-[#F5F6F3] tnum shrink-0">
              {formatNPR(price)}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#4B4F56] dark:text-[#A0A6B2] leading-snug">{product.subtitle}</p>
          <p className="mt-1 text-[11px] text-[#4B4F56] dark:text-[#8E95A3] tnum">
            {gsm} GSM {product.garmentId === 'hoodie' ? 'loopback fleece' : 'combed cotton'},{' '}
            {activeSlots.length} {activeSlots.length === 1 ? 'embroidery' : 'embroideries'}
          </p>
        </div>

        <div className="space-y-2.5">
          {/* Quick Size Selector */}
          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={`Size for ${product.name}`}>
            {SIZES.map((sz) => {
              const active = selectedSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setSelectedSize(sz)}
                  aria-pressed={active}
                  className={`py-1.5 rounded border text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'border-black dark:border-[#F5F6F3] bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                      : 'border-[#D4D7D1] dark:border-[#2D323E] bg-[#F7F7F5] dark:bg-[#1E222B] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3]'
                  }`}
                >
                  {sz}
                </button>
              );
            })}
          </div>

          {/* Primary Add to Bag + Secondary Customize */}
          <button
            type="button"
            onClick={() => addPremadeToCart(product, selectedSize)}
            className="w-full py-2.5 px-4 rounded-full bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] text-xs sm:text-sm font-semibold hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add to bag (Size {selectedSize})</span>
          </button>

          <button
            type="button"
            onClick={() => loadPremadeIntoCustomizer(product, selectedSize)}
            className="w-full py-2 px-3 rounded-full border border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#1D2029] text-xs font-semibold text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
            <span>Edit in customizer</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export function PremadeSection() {
  const { allPremadeProducts } = useStore();
  const [filter, setFilter] = useState('all');

  const counts = useMemo(
    () => ({
      all: allPremadeProducts.length,
      hoodie: allPremadeProducts.filter((p) => p.garmentId === 'hoodie').length,
      tshirt: allPremadeProducts.filter((p) => p.garmentId === 'tshirt').length,
    }),
    [allPremadeProducts],
  );

  const visibleDrops = useMemo(() => {
    if (filter === 'all') return allPremadeProducts;
    return allPremadeProducts.filter((p) => p.garmentId === filter);
  }, [allPremadeProducts, filter]);

  return (
    <section
      id="ready-made"
      aria-labelledby="premade-heading"
      className="bg-[#F7F7F5] dark:bg-[#0A0B0E] border-b border-[#D4D7D1] dark:border-[#282C36] transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 lg:py-20">
        {/* Section Header + Category Tabs */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8">
          <div>
            <h2
              id="premade-heading"
              className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-black dark:text-[#F5F6F3]"
            >
              Pre-made hoodies and T-shirts
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B4F56] dark:text-[#A0A6B2] max-w-[58ch]">
              Skip building from scratch. Pick a studio-styled heavyweight blank stitched for this
              Friday’s batch, or open any piece in the customizer to swap colors and embroidery.
            </p>
          </div>

          <div
            className="inline-flex self-start md:self-auto rounded bg-[#EAECE8] dark:bg-[#14161B] border border-[#D4D7D1] dark:border-[#282C36] p-1"
            role="tablist"
            aria-label="Filter pre-made garments"
          >
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(f.id)}
                  className={`px-3.5 py-1.5 rounded-xs text-xs sm:text-sm font-semibold transition-colors cursor-pointer tnum ${
                    active
                      ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                      : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
                  }`}
                >
                  {f.label} ({counts[f.id]})
                </button>
              );
            })}
          </div>
        </div>

        {/* Curated Drops Grid */}
        {visibleDrops.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {visibleDrops.map((product) => (
              <PremadeCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="rounded-md bg-white dark:bg-[#161920] border border-[#D4D7D1] dark:border-[#282C36] p-10 text-center">
            <p className="font-display text-lg font-bold text-black dark:text-[#F5F6F3]">
              No ready-made pieces in this category yet
            </p>
            <p className="mt-1 text-sm text-[#4B4F56] dark:text-[#A0A6B2]">
              Build your own embroidered hoodie or tee right below in the customizer.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
