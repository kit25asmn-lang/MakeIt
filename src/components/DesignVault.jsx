import { useState, useMemo } from 'react';
import { Search, Check, ArrowUp, X } from 'lucide-react';
import { DESIGN_CATEGORIES } from '../data/designs';
import { useStore } from '../context/StoreContext';
import { EmbroideryArtwork } from './EmbroideryArtwork';

const PAGE_SIZE = 84;

export function DesignVault() {
  const { designId, setDesignId, currentPlacement, allDesigns, showToast } = useStore();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [previewOnLight, setPreviewOnLight] = useState(false);
  const [pickedDesign, setPickedDesign] = useState(null);

  const categoryCounts = useMemo(() => {
    const counts = {
      All: allDesigns.length,
    };
    for (const d of allDesigns) {
      counts[d.category] = (counts[d.category] || 0) + 1;
    }
    return counts;
  }, [allDesigns]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDesigns.filter((d) => {
      if (category !== 'All' && d.category !== category) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.tags.some((tag) => tag.includes(q))
      );
    });
  }, [allDesigns, search, category]);

  const visibleDesigns = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  const handleSelectDesign = (design) => {
    setDesignId(design.id);
    setPickedDesign(design);
  };

  const handleConfirmVaultDesign = () => {
    if (pickedDesign) {
      showToast(`Confirmed ${pickedDesign.name} on ${currentPlacement.name.toLowerCase()}`);
    }
    setPickedDesign(null);
    const stage = document.getElementById('customize-stage') || document.getElementById('customize');
    if (stage) {
      stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <section
      id="design-vault"
      aria-labelledby="vault-heading"
      className="border-b border-[#D4D7D1] dark:border-[#282C36] bg-[#F7F7F5] dark:bg-[#0A0B0E] transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 lg:py-20">
        {/* Header Row */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div>
            <h2
              id="vault-heading"
              className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-black dark:text-[#F5F6F3]"
            >
              Design vault ({allDesigns.length} stitches)
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B4F56] dark:text-[#A0A6B2] max-w-[60ch]">
              Tap any embroidery design to stitch it directly onto your live blank above.
              Filter by style, search by keyword, or preview thread contrast on light and dark fabric.
            </p>
          </div>

          {/* Fabric Backdrop Toggle */}
          <div
            className="inline-flex self-start lg:self-auto rounded bg-[#EAECE8] dark:bg-[#14161B] border border-[#D4D7D1] dark:border-[#282C36] p-1"
            role="group"
            aria-label="Preview thread backdrop"
          >
            <button
              type="button"
              onClick={() => setPreviewOnLight(false)}
              aria-pressed={!previewOnLight}
              className={`px-3 py-1.5 rounded-xs text-xs font-semibold transition-colors cursor-pointer ${
                !previewOnLight
                  ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                  : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
              }`}
            >
              Dark fabric
            </button>
            <button
              type="button"
              onClick={() => setPreviewOnLight(true)}
              aria-pressed={previewOnLight}
              className={`px-3 py-1.5 rounded-xs text-xs font-semibold transition-colors cursor-pointer ${
                previewOnLight
                  ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E]'
                  : 'text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3]'
              }`}
            >
              Off-white fabric
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          {/* Categories */}
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Vault categories">
            {DESIGN_CATEGORIES.filter(
              (cat) => cat === 'All' || (categoryCounts[cat] || 0) > 0,
            ).map((cat) => {
              const active = cat === category;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setCategory(cat);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`px-3.5 py-2 rounded text-xs sm:text-sm font-semibold border transition-colors cursor-pointer tnum ${
                    active
                      ? 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] border-black dark:border-[#F5F6F3]'
                      : 'bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3] border-[#D4D7D1] dark:border-[#2D323E] hover:border-black dark:hover:border-[#F5F6F3]'
                  }`}
                >
                  {cat} ({categoryCounts[cat] || 0})
                </button>
              );
            })}
          </div>

          {/* Search */}
          <div className="relative w-full md:w-72 shrink-0">
            <Search
              className="w-4 h-4 text-[#4B4F56] dark:text-[#A0A6B2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Search vault by name or tag"
              aria-label="Search full design vault"
              className="w-full pl-9 pr-3 py-2 rounded border border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#191C23] text-sm text-black dark:text-[#F5F6F3] placeholder:text-[#4B4F56]/70 dark:placeholder:text-[#7D8492] focus:border-black dark:focus:border-[#F5F6F3] focus:outline-none"
            />
          </div>
        </div>

        {/* Grid */}
        {visibleDesigns.length > 0 ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
              {visibleDesigns.map((d) => {
                const isSelected = d.id === designId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => handleSelectDesign(d)}
                    aria-pressed={isSelected}
                    className={`group rounded-md border text-left overflow-hidden transition-colors cursor-pointer flex flex-col ${
                      isSelected
                        ? 'border-[#1F4BFF] ring-1 ring-[#1F4BFF] bg-white dark:bg-[#191C23]'
                        : 'border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#191C23] hover:border-black dark:hover:border-[#F5F6F3]'
                    }`}
                  >
                    {/* Stitch Canvas */}
                    <div
                      className={`relative aspect-square p-4 flex items-center justify-center transition-colors ${
                        previewOnLight ? 'bg-[#ECEAE2]' : 'bg-[#16171A]'
                      }`}
                    >
                      <div className="w-full h-full max-w-[110px] max-h-[110px]">
                        <EmbroideryArtwork design={d} onLightFabric={previewOnLight} />
                      </div>

                      {isSelected && (
                        <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1F4BFF] text-white text-[10px] font-semibold">
                          <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />
                          <span>Active</span>
                        </span>
                      )}
                    </div>

                    {/* Details */}
                    <div className="p-2.5 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-xs font-semibold text-black dark:text-[#F5F6F3] leading-snug line-clamp-1" title={d.name}>
                          {d.name}
                        </p>
                        <p className="text-[11px] text-[#4B4F56] dark:text-[#A0A6B2] mt-0.5">
                          {d.category}
                        </p>
                      </div>
                      <div className="mt-2 pt-2 border-t border-[#EAECE8] dark:border-[#262A34] flex items-center justify-between text-[11px] text-[#4B4F56] dark:text-[#8E95A3] tnum">
                        <span>{d.id}</span>
                        <span>{d.stitchCount.toLocaleString()} st</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-[#D4D7D1] dark:border-[#282C36]">
              <p className="text-sm text-[#4B4F56] dark:text-[#A0A6B2] tnum">
                Showing {visibleDesigns.length} of {filtered.length} designs
              </p>

              <div className="flex flex-wrap items-center gap-3">
                {hasMore && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                    className="px-6 py-2.5 rounded-full bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] text-sm font-semibold hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Load 24 more designs
                  </button>
                )}
                {hasMore && filtered.length - visibleCount > PAGE_SIZE && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount(filtered.length)}
                    className="px-5 py-2.5 rounded-full border border-black dark:border-[#F5F6F3]/80 text-black dark:text-[#F5F6F3] text-sm font-semibold hover:bg-[#EAECE8] dark:hover:bg-[#191C23] transition-colors cursor-pointer"
                  >
                    Show all {filtered.length}
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="rounded-md border border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#191C23] p-10 text-center">
            <p className="text-base font-semibold text-black dark:text-[#F5F6F3]">
              No embroidery designs found for "{search}"
            </p>
            <p className="mt-1 text-sm text-[#4B4F56] dark:text-[#A0A6B2]">
              Try searching a theme like Dragon, Oni, Tiger, Tokyo, Samurai, Brush, or switch back to All categories.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategory('All');
                setVisibleCount(PAGE_SIZE);
              }}
              className="mt-4 px-5 py-2 rounded-full bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] text-sm font-semibold hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white transition-colors cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Floating Confirm Bar when picking a design from the full vault below */}
      {pickedDesign && (
        <div
          role="region"
          aria-label="Confirm selected embroidery design"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-xl rounded-full bg-black dark:bg-[#191C23] text-white border border-white/15 dark:border-[#1F4BFF]/60 shadow-2xl px-3.5 py-2.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#141517] border border-white/15 p-1 flex items-center justify-center shrink-0">
              <EmbroideryArtwork design={pickedDesign} withRelief={false} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-[#93B4FF] font-semibold leading-tight truncate">
                Applied to {currentPlacement.name}
              </p>
              <p className="text-xs sm:text-sm font-bold text-white truncate">
                {pickedDesign.name}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleConfirmVaultDesign}
              className="px-4 py-2 rounded-full bg-[#1F4BFF] hover:bg-[#1438CC] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              <span>Confirm & view garment</span>
              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setPickedDesign(null)}
              aria-label="Dismiss confirm bar"
              className="p-1.5 rounded-full text-[#9DA3AE] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
