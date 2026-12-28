import { useStore } from '../context/StoreContext';

export function Footer() {
  const { setCollectionFilter } = useStore();

  return (
    <footer className="bg-[#09090B] text-[#FAFAFA]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 grid grid-cols-1 md:grid-cols-12 gap-10 items-start">
        <div className="md:col-span-5">
          <div className="inline-flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-white text-[#09090B] inline-flex items-center justify-center text-xs font-extrabold tracking-tighter">
              M
            </span>
            <span className="text-lg font-bold uppercase tracking-[-0.04em]">MakeIt</span>
          </div>
          <p className="mt-3 text-sm text-[#71717A] max-w-[40ch] leading-relaxed">
            Custom-embroidered heavyweight streetwear and matchday football jerseys stitched in
            weekly batches in Lalitpur, Nepal.
          </p>
        </div>

        <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8 text-sm">
          <div>
            <p className="studio-label">Collections</p>
            <ul className="mt-3 space-y-1 text-[#A1A1AA] text-xs">
              <li>
                <a
                  href="#ready-made"
                  onClick={() => setCollectionFilter('jersey')}
                  className="inline-flex items-center min-h-[36px] py-1 hover:text-[#FAFAFA] transition-colors"
                >
                  Football jerseys
                </a>
              </li>
              <li>
                <a
                  href="#ready-made"
                  onClick={() => setCollectionFilter('hoodie')}
                  className="inline-flex items-center min-h-[36px] py-1 hover:text-[#FAFAFA] transition-colors"
                >
                  Heavyweight hoodies
                </a>
              </li>
              <li>
                <a
                  href="#ready-made"
                  onClick={() => setCollectionFilter('tshirt')}
                  className="inline-flex items-center min-h-[36px] py-1 hover:text-[#FAFAFA] transition-colors"
                >
                  Oversized tees
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="studio-label">Studio</p>
            <ul className="mt-3 space-y-1 text-[#A1A1AA] text-xs">
              <li>
                <a href="#fit-visualizer" className="inline-flex items-center min-h-[36px] py-1 hover:text-[#FAFAFA] transition-colors">
                  3D configurator
                </a>
              </li>
              <li>
                <a href="#customize" className="inline-flex items-center min-h-[36px] py-1 hover:text-[#FAFAFA] transition-colors">
                  2D & AI digitizer
                </a>
              </li>
              <li>
                <a href="#design-vault" className="inline-flex items-center min-h-[36px] py-1 hover:text-[#FAFAFA] transition-colors">
                  Design vault
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="inline-flex items-center min-h-[36px] py-1 hover:text-[#FAFAFA] transition-colors">
                  Batch schedule
                </a>
              </li>
            </ul>
          </div>

          <div className="col-span-2 sm:col-span-1">
            <p className="studio-label">Dispatch</p>
            <ul className="mt-3 space-y-2 text-[#A1A1AA] text-xs">
              <li>Jhamsikhel, Lalitpur 44700</li>
              <li>Cutoff: Fridays 6:00 PM NPT</li>
              <li>eSewa, Khalti, Cash on delivery</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-4 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#71717A]">
          <span>MakeIt Studio Nepal</span>
          <span>All prices shown in NPR</span>
        </div>
      </div>
    </footer>
  );
}
