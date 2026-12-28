import { ArrowRight } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatNPR } from '../data/garments';

export function Hero() {
  const { liveGarments, setCollectionFilter } = useStore();

  const handleJumpCollection = (filterId) => {
    setCollectionFilter(filterId);
    const el = document.getElementById('ready-made');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const collectionLinks = [
    {
      id: 'jersey',
      title: 'Football Jerseys',
      spec: `${liveGarments.jersey.fabric}, from ${formatNPR(liveGarments.jersey.price)}`,
    },
    {
      id: 'hoodie',
      title: 'Heavyweight Hoodies',
      spec: `${liveGarments.hoodie.fabric}, from ${formatNPR(liveGarments.hoodie.price)}`,
    },
    {
      id: 'tshirt',
      title: 'Oversized T-Shirts',
      spec: `${liveGarments.tshirt.fabric}, from ${formatNPR(liveGarments.tshirt.price)}`,
    },
  ];

  return (
    <section id="top" className="border-b border-[#DFDFDC] dark:border-[#242730]">
      {/* Full-Bleed Monochrome Editorial Campaign Banner */}
      <div className="relative min-h-[min(74dvh,590px)] lg:min-h-[min(84dvh,760px)] w-full overflow-hidden bg-[#101216] flex items-end lg:items-center">
        <img
          src="/editorial/hero-campaign.webp"
          alt="MakeIt heavyweight black hoodie and monochrome jacquard football jersey in concrete studio"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-[70%_20%] sm:object-[64%_22%]"
        />

        {/* Directional readability scrim preserving crisp photography on the right */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0B0C0E]/92 via-[#0B0C0E]/55 to-[#0B0C0E]/20 lg:bg-gradient-to-r lg:from-[#0B0C0E]/90 lg:via-[#0B0C0E]/55 lg:to-transparent"
        />

        <div className="relative z-10 max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-8 sm:pt-16 sm:pb-14 lg:py-20">
          <div className="max-w-xl">
            <h1 className="editorial-enter font-display font-extrabold text-[#F5F5F2] tracking-[-0.04em] leading-[0.95] text-[2.45rem] sm:text-[4.1rem] lg:text-[4.75rem]">
              Heavyweight blanks.
              <br />
              Matchday stitches.
            </h1>

            <p className="editorial-enter editorial-enter-delay-1 mt-5 text-base sm:text-lg text-[#D6D8DD] max-w-[44ch] leading-relaxed">
              Oversized tees, 440 GSM hoodies, and boxy football jerseys stitched to order weekly
              in Kathmandu.
            </p>

            <div className="editorial-enter editorial-enter-delay-2 mt-6 sm:mt-8 flex flex-wrap items-center gap-3">
              <a
                href="#ready-made"
                onClick={() => setCollectionFilter('all')}
                className="btn-press inline-flex items-center justify-center gap-2 px-7 py-3.5 bg-[#F5F5F2] text-[#0B0C0E] hover:bg-[#1F4BFF] hover:text-[#F5F5F2] font-semibold text-sm uppercase tracking-[0.08em] whitespace-nowrap"
              >
                <span>Shop collections</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </a>
              <a
                href="#customize"
                className="btn-press inline-flex items-center justify-center px-7 py-3.5 border border-[#F5F5F2]/80 bg-[#0B0C0E]/40 text-[#F5F5F2] hover:bg-[#F5F5F2] hover:text-[#0B0C0E] font-semibold text-sm uppercase tracking-[0.08em] whitespace-nowrap"
              >
                Custom studio
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Architectural 3-Collection Directory Strip */}
      <div className="bg-[#FAFAFA] dark:bg-[#0B0C0E] transition-colors duration-200">
        <div className="max-w-[1400px] mx-auto grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#DFDFDC] dark:divide-[#242730]">
          {collectionLinks.map((col) => (
            <button
              key={col.id}
              type="button"
              onClick={() => handleJumpCollection(col.id)}
              className="group px-4 sm:px-6 lg:px-10 py-5 text-left flex items-center justify-between gap-4 hover:bg-[#F2F2EF] dark:hover:bg-[#121419] transition-colors cursor-pointer"
            >
              <div>
                <span className="block font-display text-base sm:text-lg font-extrabold tracking-tight text-[#0B0C0E] dark:text-[#F5F5F2]">
                  {col.title}
                </span>
                <span className="block text-xs text-[#52565E] dark:text-[#9DA1AA] mt-0.5 tnum">
                  {col.spec}
                </span>
              </div>
              <ArrowRight
                className="w-4 h-4 text-[#52565E] dark:text-[#9DA1AA] group-hover:text-[#0B0C0E] dark:group-hover:text-[#F5F5F2] group-hover:translate-x-1 transition-transform shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
