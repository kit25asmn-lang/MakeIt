import { useState, useEffect, useRef } from 'react';
import { ShoppingBag, Menu, X, Mail, Sun, Moon, Package, ArrowRight } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getBatchStatus } from '../utils/batchSchedule';

const NAV_LINKS = [
  { label: 'Collections', href: '#ready-made', filter: 'all' },
  { label: 'Jerseys', href: '#ready-made', filter: 'jersey' },
  { label: 'Custom studio', href: '#customize' },
  { label: 'Fit 3D', href: '#fit-visualizer' },
  { label: 'Batch', href: '#how-it-works' },
];

export function Navbar() {
  const {
    theme,
    toggleTheme,
    itemCount,
    setCartOpen,
    storeSettings,
    userEmail,
    setEmailModalOpen,
    setOrderTrackerOpen,
    activeTrackedOrder,
    setCollectionFilter,
  } = useStore();
  const [batch, setBatch] = useState(() => getBatchStatus());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileDialogRef = useRef(null);

  const isDark = theme === 'dark';

  useEffect(() => {
    const id = window.setInterval(() => {
      setBatch(getBatchStatus());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Sync native top-layer <dialog> mobile navigation drawer
  useEffect(() => {
    const dialog = mobileDialogRef.current;
    if (!dialog) return;
    if (mobileMenuOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [mobileMenuOpen]);

  const handleNavClick = (link) => {
    if (link.filter) {
      setCollectionFilter(link.filter);
    }
    setMobileMenuOpen(false);
  };

  return (
    <>
      {/* Top Batch Schedule Bar */}
      <div className="bg-[#0B0C0E] text-[#F5F5F2] text-xs border-b border-[#242730]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <p className="font-medium tracking-tight text-[#D6D8DD]">
            {storeSettings.announcementOverride || batch.statusText}
          </p>
          <div className="flex items-center gap-2 text-[#D6D8DD] tnum shrink-0">
            <span className="text-[#9DA1AA]">Batch {batch.batchNumber} closes in</span>
            <span className="font-semibold text-[#F5F5F2] border border-white/20 px-2 py-0.5">
              {batch.countdownLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Main Single-Line Sticky Architectural Header (68px) */}
      <header className="sticky top-0 z-40 bg-[#FAFAFA]/95 dark:bg-[#0B0C0E]/94 backdrop-blur-md border-b border-[#DFDFDC] dark:border-[#242730] transition-colors duration-200">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 h-[68px] flex items-center justify-between gap-4">
          {/* Brand Wordmark */}
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-[#0B0C0E] dark:text-[#F5F5F2] shrink-0"
            aria-label="MakeIt home"
          >
            <span className="w-7 h-7 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] inline-flex items-center justify-center font-display text-sm font-extrabold tracking-tighter">
              M
            </span>
            <span className="font-display text-xl font-extrabold tracking-[-0.04em] uppercase">
              MakeIt
            </span>
          </a>

          {/* Single-Line Desktop Navigation */}
          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-8">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={() => handleNavClick(link)}
                className="text-[13px] font-semibold uppercase tracking-[0.08em] text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] transition-colors py-1 whitespace-nowrap"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Right Utility Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={isDark}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="btn-press inline-flex items-center justify-center w-9 h-9 border border-[#DFDFDC] dark:border-[#242730] bg-transparent text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setOrderTrackerOpen(true)}
              aria-label="Track your stitch order status"
              className={`btn-press hidden sm:inline-flex items-center gap-1.5 h-9 px-3 border text-xs font-semibold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap ${
                activeTrackedOrder?.status === 'processing'
                  ? 'border-[#1F4BFF] bg-[#1F4BFF]/10 text-[#1F4BFF] dark:text-[#8FB0FF]'
                  : activeTrackedOrder?.status === 'completed'
                  ? 'border-[#0B0C0E] dark:border-[#F5F5F2] bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                  : 'border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
              }`}
            >
              <Package className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>
                {activeTrackedOrder?.status === 'processing'
                  ? 'Stitching'
                  : activeTrackedOrder?.status === 'completed'
                  ? 'Ready'
                  : 'Track'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setEmailModalOpen(true)}
              aria-label={userEmail ? `Signed in as ${userEmail}` : 'Sign in with email'}
              className="btn-press hidden md:inline-flex items-center gap-1.5 h-9 px-3 border border-[#DFDFDC] dark:border-[#242730] text-xs font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] cursor-pointer max-w-[168px]"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{userEmail || 'Sign in'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Open shopping bag with ${itemCount} items`}
              className="btn-press inline-flex items-center gap-2 h-9 px-3.5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Bag</span>
              <span className="tnum font-bold">({itemCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="Open navigation menu"
              className="btn-press lg:hidden inline-flex items-center justify-center w-9 h-9 border border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] cursor-pointer"
            >
              <Menu className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Native Top-Layer Mobile Navigation Drawer (<dialog>) */}
      <dialog
        ref={mobileDialogRef}
        id="mobile-nav-drawer"
        aria-label="Mobile navigation"
        onClose={() => setMobileMenuOpen(false)}
        onClick={(e) => {
          if (e.target === mobileDialogRef.current) {
            setMobileMenuOpen(false);
          }
        }}
        className="makeit-dialog justify-end"
      >
        <div className="dialog-sheet-right w-[min(22rem,88dvw)] h-[100svh] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] border-l border-[#DFDFDC] dark:border-[#242730] flex flex-col justify-between overflow-y-auto">
          <div>
            <div className="px-6 h-[68px] border-b border-[#DFDFDC] dark:border-[#242730] flex items-center justify-between">
              <span className="font-display text-lg font-extrabold uppercase tracking-[-0.03em]">
                Menu
              </span>
              <button
                type="button"
                autoFocus
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="w-9 h-9 inline-flex items-center justify-center border border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Mobile links" className="px-6 py-6 flex flex-col divide-y divide-[#DFDFDC] dark:divide-[#242730]">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => handleNavClick(link)}
                  className="py-4 flex items-center justify-between font-display text-xl font-bold tracking-tight text-[#0B0C0E] dark:text-[#F5F5F2] hover:text-[#1F4BFF] dark:hover:text-[#5E86FF] transition-colors"
                >
                  <span>{link.label}</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </a>
              ))}
            </nav>
          </div>

          <div className="p-6 border-t border-[#DFDFDC] dark:border-[#242730] space-y-2.5 bg-[#F2F2EF] dark:bg-[#121419]">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setOrderTrackerOpen(true);
              }}
              className="w-full py-3 px-4 border border-[#0B0C0E] dark:border-[#F5F5F2] text-left text-xs font-semibold uppercase tracking-[0.06em] flex items-center justify-between cursor-pointer"
            >
              <span>
                {activeTrackedOrder?.status === 'processing'
                  ? `Order ${activeTrackedOrder.order_number}: Stitching`
                  : activeTrackedOrder?.status === 'completed'
                  ? `Order ${activeTrackedOrder.order_number}: Ready`
                  : 'Track order status'}
              </span>
              <Package className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setEmailModalOpen(true);
              }}
              className="w-full py-3 px-4 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="truncate">{userEmail || 'Sign in with email'}</span>
              <Mail className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="w-full py-3 px-4 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-left text-xs font-semibold uppercase tracking-[0.06em] flex items-center justify-between cursor-pointer"
            >
              <span>{isDark ? 'Switch to light mode' : 'Switch to dark mode'}</span>
              {isDark ? (
                <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </dialog>

      {/* Live Customer Order Status Strip (semantic live order state only) */}
      {activeTrackedOrder && activeTrackedOrder.status !== 'delivered' && (
        <div
          className={`border-b text-xs sm:text-sm ${
            activeTrackedOrder.status === 'processing'
              ? 'bg-[#1F4BFF] text-[#F5F5F2] border-[#1438CC]'
              : 'bg-[#0B0C0E] dark:bg-[#181B22] text-[#F5F5F2] border-[#242730]'
          }`}
        >
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold truncate tnum">
              Order {activeTrackedOrder.order_number}: {activeTrackedOrder.status_message}
            </span>
            <button
              type="button"
              onClick={() => setOrderTrackerOpen(true)}
              className="px-3 py-1 bg-[#F5F5F2] text-[#0B0C0E] hover:bg-[#DFDFDC] text-xs font-bold uppercase tracking-[0.06em] shrink-0 cursor-pointer"
            >
              View progress
            </button>
          </div>
        </div>
      )}
    </>
  );
}
