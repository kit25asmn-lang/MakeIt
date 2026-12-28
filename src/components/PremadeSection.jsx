import { useState, useEffect, useMemo } from 'react';
import { ShoppingBag, ArrowUpRight, RotateCw } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  COLORS,
  getColorById,
  computeMultiSlotPrice,
  formatNPR,
} from '../data/garments';
import { PLACEMENT_LAYOUT } from './GarmentPreview';
import { EmbroideryArtwork } from './EmbroideryArtwork';

const FILTERS = [
  { id: 'all', label: 'All collections' },
  { id: 'jersey', label: 'Football Jerseys' },
  { id: 'hoodie', label: 'Hoodies' },
  { id: 'tshirt', label: 'T-Shirts' },
];

const GARMENT_CATEGORY_LABEL = {
  jersey: 'Football Jersey',
  hoodie: 'Heavyweight Hoodie',
  tshirt: 'Oversized T-Shirt',
};

function CollectionCard({ product }) {
  const {
    liveGarments,
    storeSettings,
    resolveDesign,
    addPremadeToCart,
    setSelectedProduct,
  } = useStore();

  const [viewSide, setViewSide] = useState(() => product.defaultView || 'front');

  useEffect(() => {
    setViewSide(product.defaultView || 'front');
  }, [product.id, product.defaultView]);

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

  const primarySide = product.defaultView || 'front';
  const activeSide = !product.photoUrl ? viewSide : primarySide;

  const visibleOnSide = activeSlots.filter((s) => s.box.view === activeSide);
  const photoSrc = `/garments/${product.garmentId}-${activeSide}-${color.id}.webp`;

  return (
    <article className="collection-card-shell group flex flex-col bg-transparent min-w-0">
      {/* Large Unobstructed Editorial Studio Garment Frame (explicit Front/Back button — never flips on hover) */}
      <div className="relative w-full aspect-square sm:aspect-[4/5] bg-[#F2F2EF] dark:bg-[#14161C] border border-[#DFDFDC] dark:border-[#242730] group-hover:border-[#0B0C0E] dark:group-hover:border-[#F5F5F2] transition-colors overflow-hidden">
        <button
          type="button"
          onClick={() => setSelectedProduct(product)}
          aria-label={`View ${product.name} product details`}
          className="w-full h-full flex items-center justify-center p-4 sm:p-8 cursor-pointer"
        >
          {product.photoUrl ? (
            <img
              src={product.photoUrl}
              alt={product.name}
              loading="lazy"
              className="w-full h-full object-contain"
              draggable="false"
            />
          ) : (
            <div className="relative w-full max-w-[330px] aspect-square">
              <img
                src={photoSrc}
                alt={`${product.name} ${activeSide} view in ${color.name}`}
                loading="lazy"
                className="w-full h-full object-contain drop-shadow-[0_18px_28px_rgba(11,12,14,0.16)]"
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
        </button>

        {!product.photoUrl && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setViewSide((prev) => (prev === 'front' ? 'back' : 'front'));
            }}
            aria-label={
              activeSide === 'front'
                ? `Turn ${product.name} to back view`
                : `Turn ${product.name} to front view`
            }
            aria-pressed={activeSide === 'back'}
            className="btn-press absolute top-2.5 right-2.5 z-10 min-h-[38px] sm:min-h-[32px] px-2.5 py-1 bg-[#FAFAFA]/92 dark:bg-[#0B0C0E]/90 border border-[#DFDFDC] dark:border-[#242730] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] text-[#0B0C0E] dark:text-[#F5F5F2] text-[11px] font-semibold uppercase tracking-[0.06em] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCw className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{activeSide === 'front' ? 'Back view' : 'Front view'}</span>
          </button>
        )}
      </div>

      {/* Clean Editorial Typography & Actions Below Photography */}
      <div className="pt-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedProduct(product)}
              className="text-left min-h-[36px] py-1 font-display text-base sm:text-[17px] font-bold tracking-tight text-[#0B0C0E] dark:text-[#F5F5F2] hover:text-[#1F4BFF] dark:hover:text-[#5E86FF] transition-colors cursor-pointer leading-snug"
            >
              {product.name}
            </button>
            <span className="font-display text-sm sm:text-base font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum shrink-0">
              {formatNPR(price)}
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#52565E] dark:text-[#9DA1AA]">
            <span>
              {GARMENT_CATEGORY_LABEL[product.garmentId] || garment.shortName}, {color.name}
            </span>
            <div className="flex items-center gap-1" aria-label="Available colorways">
              {COLORS.map((c) => (
                <span
                  key={c.id}
                  title={c.name}
                  className={`w-3 h-3 border ${
                    c.id === color.id
                      ? 'border-[#0B0C0E] dark:border-[#F5F5F2] scale-110'
                      : 'border-black/20 dark:border-white/20 opacity-65'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Crisp Architectural Row Actions (container-aware: stacks automatically in ultra-narrow columns) */}
        <div className="collection-card-actions pt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedProduct(product)}
            className="btn-press flex-1 min-h-[44px] py-2.5 px-3 border border-[#0B0C0E] dark:border-[#F5F5F2] text-[#0B0C0E] dark:text-[#F5F5F2] hover:bg-[#0B0C0E] hover:text-[#F5F5F2] dark:hover:bg-[#F5F5F2] dark:hover:text-[#0B0C0E] text-xs font-semibold uppercase tracking-[0.07em] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span>Select size</span>
            <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => addPremadeToCart(product, 'L')}
            aria-label={`Quick add ${product.name} size L to bag`}
            title="Quick add Size L"
            className="btn-press min-h-[44px] py-2.5 px-3.5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.07em] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Add L</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export function PremadeSection() {
  const { allPremadeProducts, collectionFilter, setCollectionFilter } = useStore();

  const counts = useMemo(
    () => ({
      all: allPremadeProducts.length,
      jersey: allPremadeProducts.filter((p) => p.garmentId === 'jersey').length,
      hoodie: allPremadeProducts.filter((p) => p.garmentId === 'hoodie').length,
      tshirt: allPremadeProducts.filter((p) => p.garmentId === 'tshirt').length,
    }),
    [allPremadeProducts],
  );

  const visibleDrops = useMemo(() => {
    if (collectionFilter === 'all') return allPremadeProducts;
    return allPremadeProducts.filter((p) => p.garmentId === collectionFilter);
  }, [allPremadeProducts, collectionFilter]);

  return (
    <section
      id="ready-made"
      aria-labelledby="premade-heading"
      className="bg-[#FAFAFA] dark:bg-[#0B0C0E] border-b border-[#DFDFDC] dark:border-[#242730] transition-colors duration-200"
    >
      <div className="max-w-[1400px] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-26">
        {/* Stacked Editorial Heading */}
        <div className="mb-8 sm:mb-10">
          <h2
            id="premade-heading"
            className="font-display text-[clamp(1.85rem,1.3rem+2.2vw,3rem)] font-extrabold tracking-[-0.03em] text-[#0B0C0E] dark:text-[#F5F5F2]"
          >
            Collections
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#52565E] dark:text-[#9DA1AA] max-w-[56ch] leading-relaxed">
            Ready-to-stitch football jerseys, heavyweight hoodies, and boxy tees. Tap any piece to
            switch colors, check exact measurements, or open it in the custom studio.
          </p>

          {/* Architectural Underlined Collection Filter Tabs (single-row swipe strip on mobile) */}
          <div
            className="mt-6 sm:mt-8 border-b border-[#DFDFDC] dark:border-[#242730] flex overflow-x-auto no-scrollbar gap-6 sm:gap-8 -mx-4 px-4 sm:mx-0 sm:px-0"
            role="tablist"
            aria-label="Filter garment collections"
          >
            {FILTERS.map((f) => {
              const active = collectionFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCollectionFilter(f.id)}
                  className={`min-h-[44px] py-2.5 text-xs sm:text-sm font-semibold uppercase tracking-[0.08em] border-b-2 -mb-px transition-colors cursor-pointer tnum whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#0B0C0E] dark:border-[#F5F5F2] text-[#0B0C0E] dark:text-[#F5F5F2]'
                      : 'border-transparent text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  {f.label} ({counts[f.id]})
                </button>
              );
            })}
          </div>
        </div>

        {/* Responsive Multi-Ratio Editorial Product Grid (1 col tiny, 2 col tablet/landscape, 3 col laptop, 4 col 21:9 ultrawide) */}
        {visibleDrops.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-x-5 lg:gap-x-6 gap-y-10 sm:gap-y-12">
            {visibleDrops.map((product) => (
              <CollectionCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] p-12 text-center">
            <p className="font-display text-lg font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
              No pieces in this collection yet
            </p>
            <p className="mt-1 text-sm text-[#52565E] dark:text-[#9DA1AA]">
              Switch to All collections or build a custom garment directly below.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
