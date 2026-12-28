import { useState, useEffect, useRef } from 'react';
import { ShoppingBag, Menu, X, Mail, Package, ArrowRight, User } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getBatchStatus } from '../utils/batchSchedule';

const NAV_LINKS = [
  { label: 'Studio', href: '#fit-visualizer' },
  { label: 'Collections', href: '#ready-made', filter: 'all' },
  { label: 'Jerseys', href: '#ready-made', filter: 'jersey' },
  { label: '2D & AI', href: '#customize' },
  { label: 'Batch', href: '#how-it-works' },
];

export function Navbar() {
  const {
    itemCount,
    setCartOpen,
    userEmail,
    setEmailModalOpen,
    setProfileOpen,
    profileName,
    savedBuilds,
    savedStitches,
    setOrderTrackerOpen,
    activeTrackedOrder,
    setCollectionFilter,
  } = useStore();

  const [batch, setBatch] = useState(() => getBatchStatus());
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileDialogRef = useRef(null);

  const savedTotal = savedBuilds.length + savedStitches.length;

  useEffect(() => {
    const id = window.setInterval(() => {
      setBatch(getBatchStatus());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
      <header
        className={`fixed top-0 inset-x-0 z-40 h-16 transition-all duration-200 ${
          scrolled
            ? 'bg-[#09090B]/75 backdrop-blur-2xl border-b border-white/[0.08]'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          {/* Left: Minimal MakeIt Wordmark */}
          <a
            href="#fit-visualizer"
            className="inline-flex items-center gap-2.5 min-h-[40px] text-[#FAFAFA] shrink-0 group"
            aria-label="MakeIt Studio home"
          >
            <span className="w-7 h-7 rounded-lg bg-white text-[#09090B] inline-flex items-center justify-center text-xs font-extrabold tracking-tighter transition-transform duration-150 group-hover:scale-105">
              M
            </span>
            <span className="text-[15px] font-bold tracking-[-0.04em] uppercase text-[#FAFAFA]">
              MakeIt
            </span>
          </a>

          {/* Center: Subtle Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-7 min-w-0"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={() => handleNavClick(link)}
                className="text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors duration-150 py-1 whitespace-nowrap"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Right: Order Status, Profile & Minimal Cart Trigger */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {activeTrackedOrder && activeTrackedOrder.status !== 'delivered' && (
              <button
                type="button"
                onClick={() => setOrderTrackerOpen(true)}
                aria-label={`Order ${activeTrackedOrder.order_number}: ${activeTrackedOrder.status_label}`}
                className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-[#121215]/75 backdrop-blur-xl border border-white/[0.08] hover:border-white/25 text-[11px] font-medium text-[#FAFAFA] transition-all duration-150 cursor-pointer"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                <span className="font-mono text-[#A1A1AA]">{activeTrackedOrder.order_number}</span>
                <span>{activeTrackedOrder.status_label}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setOrderTrackerOpen(true)}
              aria-label="Track order status"
              title="Track order"
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.07] transition-colors duration-150 cursor-pointer"
            >
              <Package className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              aria-label={
                userEmail
                  ? `Open profile (${profileName || userEmail}, ${savedTotal} saved)`
                  : `Open profile (${savedTotal} saved designs)`
              }
              title={profileName || userEmail || 'Profile & saved designs'}
              className="relative inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.07] transition-colors duration-150 cursor-pointer"
            >
              <User className="w-4 h-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
              {savedTotal > 0 && (
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-white/10 text-[#FAFAFA] tnum">
                  {savedTotal}
                </span>
              )}
            </button>

            {/* Minimal Cart Trigger */}
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Open cart with ${itemCount} items`}
              className="h-9 px-3.5 rounded-full bg-[#121215]/80 hover:bg-[#18181B] border border-white/[0.08] hover:border-white/20 backdrop-blur-xl inline-flex items-center gap-2 text-xs font-medium text-[#FAFAFA] transition-all duration-150 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden min-[380px]:inline">Bag</span>
              <span className="font-mono text-[11px] font-bold px-1.5 min-w-[20px] h-5 rounded-full bg-white text-[#09090B] inline-flex items-center justify-center tnum">
                {itemCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#121215]/80 border border-white/[0.08] text-[#FAFAFA] hover:border-white/25 transition-colors cursor-pointer"
            >
              <Menu className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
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
        <div className="dialog-sheet-right w-[min(22rem,90dvw)] h-[100dvh] bg-[#121215]/95 backdrop-blur-2xl text-[#FAFAFA] border-l border-white/[0.08] flex flex-col justify-between overflow-y-auto studio-scroll">
          <div>
            <div className="px-5 h-16 border-b border-white/[0.08] flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#71717A]">
                Navigation
              </span>
              <button
                type="button"
                autoFocus
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center border border-white/[0.08] text-[#FAFAFA] hover:border-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Mobile links" className="px-5 py-4 flex flex-col divide-y divide-white/[0.06]">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => handleNavClick(link)}
                  className="py-4 flex items-center justify-between text-lg font-semibold tracking-[-0.02em] text-[#FAFAFA] hover:text-white/75 transition-colors"
                >
                  <span>{link.label}</span>
                  <ArrowRight className="w-4 h-4 text-[#71717A]" strokeWidth={1.75} aria-hidden="true" />
                </a>
              ))}
            </nav>
          </div>

          <div className="p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] space-y-2.5 bg-[#09090B]/60">
            <div className="px-3 py-2 rounded-xl bg-[#18181B] border border-white/[0.06] flex items-center justify-between text-[11px]">
              <span className="text-[#71717A] uppercase tracking-[0.1em]">Batch {batch.batchNumber}</span>
              <span className="font-mono text-[#FAFAFA] tnum">{batch.countdownLabel}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setProfileOpen(true);
              }}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-white/[0.1] bg-[#18181B] text-left text-xs font-medium text-[#FAFAFA] flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="truncate">Profile & saved ({savedTotal})</span>
              <User className="w-4 h-4 text-[#A1A1AA] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setOrderTrackerOpen(true);
              }}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-white/[0.1] bg-[#18181B] text-left text-xs font-medium text-[#FAFAFA] flex items-center justify-between cursor-pointer"
            >
              <span>
                {activeTrackedOrder?.status === 'processing'
                  ? `Order ${activeTrackedOrder.order_number}: Stitching`
                  : activeTrackedOrder?.status === 'completed'
                  ? `Order ${activeTrackedOrder.order_number}: Ready`
                  : 'Track order status'}
              </span>
              <Package className="w-4 h-4 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setEmailModalOpen(true);
              }}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-white/[0.08] bg-[#121215] text-left text-xs font-medium text-[#A1A1AA] flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="truncate">{userEmail || 'Sign in with email'}</span>
              <Mail className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
