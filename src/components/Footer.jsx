export function Footer() {
  return (
    <footer className="bg-[#F7F7F5] dark:bg-[#0A0B0E] text-black dark:text-[#F5F6F3] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 flex flex-col md:flex-row md:items-end justify-between gap-8">
        <div>
          <span className="font-display text-2xl font-extrabold tracking-tight">MakeIt</span>
          <p className="mt-2 text-sm text-[#4B4F56] dark:text-[#A0A6B2] max-w-[44ch]">
            Custom-embroidered heavyweight streetwear stitched in weekly batches in Lalitpur,
            Kathmandu Valley, Nepal.
          </p>
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-4 text-sm">
          <div>
            <p className="font-semibold text-black dark:text-[#F5F6F3]">Explore</p>
            <ul className="mt-2 space-y-1.5 text-[#4B4F56] dark:text-[#A0A6B2]">
              <li>
                <a href="#ready-made" className="hover:text-black dark:hover:text-[#F5F6F3] transition-colors">
                  Ready-made drops
                </a>
              </li>
              <li>
                <a href="#customize" className="hover:text-black dark:hover:text-[#F5F6F3] transition-colors">
                  Customize
                </a>
              </li>
              <li>
                <a href="#design-vault" className="hover:text-black dark:hover:text-[#F5F6F3] transition-colors">
                  Design vault
                </a>
              </li>
              <li>
                <a href="#fit-visualizer" className="hover:text-black dark:hover:text-[#F5F6F3] transition-colors">
                  Fit visualizer
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-black dark:hover:text-[#F5F6F3] transition-colors">
                  How it works
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="font-semibold text-black dark:text-[#F5F6F3]">Studio & delivery</p>
            <ul className="mt-2 space-y-1.5 text-[#4B4F56] dark:text-[#A0A6B2]">
              <li>Jhamsikhel, Lalitpur 44700</li>
              <li>Cutoff: Fridays at 6:00 PM NPT</li>
              <li>eSewa, Khalti, Cash on delivery</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-[#D4D7D1] dark:border-[#282C36]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B4F56] dark:text-[#A0A6B2]">
          <span>MakeIt Studio Nepal</span>
          <span>All prices shown in NPR</span>
        </div>
      </div>
    </footer>
  );
}
