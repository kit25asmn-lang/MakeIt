import { useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { formatNPR } from '../data/garments';
import { getBatchStatus } from '../utils/batchSchedule';
import { EmbroideryArtwork } from './EmbroideryArtwork';
import { HeroHoop3D } from './HeroHoop3D';

const HERO_PICKS = [
  { id: 'MI-CN-01', shortLabel: 'Dragon' },
  { id: 'MI-KR-02', shortLabel: 'Baekho' },
  { id: 'MI-CN-03', shortLabel: 'Phoenix' },
  { id: 'MI-AN-03', shortLabel: 'Katana' },
];

export function Hero() {
  const {
    theme,
    currentDesign,
    currentColor,
    setDesignId,
    setPlacementId,
    allDesigns,
    liveGarments,
  } = useStore();

  const heroPicks = useMemo(() => {
    const picked = HERO_PICKS.map((pick) => {
      const design = allDesigns.find((d) => d.id === pick.id);
      return design ? { ...design, shortLabel: pick.shortLabel } : null;
    }).filter(Boolean);

    if (picked.length > 0) return picked;
    return allDesigns.slice(0, 4).map((d) => ({
      ...d,
      shortLabel: d.name.split(' ')[0],
    }));
  }, [allDesigns]);

  const batch = useMemo(() => getBatchStatus(), []);

  return (
    <section
      id="top"
      className="border-b border-[#D4D7D1] dark:border-[#282C36] bg-[#F7F7F5] dark:bg-[#0A0B0E] transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Editorial Column */}
          <div className="lg:col-span-7 text-left">
            <h1 className="font-display font-extrabold text-black dark:text-[#F5F6F3] tracking-[-0.04em] leading-[0.94] text-[2.95rem] sm:text-[4.2rem] lg:text-[5.25rem]">
              Your fit.
              <br />
              Your stitch.
              <br />
              MakeIt.
            </h1>

            <p className="mt-6 text-base sm:text-lg text-[#4B4F56] dark:text-[#A0A6B2] max-w-[52ch] leading-relaxed">
              Choose an oversized tee or heavyweight hoodie, pick from {allDesigns.length} original
              embroidery designs across three placements, check your 3D fit, and get your
              custom piece delivered this weekend anywhere in Nepal.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <a
                href="#customize"
                className="inline-flex items-center justify-center px-7 py-3.5 rounded-full bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] font-semibold text-sm sm:text-base hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white transition-colors"
              >
                Start customizing
              </a>
              <a
                href="#design-vault"
                className="inline-flex items-center justify-center px-7 py-3.5 rounded-full border border-black dark:border-[#F5F6F3]/80 text-black dark:text-[#F5F6F3] font-semibold text-sm sm:text-base hover:bg-[#EAECE8] dark:hover:bg-[#191C23] transition-colors"
              >
                Browse {allDesigns.length} designs
              </a>
            </div>

            {/* Quiet Factual Spec Strip */}
            <div className="mt-10 pt-6 border-t border-[#D4D7D1] dark:border-[#282C36] grid grid-cols-2 sm:grid-cols-3 gap-6 max-w-xl">
              <div>
                <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">Blanks</p>
                <p className="mt-1 text-sm font-semibold text-black dark:text-[#F5F6F3]">
                  {liveGarments.tshirt.fabric.split(' ')[0]} GSM tee, {liveGarments.hoodie.fabric.split(' ')[0]} GSM hoodie
                </p>
              </div>
              <div>
                <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">Starting price</p>
                <p className="mt-1 text-sm font-semibold text-black dark:text-[#F5F6F3] tnum">
                  {formatNPR(liveGarments.tshirt.price)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">Upcoming drop</p>
                <p className="mt-1 text-sm font-semibold text-black dark:text-[#F5F6F3] tnum">
                  {batch.deliveryWindow}
                </p>
              </div>
            </div>
          </div>

          {/* Right Studio Frame: Tactile Embroidery Hoop Showcase */}
          <div className="lg:col-span-5">
            <div className="hero-hoop-enter rounded-md bg-[#EAECE8] dark:bg-[#151820] border border-[#D4D7D1] dark:border-[#282C36] p-5 sm:p-7 fabric-weave">
              <div className="flex items-center justify-between text-xs text-[#4B4F56] dark:text-[#A0A6B2] mb-4">
                <span className="font-medium text-black dark:text-[#F5F6F3]">
                  Live embroidery hoop preview
                </span>
                <span className="tnum">
                  {currentDesign.id} / {currentDesign.stitchCount.toLocaleString()} stitches
                </span>
              </div>

              {/* Interactive 3D Wooden Hoop + Stretched 280 GSM Cotton + Raised Embroidery */}
              <HeroHoop3D design={currentDesign} color={currentColor} />

              {/* Active stitch name + Quick tap switcher */}
              <div className="mt-5 pt-4 border-t border-[#D4D7D1] dark:border-[#282C36]">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <p className="text-sm font-semibold text-black dark:text-[#F5F6F3] leading-tight">
                      {currentDesign.name}
                    </p>
                    <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">
                      {currentDesign.category} stitch on {currentColor.name}
                    </p>
                  </div>
                  <a
                    href="#customize"
                    onClick={() => setPlacementId('left-chest')}
                    className="text-xs font-semibold text-[#1F4BFF] dark:text-[#608CFF] hover:underline shrink-0"
                  >
                    Customize this
                  </a>
                </div>

                {/* Quick-peek design selector */}
                <div className="grid grid-cols-4 gap-2" role="group" aria-label="Sample embroidery designs">
                  {heroPicks.map((item) => {
                    const isActive = item.id === currentDesign.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setDesignId(item.id)}
                        aria-pressed={isActive}
                        title={item.name}
                        className={`p-2 rounded border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-black dark:bg-[#1F4BFF] border-black dark:border-[#1F4BFF] text-white'
                            : 'bg-[#F7F7F5] dark:bg-[#1E222C] border-[#D4D7D1] dark:border-[#2E3340] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3]'
                        }`}
                      >
                        <div className="w-9 h-9">
                          <EmbroideryArtwork
                            design={item}
                            onLightFabric={!isActive && theme !== 'dark'}
                            withRelief={false}
                          />
                        </div>
                        <span className="text-[11px] font-medium truncate w-full text-center">
                          {item.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
