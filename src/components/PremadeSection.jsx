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
  { id: 'all', label: 'All Pieces' },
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
    <article className="collection-card-shell group flex flex-col min-w-0 rounded-2xl bg-[#121215] border border-white/[0.08] hover:border-white/20 overflow-hidden transition-all duration-200">
      {/* Studio Garment Frame (explicit Front/Back button — never flips on hover) */}
      <div
        className="relative w-full aspect-square sm:aspect-[4/5] overflow-hidden"
        style={{
          background: 'radial-gradient(circle at 50% 45%, #1E1E24 0%, #121215 72%)',
        }}
      >
        <button
          type="button"
          onClick={() => setSelectedProduct(product)}
          aria-label={`View ${product.name} product details`}
          className="w-full h-full flex items-center justify-center p-5 sm:p-8 cursor-pointer"
        >
          {product.photoUrl ? (
            <img
              src={product.photoUrl}
              alt={product.name}
              loading="lazy"
              className="w-full h-full object-contain transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
              draggable="false"
            />
          ) : (
            <div className="relative w-full max-w-[320px] aspect-square transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]">
              <img
                src={photoSrc}
                alt={`${product.name} ${activeSide} view in ${color.name}`}
                loading="lazy"
                className="w-full h-full object-contain"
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
            className="absolute top-3 right-3 z-10 min-h-[34px] px-3 py-1 rounded-full studio-panel hover:border-white/25 text-[#FAFAFA] text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150"
          >
            <RotateCw className="w-3 h-3 text-[#A1A1AA] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{activeSide === 'front' ? 'Back view' : 'Front view'}</span>
          </button>
        )}
      </div>

      {/* Typography & Actions */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4 border-t border-white/[0.06]">
        <div>
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedProduct(product)}
              className="text-left font-semibold text-sm sm:text-[15px] tracking-[-0.02em] text-[#FAFAFA] hover:text-white/75 transition-colors cursor-pointer leading-snug"
            >
              {product.name}
            </button>
            <span className="font-mono text-xs sm:text-sm font-semibold text-[#FAFAFA] tnum shrink-0">
              {formatNPR(price)}
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-xs text-[#71717A]">
              {GARMENT_CATEGORY_LABEL[product.garmentId] || garment.shortName} · {color.name}
            </span>
            <div className="flex items-center gap-1.5" aria-label="Available colorways">
              {COLORS.map((c) => (
                <span
                  key={c.id}
                  title={c.name}
                  className={`w-2.5 h-2.5 rounded-full border border-white/20 ${
                    c.id === color.id ? 'ring-1 ring-white ring-offset-1 ring-offset-[#121215]' : 'opacity-60'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="collection-card-actions flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedProduct(product)}
            className="flex-1 min-h-[40px] py-2 px-3 rounded-xl border border-white/[0.1] bg-[#18181B] hover:border-white/25 text-[#FAFAFA] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors duration-150"
          >
            <span>Select size</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => addPremadeToCart(product, 'L')}
            aria-label={`Quick add ${product.name} size L to bag`}
            title="Quick add Size L"
            className="studio-cta min-h-[40px] py-2 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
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
      className="bg-[#09090B] border-b border-white/[0.08]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16 sm:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <span className="studio-label block mb-2">Archive & Ready-to-Stitch</span>
            <h2
              id="premade-heading"
              className="text-[clamp(1.75rem,1.25rem+2vw,2.75rem)] font-bold tracking-[-0.03em] text-[#FAFAFA] leading-[1.06]"
            >
              Curated Studio Drops
            </h2>
            <p className="mt-2.5 text-sm text-[#71717A] max-w-[54ch] leading-relaxed">
              Pre-configured heavyweight hoodies, boxy tees, and matchday jerseys. Open any piece to switch colors or customize further in 3D.
            </p>
          </div>

          <div
            className="flex overflow-x-auto no-scrollbar gap-2 pb-1"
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
                  className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-medium transition-all duration-150 cursor-pointer tnum whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[#09090B]'
                      : 'bg-[#121215] text-[#A1A1AA] border border-white/[0.08] hover:border-white/20 hover:text-[#FAFAFA]'
                  }`}
                >
                  {f.label} <span className="font-mono opacity-70 ml-1">{counts[f.id]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {visibleDrops.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 lg:gap-6">
            {visibleDrops.map((product) => (
              <CollectionCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-12 text-center">
            <p className="text-base font-semibold text-[#FAFAFA]">
              No pieces in this collection yet
            </p>
            <p className="mt-1 text-xs text-[#71717A]">
              Switch to All Pieces or configure a custom garment in the 3D Studio above.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
