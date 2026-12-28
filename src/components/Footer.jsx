import { useStore } from '../context/StoreContext';

export function Footer() {
  const { setCollectionFilter } = useStore();

  return (
    <footer className="bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] transition-colors duration-200">
      <div className="max-w-[1400px] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-14 grid grid-cols-1 md:grid-cols-12 gap-10 items-start">
        <div className="md:col-span-5">
          <div className="inline-flex items-center gap-2.5">
            <span className="w-7 h-7 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] inline-flex items-center justify-center font-display text-sm font-extrabold tracking-tighter">
              M
            </span>
            <span className="font-display text-xl font-extrabold uppercase tracking-[-0.04em]">
              MakeIt
            </span>
          </div>
          <p className="mt-3 text-sm text-[#52565E] dark:text-[#9DA1AA] max-w-[40ch] leading-relaxed">
            Custom-embroidered heavyweight streetwear and matchday football jerseys stitched in
            weekly batches in Lalitpur, Nepal.
          </p>
        </div>

        <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]">
              Collections
            </p>
            <ul className="mt-2 space-y-0.5 text-[#52565E] dark:text-[#9DA1AA]">
              <li>
                <a
                  href="#ready-made"
                  onClick={() => setCollectionFilter('jersey')}
                  className="inline-flex items-center min-h-[40px] py-1.5 hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] transition-colors"
                >
                  Football jerseys
                </a>
              </li>
              <li>
                <a
                  href="#ready-made"
                  onClick={() => setCollectionFilter('hoodie')}
                  className="inline-flex items-center min-h-[40px] py-1.5 hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] transition-colors"
                >
                  Heavyweight hoodies
                </a>
              </li>
              <li>
                <a
                  href="#ready-made"
                  onClick={() => setCollectionFilter('tshirt')}
                  className="inline-flex items-center min-h-[40px] py-1.5 hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] transition-colors"
                >
                  Oversized tees
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]">
              Studio
            </p>
            <ul className="mt-2 space-y-0.5 text-[#52565E] dark:text-[#9DA1AA]">
              <li>
                <a href="#customize" className="inline-flex items-center min-h-[40px] py-1.5 hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] transition-colors">
                  Custom studio
                </a>
              </li>
              <li>
                <a href="#design-vault" className="inline-flex items-center min-h-[40px] py-1.5 hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] transition-colors">
                  Design vault
                </a>
              </li>
              <li>
                <a href="#fit-visualizer" className="inline-flex items-center min-h-[40px] py-1.5 hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] transition-colors">
                  3D fit guide
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="inline-flex items-center min-h-[40px] py-1.5 hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] transition-colors">
                  Batch schedule
                </a>
              </li>
            </ul>
          </div>

          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0C0E] dark:text-[#F5F5F2]">
              Dispatch
            </p>
            <ul className="mt-3 space-y-2 text-[#52565E] dark:text-[#9DA1AA]">
              <li>Jhamsikhel, Lalitpur 44700</li>
              <li>Cutoff: Fridays 6:00 PM NPT</li>
              <li>eSewa, Khalti, Cash on delivery</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-[#DFDFDC] dark:border-[#242730]">
        <div className="max-w-[1400px] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#52565E] dark:text-[#9DA1AA]">
          <span>MakeIt Studio Nepal</span>
          <span>All prices shown in NPR</span>
        </div>
      </div>
    </footer>
  );
}
